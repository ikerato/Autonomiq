begin;

select extensions.plan(35);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values ('61000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
        'whatsapp-ledger-owner@test.invalid', '', now(), now(), now());

insert into public.companies (id, name, owner_id)
values ('62000000-0000-4000-8000-000000000001', 'WhatsApp ledger test company',
        '61000000-0000-4000-8000-000000000001');

select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_webhook_events'::regclass),
  'WhatsApp event ledger has RLS enabled'
);
select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_business_numbers'::regclass),
  'WhatsApp business-number mapping has RLS enabled'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.whatsapp_webhook_events', 'select'),
  'authenticated users cannot read encrypted webhook events directly'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.whatsapp_business_numbers', 'select'),
  'authenticated users cannot read provider account mappings directly'
);
select extensions.ok(
  has_function_privilege(
    'service_role',
    'public.record_whatsapp_webhook_event(text,text,text,text,text,timestamptz,text,text,text,text)',
    'execute'
  ),
  'service role can execute the atomic event recording RPC'
);
select extensions.ok(
  not has_function_privilege(
    'authenticated',
    'public.record_whatsapp_webhook_event(text,text,text,text,text,timestamptz,text,text,text,text)',
    'execute'
  ),
  'authenticated users cannot execute the event recording RPC'
);

set local role service_role;

insert into public.whatsapp_business_numbers (company_id, waba_id, phone_number_id)
values ('62000000-0000-4000-8000-000000000001', '123456789012345', '987654321098765');

select extensions.is(
  public.record_whatsapp_webhook_event(
    '123456789012345', '987654321098765', repeat('a',64), 'message.received',
    'wamid.test-001', now(), repeat('b',64), 'key-v1', 'dGVzdC1ub25jZTEy',
    'dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  ),
  'inserted',
  'a linked WhatsApp event is stored as encrypted payload metadata'
);

select extensions.is(
  public.record_whatsapp_webhook_event(
    '123456789012345', '987654321098765', repeat('a',64), 'message.received',
    'wamid.test-001', now(), repeat('b',64), 'key-v1', 'dGVzdC1ub25jZTEy',
    'ZGlmZmVyZW50LWVuY3J5cHRlZC1jaXBoZXJ0ZXh0'
  ),
  'duplicate',
  'replayed event with the same digest is idempotent even if re-encrypted with a fresh nonce'
);

select extensions.is(
  (select count(*)::integer from public.whatsapp_webhook_events),
  1,
  'duplicate webhook delivery does not create a second ledger row'
);

select extensions.throws_ok(
  $$ select public.record_whatsapp_webhook_event(
    '123456789012345', '987654321098765', repeat('a',64), 'message.received',
    'wamid.test-001', now(), repeat('c',64), 'key-v1', 'dGVzdC1ub25jZTEy',
    'dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  ) $$,
  '23505',
  'Conflicting WhatsApp event identity',
  'same event key with a different payload digest is rejected as a conflict'
);

select extensions.is(
  public.record_whatsapp_webhook_event(
    '111111111111111', '222222222222222', repeat('d',64), 'message.received',
    'wamid.unlinked', now(), repeat('e',64), 'key-v1', 'dGVzdC1ub25jZTEy',
    'dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  ),
  'unlinked',
  'unmapped WhatsApp accounts are not assigned to a company or stored'
);

select extensions.is(
  (select count(*)::integer from public.whatsapp_webhook_events),
  1,
  'unmapped event is not persisted'
);

select extensions.ok(
  (select retention_review_at >= received_at + interval '89 days'
      and retention_review_at <= received_at + interval '91 days'
   from public.whatsapp_webhook_events limit 1),
  'default retention policy schedules a review after approximately 90 days'
);

select extensions.is(
  (select retention_decision from public.whatsapp_webhook_events limit 1),
  'pending',
  '90-day review does not automatically approve deletion'
);

select extensions.is(
  (select count(*)::integer from public.list_whatsapp_event_retention_reviews(10)),
  0,
  'not-yet-due events do not appear in the retention review queue'
);


select extensions.is(
  public.record_whatsapp_webhook_event_batch(jsonb_build_array(
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('f',64),'event_type','message.received',
      'provider_message_id','wamid.batch-001','event_timestamp',now(),
      'payload_sha256',repeat('1',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('2',64),'event_type','message.received',
      'provider_message_id','wamid.batch-002','event_timestamp',now(),
      'payload_sha256',repeat('3',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    )
  ))->>'stored',
  '2',
  'batch RPC stores all events in one transaction'
);

select extensions.is(
  public.record_whatsapp_webhook_event_batch(jsonb_build_array(
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('f',64),'event_type','message.received',
      'provider_message_id','wamid.batch-001','event_timestamp',now(),
      'payload_sha256',repeat('1',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','ZGlmZmVyZW50LWVuY3J5cHRlZC1jaXBoZXJ0ZXh0'
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('2',64),'event_type','message.received',
      'provider_message_id','wamid.batch-002','event_timestamp',now(),
      'payload_sha256',repeat('3',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','ZGlmZmVyZW50LWVuY3J5cHRlZC1jaXBoZXJ0ZXh0'
    )
  ))->>'duplicates',
  '2',
  'replayed batch is idempotent even when ciphertext is freshly encrypted'
);

select extensions.throws_ok(
  $batch$ select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('4',64),'event_type','message.received',
      'provider_message_id','wamid.batch-rollback','event_timestamp',now(),
      'payload_sha256',repeat('5',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('a',64),'event_type','message.received',
      'provider_message_id','wamid.test-001','event_timestamp',now(),
      'payload_sha256',repeat('c',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    )
  )) $batch$,
  '23505',
  'Conflicting WhatsApp event identity',
  'conflict in later batch item rolls back earlier inserts'
);

select extensions.is(
  (select count(*)::integer from public.whatsapp_webhook_events),
  3,
  'batch conflict rolls back the earlier event instead of leaving a partial batch'
);

select extensions.throws_ok(
  $batch$ select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('6',64),'event_type','message.received',
      'provider_message_id','wamid.batch-unlinked-rollback','event_timestamp',now(),
      'payload_sha256',repeat('7',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','111111111111111','phone_number_id','222222222222222',
      'event_key',repeat('8',64),'event_type','message.received',
      'provider_message_id','wamid.unlinked','event_timestamp',now(),
      'payload_sha256',repeat('9',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    )
  )) $batch$,
  'P0001',
  'whatsapp_event_account_unlinked',
  'unlinked account in later batch item rolls back the entire delivery'
);

select extensions.is(
  (select count(*)::integer from public.whatsapp_webhook_events),
  3,
  'unlinked account does not leave a partial batch in the ledger'
);


select extensions.ok(
  has_function_privilege(
    'service_role',
    'public.record_whatsapp_webhook_event_batch(jsonb)',
    'execute'
  ),
  'service role can execute the atomic batch RPC'
);

select extensions.ok(
  not has_function_privilege(
    'authenticated',
    'public.record_whatsapp_webhook_event_batch(jsonb)',
    'execute'
  ),
  'authenticated users cannot execute the atomic batch RPC'
);

select extensions.throws_ok(
  $batch$ select public.record_whatsapp_webhook_event_batch(
    (select jsonb_agg(jsonb_build_object('unused', true)) from generate_series(1,1001))
  ) $batch$,
  '22023',
  'Invalid WhatsApp event batch',
  'database RPC independently enforces the 1000-event limit'
);


select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_outbound_message_status'::regclass),
  'outbound WhatsApp status projection has RLS enabled'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.whatsapp_outbound_message_status', 'select'),
  'authenticated users cannot read the status projection directly'
);
select extensions.ok(
  has_table_privilege('service_role', 'public.whatsapp_outbound_message_status', 'select'),
  'service role can read the status projection'
);

select extensions.is(
  public.record_whatsapp_webhook_event_batch(jsonb_build_array(
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('c',64),'event_type','message.status.read',
      'provider_message_id','wamid.status-order','event_timestamp','2026-12-26T10:03:00Z',
      'payload_sha256',repeat('c',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('d',64),'event_type','message.status.sent',
      'provider_message_id','wamid.status-order','event_timestamp','2026-12-26T10:00:00Z',
      'payload_sha256',repeat('d',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('e',64),'event_type','message.status.delivered',
      'provider_message_id','wamid.status-order','event_timestamp','2026-12-26T10:02:00Z',
      'payload_sha256',repeat('e',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    ),
    jsonb_build_object(
      'waba_id','123456789012345','phone_number_id','987654321098765',
      'event_key',repeat('9',64),'event_type','message.status.failed',
      'provider_message_id','wamid.status-order','event_timestamp','2026-12-26T10:01:00Z',
      'payload_sha256',repeat('9',64),'key_version','key-v1',
      'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
    )
  ))->>'stored',
  '4',
  'status events are projected atomically even when they arrive out of order'
);
select extensions.is(
  (select status from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.status-order'),
  'read',
  'a delayed sent, delivered or failed status cannot move a read message backwards'
);
select extensions.is(
  (select status_timestamp from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.status-order'),
  '2026-12-26T10:03:00Z'::timestamptz,
  'the projection retains the timestamp of the most advanced status'
);

select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
  jsonb_build_object(
    'waba_id','123456789012345','phone_number_id','987654321098765',
    'event_key',repeat('0',64),'event_type','message.status.failed',
    'provider_message_id','wamid.failed-order','event_timestamp','2026-12-26T10:10:00Z',
    'payload_sha256',repeat('0',64),'key_version','key-v1',
    'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  ),
  jsonb_build_object(
    'waba_id','123456789012345','phone_number_id','987654321098765',
    'event_key',repeat('1',64),'event_type','message.status.sent',
    'provider_message_id','wamid.failed-order','event_timestamp','2026-12-26T10:09:00Z',
    'payload_sha256',repeat('1',64),'key_version','key-v1',
    'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  )
));
select extensions.is(
  (select status from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.failed-order'),
  'failed',
  'a delayed sent notification cannot overwrite a failed status'
);
select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
  jsonb_build_object(
    'waba_id','123456789012345','phone_number_id','987654321098765',
    'event_key',repeat('3',64),'event_type','message.status.delivered',
    'provider_message_id','wamid.failed-order','event_timestamp','2026-12-26T10:11:00Z',
    'payload_sha256',repeat('3',64),'key_version','key-v1',
    'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  )
));
select extensions.is(
  (select status from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.failed-order'),
  'delivered',
  'a later delivered status supersedes an earlier failed status'
);

select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
  jsonb_build_object(
    'waba_id','123456789012345','phone_number_id','987654321098765',
    'event_key',repeat('4',64),'event_type','message.status.read',
    'provider_message_id','wamid.read-only','event_timestamp','2026-12-26T10:15:00Z',
    'payload_sha256',repeat('4',64),'key_version','key-v1',
    'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  )
));
select extensions.is(
  (select status from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.read-only'),
  'read',
  'read is accepted without requiring a preceding delivered notification'
);

select public.record_whatsapp_webhook_event_batch(jsonb_build_array(
  jsonb_build_object(
    'waba_id','123456789012345','phone_number_id','987654321098765',
    'event_key',repeat('5',64),'event_type','message.status.delivered',
    'provider_message_id','wamid.failed-order','event_timestamp','2026-12-26T10:12:00Z',
    'payload_sha256',repeat('5',64),'key_version','key-v1',
    'nonce_base64','dGVzdC1ub25jZTEy','ciphertext_base64','dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
  )
));
select extensions.is(
  (select status_timestamp from public.whatsapp_outbound_message_status where provider_message_id = 'wamid.failed-order'),
  '2026-12-26T10:12:00Z'::timestamptz,
  'a newer event at the same status rank updates its provider timestamp'
);
select extensions.is(
  (select count(*)::integer from public.whatsapp_outbound_message_status),
  3,
  'only outbound status events create status projections; inbound messages stay in the encrypted ledger'
);

select * from extensions.finish();
rollback;
