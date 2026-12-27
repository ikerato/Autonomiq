-- Prevent hard deletion of an appointment while its Google event may still exist.
-- Owners must cancel/sync the appointment first; a confirmed remote deletion is safe to cascade.
create or replace function public.prevent_unsynced_google_calendar_appointment_delete()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if exists (
    select 1
      from public.google_calendar_event_sync s
     where s.appointment_id = old.id
       and s.company_id = old.company_id
       and s.sync_status <> 'deleted'
  ) then
    raise exception 'Google Calendar event must be confirmed deleted before appointment removal'
      using errcode = '23503';
  end if;
  return old;
end;
$function$;

revoke all on function public.prevent_unsynced_google_calendar_appointment_delete() from public, anon, authenticated;
drop trigger if exists prevent_unsynced_google_calendar_appointment_delete on public.appointments;
create trigger prevent_unsynced_google_calendar_appointment_delete
before delete on public.appointments
for each row execute function public.prevent_unsynced_google_calendar_appointment_delete();
