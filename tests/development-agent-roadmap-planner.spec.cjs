"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const { buildRoadmapPlan, validateRoadmap } = require("../scripts/development-agent/roadmap_planner.cjs");

const roadmap = JSON.parse(fs.readFileSync(".github/autonomiq-development-roadmap.json", "utf8"));
assert.deepEqual(validateRoadmap(roadmap), []);
const plan = buildRoadmapPlan(roadmap);
assert.equal(plan.state, "planned_paused");
assert.equal(plan.selected.id, "PRODUCT-01");
assert.equal(plan.selected.nextAction, "resume_in_progress_task_and_close_acceptance_gaps");
assert.equal(plan.executionAllowed, false);
assert.equal(plan.sideEffectsPerformed, false);
assert.notEqual(plan.selected.id, "AGENT-01", "an in-progress or blocked phase must not be reselected");

const audit = structuredClone(roadmap);
audit.phases.find((phase) => phase.id === "PRODUCT-01").status = "needs_audit";
const auditPlan = buildRoadmapPlan(audit);
assert.equal(auditPlan.selected.id, "PRODUCT-01");
assert.equal(auditPlan.selected.nextAction, "audit_existing_implementation_and_ci");

const gated = structuredClone(roadmap);
gated.phases[0].ownerGate = "owner decision required";
const gatedPlan = buildRoadmapPlan(gated);
assert.equal(gatedPlan.selected.id, "PRODUCT-01", "planner should continue with an independent safe task");
assert.ok(gatedPlan.blockedTasks.some((task) => task.id === "AGENT-01" && task.reason === "owner_approval_required"));

const dependency = structuredClone(roadmap);
dependency.phases.find((phase) => phase.id === "PRODUCT-01").dependsOn = ["AGENT-01"];
const dependencyPlan = buildRoadmapPlan(dependency);
assert.equal(dependencyPlan.selected, null);
assert.equal(dependencyPlan.state, "waiting_for_owner_or_dependency");

const cycle = structuredClone(roadmap);
cycle.phases.find((phase) => phase.id === "AGENT-01").dependsOn = ["OCP-01"];
assert.ok(validateRoadmap(cycle).includes("roadmap_dependency_cycle"));

const wrongBranch = structuredClone(roadmap);
wrongBranch.workingBranch = "main";
assert.ok(validateRoadmap(wrongBranch).includes("roadmap_context_invalid"));

console.log("Development agent roadmap planner tests passed");
