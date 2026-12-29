"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationPath = path.join("supabase", "migrations", "202612290007_platform_oidc_proposal_ingest.sql");
const migration = fs.readFileSync(migrationPath, "utf8").toLowerCase();
const handler = fs.readFileSync(path.join("supabase", "functions", "_shared", "proposal_ingest_handler.ts"), "utf8");
const endpoint = fs.readFileSync(path.join("supabase", "functions", "platform-proposal-ingest-oidc", "index.ts"), "utf8");

assert.match(migration, /create or replace function public\.ingest_platform_development_proposal_review_oidc/);
assert.match(migration, /public\.record_platform_autonomy_runner_attestation\(/);
assert.match(migration, /basesha[\s\S]*is distinct from p_commit_sha/);
assert.match(migration, /executionallowed[\s\S]*is distinct from 'false'/);
assert.match(migration, /insert into public\.platform_development_proposal_reviews/);
assert.match(migration, /exception\s+when unique_violation or check_violation then[\s\S]*return false/);
assert.match(migration, /revoke all on function public\.ingest_platform_development_proposal_review_oidc[\s\S]*from public, anon, authenticated/);
assert.match(migration, /grant execute on function public\.ingest_platform_development_proposal_review_oidc[\s\S]*to service_role/);
assert.match(handler, /PLATFORM_AGENT_OIDC_INGEST_ENABLED/);
assert.match(handler, /PLATFORM_AUTONOMY_POLICY_ENABLED/);
assert.match(handler, /PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED/);
assert.match(handler, /identity\.sha !== \(body as any\)\.record\.proposal\.baseSha/);
assert.match(handler, /verifyGitHubActionsOidcToken/);
assert.match(handler, /verifyStoredPolicy/);
assert.match(handler, /validateProposalReviewRecord/);
assert.match(handler, /ingest_platform_development_proposal_review_oidc/);
assert.match(handler, /executionAllowed: false/);
assert.match(endpoint, /createOidcProposalIngestHandler/);
const oidcHandler = handler.slice(handler.indexOf("export function createOidcProposalIngestHandler"));
assert(oidcHandler.length > 0);
assert.doesNotMatch(oidcHandler, /PLATFORM_AGENT_INGEST_ACTIVE_SIGNING_KEY/, "OIDC ingestion handler must not depend on the legacy long-lived HMAC credential");
console.log("OIDC proposal ingestion migration and handler contract passed");
