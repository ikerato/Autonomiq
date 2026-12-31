-- Positive, owner-bound execution authorization. This does not claim or start a worker.
-- Local/CI only until separately authorized; fail-closed and no direct table access.
create table if not exists public.platform_development_agent_execution_authorizations (
  authorization_id uuid primary key default gen_random_uuid(),
  task_id text not null references public.platform_development_tasks(task_id) on delete restrict,
  review_id text not null references public.platform_development_proposal_reviews(review_id) on delete restrict,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  policy_id text not null references public.platform_autonomy_policies(policy_id) on delete restrict,
  attestation_id uuid not null references public.platform_autonomy_runner_attestations(attestation_id) on delete restrict,
  repository text not null check (repository = 'ikerato/Autonomiq'),
  branch text not null check (branch = 'feature/auth-recovery-test'),
  base_sha text not null check (base_sha ~ '^[a-f0-9]{40}$'),
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  review_record_sha256 text not null check (review_record_sha256 ~ '^[a-f0-9]{64}$'),
  path text not null check (
    path ~ '^(docs|tests|scripts/development-agent)/[A-Za-z0-9._/-]+$'
    and path !~ '(^|/)(\.|\.\.|\.git|\.env|secrets?|credentials)(/|$)'
  ),
  authorization_sha256 text not null unique check (authorization_sha256 ~ '^[a-f0-9]{64}$'),
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  status text not null default 'active' check (status in ('active','revoked','expired','consumed')),
  issued_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  consumed_at timestamptz,
  reason text not null check (length(btrim(reason)) between 8 and 500),
  correlation_id text not null check (correlation_id ~ '^[A-Za-z0-9._:-]{8,128}$'),
  check (expires_at > issued_at and expires_at <= issued_at + interval '10 minutes'),
  check ((status = 'active' and revoked_at is null and consumed_at is null)
      or (status = 'revoked' and revoked_at is not null and consumed_at is null)
      or (status = 'expired' and consumed_at is null)
      or (status = 'consumed' and consumed_at is not null and revoked_at is null)),
  unique (task_id, review_id, authorization_sha256)
);
create unique index if not exists platform_development_agent_one_active_authorization_per_task_idx
  on public.platform_development_agent_execution_authorizations(task_id)
  where status = 'active';
create unique index if not exists platform_development_agent_one_authorization_per_attestation_idx
  on public.platform_development_agent_execution_authorizations(attestation_id);
create index if not exists platform_development_agent_authorizations_owner_idx
  on public.platform_development_agent_execution_authorizations(owner_user_id, issued_at desc);
alter table public.platform_development_agent_execution_authorizations enable row level security;
revoke all on table public.platform_development_agent_execution_authorizations
  from public, anon, authenticated, service_role;

create or replace function public.issue_platform_development_agent_execution_authorization(
  p_owner_user_id uuid,
  p_task_id text,
  p_review_id text,
  p_policy_id text,
  p_attestation_id uuid,
  p_base_sha text,
  p_proposal_sha256 text,
  p_review_record_sha256 text,
  p_path text,
  p_authorization_sha256 text,
  p_scope_snapshot jsonb,
  p_expires_at timestamptz,
  p_reason text,
  p_correlation_id text
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_task public.platform_development_tasks%rowtype;
  v_review public.platform_development_proposal_reviews%rowtype;
  v_policy public.platform_autonomy_policies%rowtype;
  v_attestation public.platform_autonomy_runner_attestations%rowtype;
  v_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role'
     or p_owner_user_id is null or p_task_id is null or p_review_id is null
     or p_policy_id is null or p_attestation_id is null
     or p_base_sha !~ '^[a-f0-9]{40}$'
     or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
     or p_review_record_sha256 !~ '^[a-f0-9]{64}$'
     or p_authorization_sha256 !~ '^[a-f0-9]{64}$'
     or p_path is null or p_path !~ '^(docs|tests|scripts/development-agent)/[A-Za-z0-9._/-]+$'
     or p_path ~ '(^|/)(\.|\.\.|\.git|\.env|secrets?|credentials)(/|$)'
     or p_scope_snapshot is null or jsonb_typeof(p_scope_snapshot) <> 'object'
     or p_expires_at is null or p_expires_at <= v_now
     or p_expires_at > v_now + interval '10 minutes'
     or p_reason is null or length(btrim(p_reason)) not between 8 and 500
     or p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}$'
  then return null; end if;

  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null
   for share;
  if not found then return null; end if;

  select * into v_task from public.platform_development_tasks
   where task_id=p_task_id for update;
  if not found or v_task.status <> 'pending'
     or v_task.repository <> 'ikerato/Autonomiq'
     or v_task.branch <> 'feature/auth-recovery-test'
     or not exists (
       select 1 from unnest(v_task.allowed_paths) a(path_prefix)
       where case when right(a.path_prefix,1)='/'
         then left(p_path,length(a.path_prefix))=a.path_prefix
         else p_path=a.path_prefix end
     ) then return null; end if;

  select * into v_review from public.platform_development_proposal_reviews
   where review_id=p_review_id for update;
  if not found or v_review.task_id <> p_task_id
     or v_review.status <> 'awaiting_owner_review'
     or v_review.repository <> v_task.repository
     or v_review.branch <> v_task.branch
     or v_review.base_sha <> p_base_sha
     or v_review.path <> p_path
     or v_review.proposal_sha256 <> p_proposal_sha256
     or v_review.record_sha256 <> p_review_record_sha256
     or exists(select 1 from public.platform_development_proposal_review_decisions d where d.review_id=p_review_id)
  then return null; end if;

  select * into v_policy from public.platform_autonomy_policies
   where policy_id=p_policy_id and owner_user_id=p_owner_user_id
     and status='active' and revoked_at is null and expires_at>v_now
   for share;
  if not found
     or v_policy.policy_payload->>'maxTasksPerRun' is distinct from '1'
     or v_policy.policy_payload->>'maxFilesPerTask' is distinct from '1'
     or v_policy.policy_payload->>'maxChangedLines' is distinct from '40'
     or v_policy.policy_payload->>'maxRetries' is distinct from '1'
     or v_policy.policy_payload->'allowedPathPrefixes' is distinct from '["docs/","tests/","scripts/development-agent/"]'::jsonb
     or v_policy.policy_payload->'allowedOperations' is distinct from '["isolated_patch","run_tests","generate_report"]'::jsonb
     or p_scope_snapshot is distinct from v_policy.policy_payload
  then return null; end if;

  select * into v_attestation from public.platform_autonomy_runner_attestations
   where attestation_id=p_attestation_id and policy_id=p_policy_id
     and owner_user_id=p_owner_user_id and repository=v_task.repository
     and ref='refs/heads/feature/auth-recovery-test'
     and commit_sha=p_base_sha and token_expires_at>v_now
   for update;
  if not found then return null; end if;

  insert into public.platform_development_agent_execution_authorizations(
    task_id,review_id,owner_user_id,policy_id,attestation_id,repository,branch,
    base_sha,proposal_sha256,review_record_sha256,path,authorization_sha256,
    scope_snapshot,expires_at,reason,correlation_id
  ) values (
    p_task_id,p_review_id,p_owner_user_id,p_policy_id,p_attestation_id,
    v_task.repository,v_task.branch,p_base_sha,p_proposal_sha256,
    p_review_record_sha256,p_path,p_authorization_sha256,p_scope_snapshot,
    p_expires_at,btrim(p_reason),p_correlation_id
  ) returning authorization_id into v_id;
  return v_id;
exception when unique_violation or check_violation then
  return null;
end;
$function$;

create or replace function public.revoke_platform_development_agent_execution_authorization(
  p_owner_user_id uuid, p_authorization_id uuid, p_reason text
) returns boolean
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' or p_owner_user_id is null
     or p_authorization_id is null or p_reason is null
     or length(btrim(p_reason)) not between 8 and 500 then return false; end if;
  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null for share;
  if not found then return false; end if;
  update public.platform_development_agent_execution_authorizations
   set status='revoked',revoked_at=clock_timestamp(),reason=btrim(p_reason)
   where authorization_id=p_authorization_id and owner_user_id=p_owner_user_id
     and status='active' and expires_at>clock_timestamp();
  get diagnostics v_count=row_count;
  return v_count=1;
end;
$function$;

revoke all on function public.issue_platform_development_agent_execution_authorization(uuid,text,text,text,uuid,text,text,text,text,text,jsonb,timestamptz,text,text)
 from public,anon,authenticated;
revoke all on function public.revoke_platform_development_agent_execution_authorization(uuid,uuid,text)
 from public,anon,authenticated;
grant execute on function public.issue_platform_development_agent_execution_authorization(uuid,text,text,text,uuid,text,text,text,text,text,jsonb,timestamptz,text,text)
 to service_role;
grant execute on function public.revoke_platform_development_agent_execution_authorization(uuid,uuid,text)
 to service_role;

comment on table public.platform_development_agent_execution_authorizations is
 'Positive owner-bound execution authorization ledger. Does not itself claim or start a worker session; direct table access is revoked.';
