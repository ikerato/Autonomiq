begin;
create extension if not exists pgtap;
select plan(25);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values
 ('71000000-0000-4000-8000-000000000001','authenticated','authenticated','automation-owner@test.invalid','',now(),now(),now()),
 ('71000000-0000-4000-8000-000000000002','authenticated','authenticated','automation-other@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values
 ('72000000-0000-4000-8000-000000000001','Automation owner company','71000000-0000-4000-8000-000000000001'),
 ('72000000-0000-4000-8000-000000000002','Automation other company','71000000-0000-4000-8000-000000000002');

select has_table('public','automation_rules','automation rules table exists');
select has_table('public','automation_runs','automation runs table exists');
select has_table('public','automation_action_approvals','automation approvals table exists');
select has_table('public','automation_audit_events','automation audit table exists');
select has_table('public','automation_control_state','global control table exists');
select has_table('public','automation_company_controls','company control table exists');
select ok((select count(*)=6 from pg_class where relname in ('automation_rules','automation_runs','automation_action_approvals','automation_audit_events','automation_control_state','automation_company_controls') and relrowsecurity),'RLS is enabled on all six automation tables');
select ok((select global_paused from public.automation_control_state where singleton=true),'global kill switch defaults to paused');
select ok(not has_table_privilege('authenticated','public.automation_runs','insert'),'authenticated users cannot enqueue runs directly');
select ok(not has_table_privilege('authenticated','public.automation_audit_events','insert'),'authenticated users cannot forge audit records');
select ok(not has_table_privilege('authenticated','public.automation_control_state','update'),'authenticated users cannot change global kill switch');
select ok(not has_table_privilege('authenticated','public.automation_company_controls','update'),'authenticated users cannot bypass company pause control');
select ok(has_function_privilege('service_role','public.reserve_automation_run(uuid,uuid,integer,text,text,jsonb)','execute'),'service role can reserve automation runs');
select ok(not has_function_privilege('authenticated','public.reserve_automation_run(uuid,uuid,integer,text,text,jsonb)','execute'),'authenticated users cannot call reservation RPC');

set local role service_role;
insert into public.automation_rules(id,company_id,name,trigger_type,action_type,status,created_by,updated_by)
values
 ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','Follow-up reminder','request.created','internal.create_follow_up_task','active','71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001'),
 ('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002','Other tenant rule','request.created','internal.create_follow_up_task','active','71000000-0000-4000-8000-000000000002','71000000-0000-4000-8000-000000000002');
insert into public.automation_company_controls(company_id,paused) values
 ('72000000-0000-4000-8000-000000000001',false),
 ('72000000-0000-4000-8000-000000000002',false);
select extensions.is(
 public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-001','idem-001'),
 null::uuid,
 'global kill switch blocks reservations while paused'
);
update public.automation_control_state set global_paused=false where singleton=true;
select extensions.ok(
 public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-001','idem-001') is not null,
 'active rule can reserve a run when both controls are explicitly unpaused'
);
select extensions.is(
 public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-001-replay','idem-001'),
 (select id from public.automation_runs where company_id='72000000-0000-4000-8000-000000000001' and idempotency_key='idem-001'),
 'duplicate idempotency key returns the original run'
);
select extensions.is(
 (select count(*)::integer from public.automation_runs where company_id='72000000-0000-4000-8000-000000000001'),
 1,'duplicate events create only one run'
);
select extensions.is(
 (select count(*)::integer from public.automation_audit_events where event_type='automation.run_reserved'),
 1,'reservation writes one audit event only for the new run'
);
update public.automation_company_controls set paused=true where company_id='72000000-0000-4000-8000-000000000001';
select extensions.is(
 public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-002','idem-002'),
 null::uuid,
 'company pause blocks reservations'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
select extensions.is(
 (select count(*)::integer from public.automation_rules),
 1,'owner sees only rules belonging to their company'
);
select extensions.is(
 (select count(*)::integer from public.automation_runs),
 1,'owner sees only their company run ledger'
);
select extensions.is(
 (select count(*)::integer from public.automation_audit_events),
 1,'owner can read their company audit events'
);
select extensions.is(
 (select count(*)::integer from public.automation_action_approvals),
 0,'owner can read approvals without seeing other tenants'
);
select extensions.ok(
 not has_table_privilege('authenticated','public.automation_company_controls','select'),
 'company pause controls are not exposed to authenticated users'
);
reset role;

select * from finish();
rollback;
