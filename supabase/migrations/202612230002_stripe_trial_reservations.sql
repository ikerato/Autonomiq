-- Recoverable Stripe trial reservations. CI applies this only to an isolated local database.
-- A reservation is not a claim: only a canonical Stripe trialing subscription consumes it.
create table if not exists public.company_trial_reservations (
  reservation_id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null,
  idempotency_key uuid not null,
  status text not null default 'pending' check (status in ('pending','consumed','released')),
  stripe_customer_id text,
  stripe_session_id text unique,
  stripe_subscription_id text unique,
  lease_expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (stripe_customer_id is null or stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  check (stripe_session_id is null or stripe_session_id ~ '^cs_(test|live)_[A-Za-z0-9]+$'),
  check (stripe_subscription_id is null or stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$')
);
create unique index if not exists company_trial_reservations_owner_key_uidx
  on public.company_trial_reservations(owner_id,idempotency_key);
create unique index if not exists company_trial_reservations_pending_owner_uidx
  on public.company_trial_reservations(owner_id) where status='pending';
create index if not exists company_trial_reservations_expiry_idx
  on public.company_trial_reservations(lease_expires_at) where status='pending';
alter table public.company_trial_reservations enable row level security;
revoke all on table public.company_trial_reservations from public,anon,authenticated;
grant all on table public.company_trial_reservations to service_role;

create or replace function public.reserve_company_trial(p_company_id uuid,p_idempotency_key uuid)
returns table(reservation_id uuid,reservation_status text)
language plpgsql security definer set search_path=''
as $$
declare v_owner uuid; v_existing public.company_trial_reservations%rowtype; v_id uuid;
begin
  if p_company_id is null or p_idempotency_key is null then
    raise exception 'Company and idempotency key are required' using errcode='22023';
  end if;
  select c.owner_id into v_owner from public.companies c where c.id=p_company_id;
  if v_owner is null then raise exception 'Company not found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
  if exists(select 1 from public.company_trial_claims c where c.owner_id=v_owner) then
    return query select null::uuid,'consumed'::text; return;
  end if;
  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.company_id<>p_company_id then
      raise exception 'Idempotency key belongs to another company' using errcode='23505';
    end if;
    return query select v_existing.reservation_id,v_existing.status; return;
  end if;
  if exists(select 1 from public.company_trial_reservations r where r.owner_id=v_owner and r.status='pending') then
    return query select null::uuid,'pending'::text; return;
  end if;
  insert into public.company_trial_reservations(owner_id,company_id,idempotency_key)
    values(v_owner,p_company_id,p_idempotency_key) returning company_trial_reservations.reservation_id into v_id;
  return query select v_id,'pending'::text;
end $$;

create or replace function public.attach_company_trial_checkout(p_reservation_id uuid,p_customer_id text,p_session_id text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if p_reservation_id is null or coalesce(p_customer_id,'') !~ '^cus_[A-Za-z0-9]+$'
    or coalesce(p_session_id,'') !~ '^cs_(test|live)_[A-Za-z0-9]+$' then
    raise exception 'Invalid Checkout mapping' using errcode='22023';
  end if;
  update public.company_trial_reservations r set stripe_customer_id=p_customer_id,
    stripe_session_id=p_session_id,updated_at=now()
  where r.reservation_id=p_reservation_id and r.status='pending'
    and (r.stripe_customer_id is null or r.stripe_customer_id=p_customer_id)
    and (r.stripe_session_id is null or r.stripe_session_id=p_session_id);
  return found;
exception when unique_violation then return false;
end $$;

create or replace function public.consume_company_trial_reservation(
  p_reservation_id uuid,p_company_id uuid,p_customer_id text,p_subscription_id text,
  p_trial_started_at timestamptz,p_trial_ends_at timestamptz)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v public.company_trial_reservations%rowtype; v_claimed uuid;
begin
  if p_reservation_id is null or p_company_id is null
    or coalesce(p_customer_id,'') !~ '^cus_[A-Za-z0-9]+$'
    or coalesce(p_subscription_id,'') !~ '^sub_[A-Za-z0-9]+$'
    or p_trial_started_at is null or p_trial_ends_at is null or p_trial_ends_at<=p_trial_started_at then
    raise exception 'Invalid canonical trial subscription' using errcode='22023';
  end if;
  select r.* into v from public.company_trial_reservations r
    where r.reservation_id=p_reservation_id for update;
  if not found then return false; end if;
  if v.status='consumed' then
    return v.company_id=p_company_id and v.stripe_customer_id=p_customer_id
      and v.stripe_subscription_id=p_subscription_id;
  end if;
  if v.status<>'pending' or v.company_id<>p_company_id
    or v.stripe_customer_id is distinct from p_customer_id or v.stripe_session_id is null
    or not exists(select 1 from public.company_billing b
      where b.company_id=p_company_id and b.stripe_customer_id=p_customer_id) then
    return false;
  end if;
  insert into public.company_trial_claims(owner_id,claimed_company_id,trial_started_at,trial_ends_at)
    values(v.owner_id,p_company_id,p_trial_started_at,p_trial_ends_at)
    on conflict(owner_id) do nothing returning owner_id into v_claimed;
  if v_claimed is null then return false; end if;
  update public.company_trial_reservations set status='consumed',
    stripe_subscription_id=p_subscription_id,updated_at=now()
    where reservation_id=p_reservation_id and status='pending';
  return found;
exception when unique_violation then return false;
end $$;

-- Invoke only after a signed expiry event and a fresh Stripe GET confirms expired,
-- no subscription, and matching reservation/customer/session metadata.
create or replace function public.release_company_trial_reservation_after_verified_expiry(
  p_reservation_id uuid,p_customer_id text,p_session_id text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if p_reservation_id is null or coalesce(p_customer_id,'') !~ '^cus_[A-Za-z0-9]+$'
    or coalesce(p_session_id,'') !~ '^cs_(test|live)_[A-Za-z0-9]+$' then
    raise exception 'Invalid expired Checkout mapping' using errcode='22023';
  end if;
  update public.company_trial_reservations r set status='released',updated_at=now()
    where r.reservation_id=p_reservation_id and r.status='pending'
      and r.stripe_customer_id=p_customer_id and r.stripe_session_id=p_session_id
      and r.stripe_subscription_id is null;
  return found;
end $$;

revoke all on function public.reserve_company_trial(uuid,uuid) from public,anon,authenticated;
revoke all on function public.attach_company_trial_checkout(uuid,text,text) from public,anon,authenticated;
revoke all on function public.consume_company_trial_reservation(uuid,uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function public.release_company_trial_reservation_after_verified_expiry(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_company_trial(uuid,uuid) to service_role;
grant execute on function public.attach_company_trial_checkout(uuid,text,text) to service_role;
grant execute on function public.consume_company_trial_reservation(uuid,uuid,text,text,timestamptz,timestamptz) to service_role;
grant execute on function public.release_company_trial_reservation_after_verified_expiry(uuid,text,text) to service_role;
