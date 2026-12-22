-- Stripe trial eligibility and webhook idempotency ledger.
-- Apply only to AUTONOMIQ-TEST after explicit review; CI never applies migrations.

-- A trial is claimable once per authenticated owner account, not once per
-- company row. Deleting/recreating a company therefore cannot reset eligibility.
-- The claim stores only the auth user ID and trial timestamps; it has no FK to
-- companies so it survives company deletion. Deleting the auth account removes it.
create table if not exists public.company_trial_claims (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  claimed_company_id uuid not null,
  claimed_at timestamptz not null default now(),
  trial_started_at timestamptz not null,
  trial_ends_at timestamptz not null,
  constraint company_trial_claims_window_check
    check (trial_ends_at > trial_started_at)
);

alter table public.company_trial_claims enable row level security;
revoke all on table public.company_trial_claims from public, anon, authenticated;
grant all on table public.company_trial_claims to service_role;

create or replace function public.claim_company_trial(
  p_company_id uuid,
  p_trial_started_at timestamptz,
  p_trial_ends_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  if p_trial_started_at is null or p_trial_ends_at is null
     or p_trial_ends_at <= p_trial_started_at then
    raise exception 'Invalid trial window' using errcode = '22023';
  end if;

  select c.owner_id into v_owner_id
  from public.companies c
  where c.id = p_company_id;

  if v_owner_id is null then
    raise exception 'Company not found' using errcode = 'P0002';
  end if;

  insert into public.company_trial_claims (
    owner_id, claimed_company_id, trial_started_at, trial_ends_at
  )
  values (
    v_owner_id, p_company_id, p_trial_started_at, p_trial_ends_at
  )
  on conflict (owner_id) do nothing;

  return found;
end;
$$;

revoke all on function public.claim_company_trial(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_company_trial(uuid, timestamptz, timestamptz) to service_role;

-- Durable Stripe delivery ledger. Event payloads are not stored; only a digest
-- is retained to detect event-ID reuse with different content.
create table if not exists public.stripe_webhook_events (
  stripe_event_id text primary key,
  event_type text not null,
  stripe_object_id text,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  event_created_at timestamptz not null,
  processing_status text not null default 'received'
    check (processing_status in ('received', 'processing', 'processed', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error_code text,
  received_at timestamptz not null default now(),
  processing_started_at timestamptz,
  processed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists stripe_webhook_events_pending_idx
  on public.stripe_webhook_events (received_at)
  where processing_status in ('received', 'failed');

alter table public.stripe_webhook_events enable row level security;
revoke all on table public.stripe_webhook_events from public, anon, authenticated;
grant all on table public.stripe_webhook_events to service_role;

-- Register once, reject event-ID/body conflicts, and return the current status.
create or replace function public.record_stripe_webhook_event(
  p_stripe_event_id text,
  p_event_type text,
  p_stripe_object_id text,
  p_payload_sha256 text,
  p_event_created_at timestamptz
)
returns table (recorded_status text, is_new boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_status text;
begin
  if coalesce(length(p_stripe_event_id), 0) = 0
     or coalesce(length(p_event_type), 0) = 0
     or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or p_event_created_at is null then
    raise exception 'Invalid Stripe event envelope' using errcode = '22023';
  end if;

  insert into public.stripe_webhook_events (
    stripe_event_id, event_type, stripe_object_id, payload_sha256, event_created_at
  )
  values (
    p_stripe_event_id, p_event_type, p_stripe_object_id, p_payload_sha256, p_event_created_at
  )
  on conflict (stripe_event_id) do nothing;

  if found then
    return query select 'received'::text, true;
    return;
  end if;

  select e.payload_sha256, e.processing_status
    into v_hash, v_status
  from public.stripe_webhook_events e
  where e.stripe_event_id = p_stripe_event_id
  for update;

  if v_hash is distinct from p_payload_sha256 then
    raise exception 'Stripe event ID reused with different payload' using errcode = '23505';
  end if;

  return query select v_status, false;
end;
$$;

-- Claim processing atomically. Concurrent deliveries cannot process the same
-- event simultaneously. A stale processing lease can be reclaimed after 5 min.
create or replace function public.claim_stripe_webhook_event(p_stripe_event_id text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_started_at timestamptz;
  v_attempt_count integer;
begin
  select e.processing_status, e.processing_started_at, e.attempt_count
    into v_status, v_started_at, v_attempt_count
  from public.stripe_webhook_events e
  where e.stripe_event_id = p_stripe_event_id
  for update;

  if not found or v_status = 'processed' then
    return null;
  end if;

  if v_status = 'processing' and v_started_at > now() - interval '5 minutes' then
    return null;
  end if;

  update public.stripe_webhook_events
  set processing_status = 'processing',
      attempt_count = attempt_count + 1,
      processing_started_at = now(),
      updated_at = now(),
      last_error_code = null
  where stripe_event_id = p_stripe_event_id
  returning attempt_count into v_attempt_count;

  return v_attempt_count;
end;
$$;

create or replace function public.finish_stripe_webhook_event(
  p_stripe_event_id text,
  p_attempt_count integer,
  p_success boolean,
  p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.stripe_webhook_events
  set processing_status = case when p_success then 'processed' else 'failed' end,
      processed_at = case when p_success then now() else null end,
      last_error_code = case when p_success then null else left(coalesce(p_error_code, 'unknown'), 120) end,
      updated_at = now()
  where stripe_event_id = p_stripe_event_id
    and processing_status = 'processing'
    and attempt_count = p_attempt_count;

  if not found then
    raise exception 'Stripe event is not currently claimed' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.record_stripe_webhook_event(text, text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_stripe_webhook_event(text) from public, anon, authenticated;
revoke all on function public.finish_stripe_webhook_event(text, integer, boolean, text) from public, anon, authenticated;
grant execute on function public.record_stripe_webhook_event(text, text, text, text, timestamptz) to service_role;
grant execute on function public.claim_stripe_webhook_event(text) to service_role;
grant execute on function public.finish_stripe_webhook_event(text, integer, boolean, text) to service_role;
