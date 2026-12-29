"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createGitCheckout } = require("./helpers/development-agent-git-fixture.cjs");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { attestGitCheckout, verifyGitPathBlob } = require("../scripts/development-agent/checkout_git_attestation.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-git-attestation-"));
const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const trackedPath = "scripts/development-agent/fixture.cjs";
const content = "module.exports = 'verified';\n";
let commitSha;

function run(overrides = {}) {
  return attestGitCheckout({ repository, branch, repositoryRoot: root, expectedCommitSha: commitSha, ...overrides });
}

try {
  fs.mkdirSync(path.dirname(path.join(root, trackedPath)), { recursive: true });
  fs.writeFileSync(path.join(root, trackedPath), content);
  const fixture = createGitCheckout(root, { [trackedPath]: content });
  commitSha = fixture.commitSha;

  const valid = run();
  assert.equal(valid.accepted, true);
  assert.equal(valid.attestation.commitSha, commitSha);
  assert.equal(valid.attestation.treeSha, fixture.treeSha);
  assert.equal(valid.attestation.headVerified, true);
  assert.equal(valid.attestation.commitObjectVerified, true);
  assert.equal(valid.attestation.treeObjectVerified, true);
  assert.equal(valid.attestation.remoteCount, 0);
  assert.equal(valid.networkPerformed, false);
  assert.equal(valid.filesWritten, 0);
  assert.equal(valid.commitsCreated, false);
  assert.equal(valid.sideEffectsPerformed, false);

  const blob = verifyGitPathBlob({
    repositoryRoot: root, treeSha: fixture.treeSha,
    filePath: trackedPath, expectedBlobSha: gitBlobSha1(content),
  });
  assert.equal(blob.accepted, true);
  assert.equal(blob.blobSha, gitBlobSha1(content));
  assert.equal(verifyGitPathBlob({
    repositoryRoot: root, treeSha: fixture.treeSha,
    filePath: trackedPath, expectedBlobSha: "a".repeat(40),
  }).error, "git_path_blob_mismatch");
  assert.equal(verifyGitPathBlob({
    repositoryRoot: root, treeSha: fixture.treeSha,
    filePath: "scripts/missing.cjs", expectedBlobSha: "a".repeat(40),
  }).error, "git_path_not_tracked");
  assert.equal(verifyGitPathBlob({
    repositoryRoot: root, treeSha: fixture.treeSha,
    filePath: "../outside", expectedBlobSha: "a".repeat(40),
  }).error, "git_path_blob_input_invalid");

  const invalidCases = [
    [{ repository: "attacker/repo" }, "repository_not_allowed"],
    [{ branch: "main" }, "branch_not_allowed"],
    [{ expectedCommitSha: "not-a-sha" }, "expected_commit_sha_invalid"],
    [{ expectedCommitSha: "a".repeat(40) }, "git_head_mismatch"],
    [{ repositoryRoot: path.join(root, "missing") }, "git_metadata_unavailable"],
  ];
  for (const [override, expected] of invalidCases) {
    const result = run(override);
    assert.equal(result.accepted, false);
    assert.equal(result.error, expected);
    assert.equal(result.attestation, null);
    assert.equal(result.sideEffectsPerformed, false);
  }

  const configPath = path.join(root, ".git", "config");
  const config = fs.readFileSync(configPath, "utf8");
  fs.writeFileSync(configPath, config + '\n[remote "origin"]\n url = https://github.com/ikerato/Autonomiq.git\n');
  assert.equal(run().error, "git_remote_not_allowed");
  fs.writeFileSync(configPath, config);

  const headPath = path.join(root, ".git", "HEAD");
  fs.writeFileSync(headPath, "ref: refs/heads/feature/auth-recovery-test\n");
  assert.equal(run().error, "git_head_not_detached_commit");
  fs.writeFileSync(headPath, commitSha + "\n");

  const objectPath = path.join(root, ".git", "objects", commitSha.slice(0, 2), commitSha.slice(2));
  const objectBytes = fs.readFileSync(objectPath);
  fs.writeFileSync(objectPath, Buffer.from("tampered"));
  assert.equal(run().error, "git_checkout_attestation_failed");
  fs.writeFileSync(objectPath, objectBytes);

  const gitDirectory = path.join(root, ".git");
  const backup = path.join(root, ".git-backup");
  fs.renameSync(gitDirectory, backup);
  fs.symlinkSync(backup, gitDirectory);
  assert.equal(run().error, "git_metadata_not_real_directory");
  fs.unlinkSync(gitDirectory);
  fs.renameSync(backup, gitDirectory);

  console.log("Development agent Git checkout attestation: passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
