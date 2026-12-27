const fs = require('node:fs');
const source = fs.readFileSync('index.html', 'utf8');
for (const item of [
  'id="googleCalendarRecoveryPanel"',
  'id="refreshGoogleCalendarRecovery"',
  'id="googleCalendarRecoveryMessage"',
  'id="googleCalendarRecoveryList"',
  'const GOOGLE_CALENDAR_SYNC_RECOVERY_UI_ENABLED = false;',
  'googleCalendarRecoveryRefresh.disabled = !GOOGLE_CALENDAR_SYNC_RECOVERY_UI_ENABLED',
  'async function loadGoogleCalendarRecovery()',
  "supabase.functions.invoke(\"google-calendar-sync-recovery\"",
  'body: { company_id: currentCompany.id, limit: 50 }',
  'await loadGoogleCalendarRecovery();',
  'retry.disabled = !GOOGLE_CALENDAR_SYNC_UI_ENABLED || entry.status === "reauthorization_required"',
  'await syncAppointmentToGoogle(entry.appointment_id);',
  'await loadGoogleCalendarRecovery();',
  'if (!confirm(tr("googleCalendarRecoveryRetry"',
  'No automatic retries are performed.',
  'entry.status === "reconciliation_required"'
]) {
  if (!source.includes(item)) throw new Error('Missing Google Calendar recovery UI requirement: ' + item);
}
for (const key of [
  'googleCalendarRecoveryTitle','googleCalendarRecoverySubtitle','googleCalendarRecoveryRefresh',
  'googleCalendarRecoveryLoading','googleCalendarRecoveryEmpty','googleCalendarRecoveryUnavailable',
  'googleCalendarRecoveryFailed','googleCalendarRecoveryRetry','googleCalendarRecoveryStatusStale',
  'googleCalendarRecoveryStatusError','googleCalendarRecoveryStatusReauthorization',
  'googleCalendarRecoveryStatusRequired','googleCalendarRecoveryLastSync','googleCalendarRecoveryUpdated'
]) {
  const count = (source.match(new RegExp('\\b' + key + '\\s*:', 'g')) || []).length;
  if (count !== 5) throw new Error('Expected five localized recovery strings for ' + key + ', found ' + count);
}
console.log('PASS: Google Calendar recovery UI is localized, manually operated and fail-closed.');
