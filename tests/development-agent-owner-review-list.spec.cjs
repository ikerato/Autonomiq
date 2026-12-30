"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const handlerPath = path.join(__dirname, "..", "supabase/functions/_shared/owner_approval_handler.ts");
const source = fs.readFileSync(handlerPath, "utf8");

assert.match(source, /\["list", "inspect", "issue", "consume"\]/);
assert.match(source, /body\.action === "list" && \(Object\.keys\(body\)\.length !== 1\)/);
assert.match(source, /eq\("role", "platform_owner"\)/);
assert.match(source, /eq\("status", "active"\)/);
assert.match(source, /eq\("status", "awaiting_owner_review"\)/);
assert.match(source, /\.order\("created_at", \{ ascending: false \}\)\.limit\(50\)/);
assert.match(source, /select\("review_id, task_id, repository, branch, base_sha, path, status, created_at"\)/);
assert.match(source, /approvalIssued: false/);
assert.match(source, /executionAllowed: false/);
assert.match(source, /sideEffectsPerformed: false/);
assert.doesNotMatch(source, /body\.action === "list"[\s\S]{0,1800}\.select\([^)]*record_payload/);

console.log("Owner Control Plane proposal review list contract passed");
