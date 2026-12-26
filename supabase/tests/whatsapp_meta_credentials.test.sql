begin;

select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('61000000-0000-4000-8000-000000000031','authenticated','authenticated','wa-credential-owner@test.invalid','',now(),now(),now()),
  ('61000000-0000-4000-8000-000000000032','authenticated','authenticated','wa-credential-other@test.invalid','',now(),now(),now());

insert into public.companies (id,name,owner_id)
values
  ('62000000-0000-4000-8000-000000000031','WhatsApp credential company','61000000-0000-4000-8000-000000000031'),
  ('62000000-0000-4000-8000-000000000032','Other WhatsApp company','61000000-0000-4000-8000-000000000032');

select extensions.ok(
  (select relrowsecurity from pg_class where oid='public.whatsapp_meta_credentials'::regclass),
  'Meta credential vault has RLS enabled'
);
select extensions.ok(
  not has_table_privilege('authenticated','public.whatsapp_meta_credentials','select'),
  'authenticated users cannot read encrypted Meta credentials directly'
);
select extensions.ok(
  not has_table_privilege('anon','public.whatsapp_meta_credentials','select'),
  'anonymous users cannot read Meta credentials'
);
select extensions.ok(
  has_table_privilege('service_role','public.whatsapp_meta_credentials','select')
  and has_table_privilege('service_role','public.whatsapp_meta_credentials','insert'),
  'server service role can manage encrypted Meta credentials'
);
select extensions.ok(
  has_function_privilege('service_role',
    'public.connect_whatsapp_business_number_with_credential(uuid,text,text,text,text,text,timestamptz)','execute'),
  'only the server service role can connect a number with encrypted credentials'
);
select extensions.ok(
  not has_function_privilege('authenticated',
    'public.connect_whatsapp_business_number_with_credential(uuid,text,text,text,text,text,timestamptz)','execute'),
  'browser-authenticated users cannot submit credential envelopes'
);
select extensions.ok(
  has_function_privilege('authenticated','public.disconnect_whatsapp_business_number(uuid)','execute'),
  'authenticated owners can invoke the disconnect control'
);

set local role service_role;
select extensions.is(
  public.connect_whatsapp_business_number_with_credential(
    '62000000-0000-4000-8000-000000000031','123456789012345','98765432109876',
    'meta-key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWF0LWxlYXN0LTMydG9rZW4='
  ) is not null,
  true,
  'server can atomically create the number mapping and encrypted credential'
);
select extensions.is(
  (select count(*)::integer from public.whatsapp_meta_credentials),1,
  'one encrypted credential row is stored'
);
select extensions.is(
  (select inbound_processing_enabled from public.whatsapp_business_numbers
   where phone_number_id='98765432109876'),false,
  'connecting a number never enables inbound processing'
);
select extensions.is(
  (select status from public.whatsapp_business_numbers
   where phone_number_id='98765432109876'),'active',
  'newly connected number is active at the provider mapping level'
);
select extensions.throws_ok(
  $$ select public.connect_whatsapp_business_number_with_credential(
    '62000000-0000-4000-8000-000000000032','123456789012345','98765432109876',
    'meta-key-v1','dGVzdC1ub25jZTEy','dGVzdC1jaXBoZXJ0ZXh0LWF0LWxlYXN0LTMydG9rZW4='
  ) $$,
  '23505',
  'WhatsApp number is already linked to another company or account',
  'one Meta phone number cannot be linked to two AUTONOMIQ companies'
);
select extensions.throws_ok(
  $$ select public.connect_whatsapp_business_number_with_credential(
    '62000000-0000-4000-8000-000000000031','123456789012345','98765432109877',
    'meta-key-v1','bad-nonce','dGVzdC1jaXBoZXJ0ZXh0LWF0LWxlYXN0LTMydG9rZW4='
  ) $$,
  '22023',
  'Invalid WhatsApp credential envelope',
  'invalid encryption metadata is rejected'
);
reset role;

select set_config('test.whatsapp_business_number_id',
  (select id::text from public.whatsapp_business_numbers where phone_number_id='98765432109876'),true);
select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000031',true);
select set_config('request.jwt.claim.role','authenticated',true);
set local role authenticated;
select extensions.is(
  public.disconnect_whatsapp_business_number(current_setting('test.whatsapp_business_number_id')::uuid),true,
  'company owner can disconnect their own WhatsApp number'
);
reset role;

select extensions.is(
  (select count(*)::integer from public.whatsapp_meta_credentials),0,
  'owner disconnect deletes the locally stored encrypted credential'
);
select extensions.is(
  (select status from public.whatsapp_business_numbers where phone_number_id='98765432109876'),
  'paused',
  'owner disconnect pauses the provider mapping'
);
select extensions.is(
  (select inbound_processing_enabled from public.whatsapp_business_numbers where phone_number_id='98765432109876'),
  false,
  'owner disconnect always disables inbound processing'
);

select set_config('request.jwt.claim.sub','61000000-0000-4000-8000-000000000032',true);
set local role authenticated;
select extensions.is(
  public.disconnect_whatsapp_business_number(current_setting('test.whatsapp_business_number_id')::uuid),false,
  'a different company owner cannot disconnect another company number'
);
reset role;

select * from extensions.finish();
rollback;
