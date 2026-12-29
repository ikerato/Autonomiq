"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createGitCheckout } = require("./helpers/development-agent-git-fixture.cjs");
const { runSyntheticTaskCycle } = require("../scripts/development-agent/synthetic_task_cycle.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-synthetic-cycle-"));
const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const proposalPath = "scripts/development-agent/synthetic-cycle-fixture.cjs";
const baseContent = "const reviewState = 'pending';\nmodule.exports = reviewState;\n";
const task = {
  id: "DEVAGENT-SYNTH-CYCLE-001",
  title: "Verify a complete synthetic task-to-review cycle.",
  status: "pending",
  validationProfile: "node-contract-only",
  allowedPaths: ["scripts/development-agent/"],
  acceptanceCriteria: ["Generate one deterministic preview from the attested checkout."],
  dependencies: [],
};
const fixture = {
  task,
  proposalPath,
  oldLine: "const reviewState = 'pending';",
  newLine: "const reviewState = 'awaiting-review';",
};
const target = path.join(root, proposalPath);

function run(overrides = {}) {
  return runSyntheticTaskCycle({
    repository, branch, baseSha, repositoryRoot: root, fixture,
    createdAt: 1800000000000, ...overrides,
  });
}

let baseSha;
try {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, baseContent);
  baseSha = createGitCheckout(root, { [proposalPath]: baseContent }).commitSha;

  const result = run();
  assert.equal(result.accepted, true);
  assert.equal(result.state, "awaiting_owner_review");
  assert.match(result.cycleId, /^CYCLE-SYNTH-[A-F0-9]{16}$/);
  assert.equal(result.taskSelection.source, "synthetic_fixture");
  assert.equal(result.taskSelection.taskId, task.id);
  assert.equal(result.taskSelection.queueEnabled, false);
  assert.equal(result.taskSelection.realQueueRead, false);
  assert.equal(result.taskSelection.realQueueModified, false);
  assert.deepEqual(result.cycleStages, [
    "synthetic_task_validated",
    "synthetic_task_selected",
    "checkout_git_attested",
    "proposal_generated",
    "proposal_preview_validated",
    "owner_review_record_created",
    "owner_review_record_verified",
  ]);
  assert.equal(result.proposal.taskId, task.id);
  assert.equal(result.checkoutAttestation.commitSha, baseSha);
  assert.equal(result.trackedBlobVerified, true);
  assert.equal(result.reviewRecord.status, "awaiting_owner_review");
  assert.equal(result.verification.accepted, true);
  assert.equal(result.approvalRequired, true);
  assert.equal(result.executionAllowed, false);
  assert.equal(result.diffsApplied, false);
  assert.equal(result.filesWritten, 0);
  assert.equal(result.commitsCreated, false);
  assert.equal(result.networkPerformed, false);
  assert.equal(result.sideEffectsPerformed, false);
  assert.equal(fs.readFileSync(target, "utf8"), baseContent);

  const repeated = run();
  assert.equal(repeated.accepted, true);
  assert.equal(repeated.cycleId, result.cycleId);
  assert.equal(repeated.proposal.proposalId, result.proposal.proposalId);
  assert.equal(repeated.reviewRecord.recordSha256, result.reviewRecord.recordSha256);

  const blockedCases = [
    [{ branch: "main" }, "branch_not_allowed"],
    [{ repository: "attacker/repo" }, "repository_not_allowed"],
    [{ fixture: { ...fixture, task: { ...task, id: "DEVAGENT-REAL-001" } } }, "synthetic_cycle_task_must_be_synthetic"],
    [{ fixture: { ...fixture, task: { ...task, status: "blocked" } } }, "synthetic_cycle_no_pending_synthetic_task"],
    [{ fixture: { ...fixture, task: { ...task, allowedPaths: ["supabase/"] } } }, "synthetic_cycle_task_contract_invalid"],
    [{ fixture: { ...fixture, proposalPath: ".env" } }, "proposal_path_outside_task_allowlist"],
    [{ fixture: { ...fixture, oldLine: "missing" } }, "synthetic_target_line_not_found"],
    [{ baseSha: "e".repeat(40) }, "git_head_mismatch"],
    [{ extra: true }, "synthetic_cycle_input_schema_invalid"],
  ];
  for (const [override, expected] of blockedCases) {
    const blocked = run(override);
    assert.equal(blocked.accepted, false);
    assert.ok(blocked.errors.includes(expected), JSON.stringify(blocked.errors));
    assert.equal(blocked.executionAllowed, false);
    assert.equal(blocked.filesWritten, 0);
    assert.equal(blocked.networkPerformed, false);
    assert.equal(blocked.sideEffectsPerformed, false);
  }

  console.log("Development agent synthetic task-to-owner-review cycle: passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
