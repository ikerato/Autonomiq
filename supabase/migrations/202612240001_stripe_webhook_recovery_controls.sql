-- Bounded retry scheduling and service-only batch recovery for Stripe webhook ledger.
-- This migration does not enable a scheduler or deploy a recovery worker.

alter table public.stripe_webhook_events
  add column if not exists next_attempt_at timestamptz not null default now(),
  add column if not exists exhausted_at timestamptz,
  add column if not exists recovery_claimed_at timestamptz;

alter table public.stripe_webhook_events
  drop constraint if exists stripe_webhook_events_processing_status_check;
alter table public.stripe_webhook_events
  add constraint stripe_webhook_events_processing_status_check
  check (processing_status in ('received', 'processing', 'processed', 'failed', 'exhausted'));

create index if not exists stripe_webhook_events_recovery_due_idx
  on public.stripe_webhook_events (next_attempt_at, received_at)
  where processing_status in ('received', 'failed');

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
  v_next_attempt_at timestamptz;
begin
  select e.processing_status, e.processing_started_at, e.attempt_count, e.next_attempt_at
    into v_status, v_started_at, v_attempt_count, v_next_attempt_at
  from public.stripe_webhook_events e
  where e.stripe_event_id = p_stripe_event_id
  for update;

  if not found or v_status in ('processed', 'exhausted') or v_attempt_count >= 8 then
    return null;
  end if;
  if v_status in ('received', 'failed') and v_next_attempt_at > now() then
    return null;
  end if;
  if v_status = 'processing' and v_started_at > now() - interval '5 minutes' then
    return null;
  end if;

  update public.stripe_webhook_events
  set processing_status = 'processing',
      attempt_count = attempt_count + 1,
      processing_started_at = now(),
      recovery_claimed_at = now(),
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
declare
  v_attempt_count integer;
begin
  select e.attempt_count into v_attempt_count
  from public.stripe_webhook_events e
  where e.stripe_event_id = p_stripe_event_id
    and e.processing_status = 'processing'
    and e.attempt_count = p_attempt_count
    and e.processing_started_at > now() - interval '5 minutes'
  for update;

  if not found then
    raise exception 'Stripe event is not currently claimed' using errcode = 'P0002';
  end if;

  update public.stripe_webhook_events
  set processing_status = case
        when p_success then 'processed'
        when v_attempt_count >= 8 then 'exhausted'
        else 'failed'
      end,
      processed_at = case when p_success then now() else null end,
      exhausted_at = case when not p_success and v_attempt_count >= 8 then now() else null end,
      next_attempt_at = case
        when p_success or v_attempt_count >= 8 then next_attempt_at
        else now() + make_interval(secs => least(3600, (30 * power(2, least(v_attempt_count - 1, 7)))::integer))
      end,
      last_error_code = case when p_success then null else left(coalesce(p_error_code, 'unknown'), 120) end,
      updated_at = now()
  where stripe_event_id = p_stripe_event_id;
end;
$$;

-- The worker receives only identifiers and routing metadata, never stored payloads.
-- It must fetch each event from Stripe and run the canonical reconciliation path.
create or replace function public.claim_stripe_webhook_recovery_batch(p_limit integer default 20)
returns table (
  stripe_event_id text,
  event_type text,
  stripe_object_id text,
  attempt_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Invalid recovery batch size' using errcode = '22023';
  end if;

  return query
  with candidates as (
    select e.stripe_event_id
    from public.stripe_webhook_events e
    where (
      (e.processing_status in ('received', 'failed') and e.next_attempt_at <= now())
      or (e.processing_status = 'processing' and e.processing_started_at <= now() - interval '5 minutes')
    )
      and e.attempt_count < 8
    order by e.next_attempt_at, e.received_at
    for update skip locked
    limit p_limit
  ), claimed as (
    update public.stripe_webhook_events e
    set processing_status = 'processing',
        attempt_count = e.attempt_count + 1,
        processing_started_at = now(),
        recovery_claimed_at = now(),
        updated_at = now(),
        last_error_code = null
    from candidates c
    where e.stripe_event_id = c.stripe_event_id
    returning e.stripe_event_id, e.event_type, e.stripe_object_id, e.attempt_count
  )
  select c.stripe_event_id, c.event_type, c.stripe_object_id, c.attempt_count
  from claimed c;
end;
$$;

revoke all on function public.claim_stripe_webhook_event(text) from public, anon, authenticated;
revoke all on function public.finish_stripe_webhook_event(text, integer, boolean, text) from public, anon, authenticated;
revoke all on function public.claim_stripe_webhook_recovery_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_stripe_webhook_event(text) to service_role;
grant execute on function public.finish_stripe_webhook_event(text, integer, boolean, text) to service_role;
grant execute on function public.claim_stripe_webhook_recovery_batch(integer) to service_role;
