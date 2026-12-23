const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const endpoint = read('supabase/functions/autonomiq-email/index.ts');
const createMigration = read('supabase/migrations/202612220001_atomic_email_drafts.sql');
const outboxMigration = read('supabase/migrations/202612210001_email_outbox.sql');
const replaceMigration = read('supabase/migrations/202612220002_replace_email_drafts.sql');
const auditMigration = read('supabase/migrations/202612230001_email_approval_audit.sql');
const insertHardening = read('supabase/migrations/202612220003_restrict_email_outbox_insert.sql');
const html = read('index.html');

// Edge Function: draft creation/retrieval is a separate authenticated action.
const draftActionStart = endpoint.indexOf('if (action === "draft")');
const sendActionStart = endpoint.indexOf('if (action === "approve_and_send")');
assert.ok(draftActionStart >= 0 && sendActionStart > draftActionStart, 'Draft action must be separate from delivery.');
const draftAction = endpoint.slice(draftActionStart, sendActionStart);
assert.match(endpoint.slice(0, draftActionStart), /supabase\.auth\.getUser\(\)/, 'The endpoint must authenticate before processing any action.');
assert.match(draftAction, /create_or_get_service_request_email_draft/);
assert.match(draftAction, /p_replace_existing: replaceExisting/);
assert.match(draftAction, /parsed\.value\.replace_existing === true/);
assert.match(draftAction, /return json\(\{ success: true, draft \}\)/);
assert.doesNotMatch(draftAction, /sendResendEmail|approve_and_claim_email/, 'Saving a draft must never invoke delivery.');

// Initial RPC: owner scope, valid linked customer, per-request transaction lock,
// and stable return of an existing draft rather than creating a duplicate.
assert.match(createMigration, /actor_id uuid := auth\.uid\(\)/);
assert.match(createMigration, /pg_advisory_xact_lock\(hashtextextended\(p_request_id::text, 0\)\)/);
assert.match(createMigration, /c\.owner_id = actor_id/);
assert.match(createMigration, /cu\.id = sr\.customer_id and cu\.company_id = sr\.company_id/);
assert.match(createMigration, /and eo\.status = 'draft'/);
assert.match(createMigration, /return query select existing_draft\.id, existing_draft\.status, existing_draft\.created_at, false/);
assert.match(createMigration, /return query select created_draft\.id, created_draft\.status, created_draft\.created_at, true/);

// Replacement: same owner scope and lock; only a still-draft row is editable.
assert.match(replaceMigration, /p_replace_existing boolean default false/);
assert.match(replaceMigration, /pg_advisory_xact_lock\(hashtextextended\(p_request_id::text, 0\)\)/);
assert.match(replaceMigration, /c\.owner_id = actor_id/);
assert.match(replaceMigration, /if p_replace_existing then/);
assert.match(replaceMigration, /and email_outbox\.status = 'draft'/);
assert.match(replaceMigration, /raise exception 'Draft is no longer editable'/);
assert.match(replaceMigration, /return query select saved_draft\.id, saved_draft\.status, saved_draft\.created_at, false/);
assert.match(insertHardening, /revoke insert on table public\.email_outbox from authenticated/i);

// Approval: claim must execute with the verified user's JWT so auth.uid()
// is available to the owner-scoped SECURITY DEFINER RPC. Service role is
// reserved for finalization and webhook reconciliation only.
const approvalStart = endpoint.indexOf('if (action === "approve_and_send")');
const approval = endpoint.slice(approvalStart);
assert.ok(approval.includes('await supabase.rpc(\n        "approve_and_claim_email"'));
assert.ok(!approval.includes('await admin.rpc(\n        "approve_and_claim_email"'));
assert.ok(approval.includes('const admin = createClient(supabaseUrl, serviceRoleKey)'));
assert.ok(approval.includes('await admin.rpc(\n        "finalize_email_send"'));
assert.ok(approval.includes('await admin.rpc("reconcile_pending_resend_events"'));
assert.ok(outboxMigration.includes('if auth.uid() is null then'));
assert.ok(outboxMigration.includes('c.owner_id = auth.uid()'));

// Append-only audit ledger is written by a privileged trigger; clients cannot forge events.
assert.match(auditMigration, /create table if not exists public\\.email_outbox_audit_events/);
assert.match(auditMigration, /after insert or update of status, delivery_status, approved_by, approved_at/);
assert.match(auditMigration, /approval_claimed/);
assert.match(auditMigration, /delivery_sent/);
assert.match(auditMigration, /revoke all on table public\\.email_outbox_audit_events from public, anon, authenticated/);
assert.match(auditMigration, /grant select on table public\\.email_outbox_audit_events to service_role/);
assert.doesNotMatch(auditMigration, /text_body|html_body|recipient_email/);

// UI: lookup is company/request scoped, existing draft is loaded, lookup errors
// fail closed, and save/replacement call only the draft action.
const lookupStart = html.indexOf(".from('email_outbox')", html.indexOf('async function openRequestDetails'));
const lookupEnd = html.indexOf("if (activeEmailDraftRequestId === request.id)", lookupStart);
assert.ok(lookupStart >= 0 && lookupEnd > lookupStart, 'Request details must perform an existing-draft lookup.');
const lookup = html.slice(lookupStart, lookupEnd);
assert.match(lookup, /\.eq\('service_request_id', request\.id\)/);
assert.match(lookup, /\.eq\('company_id', currentCompany\.id\)/);
assert.match(lookup, /\.eq\('status', 'draft'\)/);
assert.match(html, /if \(draftLookupError\)[\s\S]*?saveEmailDraft'\)\.disabled = true/);
const saveStart = html.indexOf('async function submitEmailDraft');
const saveEnd = html.indexOf("$('saveEmailDraft')?.addEventListener", saveStart);
const save = html.slice(saveStart, saveEnd);
assert.match(save, /action: 'draft'/);
assert.match(save, /replace_existing: replaceExisting/);
assert.doesNotMatch(save, /approve_and_send|sendResendEmail/, 'Draft save handler must not send email.');

console.log('Resend email draft flow static contract: passed');
