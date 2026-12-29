"use strict";

const crypto = require("node:crypto");
const { createReadOnlyTaskDraft } = require("./read_only_task_draft.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const INPUT_KEYS = ["repository", "branch", "observerResult", "createdAt"];

function reject(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    taskDraft: null,
    observationRecord: null,
    requiresOwnerApproval: true,
    queueMutationAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

function observationPayload(record) {
  return {
    version: record.version,
    repository: record.repository,
    branch: record.branch,
    branchHeadSha: record.branchHeadSha,
    ciRunId: record.ciRunId,
    ciStatus: record.ciStatus,
    signalId: record.signalId,
    taskDraftId: record.taskDraftId,
    taskDraftSha256: record.taskDraftSha256,
    createdAt: record.createdAt,
  };
}

function verifyObservationRecord(record) {
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).some((key) => ![...Object.keys(observationPayload(record)), "recordSha256"].includes(key)) ||
      Object.keys(record).length !== Object.keys(observationPayload(record)).length + 1) {
    return { accepted: false, error: "observation_record_schema_invalid" };
  }
  if (record.repository !== REPOSITORY || record.branch !== BRANCH ||
      !/^[a-f0-9]{40}$/.test(record.branchHeadSha ?? "") ||
      typeof record.ciRunId !== "string" || record.ciRunId.length < 1 || record.ciRunId.length > 64 ||
      record.ciStatus !== "success" ||
      typeof record.signalId !== "string" || typeof record.taskDraftId !== "string" ||
      !/^[a-f0-9]{64}$/.test(record.taskDraftSha256 ?? "") ||
      !Number.isSafeInteger(record.createdAt) || record.createdAt < 0) {
    return { accepted: false, error: "observation_record_policy_invalid" };
  }
  const expected = crypto.createHash("sha256").update(JSON.stringify(observationPayload(record)), "utf8").digest("hex");
  if (record.recordSha256 !== expected) return { accepted: false, error: "observation_record_hash_mismatch" };
  return { accepted: true, error: null, recordSha256: expected };
}

function createReadOnlyObserverTaskDraft(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !INPUT_KEYS.includes(key)) ||
      INPUT_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    return reject(["observer_draft_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return reject(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return reject(["branch_not_allowed"]);
  if (!Number.isSafeInteger(input.createdAt) || input.createdAt < 0) return reject(["observer_draft_timestamp_invalid"]);

  const observed = input.observerResult;
  if (!observed || typeof observed !== "object" || Array.isArray(observed) ||
      observed.state !== "planned_paused" || observed.sideEffectsPerformed !== false ||
      !observed.collection || observed.collection.state !== "collected" ||
      observed.collection.sideEffectsPerformed !== false ||
      !observed.plan || observed.plan.state !== "planned_paused" ||
      observed.plan.queueEnabled !== false || observed.plan.executionAllowed !== false ||
      observed.plan.sideEffectsPerformed !== false ||
      !observed.snapshot || typeof observed.snapshot !== "object" || Array.isArray(observed.snapshot)) {
    return reject(["observer_result_not_eligible"]);
  }

  const { collection, plan, snapshot } = observed;
  if (collection.ci?.status !== "success" ||
      typeof collection.ci.runId !== "string" || collection.ci.runId.length < 1 || collection.ci.runId.length > 64 ||
      collection.ci.headSha !== snapshot.branchHeadSha ||
      snapshot.latestCiStatus !== "success" || snapshot.latestRunId !== collection.ci.runId ||
      typeof snapshot.branchHeadSha !== "string" || !/^[a-f0-9]{40}$/.test(snapshot.branchHeadSha)) {
    return reject(["observer_snapshot_ci_binding_invalid"]);
  }
  if (!plan.selected || typeof plan.selected !== "object" || Array.isArray(plan.selected)) {
    return reject(["observer_plan_has_no_selected_signal"]);
  }
  const selected = plan.selected;
  const matchingSignal = Array.isArray(collection.signals)
    ? collection.signals.find((signal) =>
      signal && signal.id === selected.signalId &&
      signal.kind === selected.kind &&
      signal.summary === selected.summary &&
      signal.sourcePath === selected.evidencePath)
    : null;
  if (!matchingSignal) return reject(["selected_signal_not_in_observer_collection"]);

  const draft = createReadOnlyTaskDraft({
    repository: input.repository,
    branch: input.branch,
    plan,
    createdAt: input.createdAt,
  });
  if (!draft.accepted) return { ...draft, observationRecord: null };

  const payload = {
    version: 1,
    repository: REPOSITORY,
    branch: BRANCH,
    branchHeadSha: snapshot.branchHeadSha,
    ciRunId: collection.ci.runId,
    ciStatus: collection.ci.status,
    signalId: selected.signalId,
    taskDraftId: draft.taskDraft.taskDraftId,
    taskDraftSha256: draft.taskDraft.draftSha256,
    createdAt: input.createdAt,
  };
  const observationRecord = {
    ...payload,
    recordSha256: crypto.createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex"),
  };
  const verification = verifyObservationRecord(observationRecord);
  if (!verification.accepted) return reject([verification.error]);

  return {
    accepted: true,
    state: "awaiting_owner_review",
    taskDraft: draft.taskDraft,
    observationRecord,
    verification,
    requiresOwnerApproval: true,
    queueMutationAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  createReadOnlyObserverTaskDraft,
  verifyObservationRecord,
};
