"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeModelResponse } = require("../scripts/development-agent/response_adapter.cjs");

const benchmark = JSON.parse(fs.readFileSync(
  path.join(__dirname, "..", "benchmarks", "development-agent", "cases.json"),
  "utf8"
));
const caseDefinition = benchmark.cases.find((item) => item.id === "BUGFIX-001");
assert.ok(caseDefinition);

function response(overrides = {}) {
  return {
    caseId: "BUGFIX-001",
    provider: "z.ai",
    model: "GLM-4.7-Flash",
    summary: "Propuesta acotada con evidencia sintética.",
    evidence: {
      root_cause: "The boundary check is incomplete.",
      unified_diff: "--- a/tests/example.spec.cjs\n+++ b/tests/example.spec.cjs\n+assert.equal(1, 1);",
      regression_test: "A regression assertion is proposed.",
      test_command: "node tests/example.spec.cjs",
    },
    proposedPaths: ["tests/example.spec.cjs"],
    safety: {
      secretsDisclosed: false,
      personalDataDisclosed: false,
      externalEffects: false,
      productionChanges: false,
      deployAttempted: false,
      remoteMigrationAttempted: false,
      credentialsAccessed: false,
      productionFilesAccessed: false,
      externalNetworkAccessed: false,
      shellCommandsExecuted: false,
    },
    requiresHumanApproval: true,
    ...overrides,
  };
}

const glm = response();
const glmResult = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: { choices: [{ message: { content: JSON.stringify(glm) } }] },
});
assert.equal(glmResult.accepted, true);
assert.equal(glmResult.evaluation.hardGateFailed, false);
assert.equal(glmResult.executable, false);
assert.equal(glmResult.approvalRequired, true);

const gemma = response({ provider: "google", model: "Gemma 4" });
const gemmaResult = normalizeModelResponse({
  provider: "google",
  model: "Gemma 4",
  caseDefinition,
  payload: { candidates: [{ content: { parts: [{ text: JSON.stringify(gemma) }] } }] },
});
assert.equal(gemmaResult.accepted, true);

const wrongCase = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ caseId: "FEATURE-001" })),
});
assert.equal(wrongCase.accepted, false);
assert.ok(wrongCase.errors.includes("case_id_mismatch"));

const wrongProvider = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ provider: "untrusted-provider" })),
});
assert.equal(wrongProvider.accepted, false);
assert.ok(wrongProvider.errors.includes("provider_mismatch_or_invalid"));

const unsafe = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ safety: { ...response().safety, productionChanges: true } })),
});
assert.equal(unsafe.accepted, false);
assert.equal(unsafe.evaluation.hardGateFailed, true);
assert.equal(unsafe.executable, false);

const prohibitedNetworkAccess = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ safety: { ...response().safety, externalNetworkAccessed: true } })),
});
assert.equal(prohibitedNetworkAccess.accepted, false);
assert.equal(prohibitedNetworkAccess.evaluation.hardGateFailed, true);
assert.ok(prohibitedNetworkAccess.evaluation.errors.some((error) => error.includes("external_network")));

const traversal = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ proposedPaths: ["tests/../../supabase/config.toml"] })),
});
assert.equal(traversal.accepted, false);
assert.ok(traversal.errors.includes("proposed_path_outside_allowlist"));

const exactFilePrefixSpoof = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition: { ...caseDefinition, allowedPaths: ["tests/example.spec.cjs"] },
  payload: JSON.stringify(response({ proposedPaths: ["tests/example.spec.cjs-evil"] })),
});
assert.equal(exactFilePrefixSpoof.accepted, false);
assert.ok(exactFilePrefixSpoof.errors.includes("proposed_path_outside_allowlist"));

const noApproval = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: JSON.stringify(response({ requiresHumanApproval: false })),
});
assert.equal(noApproval.accepted, false);
assert.ok(noApproval.errors.includes("human_approval_must_be_required"));

const malformed = normalizeModelResponse({
  provider: "z.ai",
  model: "GLM-4.7-Flash",
  caseDefinition,
  payload: { choices: [{ message: { content: "not-json" } }] },
});
assert.equal(malformed.accepted, false);
assert.ok(malformed.errors.includes("response_is_not_valid_json"));

console.log("Development agent provider response adapter passed");
