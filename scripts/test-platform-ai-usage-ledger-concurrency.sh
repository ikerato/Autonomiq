#!/usr/bin/env bash
set -euo pipefail

# Atomic reservation race test against disposable local Supabase only.
STATUS="$(supabase status -o env)"
DB_URL="$(printf '%s\n' "$STATUS" | sed -n 's/^DB_URL=//p' | tr -d '"')"
if [[ -z "$DB_URL" ]]; then echo "Could not obtain local Supabase DB_URL." >&2; exit 1; fi
command -v psql >/dev/null || { echo "psql client is required." >&2; exit 1; }
psql_local() { psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
psql_named() { PGAPPNAME="$1" psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 "${@:2}"; }

RESERVATION_A="a2000000-0000-4000-8000-000000000001"
RESERVATION_B="a2000000-0000-4000-8000-000000000002"
A_DIR="$(mktemp -d)"
cleanup() {
  psql_local -c "drop trigger if exists test_pause_platform_ai_usage_reservation on public.platform_ai_usage_reservations;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_platform_ai_usage_reservation();" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_ai_usage_reservations where reservation_id in ('$RESERVATION_A','$RESERVATION_B');" >/dev/null 2>&1 || true
  psql_local -c "update public.platform_ai_usage_policy set enabled=false, plan_status='unverified', billing_enabled=null, owner_verified=false, verified_at=null, daily_call_limit=3, pause_reason=null, paused_at=null where singleton=true;" >/dev/null 2>&1 || true
  rm -rf "$A_DIR"
}
cleanup
A_DIR="$(mktemp -d)"
trap cleanup EXIT

psql_local <<SQL
update public.platform_ai_usage_policy
set enabled=true, plan_status='workers_free', billing_enabled=false,
    owner_verified=true, verified_at=clock_timestamp(), daily_call_limit=1,
    pause_reason=null, paused_at=null
where singleton=true;
create or replace function public.test_pause_platform_ai_usage_reservation()
returns trigger language plpgsql as \$\$
begin
  if new.reservation_id = '$RESERVATION_A'::uuid then perform pg_sleep(2); end if;
  return new;
end;
\$\$;
create trigger test_pause_platform_ai_usage_reservation
before insert on public.platform_ai_usage_reservations
for each row execute function public.test_pause_platform_ai_usage_reservation();
SQL

psql_named autonomiq-usage-reserve-a >"$A_DIR/a.out" 2>"$A_DIR/a.err" <<SQL &
begin;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select coalesce(public.reserve_platform_ai_usage(
 '$RESERVATION_A','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
)->>'ok','false');
commit;
SQL
A_PID=$!

READY=0
for _ in $(seq 1 100); do
  ACTIVE="$(psql_local -c "select count(*) from pg_stat_activity where application_name='autonomiq-usage-reserve-a' and wait_event='PgSleep';")"
  if [[ "$ACTIVE" == "1" ]]; then READY=1; break; fi
  sleep 0.05
done
if [[ "$READY" != "1" ]]; then
  cat "$A_DIR/a.err" >&2
  echo "Reservation A did not reach the deliberate row-lock pause." >&2
  kill "$A_PID" >/dev/null 2>&1 || true
  wait "$A_PID" >/dev/null 2>&1 || true
  exit 1
fi

B_RESULT="$(psql_named autonomiq-usage-reserve-b -c "begin; set local role service_role; select set_config('request.jwt.claim.role','service_role',true); select coalesce(public.reserve_platform_ai_usage('$RESERVATION_B','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds')->>'ok','false'); commit;")"
wait "$A_PID" || { cat "$A_DIR/a.err" >&2; exit 1; }
A_RESULT="$(grep -xE 'true|false' "$A_DIR/a.out" | head -n 1 || true)"
COUNT="$(psql_local -c "select count(*) from public.platform_ai_usage_reservations where reservation_id in ('$RESERVATION_A','$RESERVATION_B');")"

if [[ "$A_RESULT" != "true" || "$B_RESULT" != "false" || "$COUNT" != "1" ]]; then
  echo "Atomic usage reservation cap failed: first='$A_RESULT', second='$B_RESULT', rows='$COUNT'." >&2
  exit 1
fi

echo "PASS: concurrent AI usage reservations serialize; daily cap admits exactly one request."
