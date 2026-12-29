"use strict";

const { collectReadOnlyDevelopmentSignals } = require("./read_only_signal_collector.cjs");
const { buildReadOnlyDevelopmentPlan, ALLOWED_REPOSITORY } = require("./read_only_planner.cjs");
const ALLOWED_BRANCH = "feature/auth-recovery-test";
const API_ROOT = "https://api.github.com/repos/ikerato/Autonomiq";
const REQUIRED_TEST_FILES = Object.freeze([
  "tests/development-agent-task-queue.spec.cjs",
  "tests/development-agent-read-only-task-snapshot.spec.cjs",
  "tests/development-agent-multi-agent-dispatch-plan.spec.cjs",
  "tests/development-agent-single-worker-execution-policy.spec.cjs",
  "tests/development-agent-proposal-preview.spec.cjs",
  "tests/development-agent-proposal-review-record.spec.cjs",
  "tests/development-agent-usage-budget-controller.spec.cjs",
  "tests/development-agent-usage-budget-migration-contract.spec.cjs",
  "tests/development-agent-supabase-usage-budget-store.spec.cjs",
  "tests/development-agent-supabase-workers-ai-budget-gate.spec.cjs",
  "tests/development-agent-runner-bootstrap.spec.cjs",
  "tests/development-agent-read-only-planner.spec.cjs",
  "tests/development-agent-read-only-signal-collector.spec.cjs",
  "tests/development-agent-sandbox-policy.spec.cjs",
  "tests/development-agent-benchmark-contract.spec.cjs",
  "tests/development-agent-benchmark-cases.spec.cjs",
  "tests/development-agent-benchmark-rubric.spec.cjs",
  "tests/development-agent-benchmark-evaluator.spec.cjs",
  "tests/development-agent-benchmark-response-schema.spec.cjs",
  "tests/development-agent-response-adapter.spec.cjs",
  "tests/development-agent-cloudflare-workers-ai-adapter.spec.cjs",
  "tests/development-agent-cloudflare-workers-ai-transport.spec.cjs",
  "tests/development-agent-benchmark-runner.spec.cjs",
  "tests/development-agent-workers-ai-benchmark-pipeline.spec.cjs",
]);

async function readJson(fetchImpl, url, signal, maxBytes = 4 * 1024 * 1024) {
  const response = await fetchImpl(url, {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    redirect: "error",
    signal,
  });
  if (!response || response.ok !== true || typeof response.text !== "function") {
    throw new Error("github_read_request_failed");
  }
  const body = await response.text();
  if (typeof body !== "string" || Buffer.byteLength(body, "utf8") > maxBytes) {
    throw new Error("github_response_size_invalid");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("github_response_json_invalid");
  }
}

async function observeDevelopmentRepository(options = {}) {
  const allowedOptions = new Set(["fetchImpl", "timeoutMs"]);
  if (!options || typeof options !== "object" || Array.isArray(options) ||
      Object.keys(options).some((key) => !allowedOptions.has(key))) {
    throw new TypeError("observer_options_invalid");
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 12000;
  if (typeof fetchImpl !== "function" || !Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 30000) {
    throw new TypeError("observer_configuration_invalid");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const [refPayload, runsPayload] = await Promise.all([
      readJson(fetchImpl, `${API_ROOT}/git/ref/heads/${ALLOWED_BRANCH}`, controller.signal),
      readJson(
        fetchImpl,
        `${API_ROOT}/actions/runs?branch=${encodeURIComponent(ALLOWED_BRANCH)}&per_page=20`,
        controller.signal,
      ),
    ]);
    const branchHeadSha = refPayload?.object?.sha;
    if (typeof branchHeadSha !== "string" || !/^[a-f0-9]{40}$/i.test(branchHeadSha) ||
        !Array.isArray(runsPayload.workflow_runs) || runsPayload.workflow_runs.length > 20) {
      throw new Error("github_branch_snapshot_invalid");
    }

    const ciRuns = runsPayload.workflow_runs
      .filter((run) => run && run.head_branch === ALLOWED_BRANCH &&
        run.head_sha === branchHeadSha &&
        run.path === ".github/workflows/autonomiq-checks.yml" &&
        typeof run.created_at === "string" && Number.isFinite(Date.parse(run.created_at)))
      .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at))
      .map((run) => ({
        id: String(run.id),
        branch: run.head_branch,
        status: run.status,
        conclusion: run.conclusion ?? null,
        headSha: run.head_sha,
      }))
      .slice(0, 20);

    const snapshotRef = branchHeadSha;
    const [treePayload, queuePayload] = await Promise.all([
      readJson(fetchImpl, `${API_ROOT}/git/trees/${snapshotRef}?recursive=1`, controller.signal),
      readJson(fetchImpl, `${API_ROOT}/contents/.github/autonomiq-development-tasks.json?ref=${snapshotRef}`, controller.signal),
    ]);

    if (!Array.isArray(treePayload.tree) || treePayload.tree.length > 5000 ||
        treePayload.truncated === true ||
        queuePayload.encoding !== "base64" || typeof queuePayload.content !== "string" ||
        queuePayload.content.length > 100000) {
      throw new Error("github_snapshot_shape_invalid");
    }

    const trackedFiles = treePayload.tree
      .filter((entry) => entry && entry.type === "blob" && typeof entry.path === "string" && entry.path.startsWith("tests/"))
      .map((entry) => entry.path);

    let queue;
    try {
      queue = JSON.parse(Buffer.from(queuePayload.content.replace(/\s/g, ""), "base64").toString("utf8"));
    } catch {
      throw new Error("development_queue_json_invalid");
    }

    const collected = collectReadOnlyDevelopmentSignals({
      repository: ALLOWED_REPOSITORY,
      branch: ALLOWED_BRANCH,
      queue,
      ciRuns,
      trackedFiles,
      requiredTestFiles: REQUIRED_TEST_FILES,
    });
    if (collected.state !== "collected") {
      return {
        state: "blocked",
        collection: collected,
        plan: null,
        snapshot: { ciRunCount: ciRuns.length, trackedTestCount: trackedFiles.length },
        sideEffectsPerformed: false,
      };
    }

    const plan = buildReadOnlyDevelopmentPlan({
      repository: ALLOWED_REPOSITORY,
      branch: ALLOWED_BRANCH,
      queue,
      ci: collected.ci,
      signals: collected.signals,
    });
    return {
      state: plan.state,
      collection: collected,
      plan,
      snapshot: {
        ciRunCount: ciRuns.length,
        branchHeadSha: snapshotRef,
        latestRunId: collected.ci.runId,
        latestCiStatus: collected.ci.status,
        trackedTestCount: trackedFiles.length,
        requiredTestCount: REQUIRED_TEST_FILES.length,
        queueEnabled: queue.enabled,
        queuedTaskCount: queue.tasks.length,
      },
      sideEffectsPerformed: false,
    };
  } catch (error) {
    return {
      state: "observer_error",
      collection: null,
      plan: null,
      errors: [error?.name === "AbortError" ? "github_read_timeout" : (typeof error?.message === "string" && /^[a-z0-9_]+$/.test(error.message) ? error.message : "github_read_failed")],
      sideEffectsPerformed: false,
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { observeDevelopmentRepository, REQUIRED_TEST_FILES, ALLOWED_BRANCH };
