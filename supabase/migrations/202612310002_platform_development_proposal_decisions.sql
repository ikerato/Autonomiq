-- Append-only terminal decisions for private platform development proposal reviews.
-- Original signed review records remain immutable. Local/CI only until separately authorized.
create table if not exists public.platform_development_proposal_review_decisions (
  decision_id uuid primary key default gen_random_uuid(),
  review_id text not null unique
    references public.platform_development_proposal_reviews(review_id) on delete restrict,
  task_id text not null references public.platform_development_tasks(task_id) on delete restrict,
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  decision text not null check (decision in ('rejected','withdrawn')),
  reason text not null check (length(btrim(reason)) between 8 and 500),
  decided_at timestamptz not null default clock_timestamp()
);

create index if not exists platform_development_proposal_review_decisions_owner_idx
  on public.platform_development_proposal_review_decisions(owner_user_id, decided_at desc);

alter table public.platform_development_proposal_review_decisions enable row level security;
revoke all on table public.platform_development_proposal_review_decisions from public, anon, authenticated, service_role;
grant select, insert on table public.platform_development_proposal_review_decisions to service_role;

create or replace function public.decide_platform_development_proposal_review(
  p_owner_user_id uuid,
  p_review_id text,
  p_task_id text,
  p_decision text,
  p_reason text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_task record;
  v_review record;
  v_inserted integer;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_owner_user_id is null
     or p_review_id is null or p_review_id !~ '^REV-[A-Z0-9-]{3,48}$'
     or p_task_id is null or p_task_id !~ '^DEVAGENT-[A-Z0-9-]{1,48}$'
     or p_decision is null or p_decision not in ('rejected','withdrawn')
     or p_reason is null or length(btrim(p_reason)) not between 8 and 500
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

  -- Keep the same task-then-review lock order as atomic nonce consumption.
  select task_id, repository, branch, status
    into v_task
  from public.platform_development_tasks
  where task_id = p_task_id
  for update;

  if not found or v_task.repository <> 'ikerato/Autonomiq'
     or v_task.branch <> 'feature/auth-recovery-test'
     or v_task.status not in ('pending','blocked')
  then
    return false;
  end if;

  select review_id, task_id, repository, branch, status
    into v_review
  from public.platform_development_proposal_reviews
  where review_id = p_review_id
  for update;

  if not found or v_review.task_id <> p_task_id
     or v_review.repository <> 'ikerato/Autonomiq'
     or v_review.branch <> 'feature/auth-recovery-test'
     or v_review.status <> 'awaiting_owner_review'
  then
    return false;
  end if;

  insert into public.platform_development_proposal_review_decisions(
    review_id, task_id, owner_user_id, decision, reason
  ) values (
    p_review_id, p_task_id, p_owner_user_id, p_decision, btrim(p_reason)
  ) on conflict (review_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$function$;

revoke all on function public.decide_platform_development_proposal_review(uuid,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.decide_platform_development_proposal_review(uuid,text,text,text,text)
  to service_role;

comment on table public.platform_development_proposal_review_decisions is
  'Append-only terminal owner decisions. Original signed proposal review payloads are never mutated.';
comment on function public.decide_platform_development_proposal_review(uuid,text,text,text,text) is
  'Service-role-only, one-time rejection/withdrawal. Locks active owner, task and pending review; does not execute or mutate GitHub.';
