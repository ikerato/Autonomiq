#!/usr/bin/env bash
set -euo pipefail

# Real PostgreSQL nonce issuance/consumption race test. Disposable local Supabase only.
STATUS="$(supabase status -o env)"
DB_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^DB_URL=//p' | tr -d '"')"
if [[ -z "$DB_URL" ]]; then echo "Could not obtain local Supabase DB_URL." >&2; exit 1; fi
command -v psql >/dev/null || { echo "psql client is required." >&2; exit 1; }
psql_local() { psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
psql_named() { PGAPPNAME="$1" psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "${@:2}"; }

OWNER_A="a3000000-0000-4000-8000-000000000001"
OWNER_B="a3000000-0000-4000-8000-000000000002"
NONCE="$(printf 'a%.0s' {1..64})"
APPROVAL="APR-NONCE-RACE-001"
PROPOSAL_HASH="$(printf 'e%.0s' {1..64})"
TASK="DEVAGENT-NONCE-RACE-001"
REVIEW="REV-NONCE-RACE-001"
PROPOSAL_ID="PROP-NONCE-RACE-001"
RECORD_HASH="$(printf 'c%.0s' {1..64})"
BASE_SHA="$(printf '1%.0s' {1..40})"
BASE_BLOB="$(printf '2%.0s' {1..40})"
PREVIEW_BLOB="$(printf '3%.0s' {1..40})"
PATH_VALUE="tests/nonce-race.txt"
NONCE_STATE="$(printf 'd%.0s' {1..64})"
APPROVAL_STATE="APR-NONCE-STATE-001"
NONCE_REVIEW="$(printf 'f%.0s' {1..64})"
APPROVAL_REVIEW="APR-NONCE-STATE-002"
NONCE_RACE="$(printf '9%.0s' {1..64})"
APPROVAL_RACE="APR-NONCE-STATE-003"
NONCE_REVIEW_RACE="$(printf '8%.0s' {1..64})"
APPROVAL_REVIEW_RACE="APR-NONCE-STATE-004"
WORK="$(mktemp -d)"
cleanup() {
  psql_local -c "drop trigger if exists test_pause_platform_approval_nonce_consume on public.platform_approval_nonces;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_platform_approval_nonce_consume();" >/dev/null 2>&1 || true
  psql_local -c "drop trigger if exists test_pause_platform_review_state_change on public.platform_development_proposal_reviews;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_platform_review_state_change();" >/dev/null 2>&1 || true
  psql_local -c "drop trigger if exists test_pause_platform_task_state_change on public.platform_development_tasks;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_platform_task_state_change();" >/dev/null 2>&1 || true
  psql_local -c "drop trigger if exists test_pause_review_receipt_insert on public.platform_development_review_receipt_consumptions;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_review_receipt_insert();" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_proposal_review_decisions where review_id = 'REV-NONCE-RACE-001';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_review_receipt_consumptions where review_id = 'REV-NONCE-RACE-001';"
  psql_local -c "delete from public.platform_development_agent_handoff_events where session_id in (select session_id from public.platform_development_agent_handoff_sessions where task_id = 'DEVAGENT-NONCE-RACE-001');" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_agent_handoff_sessions where task_id = 'DEVAGENT-NONCE-RACE-001';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_agent_execution_authorizations where task_id = 'DEVAGENT-NONCE-RACE-001';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_autonomy_policies where policy_id = 'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';" >/dev/null 2>&1 || true >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_proposal_reviews where review_id = 'REV-NONCE-RACE-001';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_development_tasks where task_id = 'DEVAGENT-NONCE-RACE-001';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_approval_nonces where approval_id in ('$APPROVAL','APR-NONCE-STATE-001','APR-NONCE-STATE-002','APR-NONCE-STATE-003','APR-NONCE-STATE-004');" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_memberships where user_id in ('$OWNER_A','$OWNER_B');" >/dev/null 2>&1 || true
  psql_local -c "delete from auth.users where id in ('$OWNER_A','$OWNER_B');" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

cleanup
WORK="$(mktemp -d)"
psql_local <<SQL
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
 ('$OWNER_A', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nonce-owner-a@example.test', '', clock_timestamp(), clock_timestamp(), clock_timestamp()),
 ('$OWNER_B', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'nonce-owner-b@example.test', '', clock_timestamp(), clock_timestamp(), clock_timestamp())
on conflict (id) do nothing;
insert into public.platform_memberships(user_id, role, status, revoked_at)
values ('$OWNER_A','platform_owner','active',null), ('$OWNER_B','platform_owner','active',null)
on conflict (user_id) do update set role='platform_owner', status='active', revoked_at=null;
SQL

psql_local <<SQL
insert into public.platform_development_tasks(task_id, repository, branch, status, allowed_paths)
values ('$TASK','ikerato/Autonomiq','feature/auth-recovery-test','pending',array['tests/'])
on conflict (task_id) do update set status='pending', allowed_paths=array['tests/'];
insert into public.platform_development_proposal_reviews(
 review_id,task_id,repository,branch,base_sha,path,proposal_sha256,record_sha256,status,record_payload
) values (
 '$REVIEW','$TASK','ikerato/Autonomiq','feature/auth-recovery-test','$BASE_SHA','$PATH_VALUE',
 '$PROPOSAL_HASH','$RECORD_HASH','awaiting_owner_review',
 jsonb_build_object(
  'version',1,'reviewId','$REVIEW','status','awaiting_owner_review','createdAt',1800000000000,
  'proposal',jsonb_build_object(
   'version',1,'proposalId','$PROPOSAL_ID','repository','ikerato/Autonomiq',
   'branch','feature/auth-recovery-test','baseSha','$BASE_SHA','taskId','$TASK',
   'summary','Nonce race integration test','path','$PATH_VALUE','baseBlobSha','$BASE_BLOB',
   'unifiedDiff','test diff'
  ),
  'proposalSha256','$PROPOSAL_HASH',
  'preview',jsonb_build_object(
   'path','$PATH_VALUE','baseBlobSha','$BASE_BLOB','proposedBlobSha','$PREVIEW_BLOB',
   'content','preview','changedLines',1,'diffHunks',1
  ),
  'approvalRequired',true,'executionAllowed',false,'sideEffectsPerformed',false,
  'recordSha256','$RECORD_HASH'
 )
);
SQL

ISSUE="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_approval('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL_HASH', clock_timestamp()+interval '10 minutes');
commit;
SQL
)"
if [[ "$ISSUE" != "t" ]]; then echo "Initial nonce issuance failed: $ISSUE" >&2; exit 1; fi

DUPLICATE="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_approval('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL_HASH', clock_timestamp()+interval '10 minutes');
commit;
SQL
)"
if [[ "$DUPLICATE" != "f" ]]; then echo "Duplicate nonce issuance was not rejected: $DUPLICATE" >&2; exit 1; fi

CROSS_OWNER="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_approval_nonce('$OWNER_B', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL_HASH', '$REVIEW', '$TASK', '$PATH_VALUE');
commit;
SQL
)"
if [[ "$CROSS_OWNER" != "f" ]]; then echo "Cross-owner nonce consumption was not rejected: $CROSS_OWNER" >&2; exit 1; fi

psql_local <<SQL
create or replace function public.test_pause_platform_approval_nonce_consume()
returns trigger language plpgsql as \$\$
begin
  if old.approval_id = '$APPROVAL' and old.consumed_at is null and new.consumed_at is not null then
    perform pg_sleep(2);
  end if;
  return new;
end;
\$\$;
create trigger test_pause_platform_approval_nonce_consume
before update on public.platform_approval_nonces
for each row execute function public.test_pause_platform_approval_nonce_consume();
SQL

psql_named autonomiq-nonce-consume-a >"$WORK/a.out" 2>"$WORK/a.err" <<SQL &
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_approval_nonce('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL_HASH', '$REVIEW', '$TASK', '$PATH_VALUE');
commit;
SQL
A_PID=$!
READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-nonce-consume-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then READY=1; break; fi
  sleep 0.05
done
if [[ "$READY" != "1" ]]; then
  cat "$WORK/a.err" >&2
  echo "Nonce consumer A did not reach the deliberate row-lock pause." >&2
  kill "$A_PID" >/dev/null 2>&1 || true
  wait "$A_PID" >/dev/null 2>&1 || true
  exit 1
fi

B_RESULT="$(psql_named autonomiq-nonce-consume-b -c "begin; set local role service_role; set local request.jwt.claim.role = 'service_role'; select public.consume_platform_approval_nonce('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL_HASH', '$REVIEW', '$TASK', '$PATH_VALUE'); commit;")"
wait "$A_PID" || { cat "$WORK/a.err" >&2; exit 1; }
A_RESULT="$(grep -xE 't|f' "$WORK/a.out" | head -n 1 || true)"
CONSUMED="$(psql_local -c "select count(*) from public.platform_approval_nonces where approval_id='$APPROVAL' and consumed_at is not null;")"

if [[ "$A_RESULT" != "t" || "$B_RESULT" != "f" || "$CONSUMED" != "1" ]]; then
  echo "Atomic nonce consumption failed: first='$A_RESULT', second='$B_RESULT', consumed='$CONSUMED'." >&2
  exit 1
fi

issue_nonce() {
  local nonce="$1" approval="$2"
  local result
  result="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_approval('$OWNER_A',decode('$nonce','hex'),'$approval','$PROPOSAL_HASH',clock_timestamp()+interval '10 minutes');
commit;
SQL
)"
  [[ "$result" == "t" ]] || { echo "Could not issue state-test nonce $approval: $result" >&2; exit 1; }
}
consume_nonce() {
  local nonce="$1" approval="$2"
  psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_approval_nonce(
 '$OWNER_A',decode('$nonce','hex'),'$approval','$PROPOSAL_HASH','$REVIEW','$TASK','$PATH_VALUE'
);
commit;
SQL
}

# A blocked task must reject consumption, even when the nonce is valid.
issue_nonce "$NONCE_STATE" "$APPROVAL_STATE"
psql_local -c "update public.platform_development_tasks set status='blocked' where task_id='$TASK';" >/dev/null
BLOCKED_TASK="$(consume_nonce "$NONCE_STATE" "$APPROVAL_STATE")"
if [[ "$BLOCKED_TASK" != "f" ]]; then echo "Blocked task was allowed to consume approval: $BLOCKED_TASK" >&2; exit 1; fi
psql_local -c "update public.platform_development_tasks set status='pending' where task_id='$TASK';" >/dev/null

# A withdrawn/stale review must reject consumption, even with a valid nonce.
issue_nonce "$NONCE_REVIEW" "$APPROVAL_REVIEW"
psql_local -c "update public.platform_development_proposal_reviews set status='stale', record_payload=jsonb_set(record_payload,'{status}',to_jsonb('stale'::text)) where review_id='$REVIEW';" >/dev/null
STALE_REVIEW="$(consume_nonce "$NONCE_REVIEW" "$APPROVAL_REVIEW")"
if [[ "$STALE_REVIEW" != "f" ]]; then echo "Stale review was allowed to consume approval: $STALE_REVIEW" >&2; exit 1; fi
psql_local -c "update public.platform_development_proposal_reviews set status='awaiting_owner_review', record_payload=jsonb_set(record_payload,'{status}',to_jsonb('awaiting_owner_review'::text)) where review_id='$REVIEW';" >/dev/null

# A path outside the locked task's allowlist must not consume a valid nonce.
issue_nonce "$NONCE_REVIEW_RACE" "$APPROVAL_REVIEW_RACE"
WRONG_PATH="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_approval_nonce(
 '$OWNER_A',decode('$NONCE_REVIEW_RACE','hex'),'$APPROVAL_REVIEW_RACE',
 '$PROPOSAL_HASH','$REVIEW','$TASK','docs/not-allowed.md'
);
commit;
SQL
)"
if [[ "$WRONG_PATH" != "f" ]]; then echo "Unapproved path was allowed to consume approval: $WRONG_PATH" >&2; exit 1; fi

# Race: a review transition obtains the row lock first. Consumption must wait,
# observe the committed stale state, and leave the nonce unconsumed.
psql_local <<SQL
create or replace function public.test_pause_platform_review_state_change()
returns trigger language plpgsql as \$\$
begin
  if old.review_id = '$REVIEW' and old.status = 'awaiting_owner_review' and new.status = 'stale' then
    perform pg_sleep(2);
  end if;
  return new;
end;
\$\$;
create trigger test_pause_platform_review_state_change
before update on public.platform_development_proposal_reviews
for each row execute function public.test_pause_platform_review_state_change();
SQL
psql_named autonomiq-review-state-change >"$WORK/review.out" 2>"$WORK/review.err" <<SQL &
begin;
update public.platform_development_proposal_reviews
set status='stale', record_payload=jsonb_set(record_payload,'{status}',to_jsonb('stale'::text))
where review_id='$REVIEW';
commit;
SQL
REVIEW_PID=$!
REVIEW_READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-review-state-change' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then REVIEW_READY=1; break; fi
  sleep 0.05
done
if [[ "$REVIEW_READY" != "1" ]]; then
  cat "$WORK/review.err" >&2
  echo "Concurrent review state transition did not reach its deliberate lock pause." >&2
  kill "$REVIEW_PID" >/dev/null 2>&1 || true
  wait "$REVIEW_PID" >/dev/null 2>&1 || true
  exit 1
fi
REVIEW_RACE_RESULT="$(consume_nonce "$NONCE_REVIEW_RACE" "$APPROVAL_REVIEW_RACE")"
wait "$REVIEW_PID" || { cat "$WORK/review.err" >&2; exit 1; }
REVIEW_RACE_CONSUMED="$(psql_local -c "select count(*) from public.platform_approval_nonces where approval_id='$APPROVAL_REVIEW_RACE' and consumed_at is not null;")"
if [[ "$REVIEW_RACE_RESULT" != "f" || "$REVIEW_RACE_CONSUMED" != "0" ]]; then
  echo "Review-state race failed: consume='$REVIEW_RACE_RESULT', consumed='$REVIEW_RACE_CONSUMED'." >&2
  exit 1
fi
psql_local -c "drop trigger if exists test_pause_platform_review_state_change on public.platform_development_proposal_reviews;" >/dev/null
psql_local -c "drop function if exists public.test_pause_platform_review_state_change();" >/dev/null
# Restore the review to its eligible state for the independent receipt-ledger test.
psql_local -c "update public.platform_development_proposal_reviews set status='awaiting_owner_review', record_payload=jsonb_set(record_payload,'{status}',to_jsonb('awaiting_owner_review'::text)) where review_id='$REVIEW';" >/dev/null

# Race: a task transition obtains the row lock first. Consumption must wait,
# observe the committed blocked state, and leave the nonce unconsumed.
issue_nonce "$NONCE_RACE" "$APPROVAL_RACE"
psql_local <<SQL
create or replace function public.test_pause_platform_task_state_change()
returns trigger language plpgsql as \$\$
begin
  if old.task_id = '$TASK' and old.status = 'pending' and new.status = 'blocked' then
    perform pg_sleep(2);
  end if;
  return new;
end;
\$\$;
create trigger test_pause_platform_task_state_change
before update on public.platform_development_tasks
for each row execute function public.test_pause_platform_task_state_change();
SQL
psql_named autonomiq-task-state-change >"$WORK/task.out" 2>"$WORK/task.err" <<SQL &
begin;
update public.platform_development_tasks set status='blocked' where task_id='$TASK';
commit;
SQL
TASK_PID=$!
TASK_READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-task-state-change' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then TASK_READY=1; break; fi
  sleep 0.05
done
if [[ "$TASK_READY" != "1" ]]; then
  cat "$WORK/task.err" >&2
  echo "Concurrent task state transition did not reach its deliberate lock pause." >&2
  kill "$TASK_PID" >/dev/null 2>&1 || true
  wait "$TASK_PID" >/dev/null 2>&1 || true
  exit 1
fi
RACE_RESULT="$(consume_nonce "$NONCE_RACE" "$APPROVAL_RACE")"
wait "$TASK_PID" || { cat "$WORK/task.err" >&2; exit 1; }
RACE_CONSUMED="$(psql_local -c "select count(*) from public.platform_approval_nonces where approval_id='$APPROVAL_RACE' and consumed_at is not null;")"
if [[ "$RACE_RESULT" != "f" || "$RACE_CONSUMED" != "0" ]]; then
  echo "Task-state race failed: consume='$RACE_RESULT', consumed='$RACE_CONSUMED'." >&2
  exit 1
fi
psql_local -c "drop trigger if exists test_pause_platform_task_state_change on public.platform_development_tasks;" >/dev/null
psql_local -c "drop function if exists public.test_pause_platform_task_state_change();" >/dev/null
# Restore task eligibility for the independent signed-receipt concurrency test.
psql_local -c "update public.platform_development_tasks set status='pending' where task_id='$TASK';" >/dev/null

# Signed review receipt consumption is one-time, owner-bound and concurrency-safe.
RECEIPT_HASH="$(printf 'b%.0s' {1..64})"
RECEIPT_APPROVAL="APR-RECEIPT-RACE-001"
psql_local <<SQL
create or replace function public.test_pause_review_receipt_insert()
returns trigger language plpgsql as \$\$
begin
  if new.approval_id = '$RECEIPT_APPROVAL' then perform pg_sleep(2); end if;
  return new;
end;
\$\$;
create trigger test_pause_review_receipt_insert
before insert on public.platform_development_review_receipt_consumptions
for each row execute function public.test_pause_review_receipt_insert();
SQL

psql_named autonomiq-receipt-consume-a >"$WORK/receipt-a.out" 2>"$WORK/receipt-a.err" <<SQL &
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_development_review_receipt(
 '$OWNER_A','$RECEIPT_APPROVAL','$RECEIPT_HASH','$REVIEW','$PROPOSAL_HASH'
);
commit;
SQL
RECEIPT_A_PID=$!
RECEIPT_READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-receipt-consume-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then RECEIPT_READY=1; break; fi
  sleep 0.05
done
if [[ "$RECEIPT_READY" != "1" ]]; then
  cat "$WORK/receipt-a.err" >&2
  echo "Receipt consumer A did not reach deliberate insert pause." >&2
  kill "$RECEIPT_A_PID" >/dev/null 2>&1 || true
  wait "$RECEIPT_A_PID" >/dev/null 2>&1 || true
  exit 1
fi

RECEIPT_B="$(psql_named autonomiq-receipt-consume-b -c "begin; set local role service_role; set local request.jwt.claim.role = 'service_role'; select public.consume_platform_development_review_receipt('$OWNER_A','APR-RECEIPT-RACE-002','$RECEIPT_HASH','$REVIEW','$PROPOSAL_HASH'); commit;")"
wait "$RECEIPT_A_PID" || { cat "$WORK/receipt-a.err" >&2; exit 1; }
RECEIPT_A="$(grep -E '^[0-9a-f-]{36}$' "$WORK/receipt-a.out" | head -n 1 || true)"
RECEIPT_ROWS="$(psql_local -c "select count(*) from public.platform_development_review_receipt_consumptions where receipt_sha256='$RECEIPT_HASH';")"
if [[ ! "$RECEIPT_A" =~ ^[0-9a-f-]{36}$ || "$RECEIPT_B" != "" || "$RECEIPT_ROWS" != "1" ]]; then
  echo "Receipt replay race failed: first='$RECEIPT_A', second='$RECEIPT_B', rows='$RECEIPT_ROWS'." >&2
  exit 1
fi
# Cross-owner receipt binding is enforced by the Edge endpoint's HMAC ownerSubject check;
# this SQL RPC accepts only service_role and receives the authenticated owner from that verifier.
psql_local -c "drop trigger if exists test_pause_review_receipt_insert on public.platform_development_review_receipt_consumptions;" >/dev/null
psql_local -c "drop function if exists public.test_pause_review_receipt_insert();" >/dev/null
# Atomic rollback: make receipt consumption valid, then force authorization issuance
# to fail on a nonexistent task. The nested PL/pgSQL block must roll back the ledger row.
ROLLBACK_APPROVAL="APR-ATOMIC-ROLLBACK-001"
ROLLBACK_RECEIPT_HASH="$(printf '7%.0s' {1..64})"
ROLLBACK_AUTH_HASH="$(printf '6%.0s' {1..64})"
ROLLBACK_TASK="DEVAGENT-DOES-NOT-EXIST"
ROLLBACK_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_receipt_and_issue_execution_authorization(
 '$OWNER_A','$ROLLBACK_APPROVAL','$ROLLBACK_RECEIPT_HASH','$ROLLBACK_TASK','$REVIEW',
 'POLICY-DOES-NOT-EXIST','a3000000-0000-4000-8000-000000000099',
 '$BASE_SHA','$PROPOSAL_HASH','$RECORD_HASH','$PATH_VALUE','$ROLLBACK_AUTH_HASH',
 '{}'::jsonb,clock_timestamp()+interval '5 minutes','force issuance failure test','CORR-ATOMIC-ROLLBACK-001'
);
commit;
SQL
)"
ROLLBACK_ROWS="$(psql_local -c "select count(*) from public.platform_development_review_receipt_consumptions where approval_id='$ROLLBACK_APPROVAL' or receipt_sha256='$ROLLBACK_RECEIPT_HASH';")"
if [[ "$ROLLBACK_RESULT" != "" || "$ROLLBACK_ROWS" != "0" ]]; then
  echo "Atomic rollback failed: result='$ROLLBACK_RESULT', receipt rows='$ROLLBACK_ROWS'." >&2
  exit 1
fi
echo "PASS: authorization issuance failure rolls back the preceding receipt consumption."

# Restore task eligibility after the earlier blocked-task race before the positive path.
psql_local -c "update public.platform_development_tasks set status='pending' where task_id='$TASK';" >/dev/null


# Positive path: issue a bounded policy, record a matching runner attestation,
# then atomically consume a valid receipt and create one execution authorization.
POSITIVE_POLICY_ID="AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
POSITIVE_RUN_ID="$(date +%s)"
POSITIVE_JTI="jti-atomic-positive-$POSITIVE_RUN_ID"
POSITIVE_POLICY_HASH="$(printf '4%.0s' {1..64})"
POSITIVE_RECEIPT_HASH="$(printf '5%.0s' {1..64})"
POSITIVE_AUTH_HASH="$(printf '6%.0s' {1..64})"
POSITIVE_APPROVAL="APR-ATOMIC-POSITIVE-001"
POSITIVE_CORRELATION="CORR-ATOMIC-POSITIVE-001"
POSITIVE_EXPIRES_MS="$(( $(date +%s) * 1000 + 600000 ))"
POSITIVE_POLICY_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_autonomy_policy(
 '$OWNER_A','$POSITIVE_POLICY_ID','$POSITIVE_POLICY_HASH',
 jsonb_build_object(
  'version',1,'policyId','$POSITIVE_POLICY_ID','repository','ikerato/Autonomiq',
  'branch','feature/auth-recovery-test','sourceCommitSha','$BASE_SHA',
  'ownerSubject','$OWNER_A','issuedAt', (extract(epoch from clock_timestamp())*1000)::bigint,
  'expiresAt',$POSITIVE_EXPIRES_MS,'maxTasksPerRun',1,'maxFilesPerTask',1,
  'maxChangedLines',40,'maxRetries',1,
  'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
  'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
 ),
 to_timestamp($POSITIVE_EXPIRES_MS/1000.0)
);
commit;
SQL
)"
if [[ "$POSITIVE_POLICY_RESULT" != "t" ]]; then echo "Could not issue positive-path policy: $POSITIVE_POLICY_RESULT (id=$POSITIVE_POLICY_ID)" >&2; exit 1; fi

POSITIVE_POLICY_DIAGNOSTICS="$(psql_local -c "select policy_id,owner_user_id::text,status,(expires_at>clock_timestamp()),policy_payload->>'ownerSubject',policy_payload->>'sourceCommitSha',policy_payload->>'maxTasksPerRun',policy_payload->>'maxFilesPerTask',policy_payload->>'maxChangedLines',policy_payload->>'maxRetries',policy_payload->'allowedPathPrefixes',policy_payload->'allowedOperations' from public.platform_autonomy_policies where policy_id='$POSITIVE_POLICY_ID';")"
echo "Positive policy fixture: $POSITIVE_POLICY_DIAGNOSTICS"

POSITIVE_ATTEST="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.record_platform_autonomy_runner_attestation(
 '$POSITIVE_POLICY_ID','$OWNER_A','$POSITIVE_JTI','autonomiq-development-agent',
 'ikerato/Autonomiq','1503359773','ikerato','371124626','public',
 'refs/heads/feature/auth-recovery-test','$BASE_SHA',
 'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
 '$BASE_SHA','workflow_dispatch','github-hosted','$POSITIVE_RUN_ID',1,
 clock_timestamp()-interval '30 seconds',clock_timestamp()+interval '5 minutes'
);
commit;
SQL
)"
if [[ "$POSITIVE_ATTEST" != "t" ]]; then echo "Could not record positive-path runner attestation: $POSITIVE_ATTEST" >&2; exit 1; fi
POSITIVE_ATTESTATION="$(psql_local -c "select attestation_id from public.platform_autonomy_runner_attestations where policy_id='$POSITIVE_POLICY_ID' and owner_user_id='$OWNER_A' and run_id='$POSITIVE_RUN_ID';")"
if [[ ! "$POSITIVE_ATTESTATION" =~ ^[0-9a-fA-F-]{36}$ ]]; then echo "Could not resolve positive-path attestation id: $POSITIVE_ATTESTATION" >&2; exit 1; fi

POSITIVE_AUTH_DIAGNOSTICS="$(psql_local -c "select
 (select status='pending' and repository='ikerato/Autonomiq' and branch='feature/auth-recovery-test' and exists(select 1 from unnest(allowed_paths) a(path_prefix) where left('tests/nonce-race.txt',length(a.path_prefix))=a.path_prefix) from public.platform_development_tasks where task_id='$TASK') as task_ok,
 (select status='awaiting_owner_review' and task_id='$TASK' and base_sha='$BASE_SHA' and path='$PATH_VALUE' and proposal_sha256='$PROPOSAL_HASH' and record_sha256='$RECORD_HASH' and not exists(select 1 from public.platform_development_proposal_review_decisions d where d.review_id='$REVIEW') from public.platform_development_proposal_reviews where review_id='$REVIEW') as review_ok,
 (select status='active' and revoked_at is null and expires_at>clock_timestamp()
  and policy_payload->'allowedPathPrefixes'->>0='docs/'
  and policy_payload->'allowedPathPrefixes'->>1='tests/'
  and policy_payload->'allowedPathPrefixes'->>2='scripts/development-agent/'
  and policy_payload->'allowedOperations'->>0='isolated_patch'
  and policy_payload->'allowedOperations'->>1='run_tests'
  and policy_payload->'allowedOperations'->>2='generate_report'
  from public.platform_autonomy_policies where policy_id='$POSITIVE_POLICY_ID' and owner_user_id='$OWNER_A') as policy_ok,
 (select policy_id='$POSITIVE_POLICY_ID' and owner_user_id='$OWNER_A' and commit_sha='$BASE_SHA' and ref='refs/heads/feature/auth-recovery-test' and token_expires_at>clock_timestamp() from public.platform_autonomy_runner_attestations where attestation_id='$POSITIVE_ATTESTATION') as attestation_ok;")"
echo "Positive authorization preconditions: $POSITIVE_AUTH_DIAGNOSTICS"
POSITIVE_TASK_DIAGNOSTICS="$(psql_local -c "select task_id,status,repository,branch,allowed_paths,exists(select 1 from unnest(allowed_paths) a(path_prefix) where left('$PATH_VALUE',length(a.path_prefix))=a.path_prefix) as path_allowed from public.platform_development_tasks where task_id='$TASK';")"
echo "Positive task details: $POSITIVE_TASK_DIAGNOSTICS"

POSITIVE_AUTH="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_receipt_and_issue_execution_authorization(
 '$OWNER_A','$POSITIVE_APPROVAL','$POSITIVE_RECEIPT_HASH','$TASK','$REVIEW',
 '$POSITIVE_POLICY_ID','$POSITIVE_ATTESTATION','$BASE_SHA','$PROPOSAL_HASH','$RECORD_HASH',
 '$PATH_VALUE','$POSITIVE_AUTH_HASH',
 (select policy_payload from public.platform_autonomy_policies where policy_id='$POSITIVE_POLICY_ID'),
 to_timestamp(($POSITIVE_EXPIRES_MS-300000)/1000.0),
 'positive end-to-end authorization integration test','$POSITIVE_CORRELATION'
);
commit;
SQL
)"
POSITIVE_COUNTS="$(psql_local -c "select (select count(*) from public.platform_development_review_receipt_consumptions where approval_id='$POSITIVE_APPROVAL'),(select count(*) from public.platform_development_agent_execution_authorizations where authorization_sha256='$POSITIVE_AUTH_HASH' and status='active');")"
if [[ ! "$POSITIVE_AUTH" =~ ^[0-9a-fA-F-]{36}$ || "$POSITIVE_COUNTS" != "1|1" ]]; then
  echo "Positive authorization path failed: authorization='$POSITIVE_AUTH', counts='$POSITIVE_COUNTS'." >&2
  exit 1
fi
echo "PASS: valid owner receipt + active policy + matching runner attestation issue exactly one execution authorization."


# Exercise claim/start/heartbeat/emergency-stop only in disposable local PostgreSQL.
# The production defaults remain queue_enabled=false and emergency_paused=true.
psql_local -c "update public.platform_development_agent_control set queue_enabled=true,emergency_paused=false,reason='isolated CI lifecycle test' where control_key='global';" >/dev/null
CLAIM_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select session_id::text || '|' || handoff_nonce || '|' || expires_at::text
from public.claim_platform_development_agent_session(
 '$OWNER_A','$POSITIVE_AUTH','ws-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
 'autonomiq-test-worker-1','CORR-HANDOFF-CLAIM-001'
);
commit;
SQL
)"
IFS='|' read -r HANDOFF_SESSION HANDOFF_NONCE HANDOFF_EXPIRES <<< "$CLAIM_RESULT"
if [[ ! "$HANDOFF_SESSION" =~ ^[0-9a-f-]{36}$ || ! "$HANDOFF_NONCE" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Atomic handoff claim failed: '$CLAIM_RESULT'." >&2
  exit 1
fi
START_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.start_platform_development_agent_session(
 '$HANDOFF_SESSION','autonomiq-test-worker-1','$HANDOFF_NONCE','CORR-HANDOFF-START-001'
);
commit;
SQL
)"
START_REPLAY="$(psql_local -c "begin; set local role service_role; set local request.jwt.claim.role='service_role'; select public.start_platform_development_agent_session('$HANDOFF_SESSION','autonomiq-test-worker-1','$HANDOFF_NONCE','CORR-HANDOFF-REPLAY-001'); commit;")"
HEARTBEAT_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.heartbeat_platform_development_agent_session(
 '$HANDOFF_SESSION','autonomiq-test-worker-1','$HANDOFF_NONCE','CORR-HANDOFF-HEARTBEAT-001'
);
commit;
SQL
)"
if [[ "$START_RESULT" != "t" || "$START_REPLAY" != "f" || "$HEARTBEAT_RESULT" != "t" ]]; then
  echo "Handoff lifecycle failed before emergency stop: start='$START_RESULT', replay='$START_REPLAY', heartbeat='$HEARTBEAT_RESULT'." >&2
  exit 1
fi
STOP_RESULT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.emergency_stop_platform_development_agent(
 '$OWNER_A','isolated CI emergency stop','CORR-HANDOFF-STOP-001'
);
commit;
SQL
)"
STOP_STATE="$(psql_local -c "select status || '|' || (select queue_enabled::text || '|' || emergency_paused::text from public.platform_development_agent_control where control_key='global') from public.platform_development_agent_handoff_sessions where session_id='$HANDOFF_SESSION';")"
POST_STOP_HEARTBEAT="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.heartbeat_platform_development_agent_session(
 '$HANDOFF_SESSION','autonomiq-test-worker-1','$HANDOFF_NONCE','CORR-HANDOFF-AFTER-STOP-001'
);
commit;
SQL
)"
HANDOFF_EVENTS="$(psql_local -c "select count(*) from public.platform_development_agent_handoff_events where session_id='$HANDOFF_SESSION' and event_type in ('claimed','started','heartbeat','revoked');")"
if [[ "$STOP_RESULT" != "1" || "$STOP_STATE" != "revoked|false|true" || "$POST_STOP_HEARTBEAT" != "f" || "$HANDOFF_EVENTS" != "4" ]]; then
  echo "Emergency stop failed: stop='$STOP_RESULT', state='$STOP_STATE', post-stop heartbeat='$POST_STOP_HEARTBEAT', events='$HANDOFF_EVENTS'." >&2
  exit 1
fi
echo "PASS: atomic session claim, nonce-bound start, replay denial, heartbeat and owner emergency stop."




echo "PASS: nonce replay/cross-owner and atomic task/review eligibility, plus one-time signed receipt replay/cross-owner race protection."
