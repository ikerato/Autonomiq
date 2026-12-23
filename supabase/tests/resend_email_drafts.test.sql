begin;

select extensions.plan(14);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'resend-owner-a@test.invalid', '', now(), now(), now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'resend-owner-b@test.invalid', '', now(), now(), now());

insert into public.companies (id, name, owner_id)
values ('20000000-0000-4000-8000-000000000001', 'Resend isolated test company', '10000000-0000-4000-8000-000000000001');

insert into public.customers (id, company_id, name, email)
values ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Test recipient', 'recipient@test.invalid');

insert into public.service_requests (id, company_id, customer_id, service_type, description)
values ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Test service', 'Isolated Resend draft test');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

select extensions.is(
  (select created from public.create_or_get_service_request_email_draft(
    '40000000-0000-4000-8000-000000000001', 'Initial subject', 'Initial body', null, false
  )),
  true,
  'owner creates the first draft'
);

select extensions.is(
  (select count(*)::integer from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001'),
  1,
  'first create stores exactly one draft'
);

reset role;
select extensions.is(
  (select count(*)::integer from public.email_outbox_audit_events
   where email_id = (select id from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001')
     and event_type = 'draft_created'), 1, 'draft creation writes one audit event'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

select extensions.is(
  (select created from public.create_or_get_service_request_email_draft(
    '40000000-0000-4000-8000-000000000001', 'Ignored subject', 'Ignored body', null, false
  )),
  false,
  'recovery returns the existing draft instead of creating another'
);

select extensions.is(
  (select text_body from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001'),
  'Initial body',
  'recovery does not overwrite existing draft content'
);

select extensions.is(
  (select created from public.create_or_get_service_request_email_draft(
    '40000000-0000-4000-8000-000000000001', 'Replacement subject', 'Replacement body', null, true
  )),
  false,
  'explicit replacement updates the existing draft'
);

select extensions.is(
  (select subject from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001'),
  'Replacement subject',
  'replacement content is persisted'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select extensions.throws_ok(
  $$ select * from public.create_or_get_service_request_email_draft(
    '40000000-0000-4000-8000-000000000001', 'Cross-tenant', 'No access', null, false
  ) $$,
  '42501',
  'Request not found or access denied',
  'another authenticated owner cannot access this request'
);

select extensions.throws_ok(
  $$ insert into public.email_outbox
     (company_id, service_request_id, customer_id, subject, text_body, created_by, status, purpose)
     values
     ('20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000001',
      '30000000-0000-4000-8000-000000000001',
      'Direct insert', 'Should be blocked',
      '10000000-0000-4000-8000-000000000001',
      'draft', 'service_request_reply') $$,
  '42501',
  null,
  'authenticated clients cannot bypass the atomic RPC with direct inserts'
);

reset role;
update public.email_outbox set status = 'sending', approved_by = '10000000-0000-4000-8000-000000000001', approved_at = now()
where service_request_id = '40000000-0000-4000-8000-000000000001';
select extensions.is((select count(*)::integer from public.email_outbox_audit_events where email_id = (select id from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001') and event_type = 'approval_claimed' and actor_id = '10000000-0000-4000-8000-000000000001'), 1, 'approval claim records authenticated actor');
update public.email_outbox set status = 'sent', provider_message_id = 'resend-test-message'
where service_request_id = '40000000-0000-4000-8000-000000000001';
select extensions.is((select count(*)::integer from public.email_outbox_audit_events where email_id = (select id from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001') and event_type = 'delivery_sent' and provider_message_id = 'resend-test-message'), 1, 'delivery transition records provider reference');
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select extensions.throws_ok(
  $audit$ insert into public.email_outbox_audit_events(email_id,company_id,event_type)
     values ('50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','draft_created') $audit$,
  '42501', null, 'authenticated clients cannot forge audit events'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select extensions.throws_ok(
  $$ select * from public.create_or_get_service_request_email_draft(
    '40000000-0000-4000-8000-000000000001', 'Must not create', 'Must not replace', null, true
  ) $$,
  'P0002',
  'No editable draft exists to replace',
  'replacement is rejected after the prior draft leaves draft status'
);

select extensions.is(
  (select count(*)::integer from public.email_outbox where service_request_id = '40000000-0000-4000-8000-000000000001'),
  1,
  'rejected replacement does not create a second draft'
);

select * from extensions.finish();
rollback;
