"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildReadOnlyDevelopmentPlan, ALLOWED_REPOSITORY } = require("../scripts/development-agent/read_only_planner.cjs");
const queue = JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json"), "utf8"));
const base = {
 repository: ALLOWED_REPOSITORY,
 branch: "feature/auth-recovery-test",
 queue,
 ci: { status: "success" },
 signals: [
  { id: "DOC-DRIFT-01", kind: "documentation_drift", priority: "normal", summary: "Project documentation requires reconciliation.", sourcePath: "docs/AUTONOMIQ_MASTER.md" },
  { id: "TEST-GAP-01", kind: "validation_gap", priority: "high", summary: "A new integration boundary needs stronger regression tests.", sourcePath: "tests/development-agent-benchmark-runner.spec.cjs" },
  { id: "OWNER-DECISION-01", kind: "blocked_dependency", priority: "critical", summary: "A protected action requires an explicit owner decision.", sourcePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md" },
 ],
};
const plan = buildReadOnlyDevelopmentPlan(base);
assert.equal(plan.state, "planned_paused");
assert.equal(plan.selected.signalId, "TEST-GAP-01");
assert.equal(plan.selected.recommendedAction, "add_or_strengthen_tests");
assert.equal(plan.ownerApprovalRequired, false);
assert.equal(plan.ownerActions.length, 1);
assert.equal(plan.ownerActions[0].signalId, "OWNER-DECISION-01");
assert.equal(plan.executionAllowed, false);
assert.equal(plan.sideEffectsPerformed, false);
assert.equal(plan.queueEnabled, false);
assert.equal(plan.recommendations.length, 3);

const waiting = buildReadOnlyDevelopmentPlan({ ...base, ci: { status: "in_progress" } });
assert.equal(waiting.state, "waiting_for_ci");
assert.equal(waiting.selected, null);
assert.equal(waiting.executionAllowed, false);

const unsafeSignal = buildReadOnlyDevelopmentPlan({ ...base, signals: [{ ...base.signals[0], sourcePath: ".env" }] });
assert.equal(unsafeSignal.state, "blocked");
assert.equal(unsafeSignal.selected, null);
assert.deepEqual(unsafeSignal.recommendations, []);

const unknownField = buildReadOnlyDevelopmentPlan({ ...base, signals: [{ ...base.signals[0], command: "rm -rf" }] });
assert.equal(unknownField.state, "blocked");

const wrongBranch = buildReadOnlyDevelopmentPlan({ ...base, branch: "main" });
assert.equal(wrongBranch.state, "blocked");
assert.equal(wrongBranch.executionAllowed, false);

const malformedQueue = buildReadOnlyDevelopmentPlan({ ...base, queue: { enabled: true } });
assert.equal(malformedQueue.state, "blocked");
assert.equal(malformedQueue.executionAllowed, false);

const failedCI = buildReadOnlyDevelopmentPlan({ ...base, ci: { status: "failure" } });
assert.equal(failedCI.state, "waiting_for_ci");
assert.equal(failedCI.selected, null);

const onlyOwnerAction = buildReadOnlyDevelopmentPlan({
 ...base,
 signals: [base.signals[2]],
});
assert.equal(onlyOwnerAction.state, "awaiting_owner");
assert.equal(onlyOwnerAction.selected, null);
assert.equal(onlyOwnerAction.ownerApprovalRequired, true);


const repairCI = buildReadOnlyDevelopmentPlan({
 ...base,
 ci: { status: "failure" },
 signals: [{
  id: "CI-FAIL-01",
  kind: "ci_failure",
  priority: "high",
  summary: "The latest AUTONOMIQ development branch checks did not pass.",
  sourcePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
 }],
});
assert.equal(repairCI.state, "planned_paused");
assert.equal(repairCI.selected.recommendedAction, "inspect_and_repair_ci");
assert.equal(repairCI.executionAllowed, false);

console.log("Development agent read-only planner contract passed");
