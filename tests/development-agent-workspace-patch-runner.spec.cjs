"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  createIsolatedPatchWorkspace,
  cleanupIsolatedPatchWorkspace,
} = require("../scripts/development-agent/workspace_patch_runner.cjs");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error("git fixture command failed: " + args.join(" "));
  return String(result.stdout ?? "").trim();
}

function makeRepo({ symlink = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-agent-source-fixture-"));
  fs.mkdirSync(path.join(root, "docs"));
  fs.writeFileSync(path.join(root, "docs", "README.md"), "alpha\nbeta\n");
  if (symlink) fs.symlinkSync("/etc/passwd", path.join(root, "docs", "external-link.md"));
  git(root, ["init"]);
  git(root, ["checkout", "-b", "feature/auth-recovery-test"]);
  git(root, ["config", "user.email", "agent-test@example.invalid"]);
  git(root, ["config", "user.name", "AUTONOMIQ Test"]);
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "synthetic source fixture"]);
  const sha = git(root, ["rev-parse", "HEAD"]);
  return { root, sha };
}

function proposalFor(sha, baseContent = "alpha\nbeta\n", targetPath = "docs/README.md") {
  return {
    version: 1,
    proposalId: "PROP-WORKSPACE-001",
    repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test",
    baseSha: sha,
    taskId: "DEVAGENT-WORKSPACE-001",
    summary: "Change one documentation line in a disposable workspace.",
    path: targetPath,
    baseBlobSha: gitBlobSha1(baseContent),
    unifiedDiff: [
      "diff --git a/" + targetPath + " b/" + targetPath,
      "index 1111111..2222222 100644",
      "--- a/" + targetPath,
      "+++ b/" + targetPath,
      "@@ -1,2 +1,2 @@",
      " alpha",
      "-beta",
      "+beta changed",
    ].join("\n"),
  };
}

const task = {
  id: "DEVAGENT-WORKSPACE-001",
  status: "pending",
  allowedPaths: ["docs/"],
};

const fixture = makeRepo();
try {
  const sourceBefore = fs.readFileSync(path.join(fixture.root, "docs", "README.md"), "utf8");
  const result = createIsolatedPatchWorkspace({
    repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test",
    baseSha: fixture.sha,
    repositoryRoot: fixture.root,
    task,
    proposal: proposalFor(fixture.sha),
  });
  assert.equal(result.accepted, true, JSON.stringify(result));
  assert.equal(result.state, "awaiting_isolated_validation");
  assert.equal(result.executionAllowed, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.workspaceFilesWritten, 1);
  assert.equal(result.repositoryFilesWritten, 0);
  assert.equal(result.commitsCreated, false);
  assert.equal(result.pushPerformed, false);
  assert.equal(result.networkPerformed, false);
  assert.equal(result.testsRun, false);
  assert.equal(result.sideEffectsPerformed, false);
  assert.equal(result.workspaceIntegrity.onlyDeclaredFileChanged, true);
  assert.equal(result.workspaceIntegrity.sourceCheckoutUnchanged, true);
  assert.equal(fs.existsSync(path.join(result.workspaceRoot, "tree", ".git")), false);
  assert.equal(
    fs.readFileSync(path.join(result.workspaceRoot, "tree", "docs", "README.md"), "utf8"),
    "alpha\nbeta changed\n",
  );
  assert.equal(fs.readFileSync(path.join(fixture.root, "docs", "README.md"), "utf8"), sourceBefore);
  assert.equal(cleanupIsolatedPatchWorkspace(result.workspaceRoot), true);
  assert.equal(fs.existsSync(result.workspaceRoot), false);

  const wrongBranch = createIsolatedPatchWorkspace({
    repository: "ikerato/Autonomiq", branch: "main", baseSha: fixture.sha,
    repositoryRoot: fixture.root, task, proposal: proposalFor(fixture.sha),
  });
  assert.equal(wrongBranch.accepted, false);
  assert.ok(wrongBranch.errors.includes("branch_not_allowed"));
  assert.equal(wrongBranch.workspaceRoot, null);

  const wrongSha = createIsolatedPatchWorkspace({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: "b".repeat(40), repositoryRoot: fixture.root, task,
    proposal: proposalFor("b".repeat(40)),
  });
  assert.equal(wrongSha.accepted, false);
  assert.ok(wrongSha.errors.includes("workspace_source_sha_mismatch"));

  const blockedPath = createIsolatedPatchWorkspace({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: fixture.sha, repositoryRoot: fixture.root,
    task: { ...task, allowedPaths: ["docs/"] },
    proposal: proposalFor(fixture.sha, "alpha\nbeta\n", ".github/workflows/autonomiq-checks.yml"),
  });
  assert.equal(blockedPath.accepted, false);
  assert.equal(blockedPath.workspaceRoot, null);

  const dirtyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-agent-dirty-fixture-"));
  fs.cpSync(fixture.root, dirtyRoot, { recursive: true, dereference: false });
  fs.writeFileSync(path.join(dirtyRoot, "docs", "README.md"), "uncommitted edit\n");
  const dirty = createIsolatedPatchWorkspace({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: fixture.sha, repositoryRoot: dirtyRoot, task,
    proposal: proposalFor(fixture.sha),
  });
  assert.equal(dirty.accepted, false);
  assert.ok(dirty.errors.includes("workspace_source_not_clean"));
  fs.rmSync(dirtyRoot, { recursive: true, force: true });

  const symlinkRepo = makeRepo({ symlink: true });
  try {
    const symlinkResult = createIsolatedPatchWorkspace({
      repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
      baseSha: symlinkRepo.sha, repositoryRoot: symlinkRepo.root, task,
      proposal: proposalFor(symlinkRepo.sha),
    });
    assert.equal(symlinkResult.accepted, false);
    assert.ok(symlinkResult.errors.includes("workspace_symlink_rejected"));
    assert.equal(symlinkResult.workspaceRoot, null);
  } finally {
    fs.rmSync(symlinkRepo.root, { recursive: true, force: true });
  }

  const unrelated = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-unrelated-temp-"));
  assert.equal(cleanupIsolatedPatchWorkspace(unrelated), false);
  assert.equal(fs.existsSync(unrelated), true);
  fs.rmSync(unrelated, { recursive: true, force: true });
  console.log("Development agent isolated patch workspace contract passed");
} finally {
  fs.rmSync(fixture.root, { recursive: true, force: true });
}
