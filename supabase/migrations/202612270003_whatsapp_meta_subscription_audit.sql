-- Audit trail for owner-confirmed Meta WABA webhook subscriptions.
-- Local/CI first. Do not apply remotely without explicit authorization.
create table if not exists public.whatsapp_meta_subscription_audit (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  business_number_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  waba_id text not null check (waba_id ~ '^[0-9]{5,32}$'),
  event_type text not null check (event_type in ('subscription_requested', 'subscription_result')),
  outcome text not null check (outcome in ('pending', 'verified', 'provider_unavailable', 'provider_rejected', 'invalid_provider_response', 'subscription_not_visible', 'invalid_input')),
  created_at timestamptz not null default now(),
  constraint whatsapp_meta_subscription_audit_number_company_fkey
    foreign key (business_number_id, company_id)
    references public.whatsapp_business_numbers(id, company_id) on delete restrict
);
create index if not exists whatsapp_meta_subscription_audit_company_idx
  on public.whatsapp_meta_subscription_audit(company_id, created_at desc);
alter table public.whatsapp_meta_subscription_audit enable row level security;
revoke all on table public.whatsapp_meta_subscription_audit from public, anon, authenticated;
grant all on table public.whatsapp_meta_subscription_audit to service_role;
comment on table public.whatsapp_meta_subscription_audit is
  'Server-only audit of owner-confirmed Meta WABA webhook subscription attempts; contains no access tokens or provider payloads.';
