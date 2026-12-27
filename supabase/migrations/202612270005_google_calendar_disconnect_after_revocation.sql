-- Conditional deletion after successful Google OAuth revocation. This migration is local/CI only.
-- Remove the earlier browser-callable local-only disconnect RPC: callers must use the authenticated
-- Edge Function, which revokes the Google grant before invoking this service-role-only function.
drop function if exists public.disconnect_google_calendar(uuid);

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
   where g.company_id=p_company_id and g.owner_id=p_owner_id and g.id=p_credential_id;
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
