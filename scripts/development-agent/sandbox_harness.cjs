"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const IMAGE = "node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e";
const hostUid = typeof process.getuid === "function" ? process.getuid() : 10001;
const hostGid = typeof process.getgid === "function" ? process.getgid() : 10001;
if (hostUid === 0) throw new Error("Sandbox harness must not run as root");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-sandbox-harness-"));
const workspace = path.join(root, "workspace");
fs.mkdirSync(workspace);
const checkout = path.join(root, "ephemeral-checkout");
const archive = path.join(root, "source-commit.tar");
fs.mkdirSync(checkout);
function runHost(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 30000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed: ${(result.stderr || result.stdout || "").slice(-2000)}`);
  return result.stdout.trim();
}
const sourceRoot = runHost("git", ["rev-parse", "--show-toplevel"]);
const sourceCommit = runHost("git", ["rev-parse", "HEAD"]);
assert.match(sourceCommit, /^[a-f0-9]{40}$/);
runHost("git", ["-C", sourceRoot, "archive", "--format=tar", `--output=${archive}`, sourceCommit]);
runHost("tar", ["-xf", archive, "-C", checkout]);
assert.equal(fs.existsSync(path.join(checkout, ".git")), false, "ephemeral checkout must not contain Git metadata or credentials");
breakInternalHardlinks(checkout);
assertNoSymlinksOrHardlinks(checkout);
const marker = path.join(workspace, "sandbox-marker.txt");
const containerIdFile = path.join(root, "sandbox-container.cid");
const outside = path.join(root, "outside-sentinel.txt");
fs.writeFileSync(outside, "host-sentinel");
function breakInternalHardlinks(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    const stat = fs.lstatSync(target);
    assert.equal(stat.isSymbolicLink(), false, "checkout must not contain symlinks");
    if (stat.isDirectory()) {
      breakInternalHardlinks(target);
    } else if (stat.isFile()) {
      // Re-materialize every regular file as a fresh inode. This deterministically
      // breaks all hardlink groups, including links shared by three or more paths.
      const bytes = fs.readFileSync(target);
      const replacement = `${target}.autonomiq-independent-copy`;
      fs.writeFileSync(replacement, bytes, { flag: "wx", mode: stat.mode & 0o777 });
      fs.renameSync(replacement, target);
    }
  }
}

function assertNoSymlinksOrHardlinks(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    const stat = fs.lstatSync(target);
    assert.equal(stat.isSymbolicLink(), false, "checkout must not contain symlinks");
    if (stat.isFile()) assert.equal(stat.nlink, 1, "checkout must not contain hard-linked files");
    if (stat.isDirectory()) assertNoSymlinksOrHardlinks(target);
  }
}
fs.symlinkSync(outside, path.join(workspace, "symlink-fixture"));
assert.throws(() => assertNoSymlinksOrHardlinks(workspace), /symlinks/);
fs.unlinkSync(path.join(workspace, "symlink-fixture"));
fs.linkSync(outside, path.join(workspace, "hardlink-fixture"));
assert.throws(() => assertNoSymlinksOrHardlinks(workspace), /hard-linked/);
fs.unlinkSync(path.join(workspace, "hardlink-fixture"));
assertNoSymlinksOrHardlinks(workspace);
const probe = [
  "const fs = require('node:fs');",
  "const net = require('node:net');",
  "const assert = require('node:assert/strict');",
  "assert.notEqual(process.getuid?.(), 0, 'container must not run as root');",
  "fs.writeFileSync('/workspace/sandbox-marker.txt', 'workspace-write-ok');",
  "assert.throws(() => fs.writeFileSync('/etc/autonomiq-sandbox-denied', 'no'), 'root filesystem must be read-only');",
  "assert.throws(() => fs.writeFileSync('/root/autonomiq-sandbox-denied', 'no'), 'root home must not be writable');",
  "assert.equal(fs.existsSync('/var/run/docker.sock'), false, 'Docker socket must not be mounted');",
  "assert.equal(fs.existsSync('/run/secrets'), false, 'secret mount must not exist');",
  "const status = fs.readFileSync('/proc/self/status', 'utf8');",
  "assert.match(status, /^CapEff:\\s*0+$/m, 'all Linux capabilities must be dropped');",
  "assert.match(status, /^NoNewPrivs:\\s*1$/m, 'no-new-privileges must be active');",
  "assert.equal(Object.keys(process.env).some((key) => /(TOKEN|SECRET|API_KEY|PASSWORD)/i.test(key)), false, 'no credential-like environment variables may be present');",
  "const readLimit = (name) => fs.readFileSync('/sys/fs/cgroup/' + name, 'utf8').trim();",
  "assert.equal(readLimit('memory.max'), String(256 * 1024 * 1024), 'memory cgroup limit must be 256 MiB');",
  "assert.equal(readLimit('pids.max'), '64', 'process count limit must be 64');",
  "assert.equal(readLimit('cpu.max'), '100000 100000', 'CPU quota must be limited to one core');",
  "const blocked = (host, port) => new Promise((resolve) => { const socket = net.createConnection({host, port}); const finish = (value) => { socket.destroy(); resolve(value); }; socket.setTimeout(1200, () => finish(false)); socket.once('connect', () => finish(true)); socket.once('error', () => finish(false)); });",
  "(async () => {",
  "  assert.equal(await blocked('1.1.1.1', 443), false, 'public network must be unreachable');",
  "  assert.equal(await blocked('169.254.169.254', 80), false, 'cloud metadata endpoint must be unreachable');",
  "  console.log(JSON.stringify({uid: process.getuid(), workspaceWrite: true, rootfsWriteDenied: true, dockerSocketAbsent: true, secretMountAbsent: true, capabilitiesDropped: true, noNewPrivileges: true, credentialEnvAbsent: true, resourceLimitsActive: true, publicNetworkBlocked: true, metadataBlocked: true}));",
  "})().catch((error) => { console.error(error); process.exitCode = 1; });"
].join("\n");

function run(args, options = {}) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 120000, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`docker ${args[0]} failed (exit ${result.status}): ${(result.stderr || result.stdout || "").slice(-3000)}`);
  }
  return result.stdout.trim();
}

function cleanupContainer(cidFile) {
  if (!fs.existsSync(cidFile)) return;
  const id = fs.readFileSync(cidFile, "utf8").trim();
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("Invalid Docker container ID in cidfile");
  const result = spawnSync("docker", ["rm", "--force", id], { encoding: "utf8", timeout: 30000 });
  if (result.error) throw result.error;
  if (result.status !== 0 && !/No such container/i.test(result.stderr || "")) {
    throw new Error(`Failed to remove sandbox container: ${(result.stderr || "").slice(-2000)}`);
  }
  fs.rmSync(cidFile, { force: true });
}

function assertContainerAbsent(id) {
  const result = spawnSync("docker", ["inspect", id], { encoding: "utf8", timeout: 30000 });
  assert.notEqual(result.status, 0, "sandbox container must be removed after cleanup");
}

try {
  run(["pull", IMAGE]);
  const imageId = run(["image", "inspect", "--format", "{{.Id}}", IMAGE]);
  assert.match(imageId, /^sha256:[a-f0-9]{64}$/);
  const repoDigests = run(["image", "inspect", "--format", "{{json .RepoDigests}}", imageId]);
  assert.ok(repoDigests.includes(IMAGE.split("@")[1]), "pinned upstream image digest must be present");

  const args = [
    "run", "--rm", "--cidfile", containerIdFile,
    "--network", "none",
    "--read-only",
    "--user", `${hostUid}:${hostGid}`,
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "64",
    "--memory", "256m",
    "--cpus", "1",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m",
    "--mount", `type=bind,src=${workspace},dst=/workspace`,
    "--env", "HOME=/tmp",
    imageId,
    "node", "-e", probe,
  ];
  // Simulate cancellation/failure paths and prove that the harness can forcibly remove
  // a still-running container and a container whose command exits unsuccessfully.
  const lifecycleCid = path.join(root, "lifecycle-container.cid");
  const lifecycleId = run(["run", "--detach", "--cidfile", lifecycleCid, "--network", "none", "--read-only", "--user", `${hostUid}:${hostGid}`, "--cap-drop", "ALL", "--security-opt", "no-new-privileges", imageId, "node", "-e", "setInterval(() => {}, 1000)"]);
  assert.match(lifecycleId, /^[a-f0-9]{64}$/);
  cleanupContainer(lifecycleCid);
  assertContainerAbsent(lifecycleId);

  const failedCid = path.join(root, "failed-container.cid");
  const failed = spawnSync("docker", ["run", "--cidfile", failedCid, "--network", "none", "--read-only", "--user", `${hostUid}:${hostGid}`, "--cap-drop", "ALL", "--security-opt", "no-new-privileges", imageId, "node", "-e", "process.exit(23)"], { encoding: "utf8", timeout: 30000 });
  assert.equal(failed.status, 23, "failure fixture must exit with its intentional status");
  const failedId = fs.readFileSync(failedCid, "utf8").trim();
  assert.match(failedId, /^[a-f0-9]{64}$/);
  cleanupContainer(failedCid);
  assertContainerAbsent(failedId);

  const createArgs = ["create", "--cidfile", containerIdFile, ...args.slice(args.indexOf("--network"))];
  const createdId = run(createArgs);
  assert.match(createdId, /^[a-f0-9]{64}$/, "Docker create must return a full container ID");
  const inspected = JSON.parse(run(["inspect", createdId]));
  const { validateSandboxPreStart } = require("./sandbox_prestart_gate.cjs");
  const imageArgIndex = args.lastIndexOf(imageId);
  assert.notEqual(imageArgIndex, -1, "pinned image must be present in sandbox arguments");
  const preStart = validateSandboxPreStart(inspected, {
    containerId: createdId,
    imageId,
    user: `${hostUid}:${hostGid}`,
    workspacePath: workspace,
    command: args.slice(imageArgIndex + 1),
  });
  if (!preStart.accepted) {
    throw new Error(`Sandbox pre-start inspection rejected: ${preStart.errors.join(", ")}`);
  }
  // The host has now inspected the actual Docker object while it is still created.
  // No container code runs before this gate succeeds.
  run(["start", createdId]);
  const exitCode = run(["wait", createdId]);
  if (exitCode !== "0") {
    throw new Error(`Sandbox probe exited with status ${exitCode}: ${run(["logs", createdId]).slice(-3000)}`);
  }
  const output = run(["logs", createdId]);
  assert.match(output, /"workspaceWrite":true/);
  assert.match(output, /"rootfsWriteDenied":true/);
  assert.match(output, /"dockerSocketAbsent":true/);
  assert.match(output, /"secretMountAbsent":true/);
  assert.match(output, /"capabilitiesDropped":true/);
  assert.match(output, /"noNewPrivileges":true/);
  assert.match(output, /"credentialEnvAbsent":true/);
  assert.match(output, /"resourceLimitsActive":true/);
  assert.match(output, /"publicNetworkBlocked":true/);
  assert.match(output, /"metadataBlocked":true/);
  assert.equal(fs.readFileSync(marker, "utf8"), "workspace-write-ok");
  assert.equal(fs.readFileSync(outside, "utf8"), "host-sentinel", "host-side sentinel must remain unchanged");

  const inspect = run(["image", "inspect", "--format", "{{.Id}}", imageId]);
  assert.equal(inspect, imageId);
  console.log(`Development agent disposable sandbox runtime contract passed (image ${imageId})`);
} finally {
  cleanupContainer(containerIdFile);
  fs.rmSync(root, { recursive: true, force: true });
}
