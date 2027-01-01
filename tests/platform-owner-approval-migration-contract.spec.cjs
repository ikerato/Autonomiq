"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join("supabase", "migrations", name), "utf8").toLowerCase();
const identity = read("202612290001_platform_owner_identity_and_approval_nonces.sql");
const reviews = read("202612290003_platform_development_proposal_reviews.sql");
const ingest = read("202612290004_platform_agent_proposal_ingest.sql");
const oidcIngest = read("202612290007_platform_oidc_proposal_ingest.sql");
const atomicConsume = read("202612310001_atomic_owner_approval_eligibility.sql");
const decisions = read("202612310002_platform_development_proposal_decisions.sql");
const noncePrivileges = read("202612310003_restrict_approval_nonce_ledger_writes.sql");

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
assert.match(ingest, /insert into public\.platform_development_proposal_reviews[\s\S]*?on conflict do nothing[\s\S]*?returning review_id into inserted_review_id[\s\S]*?return inserted_review_id is not null/,
  "valid duplicate HMAC proposals must burn their fresh nonce without creating another review");
assert.match(oidcIngest, /insert into public\.platform_development_proposal_reviews[\s\S]*?on conflict do nothing[\s\S]*?returning review_id into inserted_review_id[\s\S]*?return inserted_review_id is not null/,
  "valid duplicate OIDC proposals must retain the consumed JTI/run attestation");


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
assert.ok(atomicBody.includes("from public.platform_development_proposal_review_decisions") &&
  atomicBody.includes("where review_id = p_review_id"),
  "a terminal decision must block approval consumption atomically");

assert.ok(decisions.includes("create table if not exists public.platform_development_proposal_review_decisions"));
assert.ok(decisions.includes("review_id text not null unique"));
assert.ok(decisions.includes("decision text not null check (decision in ('rejected','withdrawn'))"));
assert.ok(decisions.includes("reason text not null check (length(btrim(reason)) between 8 and 500)"));
assert.ok(decisions.includes("grant select on table public.platform_development_proposal_review_decisions to service_role"));
assert.doesNotMatch(decisions, /grant select, insert|grant insert on table public\.platform_development_proposal_review_decisions/,
  "decision ledger writes must go through the security-definer RPC");
assert.ok(decisions.includes("for share") &&
  decisions.includes("from public.platform_development_tasks") &&
  decisions.includes("from public.platform_development_proposal_reviews") &&
  decisions.includes("for update"),
  "decision RPC must lock membership, task and review");
assert.ok(decisions.includes("on conflict (review_id) do nothing") &&
  decisions.includes("get diagnostics v_inserted = row_count") &&
  decisions.includes("return v_inserted = 1"),
  "one terminal decision per review must be enforced atomically");
assert.match(noncePrivileges, /revoke all on table public\.platform_approval_nonces[\s\S]*?from public, anon, authenticated, service_role/);
assert.match(noncePrivileges, /grant select on table public\.platform_approval_nonces to service_role/);
assert.doesNotMatch(noncePrivileges, /grant (?:insert|update|delete)|grant select,\s*insert|grant select,\s*update/,
  "nonce ledger must not expose direct DML grants, even to service_role");
assert.match(noncePrivileges, /do not purge automatically/);

assert.ok(decisions.includes("revoke all on function public.decide_platform_development_proposal_review(uuid,text,text,text,text)") &&
  decisions.includes("grant execute on function public.decide_platform_development_proposal_review(uuid,text,text,text,text)") &&
  decisions.includes("to service_role"),
  "decision RPC must be service-role-only");


const receiptConsumption = read("202612310006_platform_review_receipt_consumption_ledger.sql");
assert.ok(receiptConsumption.includes("select task_id into v_task_id") &&
  receiptConsumption.indexOf("select * into v_task from public.platform_development_tasks") <
  receiptConsumption.indexOf("select * into v_review from public.platform_development_proposal_reviews") &&
  receiptConsumption.includes("where task_id=v_task_id") &&
  receiptConsumption.includes("where review_id=p_review_id and task_id=v_task_id") &&
  receiptConsumption.includes("for update"),
  "receipt consumption must lock task before review to match the global lock order and avoid task/review deadlocks");
assert.ok(receiptConsumption.includes("v_task.status <> 'pending'") &&
  receiptConsumption.includes("v_task.repository <> 'ikerato/autonomiq'") &&
  receiptConsumption.includes("v_task.branch <> 'feature/auth-recovery-test'"),
  "receipt consumption must reject blocked or out-of-scope tasks before consuming the receipt");

const atomicReceipt = read("202612310007_atomic_receipt_and_execution_authorization.sql");
assert.ok(atomicReceipt.includes("create or replace function public.consume_receipt_and_issue_execution_authorization("),
  "combined RPC must be present");
assert.ok(atomicReceipt.includes("coalesce(auth.role(),'') <> 'service_role'"),
  "combined RPC must be service-role only");
assert.ok(atomicReceipt.indexOf("consume_platform_development_review_receipt(") <
  atomicReceipt.indexOf("issue_platform_development_agent_execution_authorization("),
  "receipt consumption must precede authorization issuance in the same function");
assert.ok(atomicReceipt.includes("if v_authorization_id is null then") &&
  atomicReceipt.includes("raise exception") &&
  atomicReceipt.includes("exception when sqlstate 'p0001' then") &&
  atomicReceipt.includes("return null;"),
  "authorization issuance failure must roll back the nested block and receipt consumption");
assert.ok(atomicReceipt.includes("grant execute on function public.consume_receipt_and_issue_execution_authorization(") &&
  atomicReceipt.includes(") to service_role;"));
assert.ok(atomicReceipt.includes("revoke all on function public.consume_receipt_and_issue_execution_authorization(") &&
  atomicReceipt.includes(") from public,anon,authenticated;"));


const handoffLifecycle = read("202701010001_atomic_development_agent_handoff_sessions.sql");
assert.ok(handoffLifecycle.includes("authorization_id uuid") &&
  handoffLifecycle.includes("references public.platform_development_agent_execution_authorizations(authorization_id)") &&
  handoffLifecycle.includes("heartbeat_at timestamptz"),
  "handoff sessions must reference the exact authorization and persist heartbeat time");
const claimStart = handoffLifecycle.indexOf("create or replace function public.claim_platform_development_agent_session(");
const claimEnd = handoffLifecycle.indexOf("create or replace function public.start_platform_development_agent_session(", claimStart);
assert.ok(claimStart >= 0 && claimEnd > claimStart, "atomic claim RPC must exist");
const claimBody = handoffLifecycle.slice(claimStart, claimEnd);
assert.ok(claimBody.includes("queue_enabled") && claimBody.includes("emergency_paused") &&
  claimBody.includes("for update") && claimBody.includes("v_authorization.status <> 'active'") &&
  claimBody.includes("v_authorization.expires_at <= v_now"),
  "claim must require enabled queue, no emergency pause, and active unexpired authorization");
assert.ok(claimBody.indexOf("select * into v_task from public.platform_development_tasks") <
  claimBody.indexOf("select * into v_review from public.platform_development_proposal_reviews") &&
  claimBody.indexOf("select * into v_review from public.platform_development_proposal_reviews") <
  claimBody.lastIndexOf("select * into v_authorization"),
  "claim must follow task -> review -> authorization lock order");
assert.ok(claimBody.includes("gen_random_uuid()::text") &&
  claimBody.includes("sha256(convert_to(v_nonce,'utf8'))") &&
  claimBody.includes("return query select v_session_id,v_nonce,v_expires_at"),
  "claim must generate a fresh 256-bit nonce and persist only its SHA-256 digest");
assert.ok(claimBody.includes("from public.platform_memberships") &&
  claimBody.includes("role='platform_owner'") &&
  claimBody.includes("status='active'") &&
  claimBody.includes("from public.platform_autonomy_policies") &&
  claimBody.includes("from public.platform_autonomy_runner_attestations"),
  "claim must revalidate owner, policy and attestation in the database");
const startBody = handoffLifecycle.slice(claimEnd,
  handoffLifecycle.indexOf("create or replace function public.heartbeat_platform_development_agent_session(",claimEnd));
const heartbeatBody = handoffLifecycle.slice(
  handoffLifecycle.indexOf("create or replace function public.heartbeat_platform_development_agent_session(",claimEnd),
  handoffLifecycle.indexOf("create or replace function public.revoke_platform_development_agent_session(",claimEnd));
assert.ok(startBody.includes("validate_platform_development_agent_session(") &&
  startBody.includes("'claimed'") && startBody.includes("status='running'"),
  "start must use the shared nonce-bound validator and allow only claimed -> running");
assert.ok(heartbeatBody.includes("validate_platform_development_agent_session(") &&
  heartbeatBody.includes("'running'") &&
  heartbeatBody.includes("created_at+interval '30 minutes'"),
  "heartbeat must revalidate the running session and cap total runtime");
assert.ok(handoffLifecycle.includes("create or replace function public.emergency_stop_platform_development_agent(") &&
  handoffLifecycle.includes("queue_enabled=false,emergency_paused=true") &&
  handoffLifecycle.includes("where status in ('claimed','running')"),
  "owner emergency stop must disable queue and revoke every active session");
assert.ok(handoffLifecycle.includes("grant execute on function public.claim_platform_development_agent_session") &&
  handoffLifecycle.includes("to service_role") &&
  handoffLifecycle.includes("revoke all on function public.claim_platform_development_agent_session"),
  "claim RPC must be service-role-only");


const validatorStart = handoffLifecycle.indexOf("create or replace function public.validate_platform_development_agent_session(");
const validatorEnd = handoffLifecycle.indexOf("create or replace function public.start_platform_development_agent_session(",validatorStart);
assert.ok(validatorStart >= 0 && validatorEnd > validatorStart,"session validator must exist");
const validatorBody = handoffLifecycle.slice(validatorStart,validatorEnd);
assert.ok(validatorBody.includes("sha256(convert_to(p_handoff_nonce,'utf8'))") &&
  validatorBody.includes("emergency_paused") &&
  validatorBody.includes("v_authorization.expires_at <= clock_timestamp()"),
  "every worker lifecycle operation must revalidate nonce, emergency gate and live authorization");
const lockOrder = [
  "from public.platform_memberships",
  "from public.platform_development_agent_control",
  "from public.platform_development_tasks",
  "from public.platform_development_proposal_reviews",
  "from public.platform_autonomy_policies",
  "from public.platform_autonomy_runner_attestations",
  "from public.platform_development_agent_execution_authorizations",
  "from public.platform_development_agent_handoff_sessions"
].map((fragment,index) => index === 7
  ? validatorBody.lastIndexOf(fragment)
  : validatorBody.indexOf(fragment));
assert.ok(lockOrder.every((position,index) => position >= 0 && (index===0 || position>lockOrder[index-1])),
  "session revalidation must acquire all locks in deterministic membership/control/task/review/policy/attestation/authorization/session order");
assert.ok(validatorBody.includes("v_review.path <> v_authorization.path") &&
  validatorBody.includes("v_review.proposal_sha256 <> v_authorization.proposal_sha256") &&
  validatorBody.includes("v_review.record_sha256 <> v_authorization.review_record_sha256") &&
  validatorBody.includes("v_authorization.status <> 'active'") &&
  validatorBody.includes("v_task.status <> 'pending'"),
  "each start/heartbeat must revalidate exact task, review and active authorization");
assert.ok(handoffLifecycle.includes("create or replace function public.emergency_stop_platform_development_agent(") &&
  handoffLifecycle.includes("set queue_enabled=false,emergency_paused=true") &&
  handoffLifecycle.includes("set status='revoked',finished_at=clock_timestamp(),terminal_reason=btrim(p_reason)"),
  "emergency stop must atomically disable the queue and revoke active sessions");

console.log("Platform owner approval, RPC-only nonce ledger, and proposal review migration contract passed");
