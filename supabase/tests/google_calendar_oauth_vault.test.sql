begin;
create extension if not exists pgtap;
select plan(18);

select has_table('public','google_calendar_oauth_states','OAuth state table exists');
select has_table('public','google_calendar_credentials','credential vault exists');
select ok((select relrowsecurity from pg_class where oid='public.google_calendar_oauth_states'::regclass),'OAuth state RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.google_calendar_credentials'::regclass),'credential RLS enabled');
select ok(not has_table_privilege('anon','public.google_calendar_credentials','select'),'anon cannot read credential vault');
select ok(not has_table_privilege('authenticated','public.google_calendar_credentials','select'),'authenticated cannot read credential vault');
select ok(has_table_privilege('service_role','public.google_calendar_credentials','select'),'service role can read vault');
select ok(has_function_privilege('service_role','public.consume_google_calendar_oauth_state(text,uuid)','execute'),'service role can consume state');
select ok(not has_function_privilege('authenticated','public.consume_google_calendar_oauth_state(text,uuid)','execute'),'authenticated cannot consume state');
select ok(has_function_privilege('service_role','public.delete_google_calendar_credential_after_revocation(uuid,uuid,uuid)','execute'),'service role can delete credential after revocation');
select ok(not has_function_privilege('authenticated','public.delete_google_calendar_credential_after_revocation(uuid,uuid,uuid)','execute'),'authenticated cannot bypass Google revocation');
select has_table('public','google_calendar_oauth_start_limits','OAuth start limiter exists');
select ok((select relrowsecurity from pg_class where oid='public.google_calendar_oauth_start_limits'::regclass),'OAuth start limiter RLS enabled');
select ok(has_table_privilege('service_role','public.google_calendar_oauth_start_limits','select'),'service role can inspect OAuth start limits');
select ok(not has_table_privilege('authenticated','public.google_calendar_oauth_start_limits','select'),'authenticated cannot inspect OAuth start limits');
select ok(has_function_privilege('service_role','public.reserve_google_calendar_oauth_start(uuid,uuid)','execute'),'service role can reserve OAuth start');
select ok(not has_function_privilege('authenticated','public.reserve_google_calendar_oauth_start(uuid,uuid)','execute'),'authenticated cannot reserve OAuth start');

select ok((select pg_get_functiondef('public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[])'::regprocedure) like '%connection_status%' and pg_get_functiondef('public.store_google_calendar_credential(uuid,uuid,text,text,text,text,text[])'::regprocedure) like '%disconnecting%'),'OAuth credential upsert cannot overwrite a disconnecting connection');

select * from finish();
rollback;
