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

assert.match(html, /id="detailPreview"/);
assert.match(html, /id="detailHashes"/);
assert.match(html, /el\('detailPreview'\)\.textContent=p\.preview\?\.content/);
assert.match(html, /p\.recordSha256/);
assert.match(html, /p\.diffSha256/);
assert.match(html, /p\.baseBlobSha/);
assert.match(html, /p\.proposedBlobSha/);
assert.match(html, /line\.textContent=label\+': '\+String\(value\?\?'unavailable'\)/);
assert.doesNotMatch(html, /action:'issue'|action:'consume'|SUPABASE_SERVICE_ROLE_KEY|PLATFORM_APPROVAL_SIGNING_KEY/);

assert.match(html, /id="ciTitle"/);
assert.match(html, /id="refreshCi"/);
assert.match(html, /functions\\.invoke\\('platform-owner-approval'/);
assert.match(html, /invoke\\(\\{action:'ci'\\}\\)/);
assert.match(html, /data\\.executionAllowed!==false/);
assert.match(html, /data\\.sideEffectsPerformed!==false/);
assert.match(html, /line\\.append\\(link\\)/);
assert.match(html, /link\\.textContent=/);
assert.match(html, /meta\\.textContent=String\\(run\\.headSha\\)/);
assert.match(html, /data\\.ci\\.source\\.fetchedAt/);
assert.match(html, /data\\.ci\\.source\\.staleAfterSeconds/);
assert.doesNotMatch(html, /action:'issue'|action:'consume'|SUPABASE_SERVICE_ROLE_KEY|PLATFORM_APPROVAL_SIGNING_KEY/);

for (const language of ["es", "en", "fr", "it", "de"]) {
  assert.match(html, new RegExp(language + ":\\{"));
}
console.log("Owner Control Plane read-only UI contract passed");
