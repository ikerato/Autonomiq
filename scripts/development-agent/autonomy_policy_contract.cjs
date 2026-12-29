"use strict";

const crypto = require("node:crypto");
const { isSafeRepoPath } = require("./task_queue.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const POLICY_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const POLICY_FIELDS = [
  "version", "policyId", "repository", "branch", "ownerSubject",
  "issuedAt", "expiresAt", "maxTasksPerRun", "maxFilesPerTask",
  "maxChangedLines", "maxRetries", "allowedPathPrefixes", "allowedOperations",
];
const ALLOWED_PATH_PREFIXES = ["docs/", "tests/", "scripts/development-agent/"];
const ALLOWED_OPERATIONS = ["isolated_patch", "run_tests", "generate_report"];
const OWNER_APPROVAL_OPERATIONS = new Set([
  "commit", "push", "merge", "deploy", "external_message", "billing",
  "production_write", "database_migration", "security_policy_change",
  "secret_management", "queue_control", "auth_change", "integration_activation",
]);

function policyPayload(policy) {
  return Object.fromEntries(POLICY_FIELDS.map((key) => [key, policy[key]]));
}

function signingPayload(policy) {
  return JSON.stringify(policyPayload(policy));
}

function signAutonomyPolicyForTrustedServer(policy, signingKey) {
  if (typeof signingKey !== "string" || Buffer.byteLength(signingKey, "utf8") < 32) {
    throw new TypeError("autonomy_policy_signing_key_invalid");
  }
  return crypto.createHmac("sha256", signingKey)
    .update(signingPayload(policy), "utf8")
    .digest("hex");
}

function validateAutonomyPolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== "object" || Array.isArray(policy)) {
    return ["autonomy_policy_invalid"];
  }
  const allowedKeys = new Set([...POLICY_FIELDS, "signature"]);
  for (const key of Object.keys(policy)) {
    if (!allowedKeys.has(key)) errors.push("autonomy_policy_field_not_allowed:" + key);
  }
  for (const key of allowedKeys) {
    if (!Object.prototype.hasOwnProperty.call(policy, key)) errors.push("autonomy_policy_field_missing:" + key);
  }
  if (policy.version !== 1) errors.push("autonomy_policy_version_invalid");
  if (typeof policy.policyId !== "string" || !/^AUP-[A-Z0-9-]{3,48}$/.test(policy.policyId)) {
    errors.push("autonomy_policy_id_invalid");
  }
  if (policy.repository !== REPOSITORY) errors.push("autonomy_policy_repository_invalid");
  if (policy.branch !== BRANCH) errors.push("autonomy_policy_branch_invalid");
  if (typeof policy.ownerSubject !== "string" || !/^[A-Za-z0-9:_-]{3,128}$/.test(policy.ownerSubject)) {
    errors.push("autonomy_policy_owner_invalid");
  }
  if (!Number.isSafeInteger(policy.issuedAt) || !Number.isSafeInteger(policy.expiresAt) ||
      policy.issuedAt < 0 || policy.expiresAt <= policy.issuedAt ||
      policy.expiresAt - policy.issuedAt > POLICY_LIFETIME_MS) {
    errors.push("autonomy_policy_lifetime_invalid");
  }
  if (policy.maxTasksPerRun !== 1) errors.push("autonomy_policy_task_cap_invalid");
  if (policy.maxFilesPerTask !== 1) errors.push("autonomy_policy_file_cap_invalid");
  if (!Number.isInteger(policy.maxChangedLines) || policy.maxChangedLines < 1 || policy.maxChangedLines > 40) {
    errors.push("autonomy_policy_line_cap_invalid");
  }
  if (policy.maxRetries !== 1) errors.push("autonomy_policy_retry_cap_invalid");
  if (JSON.stringify(policy.allowedPathPrefixes) !== JSON.stringify(ALLOWED_PATH_PREFIXES)) {
    errors.push("autonomy_policy_path_scope_invalid");
  }
  if (JSON.stringify(policy.allowedOperations) !== JSON.stringify(ALLOWED_OPERATIONS)) {
    errors.push("autonomy_policy_operations_invalid");
  }
  if (typeof policy.signature !== "string" || !/^[a-f0-9]{64}$/i.test(policy.signature)) {
    errors.push("autonomy_policy_signature_invalid");
  }
  return errors;
}

function verifyAutonomyPolicy({ policy, signingKey, nowMs, expectedOwnerSubject } = {}) {
  const errors = validateAutonomyPolicy(policy);
  if (typeof signingKey !== "string" || Buffer.byteLength(signingKey, "utf8") < 32) {
    errors.push("autonomy_policy_signing_key_unavailable");
  }
  if (typeof expectedOwnerSubject !== "string" || !/^[A-Za-z0-9:_-]{3,128}$/.test(expectedOwnerSubject)) {
    errors.push("autonomy_policy_authenticated_owner_unavailable");
  } else if (policy?.ownerSubject !== expectedOwnerSubject) {
    errors.push("autonomy_policy_owner_subject_mismatch");
  }
  if (!Number.isSafeInteger(nowMs) || !Number.isSafeInteger(policy?.issuedAt) ||
      !Number.isSafeInteger(policy?.expiresAt) || policy.issuedAt > nowMs ||
      policy.expiresAt <= nowMs) {
    errors.push("autonomy_policy_expired_or_clock_invalid");
  }
  if (errors.length === 0) {
    const expected = signAutonomyPolicyForTrustedServer(policy, signingKey);
    const actualBuffer = Buffer.from(policy.signature, "hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    if (actualBuffer.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
      errors.push("autonomy_policy_signature_mismatch");
    }
  }
  return {
    verified: errors.length === 0,
    errors,
    policyId: errors.length === 0 ? policy.policyId : null,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

function decision(state, reason, approvalRequired = true) {
  return {
    state,
    reason,
    approvalRequired,
    policyScopeMatched: false,
    executionAllowed: false,
    runnerInvoked: false,
    sideEffectsPerformed: false,
  };
}

function evaluateAutonomyTask({ policy, signingKey, nowMs, expectedOwnerSubject, task, runtime } = {}) {
  const verified = verifyAutonomyPolicy({ policy, signingKey, nowMs, expectedOwnerSubject });
  if (!verified.verified) {
    return { ...decision("blocked", "autonomy_policy_not_verified"), errors: verified.errors };
  }
  const taskFields = [
    "taskId", "repository", "branch", "status", "operation", "path",
    "changedFiles", "changedLines", "baseSha",
  ];
  if (!task || typeof task !== "object" || Array.isArray(task) ||
      Object.keys(task).some((key) => !taskFields.includes(key)) ||
      taskFields.some((key) => !Object.prototype.hasOwnProperty.call(task, key))) {
    return decision("blocked", "task_descriptor_invalid");
  }
  if (task.repository !== REPOSITORY || task.branch !== BRANCH ||
      typeof task.taskId !== "string" || !/^[A-Z][A-Z0-9-]{2,63}$/.test(task.taskId) ||
      task.status !== "pending" || typeof task.baseSha !== "string" ||
      !/^[a-f0-9]{40}$/.test(task.baseSha)) {
    return decision("blocked", "task_context_or_status_invalid");
  }
  if (OWNER_APPROVAL_OPERATIONS.has(task.operation)) {
    return decision("owner_approval_required", "operation_outside_preauthorized_scope", true);
  }
  if (!ALLOWED_OPERATIONS.includes(task.operation)) {
    return decision("blocked", "operation_not_allowlisted");
  }
  if (!isSafeRepoPath(task.path) ||
      !ALLOWED_PATH_PREFIXES.some((prefix) => task.path.startsWith(prefix))) {
    return decision("owner_approval_required", "path_outside_preauthorized_scope", true);
  }
  if (task.changedFiles !== policy.maxFilesPerTask ||
      !Number.isInteger(task.changedLines) || task.changedLines < 1 ||
      task.changedLines > policy.maxChangedLines) {
    return decision("owner_approval_required", "change_size_outside_preauthorized_scope", true);
  }
  const runtimeBooleanFields = [
    "isolatedCheckout", "networkEnabled", "credentialsPresent",
    "emergencyStopActive", "killSwitchActive",
  ];
  const runtimeFields = [...runtimeBooleanFields, "baseCiStatus", "baseCiSha"];
  if (!runtime || typeof runtime !== "object" || Array.isArray(runtime) ||
      Object.keys(runtime).some((key) => !runtimeFields.includes(key)) ||
      runtimeFields.some((key) => !Object.prototype.hasOwnProperty.call(runtime, key)) ||
      runtimeBooleanFields.some((key) => typeof runtime[key] !== "boolean") ||
      typeof runtime.baseCiStatus !== "string" || typeof runtime.baseCiSha !== "string") {
    return decision("blocked", "runtime_attestation_invalid");
  }
  if (runtime.emergencyStopActive === true || runtime.killSwitchActive === true) {
    return decision("paused", "emergency_or_kill_switch_active", false);
  }
  if (runtime.isolatedCheckout !== true || runtime.networkEnabled !== false ||
      runtime.credentialsPresent !== false) {
    return decision("blocked", "sandbox_isolation_requirements_not_met");
  }
  if (runtime.baseCiStatus !== "success" || runtime.baseCiSha !== task.baseSha) {
    return decision("paused", "base_ci_not_successful_for_exact_sha", false);
  }

  return {
    state: "preauthorized_scope_match",
    reason: "task_fits_owner_signed_low_risk_policy",
    approvalRequired: false,
    policyScopeMatched: true,
    policyId: policy.policyId,
    taskId: task.taskId,
    allowedOperations: [...ALLOWED_OPERATIONS],
    executionAllowed: false,
    runnerInvoked: false,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  ALLOWED_OPERATIONS,
  ALLOWED_PATH_PREFIXES,
  OWNER_APPROVAL_OPERATIONS,
  POLICY_LIFETIME_MS,
  evaluateAutonomyTask,
  signAutonomyPolicyForTrustedServer,
  validateAutonomyPolicy,
  verifyAutonomyPolicy,
};
