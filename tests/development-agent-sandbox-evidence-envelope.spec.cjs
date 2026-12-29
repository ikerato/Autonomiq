"use strict";

const assert = require("node:assert/strict");
const { buildSandboxEvidenceEnvelope, canonical } = require("../scripts/development-agent/sandbox_evidence_envelope.cjs");
const crypto = require("node:crypto");
const sha = (v) => crypto.createHash("sha256").update(v, "utf8").digest("hex");

const identity = {
  repository: "ikerato/Autonomiq",
  ref: "refs/heads/feature/auth-recovery-test",
  sha: "a".repeat(40),
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  runId: "52600000000",
  runAttempt: "1",
};
const inspection = {
  Id: "c".repeat(64),
  Image: "sha256:" + "b".repeat(64),
  Config: { Image: "sha256:" + "b".repeat(64), User: "1000:1000", Cmd: ["node", "-e", "probe"], Env: ["HOME=/tmp"] },
  HostConfig: { NetworkMode: "none", ReadonlyRootfs: true, Privileged: false, CapDrop: ["ALL"],
    SecurityOpt: ["no-new-privileges"], PidsLimit: 64, Memory: 268435456, NanoCpus: 1000000000,
    Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16m" }, Devices: [], PidMode: "", IpcMode: "private",
    CgroupnsMode: "private", Binds: [] },
  Mounts: [{ Type: "bind", Source: "/tmp/workspace", Destination: "/workspace", RW: true }],
  State: { Status: "created", Running: false },
};
const expected = { containerId: inspection.Id, imageId: inspection.Image, user: "1000:1000",
  workspacePath: "/tmp/workspace", command: ["node", "-e", "probe"] };

const envelope = buildSandboxEvidenceEnvelope({
  inspected: [inspection], expected, identity, attestationId: "SBOX-TEST-0001", inspectedAt: 1800000000000,
});
assert.deepEqual(Object.keys(envelope).sort(), [
  "version", "attestationId", "repository", "ref", "commitSha", "workflowRef", "runId", "runAttempt",
  "containerIdHash", "imageId", "inspection", "inspectionSha256", "inspectedAt",
].sort());
assert.equal(envelope.version, 1);
assert.equal(envelope.containerIdHash, sha(inspection.Id));
assert.equal(envelope.inspectionSha256, sha(canonical(inspection)));
assert.equal(envelope.repository, identity.repository);
assert.equal(envelope.commitSha, identity.sha);
assert.equal(envelope.runId, identity.runId);
assert.equal(envelope.runAttempt, 1);
assert.equal(envelope.inspection.State.Status, "created");
assert.equal(Object.hasOwn(envelope, "trustLevel"), false, "host must not self-assert authenticated trust");
assert.throws(() => buildSandboxEvidenceEnvelope({ inspected: [{ ...inspection, HostConfig: { ...inspection.HostConfig, NetworkMode: "bridge" } }], expected, identity, attestationId: "SBOX-TEST-0002", inspectedAt: 1800000000000 }), /sandbox_prestart_rejected/);
assert.throws(() => buildSandboxEvidenceEnvelope({ inspected: [inspection], expected, identity, attestationId: "bad", inspectedAt: 1800000000000 }), /sandbox_attestation_id_invalid/);
console.log("Host pre-start Docker inspection to server v1 sandbox evidence envelope contract passed.");
