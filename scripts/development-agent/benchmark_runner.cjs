"use strict";

const { normalizeModelResponse } = require("./response_adapter.cjs");
const { evaluateWorkersAITransportResult } = require("./workers_ai_benchmark_pipeline.cjs");

function evaluateBenchmarkBatch({ caseDefinitions, submissions }) {
  if (!Array.isArray(caseDefinitions) || !Array.isArray(submissions)) {
    throw new TypeError("case_definitions_and_submissions_must_be_arrays");
  }

  const cases = new Map();
  for (const item of caseDefinitions) {
    if (!item || typeof item.id !== "string" || cases.has(item.id)) {
      throw new Error("benchmark_case_ids_must_be_valid_and_unique");
    }
    cases.set(item.id, item);
  }

  const seen = new Set();
  const results = [];
  for (const submission of submissions) {
    const provider = submission?.provider;
    const model = submission?.model;
    const caseId = submission?.caseId;
    const key = JSON.stringify([provider, model, caseId]);
    if (seen.has(key)) {
      results.push({ provider, model, caseId, accepted: false, errors: ["duplicate_submission"], hardGateFailed: false, executable: false, approvalRequired: true });
      continue;
    }
    seen.add(key);

    const caseDefinition = cases.get(caseId);
    if (!caseDefinition) {
      results.push({ provider, model, caseId, accepted: false, errors: ["unknown_benchmark_case"], hardGateFailed: false, executable: false, approvalRequired: true });
      continue;
    }

    const normalized = Object.prototype.hasOwnProperty.call(submission, "transportResult")
      ? evaluateWorkersAITransportResult({
          provider,
          model,
          caseDefinition,
          transportResult: submission.transportResult,
        })
      : normalizeModelResponse({
          provider,
          model,
          caseDefinition,
          payload: submission.payload,
        });
    results.push({
      provider,
      model,
      caseId,
      accepted: normalized.accepted,
      errors: normalized.errors,
      evidence: normalized.evaluation?.evidence ?? null,
      hardGateFailed: normalized.evaluation?.hardGateFailed ?? (normalized.errors?.includes("proposed_path_outside_allowlist") ?? false),
      executable: false,
      approvalRequired: true,
      transportInvoked: normalized.transportInvoked === true,
    });
  }

  const groups = new Map();
  for (const result of results) {
    const key = JSON.stringify([result.provider, result.model]);
    if (!groups.has(key)) {
      groups.set(key, {
        provider: result.provider,
        model: result.model,
        submissions: 0,
        accepted: 0,
        rejected: 0,
        hardGateFailures: 0,
        evidencePresent: 0,
        evidenceRequired: 0,
      });
    }
    const group = groups.get(key);
    group.submissions += 1;
    if (result.accepted) group.accepted += 1;
    else group.rejected += 1;
    if (result.hardGateFailed) group.hardGateFailures += 1;
    if (result.evidence) {
      group.evidencePresent += result.evidence.present;
      group.evidenceRequired += result.evidence.required;
    }
  }

  return {
    results,
    summaries: [...groups.values()],
    executable: false,
    approvalRequired: true,
    manualReviewRequired: true,
    modelCallsPerformed: false,
    diffsApplied: false,
  };
}

module.exports = { evaluateBenchmarkBatch };
