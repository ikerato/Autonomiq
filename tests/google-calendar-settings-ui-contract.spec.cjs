const fs = require('node:fs');
const source = fs.readFileSync('index.html', 'utf8');
for (const item of [
  'id="googleCalendarSettingsCard"',
  'id="googleCalendarSettingsStatus"',
  'id="connectGoogleCalendar" type="button" disabled aria-disabled="true"',
  'id="disconnectGoogleCalendar" type="button" class="secondary" disabled aria-disabled="true"',
  'const GOOGLE_CALENDAR_UI_ENABLED = false;',
  'googleCalendarUnavailable',
  'googleCalendarSafetyHelp',
  'googleCalendarSyncDirectionWarning',
  'async function handleGoogleCalendarOAuthReturn()',
  "params.getAll('google_calendar')",
  "window.history.replaceState({}, document.title, cleanedUrl)",
  "verifiedStatus === 'connected'",
  "if (!await handleGoogleCalendarOAuthReturn()) await loadGoogleCalendarStatus()",
  "supabase.functions.invoke('google-calendar-oauth'",
  "supabase.functions.invoke('google-calendar-disconnect'",
  "authorizationUrl.origin !== 'https://accounts.google.com'",
  "authorizationUrl.pathname !== '/o/oauth2/v2/auth'",
  "window.confirm(tr('googleCalendarDisconnectConfirm'",
  "const GOOGLE_CALENDAR_UI_ENABLED = false;",
  'id="refreshGoogleCalendarStatus"',
  'const GOOGLE_CALENDAR_STATUS_UI_ENABLED = false;',
  "'connected', 'not_connected', 'reauthorization_required', 'disconnecting'",
  "disconnecting: 'googleCalendarStatusDisconnecting'",
  "['connected', 'disconnecting'].includes(data.status)",
  "supabase.functions.invoke('google-calendar-status'",
  'id="appointmentDuration"',
  'syncButton.textContent = tr(\'googleCalendarSyncAppointment\', \'Sync with Google Calendar\')',
  'const GOOGLE_CALENDAR_SYNC_UI_ENABLED = false;',
  'syncButton.disabled = !GOOGLE_CALENDAR_SYNC_UI_ENABLED',
  "appointmentDurationControl.disabled = !GOOGLE_CALENDAR_SYNC_UI_ENABLED",
  "...(GOOGLE_CALENDAR_SYNC_UI_ENABLED ? { duration_minutes: Number($('appointmentDuration').value) } : {})"
]) {
  if (!source.includes(item)) throw new Error('Missing gated Google Calendar UI requirement: ' + item);
}
for (const key of ['googleCalendarSettingsTitle','googleCalendarSettingsSubtitle','googleCalendarUnavailable','googleCalendarConnect','googleCalendarDisconnect','googleCalendarSafetyHelp','appointmentDurationLabel','appointmentDurationPrefix','googleCalendarSyncAppointment','googleCalendarSyncing','googleCalendarSyncSucceeded','googleCalendarSyncFailed','duration30Minutes','duration45Minutes','duration60Minutes','duration90Minutes','duration120Minutes','googleCalendarRefreshStatus','googleCalendarStatusUnavailable','googleCalendarStatusLoading','googleCalendarStatusConnected','googleCalendarStatusNotConnected','googleCalendarStatusReauthorization','googleCalendarStatusDisconnecting','googleCalendarStatusFailed','googleCalendarStarting','googleCalendarConnectFailed','googleCalendarDisconnectConfirm','googleCalendarDisconnecting','googleCalendarDisconnected','googleCalendarDisconnectFailed','googleCalendarOAuthCallbackError','googleCalendarOAuthCallbackUnverified','googleCalendarOAuthCallbackVerified','googleCalendarOAuthCallbackNotConnected']) {
  const count = (source.match(new RegExp('\\b' + key + '\\s*:', 'g')) || []).length;
  if (count !== 5) throw new Error('Expected five localized Google Calendar strings for ' + key + ', found ' + count);
}
console.log('PASS: Google Calendar Settings UI is localized and fail-closed.');
