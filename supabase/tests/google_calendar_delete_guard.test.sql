begin;
create extension if not exists pgtap;
select plan(4);

select has_function(
  'public',
  'prevent_unsynced_google_calendar_appointment_delete',
  'Appointment delete guard function exists'
);
select has_trigger(
  'public',
  'appointments',
  'prevent_unsynced_google_calendar_appointment_delete',
  'Appointment delete guard trigger exists'
);

insert into auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values (
  'a1111111-1111-4111-8111-111111111111',
  'authenticated',
  'authenticated',
  'calendar-delete-guard@example.test',
  '{}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);
insert into public.companies (id, name, owner_id)
values (
  'b2222222-2222-4222-8222-222222222222',
  'Calendar delete guard test',
  'a1111111-1111-4111-8111-111111111111'
);
insert into public.appointments (id, company_id, title, appointment_date, status)
values (
  'c3333333-3333-4333-8333-333333333333',
  'b2222222-2222-4222-8222-222222222222',
  'Calendar delete guard test appointment',
  now(),
  'cancelled'
);
insert into public.google_calendar_event_sync (
  appointment_id, company_id, owner_id, calendar_id, google_event_id, sync_status
) values (
  'c3333333-3333-4333-8333-333333333333',
  'b2222222-2222-4222-8222-222222222222',
  'a1111111-1111-4111-8111-111111111111',
  'primary',
  'autonomiqc33333333333343338333333333333333',
  'synced'
);

select throws_ok(
  $$delete from public.appointments where id='c3333333-3333-4333-8333-333333333333'$$,
  '23503',
  'Google Calendar event must be confirmed deleted before appointment removal',
  'Appointment cannot be hard-deleted while Google event may still exist'
);

update public.google_calendar_event_sync
   set sync_status='deleted'
 where appointment_id='c3333333-3333-4333-8333-333333333333';
select lives_ok(
  $$delete from public.appointments where id='c3333333-3333-4333-8333-333333333333'$$,
  'Appointment can be removed after remote event deletion is confirmed'
);

select * from finish();
rollback;
