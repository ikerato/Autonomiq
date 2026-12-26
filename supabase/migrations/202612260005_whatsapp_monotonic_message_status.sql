-- Maintain a privacy-minimized, monotonic projection of outbound WhatsApp message status.
-- Status events remain the source of truth in the encrypted event ledger.
-- This projection stores no recipient identifiers or message content.

create table if not exists public.whatsapp_outbound_message_status (
  business_number_id uuid not null,
  company_id uuid not null,
  provider_message_id text not null
    check (char_length(btrim(provider_message_id)) between 1 and 256),
  status text not null check (status in ('sent', 'failed', 'delivered', 'read')),
  status_rank smallint not null check (status_rank between 1 and 4),
  status_timestamp timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_number_id, provider_message_id),
  constraint whatsapp_outbound_status_number_company_fkey
    foreign key (business_number_id, company_id)
    references public.whatsapp_business_numbers(id, company_id) on delete restrict,
  constraint whatsapp_outbound_status_rank_consistency check (
    (status = 'sent' and status_rank = 1)
    or (status = 'failed' and status_rank = 2)
    or (status = 'delivered' and status_rank = 3)
    or (status = 'read' and status_rank = 4)
  )
);

create index if not exists whatsapp_outbound_status_company_updated_idx
  on public.whatsapp_outbound_message_status (company_id, updated_at desc);

alter table public.whatsapp_outbound_message_status enable row level security;
revoke all on table public.whatsapp_outbound_message_status from public, anon, authenticated;
grant all on table public.whatsapp_outbound_message_status to service_role;

create or replace function public.record_whatsapp_webhook_event_batch(p_events jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  item jsonb;
  outcome text;
  inserted_count integer := 0;
  duplicate_count integer := 0;
  mapped_number_id uuid;
  mapped_company_id uuid;
  incoming_status text;
  incoming_rank smallint;
begin
  if p_events is null
     or jsonb_typeof(p_events) <> 'array'
     or jsonb_array_length(p_events) < 1
     or jsonb_array_length(p_events) > 1000 then
    raise exception 'Invalid WhatsApp event batch' using errcode = '22023';
  end if;

  for item in select value from jsonb_array_elements(p_events)
  loop
    if jsonb_typeof(item) <> 'object' then
      raise exception 'Invalid WhatsApp event item' using errcode = '22023';
    end if;

    outcome := public.record_whatsapp_webhook_event(
      item->>'waba_id',
      item->>'phone_number_id',
      item->>'event_key',
      item->>'event_type',
      item->>'provider_message_id',
      (item->>'event_timestamp')::timestamptz,
      item->>'payload_sha256',
      item->>'key_version',
      item->>'nonce_base64',
      item->>'ciphertext_base64'
    );

    if outcome = 'unlinked' then
      raise exception 'whatsapp_event_account_unlinked' using errcode = 'P0001';
    elsif outcome = 'inserted' then
      inserted_count := inserted_count + 1;
    elsif outcome = 'duplicate' then
      duplicate_count := duplicate_count + 1;
    else
      raise exception 'whatsapp_event_batch_persistence_failed' using errcode = 'P0001';
    end if;

    -- Keep only the latest known delivery state. Rank, not arrival order,
    -- prevents delayed provider notifications from moving a message backwards.
    if item->>'event_type' like 'message.status.%' then
      incoming_status := split_part(item->>'event_type', '.', 3);
      incoming_rank := case incoming_status
        when 'sent' then 1
        when 'failed' then 2
        when 'delivered' then 3
        when 'read' then 4
        else null
      end;

      if incoming_rank is null then
        raise exception 'Invalid WhatsApp message status' using errcode = '22023';
      end if;

      select id, company_id
        into mapped_number_id, mapped_company_id
      from public.whatsapp_business_numbers
      where waba_id = item->>'waba_id'
        and phone_number_id = item->>'phone_number_id'
        and status = 'active';

      if not found then
        raise exception 'whatsapp_event_account_unlinked' using errcode = 'P0001';
      end if;

      insert into public.whatsapp_outbound_message_status (
        business_number_id, company_id, provider_message_id,
        status, status_rank, status_timestamp
      ) values (
        mapped_number_id, mapped_company_id, item->>'provider_message_id',
        incoming_status, incoming_rank, (item->>'event_timestamp')::timestamptz
      )
      on conflict (business_number_id, provider_message_id) do update
      set status = case
            when excluded.status_rank > public.whatsapp_outbound_message_status.status_rank
              then excluded.status
            else public.whatsapp_outbound_message_status.status
          end,
          status_rank = greatest(
            public.whatsapp_outbound_message_status.status_rank,
            excluded.status_rank
          ),
          status_timestamp = case
            when excluded.status_rank > public.whatsapp_outbound_message_status.status_rank
              then excluded.status_timestamp
            when excluded.status_rank = public.whatsapp_outbound_message_status.status_rank
              then greatest(public.whatsapp_outbound_message_status.status_timestamp, excluded.status_timestamp)
            else public.whatsapp_outbound_message_status.status_timestamp
          end,
          updated_at = now()
      where excluded.status_rank > public.whatsapp_outbound_message_status.status_rank
         or (excluded.status_rank = public.whatsapp_outbound_message_status.status_rank
             and excluded.status_timestamp > public.whatsapp_outbound_message_status.status_timestamp);
    end if;
  end loop;

  return jsonb_build_object('stored', inserted_count, 'duplicates', duplicate_count);
end;
$function$;

revoke all on function public.record_whatsapp_webhook_event_batch(jsonb)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_webhook_event_batch(jsonb)
  to service_role;

comment on table public.whatsapp_outbound_message_status is
  'Privacy-minimized current status projection for outbound WhatsApp messages. Delayed statuses cannot reduce the stored status rank; encrypted webhook events remain the audit source of truth.';
comment on column public.whatsapp_outbound_message_status.status_rank is
  'Monotonic order: sent=1, failed=2, delivered=3, read=4.';
