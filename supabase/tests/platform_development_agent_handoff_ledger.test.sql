begin;
create extension if not exists pgtap;
select plan(14);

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

select * from finish();
rollback;
