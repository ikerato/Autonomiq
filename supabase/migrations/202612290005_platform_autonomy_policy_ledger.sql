-- Server-side owner-issued bounded autonomy policy ledger.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
create table if not exists public.platform_autonomy_policies (
  policy_id text primary key check (policy_id ~ '^AUP-[A-F0-9]{32}$'),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  policy_sha256 text not null check (policy_sha256 ~ '^[a-f0-9]{64}$'),
  policy_payload jsonb not null check (jsonb_typeof(policy_payload) = 'object'),
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active','revoked')),
  revoked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (expires_at > issued_at),
  check (expires_at <= issued_at + interval '30 days'),
  check ((status = 'active' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);
create unique index if not exists platform_autonomy_policies_one_active_owner_idx
  on public.platform_autonomy_policies(owner_user_id) where status = 'active';
alter table public.platform_autonomy_policies enable row level security;
revoke all on table public.platform_autonomy_policies from public, anon, authenticated;
grant select on table public.platform_autonomy_policies to service_role;

create or replace function public.issue_platform_autonomy_policy(
  p_owner_user_id uuid,
  p_policy_id text,
  p_policy_sha256 text,
  p_policy_payload jsonb,
  p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_policy_id is null or p_policy_id !~ '^AUP-[A-F0-9]{32}$'
     or p_policy_sha256 is null or p_policy_sha256 !~ '^[a-f0-9]{64}$'
     or p_policy_payload is null or jsonb_typeof(p_policy_payload) <> 'object'
     or p_expires_at is null or p_expires_at <= v_now
     or p_expires_at > v_now + interval '30 days'
     or not exists (
       select 1 from public.platform_memberships
       where user_id = p_owner_user_id and role = 'platform_owner'
         and status = 'active' and revoked_at is null
     )
     or p_policy_payload->>'policyId' <> p_policy_id
     or p_policy_payload->>'ownerSubject' <> p_owner_user_id::text
     or p_policy_payload->>'repository' <> 'ikerato/Autonomiq'
     or p_policy_payload->>'branch' <> 'feature/auth-recovery-test'
     or (p_policy_payload->>'expiresAt')::bigint is distinct from
        (extract(epoch from p_expires_at) * 1000)::bigint
  then
    return false;
  end if;

  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = v_now
  where owner_user_id = p_owner_user_id and status = 'active';

  insert into public.platform_autonomy_policies(
    policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_policy_sha256, p_policy_payload, v_now, p_expires_at
  );
  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;

create or replace function public.revoke_platform_autonomy_policy(p_owner_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' or p_owner_user_id is null
     or not exists (
       select 1 from public.platform_memberships
       where user_id = p_owner_user_id and role = 'platform_owner'
         and status = 'active' and revoked_at is null
     )
  then
    return false;
  end if;
  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = clock_timestamp()
  where owner_user_id = p_owner_user_id and status = 'active';
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  from public, anon, authenticated;
revoke all on function public.revoke_platform_autonomy_policy(uuid)
  from public, anon, authenticated;
grant execute on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  to service_role;
grant execute on function public.revoke_platform_autonomy_policy(uuid)
  to service_role;

comment on table public.platform_autonomy_policies is
  'Private owner-issued bounded autonomy policy ledger. Policy issuance does not enable execution; server-side runner attestation remains required.';
comment on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz) is
  'Service-role-only owner policy issuance. Atomically rotates the prior active policy and stores only an owner-bound, bounded, signed policy.';
comment on function public.revoke_platform_autonomy_policy(uuid) is
  'Service-role-only emergency revocation for the active owner policy.';
