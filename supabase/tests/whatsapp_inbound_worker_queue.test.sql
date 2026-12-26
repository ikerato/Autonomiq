begin;
select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('64000000-0000-4000-8000-000000000011','authenticated','authenticated','wa-worker@test.invalid','',now(),now(),now());
insert into public.companies (id,name,owner_id)
values ('65000000-0000-4000-8000-000000000011','WhatsApp worker test','64000000-0000-4000-8000-000000000011');

set local role service_role;
insert into public.whatsapp_business_numbers (id,company_id,waba_id,phone_number_id)
values ('66000000-0000-4000-8000-000000000011','65000000-0000-4000-8000-000000000011','123456789012347','987654321098767');
update public.whatsapp_business_numbers
set inbound_processing_enabled = true,
    inbound_processing_enabled_at = now(),
    inbound_processing_enabled_by = '64000000-0000-4000-8000-000000000011'
where id = '66000000-0000-4000-8000-000000000011';
select extensions.is(
  (select inbound_processing_enabled from public.whatsapp_business_numbers
   where id = '66000000-0000-4000-8000-000000000011'),
  true,
  'business number approval is recorded explicitly'
);
select extensions.is(
  (select inbound_processing_enabled from public.whatsapp_business_numbers
   where id = '66000000-0000-4000-8000-000000000011'),
  true,
  'approved business number is enabled for processing'
);


insert into public.whatsapp_webhook_events (
  company_id,business_number_id,event_key,event_type,provider_message_id,event_timestamp,
  payload_sha256,key_version,nonce_base64,ciphertext_base64
) values (
  '65000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000011',
  repeat('2',64),'message.received','wamid.worker-claim',now(),repeat('2',64),
  'key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
);
insert into public.whatsapp_business_numbers (id,company_id,waba_id,phone_number_id)
values ('66000000-0000-4000-8000-000000000012','65000000-0000-4000-8000-000000000011','123456789012348','987654321098768');
insert into public.whatsapp_webhook_events (
  company_id,business_number_id,event_key,event_type,provider_message_id,event_timestamp,
  payload_sha256,key_version,nonce_base64,ciphertext_base64
) values (
  '65000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000012',
  repeat('4',64),'message.received','wamid.worker-disabled',now(),repeat('4',64),
  'key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
);

reset role;
select set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000011',true);
set local role authenticated;
select extensions.is(
  public.set_whatsapp_inbound_processing_enabled(
    '66000000-0000-4000-8000-000000000012',true
  ),true,'authenticated company owner can explicitly enable inbound processing'
);
select extensions.is(
  public.set_whatsapp_inbound_processing_enabled(
    '66000000-0000-4000-8000-000000000012',false
  ),true,'authenticated company owner can disable inbound processing'
);
select extensions.is((select count(*)::integer
  from public.list_whatsapp_business_numbers_for_owner('65000000-0000-4000-8000-000000000011')),
  2,'owner can list only the WhatsApp numbers for their company');
select extensions.is((select count(*)::integer
  from public.list_whatsapp_business_numbers_for_owner('65000000-0000-4000-8000-000000000011')
  where inbound_processing_enabled),1,'owner listing exposes the per-number approval state');
select extensions.is((select count(*)::integer
  from public.list_whatsapp_business_numbers_for_owner('65000000-0000-4000-8000-000000000011')
  where pending_count >= 0 and review_count >= 0 and processed_count >= 0),2,
  'owner listing returns non-negative aggregate counts without message contents');
reset role;
set local role service_role;
select extensions.is(
  (select inbound_processing_enabled from public.whatsapp_business_numbers
   where id = '66000000-0000-4000-8000-000000000012'),
  false,'owner disable action returns the number to the safe default'
);


select extensions.ok(
  not has_function_privilege('authenticated',
    'public.claim_whatsapp_inbound_events(integer,integer)','execute'),
  'authenticated users cannot claim encrypted inbound events'
);
select extensions.ok(
  has_function_privilege('service_role',
    'public.claim_whatsapp_inbound_events(integer,integer)','execute'),
  'service role can claim inbound events'
);

create temporary table worker_claim as
select * from public.claim_whatsapp_inbound_events(10,300);

select extensions.is((select count(*)::integer from worker_claim),1,
  'worker claims only the explicitly approved inbound number');
select extensions.is((select processing_status from public.whatsapp_webhook_events
  where provider_message_id='wamid.worker-disabled'),'pending',
  'messages for a business number without owner approval remain pending');
select extensions.is((select processing_attempts from public.whatsapp_webhook_events
  where provider_message_id='wamid.worker-claim'),1,
  'claim increments attempt count');
select extensions.is((select processing_status from public.whatsapp_webhook_events
  where provider_message_id='wamid.worker-claim'),'processing',
  'claimed message enters processing state');

select extensions.is(
  public.complete_whatsapp_inbound_event(
    (select event_id from worker_claim),(select lease_token from worker_claim)
  ),true,'current lease owner can complete the message');
select extensions.is((select processing_status from public.whatsapp_webhook_events
  where provider_message_id='wamid.worker-claim'),'processed',
  'completed message is no longer claimable');

insert into public.whatsapp_webhook_events (
  company_id,business_number_id,event_key,event_type,provider_message_id,event_timestamp,
  payload_sha256,key_version,nonce_base64,ciphertext_base64
) values (
  '65000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000011',
  repeat('3',64),'message.received','wamid.worker-retry',now(),repeat('3',64),
  'key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
);

create temporary table retry_claim as
select * from public.claim_whatsapp_inbound_events(10,300);

select extensions.is(
  public.fail_whatsapp_inbound_event(
    (select event_id from retry_claim where provider_message_id='wamid.worker-retry'),
    (select lease_token from retry_claim where provider_message_id='wamid.worker-retry'),
    'processing_failed',true
  ),'pending','transient failure returns event to retry queue');
select extensions.is((select processing_status from public.whatsapp_webhook_events
  where provider_message_id='wamid.worker-retry'),'pending',
  'retryable event returns to pending state');

select extensions.is(
  public.fail_whatsapp_inbound_event(
    (select event_id from retry_claim where provider_message_id='wamid.worker-retry'),
    (select lease_token from retry_claim where provider_message_id='wamid.worker-retry'),
    'invalid_payload',false
  ),'lease_lost','old lease token cannot mutate an event after lease release');

select extensions.throws_ok(
  $query$ select * from public.claim_whatsapp_inbound_events(21,300) $query$,
  '22023',
  'Invalid WhatsApp claim limits',
  'claim rejects a batch size above the hard limit'
);

select * from extensions.finish();
rollback;
