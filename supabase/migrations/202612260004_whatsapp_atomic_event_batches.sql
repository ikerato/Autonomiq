-- Store one complete Meta webhook delivery in a single database transaction.
-- A failure or unlinked account rolls back every event in the delivery.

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
  end loop;

  return jsonb_build_object('stored', inserted_count, 'duplicates', duplicate_count);
end;
$function$;

revoke all on function public.record_whatsapp_webhook_event_batch(jsonb)
  from public, anon, authenticated;
grant execute on function public.record_whatsapp_webhook_event_batch(jsonb)
  to service_role;

comment on function public.record_whatsapp_webhook_event_batch(jsonb) is
  'Atomically records every encrypted event in one WhatsApp webhook delivery; any failure rolls back the full batch.';
