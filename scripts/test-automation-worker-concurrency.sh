#!/usr/bin/env bash
set -euo pipefail

# Real concurrency check against the disposable local Supabase database only.
STATUS="$(supabase status -o env)"
DB_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^DB_URL=//p' | tr -d '"')"
if [[ -z "$DB_URL" ]]; then echo "Could not obtain local Supabase DB_URL." >&2; exit 1; fi
command -v psql >/dev/null || { echo "psql client is required." >&2; exit 1; }
psql_local() { psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
psql_named() { PGAPPNAME="$1" psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "${@:2}"; }

OWNER="71000000-0000-4000-8000-000000000091"
COMPANY="72000000-0000-4000-8000-000000000091"
RULE="73000000-0000-4000-8000-000000000091"
CUSTOMER="74000000-0000-4000-8000-000000000091"
REQUEST="75000000-0000-4000-8000-000000000091"
RUN_A=""
RUN_B=""
A_DIR="$(mktemp -d)"

cleanup() {
  psql_local -c "update public.automation_control_state set global_paused=true where singleton;" >/dev/null 2>&1 || true
  psql_local -c "delete from public.automation_audit_events where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.automation_follow_up_tasks where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.automation_runs where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.automation_rules where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.automation_company_controls where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.service_requests where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.customers where company_id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.companies where id='$COMPANY';" >/dev/null 2>&1 || true
  psql_local -c "delete from auth.users where id='$OWNER';" >/dev/null 2>&1 || true
  rm -rf "$A_DIR"
}
cleanup
trap cleanup EXIT

psql_local <<SQL
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values('$OWNER','authenticated','authenticated','automation-worker-concurrency@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values('$COMPANY','Automation concurrency test','$OWNER');
insert into public.customers(id,company_id,name) values('$CUSTOMER','$COMPANY','Concurrency customer');
insert into public.service_requests(id,company_id,customer_id,service_type)
values('$REQUEST','$COMPANY','$CUSTOMER','Test');
insert into public.automation_rules(id,company_id,name,trigger_type,action_type,status,created_by,updated_by)
values('$RULE','$COMPANY','Concurrency follow-up','request.created','internal.create_follow_up_task','active','$OWNER','$OWNER');
insert into public.automation_company_controls(company_id,paused) values('$COMPANY',false);
update public.automation_control_state set global_paused=false where singleton;
set role service_role;
select public.reserve_automation_run('$COMPANY','$RULE',1,'concurrent-event-a','concurrent-idem-a',jsonb_build_object('service_request_id','$REQUEST'));
select public.reserve_automation_run('$COMPANY','$RULE',1,'concurrent-event-b','concurrent-idem-b',jsonb_build_object('service_request_id','$REQUEST'));
reset role;
SQL

RUN_A="$(psql_local -c "select id from public.automation_runs where company_id='$COMPANY' and idempotency_key='concurrent-idem-a';")"
RUN_B="$(psql_local -c "select id from public.automation_runs where company_id='$COMPANY' and idempotency_key='concurrent-idem-b';")"
if [[ -z "$RUN_A" || -z "$RUN_B" || "$RUN_A" == "$RUN_B" ]]; then
  echo "Could not prepare two distinct automation runs." >&2; exit 1
fi

# Session A claims the oldest run and keeps the transaction open. Session B
# starts only after A is sleeping, proving the first row lock is held.
mkfifo "$A_DIR/out"
psql_named autonomiq-automation-claim-a >"$A_DIR/out" 2>"$A_DIR/err" <<'SQL' &
begin;
set local role service_role;
select run_id from public.claim_automation_run(60);
select pg_sleep(2);
commit;
SQL
A_PID=$!
READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-automation-claim-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then READY=1; break; fi
  sleep 0.05
done
if [[ "$READY" != "1" ]]; then
  cat "$A_DIR/err" >&2
  echo "Worker session A did not reach the lock hold." >&2
  kill "$A_PID" >/dev/null 2>&1 || true; wait "$A_PID" >/dev/null 2>&1 || true; exit 1
fi

B_RESULT="$(psql_named autonomiq-automation-claim-b -c "begin; set local role service_role; select run_id from public.claim_automation_run(60); commit;")"
wait "$A_PID" || { cat "$A_DIR/err" >&2; exit 1; }
A_RESULT="$(grep -E '^[0-9a-f]{8}-[0-9a-f-]{27,}$' "$A_DIR/out" | head -n 1 || true)"

if [[ "$A_RESULT" != "$RUN_A" || "$B_RESULT" != "$RUN_B" ]]; then
  echo "SKIP LOCKED claim failed: A='$A_RESULT' expected='$RUN_A'; B='$B_RESULT' expected='$RUN_B'." >&2
  exit 1
fi

COUNT="$(psql_local -c "select count(*) from public.automation_runs where company_id='$COMPANY' and status='running' and lease_token is not null;")"
if [[ "$COUNT" != "2" ]]; then echo "Expected two distinct leased runs, got '$COUNT'." >&2; exit 1; fi
echo "PASS: concurrent automation workers use SKIP LOCKED and claim distinct runs with separate leases."
