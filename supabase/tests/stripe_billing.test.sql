begin;

select extensions.plan(89);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('51000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'stripe-owner-a@test.invalid', '', now(), now(), now()),
  ('51000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'stripe-owner-b@test.invalid', '', now(), now(), now()),
  ('51000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'stripe-owner-c@test.invalid', '', now(), now(), now());

insert into public.companies (id, name, owner_id)
values
  ('52000000-0000-4000-8000-000000000001', 'Stripe isolated company A', '51000000-0000-4000-8000-000000000001'),
  ('52000000-0000-4000-8000-000000000002', 'Stripe isolated company B', '51000000-0000-4000-8000-000000000001'),
  ('52000000-0000-4000-8000-000000000003', 'Stripe isolated company C', '51000000-0000-4000-8000-000000000002'),
  ('52000000-0000-4000-8000-000000000004', 'Stripe isolated company D', '51000000-0000-4000-8000-000000000002'),
  ('52000000-0000-4000-8000-000000000005', 'Stripe isolated company E', '51000000-0000-4000-8000-000000000003');

insert into public.company_billing (
  company_id, stripe_customer_id, stripe_subscription_id, stripe_price_id,
  plan_interval, subscription_status, trial_started_at, trial_ends_at
)
values (
  '52000000-0000-4000-8000-000000000001',
  'cus_testownera',
  null,
  'price_test_monthly',
  'monthly',
  'trialing',
  now(),
  now() + interval '14 days'
);

insert into public.company_billing (company_id, stripe_customer_id)
values
  ('52000000-0000-4000-8000-000000000003', 'cus_trialownerb'),
  ('52000000-0000-4000-8000-000000000005', 'cus_trialownerc');


insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('51000000-0000-0000-8000-000000000004', 'authenticated', 'authenticated', 'stripe-owner-b-recreated@test.invalid', '', now(), now(), now());
insert into public.companies (id, name, owner_id)
values ('52000000-0000-4000-8000-000000000006', 'Recreated identity company B', '51000000-0000-0000-8000-000000000004');

set local role service_role;

create temporary table trial_reservation_test_ids (
  owner_b_reservation uuid,
  owner_c_reservation uuid
);

insert into trial_reservation_test_ids(owner_b_reservation)
select reservation_id from public.reserve_company_trial(
  '52000000-0000-4000-8000-000000000003',
  '53000000-0000-4000-8000-000000000001', repeat('b',64)
);
select extensions.is(
  (select count(*)::integer from trial_reservation_test_ids where owner_b_reservation is not null),
  1, 'first reservation is created for the owner'
);
select extensions.is(
  (select reservation_id from public.reserve_company_trial('52000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000006',repeat('b',64))),
  (select owner_b_reservation from trial_reservation_test_ids),
  'retry after browser state loss recovers same-company pending reservation'
);
select extensions.is(
  (select reservation_id from public.reserve_company_trial('52000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000001',repeat('b',64))),
  (select owner_b_reservation from trial_reservation_test_ids),
  'retry with same idempotency key returns original reservation'
);
select extensions.is(
  (select reservation_status from public.reserve_company_trial('52000000-0000-4000-8000-000000000004','53000000-0000-4000-8000-000000000002',repeat('b',64))),
  'pending', 'another company of same owner cannot reserve concurrently'
);
select extensions.is(
  (select reservation_id from public.reserve_company_trial('52000000-0000-4000-8000-000000000004','53000000-0000-4000-8000-000000000002',repeat('b',64))),
  null::uuid, 'blocked second company does not create a reservation'
);
select extensions.is(
  public.attach_company_trial_checkout((select owner_b_reservation from trial_reservation_test_ids),'cus_trialownerb','cs_test_trialownerb'),
  true, 'reservation attaches to its Stripe customer and Checkout session'
);
select extensions.is(
  public.attach_company_trial_checkout((select owner_b_reservation from trial_reservation_test_ids),'cus_trialownerb','cs_test_trialownerb'),
  true, 'same Checkout mapping can be attached idempotently'
);
select extensions.is(
  public.consume_company_trial_reservation((select owner_b_reservation from trial_reservation_test_ids),'52000000-0000-4000-8000-000000000003','cus_trialownerb','sub_trialownerb',now(),now()+interval '14 days'),
  true, 'canonical trial subscription consumes matching reservation'
);
select extensions.is(
  public.consume_company_trial_reservation((select owner_b_reservation from trial_reservation_test_ids),'52000000-0000-4000-8000-000000000003','cus_trialownerb','sub_trialownerb',now(),now()+interval '14 days'),
  true, 'same canonical subscription consumption is idempotent'
);
select extensions.is(
  (select status from public.company_trial_reservations where reservation_id=(select owner_b_reservation from trial_reservation_test_ids)),
  'consumed', 'consumed reservation is permanently marked'
);
select extensions.is(
  (select reservation_status from public.reserve_company_trial('52000000-0000-4000-8000-000000000004','53000000-0000-4000-8000-000000000003',repeat('b',64))),
  'consumed', 'consumed claim blocks another company of the same owner'
);
insert into trial_reservation_test_ids(owner_c_reservation)
select reservation_id from public.reserve_company_trial('52000000-0000-4000-8000-000000000005','53000000-0000-4000-8000-000000000004',repeat('c',64));
select extensions.is(
  (select count(*)::integer from trial_reservation_test_ids where owner_c_reservation is not null),
  1, 'a different owner can reserve independently'
);

select extensions.is(
  (select reservation_id from public.reserve_company_trial(
    '52000000-0000-4000-8000-000000000006','53000000-0000-4000-8000-000000000007',repeat('b',64)
  )),
  null::uuid,
  'a recreated account with the same verified identity cannot claim a second trial'
);

select extensions.is(
  public.attach_company_trial_checkout((select owner_c_reservation from trial_reservation_test_ids where owner_c_reservation is not null),'cus_trialownerc','cs_test_trialownerc'),
  true, 'second owner reservation attaches to its own Checkout session'
);
select extensions.is(
  public.release_company_trial_reservation_after_verified_expiry((select owner_c_reservation from trial_reservation_test_ids where owner_c_reservation is not null),'cus_trialownerc','cs_test_trialownerc'),
  true, 'verified expired Checkout releases pending reservation'
);
select extensions.is(
  public.release_company_trial_reservation_after_verified_expiry((select owner_c_reservation from trial_reservation_test_ids where owner_c_reservation is not null),'cus_trialownerc','cs_test_trialownerc'),
  false, 'released reservation cannot be released twice'
);
select extensions.is(
  (select reservation_id is not null from public.reserve_company_trial('52000000-0000-4000-8000-000000000005','53000000-0000-4000-8000-000000000005',repeat('c',64))),
  true, 'verified release permits a fresh reservation with a new idempotency key'
);

set local role service_role;

select extensions.is(
  public.bind_stripe_subscription_to_customer('sub_testownera', 'cus_testownera'),
  '52000000-0000-4000-8000-000000000001'::uuid,
  'first verified subscription event binds to the company already mapped to its customer'
);

select extensions.is(
  public.bind_stripe_subscription_to_customer('sub_testownera', 'cus_testownera'),
  '52000000-0000-4000-8000-000000000001'::uuid,
  'repeated binding of the same customer and subscription is idempotent'
);

select extensions.is(
  public.bind_stripe_subscription_to_customer('sub_otherownera', 'cus_testownera'),
  null::uuid,
  'an existing customer mapping cannot be rebound to a different subscription'
);

select extensions.is(
  public.bind_stripe_subscription_to_customer('sub_testownera', 'cus_unknown'),
  null::uuid,
  'a subscription cannot be bound from an unknown Stripe customer'
);

select extensions.is(
  public.bind_stripe_subscription_to_customer('sub_testownerb', 'cus_testownerb'),
  null::uuid,
  'a customer belonging to no AUTONOMIQ company cannot bind a subscription'
);

select extensions.throws_ok(
  $q$ select public.bind_stripe_subscription_to_customer('invalid', 'cus_testownera') $q$,
  '22023',
  'Invalid Stripe customer or subscription ID',
  'malformed Stripe IDs are rejected before binding'
);

select extensions.is(
  public.set_stripe_customer_for_company(
    '52000000-0000-4000-8000-000000000002',
    'cus_newcompanyb'
  ),
  true,
  'service role can persist a new Stripe customer mapping for a company'
);

select extensions.is(
  public.set_stripe_customer_for_company(
    '52000000-0000-4000-8000-000000000002',
    'cus_newcompanyb'
  ),
  true,
  'persisting the same Stripe customer mapping is idempotent'
);

select extensions.is(
  public.set_stripe_customer_for_company(
    '52000000-0000-4000-8000-000000000002',
    'cus_replacementb'
  ),
  false,
  'an existing Stripe customer mapping cannot be replaced'
);

select extensions.is(
  public.set_stripe_customer_for_company(
    '52999999-0000-4000-8000-000000000099',
    'cus_unknowncompany'
  ),
  false,
  'a Stripe customer cannot be mapped to an unknown company'
);

select extensions.is(
  public.set_stripe_customer_for_company(
    '52000000-0000-4000-8000-000000000002',
    'invalid_customer'
  ),
  false,
  'malformed Stripe customer IDs are rejected'
);

select extensions.is(
  (select stripe_customer_id from public.company_billing
   where company_id = '52000000-0000-4000-8000-000000000002'),
  'cus_newcompanyb',
  'the saved Stripe customer mapping is persisted on company billing'
);

select extensions.is(
  public.claim_company_trial('52000000-0000-4000-8000-000000000001', now(), now() + interval '14 days'),
  true,
  'first trial claim succeeds for the authenticated owner account'
);

select extensions.is(
  public.claim_company_trial('52000000-0000-4000-8000-000000000002', now(), now() + interval '14 days'),
  false,
  'a second company owned by the same user cannot claim another trial'
);

select extensions.is(
  (select count(*)::integer from public.company_trial_claims where owner_id = '51000000-0000-4000-8000-000000000001'),
  1,
  'trial eligibility is stored once per owner, not once per company'
);

select extensions.is(
  (select recorded_status from public.record_stripe_webhook_event(
    'evt_test123', 'customer.subscription.updated', 'sub_testownera',
    repeat('a', 64), now()
  )),
  'received',
  'a new Stripe event is recorded as received'
);

select extensions.is(
  (select is_new from public.record_stripe_webhook_event(
    'evt_test123', 'customer.subscription.updated', 'sub_testownera',
    repeat('a', 64), now()
  )),
  false,
  're-delivery of the same event and payload is idempotent'
);

select extensions.is(
  (select recorded_status from public.record_stripe_webhook_event(
    'evt_test123', 'customer.subscription.updated', 'sub_testownera',
    repeat('a', 64), now()
  )),
  'received',
  'duplicate delivery preserves the current ledger status'
);

select extensions.throws_ok(
  $$ select * from public.record_stripe_webhook_event(
    'evt_test123', 'customer.subscription.updated', 'sub_testownera',
    repeat('b', 64), now()
  ) $$,
  '23505',
  'Stripe event ID reused with different payload',
  'reusing an event ID with a different payload is rejected'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_test123'),
  1,
  'first delivery claims event attempt one'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_test123'),
  null::integer,
  'a concurrent claim is blocked while the processing lease is active'
);

select public.finish_stripe_webhook_event('evt_test123', 1, false, 'temporary_failure');

select extensions.is(
  public.claim_stripe_webhook_event('evt_test123'),
  null::integer,
  'a failed event observes exponential backoff before retry'
);

update public.stripe_webhook_events
set next_attempt_at = now()
where stripe_event_id = 'evt_test123';

select extensions.is(
  public.claim_stripe_webhook_event('evt_test123'),
  2,
  'a failed event can be reclaimed after its retry time'
);

select extensions.is(
  (select count(*)::integer from public.claim_stripe_webhook_recovery_batch(20)),
  0,
  'recovery batch does not reclaim an actively processing event'
);

select extensions.is(
  (select count(*)::integer from public.record_stripe_webhook_event(
    'evt_recoverycandidate', 'customer.subscription.updated', 'sub_testownera',
    repeat('c', 64), now()
  )),
  1,
  'a retry candidate is first persisted in the event ledger'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_recoverycandidate'),
  1,
  'first delivery claims the recovery candidate once'
);

select public.finish_stripe_webhook_event('evt_recoverycandidate', 1, false, 'temporary_failure');

update public.stripe_webhook_events
set next_attempt_at = now()
where stripe_event_id = 'evt_recoverycandidate';

select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id = 'evt_recoverycandidate'),
  1,
  'candidate listing exposes a due failed event'
);

select extensions.is(
  (select processing_status from public.stripe_webhook_events where stripe_event_id = 'evt_recoverycandidate'),
  'failed',
  'candidate listing does not claim or mutate the event'
);

select extensions.is(
  (select attempt_count from public.stripe_webhook_events where stripe_event_id = 'evt_recoverycandidate'),
  1,
  'candidate listing does not increment the attempt counter'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_recoverycandidate'),
  2,
  'the shared single-event claim performs the only recovery claim'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_recoverycandidate'),
  null::integer,
  'a second recovery process cannot claim the active event lease'
);

select public.finish_stripe_webhook_event('evt_recoverycandidate', 2, true, null);


select extensions.is(
  has_function_privilege('authenticated', 'public.claim_stripe_webhook_recovery_batch(integer)', 'EXECUTE'),
  false,
  'authenticated users cannot claim internal Stripe recovery batches'
);

select extensions.is(
  has_function_privilege('service_role', 'public.claim_stripe_webhook_recovery_batch(integer)', 'EXECUTE'),
  true,
  'only service role can claim internal Stripe recovery batches'
);

select extensions.throws_ok(
  $q$ select * from public.claim_stripe_webhook_recovery_batch(51) $q$,
  '22023',
  'Invalid recovery batch size',
  'recovery batch size is strictly bounded'
);

select public.finish_stripe_webhook_event('evt_test123', 2, true, null);

select extensions.is(
  (select recorded_status from public.record_stripe_webhook_event(
    'evt_test123', 'customer.subscription.updated', 'sub_testownera',
    repeat('a', 64), now()
  )),
  'processed',
  'a duplicate of a completed event reports processed'
);

select extensions.is(
  public.claim_stripe_webhook_event('evt_test123'),
  null::integer,
  'a processed event cannot be claimed again'
);

select extensions.is(
  public.enqueue_stripe_subscription_reconciliation('sub_testownera'),
  1::bigint,
  'first subscription webhook creates reconciliation generation one'
);

select extensions.is(
  public.claim_stripe_subscription_reconciliation('sub_testownera'),
  1::bigint,
  'worker claims reconciliation generation one'
);

select extensions.is(
  public.claim_stripe_subscription_reconciliation('sub_testownera'),
  null::bigint,
  'active lease blocks a second worker for the same generation'
);

select extensions.is(
  public.enqueue_stripe_subscription_reconciliation('sub_testownera'),
  2::bigint,
  'a newer webhook increments the reconciliation generation'
);

select extensions.is(
  public.claim_stripe_subscription_reconciliation('sub_testownera'),
  2::bigint,
  'new generation can be claimed while the prior generation is stale'
);

select extensions.is(
  public.apply_stripe_subscription_snapshot(
    'sub_testownera', 1, 'cus_testownera', 'price_test_stale', 'monthly',
    'active', null, null, null, now(), now() + interval '30 days', false
  ),
  false,
  'a snapshot from an older generation is fenced out'
);

select extensions.is(
  public.apply_stripe_subscription_snapshot(
    'sub_testownera', 2, 'cus_testownera', 'price_test_annual', 'annual',
    'active', null, null, null, now(), now() + interval '365 days', false
  ),
  true,
  'the current canonical snapshot is applied successfully'
);

select extensions.is(
  (select subscription_status || ':' || plan_interval || ':' || stripe_price_id
   from public.company_billing where company_id = '52000000-0000-4000-8000-000000000001'),
  'active:annual:price_test_annual',
  'canonical subscription snapshot updates the mapped company billing row'
);

select extensions.is(
  (select reconciled_generation from public.stripe_subscription_reconciliation
   where stripe_subscription_id = 'sub_testownera'),
  2::bigint,
  'successful snapshot advances the reconciled generation'
);

select extensions.is(
  public.claim_stripe_subscription_reconciliation('sub_testownera'),
  null::bigint,
  'fully reconciled generation has no pending work'
);

select extensions.is(
  public.enqueue_stripe_subscription_reconciliation('sub_testownera'),
  3::bigint,
  'a later webhook creates a new generation'
);

select extensions.is(
  public.claim_stripe_subscription_reconciliation('sub_testownera'),
  3::bigint,
  'worker claims the latest generation'
);

select extensions.throws_ok(
  $$ select public.apply_stripe_subscription_snapshot(
    'sub_testownera', 3, 'cus_wrong_owner', 'price_test_annual', 'annual',
    'active', null, null, null, now(), now() + interval '365 days', false
  ) $$,
  '23503',
  'Stripe customer/subscription mapping mismatch',
  'snapshot with a mismatched Stripe customer cannot alter billing state'
);


insert into public.stripe_webhook_events (
  stripe_event_id,event_type,stripe_object_id,payload_sha256,event_created_at,
  processing_status,attempt_count,processing_started_at,updated_at,received_at
) values
  ('evt_recovery_received','customer.subscription.updated','sub_recovery_received',repeat('a',64),now(),'received',0,null,now()-interval '1 minute',now()-interval '4 hours'),
  ('evt_recovery_failed_old','checkout.session.expired','cs_test_recovery_old',repeat('b',64),now(),'failed',2,null,now()-interval '2 hours',now()-interval '3 hours'),
  ('evt_recovery_failed_recent','customer.subscription.updated','sub_recovery_recent',repeat('c',64),now(),'failed',1,null,now(),now()-interval '30 minutes'),
  ('evt_recovery_processing_stale','customer.subscription.deleted','sub_recovery_stale',repeat('d',64),now(),'processing',3,now()-interval '10 minutes',now()-interval '10 minutes',now()-interval '2 hours'),
  ('evt_recovery_processing_fresh','customer.subscription.created','sub_recovery_fresh',repeat('e',64),now(),'processing',1,now(),now(),now()-interval '1 hour'),
  ('evt_recovery_unsupported','customer.updated','cus_recovery_unsupported',repeat('f',64),now(),'failed',10,null,now()-interval '2 hours',now()-interval '2 hours'),
  ('evt_recovery_exhausted','customer.subscription.updated','sub_recovery_exhausted',repeat('1',64),now(),'failed',12,null,now()-interval '2 hours',now()-interval '2 hours');

select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id='evt_recovery_received'),
  1, 'recovery candidate RPC returns eligible received events'
);
select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id='evt_recovery_failed_old'),
  1, 'recovery candidate RPC returns failed events after exponential backoff'
);
select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id='evt_recovery_processing_stale'),
  1, 'recovery candidate RPC returns processing events after lease expiry'
);
select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id in ('evt_recovery_failed_recent','evt_recovery_processing_fresh')),
  0, 'recovery candidate RPC excludes events whose retry delay or lease has not expired'
);
select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(20)
   where stripe_event_id in ('evt_recovery_unsupported','evt_recovery_exhausted')),
  0, 'recovery candidate RPC excludes unsupported event types and exhausted retries'
);
select extensions.throws_ok(
  $ select * from public.list_stripe_webhook_recovery_candidates(21) $,
  '22023', 'Recovery batch limit must be between 1 and 20',
  'recovery candidate RPC rejects batches above the hard maximum'
);
select extensions.is(
  has_function_privilege('authenticated', 'public.list_stripe_webhook_recovery_candidates(integer)', 'EXECUTE'),
  false, 'authenticated users cannot enumerate Stripe recovery candidates'
);
select extensions.is(
  has_function_privilege('service_role', 'public.list_stripe_webhook_recovery_candidates(integer)', 'EXECUTE'),
  true, 'only service role can enumerate Stripe recovery candidates'
);
select extensions.is(
  (select count(*)::integer from public.list_stripe_webhook_recovery_candidates(1)),
  1, 'recovery candidate RPC respects the requested batch size'
);

reset role;

select extensions.is(
  has_table_privilege('authenticated', 'public.company_billing', 'SELECT'),
  true,
  'authenticated users have read privilege on the billing table'
);

select extensions.is(
  has_table_privilege('authenticated', 'public.company_billing', 'UPDATE'),
  false,
  'authenticated users cannot directly update billing state'
);

select extensions.is(
  has_table_privilege('authenticated', 'public.stripe_webhook_events', 'SELECT'),
  false,
  'authenticated users cannot read the private Stripe webhook ledger'
);

select extensions.is(
  has_function_privilege('authenticated', 'public.set_stripe_customer_for_company(uuid,text)', 'EXECUTE'),
  false,
  'authenticated users cannot call the service-role-only Stripe customer mapping RPC'
);

select extensions.is(
  has_function_privilege('service_role', 'public.set_stripe_customer_for_company(uuid,text)', 'EXECUTE'),
  true,
  'service role can call the Stripe customer mapping RPC'
);

select extensions.is(
  not exists (
    select 1 from pg_constraint
    where conrelid='public.company_trial_claims'::regclass
      and confrelid='auth.users'::regclass and contype='f'
  ),
  true,
  'consumed trial claim survives deletion of its original Auth user'
);
select extensions.is(
  not exists (
    select 1 from pg_constraint
    where conrelid='public.company_trial_identity_claims'::regclass
      and confrelid='auth.users'::regclass and contype='f'
  ),
  true,
  'identity trial ledger survives deletion of its original Auth user'
);
select extensions.is(
  not exists (
    select 1 from pg_constraint
    where conrelid='public.company_trial_reservations'::regclass
      and confrelid='auth.users'::regclass and contype='f'
  ),
  true,
  'pending and consumed trial reservations survive deletion of their original Auth user'
);


select extensions.is(
  has_function_privilege('authenticated', 'public.reserve_company_trial(uuid,uuid,text)', 'EXECUTE'),
  false, 'authenticated users cannot call the service-role-only reservation RPC'
);
select extensions.is(
  has_function_privilege('authenticated', 'public.release_company_trial_reservation_after_verified_expiry(uuid,text,text)', 'EXECUTE'),
  false, 'authenticated users cannot release reservations directly'
);

select extensions.is(
  has_function_privilege('authenticated', 'public.claim_company_trial(uuid,timestamptz,timestamptz)', 'EXECUTE'),
  false,
  'authenticated users cannot call the service-role-only trial claim RPC'
);

select extensions.is(
  has_function_privilege('service_role', 'public.claim_company_trial(uuid,timestamptz,timestamptz)', 'EXECUTE'),
  true,
  'service role can call the trial claim RPC'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select extensions.is(
  (select count(*)::integer from public.company_billing),
  2,
  'company owner can read both of its own billing rows through RLS'
);

select set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000002', true);

select extensions.is(
  (select count(*)::integer from public.company_billing where company_id='52000000-0000-4000-8000-000000000001'),
  0,
  'another company owner cannot read the first owner billing row'
);

select * from extensions.finish();
rollback;
