"use strict";

const crypto = require("node:crypto");
const { isSafeRepoPath } = require("./task_queue.cjs");
const { readProposalBaseFileSnapshot } = require("./proposal_checkout_snapshot.cjs");
const { prepareProposalDryRunFromCheckout } = require("./proposal_checkout_dry_run.cjs");
const { attestGitCheckout, verifyGitPathBlob } = require("./checkout_git_attestation.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const MAX_LINE_LENGTH = 2000;

function blocked(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    proposal: null,
    reviewRecord: null,
    approvalRequired: true,
    executionAllowed: false,
    diffsApplied: false,
    filesWritten: 0,
    commitsCreated: false,
    networkPerformed: false,
    sideEffectsPerformed: false,
  };
}

function buildSingleLineDiff(filePath, lineNumber, oldLine, newLine) {
  return [
    "diff --git a/" + filePath + " b/" + filePath,
    "--- a/" + filePath,
    "+++ b/" + filePath,
    "@@ -" + lineNumber + ",1 +" + lineNumber + ",1 @@",
    "-" + oldLine,
    "+" + newLine,
  ].join("\n");
}

function produceDeterministicProposalFromCheckout(input) {
  const keys = [
    "repository", "branch", "baseSha", "repositoryRoot",
    "task", "proposalPath", "oldLine", "newLine", "createdAt",
  ];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !keys.includes(key)) ||
      !keys.every((key) => Object.prototype.hasOwnProperty.call(input, key))) {
    return blocked(["synthetic_producer_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return blocked(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return blocked(["branch_not_allowed"]);
  if (typeof input.baseSha !== "string" || !/^[a-f0-9]{40}$/.test(input.baseSha)) {
    return blocked(["checkout_base_sha_mismatch"]);
  }
  if (!Number.isSafeInteger(input.createdAt) || input.createdAt < 0) {
    return blocked(["synthetic_producer_timestamp_invalid"]);
  }
  if (typeof input.oldLine !== "string" || input.oldLine.length === 0 ||
      input.oldLine.length > MAX_LINE_LENGTH || /[\r\n\0]/.test(input.oldLine) ||
      typeof input.newLine !== "string" || input.newLine.length === 0 ||
      input.newLine.length > MAX_LINE_LENGTH || /[\r\n\0]/.test(input.newLine) ||
      input.oldLine === input.newLine) {
    return blocked(["synthetic_replacement_line_invalid"]);
  }
  if (!input.task || typeof input.task !== "object" || Array.isArray(input.task) ||
      input.task.status !== "pending" ||
      typeof input.task.id !== "string" || !/^[A-Z][A-Z0-9-]{2,63}$/.test(input.task.id) ||
      !Array.isArray(input.task.allowedPaths) || input.task.allowedPaths.length === 0) {
    return blocked(["synthetic_task_not_eligible"]);
  }
  if (typeof input.proposalPath !== "string" || !isSafeRepoPath(input.proposalPath) ||
      !input.task.allowedPaths.some((allowed) => typeof allowed === "string" &&
        (allowed.endsWith("/") ? input.proposalPath.startsWith(allowed) : input.proposalPath === allowed))) {
    return blocked(["proposal_path_outside_task_allowlist"]);
  }

  const attestation = attestGitCheckout({
    repository: input.repository,
    branch: input.branch,
    repositoryRoot: input.repositoryRoot,
    expectedCommitSha: input.baseSha,
  });
  if (!attestation.accepted) return blocked([attestation.error]);

  const snapshot = readProposalBaseFileSnapshot({
    repository: input.repository,
    branch: input.branch,
    repositoryRoot: input.repositoryRoot,
    task: input.task,
    proposalPath: input.proposalPath,
  });
  if (!snapshot.accepted) return blocked([snapshot.error]);
  const trackedBlob = verifyGitPathBlob({
    repositoryRoot: input.repositoryRoot,
    treeSha: attestation.attestation.treeSha,
    filePath: input.proposalPath,
    expectedBlobSha: snapshot.snapshot.baseBlobSha,
  });
  if (!trackedBlob.accepted) return blocked([trackedBlob.error]);

  const source = snapshot.snapshot.content.length === 0
    ? []
    : snapshot.snapshot.content.split("\n");
  if (snapshot.snapshot.content.endsWith("\n")) source.pop();
  const matches = [];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === input.oldLine) matches.push(index);
  }
  if (matches.length !== 1) {
    return blocked([matches.length === 0 ? "synthetic_target_line_not_found" : "synthetic_target_line_not_unique"]);
  }

  const lineNumber = matches[0] + 1;
  const proposalIdSuffix = crypto.createHash("sha256")
    .update([
      input.task.id, input.proposalPath, input.baseSha,
      snapshot.snapshot.baseBlobSha, String(lineNumber), input.newLine,
    ].join("\0"))
    .digest("hex").slice(0, 16).toUpperCase();
  const proposal = {
    version: 1,
    proposalId: "PROP-SYNTH-" + proposalIdSuffix,
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    taskId: input.task.id,
    summary: "Deterministic synthetic single-line replacement for isolated validation.",
    path: input.proposalPath,
    baseBlobSha: snapshot.snapshot.baseBlobSha,
    unifiedDiff: buildSingleLineDiff(input.proposalPath, lineNumber, input.oldLine, input.newLine),
  };

  const dryRun = prepareProposalDryRunFromCheckout({
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    checkoutCommitSha: attestation.attestation.commitSha,
    repositoryRoot: input.repositoryRoot,
    task: input.task,
    proposal,
    createdAt: input.createdAt,
  });
  if (!dryRun.accepted) return { ...dryRun, proposal: null };
  return {
    ...dryRun,
    proposal,
    checkoutAttestation: attestation.attestation,
    trackedBlobVerified: true,
    producer: "deterministic-synthetic",
    targetLine: lineNumber,
    networkPerformed: false,
    filesWritten: 0,
    commitsCreated: false,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  BRANCH,
  REPOSITORY,
  buildSingleLineDiff,
  produceDeterministicProposalFromCheckout,
};
