"use strict";

const assert = require("node:assert/strict");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { createProposalReviewRecord } = require("../scripts/development-agent/proposal_review_record.cjs");
const { hashDevelopmentProposal } = require("../scripts/development-agent/owner_approval_contract.cjs");
const { buildPromotionPreflight, sha256 } = require("../scripts/development-agent/promotion_preflight_contract.cjs");
const { DEFAULT_SINGLE_WORKER_POLICY_INPUT } = require("../scripts/development-agent/single_worker_execution_policy.cjs");

const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const baseSha = "a".repeat(40);
const filePath = "scripts/development-agent/example.cjs";
const baseContent = "module.exports = 1;\n";
const task = {
  id: "DEVAGENT-PROMOTION-001",
  status: "pending",
  allowedPaths: ["scripts/development-agent/"],
};
const proposal = {
  version: 1,
  proposalId: "PROP-PROMOTION-001",
  repository,
  branch,
  baseSha,
  taskId: task.id,
  summary: "Prepare one isolated source change for owner review.",
  path: filePath,
  baseBlobSha: gitBlobSha1(baseContent),
  unifiedDiff: [
    `diff --git a/${filePath} b/${filePath}`,
    "index 1111111..2222222 100644",
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    "@@ -1 +1 @@",
    "-module.exports = 1;",
    "+module.exports = 2;",
  ].join("\n"),
};
const previewResult = {
  accepted: true,
  executable: false,
  approvalRequired: true,
  sideEffectsPerformed: false,
  filesWritten: 0,
  preview: {
    path: filePath,
    baseBlobSha: proposal.baseBlobSha,
    proposedBlobSha: gitBlobSha1("module.exports = 2;\n"),
    content: "module.exports = 2;\n",
    changedLines: 2,
    diffHunks: 1,
  },
};
const review = createProposalReviewRecord({
  proposal, previewResult, repository, branch, baseSha, task,
  baseFile: { path: filePath, content: baseContent }, createdAt: 1800000000000,
});
assert.equal(review.accepted, true);
const nowMs = 1800000001000;
const receipt = {
  version: 1,
  approvalVerified: true,
  approvalConsumed: true,
  reviewId: review.record.reviewId,
  approvalId: "APR-PROMOTION-001",
  proposalSha256: hashDevelopmentProposal(proposal),
  diffSha256: sha256(proposal.unifiedDiff),
  repository,
  branch,
  baseSha,
  path: filePath,
  ownerSubject: "11111111-1111-4111-8111-111111111111",
  consumedAt: nowMs,
};
const input = {
  proposal,
  reviewRecord: review.record,
  consumptionReceipt: receipt,
  currentHead: baseSha,
  task,
  nowMs,
};
const ready = buildPromotionPreflight(input);
assert.equal(ready.accepted, true, JSON.stringify(ready));
assert.equal(ready.state, "preflight_passed_disabled");
assert.equal(ready.promotionPreflightPassed, true);
assert.equal(ready.promotionAllowed, false);
assert.equal(ready.executionAllowed, false);
assert.equal(ready.sideEffectsPerformed, false);
assert.equal(ready.filesWritten, 0);
assert.equal(ready.commitsCreated, false);
assert.equal(ready.pushPerformed, false);
assert.equal(ready.requiresServerLedgerRevalidation, true);

const invalidCases = [
  [{ ...input, currentHead: "b".repeat(40) }, "current_head_does_not_match_approved_base"],
  [{ ...input, task: { ...task, status: "blocked" } }, "task_not_pending_or_path_not_allowed"],
  [{ ...input, consumptionReceipt: { ...receipt, diffSha256: "f".repeat(64) } }, "consumed_diff_hash_mismatch"],
  [{ ...input, consumptionReceipt: { ...receipt, ownerSubject: "not-an-owner" } }, "consumption_receipt_scope_invalid"],
  [{ ...input, consumptionReceipt: { ...receipt, approvalConsumed: false } }, "consumption_receipt_scope_invalid"],
  [{ ...input, reviewRecord: { ...review.record, status: "approved" } }, "persisted_review_record_invalid"],
  [{ ...input, proposal: { ...proposal, unifiedDiff: proposal.unifiedDiff + "\n+tampered" } }, "consumed_proposal_hash_mismatch"],
  [{ ...input, nowMs: nowMs - 1 }, "consumption_receipt_scope_invalid"],
];
for (const [candidate, expectedError] of invalidCases) {
  const result = buildPromotionPreflight(candidate);
  assert.equal(result.accepted, false, JSON.stringify(result));
  assert.ok(result.errors.includes(expectedError), JSON.stringify(result.errors));
  assert.equal(result.promotionAllowed, false);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.filesWritten, 0);
}
const multiWorker = buildPromotionPreflight(input, {
  workerPolicyInput: {
    ...DEFAULT_SINGLE_WORKER_POLICY_INPUT,
    requestedAgents: 2,
    maxConcurrentModelCalls: 2,
  },
});
assert.equal(multiWorker.accepted, false);
assert.ok(multiWorker.errors.includes("single_worker_policy_invalid"));
assert.equal(multiWorker.promotionAllowed, false);

console.log("Development agent disabled promotion preflight contract passed");
