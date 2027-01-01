-- One-time, owner-bound consumption ledger for signed review receipts.
-- This ledger is separate from execution authorization and never starts a worker.
create table if not exists public.platform_development_review_receipt_consumptions (
  receipt_consumption_id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  approval_id text not null check (approval_id ~ '^[A-Za-z0-9._:-]{8,128}$'),
  receipt_sha256 text not null check (receipt_sha256 ~ '^[a-f0-9]{64}$'),
  review_id text not null references public.platform_development_proposal_reviews(review_id) on delete restrict,
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  consumed_at timestamptz not null default clock_timestamp(),
  unique (approval_id),
  unique (receipt_sha256)
);
create index if not exists platform_development_review_receipt_owner_idx
  on public.platform_development_review_receipt_consumptions(owner_user_id, consumed_at desc);
alter table public.platform_development_review_receipt_consumptions enable row level security;
revoke all on table public.platform_development_review_receipt_consumptions
  from public, anon, authenticated, service_role;

create or replace function public.consume_platform_development_review_receipt(
  p_owner_user_id uuid,
  p_approval_id text,
  p_receipt_sha256 text,
  p_review_id text,
  p_proposal_sha256 text
) returns uuid
language plpgsql security definer set search_path=public,pg_temp
as $function$
declare
  v_review public.platform_development_proposal_reviews%rowtype;
  v_task public.platform_development_tasks%rowtype;
  v_task_id text;
  v_id uuid;
begin
  if coalesce(auth.role(),'') <> 'service_role'
     or p_owner_user_id is null
     or p_approval_id is null or p_approval_id !~ '^[A-Za-z0-9._:-]{8,128}$'
     or p_receipt_sha256 is null or p_receipt_sha256 !~ '^[a-f0-9]{64}$'
     or p_review_id is null or p_proposal_sha256 is null
     or p_proposal_sha256 !~ '^[a-f0-9]{64}$'
  then return null; end if;

  perform 1 from public.platform_memberships
   where user_id=p_owner_user_id and role='platform_owner'
     and status='active' and revoked_at is null
   for share;
  if not found then return null; end if;

  -- Discover the task key without locking, then acquire locks in the global
  -- task -> review order used by approval, rejection and execution authorization.
  select task_id into v_task_id
   from public.platform_development_proposal_reviews
   where review_id=p_review_id;
  if not found then return null; end if;

  select * into v_task from public.platform_development_tasks
   where task_id=v_task_id
   for update;
  if not found or v_task.status <> 'pending'
     or v_task.repository <> 'ikerato/Autonomiq'
     or v_task.branch <> 'feature/auth-recovery-test'
  then return null; end if;

  select * into v_review from public.platform_development_proposal_reviews
   where review_id=p_review_id and task_id=v_task_id
   for update;
  if not found or v_review.status <> 'awaiting_owner_review'
     or v_review.proposal_sha256 <> p_proposal_sha256
     or exists(select 1 from public.platform_development_proposal_review_decisions d
       where d.review_id=p_review_id)
  then return null; end if;

  insert into public.platform_development_review_receipt_consumptions(
    owner_user_id,approval_id,receipt_sha256,review_id,proposal_sha256
  ) values (
    p_owner_user_id,p_approval_id,p_receipt_sha256,p_review_id,p_proposal_sha256
  ) returning receipt_consumption_id into v_id;
  return v_id;
exception when unique_violation or check_violation then
  return null;
end;
$function$;

revoke all on function public.consume_platform_development_review_receipt(uuid,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.consume_platform_development_review_receipt(uuid,text,text,text,text)
  to service_role;
comment on table public.platform_development_review_receipt_consumptions is
  'Atomic one-time consumption of signed review receipts. Separate from execution authorization; no worker claim or side effects.';
