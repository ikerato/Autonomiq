"use strict";

const crypto = require("node:crypto");
const { validateDevelopmentChangeProposal } = require("./proposal_contract.cjs");
const { hashDevelopmentProposal } = require("./owner_approval_contract.cjs");
const { gitBlobSha1, applySingleFileProposalPreview } = require("./proposal_preview.cjs");

const RECORD_KEYS = [
  "version", "reviewId", "status", "createdAt", "proposal",
  "proposalSha256", "preview", "approvalRequired", "executionAllowed",
  "sideEffectsPerformed", "recordSha256",
];
const PREVIEW_KEYS = ["path", "baseBlobSha", "proposedBlobSha", "content", "changedLines", "diffHunks"];
const MAX_REVIEW_CONTENT_BYTES = 1024 * 1024;

function recordPayload(record) {
  return Object.fromEntries(RECORD_KEYS.filter((key) => key !== "recordSha256").map((key) => [key, record[key]]));
}

function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map((key) =>
      JSON.stringify(key) + ":" + stableJson(value[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}

function hashReviewRecord(record) {
  return crypto.createHash("sha256").update(stableJson(recordPayload(record)), "utf8").digest("hex");
}

function reject(errors) {
  return {
    accepted: false,
    errors: [...new Set(errors)],
    record: null,
    approvalRequired: true,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

function createProposalReviewRecord({ proposal, previewResult, repository, branch, baseSha, task, baseFile, createdAt } = {}) {
  const errors = [];
  const validated = validateDevelopmentChangeProposal(proposal, { repository, branch, baseSha, task });
  if (!validated.accepted) errors.push(...validated.errors);
  if (!Number.isSafeInteger(createdAt) || createdAt < 0) errors.push("review_created_at_invalid");

  if (!previewResult || typeof previewResult !== "object" || Array.isArray(previewResult) ||
      previewResult.accepted !== true || previewResult.executable !== false ||
      previewResult.approvalRequired !== true || previewResult.sideEffectsPerformed !== false ||
      previewResult.filesWritten !== 0 || !previewResult.preview ||
      typeof previewResult.preview !== "object" || Array.isArray(previewResult.preview) ||
      Object.keys(previewResult.preview).some((key) => !PREVIEW_KEYS.includes(key)) ||
      PREVIEW_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(previewResult.preview, key))) {
    errors.push("review_preview_contract_invalid");
  } else {
    const preview = previewResult.preview;
    if (preview.path !== proposal?.path || preview.baseBlobSha !== proposal?.baseBlobSha ||
        !/^[a-f0-9]{40}$/i.test(preview.proposedBlobSha ?? "") ||
        typeof preview.content !== "string" ||
        Buffer.byteLength(preview.content, "utf8") > MAX_REVIEW_CONTENT_BYTES ||
        preview.content.includes("\0") || preview.content.includes("\r") ||
        gitBlobSha1(preview.content) !== preview.proposedBlobSha ||
        !Number.isSafeInteger(preview.changedLines) || preview.changedLines < 1 ||
        !Number.isSafeInteger(preview.diffHunks) || preview.diffHunks < 1 ||
        preview.diffHunks !== validated.proposal?.diffHunks) {
      errors.push("review_preview_mismatch");
    }
  }
  if (!baseFile || typeof baseFile !== "object" || Array.isArray(baseFile)) {
    errors.push("review_base_file_required");
  } else {
    const recomputed = applySingleFileProposalPreview({
      proposal, repository, branch, baseSha, task, baseFile,
    });
    if (!recomputed.accepted || !previewResult?.preview ||
        stableJson(recomputed.preview) !== stableJson(previewResult.preview)) {
      errors.push("review_preview_not_derived_from_exact_base_and_diff");
    }
  }
  if (errors.length) return reject(errors);

  const normalizedProposal = Object.fromEntries([
    "version", "proposalId", "repository", "branch", "baseSha", "taskId",
    "summary", "path", "baseBlobSha", "unifiedDiff",
  ].map((key) => [key, validated.proposal[key]]));
  const normalizedPreview = Object.fromEntries(PREVIEW_KEYS.map((key) => [key, previewResult.preview[key]]));
  const record = {
    version: 1,
    reviewId: "REV-" + normalizedProposal.proposalId.slice(5),
    status: "awaiting_owner_review",
    createdAt,
    proposal: normalizedProposal,
    proposalSha256: hashDevelopmentProposal(normalizedProposal),
    preview: normalizedPreview,
    approvalRequired: true,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
  record.recordSha256 = hashReviewRecord(record);
  return {
    accepted: true,
    errors: [],
    record,
    approvalRequired: true,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

function verifyProposalReviewRecord({ record, repository, branch, baseSha, task } = {}) {
  const errors = [];
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).some((key) => !RECORD_KEYS.includes(key)) ||
      RECORD_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(record, key))) {
    return reject(["review_record_schema_invalid"]);
  }
  if (record.version !== 1 || typeof record.reviewId !== "string" ||
      !/^REV-[A-Z0-9-]{3,48}$/.test(record.reviewId) ||
      record.status !== "awaiting_owner_review" ||
      !Number.isSafeInteger(record.createdAt) || record.createdAt < 0 ||
      record.approvalRequired !== true || record.executionAllowed !== false ||
      record.sideEffectsPerformed !== false) errors.push("review_record_state_invalid");

  const validated = validateDevelopmentChangeProposal(record.proposal, { repository, branch, baseSha, task });
  if (!validated.accepted) errors.push(...validated.errors);
  else {
    if (record.reviewId !== "REV-" + validated.proposal.proposalId.slice(5) ||
        record.proposalSha256 !== hashDevelopmentProposal(validated.proposal)) errors.push("review_record_proposal_hash_mismatch");
  }
  const preview = record.preview;
  if (!preview || typeof preview !== "object" || Array.isArray(preview) ||
      Object.keys(preview).some((key) => !PREVIEW_KEYS.includes(key)) ||
      PREVIEW_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(preview, key))) {
    errors.push("review_record_preview_schema_invalid");
  } else if (preview.path !== record.proposal?.path ||
      preview.baseBlobSha !== record.proposal?.baseBlobSha ||
      typeof preview.content !== "string" ||
      Buffer.byteLength(preview.content, "utf8") > MAX_REVIEW_CONTENT_BYTES ||
      preview.content.includes("\0") || preview.content.includes("\r") ||
      !/^[a-f0-9]{40}$/i.test(preview.proposedBlobSha ?? "") ||
      gitBlobSha1(preview.content) !== preview.proposedBlobSha ||
      !Number.isSafeInteger(preview.changedLines) || preview.changedLines < 1 ||
      !Number.isSafeInteger(preview.diffHunks) || preview.diffHunks !== validated.proposal?.diffHunks) {
    errors.push("review_record_preview_mismatch");
  }
  if (typeof record.recordSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(record.recordSha256) ||
      record.recordSha256 !== hashReviewRecord(record)) errors.push("review_record_hash_mismatch");

  if (errors.length) return reject(errors);
  return {
    accepted: true,
    errors: [],
    recordSha256: record.recordSha256,
    proposalSha256: record.proposalSha256,
    status: record.status,
    approvalRequired: true,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  MAX_REVIEW_CONTENT_BYTES,
  createProposalReviewRecord,
  hashReviewRecord,
  verifyProposalReviewRecord,
};
