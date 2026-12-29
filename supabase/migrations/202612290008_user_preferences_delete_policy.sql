-- Allow an authenticated user to remove only their own saved interface preference.
-- This supports a clean reset to the default language and safe test cleanup.
drop policy if exists "Users can delete their own preferences" on public.user_preferences;
create policy "Users can delete their own preferences"
  on public.user_preferences for delete to authenticated
  using (user_id = auth.uid());

grant delete on public.user_preferences to authenticated;
