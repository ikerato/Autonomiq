const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

assert.match(html, /id="billingSettingsCard" class="card hidden"/, "billing panel must remain hidden before TEST deployment");
assert.match(html, /const BILLING_UI_ENABLED = false;/, "billing UI must stay disabled by default");
assert.match(html, /\.from\('company_billing'\)[\s\S]*?\.eq\('company_id', currentCompany\.id\)/, "billing state must be read only for the current company");
assert.match(html, /supabase\.functions\.invoke\('stripe-billing', \{ body \}\)/, "billing actions must use the server Edge Function");
assert.match(html, /destination\.hostname !== expectedHost/, "Stripe redirect host mismatch must be rejected");
assert.match(html, /window\.location\.assign\(destination\.toString\(\)\)/, "validated Stripe URL must be used for navigation");
assert.doesNotMatch(html, /billing=success[\s\S]{0,300}subscription_status\s*=\s*['"]active['"]/, "query-string return must never grant active billing state");

for (const language of ["en", "es", "fr", "it", "de"]) {
  const pattern = new RegExp(`Object\\.assign\\(extendedInterfaceTranslations\\.${language}, \\{ billingTitle:`);
  assert.match(html, pattern, `missing billing translations for ${language}`);
}
for (const key of [
  "billingTitle", "billingSubtitle", "billingUnavailable", "billingLoading",
  "billingLoadFailed", "billingNotStarted", "billingTrialing", "billingActive",
  "billingPastDue", "billingUnpaid", "billingIncomplete", "billingIncompleteExpired",
  "billingCanceled", "billingPaused", "billingUnknown", "billingAnnual", "billingMonthly",
  "billingPortalStarting", "billingCheckoutStarting", "billingRequestFailed",
  "billingInvalidDestination", "billingStartMonthly", "billingStartAnnual", "billingManage",
]) {
  assert.match(html, new RegExp(`billing${key.slice(7)}`), `missing billing UI key ${key}`);
}
console.log("Stripe billing UI contract passed");
