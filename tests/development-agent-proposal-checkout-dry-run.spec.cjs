"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { prepareProposalDryRunFromCheckout } = require("../scripts/development-agent/proposal_checkout_dry_run.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-checkout-dry-run-"));
const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const baseSha = "b".repeat(40);
const filePath = "scripts/development-agent/example.cjs";
const baseContent = "module.exports = 1;\n";
const task = { id: "DEVAGENT-CHECKOUT-001", status: "pending", allowedPaths: ["scripts/development-agent/"] };
const proposal = {
  version: 1, proposalId: "PROP-CHECKOUT-001", repository, branch, baseSha,
  taskId: task.id, summary: "Prepare a checked-out source change for owner review.",
  path: filePath, baseBlobSha: gitBlobSha1(baseContent),
  unifiedDiff: [
    `diff --git a/${filePath} b/${filePath}`,
    "index 1111111..2222222 100644",
    `--- a/${filePath}`, `+++ b/${filePath}`,
    "@@ -1 +1 @@", "-module.exports = 1;", "+module.exports = 2;",
  ].join("\n"),
};

try {
  const target = path.join(root, filePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, baseContent);

  const result = prepareProposalDryRunFromCheckout({
    repository, branch, baseSha, checkoutCommitSha: baseSha,
    repositoryRoot: root, task, proposal, createdAt: 1800000000000,
  });
  assert.equal(result.accepted, true);
  assert.equal(result.state, "awaiting_owner_review");
  assert.equal(result.reviewRecord.preview.content, "module.exports = 2;\n");
  assert.equal(result.verification.accepted, true);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.diffsApplied, false);
  assert.equal(result.filesWritten, 0);
  assert.equal(result.commitsCreated, false);
  assert.equal(result.networkPerformed, false);
  assert.equal(result.sideEffectsPerformed, false);

  const mismatchedCommit = prepareProposalDryRunFromCheckout({
    repository, branch, baseSha, checkoutCommitSha: "c".repeat(40),
    repositoryRoot: root, task, proposal, createdAt: 1800000000000,
  });
  assert.equal(mismatchedCommit.accepted, false);
  assert.ok(mismatchedCommit.errors.includes("checkout_base_sha_mismatch"));

  fs.writeFileSync(target, "tampered\n");
  const changedBase = prepareProposalDryRunFromCheckout({
    repository, branch, baseSha, checkoutCommitSha: baseSha,
    repositoryRoot: root, task, proposal, createdAt: 1800000000000,
  });
  assert.equal(changedBase.accepted, false);
  assert.ok(changedBase.errors.includes("base_blob_sha_mismatch"));
  assert.equal(changedBase.executionAllowed, false);
  assert.equal(changedBase.filesWritten, 0);
  console.log("Development agent checkout-to-review dry run: 17 assertions passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
