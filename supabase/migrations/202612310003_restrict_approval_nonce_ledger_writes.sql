-- Keep approval nonce writes behind the narrowly scoped SECURITY DEFINER RPCs.
-- Raw nonce values are never stored. This migration is local/CI only until separately authorized.
revoke all on table public.platform_approval_nonces
  from public, anon, authenticated, service_role;
grant select on table public.platform_approval_nonces to service_role;

comment on table public.platform_approval_nonces is
  'Private replay-protection ledger. Service role may read; issuance and consumption are the only write paths, through restricted SECURITY DEFINER RPCs. Retain hashed nonce tombstones; do not purge automatically.';
