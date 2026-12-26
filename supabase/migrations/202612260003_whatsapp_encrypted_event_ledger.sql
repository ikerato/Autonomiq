-- AUTONOMIQ WhatsApp encrypted event ledger.
-- This migration is for local/CI validation first. Do not apply remotely without authorization.
-- Payloads are encrypted in the Edge Function before reaching this database.

create table if not exists public.whatsapp_business_numbers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  waba_id text not null check (waba_id ~ '^[0-9]{5,32}$'),
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{5,32}$'),
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_business_numbers_waba_phone_unique unique (waba_id, phone_number_id),
  constraint whatsapp_business_numbers_id_company_unique unique (id, company_id)
);

create index if not exists whatsapp_business_numbers_company_idx
  on public.whatsapp_business_numbers (company_id);

create table if not exists public.whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  business_number_id uuid not null,
  event_key text not null check (event_key ~ '^[0-9a-f]{64}$'),
  event_type text not null check (event_type in (
    'message.received', 'message.status.sent', 'message.status.delivered',
    'message.status.read', 'message.status.failed'
  )),
  provider_message_id text not null check (char_length(btrim(provider_message_id)) between 1 and 256),
  event_timestamp timestamptz not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  encryption_algorithm text not null default 'A256GCM' check (encryption_algorithm = 'A256GCM'),
  key_version text not null check (key_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  nonce_base64 text not null check (nonce_base64 ~ '^[A-Za-z0-9+/]{16}$'),
  ciphertext_base64 text not null check (
    char_length(ciphertext_base64) between 24 and 4100000
    and ciphertext_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'
  ),
  received_at timestamptz not null default now(),
  retention_review_at timestamptz not null default (now() + interval '90 days'),
  retention_decision text not null default 'pending'
    check (retention_decision in ('pending', 'retain', 'delete_approved', 'deleted')),
  retention_reviewed_at timestamptz,
  retention_reviewed_by uuid references auth.users(id) on delete set null,
  constraint whatsapp_event_number_company_fkey
    foreign key (business_number_id, company_id)
    references public.whatsapp_business_numbers(id, company_id) on delete restrict,
  constraint whatsapp_event_number_key_unique unique (business_number_id, event_key),
  constraint whatsapp_event_retention_review_consistency check (
    (retention_decision = 'pending' and retention_reviewed_at is null and retention_reviewed_by is null)
    or
    (retention_decision <> 'pending' and retention_reviewed_at is not null)
  )
);

create index if not exists whatsapp_webhook_events_retention_idx
  on public.whatsapp_webhook_events (retention_review_at, company_id)
  where retention_decision = 'pending';

create index if not exists whatsapp_webhook_events_provider_idx
  on public.whatsapp_webhook_events (business_number_id, provider_message_id, event_timestamp desc);

alter table public.whatsapp_business_numbers enable row level security;
alter table public.whatsapp_webhook_events enable row level security;

revoke all on table public.whatsapp_business_numbers from public, anon, authenticated;
revoke all on table public.whatsapp_webhook_events from public, anon, authenticated;
grant all on table public.whatsapp_business_numbers to service_role;
grant all on table public.whatsapp_webhook_events to service_role;

create or replace function public.record_whatsapp_webhook_event(
  p_waba_id text,
  p_phone_number_id text,
  p_event_key text,
  p_event_type text,
  p_provider_message_id text,
  p_event_timestamp timestamptz,
  p_payload_sha256 text,
  p_key_version text,
  p_nonce_base64 text,
  p_ciphertext_base64 text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  mapped_number_id uuid;
  mapped_company_id uuid;
  inserted_event_id uuid;
  existing_digest text;
begin
  if p_waba_id is null or p_waba_id !~ '^[0-9]{5,32}$'
     or p_phone_number_id is null or p_phone_number_id !~ '^[0-9]{5,32}$'
     or p_event_key is null or p_event_key !~ '^[0-9a-f]{64}$'
     or p_event_type not in (
       'message.received', 'message.status.sent', 'message.status.delivered',
       'message.status.read', 'message.status.failed'
     )
     or p_provider_message_id is null or char_length(btrim(p_provider_message_id)) not between 1 and 256
     or p_event_timestamp is null
     or p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$'
     or p_key_version is null or p_key_version !~ '^[A-Za-z0-9._-]{1,32}$'
     or p_nonce_base64 is null or p_nonce_base64 !~ '^[A-Za-z0-9+/]{16}$'
     or p_ciphertext_base64 is null
     or char_length(p_ciphertext_base64) not between 24 and 4100000
     or p_ciphertext_base64 !~ '^[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'Invalid WhatsApp event envelope' using errcode = '22023';
  end if;

  select id, company_id
    into mapped_number_id, mapped_company_id
  from public.whatsapp_business_numbers
  where waba_id = p_waba_id
    and phone_number_id = p_phone_number_id
    and status = 'active';

  if not found then
    return 'unlinked';
  end if;

  insert into public.whatsapp_webhook_events (
    company_id, business_number_id, event_key, event_type,
    provider_message_id, event_timestamp, payload_sha256,
    key_version, nonce_base64, ciphertext_base64
  ) values (
    mapped_company_id, mapped_number_id, p_event_key, p_event_type,
    p_provider_message_id, p_event_timestamp, p_payload_sha256,
    p_key_version, p_nonce_base64, p_ciphertext_base64
  )
  on conflict (business_number_id, event_key) do nothing
  returning id into inserted_event_id;

  if inserted_event_id is not null then
    return 'inserted';
  end if;

  select payload_sha256 into existing_digest
  from public.whatsapp_webhook_events
  where business_number_id = mapped_number_id
    and event_key = p_event_key;

  if existing_digest is distinct from p_payload_sha256 then
    raise exception 'Conflicting WhatsApp event identity' using errcode = '23505';
  end if;

  return 'duplicate';
end;
$function$;

create or replace function public.list_whatsapp_event_retention_reviews(p_limit integer default 100)
returns table (
  event_id uuid,
  company_id uuid,
  received_at timestamptz,
  retention_review_at timestamptz,
  event_type text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Invalid review limit' using errcode = '22023';
  end if;

  return query
    select e.id, e.company_id, e.received_at, e.retention_review_at, e.event_type
    from public.whatsapp_webhook_events e
    where e.retention_decision = 'pending'
      and e.retention_review_at <= now()
    order by e.retention_review_at, e.id
    limit p_limit;
end;
$function$;

revoke all on function public.record_whatsapp_webhook_event(text, text, text, text, text, timestamptz, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.list_whatsapp_event_retention_reviews(integer)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_webhook_event(text, text, text, text, text, timestamptz, text, text, text, text)
  to service_role;
grant execute on function public.list_whatsapp_event_retention_reviews(integer)
  to service_role;

comment on table public.whatsapp_webhook_events is
  'Encrypted WhatsApp webhook event ledger. Payload content is ciphertext only. The 90-day timestamp triggers review, not automatic deletion.';
comment on column public.whatsapp_webhook_events.retention_review_at is
  'Review date, 90 days after receipt by default; it does not authorize or perform deletion.';
comment on table public.whatsapp_business_numbers is
  'Server-managed mapping between a WhatsApp Business phone number and one AUTONOMIQ company.';
