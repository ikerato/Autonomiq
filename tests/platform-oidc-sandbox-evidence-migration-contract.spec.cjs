const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const migration = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/202612290011_platform_sandbox_attestation_ingest.sql"), "utf8");
const handler = fs.readFileSync(path.join(process.cwd(), "supabase/functions/_shared/proposal_ingest_handler.ts"), "utf8");
const original = fs.readFileSync(path.join(process.cwd(), "supabase/migrations/202612290007_platform_oidc_proposal_ingest.sql"), "utf8");

const requiredMigration = [
  "add column if not exists sandbox_attestation_id text",
  "add column if not exists sandbox_container_id_hash text",
  "add column if not exists sandbox_image_id text",
  "add column if not exists sandbox_inspection_sha256 text",
  "add column if not exists sandbox_inspected_at timestamptz",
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
  "set sandbox_attestation_id = v_attestation_id",
  "sandbox_container_id_hash = v_container_hash",
  "sandbox_image_id = v_image_id",
  "sandbox_inspection_sha256 = p_sandbox_inspection_sha256",
  "sandbox_inspected_at = v_inspected_at",
  "revoke all on function public.ingest_platform_development_proposal_review_oidc(",
  ") to service_role;",
  "when unique_violation or check_violation then",
  "approvalRequired",
  "executionAllowed",
  "sideEffectsPerformed",
];
for (const item of requiredMigration) assert.ok(migration.includes(item), `Migration missing contract: ${item}`);
assert.ok(migration.includes("update public.platform_autonomy_runner_attestations") && migration.includes("where jti = p_jti and run_id = p_run_id and run_attempt = p_run_attempt"), "Sandbox evidence must be stored against the consumed one-use runner attestation");
assert.ok(!migration.includes("host_authenticated"), "SQL must not self-assert host authentication");
assert.ok(original.includes("p_token_expires_at timestamptz,\n  p_record jsonb"), "Original migration baseline changed unexpectedly");
assert.ok(handler.includes("p_sandbox_attestation: (body as any).sandboxEvidence"), "Edge Function does not pass sandbox evidence");
assert.ok(handler.includes("p_sandbox_inspection_sha256: sandboxCheck.inspectionSha256"), "Edge Function does not pass verified inspection digest");
assert.ok(handler.includes('admin.rpc("ingest_platform_development_proposal_review_oidc"'), "Edge Function RPC call missing");
console.log("OIDC sandbox evidence migration and Edge Function RPC contract verified.");
