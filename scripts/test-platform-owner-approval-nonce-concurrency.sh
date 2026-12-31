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
PROPOSAL="$(printf 'b%.0s' {1..64})"
WORK="$(mktemp -d)"
cleanup() {
  psql_local -c "drop trigger if exists test_pause_platform_approval_nonce_consume on public.platform_approval_nonces;" >/dev/null 2>&1 || true
  psql_local -c "drop function if exists public.test_pause_platform_approval_nonce_consume();" >/dev/null 2>&1 || true
  psql_local -c "delete from public.platform_approval_nonces where approval_id = '$APPROVAL';" >/dev/null 2>&1 || true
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

ISSUE="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_approval('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL', clock_timestamp()+interval '10 minutes');
commit;
SQL
)"
if [[ "$ISSUE" != "t" ]]; then echo "Initial nonce issuance failed: $ISSUE" >&2; exit 1; fi

DUPLICATE="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.issue_platform_approval('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL', clock_timestamp()+interval '10 minutes');
commit;
SQL
)"
if [[ "$DUPLICATE" != "f" ]]; then echo "Duplicate nonce issuance was not rejected: $DUPLICATE" >&2; exit 1; fi

CROSS_OWNER="$(psql_local <<SQL
begin;
set local role service_role;
set local request.jwt.claim.role = 'service_role';
select public.consume_platform_approval_nonce('$OWNER_B', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL');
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
select public.consume_platform_approval_nonce('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL');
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

B_RESULT="$(psql_named autonomiq-nonce-consume-b -c "begin; set local role service_role; set local request.jwt.claim.role = 'service_role'; select public.consume_platform_approval_nonce('$OWNER_A', decode('$NONCE','hex'), '$APPROVAL', '$PROPOSAL'); commit;")"
wait "$A_PID" || { cat "$WORK/a.err" >&2; exit 1; }
A_RESULT="$(grep -xE 't|f' "$WORK/a.out" | head -n 1 || true)"
CONSUMED="$(psql_local -c "select count(*) from public.platform_approval_nonces where approval_id='$APPROVAL' and consumed_at is not null;")"

if [[ "$A_RESULT" != "t" || "$B_RESULT" != "f" || "$CONSUMED" != "1" ]]; then
  echo "Atomic nonce consumption failed: first='$A_RESULT', second='$B_RESULT', consumed='$CONSUMED'." >&2
  exit 1
fi

echo "PASS: duplicate issuance and cross-owner use are rejected; concurrent replay consumes exactly once."
