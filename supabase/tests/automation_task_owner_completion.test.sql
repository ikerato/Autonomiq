begin;
create extension if not exists pgtap;
select plan(8);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
('81000000-0000-4000-8000-000000000001','authenticated','authenticated','task-owner@test.invalid','',now(),now(),now()),
('81000000-0000-4000-8000-000000000002','authenticated','authenticated','task-other@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values
('82000000-0000-4000-8000-000000000001','Task owner company','81000000-0000-4000-8000-000000000001'),
('82000000-0000-4000-8000-000000000002','Task other company','81000000-0000-4000-8000-000000000002');
select has_function('public','complete_automation_follow_up_task',ARRAY['uuid'],'owner completion RPC exists');
select ok(has_function_privilege('authenticated','public.complete_automation_follow_up_task(uuid)','execute'),'authenticated can invoke RPC');
select ok(not has_function_privilege('anon','public.complete_automation_follow_up_task(uuid)','execute'),'anonymous cannot invoke RPC');
set local role service_role;
insert into public.automation_rules(id,company_id,name,trigger_type,action_type,status,created_by,updated_by)
values('83000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','Task rule','request.created','internal.create_follow_up_task','active','81000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001');
insert into public.customers(id,company_id,name) values('84000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','Task customer');
insert into public.service_requests(id,company_id,customer_id,service_type) values('85000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','84000000-0000-4000-8000-000000000001','Plumbing');
insert into public.automation_runs(id,company_id,rule_id,rule_version,trigger_event_key,idempotency_key,status,attempt_count)
values('86000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001',1,'task-event','task-idem','succeeded',1);
insert into public.automation_follow_up_tasks(id,company_id,service_request_id,source_run_id,title,description)
values('87000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000001','86000000-0000-4000-8000-000000000001','Call customer','Follow up about quote');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000001',true);
select is(public.complete_automation_follow_up_task('87000000-0000-4000-8000-000000000001'),true,'owner completes task');
select is((select status from public.automation_follow_up_tasks where id='87000000-0000-4000-8000-000000000001'),'completed','task status updated');
select ok(exists(select 1 from public.automation_audit_events where event_type='automation.task_completed' and actor_id='81000000-0000-4000-8000-000000000001'),'completion audited');
select is(public.complete_automation_follow_up_task('87000000-0000-4000-8000-000000000001'),false,'completed task cannot be repeated');
select set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000002',true);
select is(public.complete_automation_follow_up_task('87000000-0000-4000-8000-000000000001'),false,'other tenant cannot complete task');
reset role;
select * from finish();
rollback;
