"use strict";

const { ALLOWED_BRANCH, validateDevelopmentTaskQueue } = require("./task_queue.cjs");

function buildReadOnlyTaskSnapshot(queue, branch = ALLOWED_BRANCH) {
  const errors = validateDevelopmentTaskQueue(queue, branch);
  if (errors.length > 0) {
    return {
      state: "blocked",
      queueValid: false,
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
