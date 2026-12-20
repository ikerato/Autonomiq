-- AUTONOMIQ-TEST baseline schema
-- Apply only to the separate AUTONOMIQ-TEST Supabase project.
-- Creates the minimum application schema with tenant-scoped RLS.

create extension if not exists pgcrypto;

create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  constraint customers_id_company_id_key unique (id, company_id)
);

create table if not exists public.service_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid not null,
  service_type text not null,
  description text,
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'completed', 'cancelled')),
  ai_category text,
  ai_priority text check (ai_priority is null or ai_priority in ('low', 'medium', 'high')),
  ai_summary text,
  ai_reply text,
  ai_processed_at timestamptz,
  waiting_for_customer boolean not null default false,
  follow_up_completed boolean not null default false,
  follow_up_completed_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint service_requests_customer_company_fkey
    foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  customer_id uuid,
  title text not null,
  description text,
  appointment_date timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint appointments_customer_company_fkey
    foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict
);

create index if not exists customers_company_created_idx
  on public.customers (company_id, created_at desc);
create index if not exists service_requests_company_created_idx
  on public.service_requests (company_id, created_at desc);
create index if not exists service_requests_company_reviewed_idx
  on public.service_requests (company_id, reviewed_at)
  where reviewed_at is null;
create index if not exists appointments_company_date_idx
  on public.appointments (company_id, appointment_date);

alter table public.companies enable row level security;
alter table public.customers enable row level security;
alter table public.service_requests enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "Company owners can view their companies" on public.companies;
create policy "Company owners can view their companies"
  on public.companies for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists "Users can create their own company" on public.companies;
create policy "Users can create their own company"
  on public.companies for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Company owners can update their companies" on public.companies;
create policy "Company owners can update their companies"
  on public.companies for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Company owners can manage customers" on public.customers;
create policy "Company owners can manage customers"
  on public.customers for all to authenticated
  using (exists (
    select 1 from public.companies c
    where c.id = customers.company_id and c.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.companies c
    where c.id = customers.company_id and c.owner_id = auth.uid()
  ));

drop policy if exists "Company owners can manage service requests" on public.service_requests;
create policy "Company owners can manage service requests"
  on public.service_requests for all to authenticated
  using (exists (
    select 1 from public.companies c
    where c.id = service_requests.company_id and c.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.companies c
    where c.id = service_requests.company_id and c.owner_id = auth.uid()
  ));

drop policy if exists "Company owners can manage appointments" on public.appointments;
create policy "Company owners can manage appointments"
  on public.appointments for all to authenticated
  using (exists (
    select 1 from public.companies c
    where c.id = appointments.company_id and c.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.companies c
    where c.id = appointments.company_id and c.owner_id = auth.uid()
  ));
