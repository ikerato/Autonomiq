begin;
create extension if not exists pgtap;
select plan(13);
select has_table('public','google_calendar_event_sync','Google event sync ledger exists');
select ok((select relrowsecurity from pg_class where oid='public.google_calendar_event_sync'::regclass),'Google sync ledger RLS enabled');
select ok(not has_table_privilege('anon','public.google_calendar_event_sync','select'),'anon cannot read Google sync ledger');
select ok(not has_table_privilege('authenticated','public.google_calendar_event_sync','select'),'authenticated cannot read Google sync ledger');
select ok(has_table_privilege('service_role','public.google_calendar_event_sync','select'),'service role can read Google sync ledger');
select ok(has_function_privilege('service_role','public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text)','execute'),'service role can record sync status');
select ok(not has_function_privilege('authenticated','public.record_google_calendar_event_sync(uuid,uuid,uuid,text,text,text,text)','execute'),'authenticated cannot write sync ledger');
select ok(not has_function_privilege('authenticated','public.mark_google_calendar_reauthorization_required(uuid,uuid,uuid)','execute'),'authenticated cannot change credential status');

select has_table('public','google_calendar_sync_limits','Google sync rate limit table exists');
select ok((select relrowsecurity from pg_class where oid='public.google_calendar_sync_limits'::regclass),'Google sync rate limit RLS enabled');
select ok(not has_table_privilege('authenticated','public.google_calendar_sync_limits','select'),'authenticated cannot inspect Google sync rate limits');
select ok(has_function_privilege('service_role','public.reserve_google_calendar_sync(uuid,uuid,uuid)','execute'),'service role can reserve Google sync quota');
select ok(not has_function_privilege('authenticated','public.reserve_google_calendar_sync(uuid,uuid,uuid)','execute'),'authenticated cannot reserve Google sync quota');
select * from finish();
rollback;
