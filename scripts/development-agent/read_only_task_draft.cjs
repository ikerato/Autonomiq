"use strict";

const crypto = require("node:crypto");
const { isSafeRepoPath } = require("./task_queue.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const INPUT_KEYS = ["repository", "branch", "plan", "createdAt"];
const SELECTED_KEYS = ["signalId", "kind", "priority", "summary", "evidencePath", "requiresOwnerApproval", "recommendedAction"];
const ACTIONS = Object.freeze({
  ci_failure: "inspect_and_repair_ci",
  validation_gap: "add_or_strengthen_tests",
  documentation_drift: "reconcile_project_documentation",
});

function reject(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    taskDraft: null,
    requiresOwnerApproval: true,
    queueMutationAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

function draftPayload(draft) {
  return {
    version: draft.version,
    taskDraftId: draft.taskDraftId,
    sourceSignalId: draft.sourceSignalId,
    repository: draft.repository,
    branch: draft.branch,
    title: draft.title,
    status: draft.status,
    validationProfile: draft.validationProfile,
    allowedPaths: draft.allowedPaths,
    acceptanceCriteria: draft.acceptanceCriteria,
    createdAt: draft.createdAt,
    requiresOwnerApproval: draft.requiresOwnerApproval,
    queueMutationAllowed: draft.queueMutationAllowed,
    executionAllowed: draft.executionAllowed,
    sideEffectsPerformed: draft.sideEffectsPerformed,
  };
}

function verifyReadOnlyTaskDraft(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
    return { accepted: false, error: "task_draft_schema_invalid" };
  }
  const keys = [...Object.keys(draftPayload(draft)), "draftSha256"];
  if (!draft || typeof draft !== "object" || Array.isArray(draft) ||
      Object.keys(draft).length !== keys.length ||
      Object.keys(draft).some((key) => !keys.includes(key)) ||
      keys.some((key) => !Object.prototype.hasOwnProperty.call(draft, key))) {
    return { accepted: false, error: "task_draft_schema_invalid" };
  }
  const expected = crypto.createHash("sha256").update(JSON.stringify(draftPayload(draft)), "utf8").digest("hex");
  if (draft.draftSha256 !== expected) return { accepted: false, error: "task_draft_hash_mismatch" };
  if (draft.repository !== REPOSITORY || draft.branch !== BRANCH ||
      draft.status !== "draft" || draft.requiresOwnerApproval !== true ||
      draft.queueMutationAllowed !== false || draft.executionAllowed !== false ||
      draft.sideEffectsPerformed !== false || !Array.isArray(draft.allowedPaths) ||
      draft.allowedPaths.length !== 1 || !isSafeRepoPath(draft.allowedPaths[0]) ||
      !Array.isArray(draft.acceptanceCriteria) || draft.acceptanceCriteria.length !== 1) {
    return { accepted: false, error: "task_draft_policy_invalid" };
  }
  return { accepted: true, error: null, draftSha256: expected };
}

function createReadOnlyTaskDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !INPUT_KEYS.includes(key)) ||
      INPUT_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    return reject(["task_draft_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return reject(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return reject(["branch_not_allowed"]);
  if (!Number.isSafeInteger(input.createdAt) || input.createdAt < 0) return reject(["task_draft_timestamp_invalid"]);

  const plan = input.plan;
  if (!plan || typeof plan !== "object" || Array.isArray(plan) ||
      plan.state !== "planned_paused" || plan.executionAllowed !== false ||
      plan.sideEffectsPerformed !== false || plan.queueEnabled !== false ||
      !plan.selected || typeof plan.selected !== "object" || Array.isArray(plan.selected)) {
    return reject(["read_only_plan_not_eligible"]);
  }
  const selected = plan.selected;
  if (Object.keys(selected).some((key) => !SELECTED_KEYS.includes(key)) ||
      SELECTED_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(selected, key))) {
    return reject(["selected_signal_schema_invalid"]);
  }
  if (selected.requiresOwnerApproval !== false) return reject(["signal_requires_owner_decision"]);
  if (!Object.prototype.hasOwnProperty.call(ACTIONS, selected.kind) ||
      selected.recommendedAction !== ACTIONS[selected.kind]) {
    return reject(["signal_kind_or_action_not_supported"]);
  }
  if (typeof selected.signalId !== "string" || !/^[A-Z0-9][A-Z0-9._-]{2,63}$/.test(selected.signalId) ||
      typeof selected.summary !== "string" || selected.summary.trim().length < 8 ||
      selected.summary.length > 300 || !isSafeRepoPath(selected.evidencePath)) {
    return reject(["selected_signal_invalid"]);
  }

  const validationProfile = selected.evidencePath.startsWith("docs/") ? "docs-only" : "node-contract-only";
  const titlePrefix = ({
    ci_failure: "Investigate development CI failure: ",
    validation_gap: "Address development validation gap: ",
    documentation_drift: "Reconcile project documentation: ",
  })[selected.kind];
  const title = (titlePrefix + selected.summary.trim()).slice(0, 160);
  const payload = {
    version: 1,
    taskDraftId: "TASK-DRAFT-" + crypto.createHash("sha256")
      .update([selected.signalId, selected.kind, selected.evidencePath, selected.summary].join("\\0"))
      .digest("hex").slice(0, 16).toUpperCase(),
    sourceSignalId: selected.signalId,
    repository: REPOSITORY,
    branch: BRANCH,
    title,
    status: "draft",
    validationProfile,
    allowedPaths: [selected.evidencePath],
    acceptanceCriteria: [
      "Review the verified evidence at " + selected.evidencePath + " and confirm the underlying issue before proposing any change.",
    ],
    createdAt: input.createdAt,
    requiresOwnerApproval: true,
    queueMutationAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
  const taskDraft = {
    ...payload,
    draftSha256: crypto.createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex"),
  };
  const verification = verifyReadOnlyTaskDraft(taskDraft);
  if (!verification.accepted) return reject([verification.error]);
  return {
    accepted: true,
    state: "awaiting_owner_review",
    taskDraft,
    verification,
    requiresOwnerApproval: true,
    queueMutationAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = { createReadOnlyTaskDraft, verifyReadOnlyTaskDraft };
