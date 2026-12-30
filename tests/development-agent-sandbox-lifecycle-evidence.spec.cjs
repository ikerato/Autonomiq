"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { buildSandboxLifecycleEvidence, canonical } = require("../scripts/development-agent/sandbox_lifecycle_evidence.cjs");
const { classifySandboxExecution } = require("../scripts/development-agent/isolated_validation_runner.cjs");

const hash = (value) => crypto.createHash("sha256").update(value, "utf8").digest("hex");
const base = {
  commitSha: "a".repeat(40),
  containerIdHash: hash("container-id"),
  preStartInspectionSha256: hash("pre-start-inspection"),
  postRunInspectionSha256: hash("post-run-inspection"),
  outcome: { state: "completed", exitCode: 0, timedOut: false, signal: null },
  cleanup: { containerAbsent: true, cidFileRemoved: true, workspaceRemoved: true },
};
const evidence = buildSandboxLifecycleEvidence(base);
assert.deepEqual(classifySandboxExecution({ status: 0, signal: null, error: null }), {
  state: "completed", exitCode: 0, timedOut: false, signal: null,
});
assert.deepEqual(classifySandboxExecution({ status: 7, signal: null, error: null }), {
  state: "failed", exitCode: 7, timedOut: false, signal: null,
});
assert.deepEqual(classifySandboxExecution({ status: null, signal: "SIGTERM", error: { code: "ETIMEDOUT" } }), {
  state: "interrupted", exitCode: null, timedOut: true, signal: "SIGTERM",
});
assert.deepEqual(classifySandboxExecution({ status: null, signal: "SIGKILL", error: { code: "UNKNOWN" } }), {
  state: "interrupted", exitCode: null, timedOut: false, signal: "SIGKILL",
});
assert.deepEqual(classifySandboxExecution({ status: null, signal: null, error: { code: "EIO" } }), {
  state: "interrupted", exitCode: null, timedOut: false, signal: null,
});
assert.equal(evidence.lifecycleComplete, true);
assert.equal(evidence.cleanup.verified, true);
assert.equal(evidence.executionAllowed, false);
assert.equal(evidence.sideEffectsPerformed, false);
assert.equal(evidence.evidenceSha256, hash(canonical({
  version: 1, commitSha: base.commitSha, containerIdHash: base.containerIdHash,
  preStartInspectionSha256: base.preStartInspectionSha256,
  postRunInspectionSha256: base.postRunInspectionSha256, postRunObserved: true,
  outcome: base.outcome, cleanup: { ...base.cleanup, verified: true },
  lifecycleComplete: true, executionAllowed: false, sideEffectsPerformed: false,
})));

const timedOut = buildSandboxLifecycleEvidence({
  ...base, postRunInspectionSha256: null,
  outcome: { state: "interrupted", exitCode: null, timedOut: true, signal: "SIGTERM" },
});
assert.equal(timedOut.lifecycleComplete, false);
assert.equal(timedOut.postRunObserved, false);
assert.equal(timedOut.cleanup.verified, true);

const cleanupFailure = buildSandboxLifecycleEvidence({
  ...base, cleanup: { ...base.cleanup, containerAbsent: false },
});
assert.equal(cleanupFailure.lifecycleComplete, false);
assert.equal(cleanupFailure.cleanup.verified, false);

for (const invalid of [
  { ...base, commitSha: "bad" },
  { ...base, preStartInspectionSha256: "bad" },
  { ...base, postRunInspectionSha256: "bad" },
  { ...base, outcome: { state: "unknown", exitCode: 0, timedOut: false, signal: null } },
  { ...base, cleanup: { containerAbsent: true, cidFileRemoved: true } },
]) assert.throws(() => buildSandboxLifecycleEvidence(invalid));

console.log("Sandbox host lifecycle evidence contract passed");
