-- Recover a same-company pending Checkout safely after a browser/network retry.
-- A pending reservation for a different company remains blocked for this owner.
drop function if exists public.reserve_company_trial(uuid,uuid);

create function public.reserve_company_trial(p_company_id uuid,p_idempotency_key uuid)
returns table(reservation_id uuid,reservation_status text,reserved_company_id uuid)
language plpgsql security definer set search_path=''
as $$
declare
  v_owner uuid;
  v_existing public.company_trial_reservations%rowtype;
  v_id uuid;
begin
  if p_company_id is null or p_idempotency_key is null then
    raise exception 'Company and idempotency key are required' using errcode='22023';
  end if;
  select c.owner_id into v_owner from public.companies c where c.id=p_company_id;
  if v_owner is null then raise exception 'Company not found' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,0));

  if exists(select 1 from public.company_trial_claims c where c.owner_id=v_owner) then
    return query select null::uuid,'consumed'::text,null::uuid;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.idempotency_key=p_idempotency_key for update;
  if found then
    if v_existing.company_id<>p_company_id then
      raise exception 'Idempotency key belongs to another company' using errcode='23505';
    end if;
    return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    return;
  end if;

  select r.* into v_existing from public.company_trial_reservations r
    where r.owner_id=v_owner and r.status='pending' for update;
  if found then
    if v_existing.company_id=p_company_id then
      -- Reuse the same durable reservation and Stripe idempotency key. This
      -- recovers a Checkout session when the browser lost the first response.
      return query select v_existing.reservation_id,v_existing.status,v_existing.company_id;
    else
      return query select null::uuid,'pending'::text,v_existing.company_id;
    end if;
    return;
  end if;

  insert into public.company_trial_reservations(owner_id,company_id,idempotency_key)
    values(v_owner,p_company_id,p_idempotency_key)
    returning company_trial_reservations.reservation_id into v_id;
  return query select v_id,'pending'::text,p_company_id;
end $$;

revoke all on function public.reserve_company_trial(uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_company_trial(uuid,uuid) to service_role;
