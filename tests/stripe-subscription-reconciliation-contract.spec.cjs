const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.join(__dirname, "..");
const sql = fs.readFileSync(path.join(root, "supabase/migrations/202612220007_stripe_subscription_reconciliation.sql"), "utf8");

assert.match(sql, /create table if not exists public\.stripe_subscription_reconciliation/i);
assert.match(sql, /stripe_subscription_id text primary key/i);
assert.match(sql, /generation bigint not null default 1/i);
assert.match(sql, /reconciled_generation bigint not null default 0/i);
assert.match(sql, /claimed_generation bigint/i);
assert.match(sql, /lease_expires_at timestamptz/i);
assert.match(sql, /generation = public\.stripe_subscription_reconciliation\.generation \+ 1/i);

assert.match(sql, /create or replace function public\.enqueue_stripe_subscription_reconciliation/i);
assert.match(sql, /where b\.stripe_subscription_id = p_stripe_subscription_id/i);
assert.match(sql, /create or replace function public\.claim_stripe_subscription_reconciliation/i);
assert.match(sql, /for update/i);
assert.match(sql, /v_generation <= v_reconciled/i);
assert.match(sql, /v_claimed_generation bigint/i);
assert.match(sql, /v_generation = v_claimed_generation/i);
assert.match(sql, /now\(\) \+ interval '5 minutes'/i);

assert.match(sql, /create or replace function public\.apply_stripe_subscription_snapshot/i);
assert.match(sql, /q\.generation = p_generation/i);
assert.match(sql, /q\.claimed_generation = p_generation/i);
assert.match(sql, /q\.lease_expires_at > now\(\)/i);
assert.match(sql, /b\.stripe_subscription_id = p_stripe_subscription_id/i);
assert.match(sql, /b\.stripe_customer_id = p_stripe_customer_id/i);
assert.match(sql, /raise exception 'Stripe customer\/subscription mapping mismatch'/i);
assert.match(sql, /reconciled_generation = p_generation/i);
assert.match(sql, /p_subscription_status is null[\\s\\S]*?p_subscription_status not in/i);
assert.match(sql, /p_plan_interval is not null and p_plan_interval not in \('monthly', 'annual'\)/i);
assert.match(sql, /revoke all on table public\.stripe_subscription_reconciliation from public, anon, authenticated/i);
assert.match(sql, /grant execute on function public\.enqueue_stripe_subscription_reconciliation\(text\) to service_role/i);
assert.match(sql, /grant execute on function public\.claim_stripe_subscription_reconciliation\(text\) to service_role/i);
assert.match(sql, /grant execute on function public\.apply_stripe_subscription_snapshot\(text, bigint, text, text, text, text, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, boolean\) to service_role/i);

console.log("Stripe subscription reconciliation migration contract passed");
