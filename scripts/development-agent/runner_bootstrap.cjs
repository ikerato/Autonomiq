"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  ALLOWED_BRANCH,
  validateDevelopmentTaskQueue,
} = require("./task_queue.cjs");
const { buildSingleWorkerPolicy } = require("./single_worker_execution_policy.cjs");

const ALLOWED_REPOSITORY = "ikerato/Autonomiq";

function buildReadOnlyRunnerReport({ repository, branch, enabled, queue }) {
  const contextErrors = [];
  if (repository !== ALLOWED_REPOSITORY) contextErrors.push("repository_not_allowed");
  if (branch !== ALLOWED_BRANCH) contextErrors.push("branch_not_allowed");

  const queueErrors = validateDevelopmentTaskQueue(queue, branch);
  const singleWorkerPolicy = buildSingleWorkerPolicy({
    enabled: false,
    requestedAgents: 1,
    maxConcurrentModelCalls: 1,
    maxModelCallsPerRun: 3,
    paidFallback: false,
    retryOnQuotaExhaustion: false,
    quotaVerified: false,
    accountPlan: "unverified",
  });
  const workerPolicyErrors = singleWorkerPolicy.errors;
  const contextValid = contextErrors.length === 0;
  const queueValid = queueErrors.length === 0;
  const workerPolicyValid = workerPolicyErrors.length === 0;
  const agentEnabled = enabled === "true";

  let state = "blocked";
  let reason = "invalid_context_or_queue";
  if (contextValid && queueValid && workerPolicyValid) {
    state = "paused";
    reason = queue?.enabled !== true ? "queue_disabled" : agentEnabled ? "ready_for_read_only_validation" : "agent_disabled";
  }

  return {
    repository: contextValid ? ALLOWED_REPOSITORY : "rejected",
    branch: contextValid ? ALLOWED_BRANCH : "rejected",
    contextValid,
    queueValid,
    workerPolicyValid,
    singleWorkerPolicy,
    agentCount: singleWorkerPolicy.requestedAgents ?? 0,
    maxConcurrentModelCalls: singleWorkerPolicy.maxConcurrentModelCalls ?? 0,
    modelCallsAllowed: singleWorkerPolicy.modelCallsAllowed === true,
    agentEnabled,
    queueEnabled: queue?.enabled === true,
    taskCount: Array.isArray(queue?.tasks) ? queue.tasks.length : 0,
    pendingCount: Array.isArray(queue?.tasks) ? queue.tasks.filter((task) => task?.status === "pending").length : 0,
    blockedCount: Array.isArray(queue?.tasks) ? queue.tasks.filter((task) => task?.status === "blocked").length : 0,
    state,
    reason,
    executionAllowed: false,
    selectedTask: null,
    sideEffectsPerformed: false,
    errors: [...contextErrors, ...queueErrors, ...workerPolicyErrors],
  };
}

function loadQueue() {
  const queuePath = path.join(__dirname, "..", "..", ".github", "autonomiq-development-tasks.json");
  return JSON.parse(fs.readFileSync(queuePath, "utf8"));
}

if (require.main === module) {
  try {
    const report = buildReadOnlyRunnerReport({
      repository: process.env.GITHUB_REPOSITORY ?? "",
      branch: process.env.GITHUB_REF_NAME ?? "",
      enabled: process.env.AUTONOMIQ_DEV_AGENT_ENABLED ?? "false",
      queue: loadQueue(),
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.state === "blocked") process.exitCode = 1;
  } catch {
    process.stderr.write("Development runner bootstrap failed; details withheld.\n");
    process.exitCode = 1;
  }
}

module.exports = { ALLOWED_REPOSITORY, buildReadOnlyRunnerReport };
