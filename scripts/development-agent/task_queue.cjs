"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { buildSingleWorkerPolicy, DEFAULT_SINGLE_WORKER_POLICY_INPUT } =
  require("./single_worker_execution_policy.cjs");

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
  return value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function isSafeRepoPath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 300 ||
      !/^[A-Za-z0-9._/-]+$/.test(value) || value.startsWith("/") || value.includes("\\")) return false;
  const normalized = value.endsWith("/") ? value.slice(0, -1) : value;
  const protectedSegment = /^(?:\.git|\.env(?:\..*)?|credentials(?:\..*)?|secrets?(?:\..*)?|node_modules|dist|build)$/i;
  if (!normalized || normalized.split("/").some((part) =>
      part === "" || part === "." || part === ".." || protectedSegment.test(part))) return false;
  return ALLOWED_PATH_PREFIXES.some((prefix) =>
    prefix.endsWith("/") ? (value === prefix || value.startsWith(prefix)) : value === prefix
  );
}

function isPathInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
}

/**
 * Read-only filesystem preflight. It resolves real paths and rejects symlinks
 * in every existing component. It does not open, create, or modify candidate files.
 */
function preflightAllowedRepoPath(rootPath, candidatePath) {
  if (!isSafeRepoPath(candidatePath)) return { safe: false, errors: ["path_not_allowlisted"] };

  let rootReal;
  try {
    const rootStat = fs.lstatSync(rootPath);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      return { safe: false, errors: ["repository_root_not_a_real_directory"] };
    }
    rootReal = fs.realpathSync.native(rootPath);
  } catch {
    return { safe: false, errors: ["repository_root_unavailable"] };
  }

  const segments = (candidatePath.endsWith("/") ? candidatePath.slice(0, -1) : candidatePath).split("/");
  let current = rootReal;
  for (let index = 0; index < segments.length; index += 1) {
    current = path.join(current, segments[index]);
    let stat;
    try {
      stat = fs.lstatSync(current);
    } catch (error) {
      if (error && error.code === "ENOENT") {
        return { safe: true, exists: false, realPath: current, errors: [] };
      }
      return { safe: false, errors: ["path_component_unreadable"] };
    }
    if (stat.isSymbolicLink()) return { safe: false, errors: ["symlink_component_rejected"] };
    let componentReal;
    try {
      componentReal = fs.realpathSync.native(current);
    } catch {
      return { safe: false, errors: ["path_component_unresolvable"] };
    }
    if (!isPathInside(rootReal, componentReal)) {
      return { safe: false, errors: ["path_resolves_outside_repository"] };
    }
    if (index < segments.length - 1 && !stat.isDirectory()) {
      return { safe: false, errors: ["non_directory_parent_component"] };
    }
    current = componentReal;
  }
  return { safe: true, exists: true, realPath: current, errors: [] };
}

function validateDevelopmentTaskQueue(queue, branch = ALLOWED_BRANCH) {
  const errors = [];
  if (!isPlainObject(queue)) return ["queue must be an object"];
  const allowedQueueKeys = new Set(["version", "branch", "enabled", "maxTasksPerRun", "tasks"]);
  for (const key of Object.keys(queue)) if (!allowedQueueKeys.has(key)) errors.push(`queue has unsupported field: ${key}`);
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
    const allowedTaskKeys = new Set(["id", "title", "status", "validationProfile", "allowedPaths", "acceptanceCriteria", "dependencies"]);
    for (const key of Object.keys(task)) if (!allowedTaskKeys.has(key)) errors.push(`${prefix} has unsupported field: ${key}`);
    if (typeof task.id !== "string" || !/^[A-Z][A-Z0-9-]{2,63}$/.test(task.id)) errors.push(`${prefix}.id is invalid`);
    else if (ids.has(task.id)) errors.push(`${prefix}.id must be unique`);
    else ids.add(task.id);
    if (typeof task.title !== "string" || task.title.trim().length < 5 || task.title.length > 160) errors.push(`${prefix}.title is invalid`);
    if (!TASK_STATUSES.has(task.status)) errors.push(`${prefix}.status is invalid`);
    if (!VALIDATION_PROFILES.has(task.validationProfile)) errors.push(`${prefix}.validationProfile is invalid`);
    if (!Array.isArray(task.allowedPaths) || task.allowedPaths.length === 0 || task.allowedPaths.length > 12 || !task.allowedPaths.every(isSafeRepoPath) || new Set(task.allowedPaths).size !== task.allowedPaths.length) {
      errors.push(`${prefix}.allowedPaths contains an invalid or disallowed path`);
    }
    if (!Array.isArray(task.acceptanceCriteria) || task.acceptanceCriteria.length === 0 || task.acceptanceCriteria.length > 8 || !task.acceptanceCriteria.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= 300)) {
      errors.push(`${prefix}.acceptanceCriteria is invalid`);
    }
    if (task.dependencies !== undefined && (!Array.isArray(task.dependencies) || !task.dependencies.every((id) => typeof id === "string") || new Set(task.dependencies).size !== task.dependencies.length)) {
      errors.push(`${prefix}.dependencies is invalid or contains duplicates`);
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

function selectNextDevelopmentTask(
  queue,
  branch = ALLOWED_BRANCH,
  workerPolicyInput = DEFAULT_SINGLE_WORKER_POLICY_INPUT,
) {
  const queueErrors = validateDevelopmentTaskQueue(queue, branch);
  const workerPolicy = buildSingleWorkerPolicy(workerPolicyInput);
  const errors = [...queueErrors, ...workerPolicy.errors];
  if (errors.length > 0 || queue.enabled !== true || workerPolicy.executionAllowed !== true) {
    return { task: null, workerPolicy, errors };
  }
  const completed = new Set(queue.tasks.filter((task) => task.status === "done").map((task) => task.id));
  const task = queue.tasks.find((candidate) =>
    candidate.status === "pending" &&
    (candidate.dependencies ?? []).every((dependency) => completed.has(dependency))
  );
  return { task: task ?? null, workerPolicy, errors: [] };
}

module.exports = {
  ALLOWED_BRANCH,
  MAX_TASKS_PER_RUN,
  isSafeRepoPath,
  preflightAllowedRepoPath,
  validateDevelopmentTaskQueue,
  selectNextDevelopmentTask,
};
