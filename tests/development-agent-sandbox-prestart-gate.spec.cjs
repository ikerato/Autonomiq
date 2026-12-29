"use strict";

const assert = require("node:assert/strict");
const { validateSandboxPreStart } = require("../scripts/development-agent/sandbox_prestart_gate.cjs");

const expected = {
  containerId: "a".repeat(64),
  imageId: "sha256:" + "b".repeat(64),
  user: "1000:1000",
  workspacePath: "/tmp/autonomiq-workspace",
  command: ["node", "-e", "console.log('sandbox')"],
};
const fixture = {
  Id: expected.containerId,
  Image: expected.imageId,
  Config: { Image: expected.imageId, User: expected.user, Cmd: expected.command, Env: ["PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "HOME=/tmp"] },
  HostConfig: {
    NetworkMode: "none", ReadonlyRootfs: true, Privileged: false,
    CapDrop: ["ALL"], SecurityOpt: ["no-new-privileges"], PidsLimit: 64,
    Memory: 268435456, NanoCpus: 1000000000,
    Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16m" },
    PidMode: "", IpcMode: "private", CgroupnsMode: "private", Devices: [], Binds: [],
  },
  Mounts: [{ Type: "bind", Source: expected.workspacePath, Destination: "/workspace", RW: true }],
  State: { Status: "created", Running: false },
};

const accepted = validateSandboxPreStart([fixture], expected);
assert.equal(accepted.accepted, true);
assert.match(accepted.inspectionSha256, /^[a-f0-9]{64}$/);
assert.equal(accepted.attestation.trustLevel, "host_observed_unverified");
assert.equal(accepted.attestation.executionAllowed, false);

const rejects = [
  [{ ...fixture, State: { Status: "running", Running: true } }, "docker_container_not_created"],
  [{ ...fixture, HostConfig: { ...fixture.HostConfig, NetworkMode: "bridge" } }, "docker_network_not_disabled"],
  [{ ...fixture, HostConfig: { ...fixture.HostConfig, ReadonlyRootfs: false } }, "docker_rootfs_not_readonly"],
  [{ ...fixture, Config: { ...fixture.Config, Env: [...fixture.Config.Env, "GITHUB_TOKEN=leak"] } }, "docker_credential_environment_detected"],
  [{ ...fixture, Mounts: [{ ...fixture.Mounts[0], Source: "/unexpected" }] }, "docker_workspace_mount_mismatch"],
  [{ ...fixture, HostConfig: { ...fixture.HostConfig, Privileged: true } }, "docker_privileged_mode_forbidden"],
];
for (const [candidate, expectedError] of rejects) {
  const result = validateSandboxPreStart([candidate], expected);
  assert.equal(result.accepted, false);
  assert.ok(result.errors.includes(expectedError));
  assert.equal(result.inspectionSha256, null);
}
assert.equal(validateSandboxPreStart([], expected).accepted, false);
console.log("Sandbox pre-start inspection gate contract passed");
