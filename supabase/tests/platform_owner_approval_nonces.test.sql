begin;
create extension if not exists pgtap;
select plan(30);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
('93000000-0000-4000-8000-000000000001','authenticated','authenticated','platform-owner@test.invalid','',now(),now(),now()),
('93000000-0000-4000-8000-000000000002','authenticated','authenticated','platform-revoked@test.invalid','',now(),now(),now()),
('93000000-0000-4000-8000-000000000003','authenticated','authenticated','platform-not-owner@test.invalid','',now(),now(),now());

insert into public.platform_memberships(user_id,role,status,revoked_at)
values
('93000000-0000-4000-8000-000000000001','platform_owner','active',null),
('93000000-0000-4000-8000-000000000002','platform_owner','revoked',clock_timestamp());

insert into public.platform_development_tasks(task_id,repository,branch,status,allowed_paths)
values ('DEVAGENT-NONCE-SQL-001','ikerato/Autonomiq','feature/auth-recovery-test','pending',array['tests/']);

insert into public.platform_development_proposal_reviews(
 review_id,task_id,repository,branch,base_sha,path,proposal_sha256,record_sha256,status,record_payload
) values (
 'REV-NONCE-SQL-001','DEVAGENT-NONCE-SQL-001','ikerato/Autonomiq','feature/auth-recovery-test',
 repeat('1',40),'tests/nonce-sql.test.sql',repeat('b',64),repeat('c',64),'awaiting_owner_review',
 jsonb_build_object(
  'version',1,'reviewId','REV-NONCE-SQL-001','status','awaiting_owner_review',
  'createdAt',floor(extract(epoch from clock_timestamp())*1000)::bigint,
  'proposal',jsonb_build_object(
   'version',1,'proposalId','PROP-NONCE-SQL-001','repository','ikerato/Autonomiq',
   'branch','feature/auth-recovery-test','baseSha',repeat('1',40),
   'taskId','DEVAGENT-NONCE-SQL-001','summary','SQL nonce approval integration test',
   'path','tests/nonce-sql.test.sql','baseBlobSha',repeat('2',40),'unifiedDiff','synthetic test diff'
  ),
  'proposalSha256',repeat('b',64),
  'preview',jsonb_build_object(
   'path','tests/nonce-sql.test.sql','baseBlobSha',repeat('2',40),
   'proposedBlobSha',repeat('3',40),'content','synthetic preview','changedLines',1,'diffHunks',1
  ),
  'approvalRequired',true,'executionAllowed',false,'sideEffectsPerformed',false,
  'recordSha256',repeat('c',64)
 )
);

select has_table('public','platform_memberships','private platform membership table exists');
select has_table('public','platform_approval_nonces','approval nonce ledger exists');
select has_table('public','platform_development_tasks','server-side development task registry exists');
select is((select status from public.platform_development_tasks where task_id = 'DEVAGENT-001'),'blocked','initial development task remains blocked');
select ok((select relrowsecurity from pg_class where oid='public.platform_development_tasks'::regclass),'development task registry has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_development_tasks','select'),'authenticated users cannot alter or read task eligibility registry');
select has_function('public','issue_platform_approval',ARRAY['uuid','bytea','text','text','timestamp with time zone'],'approval issuance RPC exists');
select has_function('public','consume_platform_approval_nonce',ARRAY['uuid','bytea','text','text','text','text','text'],'scoped approval consumption RPC exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_memberships'::regclass),'platform memberships has RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.platform_approval_nonces'::regclass),'nonce ledger has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_memberships','select'),'authenticated users cannot read platform memberships');
select ok(not has_table_privilege('authenticated','public.platform_approval_nonces','select'),'authenticated users cannot read nonce ledger');
select ok(not has_function_privilege('authenticated','public.issue_platform_approval(uuid,bytea,text,text,timestamptz)','execute'),'authenticated users cannot issue approvals directly');
select ok(not has_function_privilege('authenticated','public.consume_platform_approval_nonce(uuid,bytea,text,text,text,text,text)','execute'),'authenticated users cannot consume approvals directly');
select ok(has_function_privilege('service_role','public.issue_platform_approval(uuid,bytea,text,text,timestamptz)','execute'),'service role can issue approvals');
select ok(has_function_privilege('service_role','public.consume_platform_approval_nonce(uuid,bytea,text,text,text,text,text)','execute'),'service role can consume approvals');
select ok(has_table_privilege('service_role','public.platform_approval_nonces','select'),'service role can read the nonce ledger for audit');
select ok(not has_table_privilege('service_role','public.platform_approval_nonces','insert'),'service role cannot insert nonce rows outside the issuance RPC');
select ok(not has_table_privilege('service_role','public.platform_approval_nonces','update'),'service role cannot update nonce rows outside the consumption RPC');
select ok(not has_table_privilege('service_role','public.platform_approval_nonces','delete'),'service role cannot delete replay-protection tombstones');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000003',decode(repeat('0',64),'hex'),
 'APR-OWNER-001',repeat('a',64),clock_timestamp()+interval '5 minutes'
),false,'non-member cannot issue an approval');
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000001',decode(repeat('1',64),'hex'),
 'APR-OWNER-002',repeat('b',64),clock_timestamp()+interval '5 minutes'
),true,'active platform owner can issue an approval');
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000001',decode(repeat('2',64),'hex'),
 'APR-OWNER-002',repeat('c',64),clock_timestamp()+interval '5 minutes'
),false,'duplicate approval ID cannot be issued');
select is(public.consume_platform_approval_nonce(
 '93000000-0000-4000-8000-000000000001',decode(repeat('1',64),'hex'),
 'APR-OWNER-002',repeat('b',64),'REV-NONCE-SQL-001',
 'DEVAGENT-NONCE-SQL-001','tests/nonce-sql.test.sql'
),true,'matching unexpired approval with pending task and review can be consumed');
select is(public.consume_platform_approval_nonce(
 '93000000-0000-4000-8000-000000000001',decode(repeat('1',64),'hex'),
 'APR-OWNER-002',repeat('b',64),'REV-NONCE-SQL-001',
 'DEVAGENT-NONCE-SQL-001','tests/nonce-sql.test.sql'
),false,'consumed approval cannot be replayed');
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000001',decode(repeat('3',64),'hex'),
 'APR-OWNER-003',repeat('d',64),clock_timestamp()-interval '1 second'
),false,'expired approval cannot be issued');
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000001',decode(repeat('4',64),'hex'),
 'APR-OWNER-004',repeat('e',64),clock_timestamp()+interval '16 minutes'
),false,'approval beyond maximum lifetime cannot be issued');
select is(public.consume_platform_approval_nonce(
 '93000000-0000-4000-8000-000000000003',decode(repeat('5',64),'hex'),
 'APR-OWNER-005',repeat('f',64),'REV-NONCE-SQL-001',
 'DEVAGENT-NONCE-SQL-001','tests/nonce-sql.test.sql'
),false,'non-member cannot consume an approval');
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000002',decode(repeat('6',64),'hex'),
 'APR-OWNER-006',repeat('a',64),clock_timestamp()+interval '5 minutes'
),false,'revoked owner cannot issue an approval');
select set_config('request.jwt.claim.role','authenticated',true);
select is(public.issue_platform_approval(
 '93000000-0000-4000-8000-000000000001',decode(repeat('7',64),'hex'),
 'APR-OWNER-007',repeat('b',64),clock_timestamp()+interval '5 minutes'
),false,'non-service role claim is rejected');

reset role;
select * from finish();
rollback;
