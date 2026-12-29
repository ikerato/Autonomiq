"use strict";

const assert = require("node:assert/strict");
const {
  gitBlobSha1,
  applySingleFileProposalPreview,
} = require("../scripts/development-agent/proposal_preview.cjs");

const baseContent = "const value = 1;\nmodule.exports = value;\n";
const path = "scripts/development-agent/example.cjs";
const baseSha = "a".repeat(40);
const task = {
  id: "DEVAGENT-TEST",
  status: "pending",
  allowedPaths: ["scripts/development-agent/"],
};
const unifiedDiff = [
  `diff --git a/${path} b/${path}`,
  "index 1111111..2222222 100644",
  `--- a/${path}`,
  `+++ b/${path}`,
  "@@ -1,2 +1,2 @@",
  " const value = 1;",
  "-module.exports = value;",
  "+module.exports = value + 1;",
].join("\n");
const proposal = {
  version: 1,
  proposalId: "PROP-PREVIEW-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  taskId: task.id,
  summary: "Preview a single safe source-file change without writing it.",
  path,
  baseBlobSha: gitBlobSha1(baseContent),
  unifiedDiff,
};
const context = {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  task,
  baseFile: { path, content: baseContent },
};

const preview = applySingleFileProposalPreview({ proposal, ...context });
assert.equal(preview.accepted, true);
assert.equal(preview.preview.content, "const value = 1;\nmodule.exports = value + 1;\n");
assert.equal(preview.preview.baseBlobSha, gitBlobSha1(baseContent));
assert.equal(preview.preview.proposedBlobSha, gitBlobSha1(preview.preview.content));
assert.equal(preview.preview.changedLines, 2);
assert.equal(preview.preview.diffHunks, 1);
assert.equal(preview.executable, false);
assert.equal(preview.approvalRequired, true);
assert.equal(preview.sideEffectsPerformed, false);
assert.equal(preview.filesWritten, 0);

const reject = (candidate, extra = {}) => {
  const result = applySingleFileProposalPreview({ proposal: candidate, ...context, ...extra });
  assert.equal(result.accepted, false);
  assert.equal(result.preview, null);
  assert.equal(result.executable, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.sideEffectsPerformed, false);
  assert.equal(result.filesWritten, 0);
  return result.errors;
};

assert.ok(reject({ ...proposal, baseBlobSha: "b".repeat(40) }).includes("base_blob_sha_mismatch"));
const changedBase = baseContent.replace("value = 1", "value = 9");
const changedBaseProposal = { ...proposal, baseBlobSha: gitBlobSha1(changedBase) };
assert.ok(reject(changedBaseProposal, { baseFile: { path, content: changedBase } }).includes("preview_context_mismatch"));
assert.ok(reject(proposal, { baseFile: { path, content: changedBase } }).includes("base_blob_sha_mismatch"));
assert.ok(reject(proposal, { baseFile: { path: "docs/not-the-target.md", content: baseContent } }).includes("base_file_path_mismatch"));
assert.ok(reject({ ...proposal, branch: "main" }).includes("branch_mismatch"));
assert.ok(reject(proposal, { task: { ...task, status: "blocked" } }).includes("task_not_eligible"));
assert.ok(reject(proposal, { baseFile: { path, content: baseContent + "\0" } }).includes("base_file_content_invalid"));
assert.ok(reject(proposal, { baseFile: { path, content: baseContent, unexpected: true } }).includes("base_file_snapshot_invalid"));

const insertionDiff = [
  `diff --git a/${path} b/${path}`,
  "index 1111111..2222222 100644",
  `--- a/${path}`,
  `+++ b/${path}`,
  "@@ -0,0 +1 @@",
  "+// generated preview only",
].join("\n");
const insertionProposal = {
  ...proposal,
  unifiedDiff: insertionDiff,
  baseBlobSha: gitBlobSha1(baseContent),
};
const inserted = applySingleFileProposalPreview({ proposal: insertionProposal, ...context });
assert.equal(inserted.accepted, true);
assert.equal(inserted.preview.content, "// generated preview only\n" + baseContent);
assert.equal(inserted.filesWritten, 0);


const emptyDiff = [
  `diff --git a/${path} b/${path}`,
  "index e69de29..2222222 100644",
  `--- a/${path}`,
  `+++ b/${path}`,
  "@@ -0,0 +1 @@",
  "+first line",
].join("\n");
const emptyProposal = {
  ...proposal,
  baseBlobSha: gitBlobSha1(""),
  unifiedDiff: emptyDiff,
};
const emptyPreview = applySingleFileProposalPreview({
  proposal: emptyProposal,
  ...context,
  baseFile: { path, content: "" },
});
assert.equal(emptyPreview.accepted, true);
assert.equal(emptyPreview.preview.content, "first line");
assert.equal(emptyPreview.filesWritten, 0);

console.log("Development agent pure proposal preview contract passed");
