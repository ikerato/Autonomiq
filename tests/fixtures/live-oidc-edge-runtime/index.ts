import { verifyGitHubActionsOidcToken } from "./github_actions_oidc_verifier.ts";
import { verifySandboxInspectionEvidence } from "./sandbox_attestation_verifier.ts";
import { verifySandboxSigstoreAttestation } from "./sandbox_sigstore_attestation_verifier.ts";

const EXPECTED_BASE = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq" as const,
  repositoryId: "1503359773" as const,
  repositoryOwnerId: "371124626" as const,
  ref: "refs/heads/feature/auth-recovery-test" as const,
};
const CHECKS_WORKFLOW_REF =
  "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test" as const;
const AGENT_WORKFLOW_REF =
  "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test" as const;

function fail(reason: string, status = 401) {
  return Response.json({ verified: false, reason, executionAllowed: false, sideEffectsPerformed: false }, { status });
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return fail("method_not_allowed", 405);
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || typeof body.token !== "string" ||
        !body.sandboxEvidence || !body.sandboxAttestationBundle ||
        typeof body.expectedRunId !== "string" || typeof body.expectedRunAttempt !== "string" ||
        (body.expectedEventName !== "push" && body.expectedEventName !== "workflow_dispatch")) {
      return fail("live_oidc_sandbox_envelope_invalid", 400);
    }
    const sha = body.expectedCommit;
    if (typeof sha !== "string" || !/^[a-f0-9]{40}$/.test(sha)) return fail("live_commit_invalid", 400);
    const expected = body.expectedEventName === "push"
      ? { ...EXPECTED_BASE, sha, workflowRef: CHECKS_WORKFLOW_REF, jobWorkflowRef: AGENT_WORKFLOW_REF, eventName: "push" as const }
      : { ...EXPECTED_BASE, sha, workflowRef: AGENT_WORKFLOW_REF, eventName: "workflow_dispatch" as const };
    const oidc = await verifyGitHubActionsOidcToken(body.token, expected);
    if (!oidc.verified || !oidc.identity) return fail("live_oidc_identity_rejected:" + String(oidc.reason));
    const identity = oidc.identity;
    if (identity.runId !== body.expectedRunId || identity.runAttempt !== body.expectedRunAttempt ||
        identity.workflowRef !== expected.workflowRef ||
        identity.jobWorkflowRef !== ("jobWorkflowRef" in expected ? expected.jobWorkflowRef : undefined) ||
        identity.eventName !== body.expectedEventName) {
      return fail("live_oidc_run_context_mismatch");
    }
    const docker = await verifySandboxInspectionEvidence(body.sandboxEvidence, identity);
    if (!docker.verified) return fail("sandbox_inspection_rejected:" + docker.reason);
    const sigstore = await verifySandboxSigstoreAttestation(
      body.sandboxAttestationBundle, body.sandboxEvidence, identity,
    );
    if (!sigstore.verified) return fail("sandbox_sigstore_rejected:" + sigstore.reason);
    const negativeCases = Array.isArray(body.negativeCases) ? body.negativeCases : [];
    if (negativeCases.length > 12) return fail("negative_case_limit_exceeded", 400);
    const negativeResults = [];
    for (const testCase of negativeCases) {
      if (!testCase || typeof testCase.name !== "string" ||
          !testCase.evidence || !testCase.bundle) return fail("negative_case_invalid", 400);
      const rejected = await verifySandboxSigstoreAttestation(testCase.bundle, testCase.evidence, identity);
      negativeResults.push({ name: testCase.name, rejected: !rejected.verified,
        reason: rejected.verified ? "unexpectedly_verified" : rejected.reason });
    }
    return Response.json({
      verified: true,
      oidcVerified: true,
      dockerEvidenceVerified: true,
      sigstoreVerified: true,
      negativeResults,
      repository: identity.repository,
      ref: identity.ref,
      commit: identity.sha,
      workflowRef: identity.workflowRef,
      jobWorkflowRef: identity.jobWorkflowRef,
      runId: identity.runId,
      runAttempt: identity.runAttempt,
      inspectionSha256: docker.inspectionSha256,
      subjectSha256: sigstore.subjectSha256,
      signerIdentity: sigstore.signerIdentity,
      executionAllowed: false,
      sideEffectsPerformed: false,
      runtime: "supabase-edge-runtime",
    });
  } catch {
    return fail("live_oidc_sandbox_verification_failed", 503);
  }
});
