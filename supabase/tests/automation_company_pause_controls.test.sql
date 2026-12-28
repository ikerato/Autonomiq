begin;
create extension if not exists pgtap;
select plan(11);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
('91000000-0000-4000-8000-000000000001','authenticated','authenticated','pause-owner@test.invalid','',now(),now(),now()),
('91000000-0000-4000-8000-000000000002','authenticated','authenticated','pause-other@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values
('92000000-0000-4000-8000-000000000001','Pause owner company','91000000-0000-4000-8000-000000000001'),
('92000000-0000-4000-8000-000000000002','Pause other company','91000000-0000-4000-8000-000000000002');
select has_function('public','get_automation_control_status',ARRAY['uuid'],'control status RPC exists');
select has_function('public','set_automation_company_pause',ARRAY['uuid','boolean'],'company pause RPC exists');
select ok(not has_function_privilege('anon','public.set_automation_company_pause(uuid,boolean)','execute'),'anonymous cannot change company pause');
set local role service_role;
update public.automation_control_state set global_paused=true where singleton=true;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
select is(public.get_automation_control_status('92000000-0000-4000-8000-000000000001')->>'company_paused','true','missing company control defaults paused');
select is(public.get_automation_control_status('92000000-0000-4000-8000-000000000001')->>'global_paused','true','global emergency pause remains active');
select is(public.set_automation_company_pause('92000000-0000-4000-8000-000000000001',false),false,'global emergency pause blocks company resume');
select is(public.get_automation_control_status('92000000-0000-4000-8000-000000000001')->>'company_paused','true','company remains paused during global stop');
reset role;
set local role service_role;
update public.automation_control_state set global_paused=false where singleton=true;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
select is(public.set_automation_company_pause('92000000-0000-4000-8000-000000000001',false),true,'owner can resume own company when global stop is off');
select is(public.get_automation_control_status('92000000-0000-4000-8000-000000000001')->>'company_paused','false','company status reflects owner change');
select ok(exists(select 1 from public.automation_audit_events where company_id='92000000-0000-4000-8000-000000000001' and event_type='automation.company_unpaused' and actor_id='91000000-0000-4000-8000-000000000001'),'company control change audited');
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
select is(public.set_automation_company_pause('92000000-0000-4000-8000-000000000001',true),false,'other tenant cannot change company pause');
reset role;
select * from finish();
rollback;
