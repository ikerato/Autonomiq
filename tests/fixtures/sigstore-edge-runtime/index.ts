// This function is copied into a fresh temporary Supabase project in CI; never deploy it.
// Debug runs persist worker logs in the disposable GitHub runner temp directory.
import { Buffer } from "node:buffer";
import { bundleFromJSON } from "npm:@sigstore/bundle@5.0.1";
import { TrustedRoot } from "npm:@sigstore/protobuf-specs@0.5.2";
import { toSignedEntity, toTrustMaterial, Verifier } from "npm:@sigstore/verify@4.1.5";
import tufSeeds from "npm:@sigstore/tuf@5.0.2/seeds.json" with { type: "json" };
import { verifySandboxSigstoreAttestation } from "./sandbox_sigstore_attestation_verifier.ts";

const EXPECTED_PREDICATE_TYPE = "https://autonomiq.dev/attestation/sandbox-evidence/v1";
const EXPECTED_ISSUER = "https://token.actions.githubusercontent.com";
const EXPECTED_IDENTITY =
  "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/autonomiq-sigstore-fixture\\.yml@refs/heads/feature/auth-recovery-test$";


// Use the official Sigstore verifier directly with the pinned trusted_root.json target.
// This avoids @sigstore/tuf's Node fs cache initialization, which Supabase Edge Runtime blocks.
const TUF_MIRROR_URL = "https://tuf-repo-cdn.sigstore.dev";
const tufSeed = (tufSeeds as Record<string, any>)[TUF_MIRROR_URL];
if (!tufSeed?.targets?.["trusted_root.json"]) {
  throw new Error("sigstore_embedded_trusted_root_missing");
}
const trustedRoot = TrustedRoot.fromJSON(
  JSON.parse(new TextDecoder().decode(decodeBase64(tufSeed.targets["trusted_root.json"]))),
);
const trustMaterial = toTrustMaterial(trustedRoot);
const VERIFIER_OPTIONS = { ctlogThreshold: 1, tlogThreshold: 1 };

function assert(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Error(reason);
}

function assertTufSeed(seed: any): asserts seed is { "root.json": string; targets: Record<string, string> } {
  if (!seed || typeof seed["root.json"] !== "string" || !seed.targets || typeof seed.targets !== "object") {
    throw new Error("sigstore_embedded_tuf_seed_missing");
  }
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

function encodeBase64(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value));
}

async function sha256(value: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", value);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function policyOptions(overrides: Record<string, unknown> = {}) {
  return {
    extensions: { issuer: EXPECTED_ISSUER },
    subjectAlternativeName: EXPECTED_IDENTITY,
    ...overrides,
  };
}

function verifyBundle(bundle: unknown, payload: Uint8Array, policy = policyOptions()) {
  const parsedBundle = bundleFromJSON(bundle as never);
  const signedEntity = toSignedEntity(parsedBundle, Buffer.from(payload));
  return new Verifier(trustMaterial, VERIFIER_OPTIONS).verify(signedEntity, policy as never);
}

function assertPredicateMatches(
  statement: any,
  expectedCommit: string,
  expectedRef: string,
  expectedWorkflow: string,
  expectedRepository = "ikerato/Autonomiq",
) {
  const predicate = statement.predicate ?? {};
  assert(
    predicate.repository === expectedRepository &&
    predicate.ref === expectedRef &&
    predicate.commit === expectedCommit &&
    predicate.workflow === expectedWorkflow,
    "signed_predicate_identity_or_commit_mismatch",
  );
}

async function mustReject(
  label: string,
  bundle: unknown,
  payload: Uint8Array,
  options: Record<string, unknown> = policyOptions(),
): Promise<string> {
  try {
    verifyBundle(bundle, payload, options as never);
  } catch {
    return label;
  }
  throw new Error(`negative_fixture_accepted:${label}`);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  try {
    const body = await request.json();
    assert(body && typeof body === "object", "request_body_invalid");
    assert(typeof body.expectedCommit === "string" && /^[a-f0-9]{40}$/.test(body.expectedCommit), "expected_commit_invalid");
    assert(body.expectedRef === "refs/heads/feature/auth-recovery-test", "expected_ref_not_allowed");
    assert(body.expectedWorkflow === ".github/workflows/autonomiq-sigstore-fixture.yml", "expected_workflow_not_allowed");

    const bundle = body.bundle;
    assert(bundle?.dsseEnvelope?.payload, "dsse_payload_missing");
    assert(body.sandboxEvidence && typeof body.sandboxEvidence === "object", "sandbox_evidence_missing");
    assert(typeof body.expectedRunId === "string" && typeof body.expectedRunAttempt === "string", "expected_run_identity_missing");
    const artifact = decodeBase64(body.artifactBase64);
    const statementBytes = decodeBase64(bundle.dsseEnvelope.payload);
    const statement = JSON.parse(new TextDecoder().decode(statementBytes));
    const artifactDigest = await sha256(artifact);

    assert(statement.predicateType === EXPECTED_PREDICATE_TYPE, "predicate_type_mismatch");
    assert(
      statement.subject?.some((subject: any) => subject.digest?.sha256 === artifactDigest),
      "subject_digest_mismatch",
    );
    const predicate = statement.predicate ?? {};
    assertPredicateMatches(
      statement,
      body.expectedCommit,
      body.expectedRef,
      body.expectedWorkflow,
    );

    // Verify with the official @sigstore/verify core and pinned official trusted_root.json.
    // This executes in Supabase's Edge Runtime container without invoking Node fs/TUF cache.
    const signer = verifyBundle(bundle, statementBytes, policyOptions());
    const sandboxSigstore = await verifySandboxSigstoreAttestation(bundle, body.sandboxEvidence, {
      repository: "ikerato/Autonomiq", ref: body.expectedRef, sha: body.expectedCommit,
      workflowRef: "ikerato/Autonomiq/" + body.expectedWorkflow + "@" + body.expectedRef,
      runId: body.expectedRunId, runAttempt: body.expectedRunAttempt,
    });
    assert(sandboxSigstore.verified, "sandbox_evidence_sigstore_binding_failed:" + (sandboxSigstore as any).reason);
    assert(signer?.identity?.extensions?.issuer === EXPECTED_ISSUER, "verified_issuer_mismatch");
    assert(
      signer?.identity?.subjectAlternativeName ===
        "https://github.com/ikerato/Autonomiq/.github/workflows/autonomiq-sigstore-fixture.yml@refs/heads/feature/auth-recovery-test",
      "verified_workflow_identity_mismatch",
    );

    const rejected: string[] = [];
    rejected.push(await mustReject("wrong_issuer", bundle, statementBytes, policyOptions({
      extensions: { issuer: "https://issuer.invalid" },
    })));
    rejected.push(await mustReject("wrong_workflow", bundle, statementBytes, policyOptions({
      subjectAlternativeName:
        "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/not-the-signer\\.yml@refs/heads/feature/auth-recovery-test$",
    })));
    rejected.push(await mustReject("wrong_repository", bundle, statementBytes, policyOptions({
      subjectAlternativeName:
        "^https://github\\.com/attacker/other-repository/\\.github/workflows/autonomiq-sigstore-fixture\\.yml@refs/heads/feature/auth-recovery-test$",
    })));

    const changedPredicate = structuredClone(bundle);
    const changedStatement = JSON.parse(new TextDecoder().decode(statementBytes));
    changedStatement.predicate.commit = "0".repeat(40);
    changedPredicate.dsseEnvelope.payload = encodeBase64(
      new TextEncoder().encode(JSON.stringify(changedStatement)),
    );
    rejected.push(await mustReject("modified_predicate", changedPredicate, statementBytes));

    const changedSignature = structuredClone(bundle);
    const signature = changedSignature.dsseEnvelope?.signatures?.[0]?.sig;
    assert(typeof signature === "string" && signature.length > 4, "dsse_signature_missing");
    changedSignature.dsseEnvelope.signatures[0].sig =
      (signature[0] === "A" ? "B" : "A") + signature.slice(1);
    rejected.push(await mustReject("modified_signature", changedSignature, statementBytes));

    const changedTransparency = structuredClone(bundle);
    const hashes = changedTransparency.verificationMaterial?.tlogEntries?.[0]?.inclusionProof?.hashes;
    assert(Array.isArray(hashes) && hashes.length > 0, "transparency_inclusion_proof_missing");
    hashes[0] = (hashes[0][0] === "A" ? "B" : "A") + hashes[0].slice(1);
    rejected.push(await mustReject("modified_transparency_proof", changedTransparency, statementBytes));

    const changedArtifact = new Uint8Array([...artifact, 0x20]);
    const changedArtifactDigest = await sha256(changedArtifact);
    assert(
      !statement.subject?.some((subject: any) => subject.digest?.sha256 === changedArtifactDigest),
      "modified_subject_digest_accepted",
    );
    rejected.push("modified_subject_digest");

    let wrongCommitRejected = false;
    try {
      assertPredicateMatches(
        statement,
        "0".repeat(40),
        body.expectedRef,
        body.expectedWorkflow,
      );
    } catch {
      wrongCommitRejected = true;
    }
    assert(wrongCommitRejected, "wrong_source_commit_accepted");
    rejected.push("wrong_source_commit");

    let wrongRepositoryRejected = false;
    try {
      assertPredicateMatches(
        statement,
        body.expectedCommit,
        body.expectedRef,
        body.expectedWorkflow,
        "attacker/other-repository",
      );
    } catch {
      wrongRepositoryRejected = true;
    }
    assert(wrongRepositoryRejected, "wrong_predicate_repository_accepted");
    rejected.push("wrong_predicate_repository");

    return Response.json({
      verified: true,
      sandboxEvidenceSigstoreVerified: sandboxSigstore.verified,
      sandboxEvidenceSubjectSha256: sandboxSigstore.subjectSha256,
      sandboxEvidenceSignerIdentity: sandboxSigstore.signerIdentity,
      runtime: "supabase-edge-runtime",
      trustRootSource: "@sigstore/tuf@5.0.2/seeds.json:trusted_root.json",
      trustRootUpdateMode: "pinned_snapshot_not_live_tuf",
      issuer: signer.identity.extensions.issuer,
      signerIdentity: signer.identity.subjectAlternativeName,
      subjectSha256: artifactDigest,
      rejected,
      checks: [
        "valid_bundle",
        "pinned_official_trusted_root_snapshot",
        "fulcio_certificate",
        "rekor_inclusion_proof",
        "exact_issuer",
        "exact_workflow_identity",
        "repository",
        "source_ref_and_commit",
        "predicate_type_and_subject_digest",
        "wrong_issuer",
        "wrong_workflow",
        "wrong_repository",
        "modified_predicate",
        "modified_signature",
        "modified_transparency_proof",
        "modified_subject_payload",
        "wrong_source_commit",
        "wrong_predicate_repository",
      ],
    });
  } catch (error) {
    console.error("sigstore_edge_runtime_test_failed", error);
    return Response.json({
      verified: false,
      error: error instanceof Error ? error.message : "unknown_error",
    }, { status: 500 });
  }
});
