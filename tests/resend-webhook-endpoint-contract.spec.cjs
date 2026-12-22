const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const endpoint = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "resend-webhook", "index.ts"), "utf8");
const config = fs.readFileSync(path.join(__dirname, "..", "supabase", "config.toml"), "utf8");
const sender = fs.readFileSync(path.join(__dirname, "..", "supabase", "functions", "autonomiq-email", "index.ts"), "utf8");
const migration = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "202612220004_resend_webhook_events.sql"), "utf8");

const checks = [
  [/req\.method !== "POST"/, "POST-only endpoint"],
  [/readLimitedBody\(req\)/, "streaming request size limit"],
  [/verifyResendWebhookSignature\([\s\S]*?rawBody[\s\S]*?RESEND_WEBHOOK_SECRET/, "Svix signature verification before parsing"],
  [/JSON\.parse\(rawBody\)/, "parse only after signature verification"],
  [/record_resend_webhook_event/, "persist signed event"],
  [/p_body_sha256: await sha256Hex\(rawBody\)/, "persist body hash for duplicate conflict detection"],
  [/reconcile_pending_resend_events/, "reconcile early and duplicate events"],
  [/verify_jwt = false/, "disable gateway JWT for signed provider callbacks"],
];
for (const [pattern, label] of checks) {
  assert.match(pattern.source.includes("verify_jwt") ? config : endpoint, pattern, label);
}
const verifyAt = endpoint.indexOf("verifyResendWebhookSignature(");
const parseAt = endpoint.indexOf("JSON.parse(rawBody)");
assert.ok(verifyAt >= 0 && parseAt > verifyAt, "signature verification must occur before JSON parsing");
assert.match(sender, /reconcile_pending_resend_events/, "sender reconciles events that arrived before send finalization");
assert.match(migration, /body_sha256 text not null/i, "event ledger stores body hash");
assert.match(migration, /existing_hash is distinct from p_body_sha256/i, "same Svix ID with different body is rejected");
console.log("Resend webhook endpoint contract passed");
