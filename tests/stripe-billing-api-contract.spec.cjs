const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const handler = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_billing_api.ts"), "utf8");
const endpoint = fs.readFileSync(path.join(root, "supabase/functions/stripe-billing/index.ts"), "utf8");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/202612220010_stripe_customer_mapping.sql"), "utf8");
const config = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");

for (const [pattern, label] of [
  [/STRIPE_CHECKOUT_ENABLED/, "explicit Checkout feature gate"],
  [/STRIPE_PORTAL_ENABLED/, "explicit Customer Portal feature gate"],
  [/secret\?\.startsWith\("sk_test_"\)/, "test-mode-only Stripe secret"],
  [/createUserClient[\s\S]*?auth\.getUser\(\)/, "verified user session"],
  [/\.eq\("owner_id", userData\.user\.id\)/, "company ownership check"],
  [/STRIPE_PRICE_MONTHLY/, "server-side monthly price"],
  [/STRIPE_PRICE_ANNUAL/, "server-side annual price"],
  [/line_items\[0\]\[price\]/, "server-selected Checkout price"],
  [/autonomiq-checkout-\$\{companyId\}-\$\{interval\}/, "stable Checkout idempotency key"],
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
assert.match(migration, /create or replace function public\.set_stripe_customer_for_company\(\s*p_company_id uuid,\s*p_stripe_customer_id text\s*\)/i);
assert.match(migration, /revoke all on function public\.set_stripe_customer_for_company\(uuid, text\)\s+from public, anon, authenticated/i);
assert.match(migration, /grant execute on function public\.set_stripe_customer_for_company\(uuid, text\)\s+to service_role/i);
assert.match(migration, /stripe_customer_id is null[\s\S]*?stripe_customer_id = excluded\.stripe_customer_id/i);
assert.doesNotMatch(handler, /body\.price_id|body\.success_url|body\.cancel_url|body\.return_url/, "client must not control prices or redirect URLs");
console.log("Stripe Checkout and Customer Portal contract passed");
