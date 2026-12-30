// This function is copied into a fresh temporary Supabase project in CI; never deploy it.
// Debug runs persist worker logs in the disposable GitHub runner temp directory.
import { Buffer } from "node:buffer";
import { verify } from "npm:sigstore@5.0.3";
import tufSeeds from "npm:@sigstore/tuf@5.0.2/seeds.json" with { type: "json" };

const EXPECTED_PREDICATE_TYPE = "https://autonomiq.dev/attestation/sandbox-evidence/v1";
const EXPECTED_ISSUER = "https://token.actions.githubusercontent.com";
const EXPECTED_IDENTITY =
  "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/autonomiq-sigstore-fixture\\.yml@refs/heads/feature/auth-recovery-test$";
const TUF_CACHE = "/tmp/autonomiq-sigstore-edge-runtime/tuf-cache";


// Supabase permits selected sync filesystem APIs during module evaluation only.
// Seed the exact embedded TUF root/targets from the pinned official @sigstore/tuf package here.
// TUFClient will see the existing cache and skip mkdirSync/writeFileSync inside the request worker.
const TUF_MIRROR_URL = "https://tuf-repo-cdn.sigstore.dev";
const TUF_REPO_CACHE = `${TUF_CACHE}/tuf-repo-cdn.sigstore.dev`;
const TUF_TARGETS_CACHE = `${TUF_REPO_CACHE}/targets`;
const tufSeed = (tufSeeds as Record<string, any>)[TUF_MIRROR_URL];
assertTufSeed(tufSeed);
Deno.mkdirSync(TUF_TARGETS_CACHE, { recursive: true });
Deno.writeFileSync(`${TUF_REPO_CACHE}/root.json`, Uint8Array.from(atob(tufSeed["root.json"]), (c) => c.charCodeAt(0)));
for (const [targetName, targetBase64] of Object.entries(tufSeed.targets as Record<string, string>)) {
  Deno.writeFileSync(`${TUF_TARGETS_CACHE}/${targetName}`, Uint8Array.from(atob(targetBase64), (c) => c.charCodeAt(0)));
}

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
    certificateIssuer: EXPECTED_ISSUER,
    certificateIdentityURI: EXPECTED_IDENTITY,
    tufCachePath: TUF_CACHE,
    ...overrides,
  };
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
    await verify(bundle as never, Buffer.from(payload), options as never);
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

    // Match the pinned Deno verifier: Sigstore verifies the DSSE statement payload here;
    // the artifact's subject digest is checked explicitly above and below.
    // This executes in Supabase's Edge Runtime container, not the GitHub-hosted Deno CLI process.
    const signer = await verify(bundle, Buffer.from(statementBytes), policyOptions());
    assert(signer?.identity?.extensions?.issuer === EXPECTED_ISSUER, "verified_issuer_mismatch");
    assert(
      signer?.identity?.subjectAlternativeName ===
        "https://github.com/ikerato/Autonomiq/.github/workflows/autonomiq-sigstore-fixture.yml@refs/heads/feature/auth-recovery-test",
      "verified_workflow_identity_mismatch",
    );

    const rejected: string[] = [];
    rejected.push(await mustReject("wrong_issuer", bundle, statementBytes, policyOptions({
      certificateIssuer: "https://issuer.invalid",
    })));
    rejected.push(await mustReject("wrong_workflow", bundle, statementBytes, policyOptions({
      certificateIdentityURI:
        "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/not-the-signer\\.yml@refs/heads/feature/auth-recovery-test$",
    })));
    rejected.push(await mustReject("wrong_repository", bundle, statementBytes, policyOptions({
      certificateIdentityURI:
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
      runtime: "supabase-edge-runtime",
      issuer: signer.identity.extensions.issuer,
      signerIdentity: signer.identity.subjectAlternativeName,
      subjectSha256: artifactDigest,
      rejected,
      checks: [
        "valid_bundle",
        "trusted_root_and_tuf",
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
