-- Private, append-oriented development proposal review registry.
-- Local/CI only until separately authorized; do not apply to remote Supabase.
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
  updated_at timestamptz not null default clock_timestamp(),
  unique (task_id, proposal_sha256),
  check (jsonb_object_length(record_payload) = 11),
  check (record_payload ?& array[
    'version','reviewId','status','createdAt','proposal','proposalSha256',
    'preview','approvalRequired','executionAllowed','sideEffectsPerformed','recordSha256'
  ]),
  check (record_payload->>'version' = '1'),
  check (record_payload->>'reviewId' = review_id),
  check (record_payload->>'status' = status),
  check (record_payload->>'proposalSha256' = proposal_sha256),
  check (record_payload->>'recordSha256' = record_sha256),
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
