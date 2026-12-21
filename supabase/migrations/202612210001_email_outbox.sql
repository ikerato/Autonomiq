-- AUTONOMIQ Resend outbox: apply only to AUTONOMIQ-TEST after review.
-- Recipients are deliberately not stored in this table; they are resolved
-- from the linked customer record at approval/send time.

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  service_request_id uuid not null references public.service_requests(id) on delete cascade,
  customer_id uuid not null,
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  purpose text not null default 'service_request_reply' check (purpose = 'service_request_reply'),
  text_body text,
  html_body text,
  status text not null default 'draft'
    check (status in ('draft', 'sending', 'sent', 'failed', 'needs_review')),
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

-- Least-privilege table grants: authenticated users can only read and create
-- drafts; RLS further scopes both operations to the company owner.
revoke all on table public.email_outbox from public, anon, authenticated;
grant select, insert on table public.email_outbox to authenticated;
grant all on table public.email_outbox to service_role;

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


create or replace function public.approve_and_claim_email(p_email_id uuid)
returns table (
  email_id uuid,
  recipient_email text,
  email_subject text,
  email_text text,
  email_html text,
  idempotency_key text
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  return query
  with claimed as (
    update public.email_outbox eo
    set status = 'sending',
        approved_by = auth.uid(),
        approved_at = now(),
        attempt_count = eo.attempt_count + 1,
        updated_at = now()
    where eo.id = p_email_id
      and eo.status = 'draft'
      and eo.purpose = 'service_request_reply'
      and eo.attempt_count < 3
      and exists (
        select 1 from public.customers cu
        where cu.id = eo.customer_id
          and cu.company_id = eo.company_id
          and cu.email is not null
          and position('@' in cu.email) > 1
      )
      and exists (
        select 1 from public.companies c
        where c.id = eo.company_id and c.owner_id = auth.uid()
      )
    returning eo.id, eo.customer_id, eo.subject, eo.text_body, eo.html_body
  )
  select claimed.id,
         cu.email,
         claimed.subject,
         claimed.text_body,
         claimed.html_body,
         'autonomiq-email-' || claimed.id::text
  from claimed
  join public.customers cu on cu.id = claimed.customer_id
  where cu.email is not null
    and position('@' in cu.email) > 1;
end;
$$;

create or replace function public.finalize_email_send(
  p_actor_id uuid,
  p_email_id uuid,
  p_provider_message_id text default null,
  p_error text default null,
  p_outcome text default 'rejected'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare
  changed integer;
begin
  -- This RPC is service-role-only. The Edge Function supplies the actor ID
  -- obtained from auth.getUser(); browser clients cannot forge delivery state.
  if p_actor_id is null then
    raise exception 'Actor required' using errcode = '22023';
  end if;
  if p_outcome not in ('rejected', 'uncertain', 'sent') then
    raise exception 'Invalid email outcome' using errcode = '22023';
  end if;
  if p_outcome = 'sent' and (p_provider_message_id is null or btrim(p_provider_message_id) = '') then
    raise exception 'Provider message ID required for sent outcome' using errcode = '22023';
  end if;

  update public.email_outbox eo
  set status = case
        when p_outcome = 'sent' then 'sent'
        when p_outcome = 'uncertain' then 'needs_review'
        else 'failed'
      end,
      provider_message_id = case when p_outcome = 'sent'
        then left(p_provider_message_id, 200) else null end,
      last_error = case when p_outcome = 'sent'
        then null else left(coalesce(p_error, 'Email provider failed'), 500) end,
      updated_at = now()
  where eo.id = p_email_id
    and eo.status = 'sending'
    and eo.approved_by = p_actor_id
    and exists (
      select 1 from public.companies c
      where c.id = eo.company_id and c.owner_id = p_actor_id
    );

  get diagnostics changed = row_count;
  return changed = 1;
end;
$function$;

revoke all on function public.approve_and_claim_email(uuid) from public;
revoke all on function public.finalize_email_send(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.approve_and_claim_email(uuid) to authenticated;
grant execute on function public.finalize_email_send(uuid, uuid, text, text, text) to service_role;
