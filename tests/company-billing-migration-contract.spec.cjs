const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "202612220005_company_billing.sql"), "utf8");

assert.match(sql, /company_id uuid primary key references public\.companies\(id\) on delete cascade/i);
assert.match(sql, /stripe_customer_id text unique/i);
assert.match(sql, /stripe_subscription_id text unique/i);
assert.match(sql, /plan_interval in \('monthly', 'annual'\)/i);
assert.match(sql, /trial_started_at timestamptz/i);
assert.match(sql, /trial_ends_at timestamptz/i);
assert.match(sql, /past_due_since timestamptz/i);
assert.match(sql, /alter table public\.company_billing enable row level security/i);
assert.match(sql, /for select to authenticated[\s\S]*?c\.owner_id = auth\.uid\(\)/i);
assert.match(sql, /revoke all on table public\.company_billing from public, anon, authenticated/i);
assert.match(sql, /grant select on table public\.company_billing to authenticated/i);
assert.match(sql, /grant all on table public\.company_billing to service_role/i);
assert.doesNotMatch(sql, /grant (insert|update|delete|all) on table public\.company_billing to authenticated/i);

console.log("Company billing migration contract passed");
