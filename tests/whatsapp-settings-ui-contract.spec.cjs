const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const migration = fs.readFileSync(path.join(process.cwd(), 'supabase/migrations/202612260007_whatsapp_inbound_worker_queue.sql'), 'utf8');
const tests = fs.readFileSync(path.join(process.cwd(), 'supabase/tests/whatsapp_inbound_worker_queue.test.sql'), 'utf8');
for (const item of ['id="whatsappSettingsCard"', "supabase.rpc('list_whatsapp_business_numbers_for_owner'", "supabase.rpc('set_whatsapp_inbound_processing_enabled'", 'window.confirm(tr(key, fallback))', 'whatsappGlobalGateHelp']) {
  if (!source.includes(item)) throw new Error('Missing WhatsApp owner-control UI requirement: ' + item);
}
for (const item of ['create or replace function public.list_whatsapp_business_numbers_for_owner(', 'c.owner_id = auth.uid()', 'grant execute on function public.list_whatsapp_business_numbers_for_owner(uuid) to authenticated', 'create or replace function public.set_whatsapp_inbound_processing_enabled(']) {
  if (!migration.includes(item)) throw new Error('Missing owner-scoped WhatsApp RPC: ' + item);
}
for (const item of ['owner can list only the WhatsApp numbers for their company', 'owner listing exposes the per-number approval state', 'owner listing returns non-negative aggregate counts without message contents']) {
  if (!tests.includes(item)) throw new Error('Missing WhatsApp owner-control database test: ' + item);
}
if (/\.from\(['"]whatsapp_(business_numbers|webhook_events|inbound_requests)['"]\)/.test(source)) throw new Error('Browser UI must not query server-only WhatsApp tables directly.');
console.log('PASS: WhatsApp owner-control UI, owner-scoped RPC, and database test contracts.');

for (const item of [
  'const WHATSAPP_META_SUBSCRIPTION_UI_ENABLED = false;',
  "supabase.functions.invoke('whatsapp-meta-waba-subscription'",
  'confirm_subscription: true',
  'window.confirm(tr(\'whatsappConfirmSubscribe\'',
  'subscriptionAction.disabled = !WHATSAPP_META_SUBSCRIPTION_UI_ENABLED',
  'whatsappSubscriptionUnavailable',
  'whatsappSubscriptionVerified',
  'whatsappSubscriptionFailed'
]) {
  if (!source.includes(item)) throw new Error('Missing fail-closed Meta webhook Settings integration: ' + item);
}
for (const language of ['en', 'es', 'fr', 'it', 'de']) {
  const marker = 'Object.assign(extendedInterfaceTranslations.' + language + ', {';
  const start = source.lastIndexOf(marker);
  const end = source.indexOf('});', start);
  const block = start >= 0 && end > start ? source.slice(start, end) : '';
  if (!block.includes('whatsappSubscribeWebhooks') ||
      !block.includes('whatsappConfirmSubscribe') ||
      !block.includes('whatsappSubscriptionUnavailable')) {
    throw new Error('Missing Meta webhook subscription translations for ' + language);
  }
}
