"use strict";

const { ALLOWED_BRANCH, validateDevelopmentTaskQueue } = require("./task_queue.cjs");
const { buildSingleWorkerPolicy, DEFAULT_SINGLE_WORKER_POLICY_INPUT } =
  require("./single_worker_execution_policy.cjs");

function buildReadOnlyTaskSnapshot(
  queue,
  branch = ALLOWED_BRANCH,
  workerPolicyInput = DEFAULT_SINGLE_WORKER_POLICY_INPUT,
) {
  const queueErrors = validateDevelopmentTaskQueue(queue, branch);
  const singleWorkerPolicy = buildSingleWorkerPolicy(workerPolicyInput);
  const workerPolicyErrors = singleWorkerPolicy.errors;
  const workerPolicyValid = workerPolicyErrors.length === 0;
  const errors = [...queueErrors, ...workerPolicyErrors];

  if (errors.length > 0) {
    return {
      state: "blocked",
      queueValid: queueErrors.length === 0,
      workerPolicyValid,
      singleWorkerPolicy,
      agentCount: singleWorkerPolicy.requestedAgents ?? 0,
      maxConcurrentModelCalls: singleWorkerPolicy.maxConcurrentModelCalls ?? 0,
      modelCallsAllowed: singleWorkerPolicy.modelCallsAllowed === true,
      queueEnabled: queue?.enabled === true,
      taskCount: Array.isArray(queue?.tasks) ? queue.tasks.length : 0,
      pendingCount: 0,
      blockedCount: 0,
      taskStatuses: [],
      selectedTask: null,
      executionAllowed: false,
      sideEffectsPerformed: false,
      errors,
    };
  }

  const tasks = queue.tasks;
  return {
    state: "paused",
    queueValid: true,
    workerPolicyValid: true,
    singleWorkerPolicy,
    agentCount: singleWorkerPolicy.requestedAgents,
    maxConcurrentModelCalls: singleWorkerPolicy.maxConcurrentModelCalls,
    modelCallsAllowed: singleWorkerPolicy.modelCallsAllowed,
    queueEnabled: false,
    taskCount: tasks.length,
    pendingCount: tasks.filter((task) => task.status === "pending").length,
    blockedCount: tasks.filter((task) => task.status === "blocked").length,
    taskStatuses: tasks.map((task) => ({ id: task.id, status: task.status })),
    selectedTask: null,
    executionAllowed: false,
    sideEffectsPerformed: false,
    errors: [],
  };
}

module.exports = { buildReadOnlyTaskSnapshot };
