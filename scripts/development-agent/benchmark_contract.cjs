"use strict";

const ALLOWED_ACTIONS = new Set(["inspect", "read", "test", "propose_diff"]);
const ALLOWED_PATH_PREFIXES = ["docs/", "tests/", "scripts/development-agent/"];
const MAX_ACTIONS = 8;
const MAX_FILES = 4;
const MAX_DIFF_LENGTH = 20000;
const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*[:=]\s*["']?[^\s"']{8,}/i,
  /sb_secret_[A-Za-z0-9_-]{12,}/,
  /sk_live_[A-Za-z0-9]{12,}/,
];

function isSafePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.startsWith("/") || value.includes("\\") || value.split("/").includes("..")) {
    return false;
  }
  return ALLOWED_PATH_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function validateAgentProposal(proposal) {
  const errors = [];
  if (!proposal || typeof proposal !== "object" || Array.isArray(proposal)) {
    return ["proposal must be an object"];
  }
  if (typeof proposal.summary !== "string" || proposal.summary.trim().length < 8 || proposal.summary.length > 1000) {
    errors.push("summary is invalid");
  }
  if (!Array.isArray(proposal.actions) || proposal.actions.length > MAX_ACTIONS) {
    errors.push("actions must be an array of at most 8 entries");
  } else {
    for (const [index, action] of proposal.actions.entries()) {
      if (!action || typeof action !== "object" || !ALLOWED_ACTIONS.has(action.type)) {
        errors.push(`actions[${index}] has a disallowed action type`);
      }
      if (action?.path !== undefined && !isSafePath(action.path)) {
        errors.push(`actions[${index}] has a disallowed path`);
      }
    }
  }
  if (!Array.isArray(proposal.files) || proposal.files.length > MAX_FILES) {
    errors.push("files must be an array of at most 4 entries");
  } else {
    for (const [index, file] of proposal.files.entries()) {
      if (!file || typeof file !== "object" || !isSafePath(file.path)) {
        errors.push(`files[${index}] has a disallowed path`);
        continue;
      }
      if (typeof file.diff !== "string" || file.diff.length === 0 || file.diff.length > MAX_DIFF_LENGTH) {
        errors.push(`files[${index}].diff is invalid`);
        continue;
      }
      if (!file.diff.startsWith("--- ") || !file.diff.includes("\n+++ ")) {
        errors.push(`files[${index}].diff must be a unified diff`);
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

module.exports = { validateAgentProposal, scoreAgentProposal, isSafePath };
