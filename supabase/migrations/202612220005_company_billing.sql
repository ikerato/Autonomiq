-- AUTONOMIQ Stripe billing state.
-- Apply only to AUTONOMIQ-TEST after review; this file is not deployed by CI.
create table if not exists public.company_billing (
  company_id uuid primary key references public.companies(id) on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  stripe_price_id text,
  plan_interval text check (plan_interval is null or plan_interval in ('monthly', 'annual')),
  subscription_status text not null default 'not_started'
    check (subscription_status in (
      'not_started', 'trialing', 'active', 'past_due', 'unpaid',
      'incomplete', 'incomplete_expired', 'canceled', 'paused'
    )),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  past_due_since timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_billing_trial_window_check
    check (trial_ends_at is null or trial_started_at is not null and trial_ends_at > trial_started_at),
  constraint company_billing_period_window_check
    check (current_period_end is null or current_period_start is null or current_period_end >= current_period_start)
);

create index if not exists company_billing_status_idx
  on public.company_billing (subscription_status);

alter table public.company_billing enable row level security;

drop policy if exists "Company owners can view their billing" on public.company_billing;
create policy "Company owners can view their billing"
  on public.company_billing for select to authenticated
  using (exists (
    select 1 from public.companies c
    where c.id = company_billing.company_id and c.owner_id = auth.uid()
  ));

-- Browser clients may read their own billing state but cannot create or alter it.
revoke all on table public.company_billing from public, anon, authenticated;
grant select on table public.company_billing to authenticated;
grant all on table public.company_billing to service_role;
