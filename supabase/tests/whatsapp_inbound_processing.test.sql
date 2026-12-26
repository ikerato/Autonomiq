begin;

select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('61000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'wa-process-owner1@test.invalid', '', now(), now(), now()),
  ('61000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'wa-process-owner2@test.invalid', '', now(), now(), now());

insert into public.companies (id, name, owner_id)
values
  ('62000000-0000-4000-8000-000000000011', 'WhatsApp processing company one', '61000000-0000-4000-8000-000000000011'),
  ('62000000-0000-4000-8000-000000000012', 'WhatsApp processing company two', '61000000-0000-4000-8000-000000000012');

insert into public.customers (id, company_id, name, phone)
values
  ('63000000-0000-4000-8000-000000000011', '62000000-0000-4000-8000-000000000011', 'Existing customer', '+1 (555) 000-2222'),
  ('63000000-0000-4000-8000-000000000012', '62000000-0000-4000-8000-000000000011', 'Duplicate phone one', '15550004444'),
  ('63000000-0000-4000-8000-000000000013', '62000000-0000-4000-8000-000000000011', 'Duplicate phone two', '+1 555 000 4444');

set local role service_role;

insert into public.whatsapp_business_numbers (company_id, waba_id, phone_number_id)
values
  ('62000000-0000-4000-8000-000000000011', '123456789012345', '987654321098765'),
  ('62000000-0000-4000-8000-000000000012', '123456789012346', '987654321098766');
update public.whatsapp_business_numbers
set inbound_processing_enabled = true,
    inbound_processing_enabled_at = now(),
    inbound_processing_enabled_by = case
      when company_id = '62000000-0000-4000-8000-000000000011' then '61000000-0000-4000-8000-000000000011'::uuid
      else '61000000-0000-4000-8000-000000000012'::uuid
    end
where company_id in (
  '62000000-0000-4000-8000-000000000011',
  '62000000-0000-4000-8000-000000000012'
);

insert into public.whatsapp_webhook_events (
  company_id, business_number_id, event_key, event_type, provider_message_id,
  event_timestamp, payload_sha256, key_version, nonce_base64, ciphertext_base64
)
select n.company_id, n.id, repeat(substr(v.digest, 1, 1), 64), 'message.received',
       v.message_id, '2026-12-26T10:00:00Z'::timestamptz, v.digest, 'key-v1',
       'dGVzdC1ub25jZTEy', 'dGVzdC1jaXBoZXJ0ZXh0LWJsb2I='
from public.whatsapp_business_numbers n
join (values
  ('987654321098765', 'wamid.new-contact', repeat('a',64)),
  ('987654321098765', 'wamid.existing-contact', repeat('b',64)),
  ('987654321098765', 'wamid.ambiguous-contact', repeat('c',64)),
  ('987654321098765', 'wamid.bsuid-contact', repeat('d',64)),
  ('987654321098765', 'wamid.media-review', repeat('e',64)),
  ('987654321098765', 'wamid.replay', repeat('f',64)),
  ('987654321098766', 'wamid.other-company', repeat('1',64))
) as v(phone_number_id, message_id, digest) on v.phone_number_id = n.phone_number_id;

select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_contact_links'::regclass),
  'WhatsApp contact links have RLS enabled'
);
select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.whatsapp_inbound_requests'::regclass),
  'WhatsApp inbound processing ledger has RLS enabled'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.whatsapp_contact_links', 'select'),
  'authenticated users cannot read provider contact mappings directly'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.whatsapp_inbound_requests', 'select'),
  'authenticated users cannot read inbound processing records directly'
);
select extensions.ok(
  has_function_privilege(
    'service_role',
    'public.process_whatsapp_inbound_message(text,text,text,text,text,text,timestamptz,text,text,boolean,text,text)',
    'execute'
  ),
  'service role can execute the inbound processing RPC'
);
select extensions.ok(
  not has_function_privilege(
    'authenticated',
    'public.process_whatsapp_inbound_message(text,text,text,text,text,text,timestamptz,text,text,boolean,text,text)',
    'execute'
  ),
  'authenticated users cannot execute the inbound processing RPC'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.new-contact','15550003333','15550003333',
    'Ana Example','2026-12-26T10:00:00Z','text',
    'Necesito presupuesto para reparar una persiana.',false,null,repeat('a',64)
  )->>'status',
  'created',
  'a new sender creates one customer and one service request'
);
select extensions.is(
  (select count(*)::integer from public.customers
   where company_id = '62000000-0000-4000-8000-000000000011'
     and phone = '15550003333'),
  1,
  'new WhatsApp customer is stored once in the correct company'
);
select extensions.is(
  (select count(*)::integer from public.service_requests
   where company_id = '62000000-0000-4000-8000-000000000011'
     and description = 'Necesito presupuesto para reparar una persiana.'),
  1,
  'the inbound text becomes one service request'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.new-contact','15550003333','15550003333',
    'Ana Example','2026-12-26T10:00:00Z','text',
    'Necesito presupuesto para reparar una persiana.',false,null,repeat('a',64)
  )->>'duplicate',
  'true',
  'replaying the same provider message returns the original result'
);
select extensions.is(
  (select count(*)::integer from public.service_requests
   where company_id = '62000000-0000-4000-8000-000000000011'
     and description = 'Necesito presupuesto para reparar una persiana.'),
  1,
  'replaying a webhook never creates a second request'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.existing-contact','15550002222','15550002222',
    'A different profile name','2026-12-26T10:00:00Z','text',
    'Tengo otra consulta.',false,null,repeat('b',64)
  )->>'customer_id',
  '63000000-0000-4000-8000-000000000011',
  'a uniquely matching phone reuses the existing customer instead of creating a duplicate'
);
select extensions.is(
  (select count(*)::integer from public.customers
   where company_id = '62000000-0000-4000-8000-000000000011'
     and regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') = '15550002222'),
  1,
  'phone matching does not duplicate an existing customer'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.ambiguous-contact','15550004444','15550004444',
    'Unknown duplicate','2026-12-26T10:00:00Z','text',
    'Necesito información.',false,null,repeat('c',64)
  )->>'status',
  'needs_review',
  'multiple matching customer phone numbers are held for manual review'
);
select extensions.is(
  (select count(*)::integer from public.service_requests
   where description = 'Necesito información.'),
  0,
  'ambiguous contact does not create a request against the wrong customer'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.bsuid-contact','US.13491208655302741918',null,
    'Business scoped contact','2026-12-26T10:00:00Z','text',
    'Hola.',false,null,repeat('d',64)
  )->>'status',
  'created',
  'a business-scoped sender ID can be used when WhatsApp does not provide a phone number'
);
select extensions.ok(
  exists (
    select 1 from public.customers c
    join public.whatsapp_contact_links l on l.customer_id = c.id
    where l.provider_user_id = 'US.13491208655302741918'
      and c.company_id = '62000000-0000-4000-8000-000000000011'
      and c.phone is null
      and c.name = 'Business scoped contact'
  ),
  'BSUID-only sender is linked without inventing a phone number'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.media-review','15550006666','15550006666',
    null,'2026-12-26T10:00:00Z','media',null,true,'unsupported_message_type',repeat('e',64)
  )->>'status',
  'needs_review',
  'media messages are queued for review and not converted into requests'
);
select extensions.is(
  (select count(*)::integer from public.customers where phone = '15550006666'),
  0,
  'unsupported media does not create a customer prematurely'
);

select extensions.is(
  public.process_whatsapp_inbound_message(
    '123456789012346','987654321098766','wamid.other-company','15550002222','15550002222',
    'Same phone other tenant','2026-12-26T10:00:00Z','text',
    'Consulta empresa dos.',false,null,repeat('1',64)
  )->>'status',
  'created',
  'the same phone in another company is isolated and does not cross-link tenants'
);
select extensions.ok(
  exists (
    select 1 from public.whatsapp_inbound_requests r
    join public.customers c on c.id = r.customer_id
    where r.provider_message_id = 'wamid.other-company'
      and r.company_id = '62000000-0000-4000-8000-000000000012'
      and c.company_id = '62000000-0000-4000-8000-000000000012'
      and c.id <> '63000000-0000-4000-8000-000000000011'
  ),
  'cross-company phone match creates/links only within the mapped tenant'
);

select extensions.throws_ok(
  $$ select public.process_whatsapp_inbound_message(
    '123456789012345','987654321098765','wamid.new-contact','15550003333','15550003333',
    'Ana Example','2026-12-26T10:00:00Z','text',
    'Different payload.',false,null,repeat('9',64)
  ) $$,
  'P0001',
  'whatsapp_inbound_event_not_found',
  'processor refuses a payload digest that is not present in the encrypted ledger'
);

select * from extensions.finish();
rollback;
