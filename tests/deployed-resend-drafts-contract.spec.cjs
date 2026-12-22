const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const testSource = fs.readFileSync(path.join(__dirname, "deployed-resend-drafts.spec.cjs"), "utf8");

assert.match(testSource, /const expectedHost = "agizfwkfguahrkjxedrc\.supabase\.co"/, "live draft integration must be pinned to AUTONOMIQ-TEST");
assert.match(testSource, /AUTONOMIQ_TEST_SUPABASE_URL/);
assert.match(testSource, /supabase\.functions\.invoke\("autonomiq-email"/);
assert.match(testSource, /action: "draft"/);
assert.doesNotMatch(testSource, /approve_and_send|sendResendEmail|RESEND_API_KEY/, "live draft persistence test must never send email");
assert.match(testSource, /from\("service_requests"\)\.delete\(\)/, "temporary service request must be deleted");
assert.match(testSource, /from\("customers"\)\.delete\(\)/, "temporary customer must be deleted");
assert.match(testSource, /Temporary request must be absent after cleanup/);
assert.match(testSource, /Temporary customer must be absent after cleanup/);
assert.match(testSource, /Deleting the request must cascade-delete its draft/);
console.log("Resend TEST-only draft integration contract passed");
