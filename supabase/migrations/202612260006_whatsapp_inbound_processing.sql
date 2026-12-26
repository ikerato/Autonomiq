-- Idempotent WhatsApp inbound contact/request processing.
-- Only service_role may execute this RPC. Apply to local/CI first; no remote rollout.

create table if not exists public.whatsapp_contact_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  business_number_id uuid not null,
  provider_user_id text not null
    check (char_length(btrim(provider_user_id)) between 1 and 128
      and provider_user_id ~ '^[A-Za-z0-9._:-]+$'),
  customer_id uuid,
  link_status text not null default 'linked'
    check (link_status in ('linked', 'needs_review')),
  review_reason text
    check (review_reason is null or review_reason in ('ambiguous_phone')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_contact_link_number_company_fkey
    foreign key (business_number_id, company_id)
    references public.whatsapp_business_numbers(id, company_id) on delete restrict,
  constraint whatsapp_contact_link_customer_company_fkey
    foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict,
  constraint whatsapp_contact_link_state_consistency check (
    (link_status = 'linked' and customer_id is not null and review_reason is null)
    or
    (link_status = 'needs_review' and customer_id is null and review_reason is not null)
  ),
  constraint whatsapp_contact_link_identity_unique unique (business_number_id, provider_user_id)
);

create index if not exists whatsapp_contact_links_company_customer_idx
  on public.whatsapp_contact_links (company_id, customer_id)
  where customer_id is not null;

create table if not exists public.whatsapp_inbound_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  business_number_id uuid not null,
  provider_message_id text not null
    check (char_length(btrim(provider_message_id)) between 1 and 256),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  processing_status text not null
    check (processing_status in ('created', 'needs_review')),
  review_reason text
    check (review_reason is null or review_reason in (
      'ambiguous_phone', 'unsupported_message_type', 'missing_text', 'message_too_long'
    )),
  customer_id uuid,
  request_id uuid references public.service_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_inbound_request_number_company_fkey
    foreign key (business_number_id, company_id)
    references public.whatsapp_business_numbers(id, company_id) on delete restrict,
  constraint whatsapp_inbound_request_customer_company_fkey
    foreign key (customer_id, company_id)
    references public.customers(id, company_id) on delete restrict,
  constraint whatsapp_inbound_request_state_consistency check (
    (processing_status = 'created' and customer_id is not null and request_id is not null and review_reason is null)
    or
    (processing_status = 'needs_review' and request_id is null and review_reason is not null)
  ),
  constraint whatsapp_inbound_request_message_unique unique (business_number_id, provider_message_id)
);

create index if not exists whatsapp_inbound_requests_company_created_idx
  on public.whatsapp_inbound_requests (company_id, created_at desc);

alter table public.whatsapp_contact_links enable row level security;
alter table public.whatsapp_inbound_requests enable row level security;
revoke all on table public.whatsapp_contact_links from public, anon, authenticated;
revoke all on table public.whatsapp_inbound_requests from public, anon, authenticated;
grant all on table public.whatsapp_contact_links to service_role;
grant all on table public.whatsapp_inbound_requests to service_role;

create or replace function public.process_whatsapp_inbound_message(
  p_waba_id text,
  p_phone_number_id text,
  p_provider_message_id text,
  p_provider_user_id text,
  p_phone_number text,
  p_contact_name text,
  p_received_at timestamptz,
  p_message_kind text,
  p_text_body text,
  p_requires_manual_review boolean,
  p_review_reason text,
  p_payload_sha256 text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  mapped_number_id uuid;
  mapped_company_id uuid;
  existing_digest text;
  existing_status text;
  existing_reason text;
  existing_customer_id uuid;
  existing_request_id uuid;
  linked_customer_id uuid;
  linked_status text;
  linked_reason text;
  matched_customer_count integer := 0;
  matched_customer_id uuid;
  new_customer_id uuid;
  new_request_id uuid;
  final_status text;
  final_reason text;
begin
  if p_waba_id is null or p_waba_id !~ '^[0-9]{5,32}$'
     or p_phone_number_id is null or p_phone_number_id !~ '^[0-9]{5,32}$'
     or p_provider_message_id is null or char_length(btrim(p_provider_message_id)) not between 1 and 256
     or p_provider_user_id is null or char_length(btrim(p_provider_user_id)) not between 1 and 128
     or p_provider_user_id !~ '^[A-Za-z0-9._:-]+$'
     or (p_phone_number is not null and p_phone_number !~ '^[0-9]{7,15}$')
     or (p_contact_name is not null and char_length(btrim(p_contact_name)) not between 1 and 256)
     or p_received_at is null
     or p_message_kind not in ('text', 'interactive', 'media', 'other')
     or p_requires_manual_review is null
     or (p_payload_sha256 is null or p_payload_sha256 !~ '^[0-9a-f]{64}$')
     or (p_review_reason is not null and p_review_reason not in (
       'ambiguous_phone', 'unsupported_message_type', 'missing_text', 'message_too_long'
     ))
     or (p_requires_manual_review and p_review_reason is null)
     or (not p_requires_manual_review and (
       p_review_reason is not null
       or p_message_kind not in ('text', 'interactive')
       or p_text_body is null
       or char_length(btrim(p_text_body)) not between 1 and 10000
     )) then
    raise exception 'Invalid WhatsApp inbound message' using errcode = '22023';
  end if;

  select id, company_id
    into mapped_number_id, mapped_company_id
  from public.whatsapp_business_numbers
  where waba_id = p_waba_id
    and phone_number_id = p_phone_number_id
    and status = 'active'
    and inbound_processing_enabled = true;

  if not found then
    raise exception 'whatsapp_inbound_business_number_unlinked' using errcode = 'P0001';
  end if;

  -- Only process a message already accepted into the encrypted event ledger.
  perform 1
  from public.whatsapp_webhook_events e
  where e.business_number_id = mapped_number_id
    and e.provider_message_id = p_provider_message_id
    and e.event_type = 'message.received'
    and e.event_timestamp = p_received_at
    and e.payload_sha256 = p_payload_sha256;

  if not found then
    raise exception 'whatsapp_inbound_event_not_found' using errcode = 'P0001';
  end if;

  -- Retries return the original result. A reused provider ID with another
  -- payload digest is a conflict, never a second request.
  select payload_sha256, processing_status, review_reason, customer_id, request_id
    into existing_digest, existing_status, existing_reason, existing_customer_id, existing_request_id
  from public.whatsapp_inbound_requests
  where business_number_id = mapped_number_id
    and provider_message_id = p_provider_message_id;

  if found then
    if existing_digest <> p_payload_sha256 then
      raise exception 'whatsapp_inbound_payload_conflict' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'status', existing_status,
      'review_reason', existing_reason,
      'customer_id', existing_customer_id,
      'request_id', existing_request_id,
      'duplicate', true
    );
  end if;

  -- Serialize retries for one sender before resolving or creating a customer.
  perform pg_advisory_xact_lock(hashtextextended(
    mapped_number_id::text || '|' || p_provider_user_id, 0
  ));

  -- A concurrent delivery may have completed while this transaction waited
  -- for the sender lock. Re-check the message idempotency ledger after locking.
  select payload_sha256, processing_status, review_reason, customer_id, request_id
    into existing_digest, existing_status, existing_reason, existing_customer_id, existing_request_id
  from public.whatsapp_inbound_requests
  where business_number_id = mapped_number_id
    and provider_message_id = p_provider_message_id;

  if found then
    if existing_digest <> p_payload_sha256 then
      raise exception 'whatsapp_inbound_payload_conflict' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'status', existing_status,
      'review_reason', existing_reason,
      'customer_id', existing_customer_id,
      'request_id', existing_request_id,
      'duplicate', true
    );
  end if;

  select customer_id, link_status, review_reason
    into linked_customer_id, linked_status, linked_reason
  from public.whatsapp_contact_links
  where business_number_id = mapped_number_id
    and provider_user_id = p_provider_user_id
  for update;

  if found and linked_status = 'needs_review' then
    final_status := 'needs_review';
    final_reason := linked_reason;
  elsif p_requires_manual_review then
    final_status := 'needs_review';
    final_reason := p_review_reason;
  else
    if linked_customer_id is not null then
      new_customer_id := linked_customer_id;
    else
      if p_phone_number is not null then
        -- Also serialize phone matching across multiple WhatsApp numbers
        -- belonging to the same company.
        perform pg_advisory_xact_lock(hashtextextended(
          mapped_company_id::text || '|phone|' || p_phone_number, 0
        ));

        select count(*)::integer, (array_agg(c.id order by c.created_at, c.id))[1]
          into matched_customer_count, matched_customer_id
        from public.customers c
        where c.company_id = mapped_company_id
          and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = p_phone_number;

        if matched_customer_count > 1 then
          final_status := 'needs_review';
          final_reason := 'ambiguous_phone';
          insert into public.whatsapp_contact_links (
            company_id, business_number_id, provider_user_id, link_status, review_reason
          ) values (
            mapped_company_id, mapped_number_id, p_provider_user_id, 'needs_review', 'ambiguous_phone'
          );
        elsif matched_customer_count = 1 then
          new_customer_id := matched_customer_id;
        else
          insert into public.customers (company_id, name, phone)
          values (
            mapped_company_id,
            coalesce(nullif(btrim(p_contact_name), ''), 'WhatsApp contact'),
            p_phone_number
          )
          returning id into new_customer_id;
        end if;
      else
        insert into public.customers (company_id, name)
        values (
          mapped_company_id,
          coalesce(nullif(btrim(p_contact_name), ''), 'WhatsApp contact')
        )
        returning id into new_customer_id;
      end if;

      if new_customer_id is not null then
        insert into public.whatsapp_contact_links (
          company_id, business_number_id, provider_user_id, customer_id, link_status
        ) values (
          mapped_company_id, mapped_number_id, p_provider_user_id, new_customer_id, 'linked'
        );
      end if;
    end if;

    if new_customer_id is not null then
      insert into public.service_requests (
        company_id, customer_id, service_type, description
      ) values (
        mapped_company_id, new_customer_id, 'WhatsApp', btrim(p_text_body)
      )
      returning id into new_request_id;
      final_status := 'created';
      final_reason := null;
    end if;
  end if;

  insert into public.whatsapp_inbound_requests (
    company_id, business_number_id, provider_message_id, payload_sha256,
    processing_status, review_reason, customer_id, request_id
  ) values (
    mapped_company_id, mapped_number_id, p_provider_message_id, p_payload_sha256,
    final_status, final_reason,
    case when final_status = 'created' then new_customer_id else null end,
    new_request_id
  );

  return jsonb_build_object(
    'status', final_status,
    'review_reason', final_reason,
    'customer_id', case when final_status = 'created' then new_customer_id else null end,
    'request_id', new_request_id,
    'duplicate', false
  );
end;
$function$;

revoke all on function public.process_whatsapp_inbound_message(
  text, text, text, text, text, text, timestamptz, text, text, boolean, text, text
) from public, anon, authenticated;
grant execute on function public.process_whatsapp_inbound_message(
  text, text, text, text, text, text, timestamptz, text, text, boolean, text, text
) to service_role;

comment on table public.whatsapp_contact_links is
  'Server-only mapping from a WhatsApp sender identity to a customer within one company and business number.';
comment on table public.whatsapp_inbound_requests is
  'Server-only idempotency and review ledger for converting encrypted WhatsApp inbound events into service requests.';
comment on function public.process_whatsapp_inbound_message(
  text, text, text, text, text, text, timestamptz, text, text, boolean, text, text
) is
  'Idempotently resolves a company-scoped WhatsApp contact and creates at most one service request per provider message. Ambiguous or unsupported messages are held for review.';
