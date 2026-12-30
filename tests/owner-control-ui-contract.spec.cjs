"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "owner-control.html"), "utf8");
assert.match(html, /createClient\('https:\/\/agizfwkfguahrkjxedrc\.supabase\.co','sb_publishable_/);
assert.match(html, /functions\.invoke\('platform-owner-approval'/);
assert.match(html, /invoke\(\{action:'list'\}\)/);
assert.match(html, /invoke\(\{action:'inspect',reviewId\}\)/);
assert.match(html, /data\.executionAllowed!==false/);
assert.match(html, /data\.approvalIssued!==false/);
assert.match(html, /data\.sideEffectsPerformed!==false/);
assert.match(html, /p\.executionAllowed!==false/);
assert.match(html, /p\.sideEffectsPerformed!==false/);
assert.match(html, /textContent=p\.unifiedDiff/);
assert.doesNotMatch(html, /action:'issue'|action:'consume'|SUPABASE_SERVICE_ROLE_KEY|PLATFORM_APPROVAL_SIGNING_KEY/);
for (const language of ["es", "en", "fr", "it", "de"]) {
  assert.match(html, new RegExp(language + ":\\{"));
}
console.log("Owner Control Plane read-only UI contract passed");
