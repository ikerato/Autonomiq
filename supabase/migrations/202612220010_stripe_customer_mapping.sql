-- Persist the Stripe customer created with a stable idempotency key.
-- This RPC is called only by the authenticated Edge Function's service-role client.
create or replace function public.set_stripe_customer_for_company(
  p_company_id uuid,
  p_stripe_customer_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
begin
  if p_company_id is null
     or coalesce(p_stripe_customer_id, '') !~ '^cus_[A-Za-z0-9]+$'
     or not exists (select 1 from public.companies c where c.id = p_company_id) then
    return false;
  end if;

  insert into public.company_billing (company_id, stripe_customer_id)
  values (p_company_id, p_stripe_customer_id)
  on conflict (company_id) do update
    set stripe_customer_id = excluded.stripe_customer_id,
        updated_at = now()
    where public.company_billing.stripe_customer_id is null
       or public.company_billing.stripe_customer_id = excluded.stripe_customer_id
  returning company_id into v_company_id;

  return v_company_id is not null;
exception
  when unique_violation then
    return false;
end;
$$;

revoke all on function public.set_stripe_customer_for_company(uuid, text)
  from public, anon, authenticated;
grant execute on function public.set_stripe_customer_for_company(uuid, text)
  to service_role;
