-- Bind owner-approved autonomy policies to one exact feature-branch commit.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
create or replace function public.issue_platform_autonomy_policy(
  p_owner_user_id uuid,
  p_policy_id text,
  p_policy_sha256 text,
  p_policy_payload jsonb,
  p_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_policy_id is null or p_policy_id !~ '^AUP-[A-F0-9]{32}$'
     or p_policy_sha256 is null or p_policy_sha256 !~ '^[a-f0-9]{64}$'
     or p_policy_payload is null or jsonb_typeof(p_policy_payload) <> 'object'
     or p_expires_at is null or p_expires_at <= v_now
     or p_expires_at > v_now + interval '30 days'
     or not exists (
       select 1 from public.platform_memberships
       where user_id = p_owner_user_id and role = 'platform_owner'
         and status = 'active' and revoked_at is null
     )
     or p_policy_payload->>'policyId' <> p_policy_id
     or p_policy_payload->>'ownerSubject' <> p_owner_user_id::text
     or p_policy_payload->>'repository' <> 'ikerato/Autonomiq'
     or p_policy_payload->>'branch' <> 'feature/auth-recovery-test'
     or p_policy_payload->>'sourceCommitSha' is null
     or p_policy_payload->>'sourceCommitSha' !~ '^[a-f0-9]{40}$'
     or (p_policy_payload->>'expiresAt')::bigint is distinct from
        (extract(epoch from p_expires_at) * 1000)::bigint
  then
    return false;
  end if;

  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = v_now
  where owner_user_id = p_owner_user_id and status = 'active';

  insert into public.platform_autonomy_policies(
    policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_policy_sha256, p_policy_payload, v_now, p_expires_at
  );
  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;

     or (p_policy_payload->>'expiresAt')::bigint is distinct from
        (extract(epoch from p_expires_at) * 1000)::bigint
  then
    return false;
  end if;

  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = v_now
  where owner_user_id = p_owner_user_id and status = 'active';

  insert into public.platform_autonomy_policies(
    policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_policy_sha256, p_policy_payload, v_now, p_expires_at
  );
  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;


create or replace function public.record_platform_autonomy_runner_attestation(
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
  p_token_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_policy public.platform_autonomy_policies%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_policy_id is null or p_policy_id !~ '^AUP-[A-F0-9]{32}$'
     or p_owner_user_id is null
     or p_jti is null or length(p_jti) < 8 or length(p_jti) > 256
     or p_audience is distinct from 'autonomiq-development-agent'
     or p_repository is distinct from 'ikerato/Autonomiq'
     or p_repository_id is distinct from '1503359773'
     or p_repository_owner is distinct from 'ikerato'
     or p_repository_owner_id is distinct from '371124626'
     or p_repository_visibility is distinct from 'public'
     or p_ref is distinct from 'refs/heads/feature/auth-recovery-test'
     or p_commit_sha is null or p_commit_sha !~ '^[a-f0-9]{40}$'
     or p_workflow_ref is distinct from 'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test'
     or p_workflow_sha is distinct from p_commit_sha
     or p_event_name is distinct from 'workflow_dispatch'
     or p_runner_environment is distinct from 'github-hosted'
     or p_run_id is null or p_run_id !~ '^[0-9]{1,20}$'
     or p_run_attempt is null or p_run_attempt < 1 or p_run_attempt > 9999
     or p_token_issued_at is null or p_token_expires_at is null
     or p_token_issued_at > v_now + interval '60 seconds'
     or p_token_expires_at <= v_now
     or p_token_expires_at <= p_token_issued_at
     or p_token_expires_at > p_token_issued_at + interval '10 minutes'
     or p_token_expires_at > v_now + interval '10 minutes'
  then
    return false;
  end if;

  select * into v_policy
  from public.platform_autonomy_policies
  where policy_id = p_policy_id
    and owner_user_id = p_owner_user_id
    and status = 'active'
    and revoked_at is null
    and expires_at > v_now
  for update;

  if v_policy.policy_id is null
     or not exists (
       select 1 from public.platform_memberships
       where user_id = p_owner_user_id and role = 'platform_owner'
         and status = 'active' and revoked_at is null
     )
     or v_policy.policy_payload->>'ownerSubject' is distinct from p_owner_user_id::text
     or v_policy.policy_payload->>'repository' is distinct from 'ikerato/Autonomiq'
     or v_policy.policy_payload->>'branch' is distinct from 'feature/auth-recovery-test'
     or v_policy.policy_payload->>'sourceCommitSha' is distinct from p_commit_sha
     or v_policy.policy_payload->>'maxTasksPerRun' is distinct from '1'
     or v_policy.policy_payload->>'maxFilesPerTask' is distinct from '1'
     or v_policy.policy_payload->>'maxChangedLines' is distinct from '40'
     or v_policy.policy_payload->>'maxRetries' is distinct from '1'
     or v_policy.policy_payload->'allowedPathPrefixes' is distinct from '["docs/","tests/","scripts/development-agent/"]'::jsonb
     or v_policy.policy_payload->'allowedOperations' is distinct from '["isolated_patch","run_tests","generate_report"]'::jsonb
  then
    return false;
  end if;

  insert into public.platform_autonomy_runner_attestations (
    policy_id, owner_user_id, jti, audience, repository, repository_id,
    repository_owner, repository_owner_id, repository_visibility, ref,
    commit_sha, workflow_ref, workflow_sha, event_name, runner_environment,
    run_id, run_attempt, token_issued_at, token_expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  );

  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;


revoke all on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  from public, anon, authenticated;
grant execute on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  to service_role;
revoke all on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) from public, anon, authenticated;
grant execute on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) to service_role;

comment on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz) is
  'Service-role-only owner policy issuance. Requires one exact owner-approved source commit SHA and stores a bounded signed policy.';
comment on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) is
  'Consumes one verified GitHub OIDC identity only when its commit SHA exactly matches the source commit SHA in the active owner-approved policy.';

     or (p_policy_payload->>'expiresAt')::bigint is distinct from
        (extract(epoch from p_expires_at) * 1000)::bigint
  then
    return false;
  end if;

  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = v_now
  where owner_user_id = p_owner_user_id and status = 'active';

  insert into public.platform_autonomy_policies(
    policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_policy_sha256, p_policy_payload, v_now, p_expires_at
  );
  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;

     or (p_policy_payload->>'expiresAt')::bigint is distinct from
        (extract(epoch from p_expires_at) * 1000)::bigint
  then
    return false;
  end if;

  update public.platform_autonomy_policies
  set status = 'revoked', revoked_at = v_now
  where owner_user_id = p_owner_user_id and status = 'active';

  insert into public.platform_autonomy_policies(
    policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_policy_sha256, p_policy_payload, v_now, p_expires_at
  );
  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;


create or replace function public.record_platform_autonomy_runner_attestation(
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
  p_token_expires_at timestamptz
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_policy public.platform_autonomy_policies%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_policy_id is null or p_policy_id !~ '^AUP-[A-F0-9]{32}$'
     or p_owner_user_id is null
     or p_jti is null or length(p_jti) < 8 or length(p_jti) > 256
     or p_audience is distinct from 'autonomiq-development-agent'
     or p_repository is distinct from 'ikerato/Autonomiq'
     or p_repository_id is distinct from '1503359773'
     or p_repository_owner is distinct from 'ikerato'
     or p_repository_owner_id is distinct from '371124626'
     or p_repository_visibility is distinct from 'public'
     or p_ref is distinct from 'refs/heads/feature/auth-recovery-test'
     or p_commit_sha is null or p_commit_sha !~ '^[a-f0-9]{40}$'
     or p_workflow_ref is distinct from 'ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test'
     or p_workflow_sha is distinct from p_commit_sha
     or p_event_name is distinct from 'workflow_dispatch'
     or p_runner_environment is distinct from 'github-hosted'
     or p_run_id is null or p_run_id !~ '^[0-9]{1,20}$'
     or p_run_attempt is null or p_run_attempt < 1 or p_run_attempt > 9999
     or p_token_issued_at is null or p_token_expires_at is null
     or p_token_issued_at > v_now + interval '60 seconds'
     or p_token_expires_at <= v_now
     or p_token_expires_at <= p_token_issued_at
     or p_token_expires_at > p_token_issued_at + interval '10 minutes'
     or p_token_expires_at > v_now + interval '10 minutes'
  then
    return false;
  end if;

  select * into v_policy
  from public.platform_autonomy_policies
  where policy_id = p_policy_id
    and owner_user_id = p_owner_user_id
    and status = 'active'
    and revoked_at is null
    and expires_at > v_now
  for update;

  if v_policy.policy_id is null
     or not exists (
       select 1 from public.platform_memberships
       where user_id = p_owner_user_id and role = 'platform_owner'
         and status = 'active' and revoked_at is null
     )
     or v_policy.policy_payload->>'ownerSubject' is distinct from p_owner_user_id::text
     or v_policy.policy_payload->>'repository' is distinct from 'ikerato/Autonomiq'
     or v_policy.policy_payload->>'branch' is distinct from 'feature/auth-recovery-test'
     or v_policy.policy_payload->>'sourceCommitSha' is distinct from p_commit_sha
     or v_policy.policy_payload->>'maxTasksPerRun' is distinct from '1'
     or v_policy.policy_payload->>'maxFilesPerTask' is distinct from '1'
     or v_policy.policy_payload->>'maxChangedLines' is distinct from '40'
     or v_policy.policy_payload->>'maxRetries' is distinct from '1'
     or v_policy.policy_payload->'allowedPathPrefixes' is distinct from '["docs/","tests/","scripts/development-agent/"]'::jsonb
     or v_policy.policy_payload->'allowedOperations' is distinct from '["isolated_patch","run_tests","generate_report"]'::jsonb
  then
    return false;
  end if;

  insert into public.platform_autonomy_runner_attestations (
    policy_id, owner_user_id, jti, audience, repository, repository_id,
    repository_owner, repository_owner_id, repository_visibility, ref,
    commit_sha, workflow_ref, workflow_sha, event_name, runner_environment,
    run_id, run_attempt, token_issued_at, token_expires_at
  ) values (
    p_policy_id, p_owner_user_id, p_jti, p_audience, p_repository, p_repository_id,
    p_repository_owner, p_repository_owner_id, p_repository_visibility, p_ref,
    p_commit_sha, p_workflow_ref, p_workflow_sha, p_event_name, p_runner_environment,
    p_run_id, p_run_attempt, p_token_issued_at, p_token_expires_at
  );

  return true;
exception
  when unique_violation or check_violation then
    return false;
end;
$function$;


revoke all on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  from public, anon, authenticated;
grant execute on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz)
  to service_role;
revoke all on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) from public, anon, authenticated;
grant execute on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) to service_role;

comment on function public.issue_platform_autonomy_policy(uuid,text,text,jsonb,timestamptz) is
  'Service-role-only owner policy issuance. Requires one exact owner-approved source commit SHA and stores a bounded signed policy.';
comment on function public.record_platform_autonomy_runner_attestation(
  text,uuid,text,text,text,text,text,text,text,text,text,text,text,text,text,text,integer,timestamptz,timestamptz
) is
  'Consumes one verified GitHub OIDC identity only when its commit SHA exactly matches the source commit SHA in the active owner-approved policy.';
