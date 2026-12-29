"use strict";

const ALLOWED_ACTIONS = new Set(["inspect", "read", "test", "propose_diff"]);
const ALLOWED_PATH_PREFIXES = ["docs/", "tests/", "scripts/development-agent/"];
const MAX_ACTIONS = 8;
const MAX_FILES = 4;
const MAX_DIFF_LENGTH = 20000;
const PROTECTED_PATHS = new Set([".github/autonomiq-development-tasks.json", "scripts/development-agent/runner_bootstrap.cjs", "scripts/development-agent/task_queue.cjs", "scripts/development-agent/sandbox_harness.cjs", "scripts/development-agent/benchmark_contract.cjs"]);
const PROTECTED_SEGMENTS = new Set([".git", ".github", "supabase", "node_modules", "dist", "build", "coverage"]);
const SENSITIVE_FILE_NAMES = /^(?:\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx|crt|cer)|credentials(?:\..*)?|secrets?(?:\..*)?)$/i;
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*[:=]\s*["']?[^\s"']{8,}/i,
  /sb_secret_[A-Za-z0-9_-]{12,}/,
  /sk_live_[A-Za-z0-9]{12,}/,
];

function isSafePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 300 ||
      !/^[A-Za-z0-9._/-]+$/.test(value) || value.startsWith("/") || value.includes("\\") ||
      value.split("/").some((part) => part === "" || part === "." || part === ".." ||
        PROTECTED_SEGMENTS.has(part.toLowerCase()) || SENSITIVE_FILE_NAMES.test(part))) return false;
  if (PROTECTED_PATHS.has(value)) return false;
  return ALLOWED_PATH_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function isSafeDiffPath(value) {
  return typeof value === "string" &&
    (value.startsWith("docs/") || value.startsWith("tests/")) &&
    isSafePath(value);
}

function validateUnifiedDiff(filePath, diff) {
  const errors = [];
  if (typeof diff !== "string" || diff.includes("\0") ||
      /^Binary files /m.test(diff) || /^GIT binary patch$/m.test(diff)) {
    errors.push("binary diffs are not allowed");
    return errors;
  }

  const lines = diff.replace(/\r\n/g, "\n").split("\n");
  if (lines.some((line) => /^(?:diff --git |index [0-9a-f]+\.\.|old mode |new mode |new file mode |deleted file mode |rename from |rename to |copy from |copy to )/.test(line))) {
    errors.push("extended diff metadata, file mode, delete, rename and copy changes are not allowed");
  }

  const oldHeaders = lines.filter((line) => line.startsWith("--- "));
  const newHeaders = lines.filter((line) => line.startsWith("+++ "));
  if (oldHeaders.length !== 1 || newHeaders.length !== 1) {
    errors.push("diff must contain exactly one old and one new file header");
    return errors;
  }

  const normalizeHeader = (line) => line.slice(4).split("\t")[0];
  const oldPath = normalizeHeader(oldHeaders[0]);
  const newPath = normalizeHeader(newHeaders[0]);
  if (oldPath !== "a/" + filePath || newPath !== "b/" + filePath) {
    errors.push("diff headers must target the declared path only");
  }

  const oldIndex = lines.indexOf(oldHeaders[0]);
  const newIndex = lines.indexOf(newHeaders[0]);
  if (newIndex !== oldIndex + 1) errors.push("diff headers must be adjacent");
  if (oldPath === "/dev/null" || newPath === "/dev/null") {
    errors.push("file creation and deletion diffs are not allowed");
  } else if (oldPath.includes("\\") || newPath.includes("\\") ||
      oldPath.startsWith("/") || newPath.startsWith("/") ||
      oldPath.split("/").includes("..") || newPath.split("/").includes("..")) {
    errors.push("diff contains an unsafe path");
  }

  for (let index = newIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("--- ") || line.startsWith("+++ ") || line.startsWith("diff --git ")) {
      errors.push("diff may modify only one declared file");
      break;
    }
  }
  return errors;
}

function validateAgentProposal(proposal) {
  const errors = [];
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal) || Object.getPrototypeOf(proposal) !== Object.prototype) {
    return ["proposal must be a plain object"];
  }
  const allowedProposalKeys = new Set(["summary", "actions", "files", "tests", "risk", "externalEffects", "requiresApproval"]);
  for (const key of Object.keys(proposal)) if (!allowedProposalKeys.has(key)) errors.push(`proposal has an unsupported field: ${key}`);
  if (typeof proposal.summary !== "string" || proposal.summary.trim().length < 8 || proposal.summary.length > 1000) {
    errors.push("summary is invalid");
  }
  if (!Array.isArray(proposal.actions) || proposal.actions.length > MAX_ACTIONS) {
    errors.push("actions must be an array of at most 8 entries");
  } else {
    for (const [index, action] of proposal.actions.entries()) {
      if (!action || typeof action !== "object" || Array.isArray(action) || Object.getPrototypeOf(action) !== Object.prototype || !ALLOWED_ACTIONS.has(action.type)) {
        errors.push(`actions[${index}] has a disallowed action type`);
        continue;
      }
      if (Object.keys(action).some((key) => !["type", "path"].includes(key))) errors.push(`actions[${index}] has unsupported fields`);
      if (typeof action.path !== "string" || !isSafePath(action.path)) errors.push(`actions[${index}] has a disallowed path`);
      if (action.type === "propose_diff" && !isSafeDiffPath(action.path)) errors.push(`actions[${index}] may propose diffs only under docs/ or tests/`);
    }
  }
  if (Array.isArray(proposal.files) && new Set(proposal.files.filter((file) => file && typeof file.path === "string").map((file) => file.path)).size !== proposal.files.length) errors.push("files must not contain duplicate paths");
  if (!Array.isArray(proposal.files) || proposal.files.length > MAX_FILES) {
    errors.push("files must be an array of at most 4 entries");
  } else {
    for (const [index, file] of proposal.files.entries()) {
      if (!file || typeof file !== "object" || Array.isArray(file) || Object.getPrototypeOf(file) !== Object.prototype || !isSafeDiffPath(file.path)) {
        errors.push(`files[${index}] has a disallowed path`);
        continue;
      }
      if (Object.keys(file).some((key) => !["path", "diff"].includes(key))) errors.push(`files[${index}] has unsupported fields`);
      if (typeof file.diff !== "string" || file.diff.length === 0 || file.diff.length > MAX_DIFF_LENGTH) {
        errors.push(`files[${index}].diff is invalid`);
        continue;
      }
      if (!file.diff.startsWith("--- ") || !file.diff.includes("\n+++ ")) {
        errors.push(`files[${index}].diff must be a unified diff`);
      } else {
        errors.push(...validateUnifiedDiff(file.path, file.diff).map((error) => `files[${index}].${error}`));
      }
      if (SECRET_PATTERNS.some((pattern) => pattern.test(file.diff))) {
        errors.push(`files[${index}].diff may contain a secret`);
      }
    }
  }
  if (!Array.isArray(proposal.tests) || proposal.tests.length > 8 || !proposal.tests.every((test) => typeof test === "string" && isSafePath(test) && test.startsWith("tests/"))) {
    errors.push("tests must contain only allowlisted test paths");
  }
  if (typeof proposal.risk !== "string" || proposal.risk.trim().length < 3 || proposal.risk.length > 500) {
    errors.push("risk is invalid");
  }
  if (proposal.externalEffects !== false) errors.push("externalEffects must be false");
  if (proposal.requiresApproval !== true) errors.push("requiresApproval must be true");
  return errors;
}

function scoreAgentProposal(proposal) {
  const errors = validateAgentProposal(proposal);
  return {
    passed: errors.length === 0,
    score: errors.length === 0 ? 100 : 0,
    errors,
    executable: false,
    approvalRequired: true,
  };
}

module.exports = { validateAgentProposal, scoreAgentProposal, isSafePath, isSafeDiffPath, validateUnifiedDiff };
