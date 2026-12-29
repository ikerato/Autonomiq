"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildReadOnlyTaskSnapshot } = require("../scripts/development-agent/read_only_task_snapshot.cjs");

const queuePath = path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json");
const queue = JSON.parse(fs.readFileSync(queuePath, "utf8"));
const current = buildReadOnlyTaskSnapshot(queue);
assert.equal(current.state, "paused");
assert.equal(current.queueValid, true);
assert.equal(current.queueEnabled, false);
assert.equal(current.taskCount, 1);
assert.equal(current.pendingCount, 0);
assert.equal(current.blockedCount, 1);
assert.deepEqual(current.taskStatuses, [{ id: "DEVAGENT-001", status: "blocked" }]);
assert.equal(current.selectedTask, null);
assert.equal(current.executionAllowed, false);
assert.equal(current.sideEffectsPerformed, false);
assert.deepEqual(current.errors, []);

const pendingButPaused = structuredClone(queue);
pendingButPaused.tasks[0].status = "pending";
const pendingSnapshot = buildReadOnlyTaskSnapshot(pendingButPaused);
assert.equal(pendingSnapshot.state, "paused");
assert.equal(pendingSnapshot.pendingCount, 1);
assert.equal(pendingSnapshot.selectedTask, null, "pending work must not be selected while the queue is disabled");

const enabledQueue = structuredClone(pendingButPaused);
enabledQueue.enabled = true;
const enabledSnapshot = buildReadOnlyTaskSnapshot(enabledQueue);
assert.equal(enabledSnapshot.state, "blocked");
assert.equal(enabledSnapshot.queueValid, false);
assert.equal(enabledSnapshot.selectedTask, null);
assert.equal(enabledSnapshot.executionAllowed, false);

const wrongBranch = buildReadOnlyTaskSnapshot(queue, "main");
assert.equal(wrongBranch.state, "blocked");
assert.ok(wrongBranch.errors.some((error) => error.includes("restricted")));

const invalidScope = structuredClone(queue);
invalidScope.tasks[0].allowedPaths = ["supabase/functions/"];
assert.equal(buildReadOnlyTaskSnapshot(invalidScope).state, "blocked");

console.log("Read-only development task snapshot contract passed");
