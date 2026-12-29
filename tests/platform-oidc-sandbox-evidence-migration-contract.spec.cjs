const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/202612290010_platform_oidc_sandbox_evidence.sql"), "utf8");
const handler = fs.readFileSync(path.join(process.cwd(), "supabase/functions/_shared/proposal_ingest_handler.ts"), "utf8");
const original = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/202612290007_platform_oidc_proposal_ingest.sql"), "utf8");

const requiredMigration = [
  "add column if not exists sandbox_attestation jsonb",
  "add column if not exists sandbox_inspection_sha256 text",
  "drop function if exists public.ingest_platform_development_proposal_review_oidc(",
  "p_sandbox_attestation jsonb",
  "p_sandbox_inspection_sha256 text",
  "jsonb_typeof(p_sandbox_attestation) <> 'object'",
  "p_sandbox_attestation->>'inspectionSha256' is distinct from p_sandbox_inspection_sha256",
  "p_sandbox_attestation->>'repository' is distinct from p_repository",
  "p_sandbox_attestation->>'ref' is distinct from p_ref",
  "p_sandbox_attestation->>'commitSha' is distinct from p_commit_sha",
  "p_sandbox_attestation->>'workflowRef' is distinct from p_workflow_ref",
  "p_sandbox_attestation->>'runId' is distinct from p_run_id",
  "p_sandbox_attestation->>'runAttempt' is distinct from p_run_attempt::text",
  "sandbox_attestation, sandbox_inspection_sha256",
  "p_sandbox_attestation,",
  "p_sandbox_inspection_sha256",
  "revoke all on function public.ingest_platform_development_proposal_review_oidc(",
  ") to service_role;",
  "when unique_violation or check_violation then",
  "approvalRequired",
  "executionAllowed",
  "sideEffectsPerformed",
];
for (const item of requiredMigration) assert.ok(migration.includes(item), `Migration missing contract: ${item}`);
assert.ok(migration.includes("begin;") && migration.trimEnd().endsWith("commit;"), "Migration must be transactional");
assert.ok(!migration.includes("host_authenticated"), "SQL must not self-assert host authentication");
assert.ok(original.includes("p_token_expires_at timestamptz,\n  p_record jsonb"), "Original migration baseline changed unexpectedly");
assert.ok(handler.includes("p_sandbox_attestation: (body as any).sandboxEvidence"), "Edge Function does not pass sandbox evidence");
assert.ok(handler.includes("p_sandbox_inspection_sha256: sandboxCheck.inspectionSha256"), "Edge Function does not pass verified inspection digest");
assert.ok(handler.includes('admin.rpc("ingest_platform_development_proposal_review_oidc"'), "Edge Function RPC call missing");
console.log("OIDC sandbox evidence migration and Edge Function RPC contract verified.");
