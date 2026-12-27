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
  'id="appointmentDuration"',
  'id="googleCalendarSyncAppointment"',
  'const GOOGLE_CALENDAR_SYNC_UI_ENABLED = false;',
  'syncButton.disabled = !GOOGLE_CALENDAR_SYNC_UI_ENABLED'
]) {
  if (!source.includes(item)) throw new Error('Missing gated Google Calendar UI requirement: ' + item);
}
for (const key of ['googleCalendarSettingsTitle','googleCalendarSettingsSubtitle','googleCalendarUnavailable','googleCalendarConnect','googleCalendarDisconnect','googleCalendarSafetyHelp','appointmentDurationLabel','appointmentDurationPrefix','googleCalendarSyncAppointment','googleCalendarSyncing','googleCalendarSyncSucceeded','googleCalendarSyncFailed']) {
  const count = (source.match(new RegExp('\\b' + key + '\\s*:', 'g')) || []).length;
  if (count !== 5) throw new Error('Expected five localized Google Calendar strings for ' + key + ', found ' + count);
}
console.log('PASS: Google Calendar Settings UI is localized and fail-closed.');
