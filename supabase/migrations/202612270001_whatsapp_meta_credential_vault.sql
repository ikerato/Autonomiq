-- Dedicated encrypted vault for Meta WhatsApp business-integration credentials.
-- CI/local first. Do not apply remotely without explicit authorization.
-- Plaintext tokens must never be sent to this database; encrypt them in the Edge Function first.

alter table public.whatsapp_business_numbers
  add constraint whatsapp_business_numbers_credential_scope_unique
  unique (id, company_id, waba_id, phone_number_id);

create table if not exists public.whatsapp_meta_credentials (
  id uuid primary key default gen_random_uuid(),
  business_number_id uuid not null unique,
  company_id uuid not null references public.companies(id) on delete restrict,
  waba_id text not null check (waba_id ~ '^[0-9]{5,32}$'),
  phone_number_id text not null check (phone_number_id ~ '^[0-9]{5,32}$'),
  encryption_algorithm text not null default 'A256GCM' check (encryption_algorithm = 'A256GCM'),
  key_version text not null check (key_version ~ '^[A-Za-z0-9._-]{1,32}$'),
  nonce_base64 text not null check (nonce_base64 ~ '^[A-Za-z0-9+/]{16}$'),
  ciphertext_base64 text not null check (
    char_length(ciphertext_base64) between 44 and 12000
    and ciphertext_base64 ~ '^[A-Za-z0-9+/]+={0,2}$'
  ),
  token_type text not null default 'Bearer' check (token_type = 'Bearer'),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_meta_credentials_number_scope_fkey
    foreign key (business_number_id, company_id, waba_id, phone_number_id)
    references public.whatsapp_business_numbers(id, company_id, waba_id, phone_number_id)
    on delete cascade
);

create index if not exists whatsapp_meta_credentials_company_idx
  on public.whatsapp_meta_credentials(company_id, updated_at desc);

alter table public.whatsapp_meta_credentials enable row level security;
revoke all on table public.whatsapp_meta_credentials from public, anon, authenticated;
grant all on table public.whatsapp_meta_credentials to service_role;

create or replace function public.connect_whatsapp_business_number_with_credential(
  p_company_id uuid,
  p_waba_id text,
  p_phone_number_id text,
  p_key_version text,
  p_nonce_base64 text,
  p_ciphertext_base64 text,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  connected_number_id uuid;
begin
  if p_company_id is null
    or p_waba_id is null or p_waba_id !~ '^[0-9]{5,32}$'
    or p_phone_number_id is null or p_phone_number_id !~ '^[0-9]{5,32}$'
    or p_key_version is null or p_key_version !~ '^[A-Za-z0-9._-]{1,32}$'
    or p_nonce_base64 is null or p_nonce_base64 !~ '^[A-Za-z0-9+/]{16}$'
    or p_ciphertext_base64 is null
    or char_length(p_ciphertext_base64) not between 44 and 12000
    or p_ciphertext_base64 !~ '^[A-Za-z0-9+/]+={0,2}$'
    or (p_expires_at is not null and p_expires_at <= now()) then
    raise exception 'Invalid WhatsApp credential envelope' using errcode = '22023';
  end if;

  if not exists (select 1 from public.companies c where c.id = p_company_id) then
    raise exception 'WhatsApp company not found' using errcode = '23503';
  end if;

  insert into public.whatsapp_business_numbers (company_id, waba_id, phone_number_id, status)
  values (p_company_id, p_waba_id, p_phone_number_id, 'active')
  on conflict (phone_number_id) do update
    set status = 'active',
        inbound_processing_enabled = false,
        inbound_processing_enabled_at = null,
        inbound_processing_enabled_by = null,
        updated_at = now()
    where public.whatsapp_business_numbers.company_id = excluded.company_id
      and public.whatsapp_business_numbers.waba_id = excluded.waba_id
  returning id into connected_number_id;

  if connected_number_id is null then
    raise exception 'WhatsApp number is already linked to another company or account'
      using errcode = '23505';
  end if;

  insert into public.whatsapp_meta_credentials (
    business_number_id, company_id, waba_id, phone_number_id,
    key_version, nonce_base64, ciphertext_base64, expires_at
  ) values (
    connected_number_id, p_company_id, p_waba_id, p_phone_number_id,
    p_key_version, p_nonce_base64, p_ciphertext_base64, p_expires_at
  )
  on conflict (business_number_id) do update
    set key_version = excluded.key_version,
        nonce_base64 = excluded.nonce_base64,
        ciphertext_base64 = excluded.ciphertext_base64,
        expires_at = excluded.expires_at,
        updated_at = now()
    where public.whatsapp_meta_credentials.company_id = excluded.company_id
      and public.whatsapp_meta_credentials.waba_id = excluded.waba_id
      and public.whatsapp_meta_credentials.phone_number_id = excluded.phone_number_id;

  if not found then
    raise exception 'WhatsApp credential scope conflict' using errcode = '23505';
  end if;

  return connected_number_id;
end;
$function$;

create or replace function public.disconnect_whatsapp_business_number(p_business_number_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  affected integer;
begin
  if auth.uid() is null or p_business_number_id is null then
    raise exception 'WhatsApp disconnection requires an authenticated company owner'
      using errcode = '42501';
  end if;

  update public.whatsapp_business_numbers n
  set status = 'paused',
      inbound_processing_enabled = false,
      inbound_processing_enabled_at = null,
      inbound_processing_enabled_by = null,
      updated_at = now()
  from public.companies c
  where n.id = p_business_number_id
    and c.id = n.company_id
    and c.owner_id = auth.uid();

  get diagnostics affected = row_count;
  if affected <> 1 then return false; end if;

  delete from public.whatsapp_meta_credentials
  where business_number_id = p_business_number_id;

  return true;
end;
$function$;

revoke all on function public.connect_whatsapp_business_number_with_credential(uuid,text,text,text,text,text,timestamptz)
  from public, anon, authenticated;
grant execute on function public.connect_whatsapp_business_number_with_credential(uuid,text,text,text,text,text,timestamptz)
  to service_role;

revoke all on function public.disconnect_whatsapp_business_number(uuid) from public, anon;
grant execute on function public.disconnect_whatsapp_business_number(uuid) to authenticated;

comment on table public.whatsapp_meta_credentials is
  'Server-only AES-256-GCM encrypted Meta business integration credentials. No plaintext token is stored or exposed to authenticated users.';
comment on column public.whatsapp_meta_credentials.key_version is
  'Version of the dedicated WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY; separate from webhook event encryption keys.';
comment on function public.disconnect_whatsapp_business_number(uuid) is
  'Owner-authorized local disconnect: pauses processing and deletes the stored encrypted credential. Does not call Meta token revocation.';
