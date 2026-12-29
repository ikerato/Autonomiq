"use strict";

const crypto = require("node:crypto");

const APPROVAL_LIFETIME_MS = 15 * 60 * 1000;
const APPROVAL_FIELDS = [
  "version", "approvalId", "proposalSha256", "repository", "branch",
  "baseSha", "path", "ownerSubject", "issuedAt", "expiresAt", "nonce",
];
const APPROVAL_KEYS = new Set([...APPROVAL_FIELDS, "signature"]);

function stableProposalPayload(proposal) {
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    throw new TypeError("proposal_invalid");
  }
  return {
    version: proposal.version,
    proposalId: proposal.proposalId,
    repository: proposal.repository,
    branch: proposal.branch,
    baseSha: proposal.baseSha,
    taskId: proposal.taskId,
    summary: proposal.summary,
    path: proposal.path,
    baseBlobSha: proposal.baseBlobSha,
    unifiedDiff: proposal.unifiedDiff,
  };
}

function hashDevelopmentProposal(proposal) {
  return crypto.createHash("sha256")
    .update(JSON.stringify(stableProposalPayload(proposal)), "utf8")
    .digest("hex");
}

function approvalSigningPayload(approval) {
  return JSON.stringify(Object.fromEntries(APPROVAL_FIELDS.map((key) => [key, approval[key]])));
}

function signOwnerApprovalForTrustedServer(approval, signingKey) {
  if (typeof signingKey !== "string" || Buffer.byteLength(signingKey, "utf8") < 32) {
    throw new TypeError("approval_signing_key_invalid");
  }
  return crypto.createHmac("sha256", signingKey)
    .update(approvalSigningPayload(approval), "utf8")
    .digest("hex");
}

function verifyOwnerApproval({ proposal, approval, signingKey, nowMs, nonceState } = {}) {
  const errors = [];
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    errors.push("proposal_invalid");
  }
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) {
    return { verified: false, errors: ["approval_invalid"], executionAllowed: false, sideEffectsPerformed: false };
  }
  for (const key of Object.keys(approval)) {
    if (!APPROVAL_KEYS.has(key)) errors.push("approval_field_not_allowed:" + key);
  }
  for (const key of APPROVAL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(approval, key)) errors.push("approval_field_missing:" + key);
  }
  if (approval.version !== 1) errors.push("approval_version_invalid");
  if (typeof approval.approvalId !== "string" || !/^APR-[A-Z0-9-]{3,48}$/.test(approval.approvalId)) errors.push("approval_id_invalid");
  if (typeof approval.proposalSha256 !== "string" || !/^[a-f0-9]{64}$/i.test(approval.proposalSha256)) errors.push("proposal_hash_invalid");
  if (proposal) {
    try {
      if (approval.proposalSha256 !== hashDevelopmentProposal(proposal)) errors.push("proposal_hash_mismatch");
      if (approval.repository !== proposal.repository || approval.branch !== proposal.branch ||
          approval.baseSha !== proposal.baseSha || approval.path !== proposal.path) {
        errors.push("approval_scope_mismatch");
      }
    } catch {
      errors.push("proposal_invalid");
    }
  }
  if (approval.repository !== "ikerato/Autonomiq") errors.push("repository_not_allowed");
  if (approval.branch !== "feature/auth-recovery-test") errors.push("branch_not_allowed");
  if (typeof approval.baseSha !== "string" || !/^[a-f0-9]{40}$/i.test(approval.baseSha)) errors.push("base_sha_invalid");
  if (typeof approval.path !== "string" || approval.path.length < 1 || approval.path.length > 300 ||
      !/^(?:docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+$/.test(approval.path) ||
      approval.path.split("/").some((part) => ["", ".", "..", ".git", ".env", "secrets", "credentials"].includes(part.toLowerCase()))) {
    errors.push("approval_path_invalid");
  }
  if (typeof approval.ownerSubject !== "string" || !/^[A-Za-z0-9:_-]{3,128}$/.test(approval.ownerSubject)) errors.push("owner_subject_invalid");
  if (!Number.isSafeInteger(approval.issuedAt) || !Number.isSafeInteger(approval.expiresAt)) {
    errors.push("approval_timestamps_invalid");
  } else if (!Number.isSafeInteger(nowMs) || approval.issuedAt > nowMs ||
      approval.expiresAt <= nowMs || approval.expiresAt <= approval.issuedAt ||
      approval.expiresAt - approval.issuedAt > APPROVAL_LIFETIME_MS) {
    errors.push("approval_expired_or_lifetime_invalid");
  }
  if (typeof approval.nonce !== "string" || !/^[a-f0-9]{32,64}$/i.test(approval.nonce)) errors.push("approval_nonce_invalid");
  if (nonceState !== "unused") errors.push(nonceState === "used" ? "approval_replay_detected" : "approval_nonce_state_unavailable");
  if (typeof signingKey !== "string" || Buffer.byteLength(signingKey, "utf8") < 32 ||
      typeof approval.signature !== "string" || !/^[a-f0-9]{64}$/i.test(approval.signature)) {
    errors.push("approval_signature_invalid");
  } else {
    const expected = signOwnerApprovalForTrustedServer(approval, signingKey);
    const actualBuffer = Buffer.from(approval.signature, "hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
      errors.push("approval_signature_mismatch");
    }
  }

  return {
    verified: errors.length === 0,
    errors,
    approvalId: errors.length === 0 ? approval.approvalId : null,
    proposalSha256: errors.length === 0 ? approval.proposalSha256 : null,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  APPROVAL_LIFETIME_MS,
  hashDevelopmentProposal,
  signOwnerApprovalForTrustedServer,
  verifyOwnerApproval,
};
