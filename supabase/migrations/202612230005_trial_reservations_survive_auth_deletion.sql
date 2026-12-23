-- Preserve pending Checkout reservations if the Auth account is deleted.
-- A Stripe Checkout session may still complete after local account deletion;
-- retaining its reservation lets the signed webhook reconcile it safely and
-- prevents the same verified identity from opening a second trial.
alter table public.company_trial_reservations
  drop constraint if exists company_trial_reservations_owner_id_fkey;

comment on column public.company_trial_reservations.owner_id is
  'Historical Auth user UUID; intentionally has no FK so pending/consumed trial reservations survive Auth-user deletion.';
