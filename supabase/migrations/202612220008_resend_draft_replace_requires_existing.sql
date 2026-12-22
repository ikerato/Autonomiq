-- A replacement request must target an existing editable draft.
-- Do not silently create a fresh draft when the previous draft was already sent.
create or replace function public.create_or_get_service_request_email_draft(
  p_request_id uuid,
  p_subject text,
  p_text_body text default null,
  p_html_body text default null,
  p_replace_existing boolean default false
)
returns table (id uuid, status text, created_at timestamptz, created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  request_company_id uuid;
  request_customer_id uuid;
  existing_draft public.email_outbox%rowtype;
  saved_draft public.email_outbox%rowtype;
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_request_id is null then
    raise exception 'A valid request is required' using errcode = '22023';
  end if;
  if p_subject is null or char_length(btrim(p_subject)) not between 1 and 200 then
    raise exception 'A valid subject is required' using errcode = '22023';
  end if;
  if (p_text_body is null or char_length(btrim(p_text_body)) = 0)
     and (p_html_body is null or char_length(btrim(p_html_body)) = 0) then
    raise exception 'Email content is required' using errcode = '22023';
  end if;
  if (p_text_body is not null and char_length(p_text_body) > 20000)
     or (p_html_body is not null and char_length(p_html_body) > 20000) then
    raise exception 'Email content is too long' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

  select sr.company_id, sr.customer_id
    into request_company_id, request_customer_id
  from public.service_requests sr
  join public.companies c on c.id = sr.company_id
  join public.customers cu on cu.id = sr.customer_id and cu.company_id = sr.company_id
  where sr.id = p_request_id
    and c.owner_id = actor_id
    and cu.email is not null
    and position('@' in cu.email) > 1;

  if request_company_id is null then
    raise exception 'Request not found or access denied' using errcode = '42501';
  end if;

  select eo.* into existing_draft
  from public.email_outbox eo
  where eo.company_id = request_company_id
    and eo.service_request_id = p_request_id
    and eo.purpose = 'service_request_reply'
    and eo.status = 'draft'
  order by eo.created_at desc, eo.id
  limit 1;

  if found then
    if p_replace_existing then
      update public.email_outbox
      set subject = btrim(p_subject),
          text_body = nullif(btrim(p_text_body), ''),
          html_body = nullif(btrim(p_html_body), '')
      where email_outbox.id = existing_draft.id
        and email_outbox.status = 'draft'
        and email_outbox.purpose = 'service_request_reply'
      returning * into saved_draft;

      if not found then
        raise exception 'Draft is no longer editable' using errcode = '40001';
      end if;
      return query select saved_draft.id, saved_draft.status, saved_draft.created_at, false;
      return;
    end if;

    return query select existing_draft.id, existing_draft.status, existing_draft.created_at, false;
    return;
  end if;

  if p_replace_existing then
    raise exception 'No editable draft exists to replace' using errcode = 'P0002';
  end if;

  insert into public.email_outbox (
    company_id, service_request_id, customer_id, subject,
    text_body, html_body, created_by, status, purpose
  ) values (
    request_company_id, p_request_id, request_customer_id, btrim(p_subject),
    nullif(btrim(p_text_body), ''), nullif(btrim(p_html_body), ''), actor_id, 'draft',
    'service_request_reply'
  )
  returning * into saved_draft;

  return query select saved_draft.id, saved_draft.status, saved_draft.created_at, true;
end;
$$;

revoke all on function public.create_or_get_service_request_email_draft(uuid, text, text, text, boolean)
  from public, anon;
grant execute on function public.create_or_get_service_request_email_draft(uuid, text, text, text, boolean)
  to authenticated;
