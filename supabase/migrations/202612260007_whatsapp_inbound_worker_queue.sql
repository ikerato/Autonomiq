-- WhatsApp inbound processing queue and lease-based worker claims.
-- Local/CI first. Do not apply remotely without explicit authorization.

-- Business-owner approval is required before inbound messages can create CRM records.
alter table public.whatsapp_business_numbers
  add column if not exists inbound_processing_enabled boolean not null default false,
  add column if not exists inbound_processing_enabled_at timestamptz,
  add column if not exists inbound_processing_enabled_by uuid references auth.users(id) on delete set null;

alter table public.whatsapp_business_numbers
  add constraint whatsapp_business_number_inbound_approval_consistency check (
    (inbound_processing_enabled = false
      and inbound_processing_enabled_at is null
      and inbound_processing_enabled_by is null)
    or
    (inbound_processing_enabled = true
      and inbound_processing_enabled_at is not null
      and inbound_processing_enabled_by is not null)
  );

create or replace function public.set_whatsapp_inbound_processing_enabled(
  p_business_number_id uuid,
  p_enabled boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  updated_count integer;
begin
  if auth.uid() is null or p_business_number_id is null or p_enabled is null then
    raise exception 'WhatsApp inbound approval requires an authenticated company owner'
      using errcode = '42501';
  end if;

  update public.whatsapp_business_numbers n
  set inbound_processing_enabled = p_enabled,
      inbound_processing_enabled_at = case when p_enabled then now() else null end,
      inbound_processing_enabled_by = case when p_enabled then auth.uid() else null end,
      updated_at = now()
  from public.companies c
  where n.id = p_business_number_id
    and c.id = n.company_id
    and c.owner_id = auth.uid();

  get diagnostics updated_count = row_count;
  return updated_count = 1;
end;
$function$;

revoke all on function public.set_whatsapp_inbound_processing_enabled(uuid, boolean)
  from public, anon;
grant execute on function public.set_whatsapp_inbound_processing_enabled(uuid, boolean)
  to authenticated;


alter table public.whatsapp_webhook_events
  add column if not exists processing_status text not null default 'pending'
    check (processing_status in ('pending', 'processing', 'processed', 'dead_letter')),
  add column if not exists processing_attempts integer not null default 0
    check (processing_attempts between 0 and 8),
  add column if not exists processing_next_attempt_at timestamptz not null default now(),
  add column if not exists processing_lease_until timestamptz,
  add column if not exists processing_lease_token uuid,
  add column if not exists processing_completed_at timestamptz,
  add column if not exists processing_last_error_code text
    check (processing_last_error_code is null or processing_last_error_code in (
      'invalid_payload', 'processing_failed'
    ));

alter table public.whatsapp_webhook_events
  add constraint whatsapp_event_processing_state_consistency check (
    (processing_status = 'pending'
      and processing_lease_until is null and processing_lease_token is null
      and processing_completed_at is null)
    or
    (processing_status = 'processing'
      and processing_lease_until is not null and processing_lease_token is not null
      and processing_completed_at is null)
    or
    (processing_status = 'processed'
      and processing_lease_until is null and processing_lease_token is null
      and processing_completed_at is not null)
    or
    (processing_status = 'dead_letter'
      and processing_lease_until is null and processing_lease_token is null
      and processing_completed_at is not null)
  );

create index if not exists whatsapp_webhook_events_inbound_queue_idx
  on public.whatsapp_webhook_events (processing_next_attempt_at, received_at, id)
  where event_type = 'message.received'
    and processing_status in ('pending', 'processing');

create or replace function public.claim_whatsapp_inbound_events(
  p_limit integer default 10,
  p_lease_seconds integer default 300
)
returns table (
  event_id uuid,
  waba_id text,
  phone_number_id text,
  event_type text,
  provider_message_id text,
  event_timestamp timestamptz,
  payload_sha256 text,
  key_version text,
  nonce_base64 text,
  ciphertext_base64 text,
  lease_token uuid,
  processing_attempts integer
)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if p_limit is null or p_limit < 1 or p_limit > 20
     or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 600 then
    raise exception 'Invalid WhatsApp claim limits' using errcode = '22023';
  end if;

  return query
  with candidates as (
    select e.id
    from public.whatsapp_webhook_events e
    where e.event_type = 'message.received'
      and exists (
        select 1 from public.whatsapp_business_numbers enabled_number
        where enabled_number.id = e.business_number_id
          and enabled_number.status = 'active'
          and enabled_number.inbound_processing_enabled = true
      )
      and e.processing_attempts < 8
      and e.processing_next_attempt_at <= now()
      and (
        e.processing_status = 'pending'
        or (e.processing_status = 'processing' and e.processing_lease_until < now())
      )
    order by e.received_at, e.id
    for update skip locked
    limit p_limit
  ),
  claimed as (
    update public.whatsapp_webhook_events e
    set processing_status = 'processing',
        processing_attempts = e.processing_attempts + 1,
        processing_lease_until = now() + make_interval(secs => p_lease_seconds),
        processing_lease_token = gen_random_uuid(),
        processing_last_error_code = null
    from candidates c
    where e.id = c.id
    returning e.*
  )
  select c.id, n.waba_id, n.phone_number_id, c.event_type,
         c.provider_message_id, c.event_timestamp, c.payload_sha256,
         c.key_version, c.nonce_base64, c.ciphertext_base64,
         c.processing_lease_token, c.processing_attempts
  from claimed c
  join public.whatsapp_business_numbers n on n.id = c.business_number_id
  order by c.received_at, c.id;
end;
$function$;

create or replace function public.complete_whatsapp_inbound_event(
  p_event_id uuid,
  p_lease_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  updated_count integer;
begin
  if p_event_id is null or p_lease_token is null then
    raise exception 'Invalid WhatsApp completion token' using errcode = '22023';
  end if;

  update public.whatsapp_webhook_events
  set processing_status = 'processed',
      processing_lease_until = null,
      processing_lease_token = null,
      processing_completed_at = now(),
      processing_last_error_code = null
  where id = p_event_id
    and processing_status = 'processing'
    and processing_lease_token = p_lease_token;

  get diagnostics updated_count = row_count;
  return updated_count = 1;
end;
$function$;

create or replace function public.fail_whatsapp_inbound_event(
  p_event_id uuid,
  p_lease_token uuid,
  p_error_code text,
  p_retryable boolean default true
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  current_attempts integer;
  next_status text;
begin
  if p_event_id is null or p_lease_token is null
     or p_error_code not in ('invalid_payload', 'processing_failed')
     or p_retryable is null then
    raise exception 'Invalid WhatsApp failure outcome' using errcode = '22023';
  end if;

  select e.processing_attempts into current_attempts
  from public.whatsapp_webhook_events e
  where e.id = p_event_id
    and e.processing_status = 'processing'
    and e.processing_lease_token = p_lease_token
  for update;

  if not found then return 'lease_lost'; end if;

  next_status := case
    when not p_retryable or current_attempts >= 8 then 'dead_letter'
    else 'pending'
  end;

  update public.whatsapp_webhook_events
  set processing_status = next_status,
      processing_next_attempt_at = case
        when next_status = 'pending' then
          now() + make_interval(secs => least(3600, 15 * (2 ^ least(current_attempts - 1, 8))::integer))
        else processing_next_attempt_at
      end,
      processing_lease_until = null,
      processing_lease_token = null,
      processing_completed_at = case when next_status = 'dead_letter' then now() else null end,
      processing_last_error_code = p_error_code
  where id = p_event_id;

  return next_status;
end;
$function$;

revoke all on function public.claim_whatsapp_inbound_events(integer, integer)
  from public, anon, authenticated;
revoke all on function public.complete_whatsapp_inbound_event(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.fail_whatsapp_inbound_event(uuid, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.claim_whatsapp_inbound_events(integer, integer) to service_role;
grant execute on function public.complete_whatsapp_inbound_event(uuid, uuid) to service_role;
grant execute on function public.fail_whatsapp_inbound_event(uuid, uuid, text, boolean) to service_role;

comment on function public.claim_whatsapp_inbound_events(integer, integer) is
  'Claims a bounded batch of encrypted inbound WhatsApp messages with SKIP LOCKED leases for the server-only worker.';
comment on function public.complete_whatsapp_inbound_event(uuid, uuid) is
  'Completes only the current lease owner for an inbound WhatsApp event.';
comment on function public.fail_whatsapp_inbound_event(uuid, uuid, text, boolean) is
  'Releases a failed inbound WhatsApp event with exponential backoff or moves it to dead letter after permanent failure/eight attempts.';

-- Define the owner listing after the queue columns and related tables exist.
create or replace function public.list_whatsapp_business_numbers_for_owner(p_company_id uuid)
returns table (
  business_number_id uuid, phone_number_id text, number_status text,
  inbound_processing_enabled boolean, pending_count bigint,
  review_count bigint, processed_count bigint, created_at timestamptz
)
language sql security definer set search_path = public, pg_temp
as $function$
  select n.id, n.phone_number_id, n.status, n.inbound_processing_enabled,
    coalesce(events.pending_count, 0), coalesce(requests.review_count, 0),
    coalesce(requests.processed_count, 0), n.created_at
  from public.whatsapp_business_numbers n
  join public.companies c on c.id = n.company_id
  left join lateral (
    select count(*)::bigint as pending_count
    from public.whatsapp_webhook_events e
    where e.business_number_id = n.id and e.event_type = 'message.received'
      and e.processing_status in ('pending', 'processing')
  ) events on true
  left join lateral (
    select count(*) filter (where r.processing_status = 'needs_review')::bigint as review_count,
      count(*) filter (where r.processing_status = 'created')::bigint as processed_count
    from public.whatsapp_inbound_requests r where r.business_number_id = n.id
  ) requests on true
  where p_company_id is not null and c.id = p_company_id and c.owner_id = auth.uid()
  order by n.created_at desc, n.id;
$function$;

revoke all on function public.list_whatsapp_business_numbers_for_owner(uuid) from public, anon;
grant execute on function public.list_whatsapp_business_numbers_for_owner(uuid) to authenticated;
comment on function public.list_whatsapp_business_numbers_for_owner(uuid) is
  'Returns WhatsApp number identifiers and aggregate counts only to the authenticated owner. Never returns message contents or customer data.';
