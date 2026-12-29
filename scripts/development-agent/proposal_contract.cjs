"use strict";

const { isSafeRepoPath } = require("./task_queue.cjs");

const MAX_DIFF_LENGTH = 100000;
const SHA40 = /^[a-f0-9]{40}$/i;
const PROPOSAL_KEYS = new Set([
  "version", "proposalId", "repository", "branch", "baseSha",
  "taskId", "summary", "path", "baseBlobSha", "unifiedDiff",
]);

function reject(errors) {
  return {
    accepted: false,
    errors: [...new Set(errors)],
    executable: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
  };
}

function parseSingleFileUnifiedDiff(diff) {
  if (typeof diff !== "string" || diff.length === 0 || diff.length > MAX_DIFF_LENGTH ||
      diff.includes("\r") || diff.includes("\0")) {
    return { valid: false, errors: ["diff_size_or_encoding_invalid"], path: null };
  }

  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length < 5 || !lines[0].startsWith("diff --git ")) {
    return { valid: false, errors: ["diff_header_invalid"], path: null };
  }

  const gitHeader = /^diff --git a\/(.+) b\/(.+)$/.exec(lines[0]);
  if (!gitHeader || gitHeader[1] !== gitHeader[2]) {
    return { valid: false, errors: ["diff_must_target_one_unchanged_path"], path: null };
  }
  const candidatePath = gitHeader[1];
  if (!isSafeRepoPath(candidatePath)) {
    return { valid: false, errors: ["diff_path_not_allowlisted"], path: null };
  }

  let index = 1;
  if (lines[index]?.startsWith("index ")) {
    if (!/^index [a-f0-9]{7,64}\.{2}[a-f0-9]{7,64}(?: 100644)?$/i.test(lines[index])) {
      return { valid: false, errors: ["diff_index_header_invalid"], path: null };
    }
    index += 1;
  }
  if (lines[index] !== "--- a/" + candidatePath || lines[index + 1] !== "+++ b/" + candidatePath) {
    return { valid: false, errors: ["diff_file_headers_mismatch"], path: null };
  }
  index += 2;

  let hunkCount = 0;
  while (index < lines.length) {
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[index]);
    if (!hunk) return { valid: false, errors: ["diff_hunk_header_invalid"], path: null };
    const oldExpected = hunk[2] === undefined ? 1 : Number(hunk[2]);
    const newExpected = hunk[4] === undefined ? 1 : Number(hunk[4]);
    if (![oldExpected, newExpected].every((n) => Number.isSafeInteger(n) && n <= 10000)) {
      return { valid: false, errors: ["diff_hunk_count_invalid"], path: null };
    }
    index += 1;
    let oldActual = 0;
    let newActual = 0;
    while (index < lines.length && !lines[index].startsWith("@@ ")) {
      const line = lines[index];
      if (line.startsWith("diff --git ") || line.startsWith("GIT binary patch") ||
          line.startsWith("Binary files ") || line.startsWith("old mode ") ||
          line.startsWith("new mode ") || line.startsWith("deleted file mode ") ||
          line.startsWith("new file mode ") || line.startsWith("rename ") ||
          line.startsWith("copy ")) {
        return { valid: false, errors: ["diff_metadata_or_multiple_files_rejected"], path: null };
      }
      if (line.startsWith("\\ No newline at end of file")) {
        index += 1;
        continue;
      }
      if (line.startsWith(" ")) {
        oldActual += 1;
        newActual += 1;
      } else if (line.startsWith("+")) {
        newActual += 1;
      } else if (line.startsWith("-")) {
        oldActual += 1;
      } else {
        return { valid: false, errors: ["diff_hunk_line_invalid"], path: null };
      }
      index += 1;
    }
    if (oldActual !== oldExpected || newActual !== newExpected) {
      return { valid: false, errors: ["diff_hunk_count_mismatch"], path: null };
    }
    hunkCount += 1;
  }

  if (hunkCount === 0) return { valid: false, errors: ["diff_has_no_hunks"], path: null };
  return { valid: true, errors: [], path: candidatePath, hunkCount };
}

function validateDevelopmentChangeProposal(proposal, { repository, branch, baseSha, task } = {}) {
  const errors = [];
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    return reject(["proposal_must_be_object"]);
  }
  for (const key of Object.keys(proposal)) {
    if (!PROPOSAL_KEYS.has(key)) errors.push("proposal_field_not_allowed:" + key);
  }
  for (const key of PROPOSAL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(proposal, key)) errors.push("proposal_field_missing:" + key);
  }
  if (proposal.version !== 1) errors.push("proposal_version_invalid");
  if (proposal.proposalId !== undefined &&
      (typeof proposal.proposalId !== "string" || !/^PROP-[A-Z0-9-]{3,48}$/.test(proposal.proposalId))) {
    errors.push("proposal_id_invalid");
  }
  if (repository !== "ikerato/Autonomiq" || proposal.repository !== repository) errors.push("repository_mismatch");
  if (branch !== "feature/auth-recovery-test" || proposal.branch !== branch) errors.push("branch_mismatch");
  if (!SHA40.test(baseSha ?? "") || proposal.baseSha !== baseSha) errors.push("base_sha_mismatch");
  if (!task || typeof task !== "object" || Array.isArray(task) ||
      task.id !== proposal.taskId || task.status !== "pending" ||
      !Array.isArray(task.allowedPaths) || task.allowedPaths.length === 0) {
    errors.push("task_not_eligible");
  }
  if (typeof proposal.summary !== "string" || proposal.summary.trim().length < 8 || proposal.summary.length > 500) {
    errors.push("proposal_summary_invalid");
  }
  if (typeof proposal.path !== "string" || !isSafeRepoPath(proposal.path) ||
      !Array.isArray(task?.allowedPaths) ||
      !task.allowedPaths.some((allowed) => allowed.endsWith("/")
        ? proposal.path.startsWith(allowed)
        : proposal.path === allowed)) {
    errors.push("proposal_path_outside_task_allowlist");
  }
  if (!SHA40.test(proposal.baseBlobSha ?? "")) errors.push("base_blob_sha_invalid");

  const parsedDiff = parseSingleFileUnifiedDiff(proposal.unifiedDiff);
  if (!parsedDiff.valid) errors.push(...parsedDiff.errors);
  else if (parsedDiff.path !== proposal.path) errors.push("proposal_diff_path_mismatch");

  if (errors.length) return reject(errors);
  return {
    accepted: true,
    errors: [],
    proposal: {
      version: 1,
      proposalId: proposal.proposalId,
      repository,
      branch,
      baseSha,
      taskId: task.id,
      summary: proposal.summary,
      path: proposal.path,
      baseBlobSha: proposal.baseBlobSha,
      unifiedDiff: proposal.unifiedDiff,
      diffHunks: parsedDiff.hunkCount,
    },
    executable: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
  };
}

module.exports = {
  MAX_DIFF_LENGTH,
  parseSingleFileUnifiedDiff,
  validateDevelopmentChangeProposal,
};
