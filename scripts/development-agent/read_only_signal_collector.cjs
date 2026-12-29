"use strict";

const { ALLOWED_BRANCH, validateDevelopmentTaskQueue } = require("./task_queue.cjs");
const ALLOWED_REPOSITORY = "ikerato/Autonomiq";

function isSafeRelativePath(value) {
  return typeof value === "string" &&
    value.length > 0 && value.length <= 300 &&
    /^[A-Za-z0-9._/-]+$/.test(value) &&
    !value.startsWith("/") &&
    !value.split("/").some((part) =>
      ["", ".", "..", ".git", ".env", "secrets", "credentials", "node_modules"].includes(part.toLowerCase()));
}

function collectReadOnlyDevelopmentSignals({ repository, branch, queue, ciRuns, trackedFiles, requiredTestFiles }) {
  const errors = [];
  if (repository !== ALLOWED_REPOSITORY) errors.push("repository_not_allowed");
  if (branch !== ALLOWED_BRANCH) errors.push("branch_not_allowed");
  errors.push(...validateDevelopmentTaskQueue(queue, branch));
  if (!Array.isArray(ciRuns) || ciRuns.length > 20) errors.push("ci_runs_invalid");
  if (!Array.isArray(trackedFiles) || trackedFiles.length > 5000 || !trackedFiles.every(isSafeRelativePath)) errors.push("tracked_files_invalid");
  if (!Array.isArray(requiredTestFiles) || requiredTestFiles.length > 100 ||
      !requiredTestFiles.every((item) => isSafeRelativePath(item) && item.startsWith("tests/"))) {
    errors.push("required_test_files_invalid");
  }
  if (errors.length) {
    return { state: "blocked", ci: { status: "unknown" }, signals: [], errors, sideEffectsPerformed: false };
  }

  let ci = { status: "unknown", runId: null, headSha: null };
  const latest = ciRuns[0] ?? null;
  if (latest) {
    const allowedKeys = ["id", "branch", "status", "conclusion", "headSha"];
    if (Object.keys(latest).some((key) => !allowedKeys.includes(key)) ||
        typeof latest.id !== "string" || latest.id.length > 64 ||
        latest.branch !== branch ||
        !["queued", "in_progress", "completed"].includes(latest.status) ||
        (latest.status === "completed" && !["success", "failure", "cancelled", "skipped"].includes(latest.conclusion)) ||
        (latest.status !== "completed" && latest.conclusion !== null) ||
        (latest.headSha !== null && (typeof latest.headSha !== "string" || !/^[a-f0-9]{7,64}$/i.test(latest.headSha)))) {
      return { state: "blocked", ci, signals: [], errors: ["latest_ci_run_invalid"], sideEffectsPerformed: false };
    }
    ci = {
      status: latest.status === "completed" && latest.conclusion === "success"
        ? "success"
        : latest.status === "completed" ? "failure" : "in_progress",
      runId: latest.id,
      headSha: latest.headSha,
    };
  }

  const signals = [];
  if (ci.status === "failure") {
    signals.push({
      id: `CI-${latest.id.replace(/[^A-Za-z0-9._-]/g, "-")}`,
      kind: "ci_failure",
      priority: "high",
      summary: "The latest AUTONOMIQ development branch checks did not pass.",
      sourcePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
    });
  }

  const tracked = new Set(trackedFiles);
  for (const [index, testPath] of requiredTestFiles.entries()) {
    if (!tracked.has(testPath)) {
      signals.push({
        id: `TEST-MISSING-${String(index + 1).padStart(3, "0")}`,
        kind: "validation_gap",
        priority: "high",
        summary: "A required development-agent validation test is missing from the repository snapshot.",
        sourcePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
      });
    }
  }

  for (const task of queue.tasks) {
    if (task.status === "blocked") {
      signals.push({
        id: `BLOCKED-${task.id}`,
        kind: "blocked_dependency",
        priority: "critical",
        summary: `Task ${task.id} is blocked and may require an owner decision.`,
        sourcePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
      });
    }
  }

  return {
    state: "collected",
    ci,
    signals: signals.slice(0, 50),
    signalCount: signals.length,
    sideEffectsPerformed: false,
    errors: [],
  };
}

module.exports = { collectReadOnlyDevelopmentSignals, ALLOWED_REPOSITORY };
