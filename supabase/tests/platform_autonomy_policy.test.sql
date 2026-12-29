begin;
create extension if not exists pgtap;
select plan(17);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
('94000000-0000-4000-8000-000000000001','authenticated','authenticated','autonomy-owner@test.invalid','',now(),now(),now()),
('94000000-0000-4000-8000-000000000002','authenticated','authenticated','autonomy-non-owner@test.invalid','',now(),now(),now());

insert into public.platform_memberships(user_id,role,status,revoked_at)
values ('94000000-0000-4000-8000-000000000001','platform_owner','active',null);

select has_table('public','platform_autonomy_policies','private autonomy policy ledger exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_autonomy_policies'::regclass),'policy ledger has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_autonomy_policies','select'),'authenticated cannot inspect signed policy ledger');
select ok(not has_table_privilege('anon','public.platform_autonomy_policies','select'),'anon cannot inspect signed policy ledger');
select has_function('public','issue_platform_autonomy_policy',ARRAY['uuid','text','text','jsonb','timestamp with time zone'],'policy issuance RPC exists');
select has_function('public','revoke_platform_autonomy_policy',ARRAY['uuid'],'policy revocation RPC exists');
select ok(not has_function_privilege('authenticated','public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)','execute'),'authenticated cannot issue policies directly');
select ok(not has_function_privilege('authenticated','public.revoke_platform_autonomy_policy(uuid)','execute'),'authenticated cannot revoke policies directly');
select ok(has_function_privilege('service_role','public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)','execute'),'service role can issue through RPC');
select ok(has_function_privilege('service_role','public.revoke_platform_autonomy_policy(uuid)','execute'),'service role can revoke through RPC');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select is(public.issue_platform_autonomy_policy(
 '94000000-0000-4000-8000-000000000002','AUP-11111111111111111111111111111111',repeat('a',64),
 jsonb_build_object('policyId','AUP-11111111111111111111111111111111','ownerSubject','94000000-0000-4000-8000-000000000002',
 'repository','ikerato/Autonomiq','branch','feature/auth-recovery-test',
 'sourceCommitSha',repeat('a',40),'expiresAt',(extract(epoch from (date_trunc('milliseconds', now()+interval '1 day')))*1000)::bigint),
 date_trunc('milliseconds', now()+interval '1 day')
),false,'non-owner cannot issue a policy');
select is(public.issue_platform_autonomy_policy(
 '94000000-0000-4000-8000-000000000001','AUP-22222222222222222222222222222222',repeat('b',64),
 jsonb_build_object('policyId','AUP-22222222222222222222222222222222','ownerSubject','94000000-0000-4000-8000-000000000001',
 'repository','ikerato/Autonomiq','branch','feature/auth-recovery-test',
 'sourceCommitSha',repeat('a',40),'expiresAt',(extract(epoch from (date_trunc('milliseconds', now()+interval '1 day')))*1000)::bigint),
 date_trunc('milliseconds', now()+interval '1 day')
),true,'active platform owner can issue bounded policy');
select is(public.issue_platform_autonomy_policy(
 '94000000-0000-4000-8000-000000000001','AUP-33333333333333333333333333333333',repeat('c',64),
 jsonb_build_object('policyId','AUP-33333333333333333333333333333333','ownerSubject','94000000-0000-4000-8000-000000000001',
 'repository','ikerato/Autonomiq','branch','feature/auth-recovery-test',
 'sourceCommitSha',repeat('a',40),'expiresAt',(extract(epoch from (date_trunc('milliseconds', now()+interval '1 day')))*1000)::bigint),
 date_trunc('milliseconds', now()+interval '1 day')
),true,'reissuing atomically rotates prior active policy');
select is((select count(*)::integer from public.platform_autonomy_policies where owner_user_id='94000000-0000-4000-8000-000000000001' and status='active'),1,'only one active policy per owner');
select is((select count(*)::integer from public.platform_autonomy_policies where policy_id='AUP-22222222222222222222222222222222' and status='revoked'),1,'previous policy is revoked during rotation');
select is(public.revoke_platform_autonomy_policy('94000000-0000-4000-8000-000000000001'),true,'owner policy can be revoked');
select is((select count(*)::integer from public.platform_autonomy_policies where owner_user_id='94000000-0000-4000-8000-000000000001' and status='active'),0,'revocation leaves no active policy');

reset role;
select * from finish();
rollback;
