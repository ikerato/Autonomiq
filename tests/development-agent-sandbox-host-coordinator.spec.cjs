"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createSandboxPreStartEvidence } = require("../scripts/development-agent/sandbox_host_coordinator.cjs");

const identity = {
  repository: "ikerato/Autonomiq",
  ref: "refs/heads/feature/auth-recovery-test",
  sha: "a".repeat(40),
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  runId: "52600000000",
  runAttempt: "1",
};
const containerId = "c".repeat(64);
const imageId = "sha256:" + "b".repeat(64);
const inspection = {
  Id: containerId,
  Image: imageId,
  Config: { Image: imageId, User: "1000:1000", Cmd: ["node", "-e", "probe"], Env: ["HOME=/tmp"] },
  HostConfig: { NetworkMode: "none", ReadonlyRootfs: true, Privileged: false, CapDrop: ["ALL"],
    SecurityOpt: ["no-new-privileges"], PidsLimit: 64, Memory: 268435456, NanoCpus: 1000000000,
    Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16m" }, Devices: [], PidMode: "", IpcMode: "private",
    CgroupnsMode: "private", Binds: [] },
  Mounts: [{ Type: "bind", Source: "/tmp/workspace", Destination: "/workspace", RW: true }],
  State: { Status: "created", Running: false },
};
const expected = { imageId, user: "1000:1000", workspacePath: "/tmp/workspace", command: ["node", "-e", "probe"] };
const calls = [];
const spawnSyncImpl = (command, args) => {
  calls.push({ command, args });
  if (args[0] === "create") return { status: 0, stdout: containerId, stderr: "" };
  if (args[0] === "inspect") return { status: 0, stdout: JSON.stringify([inspection]), stderr: "" };
  if (args[0] === "start") throw new Error("coordinator_must_not_start_container");
  throw new Error("unexpected_docker_command");
};
const result = createSandboxPreStartEvidence({
  dockerArgs: ["create", "--network", "none", imageId, "node", "-e", "probe"],
  expected, identity, attestationId: "SBOX-COORD-0001", inspectedAt: 1800000000000, spawnSyncImpl,
});
assert.equal(result.containerId, containerId);
assert.equal(result.envelope.version, 1);
assert.equal(result.envelope.repository, identity.repository);
assert.equal(result.envelope.commitSha, identity.sha);
assert.equal(result.envelope.runId, identity.runId);
assert.equal(result.started, false);
assert.equal(result.submitted, false);
assert.equal(result.sideEffectsPerformed, false);
assert.deepEqual(calls.map(x => x.args[0]), ["create", "inspect"]);
assert.equal(calls.some(x => x.args[0] === "start"), false);
assert.equal(result.envelope.containerIdHash, crypto.createHash("sha256").update(containerId).digest("hex"), "coordinator must bind the ID returned by docker create");
assert.equal(result.envelope.inspectionSha256, crypto.createHash("sha256").update(
  require("../scripts/development-agent/sandbox_evidence_envelope.cjs").canonical(inspection), "utf8"
).digest("hex"));
assert.throws(() => createSandboxPreStartEvidence({
  dockerArgs: ["run", imageId], expected, identity, attestationId: "SBOX-COORD-0002",
  inspectedAt: 1800000000000, spawnSyncImpl,
}), /sandbox_docker_create_args_invalid/);
console.log("Host coordinator create → inspect → validate → envelope contract passed; no start or submission.");
