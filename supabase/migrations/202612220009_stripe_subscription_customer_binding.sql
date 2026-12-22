-- Bind a verified Stripe subscription to the customer already owned by a company.
-- Webhook signature verification and canonical Stripe API retrieval happen in the Edge Function.
-- This RPC only establishes the customer -> subscription mapping and is service-role-only.

create or replace function public.bind_stripe_subscription_to_customer(
  p_stripe_subscription_id text,
  p_stripe_customer_id text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
begin
  if coalesce(p_stripe_subscription_id, '') !~ '^sub_[A-Za-z0-9]+$'
     or coalesce(p_stripe_customer_id, '') !~ '^cus_[A-Za-z0-9]+$' then
    raise exception 'Invalid Stripe customer or subscription ID' using errcode = '22023';
  end if;

  update public.company_billing b
  set stripe_subscription_id = p_stripe_subscription_id,
      updated_at = now()
  where b.stripe_customer_id = p_stripe_customer_id
    and (b.stripe_subscription_id is null
         or b.stripe_subscription_id = p_stripe_subscription_id)
  returning b.company_id into v_company_id;

  -- NULL means the customer is not mapped to a company, or this subscription
  -- is already bound to a different customer/subscription mapping.
  return v_company_id;
end;
$$;

revoke all on function public.bind_stripe_subscription_to_customer(text, text)
  from public, anon, authenticated;
grant execute on function public.bind_stripe_subscription_to_customer(text, text)
  to service_role;
