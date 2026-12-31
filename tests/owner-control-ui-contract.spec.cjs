"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "owner-control.html"), "utf8");
const appHtml = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
assert.match(html, /createClient\('https:\/\/agizfwkfguahrkjxedrc\.supabase\.co','sb_publishable_/);
assert.match(html, /functions\.invoke\('platform-owner-approval'/);
assert.match(html, /invoke\(\{action:'list'\}\)/);
assert.match(html, /invoke\(\{action:'inspect',reviewId\}\)/);
assert.ok(html.includes('id="decisionControls"'));
assert.ok(html.includes('id="decisionReason"'));
assert.ok(html.includes("invoke({action,reviewId:activeReviewId,reason})"));
assert.ok(html.includes("submitDecision('reject')"));
assert.ok(html.includes("submitDecision('withdraw')"));
assert.ok(html.includes("data.decisionRecorded!==true"));
assert.ok(html.includes("p.status==='awaiting_owner_review'&&!p.decision"));
assert.ok(html.includes("window.confirm(tr('decisionConfirm'))"));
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

assert.ok(html.includes('id="ciTitle"'));
assert.ok(html.includes('id="tasksTitle"'));
assert.ok(html.includes('id="auditTitle"'));
assert.ok(html.includes('id="agentTitle"'));
assert.ok(html.includes('id="roadmapTitle"'));
assert.ok(html.includes('name="robots" content="noindex,nofollow"'));
assert.doesNotMatch(appHtml, /owner-control\.html/i);
assert.ok(html.includes("let lang='es',session=null,ownerVerified=false,activeReviewId=null"));
assert.ok(html.includes("setPrivilegedControls(false)"));
assert.ok(html.includes("await refresh();return ownerVerified"));
assert.ok(html.includes("ownerVerified=true;setStatus('ownerVerified');setPrivilegedControls(true)"));
assert.ok(html.includes("function handleOwnerAccessError(error)"), "secondary owner-console requests must share an authorization-failure handler");
assert.match(html, /status!==401&&status!==403&&status!==503/);
assert.match(html, /ownerVerified=false;setPrivilegedControls\(false\)/);
assert.match(html, /status===401\?'signedOut':status===403\?'denied':'unavailable'/);
for (const statusBlock of ["ciStatus", "tasksStatus", "auditStatus", "agentStatus", "roadmapStatus", "detailMeta"]) {
  const marker = statusBlock === "detailMeta" ? "}catch(error){handleOwnerAccessError(error);" : "catch(error){handleOwnerAccessError(error);el(\'" + statusBlock + "\').textContent";
  assert.ok(html.includes(marker), "authorization failures must revoke privileged UI state in " + statusBlock);
}
assert.equal((html.match(/handleOwnerAccessError\(error\)/g) || []).length, 8,
  "the helper must be called from all read-model and decision catches plus its declaration");

assert.ok(html.includes('id="refreshRoadmap"'));
assert.ok(html.includes("invoke({action:'roadmap'})"));
assert.ok(html.includes("data.roadmap.currentVerifiedState"));
assert.ok(html.includes("phase.progressNote"));
assert.ok(html.includes("data.roadmap.source.fetchedAt"));

assert.ok(html.includes('id="refreshAgent"'));
assert.ok(html.includes("invoke({action:'agent'})"));
assert.ok(html.includes("data.agent.configurationDrift"));
assert.ok(html.includes("controls.modelCallsAllowed"));
assert.ok(html.includes("data.agent.sources[0]?.fetchedAt"));

assert.ok(html.includes('id="refreshAudit"'));
assert.ok(html.includes("invoke({action:'audit'})"));
assert.ok(html.includes("title.textContent=String(event.type)"));
assert.ok(html.includes("data.audit.sources[0]?.fetchedAt"));

assert.ok(html.includes('id="tasksScope"'));
assert.ok(html.includes("repository_task_plan_configuration_only"));
assert.ok(html.includes('id="refreshTasks"'));
assert.ok(html.includes("invoke({action:'tasks'})"));
assert.ok(html.includes("title.textContent=String(task.id)"));
assert.ok(html.includes("data.taskPlan.source.fetchedAt"));
assert.ok(html.includes("data.taskPlan.source.staleAfterSeconds"));

assert.ok(html.includes('id="refreshCi"'));
assert.ok(html.includes("invoke({action:'ci'})"));
assert.ok(html.includes("data.executionAllowed!==false"));
assert.ok(html.includes("data.sideEffectsPerformed!==false"));
assert.ok(html.includes("link.textContent="));
assert.ok(html.includes("meta.textContent=String(run.headSha)"));
assert.ok(html.includes("data.ci.source.fetchedAt"));
assert.ok(html.includes("data.ci.source.staleAfterSeconds"));
assert.doesNotMatch(html, /action:'issue'|action:'consume'|SUPABASE_SERVICE_ROLE_KEY|PLATFORM_APPROVAL_SIGNING_KEY/);

for (const language of ["es", "en", "fr", "it", "de"]) {
  assert.match(html, new RegExp(language + ":\\{"));
}
console.log("Owner Control Plane proposal review and terminal-decision UI contract passed");
