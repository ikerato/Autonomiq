begin;
create extension if not exists pgtap;
select plan(27);

select has_table('public','platform_ai_usage_policy','private AI usage policy exists');
select has_table('public','platform_ai_usage_reservations','durable usage reservation ledger exists');
select ok((select relrowsecurity from pg_class where oid='public.platform_ai_usage_policy'::regclass),'usage policy RLS enabled');
select ok((select relrowsecurity from pg_class where oid='public.platform_ai_usage_reservations'::regclass),'usage ledger RLS enabled');
select ok(not has_table_privilege('authenticated','public.platform_ai_usage_policy','select'),'authenticated cannot read usage policy');
select ok(not has_table_privilege('authenticated','public.platform_ai_usage_reservations','select'),'authenticated cannot read usage ledger');
select ok(not has_function_privilege('authenticated','public.reserve_platform_ai_usage(uuid,text,integer,integer,text,timestamptz)','execute'),'authenticated cannot reserve usage');
select ok(not has_function_privilege('authenticated','public.settle_platform_ai_usage(uuid,text,integer,integer,integer,timestamptz)','execute'),'authenticated cannot settle usage');
select ok(has_function_privilege('service_role','public.reserve_platform_ai_usage(uuid,text,integer,integer,text,timestamptz)','execute'),'service role can reserve usage');
select ok(has_function_privilege('service_role','public.settle_platform_ai_usage(uuid,text,integer,integer,integer,timestamptz)','execute'),'service role can settle usage');
select is((select enabled from public.platform_ai_usage_policy where singleton),false,'usage execution defaults disabled');
select is((select plan_status from public.platform_ai_usage_policy where singleton),'unverified','provider plan defaults unverified');
select is((select billing_enabled from public.platform_ai_usage_policy where singleton),null::boolean,'billing state defaults unknown');
select is((select owner_verified from public.platform_ai_usage_policy where singleton),false,'owner verification defaults false');

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000001','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'disabled default policy denies reservation');

reset role;
update public.platform_ai_usage_policy
set enabled=true, plan_status='workers_free', billing_enabled=false,
    owner_verified=true, verified_at=clock_timestamp(), daily_call_limit=1,
    pause_reason=null, paused_at=null
where singleton=true;

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000001','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is not null,'verified policy creates a bounded reservation');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000002','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'daily call cap blocks an additional reservation');
select is(public.settle_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000001','success',200,40,20,clock_timestamp()
),true,'reservation can be settled once');
select is(public.settle_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000001','success',200,40,20,clock_timestamp()
),false,'settlement replay is rejected');

reset role;
update public.platform_ai_usage_policy
set daily_call_limit=3, enabled=true, plan_status='workers_free',
    billing_enabled=false, owner_verified=true, verified_at=clock_timestamp(),
    pause_reason=null, paused_at=null
where singleton=true;

set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000003','@cf/zai-org/glm-4.7-flash',100,128,'customer-data',clock_timestamp()+interval '30 seconds'
) is null,'non-synthetic data is rejected');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000004','@cf/unknown/model',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'model outside allowlist is rejected');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000005','@cf/zai-org/glm-4.7-flash',16001,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'prompt above policy maximum is rejected');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000006','@cf/zai-org/glm-4.7-flash',100,2049,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'output tokens above hard maximum are rejected');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000007','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is not null,'second reservation can be created under daily cap');
select is(public.settle_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000007','quota_or_rate_limited',429,null,null,clock_timestamp()
),true,'quota response settles reservation');
select is((select enabled from public.platform_ai_usage_policy where singleton),false,'quota response automatically disables model execution');
select is((select pause_reason from public.platform_ai_usage_policy where singleton),'provider_quota_or_uncertain_outcome','quota response records emergency pause reason');
select ok(public.reserve_platform_ai_usage(
 'a1000000-0000-4000-8000-000000000008','@cf/zai-org/glm-4.7-flash',100,128,'synthetic',clock_timestamp()+interval '30 seconds'
) is null,'paused policy blocks further reservations');

reset role;
select * from finish();
rollback;
