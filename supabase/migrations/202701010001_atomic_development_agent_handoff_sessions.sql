-- Atomic, fail-closed handoff session lifecycle.
-- This migration does not enable the queue, invoke a model, or start a worker.
alter table public.platform_development_agent_handoff_sessions
  add column if not exists authorization_id uuid
    references public.platform_development_agent_execution_authorizations(authorization_id) on delete restrict;
alter table public.platform_development_agent_handoff_sessions
  add column if not exists heartbeat_at timestamptz;
alter table public.platform_development_agent_handoff_sessions
  alter column authorization_id set not null;
create unique index if not exists platform_development_agent_one_session_per_authorization_idx
  on public.platform_development_agent_handoff_sessions(authorization_id);

create or replace function public.claim_platform_development_agent_session(
  p_owner_user_id uuid,
  p_authorization_id uuid,
  p_workspace_id text,
  p_worker_id text,
  p_correlation_id text
) returns table(session_id uuid, handoff_nonce text, expires_at timestamptz)
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
  v_now timestamptz := clock_timestamp();
  v_control public.platform_development_agent_control%rowtype;
  v_task public.platform_development_tasks%rowtype;
  v_review public.platform_development_proposal_reviews%rowtype;
  v_policy public.platform_autonomy_policies%rowtype;
  v_attestation public.platform_autonomy_runner_attestations%rowtype;
  v_authorization public.platform_development_agent_execution_authorizations%rowtype;
  v_nonce text;
  v_nonce_hash bytea;
  v_session_id uuid;
  v_expires_at timestamptz;
begin
  if coalesce(auth.role(),'') <> 'service_role'
     or p_owner_user_id is null or p_authorization_id is null
     or p_workspace_id is null or p_workspace_id !~ '^ws-[a-f0-9]{32}$'
     or p_worker_id is null or p_worker_id !~ '^[a-z0-9][a-z0-9._-]{2,63}$'
     or p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}$'
  then return; end if;

  -- Global lock order: owner membership -> control -> task -> review -> policy
  -- -> attestation -> authorization. Task/review order matches decision RPCs.
  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null
   for share;
  if not found then return; end if;

  select * into v_control from public.platform_development_agent_control
   where control_key='global' for update;
  if not found or not v_control.queue_enabled or v_control.emergency_paused
     or v_control.max_active_sessions <> 1 then return; end if;

  -- Read the task key without a lock, then acquire task/review locks before
  -- locking authorization, matching the issuer's task -> review ordering.
  select * into v_authorization
   from public.platform_development_agent_execution_authorizations
   where authorization_id=p_authorization_id
     and owner_user_id=p_owner_user_id;
  if not found then return; end if;

  select * into v_task from public.platform_development_tasks
   where task_id=v_authorization.task_id for update;
  if not found or v_task.status <> 'pending'
     or v_task.repository <> 'ikerato/Autonomiq'
     or v_task.branch <> 'feature/auth-recovery-test'
     or not exists(select 1 from unnest(v_task.allowed_paths) a(path_prefix)
       where case when right(a.path_prefix,1)='/' then
         left(v_authorization.path,length(a.path_prefix))=a.path_prefix
       else v_authorization.path=a.path_prefix end)
  then return; end if;

  select * into v_review from public.platform_development_proposal_reviews
   where review_id=v_authorization.review_id
     and task_id=v_authorization.task_id for update;
  if not found or v_review.status <> 'awaiting_owner_review'
     or v_review.repository <> v_authorization.repository
     or v_review.branch <> v_authorization.branch
     or v_review.base_sha <> v_authorization.base_sha
     or v_review.path <> v_authorization.path
     or v_review.proposal_sha256 <> v_authorization.proposal_sha256
     or v_review.record_sha256 <> v_authorization.review_record_sha256
     or exists(select 1 from public.platform_development_proposal_review_decisions d
       where d.review_id=v_review.review_id)
  then return; end if;

  select * into v_policy from public.platform_autonomy_policies
   where policy_id=v_authorization.policy_id
     and owner_user_id=p_owner_user_id
     and status='active' and revoked_at is null and expires_at>v_now
   for share;
  if not found or v_policy.policy_payload is distinct from v_authorization.scope_snapshot
  then return; end if;

  select * into v_attestation from public.platform_autonomy_runner_attestations
   where attestation_id=v_authorization.attestation_id
     and policy_id=v_authorization.policy_id
     and owner_user_id=p_owner_user_id
     and repository=v_authorization.repository
     and ref='refs/heads/feature/auth-recovery-test'
     and commit_sha=v_authorization.base_sha
     and token_expires_at>v_now
   for update;
  if not found then return; end if;

  -- Re-read and lock the exact authorization after task/review locks.
  select * into v_authorization
   from public.platform_development_agent_execution_authorizations
   where authorization_id=p_authorization_id
     and owner_user_id=p_owner_user_id
   for update;
  if not found then return; end if;

  if v_authorization.status <> 'active' or v_authorization.expires_at <= v_now
     or exists(select 1 from public.platform_development_agent_handoff_sessions s
       where s.task_id=v_authorization.task_id
         and s.status in ('claimed','running','completed'))
  then return; end if;

  -- Generate nonce inside the trusted database boundary; only its digest is stored.
  v_nonce := encode(gen_random_bytes(32),'hex');
  v_nonce_hash := digest(v_nonce,'sha256');
  v_expires_at := least(v_now + interval '2 minutes',v_authorization.expires_at);
  insert into public.platform_development_agent_handoff_sessions(
    authorization_id,task_id,review_id,owner_user_id,policy_id,attestation_id,
    repository,branch,base_sha,workspace_id,worker_id,scope_snapshot,
    nonce_sha256,status,expires_at,correlation_id
  ) values (
    v_authorization.authorization_id,v_authorization.task_id,v_authorization.review_id,
    p_owner_user_id,v_authorization.policy_id,v_authorization.attestation_id,
    v_authorization.repository,v_authorization.branch,v_authorization.base_sha,
    p_workspace_id,p_worker_id,v_authorization.scope_snapshot,
    v_nonce_hash,'claimed',v_expires_at,p_correlation_id
  ) returning platform_development_agent_handoff_sessions.session_id
    into v_session_id;

  insert into public.platform_development_agent_handoff_events(
    session_id,event_type,actor_user_id,reason_code,details,correlation_id
  ) values (v_session_id,'claimed',p_owner_user_id,'authorized_claim',
    jsonb_build_object('authorization_id',v_authorization.authorization_id),
    p_correlation_id);

  return query select v_session_id,v_nonce,v_expires_at;
exception when unique_violation or check_violation then
  return;
end;
$function$;

create or replace function public.validate_platform_development_agent_session(
  p_session_id uuid,p_worker_id text,p_handoff_nonce text,p_expected_status text
) returns boolean
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
  v_snapshot public.platform_development_agent_handoff_sessions%rowtype;
  v_session public.platform_development_agent_handoff_sessions%rowtype;
  v_control public.platform_development_agent_control%rowtype;
  v_task public.platform_development_tasks%rowtype;
  v_review public.platform_development_proposal_reviews%rowtype;
  v_policy public.platform_autonomy_policies%rowtype;
  v_attestation public.platform_autonomy_runner_attestations%rowtype;
  v_authorization public.platform_development_agent_execution_authorizations%rowtype;
begin
  if coalesce(auth.role(),'') <> 'service_role' or p_session_id is null
     or p_worker_id is null or p_handoff_nonce is null
     or p_handoff_nonce !~ '^[a-f0-9]{64}$'
     or p_expected_status not in ('claimed','running') then return false; end if;

  -- Unlocked lookup only discovers IDs. All authoritative rows are then locked
  -- in the same order as claim: membership -> control -> task -> review ->
  -- policy -> attestation -> authorization -> session.
  select * into v_snapshot from public.platform_development_agent_handoff_sessions
   where session_id=p_session_id;
  if not found then return false; end if;

  perform 1 from public.platform_memberships
   where user_id=v_snapshot.owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null for share;
  if not found then return false; end if;

  select * into v_control from public.platform_development_agent_control
   where control_key='global' for update;
  if not found or not v_control.queue_enabled or v_control.emergency_paused then return false; end if;

  select * into v_task from public.platform_development_tasks
   where task_id=v_snapshot.task_id for update;
  if not found or v_task.status <> 'pending'
     or v_task.repository <> v_snapshot.repository
     or v_task.branch <> v_snapshot.branch then return false; end if;

  select * into v_review from public.platform_development_proposal_reviews
   where review_id=v_snapshot.review_id and task_id=v_snapshot.task_id for update;
  if not found or v_review.status <> 'awaiting_owner_review'
     or v_review.repository <> v_snapshot.repository
     or v_review.branch <> v_snapshot.branch
     or v_review.base_sha <> v_snapshot.base_sha
     or v_review.path <> v_authorization.path
     or v_review.proposal_sha256 <> v_authorization.proposal_sha256
     or v_review.record_sha256 <> v_authorization.review_record_sha256
     or exists(select 1 from public.platform_development_proposal_review_decisions d
       where d.review_id=v_review.review_id) then return false; end if;

  select * into v_policy from public.platform_autonomy_policies
   where policy_id=v_snapshot.policy_id and owner_user_id=v_snapshot.owner_user_id
     and status='active' and revoked_at is null and expires_at>clock_timestamp()
   for share;
  if not found or v_policy.policy_payload is distinct from v_snapshot.scope_snapshot then return false; end if;

  select * into v_attestation from public.platform_autonomy_runner_attestations
   where attestation_id=v_snapshot.attestation_id and policy_id=v_snapshot.policy_id
     and owner_user_id=v_snapshot.owner_user_id and repository=v_snapshot.repository
     and ref='refs/heads/feature/auth-recovery-test'
     and commit_sha=v_snapshot.base_sha and token_expires_at>clock_timestamp()
   for update;
  if not found then return false; end if;

  select * into v_authorization
   from public.platform_development_agent_execution_authorizations
   where authorization_id=v_snapshot.authorization_id
     and owner_user_id=v_snapshot.owner_user_id for update;
  if not found or v_authorization.status <> 'active'
     or v_authorization.expires_at <= clock_timestamp()
     or v_authorization.task_id <> v_snapshot.task_id
     or v_authorization.review_id <> v_snapshot.review_id
     or v_authorization.policy_id <> v_snapshot.policy_id
     or v_authorization.attestation_id <> v_snapshot.attestation_id
     or v_authorization.base_sha <> v_snapshot.base_sha
     or v_authorization.scope_snapshot is distinct from v_snapshot.scope_snapshot
  then return false; end if;

  select * into v_session from public.platform_development_agent_handoff_sessions
   where session_id=p_session_id for update;
  if not found or v_session.status <> p_expected_status
     or v_session.worker_id <> p_worker_id
     or v_session.nonce_sha256 <> digest(p_handoff_nonce,'sha256')
     or v_session.expires_at <= clock_timestamp()
     or v_session.authorization_id <> v_snapshot.authorization_id
  then return false; end if;
  return true;
end;
$function$;

create or replace function public.start_platform_development_agent_session(
  p_session_id uuid,p_worker_id text,p_handoff_nonce text,p_correlation_id text
) returns boolean
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_count integer;
begin
  if p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}$'
     or not public.validate_platform_development_agent_session(
       p_session_id,p_worker_id,p_handoff_nonce,'claimed')
  then return false; end if;
  update public.platform_development_agent_handoff_sessions
   set status='running',started_at=clock_timestamp(),heartbeat_at=clock_timestamp()
   where session_id=p_session_id and status='claimed';
  get diagnostics v_count=row_count;
  if v_count <> 1 then return false; end if;
  insert into public.platform_development_agent_handoff_events(
    session_id,event_type,reason_code,details,correlation_id
  ) values (p_session_id,'started','worker_started','{}'::jsonb,p_correlation_id);
  return true;
end;
$function$;

create or replace function public.heartbeat_platform_development_agent_session(
  p_session_id uuid,p_worker_id text,p_handoff_nonce text,p_correlation_id text
) returns boolean
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_count integer;
begin
  if p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}$'
     or not public.validate_platform_development_agent_session(
       p_session_id,p_worker_id,p_handoff_nonce,'running')
  then return false; end if;
  update public.platform_development_agent_handoff_sessions
   set heartbeat_at=clock_timestamp(),
       expires_at=least(clock_timestamp()+interval '2 minutes',created_at+interval '30 minutes')
   where session_id=p_session_id and status='running'
     and created_at+interval '30 minutes'>clock_timestamp();
  get diagnostics v_count=row_count;
  if v_count <> 1 then return false; end if;
  insert into public.platform_development_agent_handoff_events(
    session_id,event_type,reason_code,details,correlation_id
  ) values (p_session_id,'heartbeat','worker_heartbeat','{}'::jsonb,p_correlation_id);
  return true;
end;
$function$;

create or replace function public.revoke_platform_development_agent_session(
  p_owner_user_id uuid,p_session_id uuid,p_reason text,p_correlation_id text
) returns boolean
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_session public.platform_development_agent_handoff_sessions%rowtype;
        v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' or p_owner_user_id is null
     or p_session_id is null or p_reason is null
     or length(btrim(p_reason)) not between 8 and 200
     or p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}$'
  then return false; end if;
  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null for share;
  if not found then return false; end if;
  select * into v_session from public.platform_development_agent_handoff_sessions
   where session_id=p_session_id and owner_user_id=p_owner_user_id for update;
  if not found or v_session.status not in ('claimed','running') then return false; end if;
  update public.platform_development_agent_handoff_sessions
   set status='revoked',finished_at=clock_timestamp(),terminal_reason=btrim(p_reason)
   where session_id=p_session_id and status in ('claimed','running');
  get diagnostics v_count=row_count;
  if v_count <> 1 then return false; end if;
  insert into public.platform_development_agent_handoff_events(
    session_id,event_type,actor_user_id,reason_code,details,correlation_id
  ) values (p_session_id,'revoked',p_owner_user_id,'owner_revoked',
    jsonb_build_object('reason',btrim(p_reason)),p_correlation_id);
  return true;
end;
$function$;

create or replace function public.emergency_stop_platform_development_agent(
  p_owner_user_id uuid,p_reason text,p_correlation_id text
) returns integer
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare v_count integer;
begin
  if coalesce(auth.role(),'') <> 'service_role' or p_owner_user_id is null
     or p_reason is null or length(btrim(p_reason)) not between 8 and 200
     or p_correlation_id is null or p_correlation_id !~ '^[A-Za-z0-9._:-]{8,128}(uuid,uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.validate_platform_development_agent_session(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.validate_platform_development_agent_session(uuid,text,text,text) to service_role;
revoke all on function public.start_platform_development_agent_session(uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.heartbeat_platform_development_agent_session(uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.revoke_platform_development_agent_session(uuid,uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.claim_platform_development_agent_session(uuid,uuid,text,text,text) to service_role;
grant execute on function public.start_platform_development_agent_session(uuid,text,text,text) to service_role;
grant execute on function public.heartbeat_platform_development_agent_session(uuid,text,text,text) to service_role;
grant execute on function public.revoke_platform_development_agent_session(uuid,uuid,text,text) to service_role;
revoke all on function public.emergency_stop_platform_development_agent(uuid,text,text) from public,anon,authenticated;
grant execute on function public.emergency_stop_platform_development_agent(uuid,text,text) to service_role;

comment on function public.claim_platform_development_agent_session(uuid,uuid,text,text,text) is
 'Atomic fail-closed claim. Requires explicit owner-bound active authorization and enabled queue; returns one short-lived random handoff nonce once and stores only SHA-256 digest.';
comment on function public.start_platform_development_agent_session(uuid,text,text,text) is
 'Starts a claimed session once using worker-bound one-time secret and current global gate.';
comment on function public.heartbeat_platform_development_agent_session(uuid,text,text,text) is
 'Refreshes a running session for at most two minutes per heartbeat and 30 minutes total; checks emergency gate.';
comment on function public.revoke_platform_development_agent_session(uuid,uuid,text,text) is
 'Owner-only stop operation for claimed/running sessions; terminal state is immutable.';

  then return 0; end if;
  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null for share;
  if not found then return 0; end if;

  -- Same control -> session lock order as start/heartbeat/claim.
  update public.platform_development_agent_control
   set queue_enabled=false,emergency_paused=true,
       updated_at=clock_timestamp(),updated_by=p_owner_user_id,
       reason=btrim(p_reason)
   where control_key='global';
  with stopped as (
    update public.platform_development_agent_handoff_sessions
     set status='revoked',finished_at=clock_timestamp(),terminal_reason=btrim(p_reason)
     where status in ('claimed','running')
     returning session_id,owner_user_id,correlation_id
  )
  insert into public.platform_development_agent_handoff_events(
    session_id,event_type,actor_user_id,reason_code,details,correlation_id
  )
  select session_id,'revoked',p_owner_user_id,'emergency_stop',
         jsonb_build_object('reason',btrim(p_reason)),correlation_id
    from stopped;
  get diagnostics v_count=row_count;
  return v_count;
end;
$function$;

revoke all on function public.claim_platform_development_agent_session(uuid,uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.start_platform_development_agent_session(uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.heartbeat_platform_development_agent_session(uuid,text,text,text)
 from public,anon,authenticated;
revoke all on function public.revoke_platform_development_agent_session(uuid,uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.claim_platform_development_agent_session(uuid,uuid,text,text,text) to service_role;
grant execute on function public.start_platform_development_agent_session(uuid,text,text,text) to service_role;
grant execute on function public.heartbeat_platform_development_agent_session(uuid,text,text,text) to service_role;
grant execute on function public.revoke_platform_development_agent_session(uuid,uuid,text,text) to service_role;

comment on function public.claim_platform_development_agent_session(uuid,uuid,text,text,text) is
 'Atomic fail-closed claim. Requires explicit owner-bound active authorization and enabled queue; returns one short-lived random handoff nonce once and stores only SHA-256 digest.';
comment on function public.start_platform_development_agent_session(uuid,text,text,text) is
 'Starts a claimed session once using worker-bound one-time secret and current global gate.';
comment on function public.heartbeat_platform_development_agent_session(uuid,text,text,text) is
 'Refreshes a running session for at most two minutes per heartbeat and 30 minutes total; checks emergency gate.';
comment on function public.revoke_platform_development_agent_session(uuid,uuid,text,text) is
 'Owner-only stop operation for claimed/running sessions; terminal state is immutable.';

comment on function public.emergency_stop_platform_development_agent(uuid,text,text) is
 'Owner-authorized kill switch: disables queue, sets emergency pause and revokes every active handoff session atomically.';
