begin;
create extension if not exists pgtap;
select plan(26);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values('71000000-0000-4000-8000-000000000001','authenticated','authenticated','automation-owner@test.invalid','',now(),now(),now()),
('71000000-0000-4000-8000-000000000002','authenticated','authenticated','automation-other@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values
('72000000-0000-4000-8000-000000000001','Owner company','71000000-0000-4000-8000-000000000001'),
('72000000-0000-4000-8000-000000000002','Other company','71000000-0000-4000-8000-000000000002');
select has_table('public','automation_follow_up_tasks','follow-up task table exists');
select ok((select relrowsecurity from pg_class where relname='automation_follow_up_tasks'),'task RLS enabled');
select ok((select global_paused from public.automation_control_state where singleton),'global kill switch defaults paused');
select ok(not has_table_privilege('authenticated','public.automation_follow_up_tasks','insert'),'authenticated cannot forge tasks');
select ok(has_function_privilege('service_role','public.claim_automation_run(integer)','execute'),'service role can claim runs');
select ok(not has_function_privilege('authenticated','public.claim_automation_run(integer)','execute'),'authenticated cannot claim runs');
select ok(has_function_privilege('service_role','public.complete_automation_run(uuid,uuid,text,text,timestamp with time zone)','execute'),'service role can complete runs');
select ok(has_function_privilege('service_role','public.fail_automation_run(uuid,uuid,text,boolean)','execute'),'service role can fail runs');
set local role service_role;
insert into public.automation_rules(id,company_id,name,trigger_type,action_type,status,created_by,updated_by)
values('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','Follow up','request.created','internal.create_follow_up_task','active','71000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001');
insert into public.automation_company_controls(company_id,paused) values('72000000-0000-4000-8000-000000000001',false);
insert into public.customers(id,company_id,name) values('74000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','Test customer');
insert into public.service_requests(id,company_id,customer_id,service_type) values('75000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','74000000-0000-4000-8000-000000000001','Plumbing');
select extensions.is(public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-1','idem-1'),null::uuid,'global pause blocks enqueue');
update public.automation_control_state set global_paused=false where singleton;
select extensions.ok(public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-1','idem-1',jsonb_build_object('service_request_id','75000000-0000-4000-8000-000000000001')) is not null,'unpaused rule can enqueue');
select extensions.is(public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-1-replay','idem-1'),(select id from public.automation_runs where idempotency_key='idem-1'),'duplicate returns original run');
create temp table claimed as select * from public.claim_automation_run(60);
select extensions.is((select count(*)::integer from claimed),1,'worker claims one run');
select extensions.is((select attempt_count from claimed),1,'claim increments attempts');
select extensions.ok((select lease_token is not null from claimed),'claim returns fencing token');
select extensions.is((select status from public.automation_runs where id=(select run_id from claimed)),'running','run moves to running');
select extensions.ok(public.complete_automation_run((select run_id from claimed),(select lease_token from claimed),'Call customer','Follow up about quote',now()+interval '1 day') is not null,'worker creates task');
select extensions.is((select count(*)::integer from public.automation_follow_up_tasks),1,'one task created');
select extensions.is((select status from public.automation_runs where id=(select run_id from claimed)),'succeeded','run marked succeeded');
select extensions.is(public.complete_automation_run((select run_id from claimed),(select lease_token from claimed),'Duplicate',null,null),null::uuid,'stale lease cannot complete twice');
select extensions.is((select count(*)::integer from public.automation_follow_up_tasks),1,'repeat cannot duplicate task');
select extensions.ok(public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-2','idem-2',jsonb_build_object('service_request_id','75000000-0000-4000-8000-000000000001')) is not null,'second run enqueued');
create temp table retry_claim as select * from public.claim_automation_run(60);
select extensions.is(public.fail_automation_run((select run_id from retry_claim),(select lease_token from retry_claim),'temporary_error',true),'retryable_error','transient error schedules retry');
select extensions.is((select attempt_count from public.automation_runs where id=(select run_id from retry_claim)),1,'failure retains attempt count');
update public.automation_company_controls set paused=true where company_id='72000000-0000-4000-8000-000000000001';
select extensions.is(public.reserve_automation_run('72000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',1,'evt-3','idem-3'),null::uuid,'company pause blocks enqueue');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
select extensions.is((select count(*)::integer from public.automation_follow_up_tasks),1,'owner sees own task');
select extensions.ok(not has_table_privilege('authenticated','public.automation_follow_up_tasks','insert'),'owner cannot directly create worker tasks');
reset role;
select * from finish();
rollback;
