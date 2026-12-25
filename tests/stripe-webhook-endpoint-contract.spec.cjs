const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const endpoint = fs.readFileSync(path.join(root, "supabase/functions/stripe-webhook/index.ts"), "utf8");
const handler = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_webhook_handler.ts"), "utf8");
const shared = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_webhook.ts"), "utf8");
const config = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");
const ledger = fs.readFileSync(path.join(root, "supabase/migrations/202612220006_stripe_trial_and_webhook_ledger.sql"), "utf8");
const queue = fs.readFileSync(path.join(root, "supabase/migrations/202612220007_stripe_subscription_reconciliation.sql"), "utf8");
const binding = fs.readFileSync(path.join(root, "supabase/migrations/202612220009_stripe_subscription_customer_binding.sql"), "utf8");

const required = [
  [/req\.method !== "POST"/, "POST-only endpoint"],
  [/readLimitedBody\(req\)/, "bounded raw request body"],
  [/verifyStripeWebhookSignature\([\s\S]*?stripe-signature[\s\S]*?STRIPE_WEBHOOK_SECRET/, "signature verification before JSON parsing"],
  [/record_stripe_webhook_event/, "durable event ledger"],
  [/bind_stripe_subscription_to_customer/, "bind first subscription event to an existing customer mapping"],
  [/parsed\.customerId/, "use customer ID from the verified subscription event"],
  [/claim_stripe_webhook_event/, "event idempotency claim"],
  [/enqueue_stripe_subscription_reconciliation/, "per-subscription reconciliation queue"],
  [/claim_stripe_subscription_reconciliation/, "per-subscription lease"],
  [/https:\/\/api\.stripe\.com\/v1\/subscriptions\//, "fetch canonical subscription from Stripe"],
  [/AbortSignal\.timeout\(10_000\)/, "bounded Stripe API request"],
  [/redirect: "error"/, "reject unexpected Stripe API redirects"],
  [/apply_stripe_subscription_snapshot/, "fenced canonical snapshot application"],
  [/finish_stripe_webhook_event/, "durable event finalization"],
  [/stripe_customer_id/, "trusted customer mapping"],
  [/stripe_price_id/, "trusted price mapping"],
];
for (const [pattern, label] of required) assert.match(handler, pattern, label);

const verifyAt = handler.indexOf("verifyStripeWebhookSignature(");
const normalParseAt = handler.indexOf("payload = JSON.parse(rawBody)");
assert.ok(verifyAt >= 0 && normalParseAt > verifyAt,
  "public webhook signature verification must precede parsing the signed raw body");
assert.match(endpoint, /serve\(createStripeWebhookHandler\(/, "Edge Function must serve the injectable handler");
assert.match(handler, /createStripeWebhookHandler\(deps: StripeWebhookDependencies\)/);
assert.match(shared, /Math\.abs\(nowSeconds - timestamp\) > SIGNATURE_TOLERANCE_SECONDS/, "timestamp replay tolerance");
assert.match(shared, /safeEqual\(candidate, digest\)/, "constant-time signature comparison");
assert.match(shared, /customer\.subscription\.created/);
assert.match(shared, /customer\.subscription\.updated/);
assert.match(shared, /customer\.subscription\.deleted/);
assert.match(config, /\[functions\.stripe-webhook\][\s\S]*?verify_jwt = false/);
assert.match(ledger, /stripe_webhook_events/);
assert.match(queue, /stripe_subscription_reconciliation/);
assert.match(queue, /q\.generation = p_generation[\s\S]*?q\.claimed_generation = p_generation/);
assert.match(binding, /b\.stripe_customer_id = p_stripe_customer_id/);
assert.match(binding, /b\.stripe_subscription_id is null[\s\S]*?b\.stripe_subscription_id = p_stripe_subscription_id/);
assert.match(binding, /revoke all on function public\.bind_stripe_subscription_to_customer\(text, text\)\s+from public, anon, authenticated/i);
assert.match(binding, /grant execute on function public\.bind_stripe_subscription_to_customer\(text, text\)\s+to service_role/i);
console.log("Stripe webhook endpoint contract passed");
