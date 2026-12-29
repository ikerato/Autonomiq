"use strict";

const assert = require("node:assert/strict");
const {
  validateRunnerSandboxHandoff,
} = require("../scripts/development-agent/runner_sandbox_handoff_contract.cjs");

const nowMs = 1_800_000_000_000;
const oidcEvidence = {
  verified: true,
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq",
  ref: "refs/heads/feature/auth-recovery-test",
  sha: "a".repeat(40),
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  eventName: "workflow_dispatch",
  runId: "52595127811",
  runAttempt: "1",
  jti: "github-oidc-jti-123456789",
};
const sandboxEvidence = {
  verified: true,
  attestationId: "SBOX-HOST-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  commitSha: "a".repeat(40),
  evidenceSha256: "b".repeat(64),
  source: "docker_inspect_host_prestart",
  trustLevel: "host_authenticated",
  verifiedBy: "trusted_host_verifier",
  inspectionSha256: "d".repeat(64),
  hostEvidenceSha256: "d".repeat(64),
  rootless: true,
  credentialsAbsent: true,
  networkDisabled: true,
  workspaceIsolated: true,
};
const policy = {
  verified: true,
  policyId: "AUP-0123456789ABCDEF0123456789ABCDEF",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  maxTasksPerRun: 1,
  maxFilesPerTask: 1,
  maxChangedLines: 40,
  allowedPathPrefixes: ["docs/", "tests/", "scripts/development-agent/"],
};
const handoff = {
  version: 1,
  handoffId: "HOF-TEST-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  commitSha: "a".repeat(40),
  workflowRef: oidcEvidence.workflowRef,
  runId: "52595127811",
  runAttempt: 1,
  audience: "autonomiq-development-agent",
  policyId: "AUP-0123456789ABCDEF0123456789ABCDEF",
  oidcJti: oidcEvidence.jti,
  sandboxAttestationId: "SBOX-HOST-001",
  sandboxCommitSha: "a".repeat(40),
  sandboxEvidenceSha256: "b".repeat(64),
  taskId: "DEVAGENT-001",
  workerId: "worker-1",
  allowedPaths: ["scripts/development-agent/"],
  maxTasks: 1,
  maxFiles: 1,
  maxChangedLines: 40,
  issuedAt: nowMs - 1000,
  expiresAt: nowMs + 30_000,
  nonce: "c".repeat(64),
};
const context = { handoff, oidcEvidence, sandboxEvidence, policy, nowMs, nonceState: "unused" };
const accepted = validateRunnerSandboxHandoff(context);
assert.equal(accepted.accepted, true);
assert.equal(accepted.executionAllowed, false);
assert.equal(accepted.approvalRequired, true);
assert.equal(accepted.sideEffectsPerformed, false);
assert.match(accepted.handoffSha256, /^[a-f0-9]{64}$/);

const rejects = [
  [{ ...handoff, branch: "main" }, context, "branch_not_allowed"],
  [{ ...handoff, commitSha: "d".repeat(40) }, context, "sandbox_commit_mismatch"],
  [{ ...handoff, audience: "other-audience" }, context, "handoff_audience_invalid"],
  [{ ...handoff, workerId: "worker-4" }, context, "worker_id_invalid"],
  [{ ...handoff, allowedPaths: ["supabase/functions/"] }, context, "handoff_paths_invalid"],
  [{ ...handoff, maxChangedLines: 500 }, context, "handoff_limits_invalid"],
  [{ ...handoff, expiresAt: nowMs - 1 }, context, "handoff_expired_or_lifetime_invalid"],
  [{ ...handoff, expiresAt: nowMs + 180_000 }, context, "handoff_expired_or_lifetime_invalid"],
  [{ ...handoff, extra: "untrusted" }, context, "handoff_field_not_allowed:extra"],
];
for (const [candidate, baseContext, expectedError] of rejects) {
  const result = validateRunnerSandboxHandoff({ ...baseContext, handoff: candidate });
  assert.equal(result.accepted, false);
  assert.ok(result.errors.includes(expectedError), expectedError);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.sideEffectsPerformed, false);
}

assert.ok(validateRunnerSandboxHandoff({ ...context, nonceState: "used" }).errors.includes("handoff_replay_detected"));
assert.ok(validateRunnerSandboxHandoff({ ...context, nonceState: "unknown" }).errors.includes("handoff_nonce_state_unavailable"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, oidcEvidence: { ...oidcEvidence, sha: "e".repeat(40) },
}).errors.includes("oidc_evidence_binding_failed"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, sandboxEvidence: { ...sandboxEvidence, networkDisabled: false },
}).errors.includes("sandbox_evidence_binding_failed"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, policy: { ...policy, maxFilesPerTask: 3 },
}).errors.includes("owner_policy_binding_failed"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, policy: { ...policy, allowedPathPrefixes: ["supabase/"] },
}).errors.includes("owner_policy_binding_failed"));


const untrustedHostEvidence = {
  ...sandboxEvidence,
  trustLevel: "host_observed_unverified",
  verifiedBy: "local_docker_inspect_only",
};
const untrustedResult = validateRunnerSandboxHandoff({
  ...context,
  sandboxEvidence: untrustedHostEvidence,
});
assert.equal(untrustedResult.accepted, false);
assert.ok(untrustedResult.errors.includes("sandbox_evidence_binding_failed"));
assert.equal(untrustedResult.executionAllowed, false);
assert.equal(untrustedResult.sideEffectsPerformed, false);


const tamperedHostDigest = validateRunnerSandboxHandoff({
  ...context,
  sandboxEvidence: { ...sandboxEvidence, hostEvidenceSha256: "e".repeat(64) },
});
assert.equal(tamperedHostDigest.accepted, false);
assert.ok(tamperedHostDigest.errors.includes("sandbox_evidence_binding_failed"));


assert.ok(validateRunnerSandboxHandoff({
  ...context, oidcEvidence: { ...oidcEvidence, eventName: "push" },
}).errors.includes("oidc_evidence_binding_failed"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, handoff: { ...handoff, workflowRef: "ikerato/AutonomiqXgithub/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test" },
}).errors.includes("workflow_ref_invalid"));
assert.ok(validateRunnerSandboxHandoff({
  ...context, handoff: { ...handoff, allowedPaths: ["scripts\\\\development-agent/escape.cjs"] },
}).errors.includes("handoff_paths_invalid"));

console.log("Runner-to-sandbox handoff contract passed");
