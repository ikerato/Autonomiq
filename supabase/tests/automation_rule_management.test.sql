begin;
create extension if not exists pgtap;
select plan(13);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
 ('93000000-0000-4000-8000-000000000001','authenticated','authenticated','rules-owner@test.invalid','',now(),now(),now()),
 ('93000000-0000-4000-8000-000000000002','authenticated','authenticated','rules-other@test.invalid','',now(),now(),now());
insert into public.companies(id,name,owner_id) values
 ('94000000-0000-4000-8000-000000000001','Rules owner company','93000000-0000-4000-8000-000000000001'),
 ('94000000-0000-4000-8000-000000000002','Rules other company','93000000-0000-4000-8000-000000000002');
select has_function('public','save_automation_rule',ARRAY['uuid','uuid','text','text','text','jsonb','jsonb','text'],'owner rule editor RPC exists');
select ok(not has_table_privilege('authenticated','public.automation_rules','insert'),'authenticated cannot insert rules directly');
select ok(not has_table_privilege('authenticated','public.automation_rules','update'),'authenticated cannot update rules directly');
select ok(not has_function_privilege('anon','public.save_automation_rule(uuid,uuid,text,text,text,jsonb,jsonb,text)','execute'),'anon cannot call rule editor');
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000001',true);
select ok(public.save_automation_rule(
 '94000000-0000-4000-8000-000000000001',null,'Follow up high priority','Create an internal follow-up',
 'request.created','{"status_in":["pending"],"priority_in":["high"]}'::jsonb,
 '{"title":"Review new high-priority request","description":"Contact the customer after owner review."}'::jsonb,'draft') is not null,
 'owner can create a validated draft rule');
select is((select count(*)::integer from public.automation_rules where company_id='94000000-0000-4000-8000-000000000001'),1,'rule belongs to owner company');
select is((select status from public.automation_rules where company_id='94000000-0000-4000-8000-000000000001'),'draft','rule starts in draft');
select ok(exists(select 1 from public.automation_audit_events where company_id='94000000-0000-4000-8000-000000000001' and event_type='automation.rule_created' and actor_id='93000000-0000-4000-8000-000000000001'),'rule creation is audited');
select throws_ok($$select public.save_automation_rule('94000000-0000-4000-8000-000000000001',null,'Bad rule',null,'request.created','{"unexpected":true}'::jsonb,'{"title":"Task"}'::jsonb,'draft')$$,'22023',null,'unsupported condition keys are rejected');
select throws_ok($$select public.save_automation_rule('94000000-0000-4000-8000-000000000001',null,'Bad rule',null,'request.created','{}'::jsonb,'{"title":"Send WhatsApp","provider":"whatsapp"}'::jsonb,'draft')$$,'22023',null,'provider side effects are not an allowed action');
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000002',true);
select is(public.save_automation_rule('94000000-0000-4000-8000-000000000001',null,'Cross tenant',null,'request.created','{}','{"title":"Task"}','draft'),null::uuid,'other tenant cannot create a rule for this company');
reset role;
set local role service_role;
select is((select count(*)::integer from public.automation_rules where company_id='94000000-0000-4000-8000-000000000001'),1,'cross-tenant attempt leaves rules unchanged');
select is((select count(*)::integer from public.automation_rules where company_id='94000000-0000-4000-8000-000000000002'),0,'other company remains untouched');
reset role;
select * from finish();
rollback;
