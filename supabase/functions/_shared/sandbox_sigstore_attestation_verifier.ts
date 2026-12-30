import { Buffer } from "node:buffer";
import { bundleFromJSON } from "npm:@sigstore/bundle@5.0.1";
import { TrustedRoot } from "npm:@sigstore/protobuf-specs@0.5.2";
import { toSignedEntity, toTrustMaterial, Verifier } from "npm:@sigstore/verify@4.1.5";
import tufSeeds from "npm:@sigstore/tuf@5.0.2/seeds.json" with { type: "json" };

const EXPECTED_PREDICATE_TYPE = "https://autonomiq.dev/attestation/sandbox-evidence/v1";
const EXPECTED_ISSUER = "https://token.actions.githubusercontent.com";
const TUF_MIRROR_URL = "https://tuf-repo-cdn.sigstore.dev";
const tufSeed = (tufSeeds as Record<string, any>)[TUF_MIRROR_URL];
if (!tufSeed?.targets?.["trusted_root.json"]) throw new Error("sigstore_embedded_trusted_root_missing");
const trustedRoot = TrustedRoot.fromJSON(JSON.parse(new TextDecoder().decode(decodeBase64(tufSeed.targets["trusted_root.json"]))));
const trustMaterial = toTrustMaterial(trustedRoot);
const verifier = new Verifier(trustMaterial, { ctlogThreshold: 1, tlogThreshold: 1 });

export type SandboxAttestationIdentity = {
  repository: string;
  ref: string;
  sha: string;
  workflowRef: string;
  jobWorkflowRef?: string;
  runId: string;
  runAttempt: string;
};
function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
export function canonicalSandboxEvidence(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalSandboxEvidence).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + canonicalSandboxEvidence(record[key])).join(",") + "}";
}
function workflowPath(identity: SandboxAttestationIdentity): string | null {
  const signerWorkflowRef = identity.jobWorkflowRef ?? identity.workflowRef;
  const prefix = identity.repository + "/";
  if (!signerWorkflowRef.startsWith(prefix)) return null;
  const remainder = signerWorkflowRef.slice(prefix.length);
  const separator = remainder.lastIndexOf("@");
  if (separator <= 0) return null;
  const path = remainder.slice(0, separator);
  const ref = remainder.slice(separator + 1);
  if (!path.startsWith(".github/workflows/") || ref !== identity.ref) return null;
  return path;
}

/**
 * Verify that GitHub signed the exact canonical Docker evidence submitted with
 * the OIDC token. The signer workflow/ref and predicate claims must match the
 * independently verified OIDC identity. This function never authorizes execution.
 */
export async function verifySandboxSigstoreAttestation(
  bundle: unknown,
  evidence: unknown,
  identity: SandboxAttestationIdentity,
  cryptoImpl: Crypto = crypto,
): Promise<{ verified: true; subjectSha256: string; signerIdentity: string } | { verified: false; reason: string }> {
  try {
    if (!bundle || typeof bundle !== "object" || Array.isArray(bundle) ||
        typeof (bundle as any).dsseEnvelope?.payload !== "string") {
      return { verified: false, reason: "sandbox_sigstore_bundle_invalid" };
    }
    const path = workflowPath(identity);
    if (!path || identity.repository !== "ikerato/Autonomiq" ||
        identity.ref !== "refs/heads/feature/auth-recovery-test" ||
        !/^[a-f0-9]{40}$/.test(identity.sha) || !/^\d+$/.test(identity.runId) ||
        !/^\d+$/.test(identity.runAttempt)) {
      return { verified: false, reason: "sandbox_sigstore_identity_invalid" };
    }
    const statementBytes = decodeBase64((bundle as any).dsseEnvelope.payload);
    const statement = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(statementBytes));
    if (statement.predicateType !== EXPECTED_PREDICATE_TYPE) {
      return { verified: false, reason: "sandbox_sigstore_predicate_type_invalid" };
    }
    const predicate = statement.predicate;
    if (!predicate || predicate.repository !== identity.repository || predicate.ref !== identity.ref ||
        predicate.commit !== identity.sha || predicate.workflow !== path ||
        String(predicate.runId) !== identity.runId || String(predicate.runAttempt) !== identity.runAttempt) {
      return { verified: false, reason: "sandbox_sigstore_predicate_identity_mismatch" };
    }
    const artifactBytes = new TextEncoder().encode(canonicalSandboxEvidence(evidence));
    const subjectSha256 = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", artifactBytes)));
    if (!Array.isArray(statement.subject) ||
        !statement.subject.some((subject: any) => subject?.digest?.sha256 === subjectSha256)) {
      return { verified: false, reason: "sandbox_sigstore_subject_digest_mismatch" };
    }
    const expectedSigner = "https://github.com/" + (identity.jobWorkflowRef ?? identity.workflowRef);
    const verificationOptions = {
      extensions: { issuer: EXPECTED_ISSUER },
      subjectAlternativeName: "^" + expectedSigner.replaceAll(".", "\\.") + "$",
    } as never;
    const parsed = bundleFromJSON(bundle as never);
    const signedEntity = toSignedEntity(parsed, Buffer.from(statementBytes));
    const signer = verifier.verify(signedEntity, verificationOptions);
    if (signer?.identity?.extensions?.issuer !== EXPECTED_ISSUER ||
        signer?.identity?.subjectAlternativeName !== expectedSigner) {
      return { verified: false, reason: "sandbox_sigstore_signer_identity_mismatch" };
    }

    // Require an independently valid Merkle inclusion proof, even when the bundle
    // also contains a valid signed entry timestamp (SET).
    const proofOnlyBundle = JSON.parse(JSON.stringify(bundle)) as Record<string, any>;
    const tlogEntries = proofOnlyBundle.verificationMaterial?.tlogEntries;
    if (!Array.isArray(tlogEntries) || tlogEntries.length === 0 ||
        tlogEntries.some((entry: any) => !entry?.inclusionProof || !entry?.canonicalizedBody)) {
      return { verified: false, reason: "sandbox_sigstore_transparency_proof_missing" };
    }
    for (const entry of tlogEntries) delete entry.inclusionPromise;
    const proofOnlyParsed = bundleFromJSON(proofOnlyBundle as never);
    const proofOnlyEntity = toSignedEntity(proofOnlyParsed, Buffer.from(statementBytes));
    const proofOnlySigner = verifier.verify(proofOnlyEntity, verificationOptions);
    if (proofOnlySigner?.identity?.extensions?.issuer !== EXPECTED_ISSUER ||
        proofOnlySigner?.identity?.subjectAlternativeName !== expectedSigner) {
      return { verified: false, reason: "sandbox_sigstore_transparency_proof_invalid" };
    }
    return { verified: true, subjectSha256, signerIdentity: expectedSigner };
  } catch {
    return { verified: false, reason: "sandbox_sigstore_verification_failed" };
  }
}
