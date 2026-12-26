-- Add queue-age metadata to the service-only Stripe recovery candidate listing.
-- This is a forward migration; it does not enable a scheduler or deploy the worker.

drop function if exists public.list_stripe_webhook_recovery_candidates(integer);

create function public.list_stripe_webhook_recovery_candidates(p_limit integer default 20)
returns table (
  stripe_event_id text,
  event_type text,
  stripe_object_id text,
  attempt_count integer,
  received_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'Invalid recovery batch size' using errcode = '22023';
  end if;

  return query
  select e.stripe_event_id, e.event_type, e.stripe_object_id, e.attempt_count, e.received_at
  from public.stripe_webhook_events e
  where e.event_type in (
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'checkout.session.expired'
    )
    and e.stripe_object_id is not null
    and e.processing_status <> 'exhausted'
    and e.attempt_count < 8
    and (
      (e.processing_status in ('received', 'failed') and e.next_attempt_at <= now())
      or (e.processing_status = 'processing' and e.processing_started_at <= now() - interval '5 minutes')
    )
  order by e.next_attempt_at, e.received_at
  limit p_limit;
end;
$$;

revoke all on function public.list_stripe_webhook_recovery_candidates(integer) from public, anon, authenticated;
grant execute on function public.list_stripe_webhook_recovery_candidates(integer) to service_role;
