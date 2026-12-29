"use strict";

const assert = require("node:assert/strict");
const { createReadOnlyTaskDraft, verifyReadOnlyTaskDraft } = require("../scripts/development-agent/read_only_task_draft.cjs");

const selected = {
  signalId: "TEST-GAP-004",
  kind: "validation_gap",
  priority: "high",
  summary: "A new development-agent integration boundary needs stronger regression tests.",
  evidencePath: "tests/development-agent-synthetic-task-cycle.spec.cjs",
  requiresOwnerApproval: false,
  recommendedAction: "add_or_strengthen_tests",
};
const plan = {
  state: "planned_paused",
  selected,
  queueEnabled: false,
  executionAllowed: false,
  sideEffectsPerformed: false,
};
const input = {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  plan,
  createdAt: 1800000000000,
};
const result = createReadOnlyTaskDraft(input);
assert.equal(result.accepted, true);
assert.equal(result.state, "awaiting_owner_review");
assert.match(result.taskDraft.taskDraftId, /^TASK-DRAFT-[A-F0-9]{16}$/);
assert.equal(result.taskDraft.sourceSignalId, selected.signalId);
assert.equal(result.taskDraft.status, "draft");
assert.equal(result.taskDraft.validationProfile, "node-contract-only");
assert.deepEqual(result.taskDraft.allowedPaths, [selected.evidencePath]);
assert.equal(result.taskDraft.requiresOwnerApproval, true);
assert.equal(result.taskDraft.queueMutationAllowed, false);
assert.equal(result.taskDraft.executionAllowed, false);
assert.equal(result.taskDraft.sideEffectsPerformed, false);
assert.equal(result.verification.accepted, true);
assert.equal(verifyReadOnlyTaskDraft(result.taskDraft).accepted, true);
assert.equal(verifyReadOnlyTaskDraft(null).error, "task_draft_schema_invalid");
assert.equal(verifyReadOnlyTaskDraft([]).error, "task_draft_schema_invalid");

const repeat = createReadOnlyTaskDraft(input);
assert.equal(repeat.taskDraft.taskDraftId, result.taskDraft.taskDraftId);
assert.equal(repeat.taskDraft.draftSha256, result.taskDraft.draftSha256);

const docsPlan = {
  ...plan,
  selected: {
    ...selected,
    signalId: "DOC-DRIFT-004",
    kind: "documentation_drift",
    summary: "Project master documentation needs a verified state reconciliation.",
    evidencePath: "docs/AUTONOMIQ_MASTER.md",
    recommendedAction: "reconcile_project_documentation",
  },
};
const docs = createReadOnlyTaskDraft({ ...input, plan: docsPlan });
assert.equal(docs.accepted, true);
assert.equal(docs.taskDraft.validationProfile, "docs-only");

const ciPlan = {
  ...plan,
  selected: {
    ...selected,
    signalId: "CI-FAIL-004",
    kind: "ci_failure",
    summary: "Latest branch CI failed and needs a bounded investigation.",
    evidencePath: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
    recommendedAction: "inspect_and_repair_ci",
  },
};
assert.equal(createReadOnlyTaskDraft({ ...input, plan: ciPlan }).accepted, true);

const blockedCases = [
  [{ ...input, branch: "main" }, "branch_not_allowed"],
  [{ ...input, repository: "attacker/repo" }, "repository_not_allowed"],
  [{ ...input, plan: { ...plan, state: "waiting_for_ci" } }, "read_only_plan_not_eligible"],
  [{ ...input, plan: { ...plan, queueEnabled: true } }, "read_only_plan_not_eligible"],
  [{ ...input, plan: { ...plan, selected: { ...selected, requiresOwnerApproval: true } } }, "signal_requires_owner_decision"],
  [{ ...input, plan: { ...plan, selected: { ...selected, evidencePath: ".env" } } }, "selected_signal_invalid"],
  [{ ...input, plan: { ...plan, selected: { ...selected, recommendedAction: "run_shell" } } }, "signal_kind_or_action_not_supported"],
  [{ ...input, plan: { ...plan, selected: { ...selected, command: "rm -rf" } } }, "selected_signal_schema_invalid"],
  [{ ...input, createdAt: Number.NaN }, "task_draft_timestamp_invalid"],
  [{ ...input, extra: true }, "task_draft_input_schema_invalid"],
];
for (const [candidate, expected] of blockedCases) {
  const blocked = createReadOnlyTaskDraft(candidate);
  assert.equal(blocked.accepted, false);
  assert.ok(blocked.errors.includes(expected), JSON.stringify(blocked.errors));
  assert.equal(blocked.queueMutationAllowed, false);
  assert.equal(blocked.executionAllowed, false);
  assert.equal(blocked.sideEffectsPerformed, false);
}

const tampered = { ...result.taskDraft, title: "Tampered task" };
assert.equal(verifyReadOnlyTaskDraft(tampered).error, "task_draft_hash_mismatch");
console.log("Development agent read-only task draft intake: passed.");
