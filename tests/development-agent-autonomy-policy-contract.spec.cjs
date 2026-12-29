"use strict";

const assert = require("node:assert/strict");
const {
  evaluateAutonomyTask,
  signAutonomyPolicyForTrustedServer,
  verifyAutonomyPolicy,
} = require("../scripts/development-agent/autonomy_policy_contract.cjs");

const nowMs = 1800000000000;
const signingKey = "synthetic-autonomy-policy-signing-key-only-for-tests";
const policy = {
  version: 1,
  policyId: "AUP-OWNER-LOW-RISK-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  ownerSubject: "owner:synthetic-test",
  issuedAt: nowMs - 1000,
  expiresAt: nowMs + 24 * 60 * 60 * 1000,
  maxTasksPerRun: 1,
  maxFilesPerTask: 1,
  maxChangedLines: 40,
  maxRetries: 1,
  allowedPathPrefixes: ["docs/", "tests/", "scripts/development-agent/"],
  allowedOperations: ["isolated_patch", "run_tests", "generate_report"],
};
policy.signature = signAutonomyPolicyForTrustedServer(policy, signingKey);
assert.equal(verifyAutonomyPolicy({ policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test" }).verified, true);
assert.equal(verifyAutonomyPolicy({ policy, signingKey, nowMs, expectedOwnerSubject: "owner:someone-else" }).verified, false);
assert.equal(verifyAutonomyPolicy({ policy, signingKey, nowMs }).verified, false);


const task = {
  taskId: "TASK-DEV-101",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  status: "pending",
  operation: "isolated_patch",
  path: "scripts/development-agent/autonomy_policy_contract.cjs",
  changedFiles: 1,
  changedLines: 24,
  baseSha: "a".repeat(40),
};
const runtime = {
  isolatedCheckout: true,
  networkEnabled: false,
  credentialsPresent: false,
  baseCiStatus: "success",
  baseCiSha: task.baseSha,
  emergencyStopActive: false,
  killSwitchActive: false,
};
const allowed = evaluateAutonomyTask({ policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test", task, runtime });
assert.equal(allowed.state, "preauthorized_scope_match");
assert.equal(allowed.approvalRequired, false, "in-scope work must not require per-task owner approval");
assert.equal(allowed.policyScopeMatched, true);
assert.equal(allowed.executionAllowed, false, "policy contract must not invoke or enable a runner");
assert.equal(allowed.runnerInvoked, false);
assert.equal(allowed.sideEffectsPerformed, false);

const outOfScope = [
  [{ ...task, operation: "deploy" }, runtime, "owner_approval_required"],
  [{ ...task, operation: "database_migration" }, runtime, "owner_approval_required"],
  [{ ...task, path: "supabase/migrations/0001.sql" }, runtime, "owner_approval_required"],
  [{ ...task, path: ".github/workflows/autonomiq-checks.yml" }, runtime, "owner_approval_required"],
  [{ ...task, changedLines: 41 }, runtime, "owner_approval_required"],
  [{ ...task, changedFiles: 2 }, runtime, "owner_approval_required"],
  [{ ...task, operation: "shell_command" }, runtime, "blocked"],
  [{ ...task, branch: "main" }, runtime, "blocked"],
];
for (const [candidate, environment, expected] of outOfScope) {
  assert.equal(evaluateAutonomyTask({
    policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test", task: candidate, runtime: environment,
  }).state, expected);
}

assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
  task,
  runtime: { ...runtime, networkEnabled: true },
}).reason, "sandbox_isolation_requirements_not_met");
assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
  task,
  runtime: { ...runtime, credentialsPresent: true },
}).reason, "sandbox_isolation_requirements_not_met");
assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
  task,
  runtime: { ...runtime, baseCiSha: "b".repeat(40) },
}).reason, "base_ci_not_successful_for_exact_sha");
assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
  task,
  runtime: { ...runtime, killSwitchActive: true },
}).state, "paused");


assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test", task,
  runtime: { ...runtime, killSwitchActive: undefined },
}).reason, "runtime_attestation_invalid");
assert.equal(evaluateAutonomyTask({
  policy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test", task,
  runtime: { isolatedCheckout: true, networkEnabled: false, credentialsPresent: false, baseCiStatus: "success", baseCiSha: task.baseSha, emergencyStopActive: false },
}).reason, "runtime_attestation_invalid");

const tamperedPolicy = { ...policy, maxChangedLines: 100 };
assert.equal(verifyAutonomyPolicy({
  policy: tamperedPolicy, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
}).verified, false);
assert.equal(verifyAutonomyPolicy({
  policy: { ...policy, expiresAt: nowMs - 1, signature: signAutonomyPolicyForTrustedServer(
    { ...policy, expiresAt: nowMs - 1 }, signingKey,
  ) },
  signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test",
}).verified, false);
assert.equal(verifyAutonomyPolicy({
  policy, signingKey: "wrong-key-with-more-than-thirty-two-bytes", nowMs, expectedOwnerSubject: "owner:synthetic-test",
}).verified, false);

const extraField = { ...policy, autoApproveEverything: true };
extraField.signature = signAutonomyPolicyForTrustedServer(extraField, signingKey);
assert.equal(verifyAutonomyPolicy({ policy: extraField, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test" }).verified, false);

assert.throws(() => signAutonomyPolicyForTrustedServer(policy, "short"), /signing_key_invalid/);
assert.equal(evaluateAutonomyTask({
  policy: { ...policy, signature: "0".repeat(64) }, signingKey, nowMs, expectedOwnerSubject: "owner:synthetic-test", task, runtime,
}).state, "blocked");

console.log("Owner-signed bounded autonomy policy contract passed");
