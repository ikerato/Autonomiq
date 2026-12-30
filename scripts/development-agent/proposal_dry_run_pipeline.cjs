"use strict";

const { applySingleFileProposalPreview } = require("./proposal_preview.cjs");
const {
  createProposalReviewRecord,
  verifyProposalReviewRecord,
} = require("./proposal_review_record.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const INPUT_KEYS = new Set(["repository", "branch", "baseSha", "task", "proposal", "baseFile", "createdAt"]);

function reject(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    reviewRecord: null,
    approvalRequired: true,
    executionAllowed: false,
    diffsApplied: false,
    filesWritten: 0,
    commitsCreated: false,
    networkPerformed: false,
    sideEffectsPerformed: false,
  };
}

function prepareProposalDryRun(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !INPUT_KEYS.has(key)) ||
      [...INPUT_KEYS].some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    return reject(["dry_run_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return reject(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return reject(["branch_not_allowed"]);
  if (typeof input.baseSha !== "string" || !/^[a-f0-9]{40}$/.test(input.baseSha)) {
    return reject(["base_sha_invalid"]);
  }
  if (!input.task || typeof input.task !== "object" || Array.isArray(input.task) ||
      input.task.status !== "pending" || !Array.isArray(input.task.allowedPaths) ||
      input.task.allowedPaths.length < 1) {
    return reject(["task_not_pending_or_not_scoped"]);
  }
  if (!Number.isSafeInteger(input.createdAt) || input.createdAt < 0) {
    return reject(["dry_run_timestamp_invalid"]);
  }

  const preview = applySingleFileProposalPreview({
    proposal: input.proposal,
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    task: input.task,
    baseFile: input.baseFile,
  });
  if (!preview.accepted) return reject(preview.errors);

  const created = createProposalReviewRecord({
    proposal: input.proposal,
    previewResult: preview,
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    task: input.task,
    baseFile: input.baseFile,
    createdAt: input.createdAt,
  });
  if (!created.accepted) return reject(created.errors);

  const verified = verifyProposalReviewRecord({
    record: created.record,
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    task: input.task,
  });
  if (!verified.accepted) return reject(verified.errors);

  return {
    accepted: true,
    state: "awaiting_owner_review",
    reviewRecord: created.record,
    verification: verified,
    approvalRequired: true,
    executionAllowed: false,
    diffsApplied: false,
    filesWritten: 0,
    commitsCreated: false,
    networkPerformed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = { BRANCH, REPOSITORY, prepareProposalDryRun };
