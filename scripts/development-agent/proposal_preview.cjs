"use strict";

const crypto = require("node:crypto");
const { isSafeRepoPath } = require("./task_queue.cjs");
const { validateDevelopmentChangeProposal, parseSingleFileUnifiedDiff } = require("./proposal_contract.cjs");

const MAX_BASE_CONTENT_BYTES = 1024 * 1024;
const MAX_PREVIEW_CONTENT_BYTES = 1024 * 1024;

function gitBlobSha1(content) {
  if (typeof content !== "string") throw new TypeError("blob_content_invalid");
  return crypto.createHash("sha1")
    .update(Buffer.from(`blob ${Buffer.byteLength(content, "utf8")}\0`, "utf8"))
    .update(content, "utf8")
    .digest("hex");
}

function reject(errors) {
  return {
    accepted: false,
    errors: [...new Set(errors)],
    preview: null,
    executable: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
    filesWritten: 0,
  };
}

function applySingleFileProposalPreview({ proposal, repository, branch, baseSha, task, baseFile } = {}) {
  const errors = [];
  if (!baseFile || typeof baseFile !== "object" || Array.isArray(baseFile) ||
      Object.keys(baseFile).some((key) => !["path", "content"].includes(key)) ||
      typeof baseFile.path !== "string" || typeof baseFile.content !== "string") {
    return reject(["base_file_snapshot_invalid"]);
  }
  if (!isSafeRepoPath(baseFile.path)) errors.push("base_file_path_not_allowlisted");
  if (Buffer.byteLength(baseFile.content, "utf8") > MAX_BASE_CONTENT_BYTES ||
      baseFile.content.includes("\0") || baseFile.content.includes("\r")) {
    errors.push("base_file_content_invalid");
  }
  if (errors.length) return reject(errors);

  const actualBlobSha = gitBlobSha1(baseFile.content);
  if (proposal?.path !== baseFile.path) errors.push("base_file_path_mismatch");
  if (proposal?.baseBlobSha !== actualBlobSha) errors.push("base_blob_sha_mismatch");

  const validated = validateDevelopmentChangeProposal(proposal, { repository, branch, baseSha, task });
  if (!validated.accepted) errors.push(...validated.errors);
  if (errors.length) return reject(errors);

  const diff = proposal.unifiedDiff;
  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  const headerIndex = lines[1]?.startsWith("index ") ? 2 : 1;
  let index = headerIndex + 2;
  const source = baseFile.content.length === 0 ? [] : baseFile.content.split("\n");
  const hadTrailingNewline = baseFile.content.endsWith("\n");
  if (hadTrailingNewline) source.pop();
  const output = [];
  let sourceCursor = 0;
  let changedLines = 0;

  while (index < lines.length) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[index]);
    if (!match) return reject(["preview_hunk_header_invalid"]);
    const oldStart = Number(match[1]);
    const oldCount = match[2] === undefined ? 1 : Number(match[2]);
    const newStart = Number(match[3]);
    const newCount = match[4] === undefined ? 1 : Number(match[4]);
    const sourceStart = oldCount === 0 ? oldStart : oldStart - 1;
    if (![oldStart, oldCount, newStart, newCount, sourceStart].every(Number.isSafeInteger) ||
        sourceStart < sourceCursor || sourceStart > source.length ||
        oldCount > 10000 || newCount > 10000) {
      return reject(["preview_hunk_range_invalid"]);
    }
    output.push(...source.slice(sourceCursor, sourceStart));
    sourceCursor = sourceStart;
    index += 1;
    let consumedOld = 0;
    let producedNew = 0;

    while (index < lines.length && !lines[index].startsWith("@@ ")) {
      const line = lines[index];
      if (line.startsWith("\\ No newline at end of file")) {
        return reject(["preview_no_newline_marker_unsupported"]);
      }
      if (line.startsWith(" ")) {
        const expected = line.slice(1);
        if (source[sourceCursor] !== expected) return reject(["preview_context_mismatch"]);
        output.push(expected);
        sourceCursor += 1;
        consumedOld += 1;
        producedNew += 1;
      } else if (line.startsWith("-")) {
        const expected = line.slice(1);
        if (source[sourceCursor] !== expected) return reject(["preview_removal_mismatch"]);
        sourceCursor += 1;
        consumedOld += 1;
        changedLines += 1;
      } else if (line.startsWith("+")) {
        output.push(line.slice(1));
        producedNew += 1;
        changedLines += 1;
      } else {
        return reject(["preview_hunk_line_invalid"]);
      }
      index += 1;
    }

    if (consumedOld !== oldCount || producedNew !== newCount) {
      return reject(["preview_hunk_count_mismatch"]);
    }
    const expectedNewStart = newCount === 0 ? output.length : output.length - newCount + 1;
    if (newStart !== expectedNewStart) return reject(["preview_new_line_range_mismatch"]);
  }

  output.push(...source.slice(sourceCursor));
  if (changedLines === 0) return reject(["preview_contains_no_changes"]);
  const previewContent = output.join("\n") + (hadTrailingNewline ? "\n" : "");
  if (Buffer.byteLength(previewContent, "utf8") > MAX_PREVIEW_CONTENT_BYTES) {
    return reject(["preview_content_too_large"]);
  }

  const parsed = parseSingleFileUnifiedDiff(diff);
  if (!parsed.valid || parsed.path !== baseFile.path) return reject(["preview_diff_invalid"]);
  return {
    accepted: true,
    errors: [],
    preview: {
      path: baseFile.path,
      baseBlobSha: actualBlobSha,
      proposedBlobSha: gitBlobSha1(previewContent),
      content: previewContent,
      changedLines,
      diffHunks: parsed.hunkCount,
    },
    executable: false,
    approvalRequired: true,
    sideEffectsPerformed: false,
    filesWritten: 0,
  };
}

module.exports = {
  MAX_BASE_CONTENT_BYTES,
  MAX_PREVIEW_CONTENT_BYTES,
  gitBlobSha1,
  applySingleFileProposalPreview,
};
