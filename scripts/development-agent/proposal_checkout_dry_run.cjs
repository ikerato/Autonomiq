"use strict";

const { readProposalBaseFileSnapshot } = require("./proposal_checkout_snapshot.cjs");
const { prepareProposalDryRun } = require("./proposal_dry_run_pipeline.cjs");

function prepareProposalDryRunFromCheckout(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => ![
        "repository", "branch", "baseSha", "checkoutCommitSha", "repositoryRoot",
        "task", "proposal", "createdAt",
      ].includes(key)) ||
      ![
        "repository", "branch", "baseSha", "checkoutCommitSha", "repositoryRoot",
        "task", "proposal", "createdAt",
      ].every((key) => Object.prototype.hasOwnProperty.call(input, key))) {
    return { accepted: false, state: "blocked", errors: ["checkout_dry_run_input_schema_invalid"],
      reviewRecord: null, approvalRequired: true, executionAllowed: false,
      diffsApplied: false, filesWritten: 0, commitsCreated: false,
      networkPerformed: false, sideEffectsPerformed: false };
  }
  if (typeof input.baseSha !== "string" || !/^[a-f0-9]{40}$/.test(input.baseSha) ||
      input.checkoutCommitSha !== input.baseSha) {
    return { accepted: false, state: "blocked", errors: ["checkout_base_sha_mismatch"],
      reviewRecord: null, approvalRequired: true, executionAllowed: false,
      diffsApplied: false, filesWritten: 0, commitsCreated: false,
      networkPerformed: false, sideEffectsPerformed: false };
  }

  const snapshot = readProposalBaseFileSnapshot({
    repository: input.repository,
    branch: input.branch,
    repositoryRoot: input.repositoryRoot,
    task: input.task,
    proposalPath: input.proposal?.path,
  });
  if (!snapshot.accepted) {
    return { accepted: false, state: "blocked", errors: [snapshot.error],
      reviewRecord: null, approvalRequired: true, executionAllowed: false,
      diffsApplied: false, filesWritten: 0, commitsCreated: false,
      networkPerformed: false, sideEffectsPerformed: false };
  }

  return prepareProposalDryRun({
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    task: input.task,
    proposal: input.proposal,
    baseFile: { path: snapshot.snapshot.path, content: snapshot.snapshot.content },
    createdAt: input.createdAt,
  });
}

module.exports = { prepareProposalDryRunFromCheckout };
