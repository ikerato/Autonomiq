-- Adds an explicit review marker without changing request status.
-- Apply this migration to the AUTONOMIQ Supabase project before using
-- the "Mark as reviewed" action in AI Manager.

alter table public.service_requests
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null;

create index if not exists service_requests_company_reviewed_idx
  on public.service_requests (company_id, reviewed_at)
  where reviewed_at is null;
