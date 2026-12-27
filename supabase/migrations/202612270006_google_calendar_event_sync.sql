-- Server-only ledger for one-way AUTONOMIQ -> Google Calendar event synchronization.
-- Applies only to local/CI until an explicitly authorized remote migration.
alter table public.appointments
  add column if not exists duration_minutes integer not null default 30
    check (duration_minutes between 5 and 1440);

create unique index if not exists appointments_id_company_id_key
  on public.appointments(id, company_id);

create table if not exists public.google_calendar_event_sync (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null,
  company_id uuid not null,
  owner_id uuid not null,
  calendar_id text not null check (char_length(calendar_id) between 1 and 512),
  google_event_id text not null check (char_length(google_event_id) >= 5 and char_length(google_event_id) <= 1024 and google_event_id ~ '^[0-9a-v]+$'),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
),
  sync_status text not null check (sync_status in ('synced','deleted','error','reauthorization_required')),
  last_synced_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in
    ('provider_unavailable','provider_rejected','unauthorized','invalid_provider_response','invalid_input')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint google_calendar_event_sync_appointment_company_fkey
    foreign key (appointment_id, company_id) references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_event_sync_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade,
  constraint google_calendar_event_sync_appointment_unique unique (appointment_id, company_id)
);
alter table public.google_calendar_event_sync enable row level security;
revoke all on table public.google_calendar_event_sync from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_event_sync to service_role;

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
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
) or
     p_sync_status not in ('synced','deleted','error','reauthorization_required') or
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
    last_synced_at=excluded.last_synced_at,last_error_code=excluded.last_error_code,updated_at=now()
  where public.google_calendar_event_sync.owner_id=excluded.owner_id;
  return found;
end;
$function$;
revoke all on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text) to service_role;

create or replace function public.mark_google_calendar_reauthorization_required(
  p_company_id uuid, p_owner_id uuid, p_credential_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare affected integer;
begin
  update public.google_calendar_credentials
     set connection_status='reauthorization_required', updated_at=now()
   where id=p_credential_id and company_id=p_company_id and owner_id=p_owner_id
     and connection_status='connected';
  get diagnostics affected = row_count;
  return affected=1;
end;
$function$;
revoke all on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid) to service_role;
