-- Private, append-oriented development proposal review registry.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
create or replace function public.platform_jsonb_object_key_count(p_value jsonb)
returns integer
language sql
immutable
strict
set search_path = public, pg_temp
as $function$
  select count(*)::integer from jsonb_object_keys(p_value) as object_keys(key);
$function$;
revoke all on function public.platform_jsonb_object_key_count(jsonb) from public, anon, authenticated;
grant execute on function public.platform_jsonb_object_key_count(jsonb) to service_role;

create table if not exists public.platform_development_proposal_reviews (
  review_id text primary key check (review_id ~ '^REV-[A-Z0-9-]{3,48}$'),
  task_id text not null references public.platform_development_tasks(task_id) on delete restrict,
  repository text not null check (repository = 'ikerato/Autonomiq'),
  branch text not null check (branch = 'feature/auth-recovery-test'),
  base_sha text not null check (base_sha ~ '^[a-f0-9]{40}$'),
  path text not null check (
    path ~ '^(docs|tests|scripts/development-agent)/[A-Za-z0-9._/-]+$'
    and path !~ '(^|/)(\.|\.\.|\.git|\.env|secrets?|credentials)(/|$)'
  ),
  proposal_sha256 text not null check (proposal_sha256 ~ '^[a-f0-9]{64}$'),
  record_sha256 text not null check (record_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'awaiting_owner_review'
    check (status in ('awaiting_owner_review','rejected','withdrawn','stale')),
  record_payload jsonb not null check (jsonb_typeof(record_payload) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  unique (task_id, proposal_sha256),
  check (public.platform_jsonb_object_key_count(record_payload) = 11),
  check (record_payload ?& array[
    'version','reviewId','status','createdAt','proposal','proposalSha256',
    'preview','approvalRequired','executionAllowed','sideEffectsPerformed','recordSha256'
  ]),
  check (record_payload->>'version' = '1'),
  check (record_payload->>'reviewId' = review_id),
  check (record_payload->>'status' = status),
  check (record_payload->>'proposalSha256' = proposal_sha256),
  check (record_payload->>'recordSha256' = record_sha256),
  check (jsonb_typeof(record_payload->'createdAt') = 'number'),
  check ((record_payload->>'createdAt')::numeric = trunc((record_payload->>'createdAt')::numeric)),
  check ((record_payload->>'createdAt')::numeric between 0 and 9007199254740991),
  check (record_payload->>'executionAllowed' = 'false'),
  check (record_payload->>'sideEffectsPerformed' = 'false'),
  check (jsonb_typeof(record_payload->'proposal') = 'object'),
  check (public.platform_jsonb_object_key_count(record_payload->'proposal') = 10),
  check (record_payload->'proposal' ?& array[
    'version','proposalId','repository','branch','baseSha','taskId',
    'summary','path','baseBlobSha','unifiedDiff'
  ]),
  check (record_payload->'proposal'->>'proposalId' = 'PROP-' || substring(review_id from 5)),
  check (record_payload->'proposal'->>'repository' = repository),
  check (record_payload->'proposal'->>'branch' = branch),
  check (record_payload->'proposal'->>'baseSha' = base_sha),
  check (record_payload->'proposal'->>'taskId' = task_id),
  check (record_payload->'proposal'->>'path' = path),
  check (length(record_payload->'proposal'->>'summary') between 8 and 500),
  check (length(record_payload->'proposal'->>'baseBlobSha') = 40 and record_payload->'proposal'->>'baseBlobSha' ~ '^[a-f0-9]{40}'),
  check (jsonb_typeof(record_payload->'preview') = 'object'),
  check (public.platform_jsonb_object_key_count(record_payload->'preview') = 6),
  check (record_payload->'preview' ?& array[
    'path','baseBlobSha','proposedBlobSha','content','changedLines','diffHunks'
  ]),
  check (record_payload->'preview'->>'path' = path),
  check (record_payload->'preview'->>'baseBlobSha' = record_payload->'proposal'->>'baseBlobSha'),
  check (record_payload->'preview'->>'proposedBlobSha' ~ '^[a-f0-9]{40}$'),
  check (jsonb_typeof(record_payload->'preview'->'content') = 'string'),
  check (octet_length(record_payload->'preview'->>'content') <= 1048576),
  check ((record_payload->'preview'->>'changedLines') ~ '^[1-9][0-9]*$'),
  check ((record_payload->'preview'->>'diffHunks') ~ '^[1-9][0-9]*$')
);

create index if not exists platform_development_proposal_reviews_status_created_idx
  on public.platform_development_proposal_reviews(status, created_at desc);

create index if not exists platform_development_proposal_reviews_task_created_idx
  on public.platform_development_proposal_reviews(task_id, created_at desc);

create or replace function public.enforce_platform_development_proposal_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
begin
  if not exists (
    select 1
    from public.platform_development_tasks t
    where t.task_id = new.task_id
      and t.repository = new.repository
      and t.branch = new.branch
      and t.status in ('pending', 'blocked')
      and exists (
        select 1
        from unnest(t.allowed_paths) as allowed(path_prefix)
        where case
          when right(allowed.path_prefix, 1) = '/'
            then left(new.path, length(allowed.path_prefix)) = allowed.path_prefix
          else new.path = allowed.path_prefix
        end
      )
  ) then
    raise exception using errcode = '23514', message = 'proposal_task_scope_invalid';
  end if;
  return new;
end;
$function$;

revoke all on function public.enforce_platform_development_proposal_scope() from public, anon, authenticated;
create trigger platform_development_proposal_reviews_scope_guard
before insert on public.platform_development_proposal_reviews
for each row execute function public.enforce_platform_development_proposal_scope();

alter table public.platform_development_proposal_reviews enable row level security;
revoke all on table public.platform_development_proposal_reviews from public, anon, authenticated;
grant select, insert on table public.platform_development_proposal_reviews to service_role;

comment on table public.platform_development_proposal_reviews is
  'Private proposal review registry. Pending review is not an owner approval and never grants execution; task eligibility remains independently enforced.';
),
  check ((record_payload->>'createdAt')::numeric <= 9007199254740991),
  check (record_payload->>'approvalRequired' = 'true'),
  check (record_payload->>'executionAllowed' = 'false'),
  check (record_payload->>'sideEffectsPerformed' = 'false'),
  check (jsonb_typeof(record_payload->'proposal') = 'object'),
  check (jsonb_object_length(record_payload->'proposal') = 10),
  check (record_payload->'proposal' ?& array[
    'version','proposalId','repository','branch','baseSha','taskId',
    'summary','path','baseBlobSha','unifiedDiff'
  ]),
  check (record_payload->'proposal'->>'proposalId' = 'PROP-' || substring(review_id from 5)),
  check (record_payload->'proposal'->>'repository' = repository),
  check (record_payload->'proposal'->>'branch' = branch),
  check (record_payload->'proposal'->>'baseSha' = base_sha),
  check (record_payload->'proposal'->>'taskId' = task_id),
  check (record_payload->'proposal'->>'path' = path),
  check (jsonb_typeof(record_payload->'preview') = 'object'),
  check (jsonb_object_length(record_payload->'preview') = 6),
  check (record_payload->'preview' ?& array[
    'path','baseBlobSha','proposedBlobSha','content','changedLines','diffHunks'
  ]),
  check (record_payload->'preview'->>'path' = path),
  check (record_payload->'preview'->>'baseBlobSha' = record_payload->'proposal'->>'baseBlobSha'),
  check (record_payload->'preview'->>'proposedBlobSha' ~ '^[a-f0-9]{40}$'),
  check (jsonb_typeof(record_payload->'preview'->'content') = 'string'),
  check (octet_length(record_payload->'preview'->>'content') <= 1048576),
  check ((record_payload->'preview'->>'changedLines') ~ '^[1-9][0-9]*$'),
  check ((record_payload->'preview'->>'diffHunks') ~ '^[1-9][0-9]*$')
);

create index if not exists platform_development_proposal_reviews_status_created_idx
  on public.platform_development_proposal_reviews(status, created_at desc);

create index if not exists platform_development_proposal_reviews_task_created_idx
  on public.platform_development_proposal_reviews(task_id, created_at desc);

alter table public.platform_development_proposal_reviews enable row level security;
revoke all on table public.platform_development_proposal_reviews from public, anon, authenticated;
grant select, insert, update on table public.platform_development_proposal_reviews to service_role;

comment on table public.platform_development_proposal_reviews is
  'Private proposal review registry. Pending review is not an owner approval and never grants execution; task eligibility remains independently enforced.';
),
  check (octet_length(record_payload->'proposal'->>'unifiedDiff') between 1 and 100000),
  check (jsonb_typeof(record_payload->'preview') = 'object'),
  check (jsonb_object_length(record_payload->'preview') = 6),
  check (record_payload->'preview' ?& array[
    'path','baseBlobSha','proposedBlobSha','content','changedLines','diffHunks'
  ]),
  check (record_payload->'preview'->>'path' = path),
  check (record_payload->'preview'->>'baseBlobSha' = record_payload->'proposal'->>'baseBlobSha'),
  check (record_payload->'preview'->>'proposedBlobSha' ~ '^[a-f0-9]{40}$'),
  check (jsonb_typeof(record_payload->'preview'->'content') = 'string'),
  check (octet_length(record_payload->'preview'->>'content') <= 1048576),
  check ((record_payload->'preview'->>'changedLines') ~ '^[1-9][0-9]*$'),
  check ((record_payload->'preview'->>'diffHunks') ~ '^[1-9][0-9]*$')
);

create index if not exists platform_development_proposal_reviews_status_created_idx
  on public.platform_development_proposal_reviews(status, created_at desc);

create index if not exists platform_development_proposal_reviews_task_created_idx
  on public.platform_development_proposal_reviews(task_id, created_at desc);

alter table public.platform_development_proposal_reviews enable row level security;
revoke all on table public.platform_development_proposal_reviews from public, anon, authenticated;
grant select, insert, update on table public.platform_development_proposal_reviews to service_role;

comment on table public.platform_development_proposal_reviews is
  'Private proposal review registry. Pending review is not an owner approval and never grants execution; task eligibility remains independently enforced.';
),
  check ((record_payload->>'createdAt')::numeric <= 9007199254740991),
  check (record_payload->>'approvalRequired' = 'true'),
  check (record_payload->>'executionAllowed' = 'false'),
  check (record_payload->>'sideEffectsPerformed' = 'false'),
  check (jsonb_typeof(record_payload->'proposal') = 'object'),
  check (jsonb_object_length(record_payload->'proposal') = 10),
  check (record_payload->'proposal' ?& array[
    'version','proposalId','repository','branch','baseSha','taskId',
    'summary','path','baseBlobSha','unifiedDiff'
  ]),
  check (record_payload->'proposal'->>'proposalId' = 'PROP-' || substring(review_id from 5)),
  check (record_payload->'proposal'->>'repository' = repository),
  check (record_payload->'proposal'->>'branch' = branch),
  check (record_payload->'proposal'->>'baseSha' = base_sha),
  check (record_payload->'proposal'->>'taskId' = task_id),
  check (record_payload->'proposal'->>'path' = path),
  check (jsonb_typeof(record_payload->'preview') = 'object'),
  check (jsonb_object_length(record_payload->'preview') = 6),
  check (record_payload->'preview' ?& array[
    'path','baseBlobSha','proposedBlobSha','content','changedLines','diffHunks'
  ]),
  check (record_payload->'preview'->>'path' = path),
  check (record_payload->'preview'->>'baseBlobSha' = record_payload->'proposal'->>'baseBlobSha'),
  check (record_payload->'preview'->>'proposedBlobSha' ~ '^[a-f0-9]{40}$'),
  check (jsonb_typeof(record_payload->'preview'->'content') = 'string'),
  check (octet_length(record_payload->'preview'->>'content') <= 1048576),
  check ((record_payload->'preview'->>'changedLines') ~ '^[1-9][0-9]*$'),
  check ((record_payload->'preview'->>'diffHunks') ~ '^[1-9][0-9]*$')
);

create index if not exists platform_development_proposal_reviews_status_created_idx
  on public.platform_development_proposal_reviews(status, created_at desc);

create index if not exists platform_development_proposal_reviews_task_created_idx
  on public.platform_development_proposal_reviews(task_id, created_at desc);

alter table public.platform_development_proposal_reviews enable row level security;
revoke all on table public.platform_development_proposal_reviews from public, anon, authenticated;
grant select, insert, update on table public.platform_development_proposal_reviews to service_role;

comment on table public.platform_development_proposal_reviews is
  'Private proposal review registry. Pending review is not an owner approval and never grants execution; task eligibility remains independently enforced.';
