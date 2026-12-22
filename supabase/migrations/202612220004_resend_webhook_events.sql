-- Resend webhook event ledger. Apply only to AUTONOMIQ-TEST after review.
-- The temporary recipient value is cleared as soon as the event is reconciled.
-- No raw webhook body or message content is retained.

alter table public.email_outbox
  add column if not exists delivery_status text not null default 'unknown'
    check (delivery_status in ('unknown', 'delayed', 'sent', 'delivered', 'bounced', 'complained'));

create table if not exists public.resend_webhook_events (
  svix_id text primary key check (char_length(btrim(svix_id)) between 1 and 200),
  event_type text not null check (event_type in (
    'email.sent', 'email.delivered', 'email.delivery_delayed',
    'email.bounced', 'email.complained'
  )),
  provider_email_id text not null check (char_length(btrim(provider_email_id)) between 1 and 200),
  body_sha256 text not null check (body_sha256 ~ '^[0-9a-f]{64}  outbox_id uuid not null,
  event_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'applied', 'ignored')),
  processing_reason text,
  recipient_email text
);

create index if not exists resend_webhook_events_pending_idx
  on public.resend_webhook_events (outbox_id, received_at)
  where processing_status = 'pending';

alter table public.resend_webhook_events enable row level security;
revoke all on table public.resend_webhook_events from public, anon, authenticated;
grant all on table public.resend_webhook_events to service_role;
revoke all on table public.email_outbox from public, anon;
grant all on table public.email_outbox to service_role;

create or replace function public.apply_resend_delivery_state(
  p_email_id uuid,
  p_event_type text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  update public.email_outbox eo
  set delivery_status = case
    when p_event_type = 'email.complained' then 'complained'
    when p_event_type = 'email.bounced' and eo.delivery_status <> 'complained' then 'bounced'
    when p_event_type = 'email.delivered'
      and eo.delivery_status not in ('bounced', 'complained') then 'delivered'
    when p_event_type = 'email.sent'
      and eo.delivery_status in ('unknown', 'delayed') then 'sent'
    when p_event_type = 'email.delivery_delayed'
      and eo.delivery_status = 'unknown' then 'delayed'
    else eo.delivery_status
  end,
  updated_at = now()
  where eo.id = p_email_id;
end;
$function$;

create or replace function public.record_resend_webhook_event(
  p_svix_id text,
  p_event_type text,
  p_provider_email_id text,
  p_body_sha256 text,
  p_outbox_id uuid,
  p_recipient_email text,
  p_event_created_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  inserted_id text;
  existing_hash text;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
begin
  if p_svix_id is null or char_length(btrim(p_svix_id)) not between 1 and 200
     or p_event_type not in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained')
     or p_provider_email_id is null or char_length(btrim(p_provider_email_id)) not between 1 and 200
     or p_body_sha256 is null or p_body_sha256 !~ '^[0-9a-f]{64}     or p_recipient_email is null or position('@' in p_recipient_email) < 2
     or p_event_created_at is null then
    raise exception 'Invalid Resend event' using errcode = '22023';
  end if;

  insert into public.resend_webhook_events (
    svix_id, event_type, provider_email_id, body_sha256, outbox_id, event_created_at, recipient_email
  ) values (
    p_svix_id, p_event_type, p_provider_email_id, p_body_sha256, p_outbox_id, p_event_created_at, lower(btrim(p_recipient_email))
  )
  on conflict (svix_id) do nothing
  returning svix_id into inserted_id;

  if inserted_id is null then
    select body_sha256 into existing_hash
      from public.resend_webhook_events where svix_id = p_svix_id;
    if existing_hash is distinct from p_body_sha256 then
      raise exception 'Conflicting payload for existing Svix ID' using errcode = '23505';
    end if;
    return 'duplicate';
  end if;

  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_outbox_id
  for update of eo;

  if not found then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'outbox_not_found', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  if outbox_status = 'sending' and stored_provider_id is null then
    return 'pending';
  end if;

  if stored_provider_id is distinct from p_provider_email_id
     or customer_email is distinct from lower(btrim(p_recipient_email))
     or outbox_status <> 'sent' then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  perform public.apply_resend_delivery_state(p_outbox_id, p_event_type);
  update public.resend_webhook_events
    set processing_status = 'applied', processing_reason = null, recipient_email = null
    where svix_id = p_svix_id;
  return 'applied';
end;
$function$;

create or replace function public.reconcile_pending_resend_events(p_email_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  pending record;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
  applied_count integer := 0;
begin
  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_email_id
  for update of eo;

  if not found or outbox_status <> 'sent' or stored_provider_id is null then
    return 0;
  end if;

  for pending in
    select * from public.resend_webhook_events
    where outbox_id = p_email_id and processing_status = 'pending'
    order by event_created_at, received_at
    for update
  loop
    if pending.provider_email_id = stored_provider_id
       and pending.recipient_email = customer_email then
      perform public.apply_resend_delivery_state(p_email_id, pending.event_type);
      update public.resend_webhook_events
        set processing_status = 'applied', processing_reason = null, recipient_email = null
        where svix_id = pending.svix_id;
      applied_count := applied_count + 1;
    else
      update public.resend_webhook_events
        set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
        where svix_id = pending.svix_id;
    end if;
  end loop;

  return applied_count;
end;
$function$;

revoke all on function public.apply_resend_delivery_state(uuid, text) from public, anon, authenticated;
revoke all on function public.record_resend_webhook_event(text, text, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.reconcile_pending_resend_events(uuid) from public, anon, authenticated;
grant execute on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.reconcile_pending_resend_events(uuid) to service_role;

comment on table public.resend_webhook_events is
  'Deduplicated Resend delivery event ledger. Temporary recipient_email is cleared after reconciliation; raw payloads are never stored.';
),
  outbox_id uuid not null,
  event_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'applied', 'ignored')),
  processing_reason text,
  recipient_email text
);

create index if not exists resend_webhook_events_pending_idx
  on public.resend_webhook_events (outbox_id, received_at)
  where processing_status = 'pending';

alter table public.resend_webhook_events enable row level security;
revoke all on table public.resend_webhook_events from public, anon, authenticated;
grant all on table public.resend_webhook_events to service_role;
revoke all on table public.email_outbox from public, anon;
grant all on table public.email_outbox to service_role;

create or replace function public.apply_resend_delivery_state(
  p_email_id uuid,
  p_event_type text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  update public.email_outbox eo
  set delivery_status = case
    when p_event_type = 'email.complained' then 'complained'
    when p_event_type = 'email.bounced' and eo.delivery_status <> 'complained' then 'bounced'
    when p_event_type = 'email.delivered'
      and eo.delivery_status not in ('bounced', 'complained') then 'delivered'
    when p_event_type = 'email.sent'
      and eo.delivery_status in ('unknown', 'delayed') then 'sent'
    when p_event_type = 'email.delivery_delayed'
      and eo.delivery_status = 'unknown' then 'delayed'
    else eo.delivery_status
  end,
  updated_at = now()
  where eo.id = p_email_id;
end;
$function$;

create or replace function public.record_resend_webhook_event(
  p_svix_id text,
  p_event_type text,
  p_provider_email_id text,
  p_outbox_id uuid,
  p_recipient_email text,
  p_event_created_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  inserted_id text;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
begin
  if p_svix_id is null or char_length(btrim(p_svix_id)) not between 1 and 200
     or p_event_type not in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained')
     or p_provider_email_id is null or char_length(btrim(p_provider_email_id)) not between 1 and 200
     or p_outbox_id is null
     or p_recipient_email is null or position('@' in p_recipient_email) < 2
     or p_event_created_at is null then
    raise exception 'Invalid Resend event' using errcode = '22023';
  end if;

  insert into public.resend_webhook_events (
    svix_id, event_type, provider_email_id, outbox_id, event_created_at, recipient_email
  ) values (
    p_svix_id, p_event_type, p_provider_email_id, p_outbox_id, p_event_created_at, lower(btrim(p_recipient_email))
  )
  on conflict (svix_id) do nothing
  returning svix_id into inserted_id;

  if inserted_id is null then
    return 'duplicate';
  end if;

  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_outbox_id
  for update of eo;

  if not found then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'outbox_not_found', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  if outbox_status = 'sending' and stored_provider_id is null then
    return 'pending';
  end if;

  if stored_provider_id is distinct from p_provider_email_id
     or customer_email is distinct from lower(btrim(p_recipient_email))
     or outbox_status <> 'sent' then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  perform public.apply_resend_delivery_state(p_outbox_id, p_event_type);
  update public.resend_webhook_events
    set processing_status = 'applied', processing_reason = null, recipient_email = null
    where svix_id = p_svix_id;
  return 'applied';
end;
$function$;

create or replace function public.reconcile_pending_resend_events(p_email_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  pending record;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
  applied_count integer := 0;
begin
  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_email_id
  for update of eo;

  if not found or outbox_status <> 'sent' or stored_provider_id is null then
    return 0;
  end if;

  for pending in
    select * from public.resend_webhook_events
    where outbox_id = p_email_id and processing_status = 'pending'
    order by event_created_at, received_at
    for update
  loop
    if pending.provider_email_id = stored_provider_id
       and pending.recipient_email = customer_email then
      perform public.apply_resend_delivery_state(p_email_id, pending.event_type);
      update public.resend_webhook_events
        set processing_status = 'applied', processing_reason = null, recipient_email = null
        where svix_id = pending.svix_id;
      applied_count := applied_count + 1;
    else
      update public.resend_webhook_events
        set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
        where svix_id = pending.svix_id;
    end if;
  end loop;

  return applied_count;
end;
$function$;

revoke all on function public.apply_resend_delivery_state(uuid, text) from public, anon, authenticated;
revoke all on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.reconcile_pending_resend_events(uuid) from public, anon, authenticated;
grant execute on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.reconcile_pending_resend_events(uuid) to service_role;

comment on table public.resend_webhook_events is
  'Deduplicated Resend delivery event ledger. Temporary recipient_email is cleared after reconciliation; raw payloads are never stored.';

     or p_outbox_id is null
     or p_recipient_email is null or position('@' in p_recipient_email) < 2
     or p_event_created_at is null then
    raise exception 'Invalid Resend event' using errcode = '22023';
  end if;

  insert into public.resend_webhook_events (
    svix_id, event_type, provider_email_id, outbox_id, event_created_at, recipient_email
  ) values (
    p_svix_id, p_event_type, p_provider_email_id, p_outbox_id, p_event_created_at, lower(btrim(p_recipient_email))
  )
  on conflict (svix_id) do nothing
  returning svix_id into inserted_id;

  if inserted_id is null then
    return 'duplicate';
  end if;

  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_outbox_id
  for update of eo;

  if not found then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'outbox_not_found', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  if outbox_status = 'sending' and stored_provider_id is null then
    return 'pending';
  end if;

  if stored_provider_id is distinct from p_provider_email_id
     or customer_email is distinct from lower(btrim(p_recipient_email))
     or outbox_status <> 'sent' then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  perform public.apply_resend_delivery_state(p_outbox_id, p_event_type);
  update public.resend_webhook_events
    set processing_status = 'applied', processing_reason = null, recipient_email = null
    where svix_id = p_svix_id;
  return 'applied';
end;
$function$;

create or replace function public.reconcile_pending_resend_events(p_email_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  pending record;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
  applied_count integer := 0;
begin
  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_email_id
  for update of eo;

  if not found or outbox_status <> 'sent' or stored_provider_id is null then
    return 0;
  end if;

  for pending in
    select * from public.resend_webhook_events
    where outbox_id = p_email_id and processing_status = 'pending'
    order by event_created_at, received_at
    for update
  loop
    if pending.provider_email_id = stored_provider_id
       and pending.recipient_email = customer_email then
      perform public.apply_resend_delivery_state(p_email_id, pending.event_type);
      update public.resend_webhook_events
        set processing_status = 'applied', processing_reason = null, recipient_email = null
        where svix_id = pending.svix_id;
      applied_count := applied_count + 1;
    else
      update public.resend_webhook_events
        set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
        where svix_id = pending.svix_id;
    end if;
  end loop;

  return applied_count;
end;
$function$;

revoke all on function public.apply_resend_delivery_state(uuid, text) from public, anon, authenticated;
revoke all on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.reconcile_pending_resend_events(uuid) from public, anon, authenticated;
grant execute on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.reconcile_pending_resend_events(uuid) to service_role;

comment on table public.resend_webhook_events is
  'Deduplicated Resend delivery event ledger. Temporary recipient_email is cleared after reconciliation; raw payloads are never stored.';
),
  outbox_id uuid not null,
  event_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  processing_status text not null default 'pending'
    check (processing_status in ('pending', 'applied', 'ignored')),
  processing_reason text,
  recipient_email text
);

create index if not exists resend_webhook_events_pending_idx
  on public.resend_webhook_events (outbox_id, received_at)
  where processing_status = 'pending';

alter table public.resend_webhook_events enable row level security;
revoke all on table public.resend_webhook_events from public, anon, authenticated;
grant all on table public.resend_webhook_events to service_role;
revoke all on table public.email_outbox from public, anon;
grant all on table public.email_outbox to service_role;

create or replace function public.apply_resend_delivery_state(
  p_email_id uuid,
  p_event_type text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  update public.email_outbox eo
  set delivery_status = case
    when p_event_type = 'email.complained' then 'complained'
    when p_event_type = 'email.bounced' and eo.delivery_status <> 'complained' then 'bounced'
    when p_event_type = 'email.delivered'
      and eo.delivery_status not in ('bounced', 'complained') then 'delivered'
    when p_event_type = 'email.sent'
      and eo.delivery_status in ('unknown', 'delayed') then 'sent'
    when p_event_type = 'email.delivery_delayed'
      and eo.delivery_status = 'unknown' then 'delayed'
    else eo.delivery_status
  end,
  updated_at = now()
  where eo.id = p_email_id;
end;
$function$;

create or replace function public.record_resend_webhook_event(
  p_svix_id text,
  p_event_type text,
  p_provider_email_id text,
  p_outbox_id uuid,
  p_recipient_email text,
  p_event_created_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  inserted_id text;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
begin
  if p_svix_id is null or char_length(btrim(p_svix_id)) not between 1 and 200
     or p_event_type not in ('email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained')
     or p_provider_email_id is null or char_length(btrim(p_provider_email_id)) not between 1 and 200
     or p_outbox_id is null
     or p_recipient_email is null or position('@' in p_recipient_email) < 2
     or p_event_created_at is null then
    raise exception 'Invalid Resend event' using errcode = '22023';
  end if;

  insert into public.resend_webhook_events (
    svix_id, event_type, provider_email_id, outbox_id, event_created_at, recipient_email
  ) values (
    p_svix_id, p_event_type, p_provider_email_id, p_outbox_id, p_event_created_at, lower(btrim(p_recipient_email))
  )
  on conflict (svix_id) do nothing
  returning svix_id into inserted_id;

  if inserted_id is null then
    return 'duplicate';
  end if;

  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_outbox_id
  for update of eo;

  if not found then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'outbox_not_found', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  if outbox_status = 'sending' and stored_provider_id is null then
    return 'pending';
  end if;

  if stored_provider_id is distinct from p_provider_email_id
     or customer_email is distinct from lower(btrim(p_recipient_email))
     or outbox_status <> 'sent' then
    update public.resend_webhook_events
      set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
      where svix_id = p_svix_id;
    return 'ignored';
  end if;

  perform public.apply_resend_delivery_state(p_outbox_id, p_event_type);
  update public.resend_webhook_events
    set processing_status = 'applied', processing_reason = null, recipient_email = null
    where svix_id = p_svix_id;
  return 'applied';
end;
$function$;

create or replace function public.reconcile_pending_resend_events(p_email_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  pending record;
  outbox_status text;
  stored_provider_id text;
  customer_email text;
  applied_count integer := 0;
begin
  select eo.status, eo.provider_message_id, lower(btrim(cu.email))
    into outbox_status, stored_provider_id, customer_email
  from public.email_outbox eo
  join public.customers cu on cu.id = eo.customer_id and cu.company_id = eo.company_id
  where eo.id = p_email_id
  for update of eo;

  if not found or outbox_status <> 'sent' or stored_provider_id is null then
    return 0;
  end if;

  for pending in
    select * from public.resend_webhook_events
    where outbox_id = p_email_id and processing_status = 'pending'
    order by event_created_at, received_at
    for update
  loop
    if pending.provider_email_id = stored_provider_id
       and pending.recipient_email = customer_email then
      perform public.apply_resend_delivery_state(p_email_id, pending.event_type);
      update public.resend_webhook_events
        set processing_status = 'applied', processing_reason = null, recipient_email = null
        where svix_id = pending.svix_id;
      applied_count := applied_count + 1;
    else
      update public.resend_webhook_events
        set processing_status = 'ignored', processing_reason = 'correlation_mismatch', recipient_email = null
        where svix_id = pending.svix_id;
    end if;
  end loop;

  return applied_count;
end;
$function$;

revoke all on function public.apply_resend_delivery_state(uuid, text) from public, anon, authenticated;
revoke all on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.reconcile_pending_resend_events(uuid) from public, anon, authenticated;
grant execute on function public.record_resend_webhook_event(text, text, text, uuid, text, timestamptz) to service_role;
grant execute on function public.reconcile_pending_resend_events(uuid) to service_role;

comment on table public.resend_webhook_events is
  'Deduplicated Resend delivery event ledger. Temporary recipient_email is cleared after reconciliation; raw payloads are never stored.';
