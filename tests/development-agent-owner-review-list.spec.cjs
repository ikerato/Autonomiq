"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const handlerPath = path.join(__dirname, "..", "supabase/functions/_shared/owner_approval_handler.ts");
const source = fs.readFileSync(handlerPath, "utf8");

assert.match(source, /\["list", "inspect", "issue", "consume", "reject", "withdraw", "ci", "tasks", "audit", "agent", "roadmap"\]/);
assert.match(source, /\["list", "ci", "tasks", "audit", "agent", "roadmap"\]\.includes\(String\(body\.action\)\) && \(Object\.keys\(body\)\.length !== 1\)/);
assert.match(source, /eq\("role", "platform_owner"\)/);
assert.match(source, /eq\("status", "active"\)/);
assert.match(source, /\["reject", "withdraw"\]/);
assert.match(source, /decide_platform_development_proposal_review/);
assert.match(source, /\.order\("created_at", \{ ascending: false \}\)\.limit\(50\)/);
assert.match(source, /select\("review_id, task_id, repository, branch, base_sha, path, status, created_at"\)/);
assert.match(source, /platform_development_proposal_review_decisions/);
assert.match(source, /approvalIssued: false/);
assert.match(source, /executionAllowed: false/);
assert.match(source, /sideEffectsPerformed: false/);
const listStart = source.indexOf('if (body.action === "list") {');
const reviewLookup = source.indexOf('const { data: review, error: reviewError }', listStart);
assert.ok(listStart >= 0 && reviewLookup > listStart, "list action must finish before single-review lookup");
const listBlock = source.slice(listStart, reviewLookup);
assert.doesNotMatch(listBlock, /record_payload|unifiedDiff|preview/);

console.log("Owner Control Plane proposal review list contract passed");
