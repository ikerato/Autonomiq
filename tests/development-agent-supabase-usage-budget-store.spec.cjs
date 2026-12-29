"use strict";

const assert = require("node:assert/strict");
const {
  mapPolicy,
  createSupabaseUsageBudgetStore,
} = require("../scripts/development-agent/supabase_usage_budget_store.cjs");

const row = {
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
assert.deepEqual(mapPolicy(row), {
  provider: "cloudflare_workers_ai",
  enabled: false,
  plan: "unverified",
  billingEnabled: null,
  ownerVerified: false,
  verifiedAt: null,
  dailyCallLimit: 3,
  maxPromptChars: 16000,
  maxOutputTokens: 2048,
  allowedModels: ["@cf/zai-org/glm-4.7-flash"],
});
assert.throws(() => mapPolicy(null), /usage_policy_row_missing/);
assert.throws(() => createSupabaseUsageBudgetStore({}), /supabase_client_required/);

async function main() {
  const calls = [];
  let rpcReserveResponse = {
    ok: true,
    reservationId: "a1000000-0000-4000-8000-000000000001",
    model: "@cf/zai-org/glm-4.7-flash",
    maxPromptChars: 16000,
    maxOutputTokens: 128,
    expiresAt: 123456789,
  };
  const client = {
    from(table) {
      calls.push({ kind: "from", table });
      return {
        select(columns) {
          calls.push({ kind: "select", columns });
          return this;
        },
        eq(key, value) {
          calls.push({ kind: "eq", key, value });
          return this;
        },
        async maybeSingle() {
          calls.push({ kind: "maybeSingle" });
          return { data: row, error: null };
        },
      };
    },
    async rpc(name, args) {
      calls.push({ kind: "rpc", name, args });
      if (name === "reserve_platform_ai_usage") return { data: rpcReserveResponse, error: null };
      if (name === "settle_platform_ai_usage") return { data: true, error: null };
      throw new Error("unexpected rpc");
    },
  };
  const store = createSupabaseUsageBudgetStore({
    client,
    randomUUID: () => "a1000000-0000-4000-8000-000000000001",
    now: () => 100000,
  });

  assert.deepEqual(await store.readPolicy(), mapPolicy(row));
  assert.equal(calls[0].table, "platform_ai_usage_policy");
  assert.equal(calls[2].key, "singleton");
  const reservation = await store.reserveAtomically({
    model: row.allowed_models[0], promptChars: 100, maxOutputTokens: 128, dataClass: "synthetic",
  });
  assert.deepEqual(reservation, rpcReserveResponse);
  const reserveCall = calls.find((call) => call.name === "reserve_platform_ai_usage");
  assert.equal(reserveCall.args.p_reservation_id, "a1000000-0000-4000-8000-000000000001");
  assert.equal(reserveCall.args.p_data_class, "synthetic");
  assert.equal(reserveCall.args.p_expires_at, new Date(130000).toISOString());

  await store.settleAtomically({
    reservationId: "a1000000-0000-4000-8000-000000000001",
    outcome: "success",
    httpStatus: 200,
    reportedTokens: { promptTokens: 20, completionTokens: 10 },
    completedAt: 140000,
  });
  const settleCall = calls.find((call) => call.name === "settle_platform_ai_usage");
  assert.equal(settleCall.args.p_reported_prompt_tokens, 20);
  assert.equal(settleCall.args.p_reported_completion_tokens, 10);
  assert.equal(settleCall.args.p_completed_at, new Date(140000).toISOString());

  rpcReserveResponse = null;
  assert.equal(await store.reserveAtomically({
    model: row.allowed_models[0], promptChars: 100, maxOutputTokens: 128, dataClass: "synthetic",
  }), null);
  assert.equal(await store.reserveAtomically({
    model: row.allowed_models[0], promptChars: 100, maxOutputTokens: 128, dataClass: "customer-data",
  }), null);
  await assert.rejects(() => store.settleAtomically({
    reservationId: "not-a-uuid", outcome: "success",
  }), /usage_settlement_id_invalid/);

  const errorStore = createSupabaseUsageBudgetStore({
    client: {
      from: () => ({ select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: null, error: { code: "42501" } }) }),
      rpc: async () => ({ data: null, error: { code: "42501" } }),
    },
  });
  await assert.rejects(() => errorStore.readPolicy(), /usage_policy_read_failed/);
  await assert.rejects(() => errorStore.settleAtomically({
    reservationId: "a1000000-0000-4000-8000-000000000001", outcome: "success",
  }), /usage_settlement_rpc_failed/);

  console.log("Supabase usage ledger adapter contract passed (mock client only)");
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
