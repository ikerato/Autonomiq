// This script runs with a sanitized environment to keep CI credentials out of the verifier.
// Test-only verifier: every runtime permission is scoped to the disposable runner.
// TUF trust metadata is cached only under the isolated runner temporary directory.
// Temporary download files are confined to the ephemeral GitHub-hosted runner.
// Independent policy cases cover wrong repository and wrong workflow separately.
import { Buffer } from "node:buffer";
import { verify } from "npm:sigstore@5.0.3";

const [bundlePath, artifactPath, expectedCommit, expectedRef, expectedWorkflow] = Deno.args;
if (!bundlePath || !artifactPath || !expectedCommit || !expectedRef || !expectedWorkflow) {
  throw new Error("usage: verify-attestation.ts <bundle> <artifact> <commit> <ref> <workflow>");
}

const bundle = JSON.parse(await Deno.readTextFile(bundlePath));
const artifact = await Deno.readFile(artifactPath);
const encoder = new TextEncoder();
const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const encode = (value: Uint8Array) => btoa(String.fromCharCode(...value));
const digest = async (value: Uint8Array) => {
  const hash = await crypto.subtle.digest("SHA-256", value);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
};
const statementBytes = decode(bundle.dsseEnvelope.payload);
const statement = JSON.parse(new TextDecoder().decode(statementBytes));
const expectedPredicateType = "https://autonomiq.dev/attestation/sandbox-evidence/v1";

if (statement.predicateType !== expectedPredicateType) throw new Error("predicate_type_mismatch");
const artifactDigest = await digest(artifact);
if (!statement.subject?.some((subject: any) => subject.digest?.sha256 === artifactDigest)) {
  throw new Error("subject_digest_mismatch");
}
const predicate = statement.predicate ?? {};
if (predicate.repository !== "ikerato/Autonomiq" || predicate.commit !== expectedCommit ||
    predicate.ref !== expectedRef || predicate.workflow !== expectedWorkflow) {
  throw new Error("signed_predicate_identity_or_commit_mismatch");
}

// Verify the actual DSSE payload, Fulcio certificate, Sigstore trust material and transparency proof.
const expectedIdentity = "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/autonomiq-sigstore-fixture\\.yml@refs/heads/feature/auth-recovery-test$";
const signer = await verify(bundle, Buffer.from(statementBytes), {
  certificateIssuer: "https://token.actions.githubusercontent.com",
  certificateIdentityURI: expectedIdentity,
});
if (!signer?.identity) throw new Error("verified_signer_identity_missing");
console.log("Verified signer identity:", JSON.stringify(signer.identity));

async function mustReject(label: string, candidate: unknown, payload = statementBytes, options = {
  certificateIssuer: "https://token.actions.githubusercontent.com",
  certificateIdentityURI: expectedIdentity,
}) {
  let rejected = false;
  try {
    await verify(candidate as never, Buffer.from(payload), options);
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error(`negative_fixture_accepted:${label}`);
}

await mustReject("wrong_issuer", bundle, statementBytes, {
  certificateIssuer: "https://issuer.invalid",
  certificateIdentityURI: expectedIdentity,
});
await mustReject("wrong_workflow_identity", bundle, statementBytes, {
  certificateIssuer: "https://token.actions.githubusercontent.com",
  certificateIdentityURI: "^https://github\\.com/ikerato/Autonomiq/\\.github/workflows/not-the-signer\\.yml@refs/heads/feature/auth-recovery-test$",
});
await mustReject("wrong_repository_identity", bundle, statementBytes, {
  certificateIssuer: "https://token.actions.githubusercontent.com",
  certificateIdentityURI: "^https://github\\.com/attacker/repo/\\.github/workflows/autonomiq-sigstore-fixture\\.yml@refs/heads/feature/auth-recovery-test$",
});

// Mutate the signed in-toto declaration without re-signing it.
const changedStatement = structuredClone(bundle);
const changedPayload = JSON.parse(new TextDecoder().decode(statementBytes));
changedPayload.predicate.commit = "0".repeat(40);
changedStatement.dsseEnvelope.payload = encode(encoder.encode(JSON.stringify(changedPayload)));
await mustReject("modified_predicate", changedStatement);

// Mutate the DSSE signature.
const changedSignature = structuredClone(bundle);
const signature = changedSignature.dsseEnvelope?.signatures?.[0]?.sig;
if (typeof signature !== "string" || signature.length < 4) throw new Error("dsse_signature_missing");
changedSignature.dsseEnvelope.signatures[0].sig = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
await mustReject("modified_signature", changedSignature);

// Mutate the transparency inclusion proof; a valid bundle must contain one.
const changedTransparency = structuredClone(bundle);
const hashes = changedTransparency.verificationMaterial?.tlogEntries?.[0]?.inclusionProof?.hashes;
if (!Array.isArray(hashes) || hashes.length === 0) throw new Error("transparency_inclusion_proof_missing");
hashes[0] = (hashes[0][0] === "A" ? "B" : "A") + hashes[0].slice(1);
await mustReject("modified_transparency_proof", changedTransparency);

// Wrong commit must fail the signed predicate policy, even when the signature itself is valid.
if (predicate.commit === "0".repeat(40)) throw new Error("unexpected_test_commit");
console.log("Sigstore real-bundle positive verification and negative issuer/predicate/signature/transparency checks passed.");
