"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { runProposalWorkspaceCycle } = require("./workspace_patch_cycle.cjs");
const { gitBlobSha1 } = require("./proposal_preview.cjs");

const repositoryRoot = process.env.GITHUB_WORKSPACE;
const repository = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME;
const baseSha = process.env.GITHUB_SHA;
if (repository !== "ikerato/Autonomiq" || branch !== "feature/auth-recovery-test" ||
    typeof repositoryRoot !== "string" || !/^[a-f0-9]{40}$/.test(baseSha ?? "")) {
  throw new Error("workspace_cycle_ci_context_invalid");
}

const targetPath = "docs/DEVELOPMENT_AGENT_SANDBOX.md";
const absolutePath = path.join(repositoryRoot, targetPath);
const baseContent = fs.readFileSync(absolutePath, "utf8");
const firstLine = baseContent.split("\n")[0];
const replacementLine = firstLine + " [temporary isolated validation]";
const proposal = {
  version: 1,
  proposalId: "PROP-WORKSPACE-E2E-001",
  repository,
  branch,
  baseSha,
  taskId: "DEVAGENT-WORKSPACE-E2E-001",
  summary: "Temporarily change a documentation heading and validate it in Docker.",
  path: targetPath,
  baseBlobSha: gitBlobSha1(baseContent),
  unifiedDiff: [
    "diff --git a/" + targetPath + " b/" + targetPath,
    "--- a/" + targetPath,
    "+++ b/" + targetPath,
    "@@ -1 +1 @@",
    "-" + firstLine,
    "+" + replacementLine,
  ].join("\n"),
};
const task = {
  id: "DEVAGENT-WORKSPACE-E2E-001",
  status: "pending",
  allowedPaths: ["docs/"],
};
const result = runProposalWorkspaceCycle({
  repository, branch, baseSha, repositoryRoot, task, proposal,
});
if (!result.success) throw new Error("workspace_cycle_e2e_failed:" + JSON.stringify(result.errors));
assert.equal(result.state, "validated");
assert.equal(result.validation.success, true);
assert.equal(result.validation.profile, "node-contract-only");
assert.equal(result.validation.testCount, 33);
assert.equal(result.validation.passedCount, 33);
assert.equal(result.validation.hostAttestation?.verified, true);
assert.equal(result.executionAllowed, false);
assert.equal(result.approvalRequired, true);
assert.equal(result.repositoryFilesWritten, 0);
assert.equal(result.repositoryCommitsCreated, false);
assert.equal(result.pushPerformed, false);
assert.equal(result.networkPerformed, false);
assert.equal(result.testsRun, true);
assert.equal(result.workspaceCleanup, true);
assert.equal(result.validationCheckoutCleanup, true);
assert.equal(fs.readFileSync(absolutePath, "utf8"), baseContent);
const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repositoryRoot, encoding: "utf8" });
assert.equal(head.status, 0);
assert.equal(head.stdout.trim(), baseSha);
process.stdout.write("Isolated proposal write -> Docker read-only validation -> cleanup passed (33/33 tests).\n");
