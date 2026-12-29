"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");
const { readProposalBaseFileSnapshot } = require("../scripts/development-agent/proposal_checkout_snapshot.cjs");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "autonomiq-proposal-snapshot-"));
const task = { id: "DEVAGENT-SNAPSHOT-001", status: "pending", allowedPaths: ["scripts/development-agent/"] };
const relative = "scripts/development-agent/example.cjs";
const content = "module.exports = 'verified checkout';\n";
const target = path.join(root, relative);
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, content);

try {
  const valid = readProposalBaseFileSnapshot({
    repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test",
    repositoryRoot: root,
    task,
    proposalPath: relative,
  });
  assert.equal(valid.accepted, true);
  assert.equal(valid.snapshot.path, relative);
  assert.equal(valid.snapshot.content, content);
  assert.equal(valid.snapshot.baseBlobSha, gitBlobSha1(content));
  assert.equal(valid.networkPerformed, false);
  assert.equal(valid.filesWritten, 0);
  assert.equal(valid.sideEffectsPerformed, false);

  const invalidCases = [
    [{ repository: "attacker/repo" }, "repository_not_allowed"],
    [{ branch: "main" }, "branch_not_allowed"],
    [{ task: { ...task, status: "blocked" } }, "task_not_eligible"],
    [{ proposalPath: ".env" }, "proposal_path_outside_task_allowlist"],
    [{ proposalPath: "scripts/other.cjs" }, "proposal_path_outside_task_allowlist"],
    [{ repositoryRoot: path.join(root, "missing") }, "repository_root_unavailable"],
  ];
  for (const [override, expected] of invalidCases) {
    const result = readProposalBaseFileSnapshot({
      repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
      repositoryRoot: root, task, proposalPath: relative, ...override,
    });
    assert.equal(result.accepted, false);
    assert.equal(result.error, expected);
    assert.equal(result.snapshot, null);
    assert.equal(result.sideEffectsPerformed, false);
  }

  const linkPath = path.join(root, "scripts/development-agent/linked.cjs");
  fs.symlinkSync(target, linkPath);
  const symlink = readProposalBaseFileSnapshot({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    repositoryRoot: root, task, proposalPath: "scripts/development-agent/linked.cjs",
  });
  assert.equal(symlink.accepted, false);
  assert.equal(symlink.error, "proposal_path_symlink_rejected");
  fs.unlinkSync(linkPath);

  const hardlinkPath = path.join(root, "scripts/development-agent/hardlinked.cjs");
  fs.linkSync(target, hardlinkPath);
  const hardlink = readProposalBaseFileSnapshot({
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    repositoryRoot: root, task, proposalPath: "scripts/development-agent/hardlinked.cjs",
  });
  assert.equal(hardlink.accepted, false);
  assert.equal(hardlink.error, "proposal_base_hardlink_rejected");
  fs.unlinkSync(hardlinkPath);

  assert.equal(fs.readFileSync(target, "utf8"), content);
  console.log("Development agent checkout snapshot: 31 assertions passed.");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
