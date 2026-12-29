"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const workflowPath = path.join(__dirname, "..", ".github", "workflows", "autonomiq-checks.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");

assert.match(workflow, /^permissions:\n  contents: read$/m, "workflow token must remain read-only");
assert.doesNotMatch(workflow, /contents:\s*write|pull-requests:\s*write|actions:\s*write/, "workflow must not grant write permissions");
assert.match(workflow, /oidc-identity-proof:[\s\S]*?permissions:\s*\n\s+contents: read\s*\n\s+id-token: write/, "OIDC token permission must be isolated to the optional proof job");

const checkoutBlocks = [...workflow.matchAll(/uses: actions\/checkout@v4([\s\S]*?)(?=\n      - name:|\n\s{2}[a-z0-9_-]+:|$)/g)];
assert.equal(checkoutBlocks.length, 4, "all expected checkout steps must be present");
for (const [index, match] of checkoutBlocks.entries()) {
  assert.match(match[1], /persist-credentials:\s*false/, `checkout ${index + 1} must not persist credentials`);
}

const staticStart = workflow.indexOf("  static-checks:");
const nextJob = workflow.indexOf("\n  resend-postgres-isolated:", staticStart);
assert.ok(staticStart >= 0 && nextJob > staticStart, "static-checks job must be identifiable");
const staticJob = workflow.slice(staticStart, nextJob);
assert.doesNotMatch(staticJob, /\$\{\{\s*secrets\./, "static-checks must not receive repository secrets");

const smokeStart = workflow.indexOf("  deployed-test-smoke:");
assert.ok(smokeStart > nextJob, "live TEST smoke must remain a separate job");

console.log("Development agent CI isolation and checkout credential contract passed");
