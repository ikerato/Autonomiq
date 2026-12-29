"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const PROFILE = "node-contract-only";
const IMAGE = "node:22-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e";
const MAX_CONTAINER_OUTPUT = 1024 * 1024;

function validateRunContext(context) {
  const errors = [];
  if (!context || typeof context !== "object" || Array.isArray(context)) return ["run_context_invalid"];
  if (context.enabled !== true) errors.push("runner_kill_switch_disabled");
  if (context.repository !== REPOSITORY) errors.push("repository_not_allowed");
  if (context.branch !== BRANCH) errors.push("branch_not_allowed");
  if (typeof context.commitSha !== "string" || !/^[a-f0-9]{40}$/.test(context.commitSha)) errors.push("commit_sha_invalid");
  if (context.profile !== PROFILE) errors.push("validation_profile_not_allowed");
  if (typeof context.repositoryRoot !== "string" || context.repositoryRoot.length === 0) errors.push("repository_root_invalid");
  return errors;
}

function buildDockerArgs({ imageId, checkoutPath, cidFile, uid, gid, commitSha }) {
  if (typeof imageId !== "string" || !/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new TypeError("sandbox_image_id_invalid");
  if (typeof checkoutPath !== "string" || typeof cidFile !== "string" ||
      typeof commitSha !== "string" || !/^[a-f0-9]{40}$/.test(commitSha) ||
      !Number.isInteger(uid) || uid <= 0 || !Number.isInteger(gid) || gid < 0) {
    throw new TypeError("sandbox_mount_or_identity_invalid");
  }
  return [
    "run", "--rm", "--cidfile", cidFile,
    "--network", "none",
    "--read-only",
    "--user", `${uid}:${gid}`,
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "64",
    "--memory", "256m",
    "--cpus", "1",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=32m",
    "--mount", `type=bind,src=${checkoutPath},dst=/repo,readonly`,
    "--workdir", "/repo",
    "--env", "HOME=/tmp",
    "--env", `AUTONOMIQ_CHECKOUT_EXPECTED_SHA=${commitSha}`,
    imageId,
    "node", "scripts/development-agent/sandbox_validation_entrypoint.cjs", PROFILE,
  ];
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: options.timeout ?? 30000,
    maxBuffer: options.maxBuffer ?? 1024 * 1024,
    windowsHide: true,
    env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
  });
  if (result.error || result.status !== 0 || result.signal) {
    throw new Error("sandbox_host_command_failed");
  }
  return String(result.stdout ?? "").trim();
}

function assertNoLinksOrHardlinks(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    const stat = fs.lstatSync(target);
    if (stat.isSymbolicLink()) throw new Error("sandbox_checkout_symlink_rejected");
    if (stat.isFile() && stat.nlink !== 1) throw new Error("sandbox_checkout_hardlink_rejected");
    if (stat.isDirectory()) assertNoLinksOrHardlinks(target);
  }
}

function cleanupContainer(cidFile) {
  if (!fs.existsSync(cidFile)) return;
  const id = fs.readFileSync(cidFile, "utf8").trim();
  if (/^[a-f0-9]{64}$/.test(id)) {
    const result = spawnSync("docker", ["rm", "--force", id], {
      encoding: "utf8", timeout: 30000, windowsHide: true,
      env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
    });
    if (result.error || (result.status !== 0 && !/No such container/i.test(result.stderr ?? ""))) {
      throw new Error("sandbox_container_cleanup_failed");
    }
  } else {
    throw new Error("sandbox_container_id_invalid");
  }
  fs.rmSync(cidFile, { force: true });
}

function runIsolatedValidation(context, dependencies = {}) {
  const errors = validateRunContext(context);
  if (errors.length) return { success: false, state: "blocked", errors, sideEffectsPerformed: false };
  const spawn = dependencies.spawnSyncImpl ?? spawnSync;
  const sourceRoot = fs.realpathSync.native(context.repositoryRoot);
  if (fs.lstatSync(sourceRoot).isSymbolicLink() || !fs.statSync(sourceRoot).isDirectory()) {
    return { success: false, state: "blocked", errors: ["repository_root_not_real_directory"], sideEffectsPerformed: false };
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-validation-run-"));
  const checkout = path.join(root, "checkout");
  const cidFile = path.join(root, "container.cid");
  fs.mkdirSync(checkout, { mode: 0o700 });
  const run = (command, args, timeout = 30000, maxBuffer = 1024 * 1024) => {
    const result = spawn(command, args, {
      cwd: sourceRoot, encoding: "utf8", timeout, maxBuffer, windowsHide: true,
      env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
    });
    if (result.error || result.status !== 0 || result.signal) throw new Error("sandbox_host_command_failed");
    return String(result.stdout ?? "").trim();
  };

  let report;
  let failureStage = "checkout_initialization";
  try {
    failureStage = "verify_source_repository";
    const gitRoot = run("git", ["rev-parse", "--show-toplevel"]);
    if (fs.realpathSync.native(gitRoot) !== sourceRoot) throw new Error("repository_root_mismatch");
    const actualSha = run("git", ["rev-parse", "HEAD"]);
    if (actualSha !== context.commitSha) throw new Error("checkout_sha_mismatch");
    const dirty = run("git", ["status", "--porcelain", "--untracked-files=all"]);
    if (dirty !== "") throw new Error("working_tree_not_clean");

    failureStage = "initialize_ephemeral_git_checkout";
    run("git", ["init", "--quiet", checkout]);
    failureStage = "disable_checkout_hooks";
    run("git", ["-C", checkout, "config", "core.hooksPath", "/dev/null"]);
    failureStage = "fetch_local_commit_objects";
    run("git", ["-C", checkout, "-c", "fetch.unpackLimit=1000000", "fetch", "--no-tags", "--no-recurse-submodules", sourceRoot, context.commitSha]);
    failureStage = "verify_fetched_commit";
    const fetchedSha = run("git", ["-C", checkout, "rev-parse", "--verify", context.commitSha + "^{commit}"]);
    if (fetchedSha !== context.commitSha) throw new Error("isolated_checkout_sha_mismatch");
    failureStage = "detach_checkout_at_verified_sha";
    run("git", ["-C", checkout, "update-ref", "--no-deref", "HEAD", fetchedSha]);
    run("git", ["-C", checkout, "reset", "--hard", fetchedSha]);
    const isolatedHead = run("git", ["-C", checkout, "rev-parse", "--verify", "HEAD^{commit}"]);
    if (isolatedHead !== context.commitSha) throw new Error("isolated_checkout_sha_mismatch");
    if (run("git", ["-C", checkout, "remote"]) !== "") throw new Error("isolated_checkout_remote_not_allowed");
    if (run("git", ["-C", checkout, "status", "--porcelain", "--untracked-files=all"]) !== "") {
      throw new Error("isolated_checkout_not_clean");
    }
    failureStage = "validate_ephemeral_checkout_files";
    assertNoLinksOrHardlinks(checkout);

    failureStage = "verify_pinned_sandbox_image";
    const imageId = run("docker", ["image", "inspect", "--format", "{{.Id}}", IMAGE]);
    if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new Error("sandbox_image_id_invalid");
    const digestText = run("docker", ["image", "inspect", "--format", "{{json .RepoDigests}}", imageId]);
    let digests;
    try { digests = JSON.parse(digestText); } catch { throw new Error("sandbox_image_digest_invalid"); }
    if (!Array.isArray(digests) || !digests.some((value) => typeof value === "string" && value.endsWith(IMAGE.split("@")[1]))) {
      throw new Error("sandbox_image_digest_mismatch");
    }

    const uid = typeof process.getuid === "function" ? process.getuid() : 0;
    const gid = typeof process.getgid === "function" ? process.getgid() : 0;
    if (uid === 0) throw new Error("sandbox_host_must_not_run_as_root");
    const args = buildDockerArgs({ imageId, checkoutPath: checkout, cidFile, uid, gid, commitSha: context.commitSha });
    failureStage = "execute_read_only_sandbox";
    const docker = spawn("docker", args, {
      cwd: sourceRoot, encoding: "utf8", timeout: 240000, maxBuffer: MAX_CONTAINER_OUTPUT,
      windowsHide: true,
      env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
    });
    const output = String(docker.stdout ?? "").trim();
    if (docker.error || docker.signal || (docker.status !== 0 && !output)) {
      throw new Error("sandbox_validation_execution_failed");
    }
    failureStage = "validate_sandbox_report";
    try { report = JSON.parse(output); } catch { throw new Error("sandbox_validation_report_invalid"); }
    if (!report || report.profile !== PROFILE || typeof report.success !== "boolean" ||
        !Array.isArray(report.tests) || report.tests.length > 30 ||
        report.tests.some((item) => !item || typeof item.test !== "string" || typeof item.passed !== "boolean") ||
        !report.checkoutAttestation || report.checkoutAttestation.commitSha !== context.commitSha ||
        report.checkoutAttestation.headVerified !== true || report.checkoutAttestation.commitObjectVerified !== true ||
        report.checkoutAttestation.treeObjectVerified !== true ||
        !report.taskQueue || report.taskQueue.state !== "paused" ||
        report.taskQueue.queueValid !== true || report.taskQueue.queueEnabled !== false ||
        report.taskQueue.selectedTask !== null || report.taskQueue.executionAllowed !== false ||
        report.taskQueue.sideEffectsPerformed !== false ||
        !Array.isArray(report.taskQueue.taskStatuses) || report.taskQueue.taskStatuses.length > 50) {
      throw new Error("sandbox_validation_report_schema_invalid");
    }
    if (docker.status !== 0 && report.success) throw new Error("sandbox_exit_status_mismatch");
    report = {
      success: report.success && docker.status === 0,
      state: report.success && docker.status === 0 ? "validated" : "failed",
      repository: REPOSITORY,
      branch: BRANCH,
      commitSha: context.commitSha,
      profile: PROFILE,
      taskQueue: report.taskQueue,
      checkoutAttestation: report.checkoutAttestation,
      tests: report.tests,
      testCount: report.testCount,
      passedCount: report.passedCount,
      executionAllowed: false,
      diffsApplied: false,
      commitsCreated: false,
      sideEffectsPerformed: false,
    };
  } catch {
    report = {
      success: false, state: "blocked", repository: REPOSITORY, branch: BRANCH,
      commitSha: context.commitSha, profile: PROFILE,
      errors: ["isolated_validation_failed", failureStage],
      executionAllowed: false, diffsApplied: false, commitsCreated: false, sideEffectsPerformed: false,
    };
  } finally {
    try { cleanupContainer(cidFile); } catch {
      report = {
        success: false, state: "blocked", repository: REPOSITORY, branch: BRANCH,
        commitSha: context.commitSha, profile: PROFILE,
        errors: ["sandbox_container_cleanup_failed"],
        executionAllowed: false, diffsApplied: false, commitsCreated: false, sideEffectsPerformed: false,
      };
    }
    fs.rmSync(root, { recursive: true, force: true });
  }
  return report;
}

if (require.main === module) {
  const report = runIsolatedValidation({
    enabled: process.env.AUTONOMIQ_VALIDATION_RUNNER_ENABLED === "true",
    repository: process.env.GITHUB_REPOSITORY ?? "",
    branch: process.env.GITHUB_REF_NAME ?? "",
    commitSha: process.env.GITHUB_SHA ?? "",
    repositoryRoot: process.env.GITHUB_WORKSPACE ?? "",
    profile: PROFILE,
  });
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  if (!report.success) process.exitCode = 1;
}

module.exports = {
  BRANCH, IMAGE, PROFILE, REPOSITORY,
  buildDockerArgs, runIsolatedValidation, validateRunContext,
};
