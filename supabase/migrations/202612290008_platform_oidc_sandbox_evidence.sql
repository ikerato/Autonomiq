-- Add sandbox evidence persistence to the OIDC proposal ingestion RPC.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
alter table public.platform_development_proposal_reviews
  add column if not exists sandbox_attestation jsonb,
  add column if not exists sandbox_inspection_sha256 text
    check (sandbox_inspection_sha256 is null or sandbox_inspection_sha256 ~ '^[a-f0-9]{64}$');

-- Atomically bind a verified GitHub Actions identity to one proposal review.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
create or replace function public.ingest_platform_development_proposal_review_oidc(
  p_policy_id text,
  p_owner_user_id uuid,
  p_jti text,
  p_audience text,
  p_repository text,
  p_repository_id text,
  p_repository_owner text,
  p_repository_owner_id text,
  p_repository_visibility text,
  p_ref text,
  p_commit_sha text,
  p_workflow_ref text,
  p_workflow_sha text,
  p_event_name text,
  p_runner_environment text,
  p_run_id text,
  p_run_attempt integer,
  p_token_issued_at timestamptz,
  p_token_expires_at timestamptz,
  p_sandbox_attestation jsonb,
  p_sandbox_inspection_sha256 text,
  p_record jsonb
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_sandbox_attestation is null
     or jsonb_typeof(p_sandbox_attestation) <> 'object'
     or p_sandbox_inspection_sha256 is null
     or length(p_sandbox_inspection_sha256) <> 64
     or p_sandbox_inspection_sha256 ~ '[^a-f0-9]'
     or p_sandbox_attestation->>'inspectionSha256' is distinct from p_sandbox_inspection_sha256
     or p_sandbox_attestation->>'repository' is distinct from p_repository
     or p_sandbox_attestation->>'ref' is distinct from p_ref
     or p_sandbox_attestation->>'commitSha' is distinct from p_commit_sha
     or p_sandbox_attestation->>'workflowRef' is distinct from p_workflow_ref
     or p_sandbox_attestation->>'runId' is distinct from p_run_id
     or p_sandbox_attestation->>'runAttempt' is distinct from p_run_attempt::text     or jsonb_typeof(p_record) <> 'object'
     or p_record->'proposal'->>'repository' is distinct from p_repository
     or p_record->'proposal'->>'branch' is distinct from 'feature/auth-recovery-test'
     or p_record->'proposal'->>'baseSha' is distinct from p_commit_sha
     or p_record->>'approvalRequired' is distinct from 'true'
     or p_record->>'executionAllowed' is distinct from 'false'
     or p_record->>'sideEffectsPerformed' is distinct from 'false'
  then
    return false;
  end if;

  -- The existing RPC enforces active owner membership, signed policy scope,
  -- immutable repository/workflow claims, token lifetime and one-use run/JTI.
  if not public.record_platform_autonomy_runner_attestation(
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  ) then
    return false;
  end if;

  insert into public.platform_development_proposal_reviews (
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload,
    sandbox_attestation, sandbox_inspection_sha256
  ) values (
    p_record->>'reviewId',
    p_record->'proposal'->>'taskId',
    p_record->'proposal'->>'repository',
    p_record->'proposal'->>'branch',
    p_record->'proposal'->>'baseSha',
    p_record->'proposal'->>'path',
    p_record->>'proposalSha256',
    p_record->>'recordSha256',
    p_record->>'status',
    p_record,
    p_sandbox_attestation,
    p_sandbox_inspection_sha256
  );

  return true;
exception
  when unique_violation or check_violation then
    -- The exception block rolls back both the attestation and proposal insert.
    return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb,jsonb,text,jsonb
) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) to service_role;

comment on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) is
  'Atomically consumes a verified one-run GitHub Actions OIDC identity and stores one pending proposal review. Never grants approval or execution.';

     or p_sandbox_attestation->>'inspectionSha256' is distinct from p_sandbox_inspection_sha256
     or p_sandbox_attestation->>'repository' is distinct from p_repository
     or p_sandbox_attestation->>'ref' is distinct from p_ref
     or p_sandbox_attestation->>'commitSha' is distinct from p_commit_sha
     or p_sandbox_attestation->>'workflowRef' is distinct from p_workflow_ref
     or p_sandbox_attestation->>'runId' is distinct from p_run_id
     or p_sandbox_attestation->>'runAttempt' is distinct from p_run_attempt::text
     or p_record is null
     or jsonb_typeof(p_record) <> 'object'
     or p_record->'proposal'->>'repository' is distinct from p_repository
     or p_record->'proposal'->>'branch' is distinct from 'feature/auth-recovery-test'
     or p_record->'proposal'->>'baseSha' is distinct from p_commit_sha
     or p_record->>'approvalRequired' is distinct from 'true'
     or p_record->>'executionAllowed' is distinct from 'false'
     or p_record->>'sideEffectsPerformed' is distinct from 'false'
  then
    return false;
  end if;

  -- The existing RPC enforces active owner membership, signed policy scope,
  -- immutable repository/workflow claims, token lifetime and one-use run/JTI.
  if not public.record_platform_autonomy_runner_attestation(
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  ) then
    return false;
  end if;

  insert into public.platform_development_proposal_reviews (
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) values (
    p_record->>'reviewId',
    p_record->'proposal'->>'taskId',
    p_record->'proposal'->>'repository',
    p_record->'proposal'->>'branch',
    p_record->'proposal'->>'baseSha',
    p_record->'proposal'->>'path',
    p_record->>'proposalSha256',
    p_record->>'recordSha256',
    p_record->>'status',
    p_record,
    p_sandbox_attestation,
    p_sandbox_inspection_sha256
  );

  return true;
exception
  when unique_violation or check_violation then
    -- The exception block rolls back both the attestation and proposal insert.
    return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) to service_role;

comment on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) is
  'Atomically consumes a verified one-run GitHub Actions OIDC identity and stores one pending proposal review. Never grants approval or execution.';

     or jsonb_typeof(p_record) <> 'object'
     or p_record->'proposal'->>'repository' is distinct from p_repository
     or p_record->'proposal'->>'branch' is distinct from 'feature/auth-recovery-test'
     or p_record->'proposal'->>'baseSha' is distinct from p_commit_sha
     or p_record->>'approvalRequired' is distinct from 'true'
     or p_record->>'executionAllowed' is distinct from 'false'
     or p_record->>'sideEffectsPerformed' is distinct from 'false'
  then
    return false;
  end if;

  -- The existing RPC enforces active owner membership, signed policy scope,
  -- immutable repository/workflow claims, token lifetime and one-use run/JTI.
  if not public.record_platform_autonomy_runner_attestation(
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  ) then
    return false;
  end if;

  insert into public.platform_development_proposal_reviews (
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload,
    sandbox_attestation, sandbox_inspection_sha256
  ) values (
    p_record->>'reviewId',
    p_record->'proposal'->>'taskId',
    p_record->'proposal'->>'repository',
    p_record->'proposal'->>'branch',
    p_record->'proposal'->>'baseSha',
    p_record->'proposal'->>'path',
    p_record->>'proposalSha256',
    p_record->>'recordSha256',
    p_record->>'status',
    p_record,
    p_sandbox_attestation,
    p_sandbox_inspection_sha256
  );

  return true;
exception
  when unique_violation or check_violation then
    -- The exception block rolls back both the attestation and proposal insert.
    return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb,jsonb,text,jsonb
) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) to service_role;

comment on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) is
  'Atomically consumes a verified one-run GitHub Actions OIDC identity and stores one pending proposal review. Never grants approval or execution.';

     or p_sandbox_attestation->>'inspectionSha256' is distinct from p_sandbox_inspection_sha256
     or p_sandbox_attestation->>'repository' is distinct from p_repository
     or p_sandbox_attestation->>'ref' is distinct from p_ref
     or p_sandbox_attestation->>'commitSha' is distinct from p_commit_sha
     or p_sandbox_attestation->>'workflowRef' is distinct from p_workflow_ref
     or p_sandbox_attestation->>'runId' is distinct from p_run_id
     or p_sandbox_attestation->>'runAttempt' is distinct from p_run_attempt::text
     or p_record is null
     or jsonb_typeof(p_record) <> 'object'
     or p_record->'proposal'->>'repository' is distinct from p_repository
     or p_record->'proposal'->>'branch' is distinct from 'feature/auth-recovery-test'
     or p_record->'proposal'->>'baseSha' is distinct from p_commit_sha
     or p_record->>'approvalRequired' is distinct from 'true'
     or p_record->>'executionAllowed' is distinct from 'false'
     or p_record->>'sideEffectsPerformed' is distinct from 'false'
  then
    return false;
  end if;

  -- The existing RPC enforces active owner membership, signed policy scope,
  -- immutable repository/workflow claims, token lifetime and one-use run/JTI.
  if not public.record_platform_autonomy_runner_attestation(
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  ) then
    return false;
  end if;

  insert into public.platform_development_proposal_reviews (
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) values (
    p_record->>'reviewId',
    p_record->'proposal'->>'taskId',
    p_record->'proposal'->>'repository',
    p_record->'proposal'->>'branch',
    p_record->'proposal'->>'baseSha',
    p_record->'proposal'->>'path',
    p_record->>'proposalSha256',
    p_record->>'recordSha256',
    p_record->>'status',
    p_record
  );

  return true;
exception
  when unique_violation or check_violation then
    -- The exception block rolls back both the attestation and proposal insert.
    return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) to service_role;

comment on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,jsonb,text,jsonb
) is
  'Atomically consumes a verified one-run GitHub Actions OIDC identity and stores one pending proposal review. Never grants approval or execution.';
