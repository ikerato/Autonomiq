"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { cleanupContainer } = require("../scripts/development-agent/isolated_validation_runner.cjs");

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

  const invalidFile = path.join(root, "invalid.cid");
  fs.writeFileSync(invalidFile, "not-a-container-id");
  assert.throws(() => cleanupContainer(invalidFile, () => ({ status: 0, stdout: "", stderr: "" })),
    /sandbox_container_id_invalid/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
console.log("Sandbox cleanup independently verifies Docker absence and cidfile removal");
