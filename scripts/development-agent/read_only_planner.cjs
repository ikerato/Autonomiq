"use strict";

const { ALLOWED_BRANCH, validateDevelopmentTaskQueue } = require("./task_queue.cjs");
const ALLOWED_REPOSITORY = "ikerato/Autonomiq";
const SIGNAL_KINDS = new Set(["ci_failure", "validation_gap", "documentation_drift", "blocked_dependency"]);
const PRIORITY = Object.freeze({ critical: 0, high: 1, normal: 2, low: 3 });

function buildReadOnlyDevelopmentPlan({ repository, branch, queue, ci, signals }) {
  const errors = [];
  if (repository !== ALLOWED_REPOSITORY) errors.push("repository_not_allowed");
  if (branch !== ALLOWED_BRANCH) errors.push("branch_not_allowed");
  errors.push(...validateDevelopmentTaskQueue(queue, branch));
  if (!ci || typeof ci !== "object" || Array.isArray(ci) ||
      !["success", "failure", "in_progress", "unknown"].includes(ci.status)) {
    errors.push("ci_status_invalid");
  }
  if (!Array.isArray(signals) || signals.length > 50) errors.push("signals_invalid");
  if (errors.length) {
    return { state: "blocked", selected: null, recommendations: [], executionAllowed: false, sideEffectsPerformed: false, errors };
  }

  const seen = new Set();
  const recommendations = [];
  for (const signal of signals) {
    if (!signal || typeof signal !== "object" || Array.isArray(signal) ||
        Object.keys(signal).some((key) => !["id", "kind", "priority", "summary", "sourcePath"].includes(key)) ||
        typeof signal.id !== "string" || !/^[A-Z0-9][A-Z0-9._-]{2,63}$/.test(signal.id) ||
        seen.has(signal.id) || !SIGNAL_KINDS.has(signal.kind) ||
        !Object.prototype.hasOwnProperty.call(PRIORITY, signal.priority) ||
        typeof signal.summary !== "string" || signal.summary.trim().length < 8 || signal.summary.length > 300 ||
        typeof signal.sourcePath !== "string" || !/^(?:docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]{1,250}$/.test(signal.sourcePath) ||
        signal.sourcePath.split("/").some((part) => ["", ".", "..", ".git", ".env", "secrets", "credentials"].includes(part.toLowerCase()))) {
      errors.push("signal_invalid");
      continue;
    }
    seen.add(signal.id);
    recommendations.push({
      signalId: signal.id,
      kind: signal.kind,
      priority: signal.priority,
      summary: signal.summary,
      evidencePath: signal.sourcePath,
      requiresOwnerApproval: signal.kind === "blocked_dependency",
      recommendedAction: ({
        ci_failure: "inspect_and_repair_ci",
        validation_gap: "add_or_strengthen_tests",
        documentation_drift: "reconcile_project_documentation",
        blocked_dependency: "request_owner_decision",
      })[signal.kind],
    });
  }
  if (errors.length) {
    return { state: "blocked", selected: null, recommendations: [], executionAllowed: false, sideEffectsPerformed: false, errors };
  }

  recommendations.sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority] || a.signalId.localeCompare(b.signalId));
  const selected = ci.status === "success"
    ? (recommendations.find((item) => item.requiresOwnerApproval === false) ?? null)
    : ci.status === "failure"
      ? (recommendations.find((item) => item.kind === "ci_failure") ?? null)
      : null;
  const ownerActions = recommendations.filter((item) => item.requiresOwnerApproval);
  const state = selected
    ? "planned_paused"
    : ci.status !== "success"
      ? "waiting_for_ci"
      : ownerActions.length ? "awaiting_owner" : "idle";
  return {
    state,
    selected,
    recommendations,
    queueEnabled: queue.enabled,
    ciStatus: ci.status,
    executionAllowed: false,
    sideEffectsPerformed: false,
    ownerApprovalRequired: !selected && ownerActions.length > 0,
    ownerActions,
    errors: [],
  };
}

module.exports = { buildReadOnlyDevelopmentPlan, ALLOWED_REPOSITORY, SIGNAL_KINDS };
