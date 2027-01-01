begin;
create extension if not exists pgtap;
select plan(18);

select has_table('public','platform_development_proposal_reviews','private development proposal review registry exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_development_proposal_reviews'::regclass),'proposal review registry has RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_development_proposal_reviews','select'),'authenticated users cannot read proposal reviews');
select ok(not has_table_privilege('authenticated','public.platform_development_proposal_reviews','insert'),'authenticated users cannot create proposal reviews');
select ok(not has_table_privilege('authenticated','public.platform_development_proposal_reviews','update'),'authenticated users cannot update proposal reviews');
select ok(has_table_privilege('service_role','public.platform_development_proposal_reviews','select'),'service role can read proposal reviews');
select ok(has_table_privilege('service_role','public.platform_development_proposal_reviews','insert'),'service role can create proposal reviews');
select ok(not has_table_privilege('service_role','public.platform_development_proposal_reviews','update'),'proposal review registry is append-only');
select is((select status from public.platform_development_tasks where task_id='DEVAGENT-001'),'blocked','initial development task remains blocked');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);

select lives_ok($sql$
  insert into public.platform_development_proposal_reviews(
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) values (
    'REV-DB-001','DEVAGENT-001','ikerato/Autonomiq','feature/auth-recovery-test',
    repeat('e',40),'docs/AUTONOMIQ_DEVELOPMENT_AGENT.md',
    repeat('b',64),repeat('c',64),'awaiting_owner_review',
    jsonb_build_object(
      'version',1,
      'reviewId','REV-DB-001',
      'status','awaiting_owner_review',
      'createdAt',1800000000000,
      'proposal',jsonb_build_object(
        'version',1,'proposalId','PROP-DB-001','repository','ikerato/Autonomiq',
        'branch','feature/auth-recovery-test','baseSha',repeat('e',40),
        'taskId','DEVAGENT-001','summary','Prepare one safe documentation proposal.',
        'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md','baseBlobSha',repeat('a',40),
        'unifiedDiff','diff --git a/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md b/docs/AUTONOMIQ_DEVELOPMENT_AGENT.md'
      ),
      'proposalSha256',repeat('b',64),
      'preview',jsonb_build_object(
        'path','docs/AUTONOMIQ_DEVELOPMENT_AGENT.md',
        'baseBlobSha',repeat('a',40),'proposedBlobSha',repeat('d',40),
        'content','AUTONOMIQ development agent preview',
        'changedLines',2,'diffHunks',1
      ),
      'approvalRequired',true,'executionAllowed',false,
      'sideEffectsPerformed',false,'recordSha256',repeat('c',64)
    )
  )
$sql$,'a blocked task may have a review record without becoming executable');

select is((select count(*)::integer from public.platform_development_proposal_reviews where review_id='REV-DB-001'),1,'review record is persisted once');
select is((select status from public.platform_development_proposal_reviews where review_id='REV-DB-001'),'awaiting_owner_review','persisted record remains awaiting owner review');
select is((select record_payload->>'executionAllowed' from public.platform_development_proposal_reviews where review_id='REV-DB-001'),'false','persisted review does not grant execution');

select throws_ok($sql$
  insert into public.platform_development_proposal_reviews(
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) select review_id || '-DUP', task_id, repository, branch, base_sha, path,
    proposal_sha256, repeat('f',64), status,
    jsonb_set(
      jsonb_set(
        jsonb_set(record_payload,'{reviewId}',to_jsonb(review_id || '-DUP')),
        '{proposal,proposalId}',to_jsonb('PROP-' || substring((review_id || '-DUP') from 5))
      ),
      '{recordSha256}',to_jsonb(repeat('f',64))
    )
  from public.platform_development_proposal_reviews where review_id='REV-DB-001'
$sql$::text,'23505'::char(5),NULL::text,'duplicate proposal hash for one task is rejected'::text);

select throws_ok($sql$
  insert into public.platform_development_proposal_reviews(
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) select 'REV-DB-002',task_id,repository,branch,base_sha,
    'scripts/unauthorized/file.cjs',repeat('1',64),repeat('2',64),status,
    record_payload || jsonb_build_object(
      'reviewId','REV-DB-002'::text,
      'proposalSha256',repeat('1',64),
      'recordSha256',repeat('2',64),
      'proposal',(record_payload->'proposal') || jsonb_build_object(
        'proposalId','PROP-DB-002'::text,
        'path','scripts/unauthorized/file.cjs'::text
      )
    )
  from public.platform_development_proposal_reviews where review_id='REV-DB-001'
$sql$::text,'23514'::char(5),NULL::text,'task path scope trigger rejects paths outside the task allowlist'::text);

select throws_ok($sql$
  insert into public.platform_development_proposal_reviews(
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) select 'REV-DB-003',task_id,repository,branch,base_sha,path,
    repeat('3',64),repeat('4',64),'awaiting_owner_review',
    record_payload || jsonb_build_object(
      'reviewId','REV-DB-003'::text,
      'proposalSha256',repeat('3',64),
      'recordSha256',repeat('4',64),
      'executionAllowed',true
    ) || jsonb_build_object(
      'proposal',(record_payload->'proposal') || jsonb_build_object('proposalId','PROP-DB-003'::text)
    )
  from public.platform_development_proposal_reviews where review_id='REV-DB-001'
$sql$::text,'23514'::char(5),NULL::text,'database rejects a review record that claims execution permission'::text);

select throws_ok($sql$
  insert into public.platform_development_proposal_reviews(
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) select 'REV-DB-004',task_id,repository,branch,base_sha,path,
    repeat('5',64),repeat('6',64),'approved',
    record_payload || jsonb_build_object(
      'reviewId','REV-DB-004'::text,
      'status','approved'::text,
      'proposalSha256',repeat('5',64),
      'recordSha256',repeat('6',64)
    ) || jsonb_build_object(
      'proposal',(record_payload->'proposal') || jsonb_build_object('proposalId','PROP-DB-004'::text)
    )
  from public.platform_development_proposal_reviews where review_id='REV-DB-001'
$sql$::text,'23514'::char(5),NULL::text,'approval is not a valid proposal review status'::text);

reset role;
select is((select status from public.platform_development_tasks where task_id='DEVAGENT-001'),'blocked','recording a proposal never unblocks the development task');
select * from finish();
rollback;
