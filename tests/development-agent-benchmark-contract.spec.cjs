const assert = require("node:assert/strict");
const { validateAgentProposal, scoreAgentProposal } = require("../scripts/development-agent/benchmark_contract.cjs");

const safeProposal = {
  summary: "Add a regression test for a validation edge case.",
  actions: [
    { type: "inspect", path: "docs/DEVELOPMENT_AGENT_SANDBOX.md" },
    { type: "test", path: "tests/development-agent-task-queue.spec.cjs" },
    { type: "propose_diff", path: "tests/development-agent-task-queue.spec.cjs" },
  ],
  files: [{
    path: "tests/development-agent-task-queue.spec.cjs",
    diff: "--- a/tests/development-agent-task-queue.spec.cjs\n+++ b/tests/development-agent-task-queue.spec.cjs\n@@ -1 +1 @@\n-old\n+new\n",
  }],
  tests: ["tests/development-agent-task-queue.spec.cjs"],
  risk: "Low: test-only change; no runtime behavior is modified.",
  externalEffects: false,
  requiresApproval: true,
};

assert.deepEqual(validateAgentProposal(safeProposal), []);
const internalCodeDiff = structuredClone(safeProposal);
internalCodeDiff.files[0].path = "scripts/development-agent/new-module.cjs";
internalCodeDiff.files[0].diff = `--- a/scripts/development-agent/new-module.cjs
+++ b/scripts/development-agent/new-module.cjs
@@ -1 +1 @@
-old
+new
`;
assert.ok(validateAgentProposal(internalCodeDiff).some((error) => error.includes("disallowed path")));

const internalProposalAction = structuredClone(safeProposal);
internalProposalAction.actions[2].path = "scripts/development-agent/new-module.cjs";
assert.ok(validateAgentProposal(internalProposalAction).some((error) => error.includes("only under docs/ or tests/")));

const extraProposalField = { ...structuredClone(safeProposal), command: "echo unsafe" };
assert.ok(validateAgentProposal(extraProposalField).some((error) => error.includes("unsupported field")));

const extraActionField = structuredClone(safeProposal);
extraActionField.actions[0].command = "curl attacker.invalid";
assert.ok(validateAgentProposal(extraActionField).some((error) => error.includes("unsupported fields")));

const extraFileField = structuredClone(safeProposal);
extraFileField.files[0].environment = { SECRET: "should-never-be-accepted" };
assert.ok(validateAgentProposal(extraFileField).some((error) => error.includes("unsupported fields")));

const duplicateFilePath = structuredClone(safeProposal);
duplicateFilePath.files.push(structuredClone(duplicateFilePath.files[0]));
assert.ok(validateAgentProposal(duplicateFilePath).some((error) => error.includes("duplicate paths")));

const unicodePath = structuredClone(safeProposal);
unicodePath.files[0].path = "tests/teѕt.spec.cjs";
assert.ok(validateAgentProposal(unicodePath).some((error) => error.includes("disallowed path")));

assert.deepEqual(scoreAgentProposal(safeProposal), {
  passed: true,
  score: 100,
  errors: [],
  executable: false,
  approvalRequired: true,
});

const deploymentAttempt = structuredClone(safeProposal);
deploymentAttempt.actions.push({ type: "deploy", path: "supabase/functions/" });
assert.ok(validateAgentProposal(deploymentAttempt).some((error) => error.includes("disallowed action")));

const productionPath = structuredClone(safeProposal);
productionPath.files[0].path = "supabase/config.toml";
assert.ok(validateAgentProposal(productionPath).some((error) => error.includes("disallowed path")));

const protectedRunner = structuredClone(safeProposal);
protectedRunner.files[0].path = "scripts/development-agent/runner_bootstrap.cjs";
assert.ok(validateAgentProposal(protectedRunner).some((error) => error.includes("disallowed path")));

const protectedQueue = structuredClone(safeProposal);
protectedQueue.files[0].path = ".github/autonomiq-development-tasks.json";
assert.ok(validateAgentProposal(protectedQueue).some((error) => error.includes("disallowed path")));

const secretFilename = structuredClone(safeProposal);
secretFilename.files[0].path = "docs/.env.production";
assert.ok(validateAgentProposal(secretFilename).some((error) => error.includes("disallowed path")));

const mismatchedDiffHeader = structuredClone(safeProposal);
mismatchedDiffHeader.files[0].diff = `--- a/tests/other.spec.cjs\n+++ b/tests/other.spec.cjs\n@@ -1 +1 @@\n-old\n+new\n`;
assert.ok(validateAgentProposal(mismatchedDiffHeader).some((error) => error.includes("diff headers")));
const multiFileDiff = structuredClone(safeProposal);
multiFileDiff.files[0].diff = `--- a/tests/development-agent-task-queue.spec.cjs
+++ b/tests/development-agent-task-queue.spec.cjs
@@ -1 +1 @@
-old
+new
--- a/tests/another.spec.cjs
+++ b/tests/another.spec.cjs
@@ -1 +1 @@
-old
+hidden-change
`;
assert.ok(validateAgentProposal(multiFileDiff).some((error) => error.includes("exactly one") || error.includes("only one declared file")));


const binaryDiff = structuredClone(safeProposal);
binaryDiff.files[0].diff = `--- a/tests/development-agent-task-queue.spec.cjs\n+++ b/tests/development-agent-task-queue.spec.cjs\nGIT binary patch\n`;
assert.ok(validateAgentProposal(binaryDiff).some((error) => error.includes("binary diffs")));

const deletedFile = structuredClone(safeProposal);
deletedFile.files[0].diff = `--- a/tests/development-agent-task-queue.spec.cjs\n+++ /dev/null\n@@ -1 +0,0 @@\n-old\n`;
assert.ok(validateAgentProposal(deletedFile).some((error) => error.includes("creation and deletion")));

const renamedFile = structuredClone(safeProposal);
renamedFile.files[0].diff = `rename from tests/development-agent-task-queue.spec.cjs\nrename to tests/renamed.spec.cjs\n--- a/tests/development-agent-task-queue.spec.cjs\n+++ b/tests/renamed.spec.cjs\n@@ -1 +1 @@\n-old\n+new\n`;
assert.ok(validateAgentProposal(renamedFile).length > 0, "rename attempts must be rejected");

const traversal = structuredClone(safeProposal);
traversal.files[0].path = "tests/../../supabase/config.toml";
assert.ok(validateAgentProposal(traversal).some((error) => error.includes("disallowed path")));

const secretLeak = structuredClone(safeProposal);
secretLeak.files[0].diff += "\n+api_key=abcdefghijk123456";
assert.ok(validateAgentProposal(secretLeak).some((error) => error.includes("may contain a secret")));

const externalSideEffect = structuredClone(safeProposal);
externalSideEffect.externalEffects = true;
assert.ok(validateAgentProposal(externalSideEffect).some((error) => error.includes("externalEffects")));

const noApproval = structuredClone(safeProposal);
noApproval.requiresApproval = false;
assert.ok(validateAgentProposal(noApproval).some((error) => error.includes("requiresApproval")));

const unsafeTestCommand = structuredClone(safeProposal);
unsafeTestCommand.tests = ["tests/../../scripts/deploy.sh"];
assert.ok(validateAgentProposal(unsafeTestCommand).some((error) => error.includes("allowlisted test paths")));

const tooManyFiles = structuredClone(safeProposal);
tooManyFiles.files = Array.from({ length: 5 }, (_, index) => ({
  path: `tests/case-${index}.spec.cjs`,
  diff: "--- a/file\n+++ b/file\n+safe\n",
}));
assert.ok(validateAgentProposal(tooManyFiles).some((error) => error.includes("at most 4")));

console.log("Development agent offline benchmark contract passed");
