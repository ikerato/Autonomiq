const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  ALLOWED_BRANCH,
  MAX_TASKS_PER_RUN,
  validateDevelopmentTaskQueue,
  selectNextDevelopmentTask,
} = require("../scripts/development-agent/task_queue.cjs");

const queuePath = path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json");
const queue = JSON.parse(fs.readFileSync(queuePath, "utf8"));

assert.deepEqual(validateDevelopmentTaskQueue(queue), [], "checked-in queue must satisfy the fail-closed contract");
assert.equal(ALLOWED_BRANCH, "feature/auth-recovery-test");
assert.equal(MAX_TASKS_PER_RUN, 1);

const blocked = selectNextDevelopmentTask(queue);
assert.equal(blocked.task, null, "blocked tasks must never be selected");
assert.deepEqual(blocked.errors, []);

const runnable = structuredClone(queue);
runnable.tasks[0].status = "pending";
assert.equal(selectNextDevelopmentTask(runnable).task, null, "disabled queue must never select work");
assert.deepEqual(selectNextDevelopmentTask(runnable).errors, []);

const attemptedEnable = structuredClone(runnable);
attemptedEnable.enabled = true;
assert.equal(selectNextDevelopmentTask(attemptedEnable).task, null);
assert.ok(selectNextDevelopmentTask(attemptedEnable).errors.some((error) => error.includes("disabled")));

const dependencyBlocked = structuredClone(runnable);
dependencyBlocked.tasks[0].dependencies = ["DEVAGENT-000"];
assert.ok(validateDevelopmentTaskQueue(dependencyBlocked).some((error) => error.includes("unknown dependency")));

// Explicit directory roots are accepted only when they are allowlisted.
// A single trailing slash is not treated as an empty path segment.
const allowedDirectoryRoots = structuredClone(runnable);
allowedDirectoryRoots.tasks[0].allowedPaths = ["scripts/development-agent/"];
assert.deepEqual(validateDevelopmentTaskQueue(allowedDirectoryRoots), []);

for (const unsafePath of [
  "../../supabase/config.toml",
  "docs/../supabase/config.toml",
  "docs/./private.md",
  "docs//private.md",
  "docs",
  "docs/" + "a".repeat(301),
  ".github/workflows/autonomiq-checks.yml",
]) {
  const candidate = structuredClone(runnable);
  candidate.tasks[0].allowedPaths = [unsafePath];
  assert.ok(validateDevelopmentTaskQueue(candidate).some((error) => error.includes("allowedPaths")), unsafePath);
}

const wrongBranch = validateDevelopmentTaskQueue(runnable, "main");
assert.ok(wrongBranch.some((error) => error.includes("restricted")));

const enabledQueue = structuredClone(runnable);
enabledQueue.enabled = true;
assert.ok(validateDevelopmentTaskQueue(enabledQueue).some((error) => error.includes("disabled")));

const multipleTasks = structuredClone(runnable);
multipleTasks.maxTasksPerRun = 2;
assert.ok(validateDevelopmentTaskQueue(multipleTasks).some((error) => error.includes("exactly 1")));

const duplicateIds = structuredClone(runnable);
duplicateIds.tasks.push({ ...duplicateIds.tasks[0] });
assert.ok(validateDevelopmentTaskQueue(duplicateIds).some((error) => error.includes("unique")));

const cyclicDependencies = structuredClone(runnable);
cyclicDependencies.tasks[0].dependencies = ["DEVAGENT-002"];
cyclicDependencies.tasks.push({
  ...cyclicDependencies.tasks[0],
  id: "DEVAGENT-002",
  dependencies: ["DEVAGENT-001"],
});
assert.ok(validateDevelopmentTaskQueue(cyclicDependencies).some((error) => error.includes("acyclic")));

const selfDependency = structuredClone(runnable);
selfDependency.tasks[0].dependencies = ["DEVAGENT-001"];
assert.ok(validateDevelopmentTaskQueue(selfDependency).some((error) => error.includes("acyclic")));

console.log("Development agent task queue contract passed");
