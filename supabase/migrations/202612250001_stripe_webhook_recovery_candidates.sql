-- Bounded, service-role-only read path for the Stripe webhook recovery worker.
-- It does not claim rows; claim_stripe_webhook_event remains the single concurrency gate.
create or replace function public.list_stripe_webhook_recovery_candidates(p_limit integer default 20)
returns table(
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
  if p_limit is null or p_limit < 1 or p_limit > 20 then
    raise exception 'Recovery batch limit must be between 1 and 20' using errcode = '22023';
  end if;

  return query
  select e.stripe_event_id, e.event_type, e.stripe_object_id, e.attempt_count, e.received_at
  from public.stripe_webhook_events e
  where e.stripe_object_id is not null
    and e.event_type in (
      'customer.subscription.created',
      'customer.subscription.updated',
      'customer.subscription.deleted',
      'checkout.session.expired'
    )
    and e.attempt_count < 12
    and (
      (e.processing_status = 'received' and e.updated_at <= now() - interval '10 seconds')
      or
      (e.processing_status = 'failed' and e.updated_at <= now() -
        make_interval(secs => least(3600, 30 * power(2, least(e.attempt_count, 7))::integer)))
      or
      (e.processing_status = 'processing' and e.processing_started_at <= now() - interval '5 minutes')
    )
  order by e.received_at asc
  limit p_limit;
end;
$$;

revoke all on function public.list_stripe_webhook_recovery_candidates(integer) from public, anon, authenticated;
grant execute on function public.list_stripe_webhook_recovery_candidates(integer) to service_role;
