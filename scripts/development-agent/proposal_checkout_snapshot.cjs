"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { isSafeRepoPath } = require("./task_queue.cjs");
const { gitBlobSha1, MAX_BASE_CONTENT_BYTES } = require("./proposal_preview.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";

function reject(error) {
  return {
    accepted: false,
    error,
    snapshot: null,
    networkPerformed: false,
    filesWritten: 0,
    sideEffectsPerformed: false,
  };
}

function readProposalBaseFileSnapshot({ repository, branch, repositoryRoot, task, proposalPath } = {}) {
  if (repository !== REPOSITORY) return reject("repository_not_allowed");
  if (branch !== BRANCH) return reject("branch_not_allowed");
  if (!task || typeof task !== "object" || Array.isArray(task) ||
      task.status !== "pending" || !Array.isArray(task.allowedPaths) ||
      task.allowedPaths.length === 0) return reject("task_not_eligible");
  if (typeof proposalPath !== "string" || !isSafeRepoPath(proposalPath) ||
      !task.allowedPaths.some((allowed) => typeof allowed === "string" &&
        (allowed.endsWith("/") ? proposalPath.startsWith(allowed) : proposalPath === allowed))) {
    return reject("proposal_path_outside_task_allowlist");
  }
  if (typeof repositoryRoot !== "string" || repositoryRoot.length === 0) {
    return reject("repository_root_invalid");
  }

  let root;
  try {
    const rootStat = fs.lstatSync(repositoryRoot);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) return reject("repository_root_not_real_directory");
    root = fs.realpathSync.native(repositoryRoot);
  } catch {
    return reject("repository_root_unavailable");
  }

  const segments = proposalPath.split("/");
  let current = root;
  try {
    for (let index = 0; index < segments.length; index += 1) {
      current = path.join(current, segments[index]);
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) return reject("proposal_path_symlink_rejected");
      if (index < segments.length - 1) {
        if (!stat.isDirectory()) return reject("proposal_path_parent_not_directory");
      } else {
        if (!stat.isFile()) return reject("proposal_base_not_regular_file");
        if (stat.nlink !== 1) return reject("proposal_base_hardlink_rejected");
        if (stat.size > MAX_BASE_CONTENT_BYTES) return reject("proposal_base_too_large");
      }
    }

    const resolved = fs.realpathSync.native(current);
    const relative = path.relative(root, resolved);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative) ||
        relative.split(path.sep).join("/") !== proposalPath) {
      return reject("proposal_path_outside_checkout");
    }

    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
    const descriptor = fs.openSync(current, flags);
    let content;
    try {
      const before = fs.fstatSync(descriptor);
      if (!before.isFile() || before.nlink !== 1 || before.size > MAX_BASE_CONTENT_BYTES) {
        return reject("proposal_base_file_metadata_invalid");
      }
      content = fs.readFileSync(descriptor, "utf8");
      const after = fs.fstatSync(descriptor);
      if (!after.isFile() || after.nlink !== 1 || after.ino !== before.ino ||
          after.dev !== before.dev || after.size !== before.size) {
        return reject("proposal_base_changed_during_read");
      }
    } finally {
      fs.closeSync(descriptor);
    }
    if (Buffer.byteLength(content, "utf8") > MAX_BASE_CONTENT_BYTES ||
        content.includes("\0") || content.includes("\r")) {
      return reject("proposal_base_content_invalid");
    }

    return {
      accepted: true,
      error: null,
      snapshot: {
        path: proposalPath,
        content,
        baseBlobSha: gitBlobSha1(content),
        byteLength: Buffer.byteLength(content, "utf8"),
      },
      networkPerformed: false,
      filesWritten: 0,
      sideEffectsPerformed: false,
    };
  } catch {
    return reject("proposal_base_unavailable");
  }
}

module.exports = { BRANCH, REPOSITORY, readProposalBaseFileSnapshot };
