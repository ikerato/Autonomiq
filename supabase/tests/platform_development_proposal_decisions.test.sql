begin;
create extension if not exists pgtap;
select plan(13);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at) values
('94000000-0000-4000-8000-000000000001','authenticated','authenticated','decision-owner@test.invalid','',now(),now(),now()),
('94000000-0000-4000-8000-000000000002','authenticated','authenticated','decision-outsider@test.invalid','',now(),now(),now());

insert into public.platform_memberships(user_id,role,status,revoked_at)
values ('94000000-0000-4000-8000-000000000001','platform_owner','active',null);

insert into public.platform_development_tasks(task_id,repository,branch,status,allowed_paths)
values ('DEVAGENT-DECISION-SQL-001','ikerato/Autonomiq','feature/auth-recovery-test','pending',array['tests/']);

insert into public.platform_development_proposal_reviews(
 review_id,task_id,repository,branch,base_sha,path,proposal_sha256,record_sha256,status,record_payload
) values (
 'REV-DECISION-SQL-001','DEVAGENT-DECISION-SQL-001','ikerato/Autonomiq','feature/auth-recovery-test',
 repeat('1',40),'tests/decision-sql.test.sql',repeat('b',64),repeat('c',64),'awaiting_owner_review',
 jsonb_build_object(
  'version',1,'reviewId','REV-DECISION-SQL-001','status','awaiting_owner_review',
  'createdAt',floor(extract(epoch from clock_timestamp())*1000)::bigint,
  'proposal',jsonb_build_object(
   'version',1,'proposalId','PROP-DECISION-SQL-001','repository','ikerato/Autonomiq',
   'branch','feature/auth-recovery-test','baseSha',repeat('1',40),
   'taskId','DEVAGENT-DECISION-SQL-001','summary','SQL owner decision integration test',
   'path','tests/decision-sql.test.sql','baseBlobSha',repeat('2',40),'unifiedDiff','synthetic test diff'
  ),
  'proposalSha256',repeat('b',64),
  'preview',jsonb_build_object(
   'path','tests/decision-sql.test.sql','baseBlobSha',repeat('2',40),
   'proposedBlobSha',repeat('3',40),'content','synthetic preview','changedLines',1,'diffHunks',1
  ),
  'approvalRequired',true,'executionAllowed',false,'sideEffectsPerformed',false,
  'recordSha256',repeat('c',64)
 )
);

select has_table('public','platform_development_proposal_review_decisions','append-only decision ledger exists');
select has_function('public','decide_platform_development_proposal_review',ARRAY['uuid','text','text','text','text'],'owner decision RPC exists');
select ok(not has_table_privilege('authenticated','public.platform_development_proposal_review_decisions','select'),'authenticated users cannot read decision ledger');
select ok(not has_function_privilege('authenticated','public.decide_platform_development_proposal_review(uuid,text,text,text,text)','execute'),'authenticated users cannot invoke decision RPC');
select ok(has_function_privilege('service_role','public.decide_platform_development_proposal_review(uuid,text,text,text,text)','execute'),'service role can invoke decision RPC');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.issue_platform_approval(
 '94000000-0000-4000-8000-000000000001',decode(repeat('9',64),'hex'),
 'APR-DECISION-SQL-001',repeat('b',64),clock_timestamp()+interval '5 minutes'
),true,'active owner can issue an approval before decision');

select is(public.decide_platform_development_proposal_review(
 '94000000-0000-4000-8000-000000000001','REV-DECISION-SQL-001',
 'DEVAGENT-DECISION-SQL-001','rejected','Rejected after security review'
),true,'active owner can reject an awaiting proposal');

select is(public.decide_platform_development_proposal_review(
 '94000000-0000-4000-8000-000000000001','REV-DECISION-SQL-001',
 'DEVAGENT-DECISION-SQL-001','withdrawn','Duplicate terminal decision'
),false,'a review cannot receive a second terminal decision');

select is(public.consume_platform_approval_nonce(
 '94000000-0000-4000-8000-000000000001',decode(repeat('9',64),'hex'),
 'APR-DECISION-SQL-001',repeat('b',64),'REV-DECISION-SQL-001',
 'DEVAGENT-DECISION-SQL-001','tests/decision-sql.test.sql'
),false,'a rejected proposal cannot consume an already-issued approval');

select is((select status from public.platform_development_proposal_reviews
 where review_id='REV-DECISION-SQL-001'),'awaiting_owner_review',
 'original signed review row remains immutable after decision');

select is((select count(*)::integer from public.platform_development_proposal_review_decisions
 where review_id='REV-DECISION-SQL-001'),1,'exactly one terminal decision is retained');

select is(public.decide_platform_development_proposal_review(
 '94000000-0000-4000-8000-000000000002','REV-DECISION-SQL-001',
 'DEVAGENT-DECISION-SQL-001','withdrawn','Unauthorized owner attempt'
),false,'non-owner cannot decide a proposal');

select is(public.decide_platform_development_proposal_review(
 '94000000-0000-4000-8000-000000000001','REV-DECISION-SQL-001',
 'DEVAGENT-DECISION-SQL-001','rejected','short'
),false,'decision reason must meet minimum length');

reset role;
select * from finish();
rollback;
