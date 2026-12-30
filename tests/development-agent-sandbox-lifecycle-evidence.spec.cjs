"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync: realSpawnSync } = require("node:child_process");
const { buildSandboxLifecycleEvidence, canonical } = require("../scripts/development-agent/sandbox_lifecycle_evidence.cjs");
const { classifySandboxExecution, runIsolatedValidation, BRANCH, IMAGE, PROFILE, REPOSITORY } = require("../scripts/development-agent/isolated_validation_runner.cjs");
const { createGitCheckout } = require("./helpers/development-agent-git-fixture.cjs");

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

function runInterruptedSandboxScenario(startResult) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-lifecycle-interruption-"));
  const fixture = createGitCheckout(root, {});
  // The host runner invokes the Git CLI, which requires refs/heads even for this detached synthetic fixture.
  fs.mkdirSync(path.join(root, ".git", "refs", "heads"), { recursive: true });
  const containerId = "c".repeat(64);
  const imageId = "sha256:" + "d".repeat(64);
  const baseImageEnv = [
    "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    "NODE_VERSION=22.24.0",
    "YARN_VERSION=1.22.22",
  ];
  const events = [];
  let removed = false;
  let createdCheckout = null;
  let cidFile = null;
  const spawn = (command, args, options) => {
    events.push({ command, args: [...args] });
    if (command === "git") {
      if (args[0] === "init") {
        fs.mkdirSync(path.join(args[2], ".git"), { recursive: true });
        return { status: 0, stdout: "", stderr: "" };
      }
      if (args[0] === "rev-parse" && args[1] === "--show-toplevel") {
        return { status: 0, stdout: root, stderr: "" };
      }
      if (args[0] === "rev-parse" && args[1] === "HEAD") {
        return { status: 0, stdout: fixture.commitSha, stderr: "" };
      }
      if (args[0] === "-C" && args[2] === "rev-parse" && args[3] === "--verify") {
        return { status: 0, stdout: fixture.commitSha, stderr: "" };
      }
      if (args[0] === "-C" && args[2] === "remote") {
        return { status: 0, stdout: "", stderr: "" };
      }
      return { status: 0, stdout: "", stderr: "" };
    }
    if (command !== "docker") return realSpawnSync(command, args, options);
    if (args[0] === "image" && args[1] === "inspect" && args[2] === "--format" && args[3] === "{{.Id}}") {
      return { status: 0, stdout: imageId, stderr: "" };
    }
    if (args[0] === "image" && args[1] === "inspect" && args[2] === "--format" && args[3] === "{{json .RepoDigests}}") {
      return { status: 0, stdout: JSON.stringify([IMAGE]), stderr: "" };
    }
    if (args[0] === "image" && args[1] === "inspect" && args[2] === imageId) {
      return { status: 0, stdout: JSON.stringify([{ Config: { Env: baseImageEnv } }]), stderr: "" };
    }
    if (args[0] === "create") {
      const cidIndex = args.indexOf("--cidfile");
      assert.ok(cidIndex >= 0 && args[cidIndex + 1], "Docker create must receive a cidfile");
      cidFile = args[cidIndex + 1];
      const mount = args.find((value) => value.startsWith("type=bind,src="));
      assert.ok(mount, "Docker create must include the isolated checkout mount");
      createdCheckout = mount.slice("type=bind,src=".length).split(",dst=/repo,readonly")[0];
      fs.writeFileSync(cidFile, containerId + "\n", { mode: 0o600 });
      return { status: 0, stdout: containerId, stderr: "" };
    }
    if (args[0] === "inspect" && args[1] === containerId && !removed) {
      const userIndex = events.findLastIndex((event) => event.command === "docker" && event.args[0] === "create");
      const createArgs = events[userIndex].args;
      const user = createArgs[createArgs.indexOf("--user") + 1];
      const commitEnv = createArgs.find((value) => value.startsWith("AUTONOMIQ_CHECKOUT_EXPECTED_SHA="));
      const inspection = [{
        Id: containerId,
        Image: imageId,
        Config: {
          Image: imageId, User: user, WorkingDir: "/repo",
          Cmd: ["node", "scripts/development-agent/sandbox_validation_entrypoint.cjs", PROFILE],
          Env: [...baseImageEnv, "HOME=/tmp", commitEnv],
        },
        HostConfig: {
          NetworkMode: "none", ReadonlyRootfs: true, Privileged: false,
          CapDrop: ["ALL"], SecurityOpt: ["no-new-privileges"],
          PidsLimit: 64, Memory: 256 * 1024 * 1024, NanoCpus: 1_000_000_000,
          Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=32m" },
          PidMode: "", IpcMode: "private", CgroupnsMode: "private", Devices: [], Binds: [],
        },
        State: { Status: "created", Running: false },
        Mounts: [{ Type: "bind", Source: createdCheckout, Destination: "/repo", RW: false }],
      }];
      return { status: 0, stdout: JSON.stringify(inspection), stderr: "" };
    }
    if (args[0] === "start" && args[1] === "--attach" && args[2] === containerId) return startResult;
    if (args[0] === "rm" && args[1] === "--force" && args[2] === containerId) {
      removed = true;
      return { status: 0, stdout: containerId, stderr: "" };
    }
    if (args[0] === "inspect" && args[1] === containerId && removed) {
      return { status: 1, stdout: "", stderr: "Error: No such object: " + containerId };
    }
    throw new Error("unexpected_mocked_docker_command:" + args.join(" "));
  };
  try {
    const report = runIsolatedValidation({
      enabled: true, repository: REPOSITORY, branch: BRANCH,
      commitSha: fixture.commitSha, repositoryRoot: root, profile: PROFILE,
    }, { spawnSyncImpl: spawn });
    return { report, events, cidFile };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

for (const [name, startResult] of [
  ["timeout", { status: null, signal: "SIGTERM", error: { code: "ETIMEDOUT" }, stdout: "", stderr: "" }],
  ["cancellation", { status: null, signal: "SIGTERM", error: { code: "UNKNOWN" }, stdout: "", stderr: "" }],
]) {
  const interrupted = runInterruptedSandboxScenario(startResult);
  const report = interrupted.report;
  assert.equal(report.success, false, name + " must never be treated as a successful validation");
  assert.equal(report.state, "blocked", name + " must fail closed");
  assert.equal(report.executionAllowed, false);
  assert.equal(report.sideEffectsPerformed, false);
  assert.ok(report.errors.includes("sandbox_execution_interrupted"), name + " must be recorded as interrupted");
  assert.equal(report.cleanupEvidence.containerAbsent, true, name + " must force-remove the container");
  assert.equal(report.cleanupEvidence.cidFileRemoved, true, name + " must remove the cidfile");
  assert.equal(report.cleanupEvidence.workspaceRemoved, true, name + " must remove the temporary workspace");
  assert.ok(report.lifecycleEvidence, name + " lifecycle evidence unavailable: " + JSON.stringify({ errors: report.errors, cleanupEvidence: report.cleanupEvidence, evidenceError: report.lifecycleEvidenceError, skippedReason: report.lifecycleEvidenceSkippedReason }));
  assert.equal(report.lifecycleEvidence.lifecycleComplete, false, name + " without post-run inspect must remain incomplete");
  assert.equal(report.lifecycleEvidence.postRunObserved, false);
  assert.equal(report.lifecycleEvidence.postRunInspectionSha256, null);
  const startIndex = interrupted.events.findIndex((event) =>
    event.command === "docker" && event.args[0] === "start");
  const removeIndex = interrupted.events.findIndex((event) =>
    event.command === "docker" && event.args[0] === "rm" && event.args[1] === "--force");
  const absenceCheckIndex = interrupted.events.findIndex((event, index) =>
    index > removeIndex && event.command === "docker" && event.args[0] === "inspect");
  assert.ok(startIndex >= 0 && removeIndex > startIndex && absenceCheckIndex > removeIndex,
    name + " must force-remove the interrupted container and verify absence in order");
}
console.log("Sandbox timeout/cancellation cleanup ordering contract passed");

