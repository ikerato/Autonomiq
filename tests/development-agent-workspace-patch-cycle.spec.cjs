"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { runProposalWorkspaceCycle } = require("../scripts/development-agent/workspace_patch_cycle.cjs");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { DEFAULT_SINGLE_WORKER_POLICY_INPUT } = require("../scripts/development-agent/single_worker_execution_policy.cjs");

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0) throw new Error("git fixture command failed");
  return String(result.stdout ?? "").trim();
}
function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-agent-cycle-fixture-"));
  fs.mkdirSync(path.join(root, "docs"));
  fs.writeFileSync(path.join(root, "docs", "README.md"), "alpha\nbeta\n");
  git(root, ["init"]);
  git(root, ["checkout", "-b", "feature/auth-recovery-test"]);
  git(root, ["config", "user.email", "cycle-test@example.invalid"]);
  git(root, ["config", "user.name", "AUTONOMIQ Cycle Test"]);
  git(root, ["add", "."]);
  git(root, ["commit", "--quiet", "-m", "synthetic cycle source"]);
  return { root, sha: git(root, ["rev-parse", "HEAD"]) };
}
function proposalFor(sha) {
  const content = "alpha\nbeta\n";
  const targetPath = "docs/README.md";
  return {
    version: 1, proposalId: "PROP-CYCLE-001", repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test", baseSha: sha, taskId: "DEVAGENT-CYCLE-001",
    summary: "Change one documentation line and validate in Docker.",
    path: targetPath, baseBlobSha: gitBlobSha1(content),
    unifiedDiff: [
      "diff --git a/" + targetPath + " b/" + targetPath,
      "--- a/" + targetPath, "+++ b/" + targetPath, "@@ -1,2 +1,2 @@",
      " alpha", "-beta", "+beta changed",
    ].join("\n"),
  };
}
const task = { id: "DEVAGENT-CYCLE-001", status: "pending", allowedPaths: ["docs/"] };

const fixture = makeRepo();
try {
  const sourceBefore = fs.readFileSync(path.join(fixture.root, "docs", "README.md"), "utf8");
  const multiWorkerBlocked = runProposalWorkspaceCycle({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: fixture.sha, repositoryRoot: fixture.root, task, proposal: proposalFor(fixture.sha),
  }, {
    workerPolicyInput: {
      ...DEFAULT_SINGLE_WORKER_POLICY_INPUT,
      requestedAgents: 2,
      maxConcurrentModelCalls: 2,
    },
  });
  assert.equal(multiWorkerBlocked.success, false);
  assert.equal(multiWorkerBlocked.state, "blocked");
  assert.equal(multiWorkerBlocked.patch, null, "invalid worker policy must block before creating a workspace");
  assert.ok(multiWorkerBlocked.errors.includes("single_agent_required"));
  assert.ok(multiWorkerBlocked.errors.includes("single_concurrent_model_call_required"));
  assert.equal(multiWorkerBlocked.executionAllowed, false);
  assert.equal(fs.readFileSync(path.join(fixture.root, "docs", "README.md"), "utf8"), sourceBefore);

  let validationInput;
  let validationRoot;
  const result = runProposalWorkspaceCycle({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: fixture.sha, repositoryRoot: fixture.root, task, proposal: proposalFor(fixture.sha),
  }, {
    runValidation: (context) => {
      validationInput = context;
      validationRoot = context.repositoryRoot;
      assert.equal(context.enabled, true);
      assert.equal(context.repository, "ikerato/Autonomiq");
      assert.equal(context.branch, "feature/auth-recovery-test");
      assert.match(context.commitSha, /^[a-f0-9]{40}$/);
      assert.notEqual(context.commitSha, fixture.sha, "validation commit must be temporary");
      assert.equal(git(context.repositoryRoot, ["remote"]), "");
      assert.equal(fs.readFileSync(path.join(context.repositoryRoot, "docs", "README.md"), "utf8"),
        "alpha\nbeta changed\n");
      return {
        success: true, state: "validated", profile: "node-contract-only",
        commitSha: context.commitSha, testCount: 33, passedCount: 33,
        hostAttestation: { verified: true, source: "docker_inspect_host" },
      };
    },
  });
  assert.equal(result.success, true, JSON.stringify(result));
  assert.equal(result.state, "validated");
  assert.equal(result.singleWorkerPolicy.state, "preview_only");
  assert.equal(result.singleWorkerPolicy.requestedAgents, 1);
  assert.equal(result.singleWorkerPolicy.maxConcurrentModelCalls, 1);
  assert.equal(result.singleWorkerPolicy.modelCallsAllowed, false);
  assert.equal(result.proposalAccepted, true);
  assert.equal(result.validation.success, true);
  assert.equal(result.validation.testCount, 33);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.workspaceFilesWritten, 1);
  assert.equal(result.repositoryFilesWritten, 0);
  assert.equal(result.temporaryValidationCommitCreated, true);
  assert.equal(result.repositoryCommitsCreated, false);
  assert.equal(result.pushPerformed, false);
  assert.equal(result.networkPerformed, false);
  assert.equal(result.testsRun, true);
  assert.equal(result.sideEffectsPerformed, false);
  assert.equal(result.workspaceCleanup, true);
  assert.equal(result.validationCheckoutCleanup, true);
  assert.equal(fs.existsSync(validationRoot), false);
  assert.equal(fs.readFileSync(path.join(fixture.root, "docs", "README.md"), "utf8"), sourceBefore);

  let failedValidationRoot;
  const failed = runProposalWorkspaceCycle({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    baseSha: fixture.sha, repositoryRoot: fixture.root, task, proposal: proposalFor(fixture.sha),
  }, {
    runValidation: (context) => {
      failedValidationRoot = context.repositoryRoot;
      return { success: false, state: "failed", errors: ["synthetic_test_failure"] };
    },
  });
  assert.equal(failed.success, false);
  assert.equal(failed.state, "failed");
  assert.equal(failed.executionAllowed, false);
  assert.equal(failed.workspaceCleanup, true);
  assert.equal(failed.validationCheckoutCleanup, true);
  assert.equal(fs.existsSync(failedValidationRoot), false);

  const invalid = runProposalWorkspaceCycle({
    repository: "ikerato/Autonomiq", branch: "main",
    baseSha: fixture.sha, repositoryRoot: fixture.root, task, proposal: proposalFor(fixture.sha),
  });
  assert.equal(invalid.success, false);
  assert.equal(invalid.state, "blocked");
  assert.equal(invalid.executionAllowed, false);
  console.log("Development agent proposal workspace cycle contract passed");
} finally {
  fs.rmSync(fixture.root, { recursive: true, force: true });
}
