"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { cleanupContainer, finalizeSandboxLifecycle } = require("../scripts/development-agent/isolated_validation_runner.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-cleanup-contract-"));
try {
  const id = "c".repeat(64);
  const cidFile = path.join(root, "container.cid");
  fs.writeFileSync(cidFile, id + "\n");
  const calls = [];
  const spawn = (_command, args) => {
    calls.push(args);
    if (args[0] === "rm") return { status: 0, stdout: id, stderr: "" };
    if (args[0] === "inspect") return { status: 1, stdout: "", stderr: "Error: No such object: " + id };
    throw new Error("unexpected_cleanup_command");
  };
  const result = cleanupContainer(cidFile, spawn);
  assert.deepEqual(calls.map((args) => args[0]), ["rm", "inspect"]);
  assert.equal(result.containerAbsent, true);
  assert.equal(result.cidFileRemoved, true);
  assert.equal(result.containerIdHash.length, 64);
  assert.equal(fs.existsSync(cidFile), false);

  const stillPresentFile = path.join(root, "still-present.cid");
  fs.writeFileSync(stillPresentFile, id + "\n");
  assert.throws(() => cleanupContainer(stillPresentFile, (_command, args) => {
    if (args[0] === "rm") return { status: 0, stdout: id, stderr: "" };
    return { status: 0, stdout: "[]", stderr: "" };
  }), /sandbox_container_absence_not_verified/);
  assert.equal(fs.existsSync(stillPresentFile), true, "cidfile remains when absence cannot be verified");

  for (const interruption of [
    { timedOut: true, signal: "SIGTERM" },
    { timedOut: false, signal: "SIGKILL" },
  ]) {
    const lifecycleRoot = path.join(root, interruption.signal);
    fs.mkdirSync(lifecycleRoot);
    const lifecycleCid = path.join(lifecycleRoot, "container.cid");
    const workspace = path.join(lifecycleRoot, "workspace");
    fs.mkdirSync(workspace);
    fs.writeFileSync(lifecycleCid, id + "\\n");
    const lifecycleCalls = [];
    const finalized = finalizeSandboxLifecycle({
      cidFile: lifecycleCid,
      workspaceRoot: workspace,
      commitSha: "a".repeat(40),
      preStartInspectionSha256: crypto.createHash("sha256").update("pre-start").digest("hex"),
      postRunInspectionSha256: null,
      outcome: { state: "interrupted", exitCode: null, timedOut: interruption.timedOut, signal: interruption.signal },
      spawn: (_command, args) => {
        lifecycleCalls.push(args[0]);
        if (args[0] === "rm") return { status: 0, stdout: id, stderr: "" };
        if (args[0] === "inspect") return { status: 1, stdout: "", stderr: "Error: No such object: " + id };
        throw new Error("unexpected_lifecycle_command");
      },
    });
    assert.deepEqual(lifecycleCalls, ["rm", "inspect"], "interruption must force-remove then independently inspect");
    assert.equal(finalized.cleanupResult.containerAbsent, true);
    assert.equal(finalized.cleanupResult.cidFileRemoved, true);
    assert.equal(finalized.cleanupResult.workspaceRemoved, true);
    assert.equal(fs.existsSync(lifecycleRoot), true, "parent test directory is retained");
    assert.equal(fs.existsSync(workspace), false);
    assert.equal(finalized.lifecycleEvidence.postRunObserved, false);
    assert.equal(finalized.lifecycleEvidence.lifecycleComplete, false);
    assert.equal(finalized.lifecycleEvidence.cleanup.verified, true);
    assert.equal(finalized.lifecycleEvidence.executionAllowed, false);
  }

  const invalidFile = path.join(root, "invalid.cid");
  fs.writeFileSync(invalidFile, "not-a-container-id");
  assert.throws(() => cleanupContainer(invalidFile, () => ({ status: 0, stdout: "", stderr: "" })),
    /sandbox_container_id_invalid/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log("Sandbox cleanup independently verifies Docker absence and cidfile removal");
