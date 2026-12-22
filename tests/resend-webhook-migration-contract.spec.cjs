const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const migrationPath = path.join(__dirname, "..", "supabase", "migrations", "202612220004_resend_webhook_events.sql");
const sql = fs.readFileSync(migrationPath, "utf8");

assert.match(sql, /create table if not exists public\.resend_webhook_events/i);
assert.match(sql, /svix_id text primary key/i, "Svix delivery IDs must be unique");
assert.match(sql, /alter table public\.resend_webhook_events enable row level security/i);
assert.match(sql, /revoke all on table public\.resend_webhook_events from public, anon, authenticated/i);
assert.match(sql, /grant all on table public\.resend_webhook_events to service_role/i);
assert.match(sql, /record_resend_webhook_event[\s\S]*?on conflict \(svix_id\) do nothing/i, "duplicate webhook deliveries must be idempotent");
assert.match(sql, /reconcile_pending_resend_events/i, "events received before send finalization must be reconcilable");
assert.match(sql, /recipient_email = null/i, "temporary recipient PII must be cleared after processing");
assert.match(sql, /provider_message_id is distinct from p_provider_email_id/i, "provider message ID must be verified");
assert.match(sql, /customer_email is distinct from lower\(btrim\(p_recipient_email\)\)/i, "recipient must be checked against the current customer record");
assert.match(sql, /delivery_status not in \('bounced', 'complained'\)[\s\S]*?'delivered'/i, "delivery must not overwrite bounce/complaint");
assert.match(sql, /delivery_status <> 'complained'[\s\S]*?'bounced'/i, "bounce must not overwrite complaint");
assert.match(sql, /revoke all on function public\.record_resend_webhook_event[\s\S]*?from public, anon, authenticated/i);
assert.match(sql, /grant execute on function public\.record_resend_webhook_event[\s\S]*?to service_role/i);
assert.match(sql, /grant execute on function public\.reconcile_pending_resend_events[\s\S]*?to service_role/i);

console.log("Resend webhook migration contract passed");
