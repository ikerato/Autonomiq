"use strict";

const assert = require("node:assert/strict");
const { gitBlobSha1, applySingleFileProposalPreview } = require("../scripts/development-agent/proposal_preview.cjs");
const {
  createProposalReviewRecord,
  verifyProposalReviewRecord,
} = require("../scripts/development-agent/proposal_review_record.cjs");

const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const baseSha = "a".repeat(40);
const path = "scripts/development-agent/example.cjs";
const baseContent = "module.exports = 1;\n";
const task = {
  id: "DEVAGENT-REVIEW-001",
  status: "pending",
  allowedPaths: ["scripts/development-agent/"],
};
const proposal = {
  version: 1,
  proposalId: "PROP-REVIEW-001",
  repository,
  branch,
  baseSha,
  taskId: task.id,
  summary: "Prepare one safe source change for owner review.",
  path,
  baseBlobSha: gitBlobSha1(baseContent),
  unifiedDiff: [
    `diff --git a/${path} b/${path}`,
    "index 1111111..2222222 100644",
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1 +1 @@",
    "-module.exports = 1;",
    "+module.exports = 2;",
  ].join("\n"),
};
const preview = applySingleFileProposalPreview({
  proposal, repository, branch, baseSha, task, baseFile: { path, content: baseContent },
});
assert.equal(preview.accepted, true);

const input = { proposal, previewResult: preview, repository, branch, baseSha, task,
  baseFile: { path, content: baseContent }, createdAt: 1800000000000 };
const result = createProposalReviewRecord(input);
assert.equal(result.accepted, true);
assert.equal(result.record.status, "awaiting_owner_review");
assert.equal(result.record.proposalSha256.length, 64);
assert.equal(result.record.recordSha256.length, 64);
assert.equal(result.record.preview.content, "module.exports = 2;\n");
assert.equal(result.approvalRequired, true);
assert.equal(result.executionAllowed, false);
assert.equal(result.sideEffectsPerformed, false);

function reorderObjectKeys(value) {
  if (Array.isArray(value)) return value.map(reorderObjectKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().reverse().map((key) => [key, reorderObjectKeys(value[key])]));
  }
  return value;
}
const jsonbRoundTripRecord = reorderObjectKeys(result.record);
const jsonbVerified = verifyProposalReviewRecord({ record: jsonbRoundTripRecord, repository, branch, baseSha, task });
assert.equal(jsonbVerified.accepted, true, "review hash must survive recursive JSONB object-key reordering");
assert.equal(jsonbVerified.recordSha256, result.record.recordSha256);

const verified = verifyProposalReviewRecord({ record: result.record, repository, branch, baseSha, task });
assert.equal(verified.accepted, true);
assert.equal(verified.proposalSha256, result.record.proposalSha256);
assert.equal(verified.recordSha256, result.record.recordSha256);
assert.equal(verified.executionAllowed, false);

const tamperedProposal = {
  ...result.record,
  proposal: { ...result.record.proposal, unifiedDiff: result.record.proposal.unifiedDiff + "\n+tampered" },
};
assert.equal(verifyProposalReviewRecord({ record: tamperedProposal, repository, branch, baseSha, task }).accepted, false);

const tamperedPreview = {
  ...result.record,
  preview: { ...result.record.preview, content: "module.exports = 999;\n" },
};
assert.equal(verifyProposalReviewRecord({ record: tamperedPreview, repository, branch, baseSha, task }).accepted, false);

const tamperedStatus = { ...result.record, status: "approved" };
assert.equal(verifyProposalReviewRecord({ record: tamperedStatus, repository, branch, baseSha, task }).accepted, false);

const staleBase = { ...result.record, proposal: { ...result.record.proposal, baseSha: "b".repeat(40) } };
assert.equal(verifyProposalReviewRecord({ record: staleBase, repository, branch, baseSha, task }).accepted, false);

const forgedPreview = {
  ...preview,
  preview: { ...preview.preview, content: "module.exports = 999;\\n",
    proposedBlobSha: gitBlobSha1("module.exports = 999;\\n") },
};
assert.equal(createProposalReviewRecord({ ...input, previewResult: forgedPreview }).accepted, false,
  "review record must recompute preview from the exact base blob and unified diff");

const badPreview = { ...preview, filesWritten: 1 };
assert.equal(createProposalReviewRecord({ ...input, previewResult: badPreview }).accepted, false);
assert.equal(createProposalReviewRecord({ ...input, createdAt: Number.NaN }).accepted, false);
assert.equal(createProposalReviewRecord({ ...input, task: { ...task, status: "blocked" } }).accepted, false);

console.log("Development agent proposal review record contract passed");
