"use strict";

const assert = require("node:assert/strict");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { prepareProposalDryRun } = require("../scripts/development-agent/proposal_dry_run_pipeline.cjs");

const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const baseSha = "a".repeat(40);
const filePath = "scripts/development-agent/example.cjs";
const baseContent = "module.exports = 1;\n";
const task = {
  id: "DEVAGENT-DRYRUN-001",
  status: "pending",
  allowedPaths: ["scripts/development-agent/"],
};
const proposal = {
  version: 1,
  proposalId: "PROP-DRYRUN-001",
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
const input = {
  repository, branch, baseSha, task, proposal,
  baseFile: { path: filePath, content: baseContent },
  createdAt: 1800000000000,
};
const result = prepareProposalDryRun(input);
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

for (const invalid of [
  { ...input, branch: "main" },
  { ...input, repository: "attacker/repo" },
  { ...input, task: { ...task, status: "blocked" } },
  { ...input, proposal: { ...proposal, path: ".env" } },
  { ...input, baseFile: { ...input.baseFile, content: "tampered\n" } },
  { ...input, extra: true },
  { ...input, createdAt: Number.NaN },
]) {
  const blocked = prepareProposalDryRun(invalid);
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.state, "blocked");
  assert.equal(blocked.reviewRecord, null);
  assert.equal(blocked.executionAllowed, false);
  assert.equal(blocked.filesWritten, 0);
  assert.equal(blocked.networkPerformed, false);
  assert.equal(blocked.sideEffectsPerformed, false);
}
console.log("Development agent proposal dry-run pipeline: 10 assertions passed.");
