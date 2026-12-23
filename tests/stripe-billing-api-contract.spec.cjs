const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const handler = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_billing_api.ts"), "utf8");
const endpoint = fs.readFileSync(path.join(root, "supabase/functions/stripe-billing/index.ts"), "utf8");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/202612220010_stripe_customer_mapping.sql"), "utf8");
const config = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");
const trialReservationMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612230003_stripe_trial_reservation_recovery.sql"), "utf8");
const trialIdentityMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612230004_trial_identity_guard.sql"), "utf8");

for (const [pattern, label] of [
  [/STRIPE_CHECKOUT_ENABLED/, "explicit Checkout feature gate"],
  [/STRIPE_PORTAL_ENABLED/, "explicit Customer Portal feature gate"],
  [/secret\?\.startsWith\("sk_test_"\)/, "test-mode-only Stripe secret"],
  [/createUserClient[\s\S]*?auth\.getUser\(\)/, "verified user session"],
  [/\.eq\("owner_id", userData\.user\.id\)/, "company ownership check"],
  [/STRIPE_PRICE_MONTHLY/, "server-side monthly price"],
  [/STRIPE_PRICE_ANNUAL/, "server-side annual price"],
  [/line_items\[0\]\[price\]/, "server-selected Checkout price"],
  [/autonomiq-checkout-\$\{reservationId\}/, "reservation-bound Checkout idempotency key"],
  [/checkout_request_id/, "stable client retry request identifier"],
  [/reserve_company_trial/, "durable one-time trial reservation"],
  [/TRIAL_IDENTITY_HMAC_SECRET/, "keyed trial identity protection"],
  [/email_confirmed_at/, "verified email requirement"],
  [/p_identity_key_hash: identityKeyHash/, "trial identity digest passed to reservation"],
  [/subscription_data\[trial_period_days\]": "14"/, "approved 14-day trial duration"],
  [/attach_company_trial_checkout/, "durable Checkout session association"],
  [/metadata\[trial_reservation_id\]/, "reservation metadata on Checkout session"],
  [/autonomiq-customer-\$\{companyId\}/, "stable customer idempotency key"],
  [/set_stripe_customer_for_company/, "server-side customer mapping persistence"],
  [/https:\/\/checkout\.stripe\.com\//, "validated Stripe Checkout URL"],
  [/https:\/\/billing\.stripe\.com\//, "validated Stripe Portal URL"],
  [/safeAppBase[\s\S]*?allowedOrigins\.includes\(url\.origin\)/, "allowlisted HTTPS return URL"],
  [/reader\.read\(\)[\s\S]*?total > MAX_BODY_BYTES[\s\S]*?reader\.cancel\(\)/, "bounded request body streaming"],
  [/subscription_data\[metadata\]\[company_id\]/, "company metadata on created subscription"],
]) assert.match(handler, pattern, label);

assert.match(endpoint, /serve\(createStripeBillingHandler\(/);
assert.match(config, /\[functions\.stripe-billing\][\s\S]*?verify_jwt = false/);
assert.match(trialReservationMigration, /drop function if exists public\.reserve_company_trial\(uuid,uuid\)/i);
assert.match(trialReservationMigration, /reserved_company_id uuid/i);
assert.match(trialReservationMigration, /where r\.owner_id=v_owner and r\.status='pending'/i);
assert.match(trialReservationMigration, /grant execute on function public\.reserve_company_trial\(uuid,uuid\) to service_role/i);
assert.match(migration, /create or replace function public\.set_stripe_customer_for_company\(\s*p_company_id uuid,\s*p_stripe_customer_id text\s*\)/i);
assert.match(migration, /revoke all on function public\.set_stripe_customer_for_company\(uuid, text\)\s+from public, anon, authenticated/i);
assert.match(migration, /grant execute on function public\.set_stripe_customer_for_company\(uuid, text\)\s+to service_role/i);
assert.match(migration, /stripe_customer_id is null[\s\S]*?stripe_customer_id = excluded\.stripe_customer_id/i);
assert.doesNotMatch(handler, /body\.price_id|body\.success_url|body\.cancel_url|body\.return_url/, "client must not control prices or redirect URLs");
console.log("Stripe Checkout and Customer Portal contract passed");

assert.match(trialIdentityMigration, /drop constraint if exists company_trial_claims_owner_id_fkey/i);
assert.match(trialIdentityMigration, /create table if not exists public\.company_trial_identity_claims/i);
assert.match(trialIdentityMigration, /identity_key_hash text primary key/i);
assert.match(trialIdentityMigration, /reserve_company_trial\(\s*p_company_id uuid,\s*p_idempotency_key uuid,\s*p_identity_key_hash text/i);
assert.match(trialIdentityMigration, /grant execute on function public\.reserve_company_trial\(uuid,uuid,text\) to service_role/i);
