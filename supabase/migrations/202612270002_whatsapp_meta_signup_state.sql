-- Single-use, owner- and company-bound Meta Embedded Signup state.
-- Local/CI migration only. Do not apply remotely without explicit authorization.
create table if not exists public.whatsapp_meta_signup_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique check (state_hash ~ '^[0-9a-f]{64}$'),
  company_id uuid not null references public.companies(id) on delete cascade,
  owner_id uuid not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint whatsapp_meta_signup_state_expiry check (expires_at > created_at)
);

create index if not exists whatsapp_meta_signup_states_expiry_idx
  on public.whatsapp_meta_signup_states(expires_at);

alter table public.whatsapp_meta_signup_states enable row level security;
revoke all on table public.whatsapp_meta_signup_states from public, anon, authenticated;
grant select, insert on table public.whatsapp_meta_signup_states to service_role;

create or replace function public.consume_whatsapp_meta_signup_state(
  p_state_hash text,
  p_owner_id uuid
)
returns table(company_id uuid, owner_id uuid)
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if p_state_hash is null or p_state_hash !~ '^[0-9a-f]{64}$' or p_owner_id is null then
    return;
  end if;

  return query
    update public.whatsapp_meta_signup_states s
       set consumed_at = now()
     where s.state_hash = p_state_hash
       and s.owner_id = p_owner_id
       and s.consumed_at is null
       and s.expires_at > now()
    returning s.company_id, s.owner_id;
end;
$function$;

revoke all on function public.consume_whatsapp_meta_signup_state(text, uuid)
  from public, anon, authenticated;
grant execute on function public.consume_whatsapp_meta_signup_state(text, uuid)
  to service_role;

comment on table public.whatsapp_meta_signup_states is
  'Hashed, short-lived, single-use OAuth state bound to the initiating company owner. Raw state is never stored.';
comment on function public.consume_whatsapp_meta_signup_state(text, uuid) is
  'Atomically consumes a non-expired Meta Embedded Signup state for its initiating owner; service_role only.';
