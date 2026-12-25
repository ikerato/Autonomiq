const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/202612220006_stripe_trial_and_webhook_ledger.sql"), "utf8");
const reservations = fs.readFileSync(path.join(root, "supabase/migrations/202612230002_stripe_trial_reservations.sql"), "utf8");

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


const recoveryControls = fs.readFileSync(path.join(root, "supabase/migrations/202612240001_stripe_webhook_recovery_controls.sql"), "utf8");
assert.match(recoveryControls, /add column if not exists next_attempt_at timestamptz/i);
assert.match(recoveryControls, /processing_status in \('received', 'processing', 'processed', 'failed', 'exhausted'\)/i);
assert.match(recoveryControls, /v_attempt_count >= 8/i);
assert.match(recoveryControls, /least\(3600, \(30 \* power\(2/i);
assert.match(recoveryControls, /for update skip locked/i);
assert.match(recoveryControls, /p_limit > 50/i);
assert.match(recoveryControls, /grant execute on function public\.claim_stripe_webhook_recovery_batch\(integer\) to service_role/i);
assert.match(recoveryControls, /revoke all on function public\.claim_stripe_webhook_recovery_batch\(integer\) from public, anon, authenticated/i);

const recoveryCandidates = fs.readFileSync(path.join(root, "supabase/migrations/202612250001_stripe_webhook_candidate_listing.sql"), "utf8");
assert.match(recoveryCandidates, /create or replace function public\.list_stripe_webhook_recovery_candidates\(p_limit integer default 20\)/i);
assert.match(recoveryCandidates, /processing_status in \('received', 'failed'\)[\s\S]*?next_attempt_at <= now\(\)/i);
assert.match(recoveryCandidates, /processing_status = 'processing'[\s\S]*?processing_started_at <= now\(\) - interval '5 minutes'/i);
assert.match(recoveryCandidates, /attempt_count < 8/i);
assert.doesNotMatch(recoveryCandidates, /update public\.stripe_webhook_events/i);
assert.match(recoveryCandidates, /revoke all on function public\.list_stripe_webhook_recovery_candidates\(integer\) from public, anon, authenticated/i);
assert.match(recoveryCandidates, /grant execute on function public\.list_stripe_webhook_recovery_candidates\(integer\) to service_role/i);

console.log("Stripe bounded webhook recovery controls contract passed");

console.log("Stripe trial-claim and webhook-ledger migration contract passed");

assert.match(reservations, /create table if not exists public\.company_trial_reservations/i);
assert.match(reservations, /unique index if not exists company_trial_reservations_pending_owner_uidx[\s\S]*?where status='pending'/i);
assert.match(reservations, /pg_advisory_xact_lock\(hashtextextended\(v_owner::text,0\)\)/i);
assert.match(reservations, /public\.reserve_company_trial\(p_company_id uuid,p_idempotency_key uuid\)/i);
assert.match(reservations, /on conflict\(owner_id\) do nothing returning owner_id/i);
assert.match(reservations, /public\.attach_company_trial_checkout/i);
assert.match(reservations, /public\.consume_company_trial_reservation/i);
assert.match(reservations, /public\.release_company_trial_reservation_after_verified_expiry/i);
assert.match(reservations, /status='pending'[\s\S]*?stripe_session_id=p_session_id/i);
assert.match(reservations, /revoke all on table public\.company_trial_reservations from public,anon,authenticated/i);
assert.match(reservations, /grant execute on function public\.reserve_company_trial\(uuid,uuid\) to service_role/i);
assert.match(reservations, /grant execute on function public\.release_company_trial_reservation_after_verified_expiry\(uuid,text,text\) to service_role/i);
assert.doesNotMatch(reservations, /grant execute on function public\.(?:reserve_company_trial|attach_company_trial_checkout|consume_company_trial_reservation|release_company_trial_reservation_after_verified_expiry)[^;]* to authenticated/i);


assert.match(reservations, /create table if not exists public\.company_trial_reservations/i);
assert.match(reservations, /unique index if not exists company_trial_reservations_pending_owner_uidx[\s\S]*?where status='pending'/i);
assert.match(reservations, /pg_advisory_xact_lock\(hashtextextended\(v_owner::text,0\)\)/i);
assert.match(reservations, /public\.reserve_company_trial\(p_company_id uuid,p_idempotency_key uuid\)/i);
assert.match(reservations, /on conflict\(owner_id\) do nothing returning owner_id/i);
assert.match(reservations, /public\.attach_company_trial_checkout/i);
assert.match(reservations, /public\.consume_company_trial_reservation/i);
assert.match(reservations, /public\.release_company_trial_reservation_after_verified_expiry/i);
assert.match(reservations, /status='pending'[\s\S]*?stripe_session_id=p_session_id/i);
assert.match(reservations, /revoke all on table public\.company_trial_reservations from public,anon,authenticated/i);
assert.match(reservations, /grant execute on function public\.reserve_company_trial\(uuid,uuid\) to service_role/i);
assert.match(reservations, /grant execute on function public\.release_company_trial_reservation_after_verified_expiry\(uuid,text,text\) to service_role/i);
assert.doesNotMatch(reservations, /grant execute on function public\.(?:reserve_company_trial|attach_company_trial_checkout|consume_company_trial_reservation|release_company_trial_reservation_after_verified_expiry)[^;]* to authenticated/i);

console.log("Stripe recoverable trial reservation migration contract passed");

const identityGuard = fs.readFileSync(path.join(root, "supabase/migrations/202612230004_trial_identity_guard.sql"), "utf8");
assert.match(identityGuard, /company_trial_reservations_pending_identity_uidx/i);
assert.match(identityGuard, /where r\.identity_key_hash=p_identity_key_hash and r\.status='pending'/i);
assert.match(identityGuard, /drop constraint if exists company_trial_claims_owner_id_fkey/i);
console.log("Stripe trial identity persistence contract passed");

const reservationRecovery = fs.readFileSync(path.join(root, "supabase/migrations/202612230005_trial_reservations_survive_auth_deletion.sql"), "utf8");
assert.match(reservationRecovery, /alter table public\.company_trial_reservations[\s\S]*?drop constraint if exists company_trial_reservations_owner_id_fkey/i);
console.log("Stripe trial reservation survives Auth deletion contract passed");
