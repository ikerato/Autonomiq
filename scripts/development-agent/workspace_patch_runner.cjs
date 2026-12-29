"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { isSafeRepoPath } = require("./task_queue.cjs");
const { readProposalBaseFileSnapshot } = require("./proposal_checkout_snapshot.cjs");
const { applySingleFileProposalPreview, gitBlobSha1 } = require("./proposal_preview.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const MAX_FILES = 12000;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TREE_BYTES = 128 * 1024 * 1024;
const WORKSPACE_PREFIX = "autonomiq-agent-workspace-";

function blocked(errors, failureStage = "input_validation") {
  return {
    accepted: false, state: "blocked", errors: [...new Set(errors)], failureStage,
    workspaceRoot: null, changedFile: null, approvalRequired: true, executionAllowed: false,
    workspaceFilesWritten: 0, repositoryFilesWritten: 0, commitsCreated: false,
    pushPerformed: false, networkPerformed: false, testsRun: false, sideEffectsPerformed: false,
  };
}

function runHost(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd, encoding: "utf8", timeout: 30000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  if (result.error || result.signal || result.status !== 0) throw new Error("workspace_host_command_failed");
  return String(result.stdout ?? "").trim();
}

function readRegularFile(filePath, maxBytes = MAX_FILE_BYTES) {
  const noFollow = fs.constants.O_NOFOLLOW;
  if (typeof noFollow !== "number") throw new Error("workspace_no_follow_unavailable");
  const beforePath = fs.lstatSync(filePath);
  if (beforePath.isSymbolicLink() || !beforePath.isFile() || beforePath.nlink !== 1 ||
      beforePath.size > maxBytes) throw new Error("workspace_file_metadata_invalid");
  const descriptor = fs.openSync(filePath, fs.constants.O_RDONLY | noFollow);
  try {
    const before = fs.fstatSync(descriptor);
    if (!before.isFile() || before.nlink !== 1 || before.ino !== beforePath.ino ||
        before.dev !== beforePath.dev || before.size !== beforePath.size) {
      throw new Error("workspace_file_changed_before_read");
    }
    const content = fs.readFileSync(descriptor);
    const after = fs.fstatSync(descriptor);
    if (!after.isFile() || after.nlink !== 1 || after.ino !== before.ino ||
        after.dev !== before.dev || after.size !== before.size) {
      throw new Error("workspace_file_changed_during_read");
    }
    return { content, stat: after };
  } finally { fs.closeSync(descriptor); }
}

function assertNoLinksOrHardlinks(directory) {
  let count = 0;
  let totalBytes = 0;
  function visit(current) {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      const stat = fs.lstatSync(target);
      if (stat.isSymbolicLink()) throw new Error("workspace_symlink_rejected");
      if (stat.isDirectory()) { visit(target); continue; }
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE_BYTES) {
        throw new Error("workspace_regular_file_policy_rejected");
      }
      count += 1;
      totalBytes += stat.size;
      if (count > MAX_FILES || totalBytes > MAX_TREE_BYTES) throw new Error("workspace_tree_size_limit_exceeded");
    }
  }
  visit(directory);
  return { fileCount: count, totalBytes };
}

function snapshotTree(directory) {
  const result = new Map();
  function visit(current, relative = "") {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"));
    for (const entry of entries) {
      const target = path.join(current, entry.name);
      const rel = relative ? relative + "/" + entry.name : entry.name;
      const stat = fs.lstatSync(target);
      if (stat.isSymbolicLink()) throw new Error("workspace_symlink_rejected");
      if (stat.isDirectory()) visit(target, rel);
      else {
        const file = readRegularFile(target);
        result.set(rel, {
          sha256: crypto.createHash("sha256").update(file.content).digest("hex"),
          mode: file.stat.mode & 0o777,
          size: file.stat.size,
        });
      }
    }
  }
  visit(directory);
  return result;
}

function resolveWorkspaceTarget(workspaceRoot, relativePath) {
  if (!isSafeRepoPath(relativePath)) throw new Error("workspace_target_path_not_allowlisted");
  const root = fs.realpathSync.native(workspaceRoot);
  const segments = relativePath.split("/");
  let current = root;
  for (let index = 0; index < segments.length; index += 1) {
    current = path.join(current, segments[index]);
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink()) throw new Error("workspace_target_symlink_rejected");
    if (index < segments.length - 1 && !stat.isDirectory()) throw new Error("workspace_target_parent_invalid");
    if (index === segments.length - 1 &&
        (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_FILE_BYTES || (stat.mode & 0o111) !== 0)) {
      throw new Error("workspace_target_file_invalid");
    }
  }
  const realTarget = fs.realpathSync.native(current);
  const relative = path.relative(root, realTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative) ||
      relative.split(path.sep).join("/") !== relativePath) throw new Error("workspace_target_outside_root");
  return current;
}

function writeWorkspaceFile(workspaceRoot, relativePath, expectedBaseBlobSha, content) {
  const target = resolveWorkspaceTarget(workspaceRoot, relativePath);
  const beforePath = fs.lstatSync(target);
  const noFollow = fs.constants.O_NOFOLLOW;
  if (typeof noFollow !== "number") throw new Error("workspace_no_follow_unavailable");
  const descriptor = fs.openSync(target, fs.constants.O_RDWR | noFollow);
  try {
    const before = fs.fstatSync(descriptor);
    if (!before.isFile() || before.nlink !== 1 || before.ino !== beforePath.ino ||
        before.dev !== beforePath.dev || before.size !== beforePath.size) {
      throw new Error("workspace_target_changed_before_write");
    }
    const existing = fs.readFileSync(descriptor).toString("utf8");
    if (gitBlobSha1(existing) !== expectedBaseBlobSha) throw new Error("workspace_base_blob_changed");
    const bytes = Buffer.from(content, "utf8");
    fs.ftruncateSync(descriptor, 0);
    let offset = 0;
    while (offset < bytes.length) {
      const written = fs.writeSync(descriptor, bytes, offset, bytes.length - offset, offset);
      if (written <= 0) throw new Error("workspace_write_incomplete");
      offset += written;
    }
    fs.ftruncateSync(descriptor, bytes.length);
    fs.fsyncSync(descriptor);
    const after = fs.fstatSync(descriptor);
    if (!after.isFile() || after.nlink !== 1 || after.ino !== before.ino ||
        after.dev !== before.dev || (after.mode & 0o111) !== 0) {
      throw new Error("workspace_target_changed_during_write");
    }
  } finally { fs.closeSync(descriptor); }
  const written = readRegularFile(target);
  if (gitBlobSha1(written.content.toString("utf8")) !== gitBlobSha1(content)) {
    throw new Error("workspace_write_verification_failed");
  }
}

function cleanupIsolatedPatchWorkspace(workspaceRoot) {
  if (typeof workspaceRoot !== "string" || !path.isAbsolute(workspaceRoot)) return false;
  const resolved = path.resolve(workspaceRoot);
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) ||
      !path.basename(resolved).startsWith(WORKSPACE_PREFIX)) return false;
  try {
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isDirectory()) return false;
    fs.rmSync(resolved, { recursive: true, force: true });
    return !fs.existsSync(resolved);
  } catch { return false; }
}

function createIsolatedPatchWorkspace(input) {
  const keys = ["repository", "branch", "baseSha", "repositoryRoot", "task", "proposal"];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !keys.includes(key)) ||
      !keys.every((key) => Object.prototype.hasOwnProperty.call(input, key))) {
    return blocked(["workspace_patch_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return blocked(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return blocked(["branch_not_allowed"]);
  if (typeof input.baseSha !== "string" || !/^[a-f0-9]{40}$/.test(input.baseSha)) {
    return blocked(["workspace_base_sha_invalid"]);
  }
  if (typeof input.repositoryRoot !== "string" || !path.isAbsolute(input.repositoryRoot)) {
    return blocked(["workspace_source_root_invalid"]);
  }

  let workspaceRoot = null;
  let failureStage = "source_checkout_verification";
  try {
    const rootStat = fs.lstatSync(input.repositoryRoot);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error("workspace_source_root_not_real_directory");
    const sourceRoot = fs.realpathSync.native(input.repositoryRoot);
    const gitRoot = runHost("git", ["rev-parse", "--show-toplevel"], sourceRoot);
    if (fs.realpathSync.native(gitRoot) !== sourceRoot) throw new Error("workspace_source_root_mismatch");
    const actualBranch = runHost("git", ["branch", "--show-current"], sourceRoot);
    if (actualBranch !== BRANCH) throw new Error("workspace_source_branch_mismatch");
    const actualSha = runHost("git", ["rev-parse", "HEAD"], sourceRoot);
    if (actualSha !== input.baseSha) throw new Error("workspace_source_sha_mismatch");
    if (runHost("git", ["status", "--porcelain", "--untracked-files=all"], sourceRoot) !== "") {
      throw new Error("workspace_source_not_clean");
    }
    runHost("git", ["cat-file", "-e", input.baseSha + "^{commit}"], sourceRoot);

    failureStage = "workspace_export";
    workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), WORKSPACE_PREFIX));
    const archive = path.join(workspaceRoot, "source-commit.tar");
    const treeRoot = path.join(workspaceRoot, "tree");
    fs.mkdirSync(treeRoot, { mode: 0o700 });
    runHost("git", ["archive", "--format=tar", "--output=" + archive, input.baseSha], sourceRoot);
    runHost("tar", ["-xf", archive, "-C", treeRoot]);
    fs.rmSync(archive, { force: true });
    assertNoLinksOrHardlinks(treeRoot);
    const beforeTree = snapshotTree(treeRoot);

    failureStage = "proposal_snapshot_validation";
    const sourceSnapshot = readProposalBaseFileSnapshot({
      repository: REPOSITORY, branch: BRANCH, repositoryRoot: sourceRoot,
      task: input.task, proposalPath: input.proposal?.path,
    });
    if (!sourceSnapshot.accepted) throw new Error(sourceSnapshot.error);
    const workspaceSnapshot = readProposalBaseFileSnapshot({
      repository: REPOSITORY, branch: BRANCH, repositoryRoot: treeRoot,
      task: input.task, proposalPath: input.proposal?.path,
    });
    if (!workspaceSnapshot.accepted) throw new Error(workspaceSnapshot.error);
    if (sourceSnapshot.snapshot.baseBlobSha !== workspaceSnapshot.snapshot.baseBlobSha) {
      throw new Error("workspace_export_base_blob_mismatch");
    }

    failureStage = "proposal_diff_validation";
    const preview = applySingleFileProposalPreview({
      proposal: input.proposal, repository: REPOSITORY, branch: BRANCH,
      baseSha: input.baseSha, task: input.task,
      baseFile: { path: sourceSnapshot.snapshot.path, content: sourceSnapshot.snapshot.content },
    });
    if (!preview.accepted || !preview.preview) throw new Error(preview.errors[0] ?? "workspace_proposal_rejected");

    failureStage = "workspace_single_file_write";
    writeWorkspaceFile(treeRoot, preview.preview.path, preview.preview.baseBlobSha, preview.preview.content);

    failureStage = "workspace_integrity_verification";
    const afterTree = snapshotTree(treeRoot);
    if (beforeTree.size !== afterTree.size) throw new Error("workspace_file_set_changed");
    for (const [filePath, before] of beforeTree.entries()) {
      const after = afterTree.get(filePath);
      if (!after) throw new Error("workspace_file_missing_after_patch");
      if (filePath === preview.preview.path) {
        const written = fs.readFileSync(path.join(treeRoot, ...filePath.split("/")), "utf8");
        if (after.sha256 !== crypto.createHash("sha256").update(preview.preview.content).digest("hex") ||
            gitBlobSha1(written) !== preview.preview.proposedBlobSha) {
          throw new Error("workspace_proposed_blob_mismatch");
        }
      } else if (after.sha256 !== before.sha256 || after.mode !== before.mode || after.size !== before.size) {
        throw new Error("workspace_unexpected_file_change");
      }
    }
    const sourceAfter = readProposalBaseFileSnapshot({
      repository: REPOSITORY, branch: BRANCH, repositoryRoot: sourceRoot,
      task: input.task, proposalPath: preview.preview.path,
    });
    if (!sourceAfter.accepted || sourceAfter.snapshot.baseBlobSha !== sourceSnapshot.snapshot.baseBlobSha) {
      throw new Error("workspace_source_checkout_modified");
    }

    return {
      accepted: true, state: "awaiting_isolated_validation", errors: [], failureStage: null,
      workspaceRoot, workspaceTreeRoot: treeRoot, workspaceId: path.basename(workspaceRoot),
      changedFile: {
        path: preview.preview.path, baseBlobSha: preview.preview.baseBlobSha,
        proposedBlobSha: preview.preview.proposedBlobSha,
        changedLines: preview.preview.changedLines, diffHunks: preview.preview.diffHunks,
      },
      workspaceIntegrity: {
        fileCount: afterTree.size, onlyDeclaredFileChanged: true,
        sourceCheckoutUnchanged: true, checkoutContainsGitMetadata: false,
      },
      approvalRequired: true, executionAllowed: false,
      workspaceFilesWritten: 1, repositoryFilesWritten: 0,
      commitsCreated: false, pushPerformed: false, networkPerformed: false,
      testsRun: false, sideEffectsPerformed: false, cleanupRequired: true,
    };
  } catch (error) {
    if (workspaceRoot) cleanupIsolatedPatchWorkspace(workspaceRoot);
    const errorCode = typeof error?.code === "string" && /^[A-Z0-9_]{2,40}$/.test(error.code)
      ? error.code.toLowerCase() : "unexpected";
    const reason = typeof error?.message === "string" && /^workspace_[a-z0-9_]+$/.test(error.message)
      ? error.message : "workspace_" + failureStage + "_" + errorCode;
    return blocked([reason], failureStage);
  }
}

module.exports = {
  BRANCH, REPOSITORY, createIsolatedPatchWorkspace,
  cleanupIsolatedPatchWorkspace, assertNoLinksOrHardlinks, snapshotTree,
};
