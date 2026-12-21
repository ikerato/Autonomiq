-- AUTONOMIQ Resend outbox: apply only to AUTONOMIQ-TEST after review.
-- Recipients are deliberately not stored in this table; they are resolved
-- from the linked customer record at approval/send time.

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  service_request_id uuid not null references public.service_requests(id) on delete cascade,
  customer_id uuid not null,
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  text_body text,
  html_body text,
  status text not null default 'draft'
    check (status in ('draft', 'sending', 'sent', 'failed')),
  created_by uuid not null references auth.users(id) on delete restrict,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  provider_message_id text,
  last_error text,
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_outbox_customer_company_fkey
    foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict,
  constraint email_outbox_content_check
    check (
      (text_body is not null and char_length(btrim(text_body)) > 0)
      or
      (html_body is not null and char_length(btrim(html_body)) > 0)
    ),
  constraint email_outbox_approval_check
    check (
      (status = 'draft' and approved_by is null and approved_at is null)
      or
      (status <> 'draft' and approved_by is not null and approved_at is not null)
    )
);

create index if not exists email_outbox_company_created_idx
  on public.email_outbox (company_id, created_at desc);
create index if not exists email_outbox_request_idx
  on public.email_outbox (service_request_id, created_at desc);

alter table public.email_outbox enable row level security;

drop policy if exists "Company owners can view email drafts" on public.email_outbox;
create policy "Company owners can view email drafts"
  on public.email_outbox for select to authenticated
  using (exists (
    select 1 from public.companies c
    where c.id = email_outbox.company_id and c.owner_id = auth.uid()
  ));

drop policy if exists "Company owners can create email drafts" on public.email_outbox;
create policy "Company owners can create email drafts"
  on public.email_outbox for insert to authenticated
  with check (
    status = 'draft'
    and created_by = auth.uid()
    and approved_by is null
    and approved_at is null
    and exists (
      select 1
      from public.companies c
      join public.service_requests sr on sr.company_id = c.id
      join public.customers cu on cu.id = sr.customer_id and cu.company_id = c.id
      where c.id = email_outbox.company_id
        and c.owner_id = auth.uid()
        and sr.id = email_outbox.service_request_id
        and cu.id = email_outbox.customer_id
    )
  );

-- No direct UPDATE or DELETE policy is granted to authenticated users.
-- State transitions will be performed only by narrowly scoped owner-checked RPCs
-- added alongside the sending Edge Function.
