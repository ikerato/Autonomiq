const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildReadOnlyRunnerReport, ALLOWED_REPOSITORY } = require("../scripts/development-agent/runner_bootstrap.cjs");

const queue = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json"),
  "utf8",
));

const paused = buildReadOnlyRunnerReport({
  repository: ALLOWED_REPOSITORY,
  branch: "feature/auth-recovery-test",
  enabled: "false",
  queue,
});
assert.equal(paused.state, "paused");
assert.equal(paused.reason, "queue_disabled");
assert.equal(paused.agentEnabled, false);
assert.equal(paused.executionAllowed, false);
assert.equal(paused.selectedTask, null);
assert.equal(paused.sideEffectsPerformed, false);
assert.equal(paused.workerPolicyValid, true);
assert.equal(paused.agentCount, 1);
assert.equal(paused.maxConcurrentModelCalls, 1);
assert.equal(paused.modelCallsAllowed, false);
assert.equal(paused.singleWorkerPolicy.paidFallback, false);
assert.equal(paused.singleWorkerPolicy.retryOnQuotaExhaustion, false);
assert.equal(paused.blockedCount, 1);

const killSwitchOn = buildReadOnlyRunnerReport({
  repository: ALLOWED_REPOSITORY,
  branch: "feature/auth-recovery-test",
  enabled: "true",
  queue,
});
assert.equal(killSwitchOn.state, "paused");
assert.equal(killSwitchOn.reason, "queue_disabled");
assert.equal(killSwitchOn.agentEnabled, true);
assert.equal(killSwitchOn.executionAllowed, false);
assert.equal(killSwitchOn.agentCount, 1);
assert.equal(killSwitchOn.modelCallsAllowed, false);

const wrongRepository = buildReadOnlyRunnerReport({
  repository: "someone-else/repository",
  branch: "feature/auth-recovery-test",
  enabled: "true",
  queue,
});
assert.equal(wrongRepository.state, "blocked");
assert.ok(wrongRepository.errors.includes("repository_not_allowed"));
assert.equal(wrongRepository.executionAllowed, false);

const wrongBranch = buildReadOnlyRunnerReport({
  repository: ALLOWED_REPOSITORY,
  branch: "main",
  enabled: "true",
  queue,
});
assert.equal(wrongBranch.state, "blocked");
assert.ok(wrongBranch.errors.includes("branch_not_allowed"));
assert.equal(wrongBranch.executionAllowed, false);

const malformedQueue = buildReadOnlyRunnerReport({
  repository: ALLOWED_REPOSITORY,
  branch: "feature/auth-recovery-test",
  enabled: "true",
  queue: { version: 99, enabled: true, tasks: [] },
});
assert.equal(malformedQueue.state, "blocked");
assert.equal(malformedQueue.queueValid, false);
assert.equal(malformedQueue.executionAllowed, false);

console.log("Development agent read-only bootstrap contract passed");
