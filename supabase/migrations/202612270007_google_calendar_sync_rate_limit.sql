-- Server-side per-company quota guard for manual Google Calendar sync calls.
create table if not exists public.google_calendar_sync_limits (
  company_id uuid primary key references public.companies(id) on delete cascade,
  owner_id uuid not null,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 1 check (attempt_count between 1 and 30),
  updated_at timestamptz not null default now(),
  constraint google_calendar_sync_limits_company_owner_fkey
    foreign key (company_id, owner_id) references public.companies(id, owner_id) on delete cascade
);
alter table public.google_calendar_sync_limits enable row level security;
revoke all on table public.google_calendar_sync_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_sync_limits to service_role;

create or replace function public.reserve_google_calendar_sync(
  p_company_id uuid, p_owner_id uuid, p_appointment_id uuid
) returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare reserved_attempt integer;
begin
  if p_company_id is null or p_owner_id is null or p_appointment_id is null or
     not exists (
       select 1 from public.companies c
       join public.appointments a on a.company_id=c.id
       where c.id=p_company_id and c.owner_id=p_owner_id and a.id=p_appointment_id
     ) then
    return false;
  end if;
  insert into public.google_calendar_sync_limits as current_limit
    (company_id,owner_id,window_started_at,attempt_count,updated_at)
  values (p_company_id,p_owner_id,now(),1,now())
  on conflict (company_id) do update set
    window_started_at = case
      when current_limit.window_started_at <= now() - interval '1 minute' then now()
      else current_limit.window_started_at end,
    attempt_count = case
      when current_limit.window_started_at <= now() - interval '1 minute' then 1
      else current_limit.attempt_count + 1 end,
    updated_at = now()
  where current_limit.owner_id=excluded.owner_id
    and (current_limit.window_started_at <= now() - interval '1 minute' or current_limit.attempt_count < 30)
  returning attempt_count into reserved_attempt;
  return reserved_attempt is not null;
end;
$function$;
revoke all on function public.reserve_google_calendar_sync(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.reserve_google_calendar_sync(uuid,uuid,uuid) to service_role;
