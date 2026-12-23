-- Append-only Resend approval and delivery audit trail.
-- Stores state metadata only: no message content or recipient PII.
create table if not exists public.email_outbox_audit_events (
  event_id bigint generated always as identity primary key,
  email_id uuid not null,
  company_id uuid not null,
  event_type text not null check (event_type in ('draft_created','approval_claimed','delivery_sent','delivery_failed','delivery_uncertain','delivery_status_changed')),
  actor_id uuid references auth.users(id) on delete set null,
  previous_status text,
  new_status text,
  delivery_status text,
  provider_message_id text,
  occurred_at timestamptz not null default now()
);
create index if not exists email_outbox_audit_events_email_idx on public.email_outbox_audit_events(email_id, occurred_at, event_id);
alter table public.email_outbox_audit_events enable row level security;
revoke all on table public.email_outbox_audit_events from public, anon, authenticated;
grant select on table public.email_outbox_audit_events to service_role;
create or replace function public.capture_email_outbox_audit_event()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $function$
declare audit_type text; audit_actor uuid;
begin
  if tg_op = 'INSERT' then audit_type := 'draft_created'; audit_actor := new.created_by;
  elsif old.status is distinct from new.status then
    audit_type := case new.status when 'sending' then 'approval_claimed' when 'sent' then 'delivery_sent' when 'failed' then 'delivery_failed' when 'needs_review' then 'delivery_uncertain' else null end;
    audit_actor := new.approved_by;
  elsif old.delivery_status is distinct from new.delivery_status then audit_type := 'delivery_status_changed'; audit_actor := null;
  else return new; end if;
  if audit_type is not null then
    insert into public.email_outbox_audit_events(email_id,company_id,event_type,actor_id,previous_status,new_status,delivery_status,provider_message_id)
    values(new.id,new.company_id,audit_type,audit_actor,case when tg_op='INSERT' then null else old.status end,new.status,new.delivery_status,new.provider_message_id);
  end if;
  return new;
end;
$function$;
drop trigger if exists email_outbox_audit_after_change on public.email_outbox;
create trigger email_outbox_audit_after_change after insert or update of status, delivery_status, approved_by, approved_at on public.email_outbox for each row execute function public.capture_email_outbox_audit_event();
revoke all on function public.capture_email_outbox_audit_event() from public, anon, authenticated, service_role;
comment on table public.email_outbox_audit_events is 'Append-only state-transition audit for Resend drafts and delivery. Stores no recipient address or message body.';
