begin;
create extension if not exists pgtap;
select plan(14);

select has_table('public','platform_agent_ingest_nonces','private agent replay ledger exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_agent_ingest_nonces'::regclass),'agent replay ledger has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_agent_ingest_nonces','select'),'authenticated cannot inspect replay nonces');
select ok(not has_table_privilege('service_role','public.platform_agent_ingest_nonces','insert'),'service role cannot bypass the atomic ingestion RPC');
select ok(has_function_privilege('service_role','public.ingest_platform_development_proposal_review(text,jsonb)','execute'),'service role can call the atomic ingestion RPC');
select ok(not has_function_privilege('authenticated','public.ingest_platform_development_proposal_review(text,jsonb)','execute'),'authenticated cannot call the ingestion RPC');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select is(public.ingest_platform_development_proposal_review(
  repeat('a',64),
  jsonb_build_object(
    'version',1,'reviewId','REV-RPC-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-RPC-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('e',40),
      'taskId','DEVAGENT-001','summary','Prepare one safe documentation proposal.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('a',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('b',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md',
      'baseBlobSha',repeat('a',40),'proposedBlobSha',repeat('d',40),
      'content','AUTONOMIQ development agent preview','changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('c',64)
  )
),true,'atomic RPC consumes nonce and persists a scoped review');

select is(public.ingest_platform_development_proposal_review(
  repeat('a',64),
  jsonb_build_object('reviewId','REV-RPC-001')
),false,'replayed nonce is rejected before duplicate processing');

select is(public.ingest_platform_development_proposal_review(
  repeat('b',64),
  jsonb_build_object(
    'version',1,'reviewId','REV-RPC-001','status','awaiting_owner_review',
    'createdAt',1800000000000,
    'proposal',jsonb_build_object(
      'version',1,'proposalId','PROP-RPC-001','repository','ikerato/Autonomiq',
      'branch','feature/auth-recovery-test','baseSha',repeat('e',40),
      'taskId','DEVAGENT-001','summary','Prepare one safe documentation proposal.',
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('a',40),
      'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
    ),
    'proposalSha256',repeat('b',64),
    'preview',jsonb_build_object(
      'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md',
      'baseBlobSha',repeat('a',40),'proposedBlobSha',repeat('d',40),
      'content','AUTONOMIQ development agent preview','changedLines',2,'diffHunks',1
    ),
    'approvalRequired',true,'executionAllowed',false,
    'sideEffectsPerformed',false,'recordSha256',repeat('c',64)
  )
),false,'a valid duplicate proposal is rejected after consuming its fresh nonce');

select throws_ok($sql$
  select public.ingest_platform_development_proposal_review(
    repeat('c',64),
    jsonb_build_object(
      'version',1,'reviewId','REV-RPC-002','status','awaiting_owner_review',
      'createdAt',1800000000000,
      'proposal',jsonb_build_object(
        'version',1,'proposalId','PROP-RPC-002','repository','ikerato/Autonomiq',
        'branch','feature/auth-recovery-test','baseSha',repeat('e',40),
        'taskId','DEVAGENT-001','summary','Prepare one safe documentation proposal.',
        'path','scripts/unauthorized/file.cjs','baseBlobSha',repeat('a',40),
        'unifiedDiff','diff --git a/scripts/unauthorized/file.cjs b/scripts/unauthorized/file.cjs'
      ),
      'proposalSha256',repeat('1',64),'recordSha256',repeat('2',64),
      'preview',jsonb_build_object(
        'path','scripts/unauthorized/file.cjs','baseBlobSha',repeat('a',40),
        'proposedBlobSha',repeat('d',40),'content','preview','changedLines',2,'diffHunks',1
      ),
      'approvalRequired',true,'executionAllowed',false,'sideEffectsPerformed',false
    )
  )
$sql$::text,'23514'::char(5),NULL::text,'RPC rejects a proposal outside task allowlist');

reset role;
select is((select count(*)::integer from public.platform_agent_ingest_nonces),2,'first and duplicate authenticated requests consume two nonces');
select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-RPC-001'),1,'review row is inserted once');
select is((select count(*)::integer from public.platform_agent_ingest_nonces),2,'invalid proposal constraint failure rolls back only its nonce');
select is((select status from public.platform_development_tasks where task_id='DEVAGENT-001'),'blocked','ingestion does not unblock development task');
select * from finish();
rollback;
