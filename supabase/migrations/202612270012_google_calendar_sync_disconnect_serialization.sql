-- Close the sync-vs-disconnect race by serializing lease acquisition on the credential row.
-- Both acquire and disconnect lock the same row first, then inspect/create leases.
create or replace function public.acquire_google_calendar_sync_lease(
  p_company_id uuid, p_owner_id uuid, p_appointment_id uuid, p_lease_token uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
  acquired_token uuid;
  active_credential_id uuid;
begin
  if p_company_id is null or p_owner_id is null or p_appointment_id is null or p_lease_token is null or
     not exists (
       select 1 from public.companies c
       join public.appointments a on a.company_id=c.id
       where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
     ) then
    return false;
  end if;

  -- This row lock is shared with begin_google_calendar_disconnect().
  -- It prevents a new lease from appearing after disconnect has checked for active leases.
  select g.id into active_credential_id
    from public.google_calendar_credentials g
   where g.company_id=p_company_id and g.owner_id=p_owner_id
     and g.connection_status='connected'
   for update;
  if active_credential_id is null then
    return false;
  end if;

  insert into public.google_calendar_sync_leases as current_lease
    (appointment_id,company_id,owner_id,lease_token,expires_at,updated_at)
  values (p_appointment_id,p_company_id,p_owner_id,p_lease_token,now()+interval '2 minutes',now())
  on conflict (appointment_id,company_id) do update set
    owner_id=excluded.owner_id, lease_token=excluded.lease_token,
    expires_at=excluded.expires_at, updated_at=now()
  where current_lease.owner_id=excluded.owner_id
    and current_lease.expires_at <= now()
  returning lease_token into acquired_token;
  return acquired_token=p_lease_token;
end;
$function$;
revoke all on function public.acquire_google_calendar_sync_lease(uuid,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.acquire_google_calendar_sync_lease(uuid,uuid,uuid,uuid) to service_role;
