"use strict";

const assert = require("node:assert/strict");
const { createSupabaseUsageBudgetStore } = require("../scripts/development-agent/supabase_usage_budget_store.cjs");
const { createUsageBudgetController, EXECUTION_HARD_LOCKED } = require("../scripts/development-agent/usage_budget_controller.cjs");
const { createWorkersAITransport } = require("../scripts/development-agent/cloudflare_workers_ai_transport.cjs");

const policyRow = {
  provider: "cloudflare_workers_ai",
  enabled: false,
  plan_status: "unverified",
  billing_enabled: null,
  owner_verified: false,
  verified_at: null,
  daily_call_limit: 3,
  max_prompt_chars: 16000,
  max_output_tokens: 2048,
  allowed_models: ["@cf/zai-org/glm-4.7-flash"],
};

async function main() {
  let fetchCalls = 0;
  let reserveRpcCalls = 0;
  let settleRpcCalls = 0;
  const supabaseClient = {
    from(table) {
      assert.equal(table, "platform_ai_usage_policy");
      return {
        select() { return this; },
        eq(key, value) { assert.equal(key, "singleton"); assert.equal(value, true); return this; },
        maybeSingle: async () => ({ data: policyRow, error: null }),
      };
    },
    async rpc(name) {
      if (name === "reserve_platform_ai_usage") reserveRpcCalls += 1;
      if (name === "settle_platform_ai_usage") settleRpcCalls += 1;
      return { data: null, error: null };
    },
  };
  const store = createSupabaseUsageBudgetStore({ client: supabaseClient });
  const usageBudget = createUsageBudgetController({ store });
  const invoke = createWorkersAITransport({
    usageBudget,
    fetchImpl: async () => {
      fetchCalls += 1;
      throw new Error("provider network must remain unreachable");
    },
  });

  assert.equal(EXECUTION_HARD_LOCKED, true);
  const result = await invoke({
    accountId: "b".repeat(32),
    model: "@cf/zai-org/glm-4.7-flash",
    prompt: "Synthetic test prompt only.",
    dataClass: "synthetic",
    apiToken: "synthetic-test-token-value-123456",
    maxTokens: 128,
  });

  assert.equal(result.ok, false);
  assert.equal(result.invoked, false);
  assert.deepEqual(result.errors, ["budget_model_execution_hard_locked"]);
  assert.equal(fetchCalls, 0, "Cloudflare must not be contacted while policy is unverified");
  assert.equal(reserveRpcCalls, 0, "reservation RPC remains unreachable under hard lock");
  assert.equal(settleRpcCalls, 0, "no settlement exists without a provider request");
  console.log("Supabase-to-Workers-AI budget gate integration passed (mock Supabase only; provider not invoked)");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
