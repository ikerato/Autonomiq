begin;
create extension if not exists pgtap;
select plan(27);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at)
values ('95000000-0000-4000-8000-000000000001','authenticated','authenticated','runner-attestation-owner@test.invalid','',now(),now(),now());
insert into public.platform_memberships(user_id,role,status,revoked_at)
values ('95000000-0000-4000-8000-000000000001','platform_owner','active',null);

select has_table('public','platform_autonomy_runner_attestations','private runner attestation ledger exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_autonomy_runner_attestations'::regclass),'runner attestation ledger has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_autonomy_runner_attestations','select'),'authenticated cannot inspect runner attestations');
select ok(not has_table_privilege('anon','public.platform_autonomy_runner_attestations','select'),'anon cannot inspect runner attestations');
select ok(not has_table_privilege('service_role','public.platform_autonomy_runner_attestations','insert'),'service role cannot bypass the atomic attestation RPC');
select ok(not has_table_privilege('service_role','public.platform_autonomy_runner_attestations','select'),'service role cannot read attestation ledger directly');
select has_function('public','record_platform_autonomy_runner_attestation',ARRAY[
 'text','uuid','text','text','text','text','text','text','text','text','text','text','text','text','text','text','integer','timestamp with time zone','timestamp with time zone'
],'atomic OIDC attestation RPC exists');
select ok(not has_function_privilege('authenticated','public.record_platform_autonomy_runner_attestation(text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz)','execute'),'authenticated cannot record runner attestations');
select ok(has_function_privilege('service_role','public.record_platform_autonomy_runner_attestation(text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz)','execute'),'service role can record runner attestations');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

-- Diagnostic-only visibility for the policy issuance gate. Does not mutate state or weaken checks.
with fixture as (
  select
    '95000000-0000-4000-8000-000000000001'::uuid as owner_id,
    'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'::text as policy_id,
    repeat('a',64) as policy_hash,
    date_trunc('milliseconds', now()+interval '1 day') as expiry,
    jsonb_build_object(
      'version',1,
      'policyId','AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      'repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test',
      'sourceCommitSha',repeat('a',40),
      'ownerSubject','95000000-0000-4000-8000-000000000001',
      'issuedAt',(extract(epoch from date_trunc('milliseconds',now()))*1000)::bigint,
      'expiresAt',(extract(epoch from date_trunc('milliseconds',now()+interval '1 day'))*1000)::bigint,
      'maxTasksPerRun',1,'maxFilesPerTask',1,'maxChangedLines',40,'maxRetries',1,
      'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
      'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
    ) as payload
)
select
  auth.role() as diagnostic_auth_role,
  f.owner_id,
  exists(select 1 from auth.users u where u.id=f.owner_id) as owner_user_exists,
  exists(select 1 from public.platform_memberships m where m.user_id=f.owner_id and m.role='platform_owner' and m.status='active' and m.revoked_at is null) as active_owner_membership,
  f.policy_id ~ '^AUP-[A-F0-9]{32}$' as policy_id_valid,
  f.policy_hash ~ '^[a-f0-9]{64}$' as policy_hash_valid,
  jsonb_typeof(f.payload) = 'object' as payload_is_object,
  f.expiry > clock_timestamp() as expiry_is_future,
  f.expiry <= clock_timestamp()+interval '30 days' as expiry_within_30_days,
  f.payload->>'policyId' = f.policy_id as payload_policy_id_matches,
  f.payload->>'ownerSubject' = f.owner_id::text as payload_owner_matches,
  f.payload->>'repository' = 'ikerato/Autonomiq' as payload_repository_matches,
  f.payload->>'branch' = 'feature/auth-recovery-test' as payload_branch_matches,
  f.payload->>'sourceCommitSha' ~ '^[a-f0-9]{40}$' as payload_commit_sha_valid,
  exists(select 1 from public.platform_autonomy_policies p where p.policy_id=f.policy_id) as policy_id_already_exists,
  exists(select 1 from public.platform_autonomy_policies p where p.owner_user_id=f.owner_id and p.status='active') as owner_already_has_active_policy
from fixture f;

select is(public.issue_platform_autonomy_policy(
  '95000000-0000-4000-8000-000000000001',
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  repeat('a',64),
  jsonb_build_object(
    'version',1,
    'policyId','AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'repository','ikerato/Autonomiq',
    'branch','feature/auth-recovery-test',
    'sourceCommitSha',repeat('a',40),
    'ownerSubject','95000000-0000-4000-8000-000000000001',
    'issuedAt',(extract(epoch from date_trunc('milliseconds',now()))*1000)::bigint,
    'expiresAt',(extract(epoch from date_trunc('milliseconds',now()+interval '1 day'))*1000)::bigint,
    'maxTasksPerRun',1,'maxFilesPerTask',1,'maxChangedLines',40,'maxRetries',1,
    'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
    'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
  ),
  date_trunc('milliseconds',now()+interval '1 day')
),true,'active owner can issue a bounded policy for runner attestation');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),true,'valid signed-runner claims can be recorded by the service-only RPC');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),1,'one attestation is stored without the raw OIDC token');
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'replayed OIDC jti is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-223456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'a second token for the same workflow run attempt is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-323456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('b',40),'workflow_dispatch','github-hosted','52550000001',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'workflow SHA must match the commit SHA');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-423456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'push','github-hosted','52550000002',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only manually dispatched workflow runs are accepted in the initial pilot');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-523456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/main',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000003',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the exact development branch is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-623456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/other.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000004',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the dedicated workflow path is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-723456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','self-hosted','52550000005',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only GitHub-hosted runners are accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-823456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000006',1,
  clock_timestamp()-interval '20 minutes',clock_timestamp()-interval '10 minutes'
),false,'expired OIDC tokens are rejected');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-1','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000008',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),true,'first OIDC proposal stores one review');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-2','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000009',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),false,'duplicate OIDC proposal is rejected but its JTI is consumed');
 
reset role;

select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),3,
  'both valid OIDC JTIs remain consumed even though only one duplicate proposal review is stored');
select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-OIDC-DUP-001'),1,
  'OIDC duplicate ingestion does not create a second proposal review');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.revoke_platform_autonomy_policy('95000000-0000-4000-8000-000000000001'),true,'owner policy can be revoked');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-923456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000007',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'revoked policy cannot attest a runner');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations),3,'invalid and replayed attestations add no rows; the two valid OIDC proposal attempts each consume one JTI');

reset role;
select * from finish();
rollback;
 as policy_id_valid,
  f.policy_hash ~ '^[a-f0-9]{64}
  '95000000-0000-4000-8000-000000000001',
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  repeat('a',64),
  jsonb_build_object(
    'version',1,
    'policyId','AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'repository','ikerato/Autonomiq',
    'branch','feature/auth-recovery-test',
    'sourceCommitSha',repeat('a',40),
    'ownerSubject','95000000-0000-4000-8000-000000000001',
    'issuedAt',(extract(epoch from date_trunc('milliseconds',now()))*1000)::bigint,
    'expiresAt',(extract(epoch from expiry.ts)*1000)::bigint,
    'maxTasksPerRun',1,'maxFilesPerTask',1,'maxChangedLines',40,'maxRetries',1,
    'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
    'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
  ),
  expiry.ts
),true,'active owner can issue a bounded policy for runner attestation') from expiry;

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),true,'valid signed-runner claims can be recorded by the service-only RPC');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),1,'one attestation is stored without the raw OIDC token');
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'replayed OIDC jti is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-223456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'a second token for the same workflow run attempt is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-323456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('b',40),'workflow_dispatch','github-hosted','52550000001',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'workflow SHA must match the commit SHA');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-423456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'push','github-hosted','52550000002',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only manually dispatched workflow runs are accepted in the initial pilot');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-523456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/main',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000003',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the exact development branch is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-623456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/other.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000004',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the dedicated workflow path is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-723456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','self-hosted','52550000005',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only GitHub-hosted runners are accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-823456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000006',1,
  clock_timestamp()-interval '20 minutes',clock_timestamp()-interval '10 minutes'
),false,'expired OIDC tokens are rejected');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-1','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000008',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),true,'first OIDC proposal stores one review');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-2','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000009',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),false,'duplicate OIDC proposal is rejected but its JTI is consumed');
 
reset role;

select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),3,
  'both valid OIDC JTIs remain consumed even though only one duplicate proposal review is stored');
select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-OIDC-DUP-001'),1,
  'OIDC duplicate ingestion does not create a second proposal review');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.revoke_platform_autonomy_policy('95000000-0000-4000-8000-000000000001'),true,'owner policy can be revoked');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-923456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000007',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'revoked policy cannot attest a runner');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations),3,'invalid and replayed attestations add no rows; the two valid OIDC proposal attempts each consume one JTI');

reset role;
select * from finish();
rollback;
 as policy_hash_valid,
  jsonb_typeof(f.payload)='object' as payload_is_object,
  f.expiry > clock_timestamp() as expiry_is_future,
  f.expiry <= clock_timestamp()+interval '30 days' as expiry_within_limit,
  f.payload->>'policyId'=f.policy_id as payload_policy_id_matches,
  f.payload->>'ownerSubject'=f.owner_id::text as payload_owner_matches,
  f.payload->>'repository'='ikerato/Autonomiq' as payload_repository_matches,
  f.payload->>'branch'='feature/auth-recovery-test' as payload_branch_matches,
  f.payload->>'sourceCommitSha' ~ '^[a-f0-9]{40}
  '95000000-0000-4000-8000-000000000001',
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  repeat('a',64),
  jsonb_build_object(
    'version',1,
    'policyId','AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'repository','ikerato/Autonomiq',
    'branch','feature/auth-recovery-test',
    'sourceCommitSha',repeat('a',40),
    'ownerSubject','95000000-0000-4000-8000-000000000001',
    'issuedAt',(extract(epoch from date_trunc('milliseconds',now()))*1000)::bigint,
    'expiresAt',(extract(epoch from expiry.ts)*1000)::bigint,
    'maxTasksPerRun',1,'maxFilesPerTask',1,'maxChangedLines',40,'maxRetries',1,
    'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
    'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
  ),
  expiry.ts
),true,'active owner can issue a bounded policy for runner attestation') from expiry;

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),true,'valid signed-runner claims can be recorded by the service-only RPC');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),1,'one attestation is stored without the raw OIDC token');
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'replayed OIDC jti is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-223456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'a second token for the same workflow run attempt is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-323456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('b',40),'workflow_dispatch','github-hosted','52550000001',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'workflow SHA must match the commit SHA');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-423456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'push','github-hosted','52550000002',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only manually dispatched workflow runs are accepted in the initial pilot');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-523456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/main',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000003',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the exact development branch is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-623456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/other.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000004',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the dedicated workflow path is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-723456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','self-hosted','52550000005',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only GitHub-hosted runners are accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-823456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000006',1,
  clock_timestamp()-interval '20 minutes',clock_timestamp()-interval '10 minutes'
),false,'expired OIDC tokens are rejected');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-1','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000008',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),true,'first OIDC proposal stores one review');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-2','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000009',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),false,'duplicate OIDC proposal is rejected but its JTI is consumed');
 
reset role;

select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),3,
  'both valid OIDC JTIs remain consumed even though only one duplicate proposal review is stored');
select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-OIDC-DUP-001'),1,
  'OIDC duplicate ingestion does not create a second proposal review');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.revoke_platform_autonomy_policy('95000000-0000-4000-8000-000000000001'),true,'owner policy can be revoked');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-923456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000007',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'revoked policy cannot attest a runner');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations),3,'invalid and replayed attestations add no rows; the two valid OIDC proposal attempts each consume one JTI');

reset role;
select * from finish();
rollback;
 as payload_source_commit_valid,
  exists(select 1 from public.platform_autonomy_policies p where p.policy_id=f.policy_id) as policy_id_already_exists,
  exists(select 1 from public.platform_autonomy_policies p where p.owner_user_id=f.owner_id and p.status='active') as owner_already_has_active_policy
from fixture f;

with expiry as (
  select date_trunc('milliseconds', now()+interval '1 day') as ts
)
select is(public.issue_platform_autonomy_policy(
  '95000000-0000-4000-8000-000000000001',
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  repeat('a',64),
  jsonb_build_object(
    'version',1,
    'policyId','AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    'repository','ikerato/Autonomiq',
    'branch','feature/auth-recovery-test',
    'sourceCommitSha',repeat('a',40),
    'ownerSubject','95000000-0000-4000-8000-000000000001',
    'issuedAt',(extract(epoch from date_trunc('milliseconds',now()))*1000)::bigint,
    'expiresAt',(extract(epoch from expiry.ts)*1000)::bigint,
    'maxTasksPerRun',1,'maxFilesPerTask',1,'maxChangedLines',40,'maxRetries',1,
    'allowedPathPrefixes',jsonb_build_array('docs/','tests/','scripts/development-agent/'),
    'allowedOperations',jsonb_build_array('isolated_patch','run_tests','generate_report')
  ),
  expiry.ts
),true,'active owner can issue a bounded policy for runner attestation') from expiry;

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),true,'valid signed-runner claims can be recorded by the service-only RPC');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),1,'one attestation is stored without the raw OIDC token');
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-123456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'replayed OIDC jti is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-223456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000000',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'a second token for the same workflow run attempt is rejected');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-323456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('b',40),'workflow_dispatch','github-hosted','52550000001',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'workflow SHA must match the commit SHA');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-423456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'push','github-hosted','52550000002',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only manually dispatched workflow runs are accepted in the initial pilot');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-523456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/main',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000003',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the exact development branch is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-623456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/other.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000004',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only the dedicated workflow path is accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-723456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','self-hosted','52550000005',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'only GitHub-hosted runners are accepted');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-823456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000006',1,
  clock_timestamp()-interval '20 minutes',clock_timestamp()-interval '10 minutes'
),false,'expired OIDC tokens are rejected');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-1','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000008',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),true,'first OIDC proposal stores one review');

select is(public.ingest_platform_development_proposal_review_oidc(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-oidc-duplicate-2','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000009',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds',
  jsonb_build_object(
    'version',1,'reviewId','REV-OIDC-DUP-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-OIDC-DUP-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('a',40),
      'taskId','DEVAGENT-001','summary','Store one attested proposal for duplicate testing.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('f',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('b',40),
      'proposedBlobSha',repeat('c',40),'content','OIDC proposal preview',
      'changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('e',64)
  )
),false,'duplicate OIDC proposal is rejected but its JTI is consumed');
 
reset role;

select is((select count(*)::integer from public.platform_autonomy_runner_attestations where owner_user_id='95000000-0000-4000-8000-000000000001'),3,
  'both valid OIDC JTIs remain consumed even though only one duplicate proposal review is stored');
select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-OIDC-DUP-001'),1,
  'OIDC duplicate ingestion does not create a second proposal review');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.revoke_platform_autonomy_policy('95000000-0000-4000-8000-000000000001'),true,'owner policy can be revoked');

select is(public.record_platform_autonomy_runner_attestation(
  'AUP-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','95000000-0000-4000-8000-000000000001',
  'synthetic-runner-jti-923456789','autonomiq-development-agent','ikerato/Autonomiq','1503359773',
  'ikerato','371124626','public','refs/heads/feature/auth-recovery-test',repeat('a',40),
  'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test',
  repeat('a',40),'workflow_dispatch','github-hosted','52550000007',1,
  clock_timestamp()-interval '10 seconds',clock_timestamp()+interval '240 seconds'
),false,'revoked policy cannot attest a runner');

reset role;
select is((select count(*)::integer from public.platform_autonomy_runner_attestations),3,'invalid and replayed attestations add no rows; the two valid OIDC proposal attempts each consume one JTI');

reset role;
select * from finish();
rollback;
