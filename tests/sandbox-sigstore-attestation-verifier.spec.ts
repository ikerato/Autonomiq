import { verifySandboxSigstoreAttestation } from "../supabase/functions/_shared/sandbox_sigstore_attestation_verifier.ts";

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const identity = {
  repository: "ikerato/Autonomiq",
  ref: "refs/heads/feature/auth-recovery-test",
  sha: "a".repeat(40),
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  runId: "52600000000",
  runAttempt: "1",
};
const evidence = { version: 1, attestationId: "SBOX-TEST-0001" };

Deno.test("Sigstore sandbox verifier rejects missing or malformed bundles", async () => {
  const missing = await verifySandboxSigstoreAttestation(null, evidence, identity);
  const malformed = await verifySandboxSigstoreAttestation({ dsseEnvelope: { payload: "not-base64-json" } }, evidence, identity);
  assert(!missing.verified && missing.reason === "sandbox_sigstore_bundle_invalid", "missing bundle must fail closed");
  assert(!malformed.verified && malformed.reason === "sandbox_sigstore_verification_failed", "malformed bundle must fail closed");
});
Deno.test("Sigstore sandbox verifier rejects identity drift before cryptographic verification", async () => {
  const result = await verifySandboxSigstoreAttestation({}, evidence, { ...identity, ref: "refs/heads/main" });
  assert(!result.verified && result.reason === "sandbox_sigstore_bundle_invalid", "malformed bundle must be rejected");
  const invalid = await verifySandboxSigstoreAttestation(
    { dsseEnvelope: { payload: btoa(JSON.stringify({ predicateType: "wrong" })) } },
    evidence,
    { ...identity, workflowRef: "attacker/repo/.github/workflows/agent.yml@refs/heads/feature/auth-recovery-test" },
  );
  assert(!invalid.verified && invalid.reason === "sandbox_sigstore_identity_invalid", "wrong repository/workflow must fail closed");
});
