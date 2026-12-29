"use strict";

const fs = require("node:fs");
const path = require("node:path");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const STATUSES = new Set(["needs_audit", "pending", "in_progress", "blocked", "complete"]);

function validateRoadmap(roadmap) {
  const errors = [];
  if (!roadmap || typeof roadmap !== "object" || Array.isArray(roadmap)) return ["roadmap_invalid"];
  if (roadmap.schemaVersion !== 1 || roadmap.repository !== REPOSITORY ||
      roadmap.workingBranch !== BRANCH || roadmap.productionBranch !== "main") errors.push("roadmap_context_invalid");
  if (!Array.isArray(roadmap.phases) || roadmap.phases.length < 1 || roadmap.phases.length > 100) return [...errors, "roadmap_phases_invalid"];
  const ids = new Set();
  for (const phase of roadmap.phases) {
    if (!phase || typeof phase !== "object" || Array.isArray(phase) ||
        typeof phase.id !== "string" || !/^[A-Z0-9][A-Z0-9-]{2,40}$/.test(phase.id) ||
        ids.has(phase.id) || typeof phase.name !== "string" || phase.name.trim().length < 3 ||
        !["internal_agent", "owner_control_plane", "customer_saas", "autonomiq_business", "release"].includes(phase.domain) ||
        !STATUSES.has(phase.status) || !Array.isArray(phase.dependsOn) ||
        !Array.isArray(phase.acceptance) || phase.acceptance.length < 1 ||
        !(phase.ownerGate === null || typeof phase.ownerGate === "string")) {
      errors.push("roadmap_phase_invalid");
      continue;
    }
    ids.add(phase.id);
  }
  for (const phase of roadmap.phases) {
    if (Array.isArray(phase?.dependsOn) && phase.dependsOn.some((id) => !ids.has(id))) errors.push("roadmap_dependency_unknown");
  }
  if (errors.length) return [...new Set(errors)];
  const byId = new Map(roadmap.phases.map((phase) => [phase.id, phase]));
  const visiting = new Set(), visited = new Set();
  function visit(id) {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    for (const dependency of byId.get(id).dependsOn) if (!visit(dependency)) return false;
    visiting.delete(id);
    visited.add(id);
    return true;
  }
  for (const id of byId.keys()) if (!visit(id)) return ["roadmap_dependency_cycle"];
  return [];
}

function buildRoadmapPlan(roadmap) {
  const errors = validateRoadmap(roadmap);
  if (errors.length) return {
    state: "blocked", selected: null, blockedTasks: [], errors,
    executionAllowed: false, sideEffectsPerformed: false,
  };
  const byId = new Map(roadmap.phases.map((phase) => [phase.id, phase]));
  const complete = new Set(roadmap.phases.filter((phase) => phase.status === "complete").map((phase) => phase.id));
  const eligible = roadmap.phases.filter((phase) =>
    ["needs_audit", "pending", "in_progress"].includes(phase.status) &&
    phase.dependsOn.every((id) => complete.has(id)) &&
    phase.ownerGate === null
  );
  const blockedTasks = roadmap.phases.filter((phase) =>
    phase.status !== "complete" &&
    (phase.ownerGate !== null || phase.dependsOn.some((id) => !complete.has(id)))
  ).map((phase) => ({
    id: phase.id,
    reason: phase.ownerGate ? "owner_approval_required" : "dependencies_incomplete",
    unmetDependencies: phase.dependsOn.filter((id) => !complete.has(id)),
    ownerGate: phase.ownerGate,
  }));
  const selected = eligible[0] ?? null;
  return {
    state: selected ? "planned_paused" : "waiting_for_owner_or_dependency",
    selected: selected ? {
      id: selected.id,
      name: selected.name,
      domain: selected.domain,
      status: selected.status,
      nextAction: selected.status === "needs_audit" ? "audit_existing_implementation_and_ci" : selected.status === "in_progress" ? "resume_in_progress_task_and_close_acceptance_gaps" : "inspect_context_then_implement",
      dependsOn: selected.dependsOn,
      acceptance: selected.acceptance,
    } : null,
    blockedTasks,
    roadmapPhaseCount: roadmap.phases.length,
    completeCount: complete.size,
    executionAllowed: false,
    sideEffectsPerformed: false,
    ownerApprovalRequired: selected === null,
    errors: [],
  };
}

function loadRoadmap() {
  const roadmapPath = path.join(__dirname, "..", "..", ".github", "autonomiq-development-roadmap.json");
  return JSON.parse(fs.readFileSync(roadmapPath, "utf8"));
}

if (require.main === module) {
  try {
    const plan = buildRoadmapPlan(loadRoadmap());
    process.stdout.write(JSON.stringify(plan, null, 2) + "\n");
    if (plan.state === "blocked") process.exitCode = 1;
  } catch {
    process.stderr.write("Development roadmap planning failed; details withheld.\n");
    process.exitCode = 1;
  }
}

module.exports = { buildRoadmapPlan, validateRoadmap };
