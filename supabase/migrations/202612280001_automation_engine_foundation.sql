-- AUTONOMIQ automation engine foundation. Local/CI first; never apply remotely without authorization.
create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  description text check (description is null or char_length(description) <= 1000),
  trigger_type text not null check (trigger_type in ('request.created','request.updated','schedule.tick')),
  trigger_config jsonb not null default '{}'::jsonb check (jsonb_typeof(trigger_config) = 'object' and octet_length(trigger_config::text) <= 8192),
  conditions jsonb not null default '{}'::jsonb check (jsonb_typeof(conditions) = 'object' and octet_length(conditions::text) <= 8192),
  action_type text not null check (action_type in ('internal.create_follow_up_task')),
  action_config jsonb not null default '{}'::jsonb check (jsonb_typeof(action_config) = 'object' and octet_length(action_config::text) <= 8192),
  status text not null default 'draft' check (status in ('draft','active','paused','archived')),
  requires_approval boolean not null default false,
  rule_version integer not null default 1 check (rule_version > 0),
  created_by uuid not null references auth.users(id) on delete restrict,
  updated_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint automation_rules_id_company_unique unique (id, company_id)
);
create index automation_rules_company_status_idx on public.automation_rules(company_id,status,updated_at desc);

create table public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  rule_id uuid not null,
  rule_version integer not null check (rule_version > 0),
  trigger_event_key text not null check (char_length(btrim(trigger_event_key)) between 1 and 200),
  idempotency_key text not null check (char_length(btrim(idempotency_key)) between 1 and 200),
  status text not null default 'queued' check (status in ('queued','running','awaiting_approval','succeeded','skipped','retryable_error','permanent_error','cancelled')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  next_attempt_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  lease_token uuid,
  lease_expires_at timestamptz,
  error_code text check (error_code is null or error_code ~ '^[a-z0-9_]{1,64}$'),
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint automation_runs_id_company_unique unique (id,company_id),
  constraint automation_runs_rule_company_fkey foreign key (rule_id,company_id)
    references public.automation_rules(id,company_id) on delete cascade,
  constraint automation_runs_company_rule_idempotency_unique unique (company_id,rule_id,idempotency_key),
  constraint automation_runs_lease_pair_check check ((lease_token is null) = (lease_expires_at is null))
);
create index automation_runs_queue_idx on public.automation_runs(status,next_attempt_at,created_at)
  where status in ('queued','retryable_error');
create index automation_runs_company_created_idx on public.automation_runs(company_id,created_at desc);

create table public.automation_action_approvals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  run_id uuid not null,
  action_summary text not null check (char_length(btrim(action_summary)) between 1 and 1000),
  action_fingerprint text not null check (action_fingerprint ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','approved','rejected','expired')),
  requested_by uuid references auth.users(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decision_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint automation_approvals_run_company_fkey foreign key (run_id,company_id)
    references public.automation_runs(id,company_id) on delete cascade,
  constraint automation_approvals_decision_check check (
    (status = 'pending' and decided_by is null and decision_at is null)
    or (status <> 'pending' and decision_at is not null)
  ),
  constraint automation_approvals_expiry_check check (expires_at > created_at)
);
create unique index automation_one_pending_approval_per_run_idx
  on public.automation_action_approvals(run_id) where status = 'pending';

create table public.automation_audit_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  rule_id uuid,
  run_id uuid,
  actor_type text not null check (actor_type in ('user','system','worker')),
  actor_id uuid,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_.]{1,79}$'),
  result_code text check (result_code is null or result_code ~ '^[a-z0-9_]{1,64}$'),
  metadata_redacted jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata_redacted) = 'object' and octet_length(metadata_redacted::text) <= 4096),
  correlation_id uuid,
  created_at timestamptz not null default now(),
  constraint automation_audit_rule_company_fkey foreign key (rule_id,company_id)
    references public.automation_rules(id,company_id) on delete restrict,
  constraint automation_audit_run_company_fkey foreign key (run_id,company_id)
    references public.automation_runs(id,company_id) on delete restrict
);
create index automation_audit_company_created_idx on public.automation_audit_events(company_id,created_at desc);

-- A missing global row or a missing company row is treated as paused by the reservation RPC.
create table public.automation_control_state (
  singleton boolean primary key default true check (singleton),
  global_paused boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.automation_control_state(singleton,global_paused) values (true,true);

create table public.automation_company_controls (
  company_id uuid primary key references public.companies(id) on delete cascade,
  paused boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_action_approvals enable row level security;
alter table public.automation_audit_events enable row level security;
alter table public.automation_control_state enable row level security;
alter table public.automation_company_controls enable row level security;

-- Rules are manageable only by the owning company user.
create policy automation_rules_owner_select on public.automation_rules for select to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
create policy automation_rules_owner_insert on public.automation_rules for insert to authenticated
  with check (created_by=auth.uid() and updated_by=auth.uid()
    and exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
create policy automation_rules_owner_update on public.automation_rules for update to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()))
  with check (created_by=auth.uid() and updated_by=auth.uid()
    and exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
create policy automation_rules_owner_delete on public.automation_rules for delete to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));

create policy automation_runs_owner_select on public.automation_runs for select to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
create policy automation_approvals_owner_select on public.automation_action_approvals for select to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));
create policy automation_audit_owner_select on public.automation_audit_events for select to authenticated
  using (exists (select 1 from public.companies c where c.id=company_id and c.owner_id=auth.uid()));

revoke all on table public.automation_rules, public.automation_runs, public.automation_action_approvals,
  public.automation_audit_events, public.automation_control_state, public.automation_company_controls
  from public, anon, authenticated;
grant select,insert,update,delete on table public.automation_rules to authenticated;
grant select on table public.automation_runs, public.automation_action_approvals, public.automation_audit_events to authenticated;
grant all on table public.automation_rules, public.automation_runs, public.automation_action_approvals,
  public.automation_audit_events, public.automation_control_state, public.automation_company_controls to service_role;

-- Atomic reservation: the worker cannot queue runs unless global and company controls are explicitly unpaused.
create or replace function public.reserve_automation_run(
  p_company_id uuid,
  p_rule_id uuid,
  p_rule_version integer,
  p_trigger_event_key text,
  p_idempotency_key text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_run_id uuid;
begin
  if p_company_id is null or p_rule_id is null or p_rule_version is null or p_rule_version < 1
    or p_trigger_event_key is null or char_length(btrim(p_trigger_event_key)) not between 1 and 200
    or p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200 then
    raise exception 'Invalid automation run reservation' using errcode='22023';
  end if;

  if not exists (
    select 1 from public.automation_control_state
    where singleton=true and global_paused=false
  ) then return null; end if;

  if not exists (
    select 1 from public.automation_company_controls
    where company_id=p_company_id and paused=false
  ) then return null; end if;

  if not exists (
    select 1 from public.automation_rules r
    where r.id=p_rule_id and r.company_id=p_company_id
      and r.rule_version=p_rule_version and r.status='active'
      and r.action_type='internal.create_follow_up_task'
  ) then return null; end if;

  insert into public.automation_runs(
    company_id,rule_id,rule_version,trigger_event_key,idempotency_key,status
  ) values (
    p_company_id,p_rule_id,p_rule_version,btrim(p_trigger_event_key),btrim(p_idempotency_key),'queued'
  )
  on conflict (company_id,rule_id,idempotency_key) do nothing
  returning id into v_run_id;

  if v_run_id is not null then
    insert into public.automation_audit_events(
      company_id,rule_id,run_id,actor_type,event_type,result_code,metadata_redacted
    ) values (
      p_company_id,p_rule_id,v_run_id,'worker','automation.run_reserved','queued',
      jsonb_build_object('rule_version',p_rule_version)
    );
    return v_run_id;
  end if;

  select id into v_run_id from public.automation_runs
    where company_id=p_company_id and rule_id=p_rule_id and idempotency_key=btrim(p_idempotency_key);
  return v_run_id;
end;
$function$;

revoke all on function public.reserve_automation_run(uuid,uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.reserve_automation_run(uuid,uuid,integer,text,text) to service_role;

comment on table public.automation_rules is 'Tenant-scoped automation definitions. Only allowlisted internal action types are executable in the foundation phase.';
comment on table public.automation_runs is 'Idempotent automation execution ledger; worker writes are server-only.';
comment on table public.automation_action_approvals is 'One-time approvals bound to an immutable action fingerprint; decisions are server-mediated.';
comment on table public.automation_audit_events is 'Append-only server-side audit ledger; metadata must be redacted and minimal.';
comment on table public.automation_control_state is 'Global automation kill switch. Default paused; service-role only.';
comment on table public.automation_company_controls is 'Per-company emergency pause. Missing rows fail closed.';
