-- Drafts must be created or replaced only through the owner-scoped atomic RPC.
-- The SECURITY DEFINER RPC performs the insert as its owner; authenticated
-- browser clients retain SELECT access but cannot bypass its serialization.
revoke insert on table public.email_outbox from authenticated;
