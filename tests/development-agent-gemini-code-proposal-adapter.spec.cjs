"use strict";

const assert = require("node:assert/strict");
const {
  buildGeminiCodeProposalRequest,
  normalizeGeminiCodeProposal,
  MODEL,
  ENDPOINT,
} = require("../scripts/development-agent/gemini_code_proposal_adapter.cjs");
const { gitBlobSha1 } = require("../scripts/development-agent/proposal_preview.cjs");

const baseSha = "a".repeat(40);
const content = "alpha\nbeta\n";
const task = {
  id: "DEVAGENT-GEMINI-001",
  status: "pending",
  description: "Improve the wording of this documentation section.",
  acceptanceCriteria: ["Keep the meaning unchanged", "Use concise wording"],
  allowedPaths: ["docs/"],
};
const baseFile = {
  path: "docs/README.md",
  content,
  baseBlobSha: gitBlobSha1(content),
};
const input = {
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  task,
  baseFile,
};
const unifiedDiff = [
  "diff --git a/docs/README.md b/docs/README.md",
  "--- a/docs/README.md",
  "+++ b/docs/README.md",
  "@@ -1,2 +1,2 @@",
  " alpha",
  "-beta",
  "+beta changed",
].join("\n");
function payload(overrides = {}) {
  return {
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            summary: "Clarify the second documentation line.",
            path: "docs/README.md",
            unifiedDiff,
            risk: "Low risk: wording-only documentation adjustment.",
            ...overrides,
          }),
        }],
      },
    }],
  };
}

const request = buildGeminiCodeProposalRequest(input);
assert.equal(request.accepted, true);
assert.equal(request.provider, "gemini");
assert.equal(request.model, MODEL);
assert.equal(request.request.url, ENDPOINT);
assert.equal(request.request.method, "POST");
assert.equal(request.request.headers["x-goog-api-key"], undefined);
assert.equal(JSON.stringify(request.request.body).includes("apiKey"), false);
assert.equal(request.credentialsRead, false);
assert.equal(request.networkCallPerformed, false);
assert.equal(request.modelCallsAllowed, false);
assert.equal(request.modelCallPerformed, false);
assert.equal(request.executionAllowed, false);
assert.equal(request.approvalRequired, true);
assert.equal(request.request.body.generationConfig.responseMimeType, "application/json");
assert.equal(request.request.body.generationConfig.temperature, 0);
assert.deepEqual(
  Object.keys(request.request.body.generationConfig.responseSchema.properties).sort(),
  ["path", "risk", "summary", "unifiedDiff"].sort(),
);

const normalized = normalizeGeminiCodeProposal({ payload: payload(), input });
assert.equal(normalized.accepted, true, JSON.stringify(normalized));
assert.equal(normalized.state, "awaiting_workspace_validation");
assert.equal(normalized.proposal.repository, "ikerato/Autonomiq");
assert.equal(normalized.proposal.branch, "feature/auth-recovery-test");
assert.equal(normalized.proposal.baseSha, baseSha);
assert.equal(normalized.proposal.taskId, task.id);
assert.equal(normalized.proposal.path, baseFile.path);
assert.equal(normalized.proposal.baseBlobSha, baseFile.baseBlobSha);
assert.match(normalized.proposal.proposalId, /^PROP-GEM-[A-F0-9]{16}$/);
assert.equal(normalized.preview.proposedBlobSha.length, 40);
assert.equal(normalized.modelCallsAllowed, false);
assert.equal(normalized.modelCallPerformed, false);
assert.equal(normalized.executionAllowed, false);
assert.equal(normalized.approvalRequired, true);
assert.equal(normalized.sideEffectsPerformed, false);

const invalidJson = normalizeGeminiCodeProposal({
  payload: { candidates: [{ content: { parts: [{ text: "not json" }] } }] },
  input,
});
assert.equal(invalidJson.accepted, false);
assert.ok(invalidJson.errors.includes("gemini_response_json_invalid"));

const extraField = normalizeGeminiCodeProposal({
  payload: payload({ command: "git push" }),
  input,
});
assert.equal(extraField.accepted, false);
assert.ok(extraField.errors.includes("gemini_response_schema_invalid"));

const wrongPath = normalizeGeminiCodeProposal({
  payload: payload({ path: "tests/attacker.spec.cjs" }),
  input,
});
assert.equal(wrongPath.accepted, false);
assert.ok(wrongPath.errors.includes("gemini_proposal_fields_invalid"));

const multiFileDiff = unifiedDiff + "\ndiff --git a/tests/another.spec.cjs b/tests/another.spec.cjs\n--- a/tests/another.spec.cjs\n+++ b/tests/another.spec.cjs\n@@ -1 +1 @@\n-a\n+b";
const multiFile = normalizeGeminiCodeProposal({
  payload: payload({ unifiedDiff: multiFileDiff }),
  input,
});
assert.equal(multiFile.accepted, false);

const secretDiff = normalizeGeminiCodeProposal({
  payload: payload({ unifiedDiff: unifiedDiff + "\n+api_key=abcdefgh123456" }),
  input,
});
assert.equal(secretDiff.accepted, false);
assert.ok(secretDiff.errors.includes("gemini_proposal_secret_pattern_rejected"));

const wrongBranch = buildGeminiCodeProposalRequest({ ...input, branch: "main" });
assert.equal(wrongBranch.accepted, false);
assert.ok(wrongBranch.errors.includes("branch_not_allowed"));

const wrongBlob = buildGeminiCodeProposalRequest({
  ...input, baseFile: { ...baseFile, baseBlobSha: "b".repeat(40) },
});
assert.equal(wrongBlob.accepted, false);
assert.ok(wrongBlob.errors.includes("base_file_blob_mismatch"));

const sensitiveFile = buildGeminiCodeProposalRequest({
  ...input,
  baseFile: { path: "docs/secrets.md", content, baseBlobSha: baseFile.baseBlobSha },
});
assert.equal(sensitiveFile.accepted, false);

const sensitiveContent = buildGeminiCodeProposalRequest({
  ...input,
  baseFile: {
    path: "docs/README.md",
    content: "api_key=abcdefgh123456",
    baseBlobSha: gitBlobSha1("api_key=abcdefgh123456"),
  },
});
assert.equal(sensitiveContent.accepted, false);
assert.ok(sensitiveContent.errors.includes("base_file_sensitive_content_rejected"));

const markdownFence = normalizeGeminiCodeProposal({
  payload: { candidates: [{ content: { parts: [{ text: "```json\n" + JSON.stringify({
    summary: "Clarify docs line.", path: "docs/README.md", unifiedDiff, risk: "Low risk",
  }) + "\n```" }] } }] },
  input,
});
assert.equal(markdownFence.accepted, false);

console.log("Gemini code proposal adapter contract passed (no model call performed)");
