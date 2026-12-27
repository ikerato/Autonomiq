begin;
select extensions.no_plan();

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
 ('61000000-0000-4000-8000-000000000041','authenticated','authenticated','wa-meta-state-owner@test.invalid','',now(),now(),now()),
 ('61000000-0000-4000-8000-000000000042','authenticated','authenticated','wa-meta-state-other@test.invalid','',now(),now(),now());
insert into public.companies (id,name,owner_id)
values
 ('62000000-0000-4000-8000-000000000041','Meta state company','61000000-0000-4000-8000-000000000041'),
 ('62000000-0000-4000-8000-000000000042','Other Meta state company','61000000-0000-4000-8000-000000000042');

select extensions.ok(
 (select relrowsecurity from pg_class where oid='public.whatsapp_meta_signup_states'::regclass),
 'Meta signup state table has RLS enabled'
);
select extensions.ok(
 not has_table_privilege('authenticated','public.whatsapp_meta_signup_states','select')
 and not has_table_privilege('anon','public.whatsapp_meta_signup_states','select'),
 'browser and anonymous roles cannot read signup states'
);
select extensions.ok(
 has_table_privilege('service_role','public.whatsapp_meta_signup_states','insert')
 and has_function_privilege('service_role','public.consume_whatsapp_meta_signup_state(text,uuid)','execute')
 and not has_function_privilege('authenticated','public.consume_whatsapp_meta_signup_state(text,uuid)','execute'),
 'only the server can create or consume signup states'
);

set local role service_role;
insert into public.whatsapp_meta_signup_states(state_hash,company_id,owner_id,expires_at)
values
 ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  '62000000-0000-4000-8000-000000000041','61000000-0000-4000-8000-000000000041',now()+interval '5 minutes'),
 ('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  '62000000-0000-4000-8000-000000000041','61000000-0000-4000-8000-000000000041',now()-interval '1 minute'),
 ('cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
  '62000000-0000-4000-8000-000000000041','61000000-0000-4000-8000-000000000041',now()+interval '5 minutes');

select extensions.is(
 (select count(*)::integer from public.consume_whatsapp_meta_signup_state(
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  '61000000-0000-4000-8000-000000000042')),
 0,
 'state cannot be consumed by a different owner'
);
select extensions.is(
 (select count(*)::integer from public.consume_whatsapp_meta_signup_state(
  'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  '61000000-0000-4000-8000-000000000041')),
 0,
 'expired state cannot be consumed'
);
select extensions.is(
 (select count(*)::integer from public.consume_whatsapp_meta_signup_state(
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  '61000000-0000-4000-8000-000000000041')),
 1,
 'valid state is consumed for its owner'
);
select extensions.is(
 (select count(*)::integer from public.consume_whatsapp_meta_signup_state(
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  '61000000-0000-4000-8000-000000000041')),
 0,
 'consumed state cannot be replayed'
);
select extensions.is(
 (select consumed_at is not null from public.whatsapp_meta_signup_states
  where state_hash='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),
 true,
 'successful consumption is durably recorded'
);
reset role;

select * from extensions.finish();
rollback;
