"use strict";

const ALLOWED_BRANCH = "feature/auth-recovery-test";
const MAX_TASKS_PER_RUN = 1;
const ALLOWED_PATH_PREFIXES = [
  "docs/",
  "tests/",
  "scripts/development-agent/",
  ".github/autonomiq-development-tasks.json",
];
const TASK_STATUSES = new Set(["pending", "running", "blocked", "done"]);
const VALIDATION_PROFILES = new Set(["docs-only", "node-contract-only"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isSafeRepoPath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 300 ||
      value.startsWith("/") || value.includes("\\\\")) {
    return false;
  }

  // A single trailing slash is valid only as part of an explicitly allowed
  // directory prefix. Empty segments elsewhere remain invalid.
  const pathWithoutTrailingSlash = value.endsWith("/") ? value.slice(0, -1) : value;
  if (pathWithoutTrailingSlash.length === 0 ||
      pathWithoutTrailingSlash.split("/").some((part) => part === "" || part === "." || part === "..")) {
    return false;
  }

  return ALLOWED_PATH_PREFIXES.some((prefix) =>
    prefix.endsWith("/") ? (value === prefix || value.startsWith(prefix)) : value === prefix
  );
}

function validateDevelopmentTaskQueue(queue, branch = ALLOWED_BRANCH) {
  const errors = [];
  if (!isPlainObject(queue)) return ["queue must be an object"];
  if (queue.version !== 1) errors.push("queue version must be 1");
  if (branch !== ALLOWED_BRANCH) errors.push("development agent is restricted to feature/auth-recovery-test");
  if (queue.branch !== ALLOWED_BRANCH) errors.push("queue branch must be feature/auth-recovery-test");
  if (queue.enabled !== false) errors.push("queue must remain disabled until runner prerequisites are authorized");
  if (queue.maxTasksPerRun !== MAX_TASKS_PER_RUN) errors.push("maxTasksPerRun must be exactly 1");
  if (!Array.isArray(queue.tasks) || queue.tasks.length > 50) {
    errors.push("tasks must be an array containing at most 50 entries");
    return errors;
  }

  const ids = new Set();
  for (const [index, task] of queue.tasks.entries()) {
    const prefix = `tasks[${index}]`;
    if (!isPlainObject(task)) {
      errors.push(`${prefix} must be an object`);
      continue;
    }
    if (typeof task.id !== "string" || !/^[A-Z][A-Z0-9-]{2,63}$/.test(task.id)) errors.push(`${prefix}.id is invalid`);
    else if (ids.has(task.id)) errors.push(`${prefix}.id must be unique`);
    else ids.add(task.id);
    if (typeof task.title !== "string" || task.title.trim().length < 5 || task.title.length > 160) errors.push(`${prefix}.title is invalid`);
    if (!TASK_STATUSES.has(task.status)) errors.push(`${prefix}.status is invalid`);
    if (!VALIDATION_PROFILES.has(task.validationProfile)) errors.push(`${prefix}.validationProfile is invalid`);
    if (!Array.isArray(task.allowedPaths) || task.allowedPaths.length === 0 || task.allowedPaths.length > 12 || !task.allowedPaths.every(isSafeRepoPath)) {
      errors.push(`${prefix}.allowedPaths contains an invalid or disallowed path`);
    }
    if (!Array.isArray(task.acceptanceCriteria) || task.acceptanceCriteria.length === 0 || task.acceptanceCriteria.length > 8 || !task.acceptanceCriteria.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 300)) {
      errors.push(`${prefix}.acceptanceCriteria is invalid`);
    }
    if (task.dependencies !== undefined && (!Array.isArray(task.dependencies) || !task.dependencies.every((id) => typeof id === "string"))) {
      errors.push(`${prefix}.dependencies is invalid`);
    }
  }

  const graph = new Map();
  for (const task of queue.tasks) {
    if (!isPlainObject(task)) continue;
    const dependencies = Array.isArray(task.dependencies) ? task.dependencies : [];
    graph.set(task.id, dependencies);
    for (const dependency of dependencies) {
      if (!ids.has(dependency)) errors.push(`task ${task.id} references unknown dependency ${dependency}`);
    }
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
      errors.push("task dependencies must be acyclic");
      break;
    }
  }
  return errors;
}

function selectNextDevelopmentTask(queue, branch = ALLOWED_BRANCH) {
  const errors = validateDevelopmentTaskQueue(queue, branch);
  if (errors.length > 0 || queue.enabled !== true) return { task: null, errors };
  const completed = new Set(queue.tasks.filter((task) => task.status === "done").map((task) => task.id));
  const task = queue.tasks.find((candidate) =>
    candidate.status === "pending" &&
    (candidate.dependencies ?? []).every((dependency) => completed.has(dependency))
  );
  return { task: task ?? null, errors: [] };
}

module.exports = {
  ALLOWED_BRANCH,
  MAX_TASKS_PER_RUN,
  validateDevelopmentTaskQueue,
  selectNextDevelopmentTask,
};
