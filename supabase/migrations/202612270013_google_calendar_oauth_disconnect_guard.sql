-- Prevent a delayed OAuth callback from replacing a credential while disconnect is in progress.
-- ON CONFLICT locks the credential row; if disconnect acquired the row first, this update returns no ID.
create or replace function public.store_google_calendar_credential(
  p_company_id uuid, p_owner_id uuid, p_calendar_id text, p_key_version text,
  p_nonce_base64 text, p_ciphertext_base64 text, p_scopes text[]
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare saved_id uuid;
begin
  if p_company_id is null or p_owner_id is null
    or p_calendar_id is null or char_length(p_calendar_id) not between 1 and 512
    or p_calendar_id ~ '[[:cntrl:]]'
    or p_key_version is null or p_key_version !~ '^[A-Za-z0-9._-]{1,32}$'
    or p_nonce_base64 is null or p_nonce_base64 !~ '^[A-Za-z0-9+/]{16}$'
    or p_ciphertext_base64 is null or char_length(p_ciphertext_base64) not between 44 and 12000
    or p_ciphertext_base64 !~ '^[A-Za-z0-9+/]+={0,2}$'
    or p_scopes is null or not (p_scopes @> array['https://www.googleapis.com/auth/calendar.events.owned']::text[]) then
    raise exception 'Invalid Google Calendar credential envelope' using errcode = '22023';
  end if;
  if not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    raise exception 'Google Calendar owner/company mismatch' using errcode = '42501';
  end if;
  insert into public.google_calendar_credentials(company_id,owner_id,calendar_id,key_version,nonce_base64,ciphertext_base64,scopes)
  values(p_company_id,p_owner_id,p_calendar_id,p_key_version,p_nonce_base64,p_ciphertext_base64,p_scopes)
  on conflict (company_id) do update set
    owner_id=excluded.owner_id, calendar_id=excluded.calendar_id, key_version=excluded.key_version,
    nonce_base64=excluded.nonce_base64, ciphertext_base64=excluded.ciphertext_base64,
    scopes=excluded.scopes, connection_status='connected', connected_at=now(), updated_at=now()
  where public.google_calendar_credentials.connection_status <> 'disconnecting'
  returning id into saved_id;
  return saved_id;
end;
$function$;
revoke all on function public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[]) from public, anon, authenticated;
grant execute on function public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[]) to service_role;
