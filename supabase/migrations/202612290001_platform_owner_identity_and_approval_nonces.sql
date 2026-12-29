-- Private platform identity and issued/consumed one-time owner approvals.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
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

create table if not exists public.platform_development_tasks (
  task_id text primary key check (task_id ~ '^DEVAGENT-[A-Z0-9-]{1,48}
  nonce_sha256 bytea primary key check (octet_length(nonce_sha256) = 32),
  approval_id text not null unique check (approval_id ~ '^APR-[A-Z0-9-]{3,48}$'),
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (expires_at > issued_at),
  check (expires_at <= issued_at + interval '15 minutes'),
  check (consumed_at is null or consumed_at >= issued_at)
);

create index if not exists platform_approval_nonces_owner_issued_idx
  on public.platform_approval_nonces(owner_user_id, issued_at desc);

alter table public.platform_approval_nonces enable row level security;
revoke all on table public.platform_approval_nonces from public, anon, authenticated;
grant select, insert, update on table public.platform_approval_nonces to service_role;

create or replace function public.issue_platform_approval(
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
  v_now timestamptz := clock_timestamp();
  v_inserted integer;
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
    nonce_sha256, approval_id, proposal_sha256, owner_user_id, issued_at, expires_at
  )
  values(p_nonce_sha256, p_approval_id, p_proposal_sha256, p_owner_user_id, v_now, p_expires_at)
  on conflict do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$function$;

create or replace function public.consume_platform_approval_nonce(
  p_owner_user_id uuid,
  p_nonce_sha256 bytea,
  p_approval_id text,
  p_proposal_sha256 text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_consumed integer;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_approval_id is null or p_approval_id !~ '^APR-[A-Z0-9-]{3,48}$'
     or p_proposal_sha256 is null or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
  then
    return false;
  end if;

  update public.platform_approval_nonces
  set consumed_at = v_now
  where nonce_sha256 = p_nonce_sha256
    and approval_id = p_approval_id
    and proposal_sha256 = p_proposal_sha256
    and owner_user_id = p_owner_user_id
    and consumed_at is null
    and expires_at > v_now
    and exists (
      select 1 from public.platform_memberships
      where user_id = p_owner_user_id
        and role = 'platform_owner'
        and status = 'active'
        and revoked_at is null
    );

  get diagnostics v_consumed = row_count;
  return v_consumed = 1;
end;
$function$;

revoke all on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz)
  from public, anon, authenticated;
revoke all on function public.consume_platform_approval_nonce(uuid,bytea,text,text)
  from public, anon, authenticated;
grant execute on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz)
  to service_role;
grant execute on function public.consume_platform_approval_nonce(uuid,bytea,text,text)
  to service_role;

comment on table public.platform_memberships is
  'Private platform-owner allowlist. Empty until an owner UUID is provisioned through a trusted administrative process.';
comment on table public.platform_approval_nonces is
  'Private issued/consumed approval ledger. Stores SHA-256 nonce hashes, never raw nonces.';
comment on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz) is
  'Service-role-only issuance record for an active platform owner; unique nonce and approval IDs prevent duplicate issuance.';
comment on function public.consume_platform_approval_nonce(uuid,bytea,text,text) is
  'Service-role-only atomic one-time consumption. Requires matching owner, nonce, approval and proposal hashes, unexpired issuance and active owner.';
),
  repository text not null check (repository = 'ikerato/Autonomiq'),
  branch text not null check (branch = 'feature/auth-recovery-test'),
  status text not null check (status in ('pending','blocked','completed','cancelled')),
  allowed_paths text[] not null check (cardinality(allowed_paths) between 1 and 20),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.platform_development_tasks enable row level security;
revoke all on table public.platform_development_tasks from public, anon, authenticated;
grant select on table public.platform_development_tasks to service_role;

-- The only known task is explicitly blocked; an owner approval cannot bypass this state.
insert into public.platform_development_tasks(task_id, repository, branch, status, allowed_paths)
values (
  'DEVAGENT-001', 'ikerato/Autonomiq', 'feature/auth-recovery-test', 'blocked',
  array['.github/autonomiq-development-tasks.json','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','scripts/development-agent/']
)
on conflict (task_id) do nothing;

create table if not exists public.platform_approval_nonces (
  nonce_sha256 bytea primary key check (octet_length(nonce_sha256) = 32),
  approval_id text not null unique check (approval_id ~ '^APR-[A-Z0-9-]{3,48}$'),
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  check (expires_at > issued_at),
  check (expires_at <= issued_at + interval '15 minutes'),
  check (consumed_at is null or consumed_at >= issued_at)
);

create index if not exists platform_approval_nonces_owner_issued_idx
  on public.platform_approval_nonces(owner_user_id, issued_at desc);

alter table public.platform_approval_nonces enable row level security;
revoke all on table public.platform_approval_nonces from public, anon, authenticated;
grant select, insert, update on table public.platform_approval_nonces to service_role;

create or replace function public.issue_platform_approval(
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
  v_now timestamptz := clock_timestamp();
  v_inserted integer;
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
    nonce_sha256, approval_id, proposal_sha256, owner_user_id, issued_at, expires_at
  )
  values(p_nonce_sha256, p_approval_id, p_proposal_sha256, p_owner_user_id, v_now, p_expires_at)
  on conflict do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$function$;

create or replace function public.consume_platform_approval_nonce(
  p_owner_user_id uuid,
  p_nonce_sha256 bytea,
  p_approval_id text,
  p_proposal_sha256 text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_consumed integer;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_approval_id is null or p_approval_id !~ '^APR-[A-Z0-9-]{3,48}$'
     or p_proposal_sha256 is null or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
  then
    return false;
  end if;

  update public.platform_approval_nonces
  set consumed_at = v_now
  where nonce_sha256 = p_nonce_sha256
    and approval_id = p_approval_id
    and proposal_sha256 = p_proposal_sha256
    and owner_user_id = p_owner_user_id
    and consumed_at is null
    and expires_at > v_now
    and exists (
      select 1 from public.platform_memberships
      where user_id = p_owner_user_id
        and role = 'platform_owner'
        and status = 'active'
        and revoked_at is null
    );

  get diagnostics v_consumed = row_count;
  return v_consumed = 1;
end;
$function$;

revoke all on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz)
  from public, anon, authenticated;
revoke all on function public.consume_platform_approval_nonce(uuid,bytea,text,text)
  from public, anon, authenticated;
grant execute on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz)
  to service_role;
grant execute on function public.consume_platform_approval_nonce(uuid,bytea,text,text)
  to service_role;

comment on table public.platform_memberships is
  'Private platform-owner allowlist. Empty until an owner UUID is provisioned through a trusted administrative process.';
comment on table public.platform_approval_nonces is
  'Private issued/consumed approval ledger. Stores SHA-256 nonce hashes, never raw nonces.';
comment on function public.issue_platform_approval(uuid,bytea,text,text,timestamptz) is
  'Service-role-only issuance record for an active platform owner; unique nonce and approval IDs prevent duplicate issuance.';
comment on function public.consume_platform_approval_nonce(uuid,bytea,text,text) is
  'Service-role-only atomic one-time consumption. Requires matching owner, nonce, approval and proposal hashes, unexpired issuance and active owner.';

comment on table public.platform_development_tasks is
  'Server-side task eligibility mirror. Blocked tasks cannot receive owner approvals; updates require a separate controlled workflow.';
