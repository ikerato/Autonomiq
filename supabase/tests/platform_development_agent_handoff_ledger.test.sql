begin;
create extension if not exists pgtap;
select plan(29);

select has_table('public','platform_development_agent_control','global handoff control exists');
select has_table('public','platform_development_agent_handoff_sessions','handoff session ledger exists');
select has_table('public','platform_development_agent_handoff_events','handoff audit ledger exists');
select is((select queue_enabled from public.platform_development_agent_control where control_key='global'),false,'queue starts disabled');
select is((select emergency_paused from public.platform_development_agent_control where control_key='global'),true,'emergency pause starts enabled');
select is((select max_active_sessions from public.platform_development_agent_control where control_key='global'),1,'global concurrency is capped at one');
select ok((select relrowsecurity from pg_class where oid='public.platform_development_agent_control'::regclass),'control ledger has RLS');
select ok((select relrowsecurity from pg_class where oid='public.platform_development_agent_handoff_sessions'::regclass),'session ledger has RLS');
select ok((select relrowsecurity from pg_class where oid='public.platform_development_agent_handoff_events'::regclass),'event ledger has RLS');
select ok(not has_table_privilege('service_role','public.platform_development_agent_control','select'),'service role cannot directly change/read control ledger');
select ok(not has_table_privilege('service_role','public.platform_development_agent_handoff_sessions','insert'),'service role cannot bypass future atomic claim RPC');
select ok(not has_table_privilege('authenticated','public.platform_development_agent_handoff_sessions','select'),'authenticated cannot inspect sessions');
select ok(not has_table_privilege('anon','public.platform_development_agent_handoff_events','select'),'anon cannot inspect audit events');
select has_function('public','prevent_platform_handoff_event_mutation',ARRAY[]::text[],'append-only event guard exists');

select has_column('public','platform_development_agent_handoff_sessions','authorization_id','session is bound to exact execution authorization');
select has_column('public','platform_development_agent_handoff_sessions','heartbeat_at','session records worker heartbeat');
select ok(exists(select 1 from pg_indexes where schemaname='public' and indexname='platform_development_agent_one_session_per_authorization_idx'),'one session per authorization is enforced');
select has_function('public','claim_platform_development_agent_session',ARRAY['uuid','uuid','text','text','text'],'atomic claim RPC exists');
select has_function('public','start_platform_development_agent_session',ARRAY['uuid','text','text','text'],'start RPC exists');
select has_function('public','heartbeat_platform_development_agent_session',ARRAY['uuid','text','text','text'],'heartbeat RPC exists');
select has_function('public','revoke_platform_development_agent_session',ARRAY['uuid','uuid','text','text'],'owner revoke RPC exists');
select has_function('public','emergency_stop_platform_development_agent',ARRAY['uuid','text','text'],'emergency stop RPC exists');
select ok(not has_function_privilege('anon','public.claim_platform_development_agent_session(uuid,uuid,text,text,text)','execute'),'anonymous cannot claim sessions');
select ok(not has_function_privilege('authenticated','public.claim_platform_development_agent_session(uuid,uuid,text,text,text)','execute'),'authenticated cannot claim sessions');
select ok(has_function_privilege('service_role','public.claim_platform_development_agent_session(uuid,uuid,text,text,text)','execute'),'only service role can invoke claim RPC');
select is((select queue_enabled from public.platform_development_agent_control where control_key='global'),false,'new lifecycle migration never enables queue');
select is((select emergency_paused from public.platform_development_agent_control where control_key='global'),true,'new lifecycle migration preserves emergency pause');

select has_function('public','validate_platform_development_agent_session',ARRAY['uuid','text','text','text'],'session validation RPC exists');
select ok(not has_function_privilege('anon','public.emergency_stop_platform_development_agent(uuid,text,text)','execute'),'anonymous cannot invoke emergency stop');

select * from finish();
rollback;
