-- Trusted Development Agent handoff ledger foundation.
-- Local/CI only until separately authorized. This migration does NOT enable execution.
create table if not exists public.platform_development_agent_control (
  control_key text primary key check (control_key = 'global'),
  queue_enabled boolean not null default false,
  emergency_paused boolean not null default true,
  max_active_sessions integer not null default 1 check (max_active_sessions = 1),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references auth.users(id) on delete restrict,
  reason text not null default 'initial fail-closed state' check (length(reason) between 1 and 500)
);
insert into public.platform_development_agent_control(control_key)
values ('global') on conflict (control_key) do nothing;
alter table public.platform_development_agent_control enable row level security;
revoke all on table public.platform_development_agent_control from public, anon, authenticated, service_role;

create table if not exists public.platform_development_agent_handoff_sessions (
  session_id uuid primary key default gen_random_uuid(),
  task_id text not null references public.platform_development_tasks(task_id) on delete restrict,
  review_id text not null references public.platform_development_proposal_reviews(review_id) on delete restrict,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  policy_id text not null references public.platform_autonomy_policies(policy_id) on delete restrict,
  attestation_id uuid not null references public.platform_autonomy_runner_attestations(attestation_id) on delete restrict,
  repository text not null check (repository = 'ikerato/Autonomiq'),
  branch text not null check (branch = 'feature/auth-recovery-test'),
  base_sha text not null check (base_sha ~ '^[a-f0-9]{40}$'),
  workspace_id text not null check (workspace_id ~ '^ws-[a-f0-9]{32}$'),
  worker_id text not null check (worker_id ~ '^[a-z0-9][a-z0-9._-]{2,63}$'),
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  nonce_sha256 bytea not null unique check (octet_length(nonce_sha256) = 32),
  status text not null default 'claimed'
    check (status in ('claimed','running','completed','failed','expired','revoked')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  started_at timestamptz,
  finished_at timestamptz,
  terminal_reason text,
  correlation_id text not null check (correlation_id ~ '^[A-Za-z0-9._:-]{8,128}$'),
  check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  check ((status in ('claimed','running') and finished_at is null and terminal_reason is null)
      or (status in ('completed','failed','expired','revoked') and finished_at is not null and length(coalesce(terminal_reason,'')) between 1 and 200)),
  check ((status = 'claimed' and started_at is null) or (status = 'running' and started_at is not null) or status in ('completed','failed','expired','revoked'))
);
create unique index if not exists platform_development_agent_one_active_session_idx
  on public.platform_development_agent_handoff_sessions((true))
  where status in ('claimed','running');
create unique index if not exists platform_development_agent_one_session_per_task_idx
  on public.platform_development_agent_handoff_sessions(task_id)
  where status in ('claimed','running','completed');
create index if not exists platform_development_agent_sessions_owner_created_idx
  on public.platform_development_agent_handoff_sessions(owner_user_id, created_at desc);
alter table public.platform_development_agent_handoff_sessions enable row level security;
revoke all on table public.platform_development_agent_handoff_sessions from public, anon, authenticated, service_role;

create table if not exists public.platform_development_agent_handoff_events (
  event_id bigint generated always as identity primary key,
  session_id uuid not null references public.platform_development_agent_handoff_sessions(session_id) on delete restrict,
  event_type text not null check (event_type in ('claimed','started','heartbeat','completed','failed','expired','revoked','denied')),
  actor_user_id uuid references auth.users(id) on delete restrict,
  reason_code text not null check (reason_code ~ '^[a-z0-9_]{3,64}$'),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  correlation_id text not null check (correlation_id ~ '^[A-Za-z0-9._:-]{8,128}$'),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists platform_development_agent_handoff_events_session_idx
  on public.platform_development_agent_handoff_events(session_id,event_id);
alter table public.platform_development_agent_handoff_events enable row level security;
revoke all on table public.platform_development_agent_handoff_events from public, anon, authenticated, service_role;

create or replace function public.prevent_platform_handoff_event_mutation()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
begin
  raise exception using errcode='55000', message='platform_handoff_events_are_append_only';
end;
$function$;
revoke all on function public.prevent_platform_handoff_event_mutation() from public,anon,authenticated,service_role;
create trigger platform_development_agent_handoff_events_immutable
before update or delete on public.platform_development_agent_handoff_events
for each row execute function public.prevent_platform_handoff_event_mutation();

comment on table public.platform_development_agent_control is
  'Fail-closed global handoff gate. Initial state is queue disabled and emergency paused; no client or service-role direct table access.';
comment on table public.platform_development_agent_handoff_sessions is
  'Private short-lived handoff session ledger foundation. Session creation/claim RPC is intentionally not implemented in this migration.';
comment on table public.platform_development_agent_handoff_events is
  'Append-only audit events for trusted agent handoff sessions. Runtime writers must be narrowly scoped SECURITY DEFINER RPCs.';
