"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { buildReadOnlyTaskSnapshot } = require("./read_only_task_snapshot.cjs");
const { REPOSITORY, BRANCH, attestGitCheckout } = require("./checkout_git_attestation.cjs");

const PROFILES = Object.freeze({
  "node-contract-only": Object.freeze([
    "tests/development-agent-task-queue.spec.cjs",
    "tests/development-agent-read-only-task-snapshot.spec.cjs",
    "tests/development-agent-runner-bootstrap.spec.cjs",
    "tests/development-agent-read-only-planner.spec.cjs",
    "tests/development-agent-read-only-signal-collector.spec.cjs",
    "tests/development-agent-github-readonly-observer.spec.cjs",
    "tests/development-agent-proposal-contract.spec.cjs",
    "tests/development-agent-proposal-preview.spec.cjs",
    "tests/development-agent-proposal-review-record.spec.cjs",
    "tests/development-agent-proposal-dry-run-pipeline.spec.cjs",
    "tests/development-agent-proposal-checkout-snapshot.spec.cjs",
    "tests/development-agent-proposal-checkout-dry-run.spec.cjs",
    "tests/development-agent-deterministic-proposal-producer.spec.cjs",
    "tests/development-agent-synthetic-task-cycle.spec.cjs",
    "tests/development-agent-read-only-task-draft.spec.cjs",
    "tests/development-agent-read-only-observer-task-draft.spec.cjs",
    "tests/development-agent-autonomy-policy-contract.spec.cjs",
    "tests/development-agent-checkout-git-attestation.spec.cjs",
    "tests/development-agent-owner-approval-contract.spec.cjs",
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
    "tests/development-agent-isolated-validation-runner.spec.cjs",
    "tests/development-agent-sandbox-lifecycle-evidence.spec.cjs",
    "tests/development-agent-sandbox-cleanup.spec.cjs",
  ]),
});

function sanitizeOutput(value) {
  return String(value ?? "")
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[JWT REDACTED]")
    .replace(/(token|secret|api[_-]?key|password)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[REDACTED]")
    .slice(-2400);
}

function runProfile(profile, options = {}) {
  const tests = PROFILES[profile];
  if (!tests) return { success: false, profile, error: "validation_profile_not_allowlisted", tests: [] };
  const root = options.root ?? "/repo";
  const spawn = options.spawnSyncImpl ?? spawnSync;
  const environment = options.env ?? process.env;
  const perTestTimeoutMs = options.perTestTimeoutMs ?? 15000;
  if (!Number.isInteger(perTestTimeoutMs) || perTestTimeoutMs < 1000 || perTestTimeoutMs > 30000) {
    return { success: false, profile, error: "validation_timeout_invalid", tests: [] };
  }
  if (typeof process.getuid === "function" && process.getuid() === 0) {
    return { success: false, profile, error: "sandbox_must_not_run_as_root", tests: [] };
  }
  if (Object.keys(environment).some((key) => /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(key))) {
    return { success: false, profile, error: "credential_environment_detected", tests: [] };
  }
  let checkoutAttestation = null;
  if (options.expectedCommitSha !== undefined && options.expectedCommitSha !== null) {
    const attestation = attestGitCheckout({
      repository: REPOSITORY,
      branch: BRANCH,
      repositoryRoot: root,
      expectedCommitSha: options.expectedCommitSha,
    });
    if (!attestation.accepted) {
      return { success: false, profile, error: "checkout_git_attestation_failed", attestationError: attestation.error, tests: [] };
    }
    checkoutAttestation = attestation.attestation;
  }
  let taskQueue;
  try {
    const queuePath = path.join(root, ".github", "autonomiq-development-tasks.json");
    taskQueue = buildReadOnlyTaskSnapshot(JSON.parse(fs.readFileSync(queuePath, "utf8")));
  } catch {
    return { success: false, profile, error: "task_queue_snapshot_unavailable", tests: [] };
  }
  if (taskQueue.state !== "paused" || taskQueue.queueValid !== true ||
      taskQueue.workerPolicyValid !== true ||
      taskQueue.singleWorkerPolicy?.state !== "preview_only" ||
      taskQueue.singleWorkerPolicy?.requestedAgents !== 1 ||
      taskQueue.singleWorkerPolicy?.maxConcurrentModelCalls !== 1 ||
      taskQueue.singleWorkerPolicy?.modelCallsAllowed !== false ||
      taskQueue.agentCount !== 1 || taskQueue.maxConcurrentModelCalls !== 1 ||
      taskQueue.modelCallsAllowed !== false ||
      taskQueue.queueEnabled !== false || taskQueue.selectedTask !== null ||
      taskQueue.executionAllowed !== false || taskQueue.sideEffectsPerformed !== false) {
    return { success: false, profile, error: "task_queue_not_safely_paused", tests: [], taskQueue };
  }

  const results = [];
  for (const testPath of tests) {
    const started = Date.now();
    const result = spawn(process.execPath, [testPath], {
      cwd: root,
      encoding: "utf8",
      timeout: perTestTimeoutMs,
      maxBuffer: 128 * 1024,
      windowsHide: true,
      env: { PATH: environment.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp" },
    });
    const passed = !result.error && result.status === 0 && !result.signal;
    results.push({
      test: testPath,
      passed,
      exitCode: Number.isInteger(result.status) ? result.status : null,
      durationMs: Math.max(0, Date.now() - started),
      output: passed ? "" : sanitizeOutput([result.stdout, result.stderr, result.error?.code].filter(Boolean).join("\n")),
    });
    if (!passed) break;
  }
  return {
    success: results.length === tests.length && results.every((item) => item.passed),
    profile,
    taskQueue,
    tests: results,
    testCount: tests.length,
    passedCount: results.filter((item) => item.passed).length,
    checkoutAttestation,
  };
}

if (require.main === module) {
  const profile = process.argv[2];
  const report = runProfile(profile, { expectedCommitSha: process.env.AUTONOMIQ_CHECKOUT_EXPECTED_SHA ?? "" });
  process.stdout.write(JSON.stringify(report) + "\n");
  if (!report.success) process.exitCode = 1;
}

module.exports = { PROFILES, runProfile, sanitizeOutput };
