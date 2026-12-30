"use strict";

const assert = require("node:assert/strict");
const {
  hashDevelopmentProposal,
  signOwnerApprovalForTrustedServer,
  verifyOwnerApproval,\n  APPROVAL_LIFETIME_MS,
} = require("../scripts/development-agent/owner_approval_contract.cjs");

const nowMs = 1800000000000;
const signingKey = "synthetic-test-signing-key-that-is-at-least-32-bytes";
const proposal = {
  version: 1,
  proposalId: "PROP-AGENT-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha: "a".repeat(40),
  taskId: "DEVAGENT-TEST",
  summary: "Add one safe test-only change proposal.",
  path: "tests/example.spec.cjs",
  baseBlobSha: "b".repeat(40),
  unifiedDiff: "diff --git a/tests/example.spec.cjs b/tests/example.spec.cjs\n--- a/tests/example.spec.cjs\n+++ b/tests/example.spec.cjs\n@@ -1 +1 @@\n-old\n+new",
};
const approval = {
  version: 1,
  approvalId: "APR-OWNER-001",
  proposalSha256: hashDevelopmentProposal(proposal),
  repository: proposal.repository,
  branch: proposal.branch,
  baseSha: proposal.baseSha,
  path: proposal.path,
  ownerSubject: "owner:synthetic-test",
  issuedAt: nowMs - 1000,
  expiresAt: nowMs + 299000,
  nonce: "c".repeat(32),
};
approval.signature = signOwnerApprovalForTrustedServer(approval, signingKey);

const valid = verifyOwnerApproval({
  proposal, approval, signingKey, nowMs, nonceState: "unused",
});
assert.equal(valid.verified, true);
assert.equal(APPROVAL_LIFETIME_MS, 5 * 60 * 1000);
assert.equal(valid.executionAllowed, false);
assert.equal(valid.sideEffectsPerformed, false);

const changedProposal = { ...proposal, unifiedDiff: proposal.unifiedDiff + "\n+tampered" };
assert.equal(verifyOwnerApproval({
  proposal: changedProposal, approval, signingKey, nowMs, nonceState: "unused",
}).verified, false);

assert.equal(verifyOwnerApproval({
  proposal, approval, signingKey, nowMs, nonceState: "used",
}).errors.includes("approval_replay_detected"), true);

assert.equal(verifyOwnerApproval({
  proposal, approval, signingKey, nowMs, nonceState: "unknown",
}).verified, false);

const expired = { ...approval, expiresAt: nowMs - 1 };
expired.signature = signOwnerApprovalForTrustedServer(expired, signingKey);
assert.equal(verifyOwnerApproval({
  proposal, approval: expired, signingKey, nowMs, nonceState: "unused",
}).verified, false);

const scopeMismatch = { ...approval, path: "docs/other.md" };
scopeMismatch.signature = signOwnerApprovalForTrustedServer(scopeMismatch, signingKey);
assert.equal(verifyOwnerApproval({
  proposal, approval: scopeMismatch, signingKey, nowMs, nonceState: "unused",
}).verified, false);

const badSignature = { ...approval, signature: "0".repeat(64) };
assert.equal(verifyOwnerApproval({
  proposal, approval: badSignature, signingKey, nowMs, nonceState: "unused",
}).verified, false);

const extraField = { ...approval, approvedByEmail: "not-allowed@example.test" };
extraField.signature = signOwnerApprovalForTrustedServer(extraField, signingKey);
assert.equal(verifyOwnerApproval({
  proposal, approval: extraField, signingKey, nowMs, nonceState: "unused",
}).verified, false);

assert.throws(() => signOwnerApprovalForTrustedServer(approval, "short"), /approval_signing_key_invalid/);

console.log("Development agent owner approval contract passed");
