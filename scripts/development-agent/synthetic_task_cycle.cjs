"use strict";

const crypto = require("node:crypto");
const { validateDevelopmentTaskQueue } = require("./task_queue.cjs");
const { produceDeterministicProposalFromCheckout } = require("./deterministic_proposal_producer.cjs");

const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const INPUT_KEYS = ["repository", "branch", "baseSha", "repositoryRoot", "fixture", "createdAt"];
const FIXTURE_KEYS = ["task", "proposalPath", "oldLine", "newLine"];

function blocked(errors) {
  return {
    accepted: false,
    state: "blocked",
    errors: [...new Set(errors)],
    taskSelection: null,
    proposal: null,
    reviewRecord: null,
    approvalRequired: true,
    executionAllowed: false,
    diffsApplied: false,
    filesWritten: 0,
    commitsCreated: false,
    networkPerformed: false,
    sideEffectsPerformed: false,
  };
}

function runSyntheticTaskCycle(input) {
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => !INPUT_KEYS.includes(key)) ||
      INPUT_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(input, key))) {
    return blocked(["synthetic_cycle_input_schema_invalid"]);
  }
  if (input.repository !== REPOSITORY) return blocked(["repository_not_allowed"]);
  if (input.branch !== BRANCH) return blocked(["branch_not_allowed"]);
  if (typeof input.baseSha !== "string" || !/^[a-f0-9]{40}$/.test(input.baseSha)) {
    return blocked(["synthetic_cycle_base_sha_invalid"]);
  }
  if (!Number.isSafeInteger(input.createdAt) || input.createdAt < 0) {
    return blocked(["synthetic_cycle_timestamp_invalid"]);
  }
  const fixture = input.fixture;
  if (!fixture || typeof fixture !== "object" || Array.isArray(fixture) ||
      Object.keys(fixture).some((key) => !FIXTURE_KEYS.includes(key)) ||
      FIXTURE_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(fixture, key))) {
    return blocked(["synthetic_cycle_fixture_schema_invalid"]);
  }
  if (!fixture.task || typeof fixture.task.id !== "string" ||
      !fixture.task.id.startsWith("DEVAGENT-SYNTH-")) {
    return blocked(["synthetic_cycle_task_must_be_synthetic"]);
  }

  // This queue exists only in memory for the test cycle. The real versioned
  // development queue is never read, enabled, selected from, or modified here.
  const syntheticQueue = {
    version: 1,
    branch: BRANCH,
    enabled: false,
    maxTasksPerRun: 1,
    tasks: [fixture.task],
  };
  const queueErrors = validateDevelopmentTaskQueue(syntheticQueue, BRANCH);
  if (queueErrors.length) return blocked(["synthetic_cycle_task_contract_invalid", ...queueErrors]);

  const selectedTask = syntheticQueue.tasks.find((task) =>
    task.status === "pending" && task.id === fixture.task.id
  );
  if (!selectedTask) return blocked(["synthetic_cycle_no_pending_synthetic_task"]);

  const produced = produceDeterministicProposalFromCheckout({
    repository: input.repository,
    branch: input.branch,
    baseSha: input.baseSha,
    repositoryRoot: input.repositoryRoot,
    task: selectedTask,
    proposalPath: fixture.proposalPath,
    oldLine: fixture.oldLine,
    newLine: fixture.newLine,
    createdAt: input.createdAt,
  });
  if (!produced.accepted) {
    return {
      ...produced,
      taskSelection: {
        source: "synthetic_fixture",
        taskId: selectedTask.id,
        queueEnabled: false,
        realQueueRead: false,
        realQueueModified: false,
      },
      state: "blocked",
    };
  }

  const cycleId = "CYCLE-SYNTH-" + crypto.createHash("sha256")
    .update([selectedTask.id, input.baseSha, produced.proposal.proposalId].join("\\0"))
    .digest("hex").slice(0, 16).toUpperCase();
  return {
    ...produced,
    state: "awaiting_owner_review",
    cycleId,
    taskSelection: {
      source: "synthetic_fixture",
      taskId: selectedTask.id,
      queueEnabled: false,
      realQueueRead: false,
      realQueueModified: false,
    },
    cycleStages: [
      "synthetic_task_validated",
      "synthetic_task_selected",
      "checkout_git_attested",
      "proposal_generated",
      "proposal_preview_validated",
      "owner_review_record_created",
      "owner_review_record_verified",
    ],
    approvalRequired: true,
    executionAllowed: false,
    diffsApplied: false,
    filesWritten: 0,
    commitsCreated: false,
    networkPerformed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = { BRANCH, REPOSITORY, runSyntheticTaskCycle };
