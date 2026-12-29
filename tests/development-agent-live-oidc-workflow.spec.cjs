"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");

const workflow = fs.readFileSync(".github/workflows/autonomiq-development-agent.yml", "utf8");
const verifier = fs.readFileSync(".github/agent-runner/verify-live-oidc.ts", "utf8");
const roadmap = JSON.parse(fs.readFileSync(".github/autonomiq-development-roadmap.json", "utf8"));
const playbook = fs.readFileSync("docs/DEVELOPMENT_AGENT_EXECUTION_PLAYBOOK.md", "utf8");

assert.match(workflow, /workflow_dispatch:/);
assert.match(workflow, /contents:\s*read/);
assert.match(workflow, /id-token:\s*write/);
assert.doesNotMatch(workflow, /contents:\s*write|pull-requests:\s*write|deployments:\s*write|secrets:/);
assert.match(workflow, /github\.ref == 'refs\/heads\/feature\/auth-recovery-test'/);
assert.match(workflow, /persist-credentials:\s*false/);
assert.match(workflow, /verify-live-oidc\.ts/);
assert.match(verifier, /verifyGitHubActionsOidcToken/);
assert.match(verifier, /tokenPrinted:\s*false/);
assert.match(verifier, /tokenPersisted:\s*false/);
assert.doesNotMatch(verifier, /console\.log\(payload\.value|Deno\.writeTextFile|SUPABASE_SERVICE_ROLE_KEY/);
assert.equal(roadmap.workingBranch, "feature/auth-recovery-test");
assert.equal(roadmap.productionBranch, "main");
assert.equal(roadmap.globalRules.initialBudgetEur, 0);
assert.equal(roadmap.globalRules.noProductionChangesWithoutOwnerApproval, true);
assert.equal(roadmap.globalRules.noPaidServicesWithoutOwnerApproval, true);
assert.equal(roadmap.selectionPolicy.oneTaskPerRun, true);
assert.ok(roadmap.phases.some((phase) => phase.id === "OCP-01"));
assert.ok(roadmap.phases.some((phase) => phase.id === "QA-01"));
assert.match(playbook, /Fuentes canónicas y precedencia/);
assert.match(playbook, /Owner Control Plane/);
assert.match(playbook, /Siempre requiere autorización explícita/);
console.log("Development agent live OIDC workflow and full roadmap contract passed");
