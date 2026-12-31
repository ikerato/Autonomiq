"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join("supabase", "migrations", name), "utf8").toLowerCase();
const identity = read("202612290001_platform_owner_identity_and_approval_nonces.sql");
const reviews = read("202612290003_platform_development_proposal_reviews.sql");
const ingest = read("202612290004_platform_agent_proposal_ingest.sql");
const atomicConsume = read("202612310001_atomic_owner_approval_eligibility.sql");
const decisions = read("202612310002_platform_development_proposal_decisions.sql");

for (const table of ["platform_memberships", "platform_development_tasks", "platform_approval_nonces"]) {
  assert.match(identity, new RegExp("alter table public\\." + table + " enable row level security"));
  assert.match(identity, new RegExp("revoke all on table public\\." + table + "[\\s\\S]*?from public, anon, authenticated"));
}
assert.match(identity, /grant select on table public\.platform_memberships to service_role/);
assert.match(identity, /grant select on table public\.platform_development_tasks to service_role/);
assert.match(identity, /grant select, insert, update on table public\.platform_approval_nonces to service_role/);
assert.match(identity, /'devagent-001'[\s\S]*?'blocked'/);

for (const fn of ["issue_platform_approval", "consume_platform_approval_nonce"]) {
  assert.match(identity, new RegExp("create or replace function public\\." + fn + "\\("));
  assert.match(identity, new RegExp("security definer[\\s\\S]*?set search_path = public, pg_temp"));
  assert.match(identity, new RegExp("revoke all on function public\\." + fn + "[\\s\\S]*?from public, anon, authenticated"));
  assert.match(identity, new RegExp("grant execute on function public\\." + fn + "[\\s\\S]*?to service_role"));
  assert.match(identity, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(identity, /status = 'active'[\s\S]*?revoked_at is null/);
}
assert.match(identity, /and consumed_at is null[\s\S]*?and expires_at > v_now/);
assert.match(identity, /where nonce_sha256 = p_nonce_sha256[\s\S]*?approval_id = p_approval_id[\s\S]*?proposal_sha256 = p_proposal_sha256[\s\S]*?owner_user_id = p_owner_user_id/);

assert.match(reviews, /create table if not exists public\.platform_development_proposal_reviews/);
assert.match(reviews, /alter table public\.platform_development_proposal_reviews enable row level security/);
assert.match(reviews, /revoke all on table public\.platform_development_proposal_reviews[\s\S]*?from public, anon, authenticated, service_role/);
assert.match(reviews, /grant select, insert on table public\.platform_development_proposal_reviews to service_role/);
assert.match(reviews, /create trigger platform_development_proposal_reviews_scope_guard/);
assert.match(reviews, /t\.status in \('pending', 'blocked'\)/);
assert.match(reviews, /allowed\.path_prefix/);

assert.match(ingest, /revoke all on function public\.ingest_platform_development_proposal_review[\s\S]*?from public, anon, authenticated/);
assert.match(ingest, /grant execute on function public\.ingest_platform_development_proposal_review[\s\S]*?to service_role/);
assert.match(ingest, /insert into public\.platform_agent_ingest_nonces/);
assert.match(ingest, /on conflict do nothing[\s\S]*?return false/);


const issueStart = identity.indexOf("create or replace function public.issue_platform_approval(");
const consumeStart = identity.indexOf("create or replace function public.consume_platform_approval_nonce(");
const consumeEnd = identity.indexOf("revoke all on function public.issue_platform_approval", consumeStart);
assert.ok(issueStart >= 0 && consumeStart > issueStart && consumeEnd > consumeStart,
  "both nonce RPC definitions must be present and independently inspectable");
const issueBody = identity.slice(issueStart, consumeStart);
const consumeBody = identity.slice(consumeStart, consumeEnd);
assert.match(issueBody, /where user_id = p_owner_user_id[\s\S]*?role = 'platform_owner'[\s\S]*?status = 'active'[\s\S]*?revoked_at is null/,
  "issuance must require the exact active platform owner");
assert.match(issueBody, /on conflict do nothing[\s\S]*?get diagnostics v_inserted = row_count[\s\S]*?return v_inserted = 1/,
  "duplicate nonce or approval IDs must fail issuance atomically");
assert.match(consumeBody, /where nonce_sha256 = p_nonce_sha256[\s\S]*?approval_id = p_approval_id[\s\S]*?proposal_sha256 = p_proposal_sha256[\s\S]*?owner_user_id = p_owner_user_id/,
  "consumption must bind every ledger identity field to the authenticated owner");
assert.match(consumeBody, /consumed_at is null[\s\S]*?expires_at > v_now[\s\S]*?where user_id = p_owner_user_id[\s\S]*?role = 'platform_owner'[\s\S]*?status = 'active'[\s\S]*?revoked_at is null/,
  "consumption must reject replay, expiry and revoked/inactive owners in the atomic update");
assert.match(consumeBody, /get diagnostics v_consumed = row_count[\s\S]*?return v_consumed = 1/,
  "exactly one successful row update is required for nonce consumption");

const atomicStart = atomicConsume.indexOf("create or replace function public.consume_platform_approval_nonce(");
const atomicEnd = atomicConsume.indexOf("revoke all on function public.consume_platform_approval_nonce", atomicStart);
assert.ok(atomicStart >= 0 && atomicEnd > atomicStart, "atomic consume RPC must be defined and privilege-restricted");
const atomicBody = atomicConsume.slice(atomicStart, atomicEnd);
assert.match(atomicConsume, /drop function if exists public\.consume_platform_approval_nonce\(uuid,bytea,text,text\)/,
  "legacy nonce-only consume signature must be removed");
for (const parameter of ["p_review_id text", "p_task_id text", "p_path text"]) {
  assert.ok(atomicBody.includes(parameter), "atomic consume RPC must accept " + parameter);
}
assert.match(atomicBody, /from public\.platform_development_tasks[\s\S]*?for update/,
  "task state must be row-locked during nonce consumption");
assert.match(atomicBody, /v_task\.status <> 'pending'/,
  "task must still be pending in the consuming transaction");
assert.match(atomicBody, /from public\.platform_development_proposal_reviews[\s\S]*?for update/,
  "review state must be row-locked during nonce consumption");
assert.match(atomicBody, /v_review\.status <> 'awaiting_owner_review'/,
  "review must still await owner review in the consuming transaction");
assert.match(atomicBody, /v_review\.task_id <> p_task_id[\s\S]*?v_review\.path <> p_path[\s\S]*?v_review\.proposal_sha256 <> p_proposal_sha256/,
  "review, task, path and proposal hash must be bound together");
assert.match(atomicBody, /unnest\(v_task\.allowed_paths\)/,
  "the exact path must still be allowed by the locked task");
assert.match(atomicBody, /update public\.platform_approval_nonces[\s\S]*?get diagnostics v_consumed = row_count[\s\S]*?return v_consumed = 1/,
  "nonce consumption must remain one-time and atomic after eligibility checks");

assert.match(atomicBody, /from public\\.platform_development_proposal_review_decisions[\\s\\S]*?where review_id = p_review_id/,
  "a terminal decision must block approval consumption atomically");

assert.match(decisions, /create table if not exists public\\.platform_development_proposal_review_decisions/);
assert.match(decisions, /review_id text not null unique/);
assert.match(decisions, /decision text not null check \\(decision in \\('rejected','withdrawn'\\)\\)/);
assert.match(decisions, /reason text not null check \\(length\\(btrim\\(reason\\)\\) between 8 and 500\\)/);
assert.match(decisions, /revoke all on table public\\.platform_development_proposal_review_decisions[\\s\\S]*?grant select on table public\\.platform_development_proposal_review_decisions to service_role/);
assert.doesNotMatch(decisions, /grant select, insert|grant insert on table public\\.platform_development_proposal_review_decisions/,
  "decision ledger writes must go through the security-definer RPC");
assert.match(decisions, /for share[\\s\\S]*?from public\\.platform_development_tasks[\\s\\S]*?for update[\\s\\S]*?from public\\.platform_development_proposal_reviews[\\s\\S]*?for update/);
assert.match(decisions, /on conflict \\(review_id\\) do nothing[\\s\\S]*?get diagnostics v_inserted = row_count[\\s\\S]*?return v_inserted = 1/);
assert.match(decisions, /revoke all on function public\\.decide_platform_development_proposal_review\\(uuid,text,text,text,text\\)[\\s\\S]*?from public, anon, authenticated/);
assert.match(decisions, /grant execute on function public\\.decide_platform_development_proposal_review\\(uuid,text,text,text,text\\)[\\s\\S]*?to service_role/);

console.log("Platform owner approval, nonce ledger and proposal review migration contract passed");
