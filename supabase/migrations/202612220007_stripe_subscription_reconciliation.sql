-- Stripe subscription reconciliation queue.
-- Webhook payloads are triggers only: the Edge Function must fetch the current
-- canonical subscription from Stripe before applying a snapshot through this RPC.
-- Apply only to AUTONOMIQ-TEST after explicit authorization.

create table if not exists public.stripe_subscription_reconciliation (
  stripe_subscription_id text primary key,
  company_id uuid not null references public.company_billing(company_id) on delete cascade,
  generation bigint not null default 1 check (generation > 0),
  reconciled_generation bigint not null default 0 check (reconciled_generation >= 0),
  claimed_generation bigint,
  lease_expires_at timestamptz,
  requested_at timestamptz not null default now(),
  reconciled_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint stripe_reconciliation_generation_check
    check (reconciled_generation <= generation)
);

create index if not exists stripe_subscription_reconciliation_pending_idx
  on public.stripe_subscription_reconciliation (requested_at)
  where reconciled_generation < generation;

alter table public.stripe_subscription_reconciliation enable row level security;
revoke all on table public.stripe_subscription_reconciliation from public, anon, authenticated;
grant all on table public.stripe_subscription_reconciliation to service_role;

-- Every verified webhook for a known subscription increments its generation.
-- The unique row serializes enqueue operations for that subscription.
create or replace function public.enqueue_stripe_subscription_reconciliation(
  p_stripe_subscription_id text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
  v_generation bigint;
begin
  if coalesce(length(p_stripe_subscription_id), 0) = 0 then
    raise exception 'Invalid Stripe subscription ID' using errcode = '22023';
  end if;

  select b.company_id into v_company_id
  from public.company_billing b
  where b.stripe_subscription_id = p_stripe_subscription_id;

  if v_company_id is null then
    raise exception 'Unknown Stripe subscription' using errcode = 'P0002';
  end if;

  insert into public.stripe_subscription_reconciliation (
    stripe_subscription_id, company_id, generation
  )
  values (p_stripe_subscription_id, v_company_id, 1)
  on conflict (stripe_subscription_id) do update
    set generation = public.stripe_subscription_reconciliation.generation + 1,
        requested_at = now(),
        updated_at = now()
    where public.stripe_subscription_reconciliation.company_id = excluded.company_id
  returning generation into v_generation;

  if v_generation is null then
    raise exception 'Subscription reconciliation ownership conflict' using errcode = '23505';
  end if;

  return v_generation;
end;
$$;

-- Claim the newest requested generation. A webhook arriving while the worker
-- fetches Stripe increments generation, fencing the old worker at apply time.
create or replace function public.claim_stripe_subscription_reconciliation(
  p_stripe_subscription_id text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_generation bigint;
  v_reconciled bigint;
  v_lease timestamptz;
begin
  select q.generation, q.reconciled_generation, q.lease_expires_at
    into v_generation, v_reconciled, v_lease
  from public.stripe_subscription_reconciliation q
  where q.stripe_subscription_id = p_stripe_subscription_id
  for update;

  if not found or v_generation <= v_reconciled then
    return null;
  end if;

  if v_lease is not null and v_lease > now()
     and v_generation = (select q2.claimed_generation
                         from public.stripe_subscription_reconciliation q2
                         where q2.stripe_subscription_id = p_stripe_subscription_id) then
    return null;
  end if;

  update public.stripe_subscription_reconciliation
  set claimed_generation = v_generation,
      lease_expires_at = now() + interval '5 minutes',
      updated_at = now()
  where stripe_subscription_id = p_stripe_subscription_id;

  return v_generation;
end;
$$;

-- Apply only a canonical Stripe API snapshot, never the webhook's embedded
-- subscription object. If a newer webhook arrived during the API fetch, reject
-- this snapshot and let the next worker fetch again.
create or replace function public.apply_stripe_subscription_snapshot(
  p_stripe_subscription_id text,
  p_generation bigint,
  p_stripe_customer_id text,
  p_stripe_price_id text,
  p_plan_interval text,
  p_subscription_status text,
  p_trial_started_at timestamptz,
  p_trial_ends_at timestamptz,
  p_past_due_since timestamptz,
  p_current_period_start timestamptz,
  p_current_period_end timestamptz,
  p_cancel_at_period_end boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
begin
  if p_generation is null or p_generation <= 0
     or coalesce(length(p_stripe_subscription_id), 0) = 0
     or coalesce(length(p_stripe_customer_id), 0) = 0
     or p_subscription_status not in (
       'trialing', 'active', 'past_due', 'unpaid',
       'incomplete', 'incomplete_expired', 'canceled', 'paused'
     )
     or (p_plan_interval is not null and p_plan_interval not in ('monthly', 'annual'))
     or (p_trial_ends_at is not null and
         (p_trial_started_at is null or p_trial_ends_at <= p_trial_started_at))
     or (p_current_period_start is not null and p_current_period_end is not null
         and p_current_period_end < p_current_period_start) then
    raise exception 'Invalid canonical Stripe subscription snapshot' using errcode = '22023';
  end if;

  select q.company_id into v_company_id
  from public.stripe_subscription_reconciliation q
  where q.stripe_subscription_id = p_stripe_subscription_id
    and q.generation = p_generation
    and q.claimed_generation = p_generation
    and q.lease_expires_at > now()
  for update;

  if v_company_id is null then
    return false;
  end if;

  update public.company_billing b
  set stripe_price_id = p_stripe_price_id,
      plan_interval = p_plan_interval,
      subscription_status = p_subscription_status,
      trial_started_at = p_trial_started_at,
      trial_ends_at = p_trial_ends_at,
      past_due_since = p_past_due_since,
      current_period_start = p_current_period_start,
      current_period_end = p_current_period_end,
      cancel_at_period_end = coalesce(p_cancel_at_period_end, false),
      updated_at = now()
  where b.company_id = v_company_id
    and b.stripe_subscription_id = p_stripe_subscription_id
    and b.stripe_customer_id = p_stripe_customer_id;

  if not found then
    raise exception 'Stripe customer/subscription mapping mismatch' using errcode = '23503';
  end if;

  update public.stripe_subscription_reconciliation
  set reconciled_generation = p_generation,
      reconciled_at = now(),
      lease_expires_at = null,
      updated_at = now()
  where stripe_subscription_id = p_stripe_subscription_id
    and generation = p_generation
    and claimed_generation = p_generation;

  return found;
end;
$$;

revoke all on function public.enqueue_stripe_subscription_reconciliation(text) from public, anon, authenticated;
revoke all on function public.claim_stripe_subscription_reconciliation(text) from public, anon, authenticated;
revoke all on function public.apply_stripe_subscription_snapshot(text, bigint, text, text, text, text, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.enqueue_stripe_subscription_reconciliation(text) to service_role;
grant execute on function public.claim_stripe_subscription_reconciliation(text) to service_role;
grant execute on function public.apply_stripe_subscription_snapshot(text, bigint, text, text, text, text, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, boolean) to service_role;
