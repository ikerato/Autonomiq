"use strict";

const assert = require("node:assert/strict");
const { createReadOnlyObserverTaskDraft, verifyObservationRecord } = require("../scripts/development-agent/read_only_observer_task_draft.cjs");

const headSha = "a".repeat(40);
const signal = {
  id: "TEST-GAP-OBS-01",
  kind: "validation_gap",
  priority: "high",
  summary: "The agent task review boundary needs a regression test.",
  sourcePath: "tests/development-agent-read-only-task-draft.spec.cjs",
};
const selected = {
  signalId: signal.id,
  kind: signal.kind,
  priority: signal.priority,
  summary: signal.summary,
  evidencePath: signal.sourcePath,
  requiresOwnerApproval: false,
  recommendedAction: "add_or_strengthen_tests",
};
const observerResult = {
  state: "planned_paused",
  sideEffectsPerformed: false,
  collection: {
    state: "collected",
    ci: { status: "success", runId: "ci-run-123", headSha },
    signals: [signal],
    sideEffectsPerformed: false,
  },
  plan: {
    state: "planned_paused",
    selected,
    queueEnabled: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  },
  snapshot: {
    branchHeadSha: headSha,
    latestRunId: "ci-run-123",
    latestCiStatus: "success",
    ciRunCount: 1,
    trackedTestCount: 50,
    requiredTestCount: 24,
    queueEnabled: false,
    queuedTaskCount: 1,
  },
};
const input = {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  observerResult,
  createdAt: 1800000000000,
};
const result = createReadOnlyObserverTaskDraft(input);
assert.equal(result.accepted, true);
assert.equal(result.state, "awaiting_owner_review");
assert.equal(result.taskDraft.status, "draft");
assert.equal(result.taskDraft.sourceSignalId, signal.id);
assert.equal(result.observationRecord.branchHeadSha, headSha);
assert.equal(result.observationRecord.ciRunId, "ci-run-123");
assert.equal(result.observationRecord.ciStatus, "success");
assert.equal(result.observationRecord.taskDraftId, result.taskDraft.taskDraftId);
assert.equal(result.observationRecord.taskDraftSha256, result.taskDraft.draftSha256);
assert.equal(verifyObservationRecord(result.observationRecord).accepted, true);
assert.equal(result.requiresOwnerApproval, true);
assert.equal(result.queueMutationAllowed, false);
assert.equal(result.executionAllowed, false);
assert.equal(result.sideEffectsPerformed, false);

const tampered = { ...result.observationRecord, branchHeadSha: "b".repeat(40) };
assert.equal(verifyObservationRecord(tampered).error, "observation_record_hash_mismatch");
assert.equal(verifyObservationRecord(null).error, "observation_record_schema_invalid");
assert.equal(verifyObservationRecord([]).error, "observation_record_schema_invalid");

const stale = createReadOnlyObserverTaskDraft({
  ...input,
  observerResult: {
    ...observerResult,
    collection: { ...observerResult.collection, ci: { ...observerResult.collection.ci, headSha: "b".repeat(40) } },
  },
});
assert.equal(stale.accepted, false);
assert.ok(stale.errors.includes("observer_snapshot_ci_binding_invalid"));

const noExactCI = createReadOnlyObserverTaskDraft({
  ...input,
  observerResult: {
    ...observerResult,
    collection: { ...observerResult.collection, ci: { ...observerResult.collection.ci, status: "unknown" } },
    snapshot: { ...observerResult.snapshot, latestCiStatus: "unknown" },
    plan: { ...observerResult.plan, state: "waiting_for_ci", selected: null },
    state: "waiting_for_ci",
  },
});
assert.equal(noExactCI.accepted, false);
assert.ok(noExactCI.errors.includes("observer_result_not_eligible"));

const unrelatedSignal = createReadOnlyObserverTaskDraft({
  ...input,
  observerResult: { ...observerResult, collection: { ...observerResult.collection, signals: [] } },
});
assert.equal(unrelatedSignal.accepted, false);
assert.ok(unrelatedSignal.errors.includes("selected_signal_not_in_observer_collection"));

const ownerAction = createReadOnlyObserverTaskDraft({
  ...input,
  observerResult: {
    ...observerResult,
    plan: { ...observerResult.plan, selected: { ...selected, requiresOwnerApproval: true } },
  },
});
assert.equal(ownerAction.accepted, false);
assert.ok(ownerAction.errors.includes("signal_requires_owner_decision"));

const blockedCases = [
  [{ ...input, branch: "main" }, "branch_not_allowed"],
  [{ ...input, repository: "attacker/repo" }, "repository_not_allowed"],
  [{ ...input, extra: true }, "observer_draft_input_schema_invalid"],
  [{ ...input, createdAt: Number.NaN }, "observer_draft_timestamp_invalid"],
  [{ ...input, observerResult: { ...observerResult, sideEffectsPerformed: true } }, "observer_result_not_eligible"],
];
for (const [candidate, expected] of blockedCases) {
  const blocked = createReadOnlyObserverTaskDraft(candidate);
  assert.equal(blocked.accepted, false);
  assert.ok(blocked.errors.includes(expected), JSON.stringify(blocked.errors));
  assert.equal(blocked.queueMutationAllowed, false);
  assert.equal(blocked.executionAllowed, false);
  assert.equal(blocked.sideEffectsPerformed, false);
}
console.log("Development agent read-only observer-to-task-draft pipeline: passed.");
