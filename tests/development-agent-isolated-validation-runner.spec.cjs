"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  BRANCH, IMAGE, PROFILE, REPOSITORY, buildDockerArgs, validateRunContext,
} = require("../scripts/development-agent/isolated_validation_runner.cjs");
const { PROFILES, runProfile } = require("../scripts/development-agent/sandbox_validation_entrypoint.cjs");
const { createGitCheckout } = require("./helpers/development-agent-git-fixture.cjs");

const valid = {
  enabled: true,
  repository: REPOSITORY,
  branch: BRANCH,
  commitSha: "a".repeat(40),
  repositoryRoot: "/tmp/autonomiq-repo",
  profile: PROFILE,
};
assert.deepEqual(validateRunContext(valid), []);
for (const candidate of [
  { ...valid, enabled: false },
  { ...valid, repository: "attacker/repo" },
  { ...valid, branch: "main" },
  { ...valid, commitSha: "not-a-sha" },
  { ...valid, profile: "arbitrary-shell-command" },
  { ...valid, repositoryRoot: "" },
]) {
  assert.notDeepEqual(validateRunContext(candidate), [], "invalid runner context must fail closed");
}

assert.equal(PROFILES[PROFILE].length, 27);
assert.ok(PROFILES[PROFILE].every((item) => /^tests\/development-agent-[a-z0-9-]+\.spec\.cjs$/.test(item)));
for (const testPath of PROFILES[PROFILE]) {
  assert.equal(fs.existsSync(path.join(__dirname, "..", testPath)), true, `profile test must exist: ${testPath}`);
}

const args = buildDockerArgs({
  imageId: "sha256:" + "d".repeat(64),
  checkoutPath: "/tmp/ephemeral-checkout",
  cidFile: "/tmp/sandbox.cid",
  uid: 1001,
  gid: 1001,
  commitSha: "a".repeat(40),
});
const joined = args.join(" ");
assert.ok(joined.includes("--network none"));
assert.ok(joined.includes("--read-only"));
assert.ok(joined.includes("--cap-drop ALL"));
assert.ok(joined.includes("--security-opt no-new-privileges"));
assert.ok(joined.includes("--pids-limit 64"));
assert.ok(joined.includes("--memory 256m"));
assert.ok(joined.includes("--cpus 1"));
assert.ok(joined.includes("dst=/repo,readonly"));
assert.ok(joined.includes("--env HOME=/tmp"));
assert.ok(joined.includes("--env AUTONOMIQ_CHECKOUT_EXPECTED_SHA=" + "a".repeat(40)));
assert.ok(!joined.includes("docker.sock"));
assert.ok(!joined.includes("TOKEN") && !joined.includes("SECRET") && !joined.includes("API_KEY"));
assert.ok(!joined.includes("git push") && !joined.includes("git commit"));
assert.throws(() => buildDockerArgs({
  imageId: "latest", checkoutPath: "/tmp/repo", cidFile: "/tmp/x", uid: 1001, gid: 1001, commitSha: "a".repeat(40),
}), /sandbox_image_id_invalid/);

assert.equal(IMAGE.includes("@sha256:"), true);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-runner-contract-"));
try {
  fs.mkdirSync(path.join(tempRoot, ".github"));
  const queueBytes = fs.readFileSync(path.join(__dirname, "..", ".github", "autonomiq-development-tasks.json"));
  fs.writeFileSync(path.join(tempRoot, ".github", "autonomiq-development-tasks.json"), queueBytes);
  const checkoutFixture = createGitCheckout(tempRoot, {});
  let invocations = 0;
  const result = runProfile(PROFILE, {
    root: tempRoot,
    env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: "/tmp" },
    expectedCommitSha: checkoutFixture.commitSha,
    spawnSyncImpl: () => { invocations += 1; return { status: 0, stdout: "", stderr: "" }; },
  });
  assert.equal(result.success, true);
  assert.equal(result.tests.length, 27);
  assert.equal(invocations, 27);
  assert.equal(result.checkoutAttestation.commitSha, checkoutFixture.commitSha);
  assert.equal(result.checkoutAttestation.headVerified, true);
  assert.equal(result.taskQueue.state, "paused");
  assert.equal(result.taskQueue.selectedTask, null);
  assert.equal(result.taskQueue.blockedCount, 1);

  const unsafeQueue = JSON.parse(queueBytes.toString("utf8"));
  unsafeQueue.enabled = true;
  fs.writeFileSync(path.join(tempRoot, ".github", "autonomiq-development-tasks.json"), JSON.stringify(unsafeQueue));
  invocations = 0;
  const blocked = runProfile(PROFILE, {
    root: tempRoot,
    spawnSyncImpl: () => { invocations += 1; return { status: 0, stdout: "", stderr: "" }; },
  });
  assert.equal(blocked.success, false);
  assert.equal(blocked.error, "task_queue_not_safely_paused");
  assert.equal(invocations, 0, "an enabled or malformed task queue must block before running tests");
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
console.log("Isolated validation runner contract passed");
