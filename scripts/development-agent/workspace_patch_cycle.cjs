"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const {
  REPOSITORY, BRANCH, createIsolatedPatchWorkspace, cleanupIsolatedPatchWorkspace,
  assertNoLinksOrHardlinks,
} = require("./workspace_patch_runner.cjs");
const { PROFILE, runIsolatedValidation } = require("./isolated_validation_runner.cjs");
const { buildSingleWorkerPolicy, DEFAULT_SINGLE_WORKER_POLICY_INPUT } =
  require("./single_worker_execution_policy.cjs");

function runGit(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd, encoding: "utf8", timeout: 30000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  if (result.error || result.signal || result.status !== 0) throw new Error("workspace_cycle_git_failed");
  return String(result.stdout ?? "").trim();
}

function runProposalWorkspaceCycle(input, dependencies = {}) {
  const singleWorkerPolicy = buildSingleWorkerPolicy(
    dependencies.workerPolicyInput ?? DEFAULT_SINGLE_WORKER_POLICY_INPUT,
  );
  if (singleWorkerPolicy.errors.length > 0 ||
      singleWorkerPolicy.requestedAgents !== 1 ||
      singleWorkerPolicy.maxConcurrentModelCalls !== 1 ||
      singleWorkerPolicy.modelCallsAllowed !== false) {
    return {
      success: false, state: "blocked", patch: null, validation: null,
      singleWorkerPolicy,
      errors: singleWorkerPolicy.errors.length ? singleWorkerPolicy.errors : ["single_worker_policy_invalid"],
      executionAllowed: false, sideEffectsPerformed: false,
      repositoryFilesWritten: 0, repositoryCommitsCreated: false, pushPerformed: false,
    };
  }
  const patch = createIsolatedPatchWorkspace(input);
  if (!patch.accepted) {
    return {
      success: false, state: "blocked", patch, validation: null, singleWorkerPolicy,
      errors: patch.errors, executionAllowed: false, sideEffectsPerformed: false,
      repositoryFilesWritten: 0, repositoryCommitsCreated: false, pushPerformed: false,
    };
  }

  let validationRoot = null;
  let workspaceCleaned = false;
  let validationCleaned = false;
  let failureStage = "prepare_validation_checkout";
  let validation = null;
  let result = null;
  let temporaryCommitCreated = false;
  try {
    validationRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-agent-validation-repo-"));
    const validationRepo = path.join(validationRoot, "repo");
    fs.mkdirSync(validationRepo, { mode: 0o700 });
    assertNoLinksOrHardlinks(patch.workspaceTreeRoot);
    fs.cpSync(patch.workspaceTreeRoot, validationRepo, { recursive: true, dereference: false });
    assertNoLinksOrHardlinks(validationRepo);

    runGit("git", ["init", "--quiet"], validationRepo);
    runGit("git", ["checkout", "-b", BRANCH], validationRepo);
    runGit("git", ["config", "user.email", "autonomiq-agent-validation@example.invalid"], validationRepo);
    runGit("git", ["config", "user.name", "AUTONOMIQ Isolated Validator"], validationRepo);
    runGit("git", ["config", "core.hooksPath", "/dev/null"], validationRepo);
    runGit("git", ["add", "-A"], validationRepo);
    runGit("git", ["commit", "--quiet", "-m", "temporary isolated proposal validation snapshot"], validationRepo);
    temporaryCommitCreated = true;
    const validationSha = runGit("git", ["rev-parse", "HEAD"], validationRepo);
    if (!/^[a-f0-9]{40}$/.test(validationSha) ||
        runGit("git", ["status", "--porcelain", "--untracked-files=all"], validationRepo) !== "" ||
        runGit("git", ["remote"], validationRepo) !== "") {
      throw new Error("workspace_cycle_validation_checkout_invalid");
    }

    failureStage = "run_readonly_docker_validation";
    const runValidation = dependencies.runValidation ?? runIsolatedValidation;
    validation = runValidation({
      enabled: true,
      repository: REPOSITORY,
      branch: BRANCH,
      commitSha: validationSha,
      repositoryRoot: validationRepo,
      profile: PROFILE,
    });
    if (!validation || typeof validation.success !== "boolean") {
      throw new Error("workspace_cycle_validation_report_invalid");
    }

    result = {
      success: validation.success === true,
      state: validation.success === true ? "validated" : "failed",
      singleWorkerPolicy,
      proposalAccepted: true,
      changedFile: patch.changedFile,
      workspaceIntegrity: patch.workspaceIntegrity,
      validation: {
        success: validation.success === true,
        state: validation.state,
        profile: validation.profile,
        commitSha: validation.commitSha,
        testCount: validation.testCount,
        passedCount: validation.passedCount,
        hostAttestation: validation.hostAttestation ?? null,
      },
      approvalRequired: true,
      executionAllowed: false,
      workspaceFilesWritten: patch.workspaceFilesWritten,
      repositoryFilesWritten: 0,
      temporaryValidationCommitCreated: temporaryCommitCreated,
      repositoryCommitsCreated: false,
      pushPerformed: false,
      networkPerformed: false,
      testsRun: true,
      sideEffectsPerformed: false,
      errors: validation.success === true ? [] : (validation.errors ?? ["isolated_validation_failed"]),
    };
  } catch (error) {
    const code = typeof error?.code === "string" && /^[A-Z0-9_]{2,40}$/.test(error.code)
      ? error.code.toLowerCase() : "unexpected";
    const reason = typeof error?.message === "string" && /^workspace_cycle_[a-z0-9_]+$/.test(error.message)
      ? error.message : "workspace_cycle_" + failureStage + "_" + code;
    result = {
      success: false, state: "blocked", proposalAccepted: true, singleWorkerPolicy,
      changedFile: patch.changedFile, workspaceIntegrity: patch.workspaceIntegrity,
      validation: validation ? { success: validation.success === true, state: validation.state } : null,
      approvalRequired: true, executionAllowed: false,
      workspaceFilesWritten: patch.workspaceFilesWritten, repositoryFilesWritten: 0,
      temporaryValidationCommitCreated: temporaryCommitCreated,
      repositoryCommitsCreated: false, pushPerformed: false, networkPerformed: false,
      testsRun: validation !== null, sideEffectsPerformed: false, errors: [reason],
    };
  } finally {
    if (validationRoot) {
      try {
        fs.rmSync(validationRoot, { recursive: true, force: true });
        validationCleaned = !fs.existsSync(validationRoot);
      } catch { validationCleaned = false; }
    } else validationCleaned = true;
    workspaceCleaned = cleanupIsolatedPatchWorkspace(patch.workspaceRoot);
    if (!workspaceCleaned || !validationCleaned) {
      result = {
        ...(result ?? {}),
        success: false,
        state: "blocked",
        executionAllowed: false,
        sideEffectsPerformed: false,
        workspaceCleanup: workspaceCleaned,
        validationCheckoutCleanup: validationCleaned,
        errors: [...(result?.errors ?? []), ...(!workspaceCleaned ? ["workspace_cleanup_failed"] : []),
          ...(!validationCleaned ? ["validation_checkout_cleanup_failed"] : [])],
      };
    } else if (result) {
      result.workspaceCleanup = true;
      result.validationCheckoutCleanup = true;
    }
  }
  return result ?? {
    success: false, state: "blocked", errors: ["workspace_cycle_result_missing"],
    executionAllowed: false, sideEffectsPerformed: false,
  };
}

module.exports = { runProposalWorkspaceCycle };
