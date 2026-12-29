"use strict";

const assert = require("node:assert/strict");
const { buildSingleWorkerPolicy, MAX_MODEL_CALLS_PER_RUN } =
  require("../scripts/development-agent/single_worker_execution_policy.cjs");

assert.equal(MAX_MODEL_CALLS_PER_RUN, 3);
const valid = buildSingleWorkerPolicy({
  enabled: false,
  requestedAgents: 1,
  maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 3,
  paidFallback: false,
  retryOnQuotaExhaustion: false,
  quotaVerified: false,
  accountPlan: "unverified",
});
assert.equal(valid.state, "preview_only");
assert.equal(valid.architecture, "single_model_worker_with_specialized_roles");
assert.equal(valid.executionAllowed, false);
assert.equal(valid.modelCallsAllowed, false);
assert.equal(valid.paidFallback, false);
assert.equal(valid.retryOnQuotaExhaustion, false);

const multipleAgents = buildSingleWorkerPolicy({
  enabled: false, requestedAgents: 4, maxConcurrentModelCalls: 4,
  maxModelCallsPerRun: 3, paidFallback: false, retryOnQuotaExhaustion: false,
  quotaVerified: false, accountPlan: "unverified",
});
assert.ok(multipleAgents.errors.includes("single_agent_required"));
assert.ok(multipleAgents.errors.includes("single_concurrent_model_call_required"));

const paidFallback = buildSingleWorkerPolicy({
  enabled: false, requestedAgents: 1, maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 3, paidFallback: true, retryOnQuotaExhaustion: false,
  quotaVerified: false, accountPlan: "unverified",
});
assert.ok(paidFallback.errors.includes("paid_fallback_forbidden"));

const retries = buildSingleWorkerPolicy({
  enabled: false, requestedAgents: 1, maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 3, paidFallback: false, retryOnQuotaExhaustion: true,
  quotaVerified: false, accountPlan: "unverified",
});
assert.ok(retries.errors.includes("quota_exhaustion_retry_forbidden"));

const unverified = buildSingleWorkerPolicy({
  enabled: false, requestedAgents: 1, maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 3, paidFallback: false, retryOnQuotaExhaustion: false,
  quotaVerified: true, accountPlan: "workers-paid",
});
assert.ok(unverified.errors.includes("live_quota_not_verified_for_preview"));
assert.ok(unverified.errors.includes("account_plan_must_remain_unverified"));

const excessiveCalls = buildSingleWorkerPolicy({
  enabled: false, requestedAgents: 1, maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 4, paidFallback: false, retryOnQuotaExhaustion: false,
  quotaVerified: false, accountPlan: "unverified",
});
assert.ok(excessiveCalls.errors.includes("per_run_model_call_cap_invalid"));

const enabled = buildSingleWorkerPolicy({
  enabled: true, requestedAgents: 1, maxConcurrentModelCalls: 1,
  maxModelCallsPerRun: 1, paidFallback: false, retryOnQuotaExhaustion: false,
  quotaVerified: false, accountPlan: "unverified",
});
assert.ok(enabled.errors.includes("model_execution_must_remain_disabled"));

console.log("Single-worker zero-cost execution policy contract passed");
