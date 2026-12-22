const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/202612220006_stripe_trial_and_webhook_ledger.sql"), "utf8");

assert.match(sql, /create table if not exists public\.company_trial_claims/i);
assert.match(sql, /owner_id uuid primary key references auth\.users\(id\) on delete cascade/i);
assert.match(sql, /claimed_company_id uuid not null/i);
assert.doesNotMatch(sql, /claimed_company_id uuid not null references public\.companies/i);
assert.match(sql, /on conflict \(owner_id\) do nothing/i);
assert.match(sql, /create or replace function public\.claim_company_trial/i);
assert.match(sql, /select c\.owner_id[\s\S]*?from public\.companies c[\s\S]*?where c\.id = p_company_id/i);
assert.match(sql, /grant execute on function public\.claim_company_trial\(uuid, timestamptz, timestamptz\) to service_role/i);
assert.match(sql, /revoke all on table public\.company_trial_claims from public, anon, authenticated/i);

assert.match(sql, /create table if not exists public\.stripe_webhook_events/i);
assert.match(sql, /stripe_event_id text primary key/i);
assert.match(sql, /payload_sha256 text not null check \(payload_sha256 ~ '\^\[0-9a-f\]\{64\}\$'\)/i);
assert.match(sql, /processing_status in \('received', 'processing', 'processed', 'failed'\)/i);
assert.match(sql, /on conflict \(stripe_event_id\) do nothing/i);
assert.match(sql, /v_hash is distinct from p_payload_sha256/i);
assert.match(sql, /for update/i);
assert.match(sql, /interval '5 minutes'/i);
assert.match(sql, /returns integer[\s\S]*?attempt_count = attempt_count \+ 1[\s\S]*?return v_attempt_count/i);
assert.match(sql, /and attempt_count = p_attempt_count/i);
assert.match(sql, /grant execute on function public\.record_stripe_webhook_event\(text, text, text, text, timestamptz\) to service_role/i);
assert.match(sql, /grant execute on function public\.claim_stripe_webhook_event\(text\) to service_role/i);
assert.match(sql, /grant execute on function public\.finish_stripe_webhook_event\(text, integer, boolean, text\) to service_role/i);
assert.match(sql, /revoke all on table public\.stripe_webhook_events from public, anon, authenticated/i);

console.log("Stripe trial-claim and webhook-ledger migration contract passed");
