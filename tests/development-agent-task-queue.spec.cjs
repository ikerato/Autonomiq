const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  ALLOWED_BRANCH,
  MAX_TASKS_PER_RUN,
  validateDevelopmentTaskQueue,
  selectNextDevelopmentTask,
  preflightAllowedRepoPath,
} = require("../scripts/development-agent/task_queue.cjs");
const { DEFAULT_SINGLE_WORKER_POLICY_INPUT } = require("../scripts/development-agent/single_worker_execution_policy.cjs");

const queuePath = path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json");
const queue = JSON.parse(fs.readFileSync(queuePath, "utf8"));

assert.deepEqual(validateDevelopmentTaskQueue(queue), [], "checked-in queue must satisfy the fail-closed contract");
const unknownQueueField = { ...structuredClone(queue), command: "node unsafe.js" };
assert.ok(validateDevelopmentTaskQueue(unknownQueueField).some((error) => error.includes("unsupported field")));

const unknownTaskField = structuredClone(queue);
unknownTaskField.tasks[0].environment = { SECRET: "must-not-be-accepted" };
assert.ok(validateDevelopmentTaskQueue(unknownTaskField).some((error) => error.includes("unsupported field")));

const duplicateAllowedPaths = structuredClone(queue);
duplicateAllowedPaths.tasks[0].allowedPaths = ["docs/", "docs/"];
assert.ok(validateDevelopmentTaskQueue(duplicateAllowedPaths).some((error) => error.includes("allowedPaths")));

const duplicateDependencies = structuredClone(queue);
duplicateDependencies.tasks[0].dependencies = ["DEVAGENT-000", "DEVAGENT-000"];
assert.ok(validateDevelopmentTaskQueue(duplicateDependencies).some((error) => error.includes("dependencies is invalid")));

assert.equal(ALLOWED_BRANCH, "feature/auth-recovery-test");
assert.equal(MAX_TASKS_PER_RUN, 1);

const blocked = selectNextDevelopmentTask(queue);
assert.equal(blocked.task, null, "blocked tasks must never be selected");
assert.deepEqual(blocked.errors, []);
assert.equal(blocked.workerPolicy.state, "preview_only");
assert.equal(blocked.workerPolicy.requestedAgents, 1);
assert.equal(blocked.workerPolicy.maxConcurrentModelCalls, 1);
assert.equal(blocked.workerPolicy.modelCallsAllowed, false);

const multiWorkerSelection = selectNextDevelopmentTask(runnable, ALLOWED_BRANCH, {
  ...DEFAULT_SINGLE_WORKER_POLICY_INPUT,
  requestedAgents: 2,
  maxConcurrentModelCalls: 2,
});
assert.equal(multiWorkerSelection.task, null);
assert.ok(multiWorkerSelection.errors.includes("single_agent_required"));
assert.ok(multiWorkerSelection.errors.includes("single_concurrent_model_call_required"));
assert.equal(multiWorkerSelection.workerPolicy.executionAllowed, false);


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

const allowedDirectoryRoots = structuredClone(runnable);
allowedDirectoryRoots.tasks[0].allowedPaths = ["scripts/development-agent/"];
assert.deepEqual(validateDevelopmentTaskQueue(allowedDirectoryRoots), []);

for (const unsafePath of [
  "../../supabase/config.toml", "docs/../supabase/config.toml", "docs/./private.md",
  "docs//private.md", "docs" + String.fromCharCode(92) + "private.md", "docs", "docs/" + "a".repeat(301), ".github/workflows/autonomiq-checks.yml",
  "docs/teѕt.md", "docs/.git/config", "docs/.env.local", "docs/credentials.json",
  "docs/node_modules/pkg/index.js", "DOCS/private.md",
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
cyclicDependencies.tasks.push({ ...cyclicDependencies.tasks[0], id: "DEVAGENT-002", dependencies: ["DEVAGENT-001"] });
assert.ok(validateDevelopmentTaskQueue(cyclicDependencies).some((error) => error.includes("acyclic")));

const selfDependency = structuredClone(runnable);
selfDependency.tasks[0].dependencies = ["DEVAGENT-001"];
assert.ok(validateDevelopmentTaskQueue(selfDependency).some((error) => error.includes("acyclic")));

// Filesystem preflight uses only a disposable temporary tree; repository files are never mutated.
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-path-preflight-"));
let outsideDirectory;
const linkedRoot = path.join(os.tmpdir(), "autonomiq-linked-root-" + process.pid);
try {
  fs.mkdirSync(path.join(tempRoot, "docs"));
  fs.mkdirSync(path.join(tempRoot, "scripts"));
  fs.mkdirSync(path.join(tempRoot, "scripts", "development-agent"));
  fs.writeFileSync(path.join(tempRoot, "docs", "safe.md"), "fixture");
  fs.writeFileSync(path.join(tempRoot, "outside.txt"), "fixture");

  assert.equal(preflightAllowedRepoPath(tempRoot, "docs/safe.md").safe, true);
  assert.equal(preflightAllowedRepoPath(tempRoot, "docs/new-file.md").safe, true);
  assert.equal(preflightAllowedRepoPath(tempRoot, "../../outside.txt").safe, false);

  fs.symlinkSync(path.join(tempRoot, "outside.txt"), path.join(tempRoot, "docs", "escape.md"));
  assert.deepEqual(preflightAllowedRepoPath(tempRoot, "docs/escape.md").errors, ["symlink_component_rejected"]);

  outsideDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-outside-"));
  fs.symlinkSync(outsideDirectory, path.join(tempRoot, "docs", "linked-dir"));
  assert.deepEqual(preflightAllowedRepoPath(tempRoot, "docs/linked-dir/escape.md").errors, ["symlink_component_rejected"]);

  fs.symlinkSync(tempRoot, linkedRoot);
  assert.deepEqual(preflightAllowedRepoPath(linkedRoot, "docs/safe.md").errors, ["repository_root_not_a_real_directory"]);
} finally {
  if (fs.existsSync(linkedRoot)) fs.unlinkSync(linkedRoot);
  if (outsideDirectory) fs.rmSync(outsideDirectory, { recursive: true, force: true });
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

console.log("Development agent task queue and filesystem preflight contract passed");
