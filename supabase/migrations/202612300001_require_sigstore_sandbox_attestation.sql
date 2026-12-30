-- Require a GitHub Sigstore Artifact Attestation for the exact canonical Docker evidence.
-- Local/CI migration only. Never apply to remote Supabase without owner authorization.

alter table public.platform_autonomy_runner_attestations
  add column if not exists sandbox_subject_sha256 text,
  add column if not exists sandbox_signer_identity text;

alter table public.platform_autonomy_runner_attestations
  add constraint platform_autonomy_runner_sandbox_sigstore_check
  check (
    (sandbox_subject_sha256 is null and sandbox_signer_identity is null)
    or
    (sandbox_subject_sha256 ~ '^[a-f0-9]{64}$'
      and sandbox_signer_identity = 'https://github.com/ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test')
  );

-- Retire the earlier RPC signature that persisted unauthenticated host inspection evidence.
revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,text,jsonb
) from public, anon, authenticated, service_role;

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
  p_sandbox_subject_sha256 text,
  p_sandbox_signer_identity text,
  p_record jsonb
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_attestation_id text;
  v_container_hash text;
  v_image_id text;
  v_inspected_at timestamptz;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_record is null or jsonb_typeof(p_record) <> 'object'
     or p_sandbox_attestation is null or jsonb_typeof(p_sandbox_attestation) <> 'object'
     or p_sandbox_attestation->>'repository' is distinct from p_repository
     or p_sandbox_attestation->>'ref' is distinct from p_ref
     or p_sandbox_attestation->>'commitSha' is distinct from p_commit_sha
     or p_sandbox_attestation->>'workflowRef' is distinct from p_workflow_ref
     or p_sandbox_attestation->>'runId' is distinct from p_run_id
     or p_sandbox_attestation->>'runAttempt' is distinct from p_run_attempt::text
     or p_sandbox_inspection_sha256 !~ '^[a-f0-9]{64}$'
     or p_sandbox_attestation->>'inspectionSha256' is distinct from p_sandbox_inspection_sha256
     or p_sandbox_subject_sha256 !~ '^[a-f0-9]{64}$'
     or p_sandbox_signer_identity is distinct from 'https://github.com/' || p_workflow_ref
     or p_record->'proposal'->>'repository' is distinct from p_repository
     or p_record->'proposal'->>'branch' is distinct from 'feature/auth-recovery-test'
     or p_record->'proposal'->>'baseSha' is distinct from p_commit_sha
     or p_record->>'approvalRequired' is distinct from 'true'
     or p_record->>'executionAllowed' is distinct from 'false'
     or p_record->>'sideEffectsPerformed' is distinct from 'false'
  then
    return false;
  end if;

  v_attestation_id := p_sandbox_attestation->>'attestationId';
  v_container_hash := p_sandbox_attestation->>'containerIdHash';
  v_image_id := p_sandbox_attestation->>'imageId';
  if v_attestation_id !~ '^[A-Z0-9][A-Z0-9-]{7,63}$'
     or v_container_hash !~ '^[a-f0-9]{64}$'
     or v_image_id !~ '^sha256:[a-f0-9]{64}$'
     or (p_sandbox_attestation->>'inspectedAt') !~ '^[0-9]{13}$'
  then
    return false;
  end if;
  v_inspected_at := to_timestamp((p_sandbox_attestation->>'inspectedAt')::numeric / 1000);
  if v_inspected_at > clock_timestamp() + interval '60 seconds'
     or v_inspected_at < clock_timestamp() - interval '10 minutes'
  then
    return false;
  end if;

  if not public.record_platform_autonomy_runner_attestation(
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  ) then
    return false;
  end if;

  update public.platform_autonomy_runner_attestations
  set sandbox_attestation_id = v_attestation_id,
      sandbox_container_id_hash = v_container_hash,
      sandbox_image_id = v_image_id,
      sandbox_inspection_sha256 = p_sandbox_inspection_sha256,
      sandbox_inspected_at = v_inspected_at,
      sandbox_subject_sha256 = p_sandbox_subject_sha256,
      sandbox_signer_identity = p_sandbox_signer_identity
  where jti = p_jti and run_id = p_run_id and run_attempt = p_run_attempt;

  if not found then raise exception 'sandbox attestation row missing'; end if;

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
  when unique_violation or check_violation then return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,text,text,text,jsonb
) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,text,text,text,jsonb
) to service_role;

comment on function public.ingest_platform_development_proposal_review_oidc(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz,jsonb,text,text,text,jsonb
) is 'Atomically consumes verified GitHub OIDC identity, binds Docker inspection evidence to a real GitHub Sigstore Artifact Attestation, and stores one pending proposal review. Never grants approval or execution.';
