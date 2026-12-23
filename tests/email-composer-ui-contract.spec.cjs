const fs = require('node:fs');
const assert = require('node:assert/strict');

const html = fs.readFileSync('index.html', 'utf8');
const composer = html.match(/<div class="card email-draft-card" id="emailDraftSection">([\s\S]*?)<\/div>\s*<\/section>/);
assert.ok(composer, 'Email composer should use the polished card layout.');
assert.match(composer[1], /id="emailDraftTo"[^>]*readonly/, 'Recipient must remain read-only.');
assert.match(composer[1], /id="approveAndSendEmail"[^>]*class="email-primary-button hidden"[^>]*disabled/, 'Send must remain hidden and disabled until an existing draft is loaded.');
assert.match(composer[1], /id="saveEmailDraft"[^>]*class="secondary"/, 'Save draft should be a secondary action.');

const dialog = html.match(/<dialog id="emailSendConfirmation"[\s\S]*?<\/dialog>/);
assert.ok(dialog, 'Accessible send confirmation dialog must exist.');
for (const id of ['emailConfirmationRecipient', 'emailConfirmationSubject', 'emailConfirmationBody', 'cancelEmailConfirmation', 'confirmEmailSend']) {
  assert.ok(dialog[0].includes(`id="${id}"`), `Confirmation dialog must include ${id}.`);
}
assert.match(dialog[0], /aria-labelledby="emailConfirmationTitle"/);
assert.match(dialog[0], /aria-describedby="emailConfirmationDescription"/);
assert.match(html, /function showEmailSendConfirmation\(\{ recipient, subject, text \}\)/);
assert.match(html, /applyInterfaceLanguage\(currentInterfaceLanguage\);\s*const dialog = \$\('emailSendConfirmation'\)/, 'Dialog should apply the selected locale when opened.');
assert.match(html, /const confirmed = await showEmailSendConfirmation\(\{ \.\.\.activeEmailDraftSnapshot \}\);/);
assert.match(html, /recipient !== activeEmailDraftSnapshot\.recipient/);
assert.match(html, /subject !== activeEmailDraftSnapshot\.subject/);
assert.match(html, /text !== activeEmailDraftSnapshot\.text/);
assert.match(html, /emailDraftChanged/);
assert.doesNotMatch(html, /window\.confirm\(confirmation\)/, 'Native browser confirmation must be removed.');
assert.match(html, /emailSendUnconfirmed/, 'Fail-closed uncertain delivery handling must remain.');
assert.match(html, /body: \{ action: 'approve_and_send', email_id: activeEmailDraftId \}/, 'Send must continue using the stored draft ID.');

for (const locale of ['en', 'es', 'fr', 'it', 'de']) {
  assert.match(html, new RegExp(`Object\\.assign\\(extendedInterfaceTranslations\\.${locale}, \\{ emailConfirmTitle:`), `Missing confirmation translations for ${locale}.`);
}

console.log('Email composer UI contract: passed');
