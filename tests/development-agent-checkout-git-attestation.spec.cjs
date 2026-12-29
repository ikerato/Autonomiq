"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { attestGitCheckout } = require("../scripts/development-agent/checkout_git_attestation.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-git-attestation-"));
const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const file = path.join(root, "fixture.txt");

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
function run(overrides = {}) {
  return attestGitCheckout({
    repository, branch, repositoryRoot: root, expectedCommitSha: commitSha, ...overrides,
  });
}

try {
  git(["init", "--quiet", "-b", branch]);
  git(["config", "user.name", "AUTONOMIQ Synthetic Test"]);
  git(["config", "user.email", "synthetic@example.invalid"]);
  fs.writeFileSync(file, "synthetic fixture\n");
  git(["add", "fixture.txt"]);
  git(["commit", "--quiet", "-m", "synthetic checkout fixture"]);
  const commitSha = git(["rev-parse", "HEAD"]);
  const treeSha = git(["rev-parse", "HEAD^{tree}"]);

  const valid = attestGitCheckout({ repository, branch, repositoryRoot: root, expectedCommitSha: commitSha });
  assert.equal(valid.accepted, true);
  assert.equal(valid.attestation.commitSha, commitSha);
  assert.equal(valid.attestation.treeSha, treeSha);
  assert.equal(valid.attestation.clean, true);
  assert.equal(valid.attestation.remoteCount, 0);
  assert.equal(valid.networkPerformed, false);
  assert.equal(valid.filesWritten, 0);
  assert.equal(valid.commitsCreated, false);
  assert.equal(valid.sideEffectsPerformed, false);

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

  fs.writeFileSync(file, "dirty checkout\n");
  const dirty = run();
  assert.equal(dirty.accepted, false);
  assert.equal(dirty.error, "git_checkout_not_clean");
  git(["checkout", "--", "fixture.txt"]);

  git(["remote", "add", "origin", "https://github.com/ikerato/Autonomiq.git"]);
  const remote = run();
  assert.equal(remote.accepted, false);
  assert.equal(remote.error, "git_remote_not_allowed");
  git(["remote", "remove", "origin"]);

  const metadata = path.join(root, ".git");
  const backup = path.join(root, ".git-backup");
  fs.renameSync(metadata, backup);
  fs.symlinkSync(backup, metadata);
  const symlink = run();
  assert.equal(symlink.accepted, false);
  assert.equal(symlink.error, "git_metadata_not_real_directory");
  fs.unlinkSync(metadata);
  fs.renameSync(backup, metadata);

  console.log("Development agent Git checkout attestation: passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
