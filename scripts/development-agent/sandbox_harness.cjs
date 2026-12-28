"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const IMAGE = "node:22-bookworm-slim";
const hostUid = typeof process.getuid === "function" ? process.getuid() : 10001;
const hostGid = typeof process.getgid === "function" ? process.getgid() : 10001;
if (hostUid === 0) throw new Error("Sandbox harness must not run as root");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-sandbox-harness-"));
const workspace = path.join(root, "workspace");
fs.mkdirSync(workspace);
const marker = path.join(workspace, "sandbox-marker.txt");
const probe = [
  "const fs = require('node:fs');",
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
  "console.log(JSON.stringify({uid: process.getuid(), workspaceWrite: true, rootfsWriteDenied: true, dockerSocketAbsent: true, secretMountAbsent: true, capabilitiesDropped: true, noNewPrivileges: true, credentialEnvAbsent: true}));"
].join("\n");

function run(args, options = {}) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 120000, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`docker ${args[0]} failed (exit ${result.status}): ${(result.stderr || result.stdout || "").slice(-3000)}`);
  }
  return result.stdout.trim();
}

try {
  run(["pull", IMAGE]);
  const imageId = run(["image", "inspect", "--format", "{{.Id}}", IMAGE]);
  assert.match(imageId, /^sha256:[a-f0-9]{64}$/);

  const args = [
    "run", "--rm",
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
  const output = run(args);
  assert.match(output, /"workspaceWrite":true/);
  assert.match(output, /"rootfsWriteDenied":true/);
  assert.match(output, /"dockerSocketAbsent":true/);
  assert.match(output, /"secretMountAbsent":true/);
  assert.match(output, /"capabilitiesDropped":true/);
  assert.match(output, /"noNewPrivileges":true/);
  assert.match(output, /"credentialEnvAbsent":true/);
  assert.equal(fs.readFileSync(marker, "utf8"), "workspace-write-ok");

  const inspect = run(["image", "inspect", "--format", "{{.Id}}", imageId]);
  assert.equal(inspect, imageId);
  console.log(`Development agent disposable sandbox runtime contract passed (image ${imageId})`);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
