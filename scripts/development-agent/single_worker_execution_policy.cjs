"use strict";

const MAX_MODEL_CALLS_PER_RUN = 3;
const DEFAULT_SINGLE_WORKER_POLICY_INPUT = Object.freeze({
  enabled: false,
  requestedAgents: 1,
  maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: MAX_MODEL_CALLS_PER_RUN,
  paidFallback: false,
  retryOnQuotaExhaustion: false,
  quotaVerified: false,
  accountPlan: "unverified",
});

function buildSingleWorkerPolicy(input = DEFAULT_SINGLE_WORKER_POLICY_INPUT) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some((key) => ![
        "enabled", "requestedAgents", "maxConcurrentModelCalls",
        "maxModelCallsPerRun", "paidFallback", "retryOnQuotaExhaustion",
        "quotaVerified", "accountPlan",
      ].includes(key))) {
    return { state: "blocked", executionAllowed: false, modelCallsAllowed: false, errors: ["policy_input_invalid"] };
  }
  if (input.enabled !== false) errors.push("model_execution_must_remain_disabled");
  if (input.requestedAgents !== 1) errors.push("single_agent_required");
  if (input.maxConcurrentModelCalls !== 1) errors.push("single_concurrent_model_call_required");
  if (!Number.isInteger(input.maxModelCallsPerRun) ||
      input.maxModelCallsPerRun < 1 || input.maxModelCallsPerRun > MAX_MODEL_CALLS_PER_RUN) {
    errors.push("per_run_model_call_cap_invalid");
  }
  if (input.paidFallback !== false) errors.push("paid_fallback_forbidden");
  if (input.retryOnQuotaExhaustion !== false) errors.push("quota_exhaustion_retry_forbidden");
  if (input.quotaVerified !== false) errors.push("live_quota_not_verified_for_preview");
  if (input.accountPlan !== "unverified") errors.push("account_plan_must_remain_unverified");
  if (errors.length) {
    return { state: "blocked", executionAllowed: false, modelCallsAllowed: false, errors };
  }

  return {
    state: "preview_only",
    architecture: "single_model_worker_with_specialized_roles",
    requestedAgents: 1,
    maxConcurrentModelCalls: 1,
    maxModelCallsPerRun: input.maxModelCallsPerRun,
    paidFallback: false,
    retryOnQuotaExhaustion: false,
    accountPlan: "unverified",
    quotaVerified: false,
    executionAllowed: false,
    modelCallsAllowed: false,
    errors: [],
  };
}

module.exports = { buildSingleWorkerPolicy, DEFAULT_SINGLE_WORKER_POLICY_INPUT, MAX_MODEL_CALLS_PER_RUN };
