const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const workflow = fs.readFileSync(path.join(__dirname, "..", ".github/workflows/deploy-stripe-billing-test.yml"), "utf8");

assert.match(workflow, /workflow_dispatch:/, "Stripe deployment must be manual only");
assert.doesNotMatch(workflow, /^  push:/m, "Stripe deployment must not run automatically on push");
assert.match(workflow, /confirm_test_deploy:[\s\S]*?default: false/);
assert.match(workflow, /refs\/heads\/feature\/auth-recovery-test/);
assert.match(workflow, /agizfwkfguahrkjxedrc/g, "all deployment targets must be AUTONOMIQ-TEST");
assert.match(workflow, /202612220010[\s\S]*?migration list --linked/);
assert.match(workflow, /STRIPE_CHECKOUT_ENABLED=false STRIPE_PORTAL_ENABLED=false/);
assert.match(workflow, /functions deploy stripe-billing/);
assert.match(workflow, /functions deploy stripe-webhook/);
assert.match(workflow, /secrets\.SUPABASE_ACCESS_TOKEN/);
assert.doesNotMatch(workflow, /supabase db push|STRIPE_SECRET_KEY=|STRIPE_PRICE_MONTHLY=|STRIPE_PRICE_ANNUAL=/, "workflow must not apply migrations or configure Stripe credentials");
console.log("Stripe TEST deployment workflow contract passed");
