-- Distinguish an uncertain remote outcome from a confirmed provider rejection.
-- Recovery remains owner-initiated: this migration does not schedule retries or call Google.
alter table public.google_calendar_event_sync
  drop constraint if exists google_calendar_event_sync_sync_status_check;
alter table public.google_calendar_event_sync
  add constraint google_calendar_event_sync_sync_status_check
  check (sync_status in ('synced','deleted','stale','error','reauthorization_required','reconciliation_required'));

create or replace function public.record_google_calendar_event_sync(
  p_appointment_id uuid, p_company_id uuid, p_owner_id uuid, p_calendar_id text,
  p_google_event_id text, p_sync_status text, p_error_code text default null
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  if p_appointment_id is null or p_company_id is null or p_owner_id is null or
     p_calendar_id is null or char_length(p_calendar_id) not between 1 and 512 or
     p_google_event_id is null or char_length(p_google_event_id) < 5 or char_length(p_google_event_id) > 1024 or p_google_event_id !~ '^[0-9a-v]+$' or
     p_sync_status not in ('synced','deleted','stale','error','reauthorization_required','reconciliation_required') or
     (p_error_code is not null and p_error_code not in
       ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')) then
    raise exception 'Invalid Google Calendar event sync record' using errcode='22023';
  end if;
  if not exists (
    select 1 from public.companies c
    join public.appointments a on a.company_id=c.id
    where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
  ) then
    raise exception 'Google Calendar appointment owner/company mismatch' using errcode='42501';
  end if;
  insert into public.google_calendar_event_sync(
    appointment_id,company_id,owner_id,calendar_id,google_event_id,sync_status,
    last_synced_at,last_error_code,updated_at
  ) values (
    p_appointment_id,p_company_id,p_owner_id,p_calendar_id,p_google_event_id,p_sync_status,
    case when p_sync_status in ('synced','deleted') then now() else null end,
    p_error_code,now()
  )
  on conflict (appointment_id,company_id) do update set
    owner_id=excluded.owner_id, calendar_id=excluded.calendar_id,
    google_event_id=excluded.google_event_id, sync_status=excluded.sync_status,
    last_synced_at=case
      when excluded.sync_status in ('synced','deleted') then now()
      else public.google_calendar_event_sync.last_synced_at end,
    last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.list_google_calendar_sync_recovery(
  p_company_id uuid, p_owner_id uuid, p_limit integer default 50
) returns table (
  appointment_id uuid,
  appointment_title text,
  appointment_date timestamptz,
  sync_status text,
  last_error_code text,
  last_synced_at timestamptz,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp
as $function$
begin
  if p_company_id is null or p_owner_id is null or p_limit is null or p_limit < 1 or p_limit > 100 or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Invalid Google Calendar recovery scope' using errcode='42501';
  end if;
  return query
    select s.appointment_id, a.title, a.appointment_date, s.sync_status,
           s.last_error_code, s.last_synced_at, s.updated_at
      from public.google_calendar_event_sync s
      join public.appointments a
        on a.id=s.appointment_id and a.company_id=s.company_id
     where s.company_id=p_company_id and s.owner_id=p_owner_id
       and s.sync_status in ('stale','error','reauthorization_required','reconciliation_required')
     order by s.updated_at asc
     limit p_limit;
end;
$function$;
revoke all on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) to service_role;
) or
     p_sync_status not in ('synced','deleted','stale','error','reauthorization_required','reconciliation_required') or
     (p_error_code is not null and p_error_code not in
       ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')) then
    raise exception 'Invalid Google Calendar event sync record' using errcode='22023';
  end if;
  if not exists (
    select 1 from public.companies c
    join public.appointments a on a.company_id=c.id
    where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
  ) then
    raise exception 'Google Calendar appointment owner/company mismatch' using errcode='42501';
  end if;
  insert into public.google_calendar_event_sync(
    appointment_id,company_id,owner_id,calendar_id,google_event_id,sync_status,
    last_synced_at,last_error_code,updated_at
  ) values (
    p_appointment_id,p_company_id,p_owner_id,p_calendar_id,p_google_event_id,p_sync_status,
    case when p_sync_status in ('synced','deleted') then now() else null end,
    p_error_code,now()
  )
  on conflict (appointment_id,company_id) do update set
    owner_id=excluded.owner_id, calendar_id=excluded.calendar_id,
    google_event_id=excluded.google_event_id, sync_status=excluded.sync_status,
    last_synced_at=case
      when excluded.sync_status in ('synced','deleted') then now()
      else public.google_calendar_event_sync.last_synced_at end,
    last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.list_google_calendar_sync_recovery(
  p_company_id uuid, p_owner_id uuid, p_limit integer default 50
) returns table (
  appointment_id uuid,
  appointment_title text,
  appointment_date timestamptz,
  sync_status text,
  last_error_code text,
  last_synced_at timestamptz,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp
as $function$
begin
  if p_company_id is null or p_owner_id is null or p_limit is null or p_limit < 1 or p_limit > 100 or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Invalid Google Calendar recovery scope' using errcode='42501';
  end if;
  return query
    select s.appointment_id, a.title, a.appointment_date, s.sync_status,
           s.last_error_code, s.last_synced_at, s.updated_at
      from public.google_calendar_event_sync s
      join public.appointments a
        on a.id=s.appointment_id and a.company_id=s.company_id
     where s.company_id=p_company_id and s.owner_id=p_owner_id
       and s.sync_status in ('stale','error','reauthorization_required','reconciliation_required')
     order by s.updated_at asc
     limit p_limit;
end;
$function$;
revoke all on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) to service_role;
) or
     p_sync_status not in ('synced','deleted','stale','error','reauthorization_required','reconciliation_required') or
     (p_error_code is not null and p_error_code not in
       ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')) then
    raise exception 'Invalid Google Calendar event sync record' using errcode='22023';
  end if;
  if not exists (
    select 1 from public.companies c
    join public.appointments a on a.company_id=c.id
    where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
  ) then
    raise exception 'Google Calendar appointment owner/company mismatch' using errcode='42501';
  end if;
  insert into public.google_calendar_event_sync(
    appointment_id,company_id,owner_id,calendar_id,google_event_id,sync_status,
    last_synced_at,last_error_code,updated_at
  ) values (
    p_appointment_id,p_company_id,p_owner_id,p_calendar_id,p_google_event_id,p_sync_status,
    case when p_sync_status in ('synced','deleted') then now() else null end,
    p_error_code,now()
  )
  on conflict (appointment_id,company_id) do update set
    owner_id=excluded.owner_id, calendar_id=excluded.calendar_id,
    google_event_id=excluded.google_event_id, sync_status=excluded.sync_status,
    last_synced_at=case
      when excluded.sync_status in ('synced','deleted') then now()
      else public.google_calendar_event_sync.last_synced_at end,
    last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.list_google_calendar_sync_recovery(
  p_company_id uuid, p_owner_id uuid, p_limit integer default 50
) returns table (
  appointment_id uuid,
  appointment_title text,
  appointment_date timestamptz,
  sync_status text,
  last_error_code text,
  last_synced_at timestamptz,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp
as $function$
begin
  if p_company_id is null or p_owner_id is null or p_limit is null or p_limit < 1 or p_limit > 100 or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Invalid Google Calendar recovery scope' using errcode='42501';
  end if;
  return query
    select s.appointment_id, a.title, a.appointment_date, s.sync_status,
           s.last_error_code, s.last_synced_at, s.updated_at
      from public.google_calendar_event_sync s
      join public.appointments a
        on a.id=s.appointment_id and a.company_id=s.company_id
     where s.company_id=p_company_id and s.owner_id=p_owner_id
       and s.sync_status in ('stale','error','reauthorization_required','reconciliation_required')
     order by s.updated_at asc
     limit p_limit;
end;
$function$;
revoke all on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) to service_role;
) or
     p_sync_status not in ('synced','deleted','stale','error','reauthorization_required','reconciliation_required') or
     (p_error_code is not null and p_error_code not in
       ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')) then
    raise exception 'Invalid Google Calendar event sync record' using errcode='22023';
  end if;
  if not exists (
    select 1 from public.companies c
    join public.appointments a on a.company_id=c.id
    where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
  ) then
    raise exception 'Google Calendar appointment owner/company mismatch' using errcode='42501';
  end if;
  insert into public.google_calendar_event_sync(
    appointment_id,company_id,owner_id,calendar_id,google_event_id,sync_status,
    last_synced_at,last_error_code,updated_at
  ) values (
    p_appointment_id,p_company_id,p_owner_id,p_calendar_id,p_google_event_id,p_sync_status,
    case when p_sync_status in ('synced','deleted') then now() else null end,
    p_error_code,now()
  )
  on conflict (appointment_id,company_id) do update set
    owner_id=excluded.owner_id, calendar_id=excluded.calendar_id,
    google_event_id=excluded.google_event_id, sync_status=excluded.sync_status,
    last_synced_at=case
      when excluded.sync_status in ('synced','deleted') then now()
      else public.google_calendar_event_sync.last_synced_at end,
    last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.list_google_calendar_sync_recovery(
  p_company_id uuid, p_owner_id uuid, p_limit integer default 50
) returns table (
  appointment_id uuid,
  appointment_title text,
  appointment_date timestamptz,
  sync_status text,
  last_error_code text,
  last_synced_at timestamptz,
  updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, pg_temp
as $function$
begin
  if p_company_id is null or p_owner_id is null or p_limit is null or p_limit < 1 or p_limit > 100 or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Invalid Google Calendar recovery scope' using errcode='42501';
  end if;
  return query
    select s.appointment_id, a.title, a.appointment_date, s.sync_status,
           s.last_error_code, s.last_synced_at, s.updated_at
      from public.google_calendar_event_sync s
      join public.appointments a
        on a.id=s.appointment_id and a.company_id=s.company_id
     where s.company_id=p_company_id and s.owner_id=p_owner_id
       and s.sync_status in ('stale','error','reauthorization_required','reconciliation_required')
     order by s.updated_at asc
     limit p_limit;
end;
$function$;
revoke all on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.list_google_calendar_sync_recovery(uuid,uuid,integer) to service_role;
