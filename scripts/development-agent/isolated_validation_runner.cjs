"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { validatePreStartInspection } = require("../../.github/agent-runner/sandbox_host_observation.cjs");
const { buildSandboxLifecycleEvidence, canonical } = require("./sandbox_lifecycle_evidence.cjs");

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
    "create", "--cidfile", cidFile,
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

function validateDockerInspection(inspected, expected) {
  const errors = [];
  if (!Array.isArray(inspected) || inspected.length !== 1 || !inspected[0] || typeof inspected[0] !== "object") {
    return { accepted: false, errors: ["docker_inspect_shape_invalid"], attestation: null };
  }
  const item = inspected[0];
  const config = item.Config ?? {};
  const host = item.HostConfig ?? {};
  const state = item.State ?? {};
  const mounts = Array.isArray(item.Mounts) ? item.Mounts : [];
  const env = Array.isArray(config.Env) ? config.Env : [];
  const security = Array.isArray(host.SecurityOpt) ? host.SecurityOpt : [];
  const caps = Array.isArray(host.CapDrop) ? host.CapDrop : [];
  const expectedEnv = [
    ...(Array.isArray(expected.baseImageEnv) ? expected.baseImageEnv : []),
    "HOME=/tmp",
    "AUTONOMIQ_CHECKOUT_EXPECTED_SHA=" + expected.commitSha,
  ].sort();
  const command = ["node", "scripts/development-agent/sandbox_validation_entrypoint.cjs", PROFILE];
  const mount = mounts.length === 1 ? mounts[0] : null;
  const tmpfs = host.Tmpfs ?? {};
  if (item.Id !== expected.containerId) errors.push("docker_container_id_mismatch");
  if (item.Image !== expected.imageId) errors.push("docker_container_image_mismatch");
  if (config.Image !== expected.imageId) errors.push("docker_config_image_mismatch");
  if (config.User !== expected.user) errors.push("docker_container_user_mismatch");
  if (config.WorkingDir !== "/repo") errors.push("docker_container_workdir_mismatch");
  if (JSON.stringify(config.Cmd) !== JSON.stringify(command)) errors.push("docker_container_command_mismatch");
  if (!Array.isArray(expected.baseImageEnv) || JSON.stringify([...env].sort()) !== JSON.stringify(expectedEnv)) errors.push("docker_container_environment_mismatch");
  if (host.NetworkMode !== "none") errors.push("docker_network_not_disabled");
  if (host.ReadonlyRootfs !== true) errors.push("docker_rootfs_not_readonly");
  if (host.Privileged === true) errors.push("docker_privileged_mode_forbidden");
  if (!caps.includes("ALL")) errors.push("docker_capabilities_not_dropped");
  if (!security.some((value) => value === "no-new-privileges" || value === "no-new-privileges:true")) {
    errors.push("docker_no_new_privileges_missing");
  }
  if (host.PidsLimit !== 64) errors.push("docker_pids_limit_mismatch");
  if (host.Memory !== 256 * 1024 * 1024) errors.push("docker_memory_limit_mismatch");
  if (host.NanoCpus !== 1_000_000_000) errors.push("docker_cpu_limit_mismatch");
  if (tmpfs["/tmp"] !== "rw,noexec,nosuid,nodev,size=32m") errors.push("docker_tmpfs_policy_mismatch");
  if (!mount || mount.Type !== "bind" || mount.Source !== expected.checkoutPath ||
      mount.Destination !== "/repo" || mount.RW !== false) {
    errors.push("docker_checkout_mount_not_readonly");
  }
  if (state.Status !== "exited") errors.push("docker_container_not_exited");
  if (state.ExitCode !== expected.exitCode) errors.push("docker_exit_code_mismatch");
  if (host.PidMode === "host" || host.IpcMode === "host" || host.CgroupnsMode === "host") {
    errors.push("docker_host_namespace_forbidden");
  }
  if (Array.isArray(host.Devices) && host.Devices.length > 0) errors.push("docker_host_devices_forbidden");
  if (Array.isArray(host.Binds) && host.Binds.length > 0) errors.push("docker_legacy_bind_mounts_forbidden");
  if (env.some((value) => /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(value))) {
    errors.push("docker_credential_environment_detected");
  }
  if (mounts.length !== 1) errors.push("docker_unexpected_mount_count");
  if (errors.length) return { accepted: false, errors, attestation: null };
  const raw = JSON.stringify(item);
  return {
    accepted: true,
    errors: [],
    attestation: {
      source: "docker_inspect_host",
      verified: true,
      containerId: expected.containerId,
      inspectionSha256: crypto.createHash("sha256").update(raw).digest("hex"),
      imageId: item.Image,
      commitSha: expected.commitSha,
      user: config.User,
      networkMode: host.NetworkMode,
      readOnlyRootfs: host.ReadonlyRootfs,
      capabilitiesDropped: caps.includes("ALL"),
      noNewPrivileges: true,
      pidsLimit: host.PidsLimit,
      memoryBytes: host.Memory,
      nanoCpus: host.NanoCpus,
      checkoutMountReadOnly: mount.RW === false,
      status: state.Status,
      exitCode: state.ExitCode,
      credentialsAbsent: true,
    },
  };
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

function cleanupContainer(cidFile, spawn = spawnSync) {
  if (!fs.existsSync(cidFile)) return { containerAbsent: true, cidFileRemoved: true, containerIdHash: null };
  const id = fs.readFileSync(cidFile, "utf8").trim();
  if (/^[a-f0-9]{64}$/.test(id)) {
    const result = spawn("docker", ["rm", "--force", id], {
      encoding: "utf8", timeout: 30000, windowsHide: true,
      env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
    });
    if (result.error || (result.status !== 0 && !/No such container/i.test(result.stderr ?? ""))) {
      throw new Error("sandbox_container_cleanup_failed");
    }
  } else {
    throw new Error("sandbox_container_id_invalid");
  }
  const absent = spawn("docker", ["inspect", id], {
    encoding: "utf8", timeout: 30000, windowsHide: true,
    env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
  });
  const absentText = String(absent.stderr ?? "") + String(absent.stdout ?? "");
  if (absent.error || absent.status === 0 || !/no such (object|container)/i.test(absentText)) {
    throw new Error("sandbox_container_absence_not_verified");
  }
  fs.rmSync(cidFile, { force: true });
  if (fs.existsSync(cidFile)) throw new Error("sandbox_cidfile_cleanup_failed");
  return { containerAbsent: true, cidFileRemoved: true, containerIdHash: crypto.createHash("sha256").update(id).digest("hex") };
}

function classifySandboxExecution(result) {
  if (!result || typeof result !== "object") {
    return { state: "interrupted", exitCode: null, timedOut: false, signal: null };
  }
  if (result.error || result.signal) {
    return {
      state: "interrupted",
      exitCode: null,
      timedOut: result.error?.code === "ETIMEDOUT",
      signal: typeof result.signal === "string"
        ? result.signal.replace(/[^A-Z0-9]/g, "").slice(0, 20) || null
        : null,
    };
  }
  if (!Number.isInteger(result.status)) {
    return { state: "interrupted", exitCode: null, timedOut: false, signal: null };
  }
  return {
    state: result.status === 0 ? "completed" : "failed",
    exitCode: result.status,
    timedOut: false,
    signal: null,
  };
}

function finalizeSandboxLifecycle({
  cidFile, workspaceRoot, spawn = spawnSync, commitSha,
  preStartInspectionSha256, postRunInspectionSha256, containerIdHash, outcome,
}) {
  let cleanupResult = { containerAbsent: false, cidFileRemoved: false, workspaceRemoved: false };
  try {
    const removed = cleanupContainer(cidFile, spawn);
    cleanupResult = { ...removed, workspaceRemoved: false };
  } catch {
    cleanupResult = {
      containerAbsent: false,
      cidFileRemoved: !fs.existsSync(cidFile),
      containerIdHash: containerIdHash ?? null,
      workspaceRemoved: false,
    };
  }
  try {
    fs.rmSync(workspaceRoot, { recursive: true, force: true });
    cleanupResult.workspaceRemoved = !fs.existsSync(workspaceRoot);
  } catch {
    cleanupResult.workspaceRemoved = false;
  }
  let lifecycleEvidence = null;
  let lifecycleEvidenceError = null;
  let lifecycleEvidenceSkippedReason = null;
  const verifiedContainerIdHash = containerIdHash ?? cleanupResult.containerIdHash ?? null;
  if (preStartInspectionSha256 && verifiedContainerIdHash) {
    try {
      lifecycleEvidence = buildSandboxLifecycleEvidence({
        commitSha, containerIdHash: verifiedContainerIdHash, preStartInspectionSha256,
        postRunInspectionSha256, outcome, cleanup: cleanupResult,
      });
    } catch (error) {
      lifecycleEvidence = null;
      lifecycleEvidenceError = typeof error?.message === "string" && /^sandbox_lifecycle_[a-z0-9_]+$/.test(error.message)
        ? error.message : "sandbox_lifecycle_evidence_build_failed";
    }
  } else {
    lifecycleEvidenceSkippedReason = !preStartInspectionSha256 ? "prestart_hash_missing" : "container_hash_missing";
  }
  return { cleanupResult, lifecycleEvidence, lifecycleEvidenceError, lifecycleEvidenceSkippedReason };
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
    if (result.error || result.status !== 0 || result.signal) {
      const reason = result.error?.code ?? (Number.isInteger(result.status) ? String(result.status) : "signal");
      throw new Error("sandbox_host_command_failed:" + command + ":" + reason.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24));
    }
    return String(result.stdout ?? "").trim();
  };

  let report;
  let preStartInspectionSha256 = null;
  let postRunInspectionSha256 = null;
  let containerIdHash = null;
  let executionOutcome = { state: "interrupted", exitCode: null, timedOut: false, signal: null };
  let cleanupResult = { containerAbsent: false, cidFileRemoved: false, workspaceRemoved: false };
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
    run("git", ["-C", checkout, "cat-file", "-e", context.commitSha + "^{commit}"]);
    const fetchedSha = context.commitSha;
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
    failureStage = "verify_pinned_sandbox_image_environment";
    const imageConfigText = run("docker", ["image", "inspect", imageId], 30000, 1024 * 1024);
    let imageConfig;
    try { imageConfig = JSON.parse(imageConfigText); } catch { throw new Error("sandbox_image_config_invalid"); }
    const baseImageEnv = imageConfig?.[0]?.Config?.Env;
    if (!Array.isArray(baseImageEnv) || baseImageEnv.some((value) =>
      typeof value !== "string" || /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(value))) {
      throw new Error("sandbox_image_environment_invalid");
    }
    const args = buildDockerArgs({ imageId, checkoutPath: checkout, cidFile, uid, gid, commitSha: context.commitSha });
    failureStage = "create_unstarted_read_only_sandbox";
    const createdId = run("docker", args, 30000, 1024 * 1024);
    if (!/^[a-f0-9]{64}$/.test(createdId) || !fs.existsSync(cidFile)) throw new Error("sandbox_container_id_invalid");
    const containerId = fs.readFileSync(cidFile, "utf8").trim();
    if (containerId !== createdId) throw new Error("sandbox_container_id_mismatch");
    failureStage = "verify_host_container_prestart_inspection";
    const preStartText = run("docker", ["inspect", containerId], 30000, 1024 * 1024);
    let preStartInspection;
    try { preStartInspection = JSON.parse(preStartText); } catch { throw new Error("sandbox_docker_prestart_inspect_invalid"); }
    const preStartVerification = validatePreStartInspection(preStartInspection, {
      containerId, imageId, commitSha: context.commitSha,
      checkoutPath: checkout, user: `${uid}:${gid}`, baseImageEnv,
    });
    if (!preStartVerification.accepted) throw new Error("sandbox_host_prestart_attestation_rejected:" + preStartVerification.errors.join(","));
    preStartInspectionSha256 = crypto.createHash("sha256").update(canonical(preStartInspection[0]), "utf8").digest("hex");
    containerIdHash = crypto.createHash("sha256").update(containerId, "utf8").digest("hex");
    failureStage = "execute_preinspected_read_only_sandbox";
    const docker = spawn("docker", ["start", "--attach", containerId], {
      cwd: sourceRoot, encoding: "utf8", timeout: 240000, maxBuffer: MAX_CONTAINER_OUTPUT,
      windowsHide: true,
      env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp" },
    });
    const output = String(docker.stdout ?? "").trim();
    executionOutcome = classifySandboxExecution(docker);
    if (executionOutcome.state === "interrupted") throw new Error("sandbox_validation_execution_failed");
    failureStage = "verify_host_container_postrun_inspection";
    const inspectedText = run("docker", ["inspect", containerId], 30000, 1024 * 1024);
    let inspected;
    try { inspected = JSON.parse(inspectedText); } catch { throw new Error("sandbox_docker_inspect_invalid"); }
    const hostVerification = validateDockerInspection(inspected, {
      containerId, imageId, commitSha: context.commitSha,
      checkoutPath: checkout, user: `${uid}:${gid}`, exitCode: docker.status, baseImageEnv,
    });
    if (!hostVerification.accepted) throw new Error("sandbox_host_attestation_rejected:" + hostVerification.errors.join(","));
    postRunInspectionSha256 = hostVerification.attestation.inspectionSha256;
    hostVerification.attestation.preStartObservation = preStartVerification.attestation;
    failureStage = "validate_sandbox_report";
    if (docker.status !== 0 && !output) throw new Error("sandbox_validation_execution_failed");
    try { report = JSON.parse(output); } catch { throw new Error("sandbox_validation_report_invalid"); }
    if (!report || report.profile !== PROFILE || typeof report.success !== "boolean" ||
        !Array.isArray(report.tests) || report.tests.length > 33 ||
        report.tests.some((item) => !item || typeof item.test !== "string" || typeof item.passed !== "boolean") ||
        report.testCount !== 33 ||
        report.passedCount !== report.tests.filter((item) => item.passed).length ||
        (report.success && (report.tests.length !== 33 || report.passedCount !== 33)) ||
        !report.checkoutAttestation || report.checkoutAttestation.commitSha !== context.commitSha ||
        report.checkoutAttestation.headVerified !== true || report.checkoutAttestation.commitObjectVerified !== true ||
        report.checkoutAttestation.treeObjectVerified !== true ||
        !report.taskQueue || report.taskQueue.state !== "paused" ||
        report.taskQueue.queueValid !== true || report.taskQueue.workerPolicyValid !== true ||
        report.taskQueue.singleWorkerPolicy?.state !== "preview_only" ||
        report.taskQueue.singleWorkerPolicy?.requestedAgents !== 1 ||
        report.taskQueue.singleWorkerPolicy?.maxConcurrentModelCalls !== 1 ||
        report.taskQueue.singleWorkerPolicy?.modelCallsAllowed !== false ||
        report.taskQueue.agentCount !== 1 || report.taskQueue.maxConcurrentModelCalls !== 1 ||
        report.taskQueue.modelCallsAllowed !== false || report.taskQueue.queueEnabled !== false ||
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
      hostAttestation: hostVerification.attestation,
      tests: report.tests,
      testCount: report.testCount,
      passedCount: report.passedCount,
      executionAllowed: false,
      diffsApplied: false,
      commitsCreated: false,
      sideEffectsPerformed: false,
    };
  } catch (error) {
    const safeFailure = typeof error?.message === "string" && /^sandbox_[a-z0-9_:,]+$/.test(error.message)
      ? error.message : "isolated_validation_failed";
    report = {
      success: false, state: "blocked", repository: REPOSITORY, branch: BRANCH,
      commitSha: context.commitSha, profile: PROFILE,
      errors: [safeFailure, failureStage],
      executionAllowed: false, diffsApplied: false, commitsCreated: false, sideEffectsPerformed: false,
    };
  } finally {
    const finalized = finalizeSandboxLifecycle({
      cidFile, workspaceRoot: root, spawn, commitSha: context.commitSha,
      preStartInspectionSha256, postRunInspectionSha256, containerIdHash,
      outcome: executionOutcome,
    });
    cleanupResult = finalized.cleanupResult;
    const lifecycleEvidence = finalized.lifecycleEvidence;
    const lifecycleEvidenceError = finalized.lifecycleEvidenceError;
    const lifecycleEvidenceSkippedReason = finalized.lifecycleEvidenceSkippedReason;
    if (!cleanupResult.containerAbsent || !cleanupResult.cidFileRemoved || !cleanupResult.workspaceRemoved) {
      report = {
        ...(report ?? {}),
        success: false, state: "blocked", repository: REPOSITORY, branch: BRANCH,
        commitSha: context.commitSha, profile: PROFILE,
        errors: [...(report?.errors ?? []), "sandbox_cleanup_verification_failed"],
        executionAllowed: false, diffsApplied: false, commitsCreated: false, sideEffectsPerformed: false,
        cleanupEvidence: cleanupResult, lifecycleEvidence, lifecycleEvidenceError,
      };
    } else if (report) {
      report.cleanupEvidence = cleanupResult;
      report.lifecycleEvidence = lifecycleEvidence;
      if (lifecycleEvidenceError) report.lifecycleEvidenceError = lifecycleEvidenceError;
      if (lifecycleEvidenceSkippedReason) report.lifecycleEvidenceSkippedReason = lifecycleEvidenceSkippedReason;
      if (executionOutcome.state === "interrupted") {
        report.success = false;
        report.state = "blocked";
        report.errors = [...(report.errors ?? []), "sandbox_execution_interrupted"];
      }
    }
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
  buildDockerArgs, classifySandboxExecution, cleanupContainer, finalizeSandboxLifecycle, runIsolatedValidation, validateDockerInspection, validateRunContext,
};
