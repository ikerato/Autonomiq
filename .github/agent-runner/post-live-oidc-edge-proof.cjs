"use strict";

const fs = require("node:fs");

async function main() {
  const tokenPath = process.env.OIDC_TOKEN_PATH;
  const evidencePath = process.env.EVIDENCE_PATH;
  const bundlePath = process.env.BUNDLE_PATH;
  const endpoint = process.env.EDGE_FUNCTION_URL;
  const expectedCommit = process.env.GITHUB_SHA;
  const expectedRunId = process.env.GITHUB_RUN_ID;
  const expectedRunAttempt = process.env.GITHUB_RUN_ATTEMPT;
  const expectedEventName = process.env.GITHUB_EVENT_NAME;
  for (const [name, value] of Object.entries({ tokenPath, evidencePath, bundlePath, endpoint, expectedCommit, expectedRunId, expectedRunAttempt, expectedEventName })) {
    if (!value) throw new Error("live_edge_proof_input_missing:" + name);
  }
  const token = fs.readFileSync(tokenPath, "utf8");
  const sandboxEvidence = JSON.parse(fs.readFileSync(evidencePath, "utf8"));
  const sandboxAttestationBundle = JSON.parse(fs.readFileSync(bundlePath, "utf8"));
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const rewriteStatement = (bundle, mutate) => {
    const changed = clone(bundle);
    const statement = JSON.parse(Buffer.from(changed.dsseEnvelope.payload, "base64").toString("utf8"));
    mutate(statement);
    changed.dsseEnvelope.payload = Buffer.from(JSON.stringify(statement)).toString("base64");
    return changed;
  };
  const alteredSignature = clone(sandboxAttestationBundle);
  const originalSignature = alteredSignature.dsseEnvelope.signatures[0].sig;
  alteredSignature.dsseEnvelope.signatures[0].sig =
    Buffer.from(originalSignature, "base64").map((byte, index) => index === 0 ? byte ^ 1 : byte).toString("base64");
  const alteredTransparency = clone(sandboxAttestationBundle);
  const proof = alteredTransparency.verificationMaterial?.tlogEntries?.[0]?.inclusionProof;
  if (!proof || !Array.isArray(proof.hashes) || proof.hashes.length === 0) {
    throw new Error("live_attestation_transparency_proof_missing");
  }
  // rootHash/treeSize are redundant untrusted fields; the verifier uses the
  // signed checkpoint. Mutate an actual Merkle path node to test proof validity.
  proof.hashes[0] = Buffer.from(proof.hashes[0], "base64")
    .map((byte, index) => index === 0 ? byte ^ 1 : byte).toString("base64");
  const negativeCases = [
    { name: "evidence_digest_tampered", evidence: { ...sandboxEvidence, attestationId: sandboxEvidence.attestationId + "-tampered" }, bundle: sandboxAttestationBundle },
    { name: "repository_claim_tampered", evidence: sandboxEvidence, bundle: rewriteStatement(sandboxAttestationBundle, (s) => { s.predicate.repository = "attacker/Other"; }) },
    { name: "commit_claim_tampered", evidence: sandboxEvidence, bundle: rewriteStatement(sandboxAttestationBundle, (s) => { s.predicate.commit = "0".repeat(40); }) },
    { name: "workflow_claim_tampered", evidence: sandboxEvidence, bundle: rewriteStatement(sandboxAttestationBundle, (s) => { s.predicate.workflow = ".github/workflows/attacker.yml"; }) },
    { name: "run_identity_tampered", evidence: sandboxEvidence, bundle: rewriteStatement(sandboxAttestationBundle, (s) => { s.predicate.runId = "1"; }) },
    { name: "subject_digest_tampered", evidence: sandboxEvidence, bundle: rewriteStatement(sandboxAttestationBundle, (s) => { s.subject[0].digest.sha256 = "0".repeat(64); }) },
    { name: "signature_tampered", evidence: sandboxEvidence, bundle: alteredSignature },
    { name: "transparency_proof_tampered", evidence: sandboxEvidence, bundle: alteredTransparency },
  ];
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, sandboxEvidence, sandboxAttestationBundle, expectedCommit, expectedRunId, expectedRunAttempt, expectedEventName, negativeCases }),
    signal: AbortSignal.timeout(120000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.verified !== true || result.oidcVerified !== true ||
      result.dockerEvidenceVerified !== true || result.sigstoreVerified !== true ||
      result.executionAllowed !== false || result.sideEffectsPerformed !== false ||
      !Array.isArray(result.negativeResults) || result.negativeResults.length !== 8 ||
      result.negativeResults.some((test) => test.rejected !== true)) {
    throw new Error("live_oidc_sigstore_edge_proof_failed:" + JSON.stringify({ status: response.status, result }));
  }
  console.log(JSON.stringify({
    verified: true, oidcVerified: true, dockerEvidenceVerified: true, sigstoreVerified: true,
    repository: result.repository, ref: result.ref, commit: result.commit,
    workflowRef: result.workflowRef, runId: result.runId, runAttempt: result.runAttempt,
    inspectionSha256: result.inspectionSha256, subjectSha256: result.subjectSha256,
    signerIdentity: result.signerIdentity, negativeResults: result.negativeResults,
    negativeCasesPassed: result.negativeResults.length, executionAllowed: false, sideEffectsPerformed: false,
  }));
}
main().catch((error) => {
  console.error(error instanceof Error ? error.message : "live_edge_proof_failed");
  process.exitCode = 1;
});
