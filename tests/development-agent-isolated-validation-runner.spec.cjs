"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  BRANCH, IMAGE, PROFILE, REPOSITORY, buildDockerArgs, validateRunContext,
} = require("../scripts/development-agent/isolated_validation_runner.cjs");
const { PROFILES } = require("../scripts/development-agent/sandbox_validation_entrypoint.cjs");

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

assert.equal(PROFILES[PROFILE].length, 18);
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
assert.ok(!joined.includes("docker.sock"));
assert.ok(!joined.includes("TOKEN") && !joined.includes("SECRET") && !joined.includes("API_KEY"));
assert.ok(!joined.includes("git push") && !joined.includes("git commit"));
assert.throws(() => buildDockerArgs({
  imageId: "latest", checkoutPath: "/tmp/repo", cidFile: "/tmp/x", uid: 1001, gid: 1001,
}), /sandbox_image_id_invalid/);

assert.equal(IMAGE.includes("@sha256:"), true);
console.log("Isolated validation runner contract passed");
