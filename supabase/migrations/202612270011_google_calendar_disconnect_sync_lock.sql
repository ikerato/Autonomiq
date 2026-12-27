-- Serialize Google Calendar disconnection against appointment syncs.
-- A disconnecting credential blocks new syncs; existing leases must drain first.
alter table public.google_calendar_credentials
  add column if not exists disconnect_previous_status text;

alter table public.google_calendar_credentials
  drop constraint if exists google_calendar_credentials_connection_status_check;
alter table public.google_calendar_credentials
  add constraint google_calendar_credentials_connection_status_check
  check (connection_status in ('connected','reauthorization_required','disconnecting','disconnected'));
alter table public.google_calendar_credentials
  add constraint google_calendar_credentials_disconnect_previous_status_check
  check (disconnect_previous_status is null or disconnect_previous_status in ('connected','reauthorization_required'));

create or replace function public.begin_google_calendar_disconnect(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  if p_company_id is null or p_owner_id is null or p_credential_id is null or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    return false;
  end if;
  update public.google_calendar_credentials g
     set disconnect_previous_status = case
           when g.connection_status='disconnecting' then g.disconnect_previous_status
           else g.connection_status end,
         connection_status='disconnecting',
         updated_at=now()
   where g.id=p_credential_id and g.company_id=p_company_id and g.owner_id=p_owner_id
     and g.connection_status in ('connected','reauthorization_required','disconnecting')
     and not exists (
       select 1 from public.google_calendar_sync_leases l
        where l.company_id=p_company_id and l.owner_id=p_owner_id and l.expires_at>now()
     );
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.begin_google_calendar_disconnect(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.begin_google_calendar_disconnect(uuid,uuid,uuid) to service_role;

create or replace function public.restore_google_calendar_connection_after_failed_disconnect(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  if p_company_id is null or p_owner_id is null or p_credential_id is null then return false; end if;
  update public.google_calendar_credentials
     set connection_status=disconnect_previous_status,
         disconnect_previous_status=null,
         updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='disconnecting' and disconnect_previous_status is not null;
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.restore_google_calendar_connection_after_failed_disconnect(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.restore_google_calendar_connection_after_failed_disconnect(uuid,uuid,uuid) to service_role;

create or replace function public.delete_google_calendar_credential_after_revocation(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  if p_company_id is null or p_owner_id is null or p_credential_id is null then
    raise exception 'Invalid Google Calendar disconnect scope' using errcode='22023';
  end if;
  if not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Google Calendar owner/company mismatch' using errcode='42501';
  end if;
  delete from public.google_calendar_credentials g
   where g.company_id=p_company_id and g.owner_id=p_owner_id and g.id=p_credential_id
     and g.connection_status='disconnecting';
  get diagnostics affected = row_count;
  if affected = 1 then
    delete from public.google_calendar_oauth_states s
     where s.company_id=p_company_id and s.owner_id=p_owner_id;
    return true;
  end if;
  return false;
end;
$function$;
revoke all on function public.delete_google_calendar_credential_after_revocation(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.delete_google_calendar_credential_after_revocation(uuid,uuid,uuid) to service_role;
