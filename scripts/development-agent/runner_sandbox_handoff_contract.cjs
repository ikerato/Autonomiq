"use strict";

const crypto = require("node:crypto");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const AUDIENCE = "autonomiq-development-agent";
const MAX_HANDOFF_LIFETIME_MS = 2 * 60 * 1000;
const MAX_TASKS = 1;
const MAX_FILES = 1;
const MAX_CHANGED_LINES = 40;
const ALLOWED_PATH_PREFIXES = Object.freeze([
  "docs/",
  "tests/",
  "scripts/development-agent/",
]);
const HANDOFF_KEYS = new Set([
  "version", "handoffId", "repository", "branch", "commitSha", "workflowRef",
  "runId", "runAttempt", "audience", "policyId", "oidcJti",
  "sandboxAttestationId", "sandboxCommitSha", "sandboxEvidenceSha256",
  "taskId", "workerId", "allowedPaths", "maxTasks", "maxFiles",
  "maxChangedLines", "issuedAt", "expiresAt", "nonce",
]);

function reject(errors) {
  return {
    accepted: false,
    errors: [...new Set(errors)],
    executionAllowed: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
  };
}

function isSha(value) {
  return typeof value === "string" && /^[a-f0-9]{40}$/i.test(value);
}
function isDigest(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}
function isIdentifier(value, pattern) {
  return typeof value === "string" && pattern.test(value);
}
function pathAllowed(value) {
  if (typeof value !== "string" || value.length > 300 ||
      !ALLOWED_PATH_PREFIXES.some((prefix) => value.startsWith(prefix)) ||
      value.startsWith("/") || value.includes("\\")) return false;
  const normalized = value.endsWith("/") ? value.slice(0, -1) : value;
  return normalized.split("/").every((part) => part && part !== "." && part !== ".." &&
    ![".git", ".env", "secrets", "credentials"].includes(part.toLowerCase()));
}

/**
 * Validates the immutable, least-privilege handoff envelope.
 *
 * OIDC and sandbox evidence MUST be loaded by a trusted server-side verifier
 * and compared to this envelope before calling this function. The envelope is
 * not itself proof of identity, sandbox isolation, owner approval, or permission
 * to execute. This module deliberately has no filesystem, network, DB or write
 * capabilities and always returns executionAllowed=false.
 */
function validateRunnerSandboxHandoff({
  handoff,
  oidcEvidence,
  sandboxEvidence,
  policy,
  nowMs,
  nonceState,
} = {}) {
  const errors = [];
  if (!handoff || typeof handoff !== "object" || Array.isArray(handoff)) {
    return reject(["handoff_must_be_object"]);
  }
  for (const key of Object.keys(handoff)) {
    if (!HANDOFF_KEYS.has(key)) errors.push("handoff_field_not_allowed:" + key);
  }
  for (const key of HANDOFF_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(handoff, key)) errors.push("handoff_field_missing:" + key);
  }
  if (handoff.version !== 1) errors.push("handoff_version_invalid");
  if (!isIdentifier(handoff.handoffId, /^HOF-[A-Z0-9-]{3,48}$/)) errors.push("handoff_id_invalid");
  if (handoff.repository !== REPOSITORY) errors.push("repository_not_allowed");
  if (handoff.branch !== BRANCH) errors.push("branch_not_allowed");
  if (!isSha(handoff.commitSha) || !isSha(handoff.sandboxCommitSha) ||
      handoff.commitSha !== handoff.sandboxCommitSha) errors.push("sandbox_commit_mismatch");
  if (handoff.audience !== AUDIENCE) errors.push("handoff_audience_invalid");
  if (typeof handoff.workflowRef !== "string" ||
      !/^ikerato\/Autonomiq\/\.github\/workflows\/autonomiq-development-agent\.yml@refs\/heads\/feature\/auth-recovery-test$/.test(handoff.workflowRef)) {
    errors.push("workflow_ref_invalid");
  }
  if (!isIdentifier(handoff.runId, /^[0-9]{1,20}$/) ||
      !Number.isSafeInteger(handoff.runAttempt) || handoff.runAttempt < 1 || handoff.runAttempt > 20) {
    errors.push("workflow_run_identity_invalid");
  }
  if (!isIdentifier(handoff.policyId, /^AUP-[A-F0-9]{32}$/)) errors.push("policy_id_invalid");
  if (!isIdentifier(handoff.oidcJti, /^[A-Za-z0-9_-]{8,256}$/)) errors.push("oidc_jti_invalid");
  if (!isIdentifier(handoff.sandboxAttestationId, /^SBOX-[A-Z0-9-]{3,64}$/)) errors.push("sandbox_attestation_id_invalid");
  if (!isDigest(handoff.sandboxEvidenceSha256)) errors.push("sandbox_evidence_digest_invalid");
  if (!isIdentifier(handoff.taskId, /^[A-Z][A-Z0-9-]{2,63}$/)) errors.push("task_id_invalid");
  if (!isIdentifier(handoff.workerId, /^worker-[1-3]$/)) errors.push("worker_id_invalid");
  if (!Array.isArray(handoff.allowedPaths) || handoff.allowedPaths.length < 1 ||
      handoff.allowedPaths.length > MAX_FILES || !handoff.allowedPaths.every(pathAllowed) ||
      new Set(handoff.allowedPaths).size !== handoff.allowedPaths.length) {
    errors.push("handoff_paths_invalid");
  }
  if (handoff.maxTasks !== MAX_TASKS || handoff.maxFiles !== MAX_FILES ||
      handoff.maxChangedLines !== MAX_CHANGED_LINES) errors.push("handoff_limits_invalid");

  if (!Number.isSafeInteger(handoff.issuedAt) || !Number.isSafeInteger(handoff.expiresAt) ||
      !Number.isSafeInteger(nowMs) || handoff.issuedAt > nowMs ||
      handoff.expiresAt <= nowMs || handoff.expiresAt <= handoff.issuedAt ||
      handoff.expiresAt - handoff.issuedAt > MAX_HANDOFF_LIFETIME_MS) {
    errors.push("handoff_expired_or_lifetime_invalid");
  }
  if (!isIdentifier(handoff.nonce, /^[a-f0-9]{64}$/)) errors.push("handoff_nonce_invalid");
  if (nonceState !== "unused") {
    errors.push(nonceState === "used" ? "handoff_replay_detected" : "handoff_nonce_state_unavailable");
  }

  if (!oidcEvidence || oidcEvidence.verified !== true ||
      oidcEvidence.audience !== handoff.audience ||
      oidcEvidence.repository !== handoff.repository ||
      oidcEvidence.ref !== "refs/heads/" + handoff.branch ||
      oidcEvidence.sha !== handoff.commitSha ||
      oidcEvidence.workflowRef !== handoff.workflowRef ||
      oidcEvidence.eventName !== "workflow_dispatch" ||
      oidcEvidence.runId !== handoff.runId ||
      String(oidcEvidence.runAttempt) !== String(handoff.runAttempt) ||
      oidcEvidence.jti !== handoff.oidcJti) {
    errors.push("oidc_evidence_binding_failed");
  }

  if (!sandboxEvidence || sandboxEvidence.verified !== true ||
      sandboxEvidence.attestationId !== handoff.sandboxAttestationId ||
      sandboxEvidence.repository !== handoff.repository ||
      sandboxEvidence.branch !== handoff.branch ||
      sandboxEvidence.commitSha !== handoff.sandboxCommitSha ||
      sandboxEvidence.evidenceSha256 !== handoff.sandboxEvidenceSha256 ||
      sandboxEvidence.source !== "docker_inspect_host_prestart" ||
      sandboxEvidence.trustLevel !== "host_authenticated" ||
      sandboxEvidence.verifiedBy !== "trusted_host_verifier" ||
      !isDigest(sandboxEvidence.inspectionSha256) ||
      sandboxEvidence.hostEvidenceSha256 !== sandboxEvidence.inspectionSha256 ||
      sandboxEvidence.rootless !== true ||
      sandboxEvidence.credentialsAbsent !== true ||
      sandboxEvidence.networkDisabled !== true ||
      sandboxEvidence.workspaceIsolated !== true) {
    errors.push("sandbox_evidence_binding_failed");
  }

  if (!policy || policy.verified !== true || policy.policyId !== handoff.policyId ||
      policy.repository !== handoff.repository || policy.branch !== handoff.branch ||
      policy.maxTasksPerRun !== MAX_TASKS || policy.maxFilesPerTask !== MAX_FILES ||
      policy.maxChangedLines !== MAX_CHANGED_LINES ||
      !Array.isArray(policy.allowedPathPrefixes) ||
      !policy.allowedPathPrefixes.every((prefix) => ALLOWED_PATH_PREFIXES.includes(prefix)) ||
      !Array.isArray(handoff.allowedPaths) ||
      !handoff.allowedPaths.every((candidate) =>
        policy.allowedPathPrefixes.some((prefix) => candidate.startsWith(prefix)))) {
    errors.push("owner_policy_binding_failed");
  }

  if (errors.length) return reject(errors);
  const canonical = Object.fromEntries([...HANDOFF_KEYS].sort().map((key) => [key, handoff[key]]));
  const handoffSha256 = crypto.createHash("sha256")
    .update(JSON.stringify(canonical), "utf8").digest("hex");
  return {
    accepted: true,
    errors: [],
    handoffId: handoff.handoffId,
    handoffSha256,
    executionAllowed: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
    nextGate: "trusted_server_replay_consume_and_separate_owner_approval",
  };
}

module.exports = {
  ALLOWED_PATH_PREFIXES,
  AUDIENCE,
  BRANCH,
  MAX_HANDOFF_LIFETIME_MS,
  REPOSITORY,
  validateRunnerSandboxHandoff,
};
