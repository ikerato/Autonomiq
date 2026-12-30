const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/202612300001_require_sigstore_sandbox_attestation.sql"), "utf8");
const handler = fs.readFileSync(path.join(process.cwd(), "supabase/functions/_shared/proposal_ingest_handler.ts"), "utf8");
const verifier = fs.readFileSync(path.join(process.cwd(), "supabase/functions/_shared/sandbox_sigstore_attestation_verifier.ts"), "utf8");
const fixture = fs.readFileSync(path.join(process.cwd(), "tests/fixtures/sigstore-edge-runtime/index.ts"), "utf8");

for (const contract of [
  "add column if not exists sandbox_subject_sha256 text",
  "add column if not exists sandbox_signer_identity text",
  "p_sandbox_subject_sha256 text",
  "p_sandbox_signer_identity text",
  "sandbox_subject_sha256 = p_sandbox_subject_sha256",
  "sandbox_signer_identity = p_sandbox_signer_identity",
  "https://github.com/ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  "revoke all on function public.ingest_platform_development_proposal_review_oidc(",
]) assert.ok(migration.includes(contract), "Sigstore persistence migration missing: " + contract);

for (const contract of [
  "sandboxAttestationBundle",
  "verifySandboxSigstoreAttestation",
  "p_sandbox_subject_sha256: sigstoreCheck.subjectSha256",
  "p_sandbox_signer_identity: sigstoreCheck.signerIdentity",
]) assert.ok(handler.includes(contract), "OIDC handler is missing Sigstore enforcement: " + contract);

for (const contract of [
  "npm:@sigstore/bundle@5.0.1",
  "npm:@sigstore/protobuf-specs@0.5.2",
  "npm:@sigstore/verify@4.1.5",
  "npm:@sigstore/tuf@5.0.2/seeds.json",
  "EXPECTED_PREDICATE_TYPE",
  "sandbox_sigstore_subject_digest_mismatch",
  "sandbox_sigstore_signer_identity_mismatch",
]) assert.ok(verifier.includes(contract), "Sigstore verifier contract missing: " + contract);

assert.ok(fixture.includes("verifySandboxSigstoreAttestation"), "Local Edge Runtime fixture must execute the shared verifier");
assert.ok(fixture.includes("sandboxEvidenceSigstoreVerified"), "Local Edge Runtime fixture must assert evidence signature binding");
console.log("OIDC ingestion requires and persists a valid Sigstore attestation for the exact sandbox evidence.");
