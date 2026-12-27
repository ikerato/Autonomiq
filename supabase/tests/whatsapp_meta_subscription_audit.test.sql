begin;

select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('63000000-0000-4000-8000-000000000041','authenticated','authenticated','wa-audit-owner@test.invalid','',now(),now(),now()),
  ('63000000-0000-4000-8000-000000000042','authenticated','authenticated','wa-audit-other@test.invalid','',now(),now(),now());

insert into public.companies (id,name,owner_id)
values
  ('64000000-0000-4000-8000-000000000041','WABA audit company','63000000-0000-4000-8000-000000000041'),
  ('64000000-0000-4000-8000-000000000042','Other WABA audit company','63000000-0000-4000-8000-000000000042');

insert into public.whatsapp_business_numbers (id,company_id,waba_id,phone_number_id,status)
values ('65000000-0000-4000-8000-000000000041','64000000-0000-4000-8000-000000000041',
  '123456789012345','98765432109876','active');

select extensions.ok(
  (select relrowsecurity from pg_class where oid='public.whatsapp_meta_subscription_audit'::regclass),
  'WABA subscription audit has RLS enabled'
);
select extensions.ok(
  not has_table_privilege('authenticated','public.whatsapp_meta_subscription_audit','select')
  and not has_table_privilege('authenticated','public.whatsapp_meta_subscription_audit','insert'),
  'authenticated users cannot read or write the server-only audit table'
);
select extensions.ok(
  not has_table_privilege('anon','public.whatsapp_meta_subscription_audit','select')
  and not has_table_privilege('anon','public.whatsapp_meta_subscription_audit','insert'),
  'anonymous users cannot read or write the audit table'
);
select extensions.ok(
  has_table_privilege('service_role','public.whatsapp_meta_subscription_audit','select')
  and has_table_privilege('service_role','public.whatsapp_meta_subscription_audit','insert'),
  'service role can persist server-side audit records'
);

set local role service_role;
insert into public.whatsapp_meta_subscription_audit
  (company_id,business_number_id,actor_id,waba_id,event_type,outcome)
values
  ('64000000-0000-4000-8000-000000000041','65000000-0000-4000-8000-000000000041',
   '63000000-0000-4000-8000-000000000041','123456789012345','subscription_requested','pending');
select extensions.is(
  (select count(*)::integer from public.whatsapp_meta_subscription_audit),1,
  'server can record a subscription request without provider credentials'
);
select extensions.throws_ok(
  $$ insert into public.whatsapp_meta_subscription_audit
     (company_id,business_number_id,actor_id,waba_id,event_type,outcome)
     values ('64000000-0000-4000-8000-000000000042','65000000-0000-4000-8000-000000000041',
       '63000000-0000-4000-8000-000000000042','123456789012345','subscription_result','verified') $$,
  '23503',
  'insert or update on table "whatsapp_meta_subscription_audit" violates foreign key constraint "whatsapp_meta_subscription_audit_number_company_fkey"',
  'audit rows cannot associate a number with a different company'
);
reset role;

select * from extensions.finish();
rollback;
