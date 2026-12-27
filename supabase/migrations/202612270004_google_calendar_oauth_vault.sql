-- Google Calendar OAuth state and refresh-token vault. Local/CI only until separately authorized.
-- No plaintext OAuth state, PKCE verifier, access token, or refresh token is stored.

create table if not exists public.google_calendar_oauth_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique check (state_hash ~ '^[0-9a-f]{64}$'),
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  verifier_key_version text not null check (verifier_key_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  verifier_nonce_base64 text not null check (verifier_nonce_base64 ~ '^[A-Za-z0-9+/]{16}$'),
  verifier_ciphertext_base64 text not null check (char_length(verifier_ciphertext_base64) between 44 and 1024
    and verifier_ciphertext_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint google_calendar_oauth_states_expiry_check check (expires_at > created_at)
);
create index if not exists google_calendar_oauth_states_expiry_idx
  on public.google_calendar_oauth_states(expires_at);
create unique index if not exists google_calendar_oauth_states_one_pending_per_company
  on public.google_calendar_oauth_states(company_id) where consumed_at is null;
alter table public.google_calendar_oauth_states enable row level security;
revoke all on table public.google_calendar_oauth_states from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_oauth_states to service_role;

create or replace function public.consume_google_calendar_oauth_state(p_state_hash text, p_owner_id uuid)
returns table(company_id uuid, owner_id uuid, verifier_key_version text,
  verifier_nonce_base64 text, verifier_ciphertext_base64 text)
language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  if p_state_hash is null or p_state_hash !~ '^[0-9a-f]{64}$' or p_owner_id is null then return; end if;
  return query
    update public.google_calendar_oauth_states s
       set consumed_at = now()
     where s.state_hash = p_state_hash
       and s.owner_id = p_owner_id
       and s.consumed_at is null
       and s.expires_at > now()
    returning s.company_id, s.owner_id, s.verifier_key_version,
      s.verifier_nonce_base64, s.verifier_ciphertext_base64;
end;
$function$;
revoke all on function public.consume_google_calendar_oauth_state(text, uuid) from public, anon, authenticated;
grant execute on function public.consume_google_calendar_oauth_state(text, uuid) to service_role;

create unique index if not exists companies_id_owner_id_key on public.companies(id, owner_id);
alter table public.google_calendar_oauth_states
  add constraint google_calendar_oauth_states_company_owner_fkey
  foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade;

create table if not exists public.google_calendar_oauth_start_limits (
  company_id uuid primary key references public.companies(id) on delete cascade,
  owner_id uuid not null,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count between 1 and 5),
  updated_at timestamptz not null default now(),
  constraint google_calendar_oauth_start_limits_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade
);
alter table public.google_calendar_oauth_start_limits enable row level security;
revoke all on table public.google_calendar_oauth_start_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_oauth_start_limits to service_role;

create or replace function public.reserve_google_calendar_oauth_start(p_company_id uuid, p_owner_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $function$
declare reserved_attempt integer;
begin
  if p_company_id is null or p_owner_id is null or
     not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=p_owner_id) then
    return false;
  end if;
  insert into public.google_calendar_oauth_start_limits as current_limit
    (company_id, owner_id, window_started_at, attempt_count, updated_at)
  values (p_company_id, p_owner_id, now(), 1, now())
  on conflict (company_id) do update set
    window_started_at = case
      when current_limit.window_started_at <= now() - interval '15 minutes' then now()
      else current_limit.window_started_at end,
    attempt_count = case
      when current_limit.window_started_at <= now() - interval '15 minutes' then 1
      else current_limit.attempt_count + 1 end,
    updated_at = now()
  where current_limit.owner_id = excluded.owner_id
    and (current_limit.window_started_at <= now() - interval '15 minutes' or current_limit.attempt_count < 5)
  returning attempt_count into reserved_attempt;
  return reserved_attempt is not null;
end;
$function$;
revoke all on function public.reserve_google_calendar_oauth_start(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_google_calendar_oauth_start(uuid, uuid) to service_role;

create table if not exists public.google_calendar_credentials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  calendar_id text not null default 'primary'
    check (char_length(calendar_id) between 1 and 512 and calendar_id !~ '[[:cntrl:]]'),
  encryption_algorithm text not null default 'A256GCM' check (encryption_algorithm = 'A256GCM'),
  key_version text not null check (key_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  nonce_base64 text not null check (nonce_base64 ~ '^[A-Za-z0-9+/]{16}$'),
  ciphertext_base64 text not null check (char_length(ciphertext_base64) between 44 and 12000
    and ciphertext_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'),
  scopes text[] not null check (scopes @> array['https://www.googleapis.com/auth/calendar.events.owned']::text[]),
  connection_status text not null default 'connected'
    check (connection_status in ('connected','reauthorization_required','disconnected')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_credentials_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade
);
alter table public.google_calendar_credentials enable row level security;
revoke all on table public.google_calendar_credentials from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_credentials to service_role;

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
  returning id into saved_id;
  return saved_id;
end;
$function$;
revoke all on function public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[]) from public, anon, authenticated;
grant execute on function public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[]) to service_role;

create or replace function public.disconnect_google_calendar(p_company_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  if auth.uid() is null or p_company_id is null then
    raise exception 'Google Calendar disconnection requires an authenticated company owner' using errcode='42501';
  end if;
  if not exists (select 1 from public.companies c where c.id=p_company_id and c.owner_id=auth.uid()) then
    raise exception 'Google Calendar company access denied' using errcode='42501';
  end if;
  delete from public.google_calendar_credentials g where g.company_id=p_company_id and g.owner_id=auth.uid();
  get diagnostics affected = row_count;
  delete from public.google_calendar_oauth_states s where s.company_id=p_company_id and s.owner_id=auth.uid();
  return affected > 0;
end;
$function$;
revoke all on function public.disconnect_google_calendar(uuid) from public, anon;
grant execute on function public.disconnect_google_calendar(uuid) to authenticated;

comment on table public.google_calendar_oauth_states is
  'Server-only hashed one-time OAuth state and encrypted PKCE verifier; raw state is never persisted.';
comment on table public.google_calendar_credentials is
  'Server-only AES-256-GCM Google Calendar refresh-token vault; no plaintext tokens are stored or exposed to browser roles.';
