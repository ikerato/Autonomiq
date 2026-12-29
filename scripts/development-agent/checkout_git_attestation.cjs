"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const MAX_OUTPUT_BYTES = 16 * 1024;

function rejected(error) {
  return {
    accepted: false,
    error,
    attestation: null,
    networkPerformed: false,
    filesWritten: 0,
    commitsCreated: false,
    sideEffectsPerformed: false,
  };
}

function runGit(repositoryRoot, args) {
  const result = spawnSync("git", ["-C", repositoryRoot, ...args], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: MAX_OUTPUT_BYTES,
    windowsHide: true,
    env: {
      PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
      HOME: os.tmpdir(),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
      GIT_OPTIONAL_LOCKS: "0",
    },
  });
  if (result.error || result.signal || result.status !== 0) return null;
  return String(result.stdout ?? "").trim();
}

function attestGitCheckout({ repository, branch, repositoryRoot, expectedCommitSha } = {}) {
  if (repository !== REPOSITORY) return rejected("repository_not_allowed");
  if (branch !== BRANCH) return rejected("branch_not_allowed");
  if (typeof expectedCommitSha !== "string" || !/^[a-f0-9]{40}$/.test(expectedCommitSha)) {
    return rejected("expected_commit_sha_invalid");
  }
  if (typeof repositoryRoot !== "string" || repositoryRoot.length === 0) {
    return rejected("repository_root_invalid");
  }

  let root;
  let gitMetadata;
  try {
    const rootStat = fs.lstatSync(repositoryRoot);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) return rejected("repository_root_not_real_directory");
    root = fs.realpathSync.native(repositoryRoot);
    gitMetadata = path.join(root, ".git");
    const gitStat = fs.lstatSync(gitMetadata);
    if (gitStat.isSymbolicLink() || !gitStat.isDirectory()) return rejected("git_metadata_not_real_directory");
    const resolvedGit = fs.realpathSync.native(gitMetadata);
    const relativeGit = path.relative(root, resolvedGit);
    if (relativeGit !== ".git") return rejected("git_metadata_outside_checkout");
  } catch {
    return rejected("git_metadata_unavailable");
  }

  const topLevel = runGit(root, ["rev-parse", "--show-toplevel"]);
  if (!topLevel || path.resolve(topLevel) !== root) return rejected("git_checkout_root_mismatch");
  const isWorkTree = runGit(root, ["rev-parse", "--is-inside-work-tree"]);
  if (isWorkTree !== "true") return rejected("git_worktree_invalid");
  const commitSha = runGit(root, ["rev-parse", "--verify", "HEAD^{commit}"]);
  if (!commitSha || !/^[a-f0-9]{40}$/.test(commitSha)) return rejected("git_head_unavailable");
  if (commitSha !== expectedCommitSha) return rejected("git_head_mismatch");
  const treeSha = runGit(root, ["rev-parse", "--verify", "HEAD^{tree}"]);
  if (!treeSha || !/^[a-f0-9]{40}$/.test(treeSha)) return rejected("git_tree_unavailable");
  const dirty = runGit(root, ["status", "--porcelain", "--untracked-files=all"]);
  if (dirty !== "") return rejected("git_checkout_not_clean");
  const remotes = runGit(root, ["remote"]);
  if (remotes === null) return rejected("git_remote_inspection_failed");
  if (remotes !== "") return rejected("git_remote_not_allowed");

  return {
    accepted: true,
    error: null,
    attestation: {
      repository: REPOSITORY,
      branch: BRANCH,
      commitSha,
      treeSha,
      clean: true,
      remoteCount: 0,
    },
    networkPerformed: false,
    filesWritten: 0,
    commitsCreated: false,
    sideEffectsPerformed: false,
  };
}

module.exports = { BRANCH, REPOSITORY, attestGitCheckout };
