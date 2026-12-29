-- Private platform identity and one-time owner-approval nonce ledger.
-- This migration is intentionally local-only until separately authorized.
create table if not exists public.platform_memberships (
  user_id uuid primary key references auth.users(id) on delete restrict,
  role text not null default 'platform_owner' check (role = 'platform_owner'),
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  check ((status = 'active' and revoked_at is null) or (status = 'revoked' and revoked_at is not null))
);

alter table public.platform_memberships enable row level security;
revoke all on table public.platform_memberships from public, anon, authenticated;
grant select on table public.platform_memberships to service_role;

create table if not exists public.platform_approval_nonces (
  nonce_sha256 bytea primary key check (octet_length(nonce_sha256) = 32),
  approval_id text not null unique check (approval_id ~ '^APR-[A-Z0-9-]{3,48}$'),
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  expires_at timestamptz not null,
  consumed_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp(),
  check (expires_at > consumed_at)
);

create index if not exists platform_approval_nonces_owner_consumed_idx
  on public.platform_approval_nonces(owner_user_id, consumed_at desc);

alter table public.platform_approval_nonces enable row level security;
revoke all on table public.platform_approval_nonces from public, anon, authenticated;
grant select, insert on table public.platform_approval_nonces to service_role;

create or replace function public.consume_platform_approval_nonce(
  p_owner_user_id uuid,
  p_nonce_sha256 bytea,
  p_approval_id text,
  p_proposal_sha256 text,
  p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_inserted integer;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_approval_id is null or p_approval_id !~ '^APR-[A-Z0-9-]{3,48}$'
     or p_proposal_sha256 is null or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
     or p_expires_at is null
     or p_expires_at <= v_now
     or p_expires_at > v_now + interval '15 minutes'
  then
    return false;
  end if;

  if not exists (
    select 1 from public.platform_memberships
    where user_id = p_owner_user_id
      and role = 'platform_owner'
      and status = 'active'
      and revoked_at is null
  ) then
    return false;
  end if;

  insert into public.platform_approval_nonces(
    nonce_sha256, approval_id, proposal_sha256, owner_user_id, expires_at, consumed_at
  )
  values(p_nonce_sha256, p_approval_id, p_proposal_sha256, p_owner_user_id, p_expires_at, v_now)
  on conflict do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$function$;

revoke all on function public.consume_platform_approval_nonce(uuid,bytea,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.consume_platform_approval_nonce(uuid,bytea,text,text,timestamptz)
  to service_role;

comment on table public.platform_memberships is
  'Private platform-owner allowlist. Empty until an owner UUID is provisioned through a trusted administrative process.';
comment on table public.platform_approval_nonces is
  'Append-only one-time approval nonce ledger; stores only SHA-256 nonce hashes.';
comment on function public.consume_platform_approval_nonce(uuid,bytea,text,text,timestamptz) is
  'Service-role-only atomic nonce consumption for an active platform owner; duplicate nonce or approval IDs fail closed.';
