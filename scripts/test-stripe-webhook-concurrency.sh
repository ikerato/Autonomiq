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

# FIFO handshake: session A's first result is emitted only after its row lock
# is held. Session B starts only after that confirmation, avoiding timing races.
A_DIR="$(mktemp -d)"
mkfifo "$A_DIR/out"
psql_local >"$A_DIR/out" 2>"$A_DIR/err" <<'SQL' &
begin;
set local role service_role;
select public.claim_stripe_webhook_event('evt_concur_single');
select pg_sleep(2);
commit;
SQL
A_PID=$!
exec 3<"$A_DIR/out"
IFS= read -r A_RESULT <&3
B_RESULT="$(psql_local -c "set role service_role; select public.claim_stripe_webhook_event('evt_concur_single');")"
wait "$A_PID" || { cat "$A_DIR/err" >&2; exit 1; }
exec 3<&-
rm -rf "$A_DIR"
if [[ "$A_RESULT" != "1" || -n "$B_RESULT" ]]; then
  echo "Concurrent single-event claim failed: first='$A_RESULT', second='non-null'" >&2
  exit 1
fi
echo "PASS: concurrent single-event claim grants exactly one active lease."

# Lock the oldest candidate in session A. Session B must SKIP LOCKED and claim
# the next eligible event, with a FIFO handshake confirming the lock first.
A_DIR="$(mktemp -d)"
mkfifo "$A_DIR/out"
psql_local >"$A_DIR/out" 2>"$A_DIR/err" <<'SQL' &
begin;
select stripe_event_id
from public.stripe_webhook_events
where stripe_event_id='evt_concur_batch1'
for update;
select pg_sleep(2);
commit;
SQL
A_PID=$!
exec 3<"$A_DIR/out"
IFS= read -r A_RESULT <&3
B_RESULT="$(psql_local -c "set role service_role; select stripe_event_id from public.claim_stripe_webhook_recovery_batch(1);")"
wait "$A_PID" || { cat "$A_DIR/err" >&2; exit 1; }
exec 3<&-
rm -rf "$A_DIR"
if [[ "$A_RESULT" != "evt_concur_batch1" || "$B_RESULT" != "evt_concur_batch2" ]]; then
  echo "SKIP LOCKED batch test failed: locked='$A_RESULT', claimed='$B_RESULT'" >&2
  exit 1
fi
echo "PASS: concurrent batch claim skips the locked row and claims a distinct event."
