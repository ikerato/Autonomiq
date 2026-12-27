-- Serialize overlapping Google Calendar sync operations for the same appointment.
-- Lease expiry recovers safely if an Edge Function exits before releasing it.
create table if not exists public.google_calendar_sync_leases (
  appointment_id uuid not null,
  company_id uuid not null,
  owner_id uuid not null,
  lease_token uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (appointment_id, company_id),
  constraint google_calendar_sync_leases_appointment_company_fkey
    foreign key (appointment_id, company_id)
    references public.appointments(id, company_id) on delete cascade,
  constraint google_calendar_sync_leases_company_owner_fkey
    foreign key (company_id, owner_id)
    references public.companies(id, owner_id) on delete cascade
);
alter table public.google_calendar_sync_leases enable row level security;
revoke all on table public.google_calendar_sync_leases from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_sync_leases to service_role;

create or replace function public.acquire_google_calendar_sync_lease(
  p_company_id uuid, p_owner_id uuid, p_appointment_id uuid, p_lease_token uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare acquired_token uuid;
begin
  if p_company_id is null or p_owner_id is null or p_appointment_id is null or p_lease_token is null or
     not exists (
       select 1 from public.companies c
       join public.appointments a on a.company_id=c.id
       where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
     ) then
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

create or replace function public.release_google_calendar_sync_lease(
  p_appointment_id uuid, p_lease_token uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare released_count integer;
begin
  if p_appointment_id is null or p_lease_token is null then return false; end if;
  delete from public.google_calendar_sync_leases
   where appointment_id=p_appointment_id and lease_token=p_lease_token;
  get diagnostics released_count = row_count;
  return released_count=1;
end;
$function$;
revoke all on function public.release_google_calendar_sync_lease(uuid,uuid) from public, anon, authenticated;
grant execute on function public.release_google_calendar_sync_lease(uuid,uuid) to service_role;
