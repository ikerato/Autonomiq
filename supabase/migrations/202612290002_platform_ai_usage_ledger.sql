-- Durable, server-only usage reservations for the internal development agent.
-- Local/CI only until separately authorized. Never apply to remote Supabase without approval.

create table if not exists public.platform_ai_usage_policy (
  singleton boolean primary key default true check (singleton),
  provider text not null default 'cloudflare_workers_ai'
    check (provider = 'cloudflare_workers_ai'),
  enabled boolean not null default false,
  plan_status text not null default 'unverified'
    check (plan_status in ('unverified', 'workers_free')),
  billing_enabled boolean,
  owner_verified boolean not null default false,
  verified_at timestamptz,
  daily_call_limit smallint not null default 3
    check (daily_call_limit between 1 and 3),
  max_prompt_chars integer not null default 16000
    check (max_prompt_chars between 1 and 16000),
  max_output_tokens integer not null default 2048
    check (max_output_tokens between 1 and 2048),
  allowed_models text[] not null default array[
    '@cf/zai-org/glm-4.7-flash',
    '@cf/google/gemma-4-26b-a4b-it'
  ]::text[],
  pause_reason text,
  paused_at timestamptz,
  updated_at timestamptz not null default clock_timestamp(),
  check (
    (enabled = false) or
    (plan_status = 'workers_free' and billing_enabled = false
      and owner_verified = true and verified_at is not null
      and pause_reason is null)
  )
);

insert into public.platform_ai_usage_policy(singleton)
values (true)
on conflict (singleton) do nothing;

create table if not exists public.platform_ai_usage_reservations (
  reservation_id uuid primary key,
  provider text not null check (provider = 'cloudflare_workers_ai'),
  model text not null check (model in (
    '@cf/zai-org/glm-4.7-flash',
    '@cf/google/gemma-4-26b-a4b-it'
  )),
  prompt_chars integer not null check (prompt_chars between 1 and 16000),
  max_output_tokens integer not null check (max_output_tokens between 1 and 2048),
  data_class text not null check (data_class = 'synthetic'),
  requested_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  status text not null default 'reserved' check (status in ('reserved','settled')),
  outcome text check (outcome in (
    'success','quota_or_rate_limited','provider_error','invalid_response','timeout','network_error'
  )),
  http_status integer,
  reported_prompt_tokens integer check (reported_prompt_tokens is null or reported_prompt_tokens >= 0),
  reported_completion_tokens integer check (reported_completion_tokens is null or reported_completion_tokens >= 0),
  completed_at timestamptz,
  check (expires_at > requested_at and expires_at <= requested_at + interval '1 minute'),
  check (
    (status = 'reserved' and outcome is null and completed_at is null)
    or (status = 'settled' and outcome is not null and completed_at is not null)
  )
);

create index if not exists platform_ai_usage_reservations_daily_idx
  on public.platform_ai_usage_reservations(requested_at desc);

alter table public.platform_ai_usage_policy enable row level security;
alter table public.platform_ai_usage_reservations enable row level security;
revoke all on table public.platform_ai_usage_policy from public, anon, authenticated;
revoke all on table public.platform_ai_usage_reservations from public, anon, authenticated;
grant select on table public.platform_ai_usage_policy to service_role;
grant select on table public.platform_ai_usage_reservations to service_role;

create or replace function public.reserve_platform_ai_usage(
  p_reservation_id uuid,
  p_model text,
  p_prompt_chars integer,
  p_max_output_tokens integer,
  p_data_class text,
  p_expires_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_policy public.platform_ai_usage_policy%rowtype;
  v_now timestamptz := clock_timestamp();
  v_day_start timestamptz := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  v_daily_count integer;
  v_inserted integer;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_reservation_id is null
     or p_model not in ('@cf/zai-org/glm-4.7-flash', '@cf/google/gemma-4-26b-a4b-it')
     or p_prompt_chars is null or p_prompt_chars < 1
     or p_max_output_tokens is null or p_max_output_tokens < 1
     or p_data_class is distinct from 'synthetic'
     or p_expires_at is null
     or p_expires_at <= v_now
     or p_expires_at > v_now + interval '1 minute'
  then
    return null;
  end if;

  select * into v_policy
  from public.platform_ai_usage_policy
  where singleton = true
  for update;

  if not found or v_policy.enabled is not true
     or v_policy.provider <> 'cloudflare_workers_ai'
     or v_policy.plan_status <> 'workers_free'
     or v_policy.billing_enabled is distinct from false
     or v_policy.owner_verified is not true
     or v_policy.verified_at is null
     or v_policy.verified_at <= v_now - interval '24 hours'
     or v_policy.pause_reason is not null
     or not (p_model = any(v_policy.allowed_models))
     or p_prompt_chars > v_policy.max_prompt_chars
     or p_max_output_tokens > v_policy.max_output_tokens
  then
    return null;
  end if;

  select count(*) into v_daily_count
  from public.platform_ai_usage_reservations
  where requested_at >= v_day_start
    and requested_at < v_day_start + interval '1 day';

  if v_daily_count >= v_policy.daily_call_limit then
    return null;
  end if;

  insert into public.platform_ai_usage_reservations(
    reservation_id, provider, model, prompt_chars, max_output_tokens,
    data_class, requested_at, expires_at
  ) values (
    p_reservation_id, v_policy.provider, p_model, p_prompt_chars,
    p_max_output_tokens, p_data_class, v_now, p_expires_at
  )
  on conflict (reservation_id) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted <> 1 then
    return null;
  end if;

  return jsonb_build_object(
    'ok', true,
    'reservationId', p_reservation_id::text,
    'model', p_model,
    'maxPromptChars', v_policy.max_prompt_chars,
    'maxOutputTokens', v_policy.max_output_tokens,
    'expiresAt', floor(extract(epoch from p_expires_at) * 1000)::bigint
  );
end;
$function$;

create or replace function public.settle_platform_ai_usage(
  p_reservation_id uuid,
  p_outcome text,
  p_http_status integer default null,
  p_reported_prompt_tokens integer default null,
  p_reported_completion_tokens integer default null,
  p_completed_at timestamptz default clock_timestamp()
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_updated integer;
begin
  if coalesce(auth.role(), '') <> 'service_role'
     or p_reservation_id is null
     or p_outcome is null
     or p_outcome not in (
       'success','quota_or_rate_limited','provider_error','invalid_response','timeout','network_error'
     )
     or (p_http_status is not null and p_http_status not between 100 and 599)
     or (p_reported_prompt_tokens is not null and p_reported_prompt_tokens < 0)
     or (p_reported_completion_tokens is not null and p_reported_completion_tokens < 0)
     or p_completed_at is null
  then
    return false;
  end if;

  update public.platform_ai_usage_reservations
  set status = 'settled',
      outcome = p_outcome,
      http_status = p_http_status,
      reported_prompt_tokens = p_reported_prompt_tokens,
      reported_completion_tokens = p_reported_completion_tokens,
      completed_at = p_completed_at
  where reservation_id = p_reservation_id
    and status = 'reserved';

  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    return false;
  end if;

  if p_outcome in ('quota_or_rate_limited','timeout','network_error','invalid_response') then
    update public.platform_ai_usage_policy
    set enabled = false,
        pause_reason = 'provider_quota_or_uncertain_outcome',
        paused_at = clock_timestamp(),
        updated_at = clock_timestamp()
    where singleton = true;
  end if;

  return true;
end;
$function$;

revoke all on function public.reserve_platform_ai_usage(uuid,text,integer,integer,text,timestamptz)
  from public, anon, authenticated;
revoke all on function public.settle_platform_ai_usage(uuid,text,integer,integer,integer,timestamptz)
  from public, anon, authenticated;
grant execute on function public.reserve_platform_ai_usage(uuid,text,integer,integer,text,timestamptz)
  to service_role;
grant execute on function public.settle_platform_ai_usage(uuid,text,integer,integer,integer,timestamptz)
  to service_role;

comment on table public.platform_ai_usage_policy is
  'Server-only Workers AI policy. Seeded disabled and unverified; activation requires separate owner-approved process.';
comment on table public.platform_ai_usage_reservations is
  'Durable per-attempt reservation and settlement ledger. Token telemetry is not a Neurons measurement.';
comment on function public.reserve_platform_ai_usage(uuid,text,integer,integer,text,timestamptz) is
  'Atomic daily reservation. Requires verified Workers Free, billing disabled, fresh owner confirmation and policy enabled.';
comment on function public.settle_platform_ai_usage(uuid,text,integer,integer,integer,timestamptz) is
  'One-time settlement. Quota/rate limits and uncertain outcomes automatically pause model execution.';
