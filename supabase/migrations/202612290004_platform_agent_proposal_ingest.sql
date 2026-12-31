-- Private replay ledger and atomic proposal ingestion. Local/CI only until separately authorized.
create table if not exists public.platform_agent_ingest_nonces (
  nonce text primary key check (nonce ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.platform_agent_ingest_nonces enable row level security;
revoke all on table public.platform_agent_ingest_nonces from public, anon, authenticated, service_role;

create or replace function public.ingest_platform_development_proposal_review(
  p_nonce text,
  p_record jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  inserted_nonce text;
  inserted_review_id text;
begin
  if p_nonce is null or p_nonce !~ '^[a-f0-9]{64}$'
     or p_record is null or jsonb_typeof(p_record) <> 'object' then
    return false;
  end if;

  insert into public.platform_agent_ingest_nonces(nonce)
  values (p_nonce)
  on conflict do nothing
  returning nonce into inserted_nonce;

  if inserted_nonce is null then
    return false;
  end if;

  insert into public.platform_development_proposal_reviews (
    review_id, task_id, repository, branch, base_sha, path,
    proposal_sha256, record_sha256, status, record_payload
  ) values (
    p_record->>'reviewId',
    p_record->'proposal'->>'taskId',
    p_record->'proposal'->>'repository',
    p_record->'proposal'->>'branch',
    p_record->'proposal'->>'baseSha',
    p_record->'proposal'->>'path',
    p_record->>'proposalSha256',
    p_record->>'recordSha256',
    p_record->>'status',
    p_record
  )
  on conflict do nothing
  returning review_id into inserted_review_id;

  -- A valid, authenticated duplicate proposal still burns this request nonce.
  -- Invalid records that violate constraints continue to roll back the subtransaction.
  return inserted_review_id is not null;
exception
  when unique_violation then
    return false;
end;
$function$;

revoke all on function public.ingest_platform_development_proposal_review(text, jsonb) from public, anon, authenticated;
grant execute on function public.ingest_platform_development_proposal_review(text, jsonb) to service_role;

comment on function public.ingest_platform_development_proposal_review(text, jsonb) is
  'Atomically consumes a signed-agent nonce and inserts a private proposal review; service_role only.';
