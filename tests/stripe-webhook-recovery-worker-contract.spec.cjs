const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.join(__dirname, "..");
const worker = fs.readFileSync(path.join(root, "supabase/functions/stripe-webhook-recovery/index.ts"), "utf8");
const workerHandler = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_webhook_recovery_handler.ts"), "utf8");
const webhookHandler = fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_webhook_handler.ts"), "utf8");
const config = fs.readFileSync(path.join(root, "supabase/config.toml"), "utf8");

assert.match(worker, /serve\(createStripeWebhookRecoveryHandler\(/, "recovery Edge Function must serve the injectable worker");
assert.ok(workerHandler.includes('deps.env("STRIPE_WEBHOOK_RECOVERY_ENABLED") !== "true"'), "worker must fail closed unless explicitly enabled");
assert.match(workerHandler, /SUPABASE_SERVICE_ROLE_KEY/, "worker must require service role credential");
assert.match(workerHandler, /constantTimeEqual\(bearer, serviceRoleKey\)/, "worker must compare caller credential safely");
assert.match(workerHandler, /list_stripe_webhook_recovery_candidates/, "worker must use non-claiming candidate listing");
assert.match(workerHandler, /p_limit: BATCH_SIZE/, "worker batch must be bounded");
assert.match(workerHandler, /const BATCH_SIZE = 20/, "worker batch ceiling must remain 20");
assert.match(workerHandler, /functions\/v1\/stripe-webhook/, "worker must invoke the existing canonical webhook processor");
assert.match(workerHandler, /x-autonomiq-stripe-recovery/, "worker must use the dedicated internal recovery credential");
assert.match(workerHandler, /AbortSignal\.timeout\(15_000\)/, "per-event invocation must have a timeout");
assert.match(webhookHandler, /STRIPE_WEBHOOK_RECOVERY_SECRET/, "webhook processor must require internal recovery secret");
assert.match(webhookHandler, /\/v1\/events\//, "recovery path must retrieve the original Stripe event by ID");
assert.match(webhookHandler, /ledger\.event_type !== event\.type/, "recovered event type must match ledger");
assert.match(webhookHandler, /ledger\.stripe_object_id !==/, "recovered object ID must match ledger");
assert.match(webhookHandler, /if \(isRecoveryRequest\)[\s\S]*?claim_stripe_webhook_event/, "recovery must use the existing single-event claim");
assert.match(config, /\[functions\.stripe-webhook-recovery\][\s\S]*?verify_jwt = true/, "worker gateway must require JWT");
console.log("Stripe webhook recovery worker contract passed");

const recoveryControls = fs.readFileSync(path.join(root, "supabase/migrations/202612240001_stripe_webhook_recovery_controls.sql"), "utf8");
const candidateMigration = fs.readFileSync(path.join(root, "supabase/migrations/202612250001_stripe_webhook_candidate_listing.sql"), "utf8");
assert.match(candidateMigration, /create or replace function public[.]list_stripe_webhook_recovery_candidates/, "worker must use the existing candidate listing RPC");
assert.match(candidateMigration, /p_limit < 1 or p_limit > 50/, "candidate listing RPC must enforce a bounded batch");
assert.match(candidateMigration, /e[.]attempt_count < 7/, "candidate listing must leave the final attempt for the terminal state transition");
assert.match(recoveryControls, /for update skip locked/, "atomic batch recovery must lock candidate rows without blocking concurrent workers");
assert.match(recoveryControls, /next_attempt_at = case[\s\S]*?make_interval/, "failed events must use exponential retry backoff");
assert.match(recoveryControls, /processing_started_at <= now\(\) - interval '5 minutes'/, "stale processing lease must be reclaimable");

const recoveryWorkflow = fs.readFileSync(path.join(root, ".github/workflows/stripe-webhook-recovery.yml"), "utf8");
assert.ok(recoveryWorkflow.includes('cron: "*/15 * * * *"'), "recovery schedule must be conservative (15 minutes)");
assert.match(recoveryWorkflow, /vars[.]STRIPE_WEBHOOK_RECOVERY_ENABLED == 'true'/, "scheduler must require explicit opt-in");
assert.match(recoveryWorkflow, /cancel-in-progress: false/, "scheduler must not cancel an in-flight recovery batch");
assert.match(recoveryWorkflow, /timeout-minutes: 3/, "scheduler job must have a bounded timeout");
assert.match(recoveryWorkflow, /agizfwkfguahrkjxedrc[.]supabase[.]co/, "scheduler must be pinned to AUTONOMIQ-TEST");
assert.match(recoveryWorkflow, /AUTONOMIQ_TEST_SERVICE_ROLE_KEY/, "scheduler must use a dedicated test service-role secret");
assert.match(recoveryWorkflow, /AUTONOMIQ_TEST_STRIPE_RECOVERY_SECRET/, "scheduler must use a dedicated test recovery secret");
assert.match(recoveryWorkflow, /--max-time 120/, "scheduler HTTP request must be bounded");
assert.doesNotMatch(recoveryWorkflow, /STRIPE_SECRET_KEY|RESEND_API_KEY/, "scheduler must not receive unrelated provider secrets");

assert.match(fs.readFileSync(path.join(root, "supabase/migrations/202612250001_stripe_webhook_candidate_listing.sql"), "utf8"), /e[.]attempt_count < 7/);
assert.match(fs.readFileSync(path.join(root, "supabase/functions/_shared/stripe_webhook_handler.ts"), "utf8"), /checkout\.session\.completed[\s\S]*?finish_stripe_webhook_event/);
