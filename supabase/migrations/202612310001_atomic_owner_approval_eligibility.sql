-- Close the approval-consumption TOCTOU window by checking review and task
-- eligibility under row locks in the same transaction that consumes the nonce.
-- Local/CI only until separately authorized; never apply to remote Supabase here.

drop function if exists public.consume_platform_approval_nonce(uuid,bytea,text,text);

create or replace function public.consume_platform_approval_nonce(
  p_owner_user_id uuid,
  p_nonce_sha256 bytea,
  p_approval_id text,
  p_proposal_sha256 text,
  p_review_id text,
  p_task_id text,
  p_path text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_consumed integer;
  v_review record;
  v_task record;
  v_path_allowed boolean;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_nonce_sha256 is null or octet_length(p_nonce_sha256) <> 32
     or p_approval_id is null or p_approval_id !~ '^APR-[A-Z0-9-]{3,48}$'
     or p_proposal_sha256 is null or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
     or p_review_id is null or p_review_id !~ '^REV-[A-Z0-9-]{3,48}$'
     or p_task_id is null or p_task_id !~ '^DEVAGENT-[A-Z0-9-]{1,48}$'
     or p_path is null or length(p_path) < 1 or length(p_path) > 300
     or p_path !~ '^(docs|tests|scripts/development-agent)/[A-Za-z0-9._/-]+$'
     or p_path ~ '(^|/)(\.|\.\.|\.git|\.env|secrets?|credentials)(/|$)'
  then
    return false;
  end if;

  perform 1
  from public.platform_memberships
  where user_id = p_owner_user_id
    and role = 'platform_owner'
    and status = 'active'
    and revoked_at is null
  for share;

  if not found then
    return false;
  end if;

  -- Lock task first, then review. Concurrent state transitions must finish
  -- before these predicates are evaluated; READ COMMITTED rechecks updated rows.
  select task_id, repository, branch, status, allowed_paths
    into v_task
  from public.platform_development_tasks
  where task_id = p_task_id
  for update;

  if not found or v_task.repository <> 'ikerato/Autonomiq'
     or v_task.branch <> 'feature/auth-recovery-test'
     or v_task.status <> 'pending'
  then
    return false;
  end if;

  select exists (
    select 1
    from unnest(v_task.allowed_paths) as allowed(path_prefix)
    where case
      when right(allowed.path_prefix, 1) = '/'
        then left(p_path, length(allowed.path_prefix)) = allowed.path_prefix
      else p_path = allowed.path_prefix
    end
  ) into v_path_allowed;

  if not coalesce(v_path_allowed, false) then
    return false;
  end if;

  select review_id, task_id, repository, branch, path, proposal_sha256, status
    into v_review
  from public.platform_development_proposal_reviews
  where review_id = p_review_id
  for update;

  if not found or v_review.task_id <> p_task_id
     or v_review.repository <> 'ikerato/Autonomiq'
     or v_review.branch <> 'feature/auth-recovery-test'
     or v_review.path <> p_path
     or v_review.proposal_sha256 <> p_proposal_sha256
     or v_review.status <> 'awaiting_owner_review'
  then
    return false;
  end if;

  if exists (
    select 1
    from public.platform_development_proposal_review_decisions
    where review_id = p_review_id
  ) then
    return false;
  end if;

  update public.platform_approval_nonces
  set consumed_at = v_now
  where nonce_sha256 = p_nonce_sha256
    and approval_id = p_approval_id
    and proposal_sha256 = p_proposal_sha256
    and owner_user_id = p_owner_user_id
    and consumed_at is null
    and expires_at > v_now
    and exists (
      select 1 from public.platform_memberships
      where user_id = p_owner_user_id
        and role = 'platform_owner'
        and status = 'active'
        and revoked_at is null
    );

  get diagnostics v_consumed = row_count;
  return v_consumed = 1;
end;
$function$;

revoke all on function public.consume_platform_approval_nonce(uuid,bytea,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.consume_platform_approval_nonce(uuid,bytea,text,text,text,text,text)
  to service_role;

comment on function public.consume_platform_approval_nonce(uuid,bytea,text,text,text,text,text) is
  'Service-role-only atomic one-time consumption. Locks and verifies the active owner, pending task, awaiting-owner review, exact task/review/path/proposal scope and unexpired unused nonce in one transaction.';
