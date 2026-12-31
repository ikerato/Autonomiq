"use strict";

// Live negative mutation proof is triggered by [run-live-oidc-sigstore-edge].
// Re-run live proof after independent Merkle inclusion verification [run-live-oidc-sigstore-edge].
// Live proof now mutates a Merkle audit-path node [run-live-oidc-sigstore-edge].

const assert = require("node:assert/strict");
const fs = require("node:fs");

const workflow = fs.readFileSync(".github/workflows/autonomiq-development-agent.yml", "utf8");
const checksWorkflow = fs.readFileSync(".github/workflows/autonomiq-checks.yml", "utf8");
const oidcVerifier = fs.readFileSync("supabase/functions/_shared/github_actions_oidc_verifier.ts", "utf8");
const coordinator = fs.readFileSync(".github/agent-runner/create-live-oidc-sandbox-evidence.ts", "utf8");
const edge = fs.readFileSync("tests/fixtures/live-oidc-edge-runtime/index.ts", "utf8");
const post = fs.readFileSync(".github/agent-runner/post-live-oidc-edge-proof.cjs", "utf8");
const sigstore = fs.readFileSync("supabase/functions/_shared/sandbox_sigstore_attestation_verifier.ts", "utf8");

assert.match(workflow, /workflow_call:/);
assert.match(workflow, /workflow_dispatch:/);
assert.ok(workflow.includes("github.event_name == 'push' || github.event_name == 'workflow_dispatch'"), "workflow must support both reusable push proof and direct manual dispatch");
assert.match(workflow, /github.event_name == 'push'/);
assert.match(checksWorkflow, /live-oidc-sigstore-edge:/);
assert.ok(checksWorkflow.includes('[run-live-oidc-sigstore-edge]'));
assert.match(checksWorkflow, /uses: \.\/\.github\/workflows\/autonomiq-development-agent\.yml/);
assert.match(oidcVerifier, /job_workflow_ref/);
assert.match(oidcVerifier, /oidc_reusable_workflow_mismatch/);
assert.match(workflow, /github\.ref == 'refs\/heads\/feature\/auth-recovery-test'/);
assert.match(workflow, /id-token:\s*write/);
assert.match(workflow, /attestations:\s*write/);
assert.match(workflow, /artifact-metadata:\s*write/);
assert.doesNotMatch(workflow, /contents:\s*write|pull-requests:\s*write|deployments:\s*write|secrets:/);
assert.match(workflow, /create-live-oidc-sandbox-evidence\.ts/);
assert.match(workflow, /actions\/attest@v4/);
assert.match(coordinator, /autonomiq-development-agent\.yml/);
assert.match(coordinator, /workflow_dispatch/);
assert.match(coordinator, /eventName === "push"/);
assert.match(coordinator, /CHECKS_WORKFLOW_REF/);
assert.match(coordinator, /AGENT_WORKFLOW_REF/);
assert.match(coordinator, /jobWorkflowRef/);
assert.match(coordinator, /eventName: "workflow_dispatch"/);

assert.match(workflow, /live-oidc-runtime-test/);
assert.match(workflow, /post-live-oidc-edge-proof\.cjs/);
assert.match(workflow, /if: always\(\)/);
assert.match(workflow, /Remove short-lived OIDC token from runner temp/);
assert.match(workflow, /Stop the disposable local Supabase stack/);
assert.match(workflow, /supabase stop --no-backup/);
assert.match(workflow, /Disposable local Supabase services started successfully; local generated keys were not printed/);
assert.match(workflow, /REDACTED_LOCAL_KEY/);
const liveProofScript = fs.readFileSync(".github/agent-runner/post-live-oidc-edge-proof.cjs", "utf8");
for (const mutation of ["evidence_digest_tampered", "repository_claim_tampered", "commit_claim_tampered",
  "workflow_claim_tampered", "run_identity_tampered", "subject_digest_tampered",
  "signature_tampered", "transparency_proof_tampered"]) {
  assert.ok(liveProofScript.includes(mutation), "live Edge proof must reject " + mutation);
}
assert.match(liveProofScript, /negativeResults\.length !== 8/);
assert.match(liveProofScript, /negativeResults\.some\(\(test\) => test\.rejected !== true\)/);
assert.match(fs.readFileSync(".github/agent-runner/create-live-oidc-sandbox-evidence.ts", "utf8"), /url\.port !== "443"/);
assert.match(fs.readFileSync(".github/agent-runner/create-live-oidc-sandbox-evidence.ts", "utf8"), /run-actions-\[a-z0-9-\]/);
assert.ok(workflow.indexOf("Serve the local same-run OIDC and Sigstore verifier") < workflow.indexOf("Verify live OIDC identity and create real pre-start Docker evidence"), "warm the local Edge Runtime before requesting the short-lived OIDC token");
assert.doesNotMatch(workflow, /supabase functions deploy|supabase db push|SUPABASE_SERVICE_ROLE_KEY/);

for (const claim of ["push", "runId", "runAttempt", "workflowRef", "jobWorkflowRef", "verifyGitHubActionsOidcToken"]) {
  assert.ok(coordinator.includes(claim), "host coordinator must bind live OIDC claim: " + claim);
}
assert.match(coordinator, /createSandboxPreStartEvidence/);
assert.match(coordinator, /tokenStoredOnlyInRunnerTemp:\s*true/);
assert.match(coordinator, /tokenPrinted:\s*false/);
assert.match(coordinator, /started:\s*result\.started/);
assert.match(coordinator, /canonical\(result\.envelope\)/);

assert.match(edge, /verifyGitHubActionsOidcToken/);
assert.match(edge, /expectedEventName/);
assert.match(edge, /eventName: "workflow_dispatch"/);
assert.match(edge, /CHECKS_WORKFLOW_REF/);
assert.match(edge, /AGENT_WORKFLOW_REF/);
assert.match(post, /GITHUB_EVENT_NAME/);
assert.match(workflow, /GITHUB_EVENT_NAME: \$\{\{ github\.event_name \}\}/);

assert.match(edge, /verifySandboxInspectionEvidence/);
assert.match(edge, /verifySandboxSigstoreAttestation/);
assert.match(edge, /negativeCases\.length > 12/);
assert.match(edge, /negativeResults\.push/);
assert.match(edge, /identity\.runId !== body\.expectedRunId/);
assert.match(edge, /identity\.runAttempt !== body\.expectedRunAttempt/);
assert.match(edge, /executionAllowed:\s*false/);
assert.match(edge, /sideEffectsPerformed:\s*false/);

assert.match(post, /OIDC_TOKEN_PATH/);
assert.match(post, /sandboxEvidence/);
assert.match(post, /sandboxAttestationBundle/);
assert.match(post, /oidcVerified !== true/);
assert.match(post, /dockerEvidenceVerified !== true/);
assert.match(post, /sigstoreVerified !== true/);
assert.doesNotMatch(post, /console\.log\([^)]*token/);

assert.match(sigstore, /sandbox_sigstore_predicate_identity_mismatch/);
assert.match(sigstore, /sandbox_sigstore_subject_digest_mismatch/);
assert.match(sigstore, /sandbox_sigstore_signer_identity_mismatch/);
assert.match(sigstore, /verifier\.verify\(signedEntity/);
assert.match(post, /proof\.hashes\[0\]/);
assert.match(post, /signed checkpoint/);
console.log("Live OIDC + Docker evidence + Sigstore same-run Edge proof contract passed");
