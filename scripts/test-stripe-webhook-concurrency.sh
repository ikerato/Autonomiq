#!/usr/bin/env bash
set -euo pipefail

# Runs only against the disposable local Supabase database started by CI.
STATUS="$(supabase status -o env)"
DB_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^DB_URL=//p' | tr -d '"')"
if [[ -z "$DB_URL" ]]; then
  echo "Could not obtain the local Supabase DB_URL." >&2
  exit 1
fi
command -v psql >/dev/null || { echo "psql client is required." >&2; exit 1; }

psql_local() { psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }

cleanup() {
  psql_local -c "delete from public.stripe_webhook_events where stripe_event_id in ('evt_concur_single','evt_concur_batch1','evt_concur_batch2');" >/dev/null 2>&1 || true
}
cleanup
trap cleanup EXIT

psql_local <<'SQL'
insert into public.stripe_webhook_events
  (stripe_event_id,event_type,stripe_object_id,payload_sha256,event_created_at,processing_status,attempt_count,next_attempt_at,received_at)
values
  ('evt_concur_single','customer.subscription.updated','sub_concur_single',repeat('a',64),now(),'received',0,now(),now()),
  ('evt_concur_batch1','customer.subscription.updated','sub_concur_batch1',repeat('b',64),now(),'received',0,now(),now()-interval '2 minutes'),
  ('evt_concur_batch2','customer.subscription.updated','sub_concur_batch2',repeat('c',64),now(),'received',0,now(),now()-interval '1 minute');
SQL

# Independent sessions race for one event. The second must observe the active lease.
A_OUT="$(mktemp)"
psql_local >"$A_OUT" 2>&1 <<'SQL' &
begin;
set local role service_role;
select public.claim_stripe_webhook_event('evt_concur_single');
select pg_sleep(2);
commit;
SQL
A_PID=$!
sleep 0.35
B_RESULT="$(psql_local -c "set role service_role; select public.claim_stripe_webhook_event('evt_concur_single');")"
wait "$A_PID"
A_RESULT="$(grep -E '^[0-9]+$' "$A_OUT" | head -n 1 || true)"
rm -f "$A_OUT"
if [[ "$A_RESULT" != "1" || -n "$B_RESULT" ]]; then
  echo "Concurrent single-event claim failed: first='$A_RESULT', second='non-null'" >&2
  exit 1
fi
echo "PASS: concurrent single-event claim grants exactly one active lease."

# Hold the oldest row in session A; session B must SKIP LOCKED and claim row 2.
A_OUT="$(mktemp)"
psql_local >"$A_OUT" 2>&1 <<'SQL' &
begin;
select stripe_event_id
from public.stripe_webhook_events
where stripe_event_id='evt_concur_batch1'
for update;
select pg_sleep(2);
commit;
SQL
A_PID=$!
sleep 0.35
B_RESULT="$(psql_local -c "set role service_role; select stripe_event_id from public.claim_stripe_webhook_recovery_batch(1);")"
wait "$A_PID"
rm -f "$A_OUT"
if [[ "$B_RESULT" != "evt_concur_batch2" ]]; then
  echo "SKIP LOCKED batch test failed: expected evt_concur_batch2, got '$B_RESULT'" >&2
  exit 1
fi
echo "PASS: concurrent batch claim skips the locked row and claims a distinct event."
