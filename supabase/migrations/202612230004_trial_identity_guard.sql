-- Permanent one-trial identity ledger. Email is normalized and HMACed in the Edge Function;
-- only the keyed digest is persisted. Claims survive auth-user deletion/recreation.
alter table public.company_trial_claims
  drop constraint if exists company_trial_claims_owner_id_fkey;

create table if not exists public.company_trial_identity_claims (
  identity_key_hash text primary key check (identity_key_hash ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null,
  reservation_id uuid not null unique,
  claimed_at timestamptz not null default now()
);
alter table public.company_trial_identity_claims enable row level security;
revoke all on table public.company_trial_identity_claims from public, anon, authenticated;
grant all on table public.company_trial_identity_claims to service_role;

alter table public.company_trial_reservations
  add column if not exists identity_key_hash text
  check (identity_key_hash is null or identity_key_hash ~ '^[0-9a-f]{64}

drop function if exists public.reserve_company_trial(uuid,uuid);
create function public.reserve_company_trial(
  p_company_id uuid,
  p_idempotency_key uuid,
  p_identity_key_hash text
)
returns table(reservation_id uuid,reservation_status text,reserved_company_id uuid)
language plpgsql security definer set search_path=''
as $$
declare
  v_owner uuid;
  v_existing public.company_trial_reservations%rowtype;
  v_id uuid;
begin
  if p_company_id is null or p_idempotency_key is null
    or coalesce(p_identity_key_hash,'') !~ '^[0-9a-f]{64}$' then
    raise exception 'Company, idempotency key and verified trial identity are required' using errcode='22023';
  end if;
  select c.owner_id into v_owner from public.companies c where c.id=p_company_id;
  if v_owner is null then raise exception 'Company not found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_identity_key_hash,1));

  if exists(select 1 from public.company_trial_claims c where c.owner_id=v_owner)
    or exists(select 1 from public.company_trial_identity_claims i where i.identity_key_hash=p_identity_key_hash) then
    return query select null::uuid,'consumed'::text,null::uuid;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.company_id<>p_company_id or v_existing.identity_key_hash is distinct from p_identity_key_hash then
      raise exception 'Idempotency key belongs to a different company or identity' using errcode='23505';
    end if;
    return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.identity_key_hash=p_identity_key_hash and r.status='pending' for update;
  if found and v_existing.owner_id<>v_owner then
    return query select null::uuid,'pending'::text,null::uuid;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.status='pending' for update;
  if found then
    if v_existing.company_id=p_company_id and v_existing.identity_key_hash=p_identity_key_hash then
      return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    else
      return query select null::uuid,'pending'::text,v_existing.company_id;
    end if;
    return;
  end if;

  insert into public.company_trial_reservations(owner_id,company_id,idempotency_key,identity_key_hash)
    values(v_owner,p_company_id,p_idempotency_key,p_identity_key_hash)
    returning company_trial_reservations.reservation_id into v_id;
  return query select v_id,'pending'::text,p_company_id;
end $$;

create or replace function public.consume_company_trial_reservation(
  p_reservation_id uuid,p_company_id uuid,p_customer_id text,p_subscription_id text,
  p_trial_started_at timestamptz,p_trial_ends_at timestamptz)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  v public.company_trial_reservations%rowtype;
  v_claimed uuid;
  v_identity text;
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
    or v.identity_key_hash is null
    or v.stripe_customer_id is distinct from p_customer_id or v.stripe_session_id is null
    or not exists(select 1 from public.company_billing b
      where b.company_id=p_company_id and b.stripe_customer_id=p_customer_id)
    or exists(select 1 from public.company_trial_claims c where c.owner_id=v.owner_id) then
    return false;
  end if;

  insert into public.company_trial_identity_claims(identity_key_hash,owner_id,reservation_id)
    values(v.identity_key_hash,v.owner_id,v.reservation_id)
    on conflict(identity_key_hash) do nothing returning identity_key_hash into v_identity;
  if v_identity is null then return false; end if;

  insert into public.company_trial_claims(owner_id,claimed_company_id,trial_started_at,trial_ends_at)
    values(v.owner_id,p_company_id,p_trial_started_at,p_trial_ends_at)
    on conflict(owner_id) do nothing returning owner_id into v_claimed;
  if v_claimed is null then
    delete from public.company_trial_identity_claims where identity_key_hash=v.identity_key_hash
      and reservation_id=v.reservation_id;
    return false;
  end if;
  update public.company_trial_reservations set status='consumed',
    stripe_subscription_id=p_subscription_id,updated_at=now()
    where reservation_id=p_reservation_id and status='pending';
  return found;
exception when unique_violation then return false;
end $$;

revoke all on function public.reserve_company_trial(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_company_trial(uuid,uuid,text) to service_role;
);

create unique index if not exists company_trial_reservations_pending_identity_uidx
  on public.company_trial_reservations(identity_key_hash)
  where status='pending' and identity_key_hash is not null;

drop function if exists public.reserve_company_trial(uuid,uuid);
create function public.reserve_company_trial(
  p_company_id uuid,
  p_idempotency_key uuid,
  p_identity_key_hash text
)
returns table(reservation_id uuid,reservation_status text,reserved_company_id uuid)
language plpgsql security definer set search_path=''
as $$
declare
  v_owner uuid;
  v_existing public.company_trial_reservations%rowtype;
  v_id uuid;
begin
  if p_company_id is null or p_idempotency_key is null
    or coalesce(p_identity_key_hash,'') !~ '^[0-9a-f]{64}$' then
    raise exception 'Company, idempotency key and verified trial identity are required' using errcode='22023';
  end if;
  select c.owner_id into v_owner from public.companies c where c.id=p_company_id;
  if v_owner is null then raise exception 'Company not found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));
  perform pg_advisory_xact_lock(hashtextextended(p_identity_key_hash,1));

  if exists(select 1 from public.company_trial_claims c where c.owner_id=v_owner)
    or exists(select 1 from public.company_trial_identity_claims i where i.identity_key_hash=p_identity_key_hash) then
    return query select null::uuid,'consumed'::text,null::uuid;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.company_id<>p_company_id or v_existing.identity_key_hash is distinct from p_identity_key_hash then
      raise exception 'Idempotency key belongs to a different company or identity' using errcode='23505';
    end if;
    return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.status='pending' for update;
  if found then
    if v_existing.company_id=p_company_id and v_existing.identity_key_hash=p_identity_key_hash then
      return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    else
      return query select null::uuid,'pending'::text,v_existing.company_id;
    end if;
    return;
  end if;

  insert into public.company_trial_reservations(owner_id,company_id,idempotency_key,identity_key_hash)
    values(v_owner,p_company_id,p_idempotency_key,p_identity_key_hash)
    returning company_trial_reservations.reservation_id into v_id;
  return query select v_id,'pending'::text,p_company_id;
end $$;

create or replace function public.consume_company_trial_reservation(
  p_reservation_id uuid,p_company_id uuid,p_customer_id text,p_subscription_id text,
  p_trial_started_at timestamptz,p_trial_ends_at timestamptz)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  v public.company_trial_reservations%rowtype;
  v_claimed uuid;
  v_identity text;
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
    or v.identity_key_hash is null
    or v.stripe_customer_id is distinct from p_customer_id or v.stripe_session_id is null
    or not exists(select 1 from public.company_billing b
      where b.company_id=p_company_id and b.stripe_customer_id=p_customer_id)
    or exists(select 1 from public.company_trial_claims c where c.owner_id=v.owner_id) then
    return false;
  end if;

  insert into public.company_trial_identity_claims(identity_key_hash,owner_id,reservation_id)
    values(v.identity_key_hash,v.owner_id,v.reservation_id)
    on conflict(identity_key_hash) do nothing returning identity_key_hash into v_identity;
  if v_identity is null then return false; end if;

  insert into public.company_trial_claims(owner_id,claimed_company_id,trial_started_at,trial_ends_at)
    values(v.owner_id,p_company_id,p_trial_started_at,p_trial_ends_at)
    on conflict(owner_id) do nothing returning owner_id into v_claimed;
  if v_claimed is null then
    delete from public.company_trial_identity_claims where identity_key_hash=v.identity_key_hash
      and reservation_id=v.reservation_id;
    return false;
  end if;
  update public.company_trial_reservations set status='consumed',
    stripe_subscription_id=p_subscription_id,updated_at=now()
    where reservation_id=p_reservation_id and status='pending';
  return found;
exception when unique_violation then return false;
end $$;

revoke all on function public.reserve_company_trial(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.reserve_company_trial(uuid,uuid,text) to service_role;
