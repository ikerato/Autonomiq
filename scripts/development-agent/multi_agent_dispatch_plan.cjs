"use strict";

const { isSafeRepoPath } = require("./task_queue.cjs");

const ROLES = new Set(["architect", "developer", "qa", "security", "devops", "product"]);
const PRIORITY = Object.freeze({ critical: 0, high: 1, normal: 2, low: 3 });
const MAX_WORKERS = 3;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function pathsOverlap(left, right) {
  const a = left.endsWith("/") ? left : left + "/";
  const b = right.endsWith("/") ? right : right + "/";
  return left === right || a.startsWith(b) || b.startsWith(a);
}

function buildMultiAgentDispatchPlan(input) {
  const errors = [];
  if (!isPlainObject(input) || Object.keys(input).some((key) =>
    !["enabled", "maxWorkers", "tasks"].includes(key))) {
    return { state: "blocked", assignments: [], deferred: [], conflicts: [], executionAllowed: false, sideEffectsPerformed: false, errors: ["dispatch_input_invalid"] };
  }
  if (input.enabled !== false) errors.push("multi_agent_dispatch_must_remain_disabled");
  if (!Number.isInteger(input.maxWorkers) || input.maxWorkers < 1 || input.maxWorkers > MAX_WORKERS) errors.push("max_workers_out_of_range");
  if (!Array.isArray(input.tasks) || input.tasks.length > 30) errors.push("tasks_invalid");
  if (errors.length) return { state: "blocked", assignments: [], deferred: [], conflicts: [], executionAllowed: false, sideEffectsPerformed: false, errors };

  const ids = new Set();
  const byId = new Map();
  for (const task of input.tasks) {
    if (!isPlainObject(task) || Object.keys(task).some((key) =>
      !["id", "role", "status", "priority", "mode", "allowedPaths", "dependencies"].includes(key)) ||
      typeof task.id !== "string" || !/^[A-Z][A-Z0-9-]{2,63}$/.test(task.id) || ids.has(task.id) ||
      !ROLES.has(task.role) || !["pending", "done", "blocked"].includes(task.status) ||
      !Object.prototype.hasOwnProperty.call(PRIORITY, task.priority) ||
      !["read", "write"].includes(task.mode) ||
      !Array.isArray(task.allowedPaths) || task.allowedPaths.length < 1 || task.allowedPaths.length > 12 ||
      !task.allowedPaths.every(isSafeRepoPath) || new Set(task.allowedPaths).size !== task.allowedPaths.length ||
      !Array.isArray(task.dependencies) || task.dependencies.length > 30 ||
      !task.dependencies.every((id) => typeof id === "string") ||
      new Set(task.dependencies).size !== task.dependencies.length) {
      errors.push("task_schema_invalid");
      continue;
    }
    ids.add(task.id);
    byId.set(task.id, task);
  }
  const graph = new Map();
  for (const task of byId.values()) {
    if (task.dependencies.some((id) => !ids.has(id) || id === task.id)) errors.push("task_dependency_invalid");
    graph.set(task.id, task.dependencies);
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(taskId) {
    if (visiting.has(taskId)) return false;
    if (visited.has(taskId)) return true;
    visiting.add(taskId);
    for (const dependency of graph.get(taskId) ?? []) {
      if (graph.has(dependency) && !visit(dependency)) return false;
    }
    visiting.delete(taskId);
    visited.add(taskId);
    return true;
  }
  for (const taskId of graph.keys()) {
    if (!visit(taskId)) {
      errors.push("task_dependency_cycle");
      break;
    }
  }
  if (errors.length) return { state: "blocked", assignments: [], deferred: [], conflicts: [], executionAllowed: false, sideEffectsPerformed: false, errors };

  const completed = new Set([...byId.values()].filter((task) => task.status === "done").map((task) => task.id));
  const pending = [...byId.values()].filter((task) =>
    task.status === "pending" && task.dependencies.every((id) => completed.has(id)))
    .sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority] || a.id.localeCompare(b.id));

  const assignments = [];
  const deferred = [];
  const conflicts = [];
  for (const task of pending) {
    if (assignments.length >= input.maxWorkers) {
      deferred.push({ taskId: task.id, reason: "worker_capacity" });
      continue;
    }
    const conflicting = assignments.find((assigned) => {
      if (task.mode === "read" && assigned.mode === "read") return false;
      return task.allowedPaths.some((left) => assigned.allowedPaths.some((right) => pathsOverlap(left, right)));
    });
    if (conflicting) {
      conflicts.push({ taskId: task.id, conflictsWith: conflicting.taskId, reason: "overlapping_write_scope" });
      deferred.push({ taskId: task.id, reason: "path_conflict" });
      continue;
    }
    assignments.push({
      agentId: task.role + "-" + (assignments.filter((item) => item.role === task.role).length + 1),
      taskId: task.id,
      role: task.role,
      mode: task.mode,
      allowedPaths: [...task.allowedPaths],
    });
  }

  const notReady = [...byId.values()].filter((task) =>
    task.status === "pending" && !task.dependencies.every((id) => completed.has(id)));
  for (const task of notReady) deferred.push({ taskId: task.id, reason: "dependency_not_complete" });

  return {
    state: assignments.length ? "preview_paused" : "idle_paused",
    maxWorkers: input.maxWorkers,
    assignments,
    deferred,
    conflicts,
    executionAllowed: false,
    sideEffectsPerformed: false,
    errors: [],
  };
}

module.exports = { buildMultiAgentDispatchPlan, MAX_WORKERS, pathsOverlap };
