begin;
create extension if not exists pgtap;
select plan(4);

select has_table(
  'public',
  'user_preferences',
  'User interface preferences table exists'
);

select ok(
  exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'user_preferences'
       and policyname = 'Users can delete their own preferences'
       and cmd = 'DELETE'
       and 'authenticated' = any(roles::text[])
       and qual ilike '%user_id = auth.uid()%'
  ),
  'Authenticated delete policy is scoped to the current user'
);

select ok(
  has_table_privilege('authenticated', 'public.user_preferences', 'DELETE'),
  'Authenticated role has DELETE table privilege, constrained by RLS'
);

select ok(
  not exists (
    select 1
      from pg_policies
     where schemaname = 'public'
       and tablename = 'user_preferences'
       and cmd = 'DELETE'
       and 'anon' = any(roles::text[])
  ),
  'Anonymous role has no DELETE policy'
);

select * from finish();
rollback;
