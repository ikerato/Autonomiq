#!/usr/bin/env bash
set -euo pipefail

# Uses only the disposable local Supabase database started by CI.
STATUS="$(supabase status -o env)"
DB_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^DB_URL=//p' | tr -d '"')"
if [[ -z "$DB_URL" ]]; then
  echo "Could not obtain the local Supabase DB_URL." >&2
  exit 1
fi
command -v psql >/dev/null || { echo "psql client is required." >&2; exit 1; }
psql_local() { psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
psql_named() { PGAPPNAME="$1" psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "${@:2}"; }

COMPANY_ID="72000000-0000-4000-8000-000000000001"
OWNER_ID="71000000-0000-4000-8000-000000000001"
NUMBER_ID="73000000-0000-4000-8000-000000000001"
PROVIDER_MESSAGE_ID="wamid.concurrent-inbound"
PROVIDER_USER_ID="15550009999"

cleanup() {
  psql_local -c "drop trigger if exists test_pause_whatsapp_contact_link on public.whatsapp_contact_links;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_whatsapp_contact_link();" >/dev/null 2>&1 || true
  psql_local -c "delete from public.whatsapp_inbound_requests where provider_message_id = '$PROVIDER_MESSAGE_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.whatsapp_contact_links where provider_user_id = '$PROVIDER_USER_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.service_requests where description = 'Concurrent WhatsApp inbound test';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.customers where company_id = '$COMPANY_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.whatsapp_webhook_events where provider_message_id = '$PROVIDER_MESSAGE_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.whatsapp_business_numbers where id = '$NUMBER_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from public.companies where id = '$COMPANY_ID';" >/dev/null 2>&1 || true
  psql_local -c "delete from auth.users where id = '$OWNER_ID';" >/dev/null 2>&1 || true
}
cleanup
trap cleanup EXIT

psql_local <<SQL
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('$OWNER_ID','authenticated','authenticated','whatsapp-concurrency@test.invalid','',now(),now(),now());
insert into public.companies (id,name,owner_id)
values ('$COMPANY_ID','WhatsApp concurrency test','$OWNER_ID');
insert into public.whatsapp_business_numbers (id,company_id,waba_id,phone_number_id)
values ('$NUMBER_ID','$COMPANY_ID','123456789012349','987654321098769');
update public.whatsapp_business_numbers
set inbound_processing_enabled = true,
    inbound_processing_enabled_at = now(),
    inbound_processing_enabled_by = '$OWNER_ID'
where id = '$NUMBER_ID';
insert into public.whatsapp_webhook_events
  (company_id,business_number_id,event_key,event_type,provider_message_id,event_timestamp,payload_sha256,key_version,nonce_base64,ciphertext_base64)
values
  ('$COMPANY_ID','$NUMBER_ID',repeat('9',64),'message.received','$PROVIDER_MESSAGE_ID',
   '2026-12-26T10:00:00Z',repeat('a',64),'key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I=');
create or replace function public.test_pause_whatsapp_contact_link()
returns trigger language plpgsql as \$\$
begin
  if new.provider_user_id = '$PROVIDER_USER_ID' then
    perform pg_sleep(2);
  end if;
  return new;
end;
\$\$;
create trigger test_pause_whatsapp_contact_link
before insert on public.whatsapp_contact_links
for each row execute function public.test_pause_whatsapp_contact_link();
SQL

A_DIR="$(mktemp -d)"
psql_named autonomiq-wa-inbound-a >"$A_DIR/a.out" 2>"$A_DIR/a.err" <<SQL &
begin;
set local role service_role;
select public.process_whatsapp_inbound_message(
  '123456789012349','987654321098769','$PROVIDER_MESSAGE_ID','$PROVIDER_USER_ID','$PROVIDER_USER_ID',
  'Concurrent contact','2026-12-26T10:00:00Z','text',
  'Concurrent WhatsApp inbound test',false,null,repeat('a',64)
)->>'duplicate';
commit;
SQL
A_PID=$!

# Start session B only after session A reaches the deliberate pause inside the
# contact-link insert, which means A already holds the sender advisory lock.
READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-wa-inbound-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then READY=1; break; fi
  sleep 0.05
done
if [[ "$READY" != "1" ]]; then
  cat "$A_DIR/a.err" >&2
  echo "Session A did not reach the sender-lock pause." >&2
  kill "$A_PID" >/dev/null 2>&1 || true
  wait "$A_PID" >/dev/null 2>&1 || true
  rm -rf "$A_DIR"
  exit 1
fi

B_RESULT="$(psql_named autonomiq-wa-inbound-b -c "begin; set local role service_role; select public.process_whatsapp_inbound_message('123456789012349','987654321098769','$PROVIDER_MESSAGE_ID','$PROVIDER_USER_ID','$PROVIDER_USER_ID','Concurrent contact','2026-12-26T10:00:00Z','text','Concurrent WhatsApp inbound test',false,null,repeat('a',64))->>'duplicate'; commit;")"
wait "$A_PID" || { cat "$A_DIR/a.err" >&2; exit 1; }
A_RESULT="$(tail -n 1 "$A_DIR/a.out" | tr -d '\r')"
rm -rf "$A_DIR"

if [[ "$A_RESULT" != "false" || "$B_RESULT" != "true" ]]; then
  echo "Concurrent WhatsApp processing failed: first='$A_RESULT', second='$B_RESULT'." >&2
  exit 1
fi

REQUEST_COUNT="$(psql_local -c "select count(*) from public.whatsapp_inbound_requests where provider_message_id='$PROVIDER_MESSAGE_ID';")"
CUSTOMER_COUNT="$(psql_local -c "select count(*) from public.whatsapp_contact_links where provider_user_id='$PROVIDER_USER_ID';")"
if [[ "$REQUEST_COUNT" != "1" || "$CUSTOMER_COUNT" != "1" ]]; then
  echo "Concurrent processing created duplicate rows: requests='$REQUEST_COUNT', links='$CUSTOMER_COUNT'." >&2
  exit 1
fi

# Verify the worker's SKIP LOCKED claim behavior with two independent sessions.
CLAIM_DIR="$(mktemp -d)"
psql_named autonomiq-wa-claim-a >"$CLAIM_DIR/a.out" 2>"$CLAIM_DIR/a.err" <<SQL &
begin;
set local role service_role;
select count(*) from public.claim_whatsapp_inbound_events(1,300);
select pg_sleep(2);
commit;
SQL
CLAIM_A_PID=$!

CLAIM_READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-wa-claim-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then CLAIM_READY=1; break; fi
  sleep 0.05
done
if [[ "$CLAIM_READY" != "1" ]]; then
  cat "$CLAIM_DIR/a.err" >&2
  echo "Worker claim session A did not hold its transaction open." >&2
  kill "$CLAIM_A_PID" >/dev/null 2>&1 || true
  wait "$CLAIM_A_PID" >/dev/null 2>&1 || true
  rm -rf "$CLAIM_DIR"
  exit 1
fi

CLAIM_B_RESULT="$(psql_named autonomiq-wa-claim-b -c "set role service_role; select count(*) from public.claim_whatsapp_inbound_events(1,300); reset role;")"
wait "$CLAIM_A_PID" || { cat "$CLAIM_DIR/a.err" >&2; exit 1; }
CLAIM_A_RESULT="$(grep -x '1' "$CLAIM_DIR/a.out" | head -n 1 || true)"
rm -rf "$CLAIM_DIR"

if [[ "$CLAIM_A_RESULT" != "1" || "$CLAIM_B_RESULT" != "0" ]]; then
  echo "Concurrent worker claims were not exclusive: first='$CLAIM_A_RESULT', second='$CLAIM_B_RESULT'." >&2
  exit 1
fi

echo "PASS: concurrent WhatsApp deliveries serialize and produce one customer link and one request."
echo "PASS: concurrent WhatsApp worker claims use SKIP LOCKED and never lease the same event twice."
