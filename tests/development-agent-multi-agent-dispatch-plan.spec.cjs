"use strict";

const assert = require("node:assert/strict");
const { buildMultiAgentDispatchPlan, MAX_WORKERS, pathsOverlap } =
  require("../scripts/development-agent/multi_agent_dispatch_plan.cjs");

assert.equal(MAX_WORKERS, 3);
assert.equal(pathsOverlap("docs/", "docs/guide.md"), true);
assert.equal(pathsOverlap("docs/", "tests/"), false);

const preview = buildMultiAgentDispatchPlan({
  enabled: false,
  maxWorkers: 3,
  tasks: [
    { id: "TASK-DEV-001", role: "developer", status: "pending", priority: "high", mode: "write", allowedPaths: ["scripts/development-agent/"], dependencies: [] },
    { id: "TASK-QA-001", role: "qa", status: "pending", priority: "normal", mode: "read", allowedPaths: ["tests/"], dependencies: [] },
    { id: "TASK-SEC-001", role: "security", status: "pending", priority: "normal", mode: "read", allowedPaths: ["docs/"], dependencies: [] },
  ],
});
assert.equal(preview.state, "preview_paused");
assert.equal(preview.assignments.length, 3);
assert.deepEqual(preview.assignments.map((item) => item.taskId), ["TASK-DEV-001", "TASK-QA-001", "TASK-SEC-001"]);
assert.equal(preview.executionAllowed, false);
assert.equal(preview.sideEffectsPerformed, false);

const overlappingWrites = buildMultiAgentDispatchPlan({
  enabled: false, maxWorkers: 3,
  tasks: [
    { id: "TASK-DEV-002", role: "developer", status: "pending", priority: "high", mode: "write", allowedPaths: ["docs/"], dependencies: [] },
    { id: "TASK-DEV-003", role: "developer", status: "pending", priority: "normal", mode: "write", allowedPaths: ["docs/design.md"], dependencies: [] },
  ],
});
assert.equal(overlappingWrites.assignments.length, 1);
assert.deepEqual(overlappingWrites.conflicts, [{ taskId: "TASK-DEV-003", conflictsWith: "TASK-DEV-002", reason: "overlapping_write_scope" }]);

const dependency = buildMultiAgentDispatchPlan({
  enabled: false, maxWorkers: 2,
  tasks: [
    { id: "TASK-ARCH-001", role: "architect", status: "blocked", priority: "high", mode: "read", allowedPaths: ["docs/"], dependencies: [] },
    { id: "TASK-DEV-004", role: "developer", status: "pending", priority: "normal", mode: "write", allowedPaths: ["scripts/development-agent/"], dependencies: ["TASK-ARCH-001"] },
  ],
});
assert.equal(dependency.assignments.length, 0);
assert.ok(dependency.deferred.some((item) => item.taskId === "TASK-DEV-004" && item.reason === "dependency_not_complete"));

const tooManyWorkers = buildMultiAgentDispatchPlan({ enabled: false, maxWorkers: 4, tasks: [] });
assert.ok(tooManyWorkers.errors.includes("max_workers_out_of_range"));

const enabled = buildMultiAgentDispatchPlan({ enabled: true, maxWorkers: 2, tasks: [] });
assert.ok(enabled.errors.includes("multi_agent_dispatch_must_remain_disabled"));

const unsafeScope = buildMultiAgentDispatchPlan({
  enabled: false, maxWorkers: 1,
  tasks: [{ id: "TASK-DEV-005", role: "developer", status: "pending", priority: "high", mode: "write", allowedPaths: ["supabase/"], dependencies: [] }],
});
assert.ok(unsafeScope.errors.includes("task_schema_invalid"));

const duplicate = buildMultiAgentDispatchPlan({
  enabled: false, maxWorkers: 2,
  tasks: [
    { id: "TASK-DEV-006", role: "developer", status: "pending", priority: "high", mode: "write", allowedPaths: ["docs/"], dependencies: [] },
    { id: "TASK-DEV-006", role: "qa", status: "pending", priority: "normal", mode: "read", allowedPaths: ["tests/"], dependencies: [] },
  ],
});
assert.ok(duplicate.errors.includes("task_schema_invalid"));

const cycle = buildMultiAgentDispatchPlan({
  enabled: false, maxWorkers: 2,
  tasks: [
    { id: "TASK-DEV-007", role: "developer", status: "pending", priority: "high", mode: "write", allowedPaths: ["docs/"], dependencies: ["TASK-QA-007"] },
    { id: "TASK-QA-007", role: "qa", status: "pending", priority: "normal", mode: "read", allowedPaths: ["tests/"], dependencies: ["TASK-DEV-007"] },
  ],
});
assert.ok(cycle.errors.includes("task_dependency_cycle"));

console.log("Multi-agent dispatch planner contract passed");
