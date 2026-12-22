-- Adds an explicit review marker without changing request status.
-- This migration may run before the AUTONOMIQ-TEST baseline on a fresh
-- local database. In that case the baseline creates these fields and index.
-- On an existing application database, add them here when the table exists.

do $$
begin
  if to_regclass('public.service_requests') is not null then
    alter table public.service_requests
      add column if not exists reviewed_at timestamptz,
      add column if not exists reviewed_by uuid references auth.users(id) on delete set null;

    create index if not exists service_requests_company_reviewed_idx
      on public.service_requests (company_id, reviewed_at)
      where reviewed_at is null;
  end if;
end
$$;
