"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  produceDeterministicProposalFromCheckout,
} = require("../scripts/development-agent/deterministic_proposal_producer.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-synthetic-producer-"));
const repository = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
let baseSha;
const proposalPath = "scripts/development-agent/synthetic-fixture.cjs";
const baseContent = "const status = 'pending';\nmodule.exports = status;\n";
const oldLine = "const status = 'pending';";
const newLine = "const status = 'reviewed';";
const task = {
  id: "DEVAGENT-SYNTH-001",
  status: "pending",
  allowedPaths: ["scripts/development-agent/"],
};
const target = path.join(root, proposalPath);

function git(args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}
function run(overrides = {}) {
  return produceDeterministicProposalFromCheckout({
    repository, branch, baseSha,
    repositoryRoot: root, task, proposalPath, oldLine, newLine,
    createdAt: 1800000000000, ...overrides,
  });
}

try {
  git(["init", "--quiet", "-b", branch]);
  git(["config", "user.name", "AUTONOMIQ Synthetic Test"]);
  git(["config", "user.email", "synthetic@example.invalid"]);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, baseContent);
  git(["add", proposalPath]);
  git(["commit", "--quiet", "-m", "synthetic producer base"]);
  baseSha = git(["rev-parse", "HEAD"]);

  const first = run();
  assert.equal(first.accepted, true);
  assert.equal(first.state, "awaiting_owner_review");
  assert.equal(first.producer, "deterministic-synthetic");
  assert.equal(first.targetLine, 1);
  assert.equal(first.proposal.taskId, task.id);
  assert.match(first.proposal.proposalId, /^PROP-SYNTH-[A-F0-9]{16}$/);
  assert.equal(first.reviewRecord.preview.content, "const status = 'reviewed';\nmodule.exports = status;\n");
  assert.equal(first.verification.accepted, true);
  assert.equal(first.approvalRequired, true);
  assert.equal(first.executionAllowed, false);
  assert.equal(first.diffsApplied, false);
  assert.equal(first.filesWritten, 0);
  assert.equal(first.commitsCreated, false);
  assert.equal(first.networkPerformed, false);
  assert.equal(first.sideEffectsPerformed, false);
  assert.equal(fs.readFileSync(target, "utf8"), baseContent);

  const repeated = run();
  assert.equal(repeated.accepted, true);
  assert.equal(repeated.proposal.proposalId, first.proposal.proposalId);
  assert.equal(repeated.proposal.unifiedDiff, first.proposal.unifiedDiff);

  const blockedCases = [
    [{ branch: "main" }, "branch_not_allowed"],
    [{ repository: "attacker/repo" }, "repository_not_allowed"],
    [{ baseSha: "e".repeat(40) }, "git_head_mismatch"],
    [{ task: { ...task, status: "blocked" } }, "synthetic_task_not_eligible"],
    [{ proposalPath: ".env" }, "proposal_path_outside_task_allowlist"],
    [{ oldLine: "missing line" }, "synthetic_target_line_not_found"],
    [{ newLine: "bad\nline" }, "synthetic_replacement_line_invalid"],
    [{ createdAt: Number.NaN }, "synthetic_producer_timestamp_invalid"],
    [{ extra: true }, "synthetic_producer_input_schema_invalid"],
  ];
  for (const [override, expected] of blockedCases) {
    const result = run(override);
    assert.equal(result.accepted, false);
    assert.ok(result.errors.includes(expected), JSON.stringify(result.errors));
    assert.equal(result.executionAllowed, false);
    assert.equal(result.filesWritten, 0);
    assert.equal(result.networkPerformed, false);
    assert.equal(result.sideEffectsPerformed, false);
  }

  const duplicateContent = "const status = 'pending';\nconst status = 'pending';\n";
  fs.writeFileSync(target, duplicateContent);
  git(["add", proposalPath]);
  git(["commit", "--quiet", "-m", "synthetic duplicate target fixture"]);
  baseSha = git(["rev-parse", "HEAD"]);
  const duplicate = run();
  assert.equal(duplicate.accepted, false);
  assert.ok(duplicate.errors.includes("synthetic_target_line_not_unique"));
  assert.equal(fs.readFileSync(target, "utf8"), duplicateContent);

  console.log("Development agent deterministic synthetic proposal producer: passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
