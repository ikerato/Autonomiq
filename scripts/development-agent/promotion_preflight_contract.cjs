"use strict";

const crypto = require("node:crypto");
const { hashDevelopmentProposal } = require("./owner_approval_contract.cjs");
const { verifyProposalReviewRecord } = require("./proposal_review_record.cjs");
const {
  buildSingleWorkerPolicy,
  DEFAULT_SINGLE_WORKER_POLICY_INPUT,
} = require("./single_worker_execution_policy.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const RECEIPT_KEYS = [
  "version", "reviewId", "approvalId", "proposalSha256", "diffSha256",
  "repository", "branch", "baseSha", "path", "ownerSubject", "consumedAt",
];

function sha256(value) {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function blocked(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    promotionPreflightPassed: false,
    promotionAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
    filesWritten: 0,
    commitsCreated: false,
    pushPerformed: false,
  };
}

/**
 * Local structural preflight only. This is not an authorization boundary:
 * a future server-side promotion endpoint must independently re-read the
 * persisted review, active owner, task, and atomically consumed nonce ledger.
 */
function buildPromotionPreflight(input, dependencies = {}) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => ![
        "proposal", "reviewRecord", "consumptionReceipt", "currentHead",
        "task", "nowMs",
      ].includes(key)) ||
      !["proposal", "reviewRecord", "consumptionReceipt", "currentHead", "task", "nowMs"]
        .every((key) => Object.prototype.hasOwnProperty.call(input, key))) {
    return blocked(["promotion_preflight_input_invalid"]);
  }

  if (!Number.isSafeInteger(input.nowMs) || input.nowMs < 0) {
    return blocked(["promotion_preflight_timestamp_invalid"]);
  }

  const proposal = input.proposal;
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    errors.push("proposal_invalid");
  } else {
    try {
      if (proposal.repository !== REPOSITORY) errors.push("repository_not_allowed");
      if (proposal.branch !== BRANCH) errors.push("branch_not_allowed");
      if (hashDevelopmentProposal(proposal) !== input.consumptionReceipt?.proposalSha256) {
        errors.push("consumed_proposal_hash_mismatch");
      }
      if (sha256(String(proposal.unifiedDiff ?? "")) !== input.consumptionReceipt?.diffSha256) {
        errors.push("consumed_diff_hash_mismatch");
      }
    } catch {
      errors.push("proposal_invalid");
    }
  }

  if (!input.task || typeof input.task !== "object" || Array.isArray(input.task) ||
      input.task.status !== "pending" || input.task.id !== proposal?.taskId ||
      !Array.isArray(input.task.allowedPaths) ||
      !input.task.allowedPaths.some((allowed) => typeof allowed === "string" &&
        (allowed.endsWith("/") ? proposal?.path?.startsWith(allowed) : proposal?.path === allowed))) {
    errors.push("task_not_pending_or_path_not_allowed");
  }

  if (typeof input.currentHead !== "string" || !/^[a-f0-9]{40}$/i.test(input.currentHead) ||
      input.currentHead !== proposal?.baseSha) {
    errors.push("current_head_does_not_match_approved_base");
  }

  const receipt = input.consumptionReceipt;
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
      Object.keys(receipt).length !== RECEIPT_KEYS.length + 2 ||
      Object.keys(receipt).some((key) => ![...RECEIPT_KEYS, "approvalVerified", "approvalConsumed"].includes(key)) ||
      [...RECEIPT_KEYS, "approvalVerified", "approvalConsumed"].some((key) =>
        !Object.prototype.hasOwnProperty.call(receipt, key))) {
    errors.push("consumption_receipt_schema_invalid");
  } else {
    if (receipt.version !== 1 || receipt.approvalVerified !== true || receipt.approvalConsumed !== true ||
        typeof receipt.reviewId !== "string" || !/^REV-[A-Z0-9-]{3,48}$/.test(receipt.reviewId) ||
        typeof receipt.approvalId !== "string" || !/^APR-[A-Z0-9-]{3,48}$/.test(receipt.approvalId) ||
        typeof receipt.proposalSha256 !== "string" || !/^[a-f0-9]{64}$/.test(receipt.proposalSha256) ||
        typeof receipt.diffSha256 !== "string" || !/^[a-f0-9]{64}$/.test(receipt.diffSha256) ||
        receipt.repository !== REPOSITORY || receipt.branch !== BRANCH ||
        receipt.baseSha !== proposal?.baseSha || receipt.path !== proposal?.path ||
        typeof receipt.ownerSubject !== "string" || !/^[0-9a-f-]{36}$/i.test(receipt.ownerSubject) ||
        !Number.isSafeInteger(receipt.consumedAt) || receipt.consumedAt < 0 ||
        receipt.consumedAt > input.nowMs) {
      errors.push("consumption_receipt_scope_invalid");
    }
  }

  const review = verifyProposalReviewRecord({
    record: input.reviewRecord,
    repository: REPOSITORY,
    branch: BRANCH,
    baseSha: proposal?.baseSha,
    task: input.task,
  });
  if (!review.accepted) errors.push("persisted_review_record_invalid");
  else if (receipt?.reviewId !== input.reviewRecord?.reviewId ||
      review.proposalSha256 !== receipt?.proposalSha256 ||
      review.proposalSha256 !== hashDevelopmentProposal(proposal)) {
    errors.push("review_receipt_binding_mismatch");
  }

  const workerPolicy = buildSingleWorkerPolicy(
    dependencies.workerPolicyInput ?? DEFAULT_SINGLE_WORKER_POLICY_INPUT,
  );
  if (workerPolicy.errors.length > 0 || workerPolicy.requestedAgents !== 1 ||
      workerPolicy.maxConcurrentModelCalls !== 1 || workerPolicy.modelCallsAllowed !== false) {
    errors.push("single_worker_policy_invalid");
  }

  if (errors.length) return blocked(errors);
  return {
    accepted: true,
    state: "preflight_passed_disabled",
    errors: [],
    reviewId: input.reviewRecord.reviewId,
    proposalSha256: review.proposalSha256,
    diffSha256: receipt.diffSha256,
    baseSha: proposal.baseSha,
    currentHead: input.currentHead,
    approvalId: receipt.approvalId,
    approvalConsumed: true,
    ownerSubject: receipt.ownerSubject,
    workerPolicy: {
      state: workerPolicy.state,
      requestedAgents: workerPolicy.requestedAgents,
      maxConcurrentModelCalls: workerPolicy.maxConcurrentModelCalls,
      modelCallsAllowed: false,
    },
    promotionPreflightPassed: true,
    promotionAllowed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
    filesWritten: 0,
    commitsCreated: false,
    pushPerformed: false,
    requiresServerLedgerRevalidation: true,
  };
}

module.exports = { buildPromotionPreflight, sha256 };
