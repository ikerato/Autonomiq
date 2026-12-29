"use strict";

const assert = require("node:assert/strict");
const {
  parseSingleFileUnifiedDiff,
  validateDevelopmentChangeProposal,
} = require("../scripts/development-agent/proposal_contract.cjs");

const baseSha = "a".repeat(40);
const blobSha = "b".repeat(40);
const task = {
  id: "DEVAGENT-TEST",
  status: "pending",
  allowedPaths: ["scripts/development-agent/", "docs/"],
};
const diff = [
  "diff --git a/scripts/development-agent/example.cjs b/scripts/development-agent/example.cjs",
  "index 1111111..2222222 100644",
  "--- a/scripts/development-agent/example.cjs",
  "+++ b/scripts/development-agent/example.cjs",
  "@@ -1,2 +1,2 @@",
  " const value = 1;",
  "-module.exports = value;",
  "+module.exports = value + 1;",
].join("\n");
const proposal = {
  version: 1,
  proposalId: "PROP-AGENT-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  taskId: task.id,
  summary: "Add one isolated development-agent example change.",
  path: "scripts/development-agent/example.cjs",
  baseBlobSha: blobSha,
  unifiedDiff: diff,
};

const parsed = parseSingleFileUnifiedDiff(diff);
assert.equal(parsed.valid, true);
assert.equal(parsed.path, proposal.path);
assert.equal(parsed.hunkCount, 1);

const accepted = validateDevelopmentChangeProposal(proposal, {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  task,
});
assert.equal(accepted.accepted, true);
assert.equal(accepted.executable, false);
assert.equal(accepted.approvalRequired, true);
assert.equal(accepted.sideEffectsPerformed, false);

const rejects = [
  [{ ...proposal, branch: "main" }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, baseSha: "c".repeat(40) }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, path: "supabase/config.toml" }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, path: "docs/example.md", unifiedDiff: diff }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, extra: true }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, unifiedDiff: diff + "\n\ndiff --git a/docs/x.md b/docs/x.md" }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal, unifiedDiff: diff.replace("@@ -1,2 +1,2 @@", "@@ -1,9 +1,2 @@") }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task }],
  [{ ...proposal }, { repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", baseSha, task: { ...task, status: "blocked" } }],
];
for (const [candidate, context] of rejects) {
  const result = validateDevelopmentChangeProposal(candidate, context);
  assert.equal(result.accepted, false);
  assert.equal(result.executable, false);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.sideEffectsPerformed, false);
}

const protectedHostModuleProposal = validateDevelopmentChangeProposal({
  ...proposal,
  path: ".github/agent-runner/sandbox_host_observation.cjs",
  unifiedDiff: diff.replaceAll("scripts/development-agent/example.cjs", ".github/agent-runner/sandbox_host_observation.cjs"),
}, {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  task,
});
assert.equal(protectedHostModuleProposal.accepted, false,
  "worker proposal allowlists must not permit changes to the host trust root");

assert.equal(parseSingleFileUnifiedDiff(diff.replaceAll("scripts/development-agent/example.cjs", "../.env")).valid, false);
assert.equal(parseSingleFileUnifiedDiff(diff.replace("index 1111111..2222222 100644", "new file mode 100755")).valid, false);
assert.equal(parseSingleFileUnifiedDiff(diff.replace(" const value = 1;", "?const value = 1;")).valid, false);

console.log("Development agent proposal contract passed");
