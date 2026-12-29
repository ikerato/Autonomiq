"use strict";

const assert = require("node:assert/strict");
const {
  EXECUTION_HARD_LOCKED,
  MAX_DAILY_MODEL_CALLS,
  validateAuthoritativePolicy,
  createUsageBudgetController,
} = require("../scripts/development-agent/usage_budget_controller.cjs");

assert.equal(EXECUTION_HARD_LOCKED, true);
assert.equal(MAX_DAILY_MODEL_CALLS, 3);

const basePolicy = {
  enabled: false,
  provider: "cloudflare_workers_ai",
  plan: "unverified",
  billingEnabled: null,
  ownerVerified: false,
  verifiedAt: null,
  dailyCallLimit: 3,
  maxPromptChars: 16000,
  maxOutputTokens: 2048,
  allowedModels: ["@cf/zai-org/glm-4.7-flash"],
};
assert.deepEqual(validateAuthoritativePolicy(basePolicy), []);

assert.ok(validateAuthoritativePolicy({ ...basePolicy, enabled: true }).includes("usage_policy_must_remain_disabled"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, plan: "workers_paid" }).includes("provider_plan_must_remain_unverified"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, billingEnabled: true }).includes("billing_state_must_remain_unverified"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, ownerVerified: true }).includes("owner_verification_not_available"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, dailyCallLimit: 4 }).includes("daily_call_limit_invalid"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, maxOutputTokens: 4096 }).includes("daily_output_limit_invalid"));
assert.ok(validateAuthoritativePolicy({ ...basePolicy, unexpected: "ignored" }).includes("usage_policy_invalid"));

async function main() {
  const noStore = createUsageBudgetController();
  assert.deepEqual(await noStore.reserve({
    model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic",
  }), { ok: false, reason: "durable_usage_store_required" });
  await assert.rejects(() => noStore.settle({
    reservationId: "reservation_test_0001", outcome: "success",
  }), /durable_usage_store_required/);

  let reads = 0, reserves = 0, settlements = [];
  const store = {
    readPolicy: async () => { reads += 1; return basePolicy; },
    reserveAtomically: async () => { reserves += 1; throw new Error("must remain hard locked"); },
    settleAtomically: async (entry) => { settlements.push(entry); },
  };
  const controller = createUsageBudgetController({ store });
  const denied = await controller.reserve({
    model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic",
  });
  assert.deepEqual(denied, { ok: false, reason: "model_execution_hard_locked" });
  assert.equal(reads, 1);
  assert.equal(reserves, 0);

  await controller.settle({
    reservationId: "reservation_test_0001",
    outcome: "quota_or_rate_limited",
    httpStatus: 429,
    reportedTokens: { promptTokens: 50, completionTokens: 10 },
    completedAt: 12345,
  });
  assert.deepEqual(settlements, [{
    reservationId: "reservation_test_0001",
    outcome: "quota_or_rate_limited",
    httpStatus: 429,
    reportedTokens: { promptTokens: 50, completionTokens: 10 },
    completedAt: 12345,
  }]);

  const invalidRequest = await controller.reserve({
    model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "customer-data",
  });
  assert.deepEqual(invalidRequest, { ok: false, reason: "usage_request_invalid" });

  const modelDenied = await controller.reserve({
    model: "@cf/unknown/model", promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic",
  });
  assert.deepEqual(modelDenied, { ok: false, reason: "usage_model_not_allowlisted" });

  const promptDenied = await createUsageBudgetController({
    store: { ...store, readPolicy: async () => ({ ...basePolicy, maxPromptChars: 10 }) },
  }).reserve({ model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic" });
  assert.deepEqual(promptDenied, { ok: false, reason: "usage_prompt_limit_exceeded" });

  const outputDenied = await createUsageBudgetController({
    store: { ...store, readPolicy: async () => ({ ...basePolicy, maxOutputTokens: 50 }) },
  }).reserve({ model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic" });
  assert.deepEqual(outputDenied, { ok: false, reason: "usage_output_limit_exceeded" });

  const policyFailure = createUsageBudgetController({
    store: { ...store, readPolicy: async () => ({ ...basePolicy, plan: "workers_paid" }) },
  });
  const unverified = await policyFailure.reserve({
    model: basePolicy.allowedModels[0], promptChars: 20, maxOutputTokens: 100, dataClass: "synthetic",
  });
  assert.equal(unverified.ok, false);
  assert.equal(unverified.reason, "usage_policy_not_verified");

  console.log("Usage budget controller hard-lock contract passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
