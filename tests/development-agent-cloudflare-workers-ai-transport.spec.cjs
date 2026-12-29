"use strict";

const assert = require("node:assert/strict");
const {
  createWorkersAITransport,
  validateTransportInput,
  validateReservation,
} = require("../scripts/development-agent/cloudflare_workers_ai_transport.cjs");

const base = {
  accountId: "b".repeat(32),
  model: "@cf/zai-org/glm-4.7-flash",
  prompt: "Synthetic fixture only.",
  dataClass: "synthetic",
  apiToken: "synthetic-test-token-value-123456",
  maxTokens: 128,
};
let clock = 100000;
function budget(overrides = {}) {
  const calls = { reserved: [], settled: [] };
  return {
    calls,
    controller: {
      reserve: async (request) => {
        calls.reserved.push(request);
        return {
          ok: true,
          reservationId: "reservation_test_0001",
          model: request.model,
          maxPromptChars: 16000,
          maxOutputTokens: 128,
          expiresAt: clock + 30000,
          ...overrides.reservation,
        };
      },
      settle: async (entry) => {
        calls.settled.push(entry);
        if (overrides.settleError) throw new Error("synthetic ledger unavailable");
      },
    },
  };
}

async function main() {
  let calls = 0;
  let captured;
  const noBudget = createWorkersAITransport({
    now: () => clock,
    fetchImpl: async () => { calls += 1; throw new Error("must not reach network"); },
  });
  const deniedWithoutLedger = await noBudget(base);
  assert.equal(deniedWithoutLedger.invoked, false);
  assert.deepEqual(deniedWithoutLedger.errors, ["authoritative_usage_budget_required"]);
  assert.equal(calls, 0);

  const fakeLegacyFlags = await noBudget({ ...base, executionAuthorized: true, freeQuotaConfirmed: true });
  assert.equal(fakeLegacyFlags.invoked, false);
  assert.deepEqual(fakeLegacyFlags.errors, ["request_invalid"]);

  const reservationFailure = createWorkersAITransport({
    now: () => clock,
    usageBudget: { reserve: async () => ({ ok: false }), settle: async () => {} },
    fetchImpl: async () => { calls += 1; },
  });
  const reserveDenied = await reservationFailure(base);
  assert.equal(reserveDenied.invoked, false);
  assert.deepEqual(reserveDenied.errors, ["budget_reservation_denied"]);
  assert.equal(calls, 0);

  const throwingReserve = createWorkersAITransport({
    now: () => clock,
    usageBudget: { reserve: async () => { throw new Error("synthetic"); }, settle: async () => {} },
    fetchImpl: async () => { calls += 1; },
  });
  assert.deepEqual((await throwingReserve(base)).errors, ["budget_reservation_unavailable"]);
  assert.equal(calls, 0);

  const mismatchedBudget = budget({ reservation: { model: "@cf/google/gemma-4-26b-a4b-it" } });
  const mismatchTransport = createWorkersAITransport({ now: () => clock, usageBudget: mismatchedBudget.controller, fetchImpl: async () => { calls += 1; } });
  assert.deepEqual((await mismatchTransport(base)).errors, ["budget_model_mismatch"]);
  assert.equal(calls, 0);

  const sensitive = budget();
  const sensitiveTransport = createWorkersAITransport({ now: () => clock, usageBudget: sensitive.controller, fetchImpl: async () => { calls += 1; } });
  const sensitiveResult = await sensitiveTransport({ ...base, dataClass: "customer-data" });
  assert.equal(sensitiveResult.invoked, false);
  assert.ok(sensitiveResult.errors.includes("data_class_must_be_synthetic"));
  assert.equal(sensitive.calls.reserved.length, 0);
  assert.equal(calls, 0);

  const successBudget = budget();
  const invoke = createWorkersAITransport({
    now: () => clock,
    usageBudget: successBudget.controller,
    fetchImpl: async (url, options) => {
      calls += 1;
      captured = { url, options };
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          choices: [{ message: { content: "{\"status\":\"ok\"}" } }],
          usage: { prompt_tokens: 45, completion_tokens: 22 },
        }),
      };
    },
  });
  const success = await invoke(base);
  assert.equal(success.ok, true);
  assert.equal(success.invoked, true);
  assert.equal(success.response.content, "{\"status\":\"ok\"}");
  assert.deepEqual(success.reportedUsage, { promptTokens: 45, completionTokens: 22 });
  assert.equal(calls, 1);
  assert.equal(captured.url, "https://api.cloudflare.com/client/v4/accounts/" + base.accountId + "/ai/v1/chat/completions");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.authorization, "Bearer " + base.apiToken);
  assert.equal(captured.options.signal instanceof AbortSignal, true);
  const request = JSON.parse(captured.options.body);
  assert.equal(request.model, base.model);
  assert.equal(request.max_tokens, 128);
  assert.equal(request.options.rejectIfBusy, true);
  assert.equal(request.stream, false);
  assert.equal(successBudget.calls.reserved.length, 1);
  assert.equal(successBudget.calls.settled.length, 1);
  assert.equal(successBudget.calls.settled[0].reservationId, "reservation_test_0001");
  assert.equal(successBudget.calls.settled[0].outcome, "success");

  const rateBudget = budget();
  const failed = createWorkersAITransport({
    now: () => clock,
    usageBudget: rateBudget.controller,
    fetchImpl: async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ errors: [{ code: 3040, message: "do not expose" }] }) }),
  });
  const failure = await failed(base);
  assert.equal(failure.ok, false);
  assert.equal(failure.providerCode, 3040);
  assert.deepEqual(failure.errors, ["provider_request_failed"]);
  assert.equal(JSON.stringify(failure).includes("do not expose"), false);
  assert.equal(rateBudget.calls.settled.length, 1);
  assert.equal(rateBudget.calls.settled[0].outcome, "quota_or_rate_limited");

  const malformedBudget = budget();
  const malformed = createWorkersAITransport({
    now: () => clock,
    usageBudget: malformedBudget.controller,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "not-json" }),
  });
  assert.deepEqual((await malformed(base)).errors, ["provider_response_invalid_json"]);
  assert.equal(malformedBudget.calls.settled[0].outcome, "invalid_response");

  const settleFailureBudget = budget({ settleError: true });
  const settleFailure = createWorkersAITransport({
    now: () => clock,
    usageBudget: settleFailureBudget.controller,
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: "ok" } }] }) }),
  });
  assert.deepEqual((await settleFailure(base)).errors, ["usage_ledger_settlement_failed"]);
  assert.equal(settleFailureBudget.calls.settled.length, 1);

  const expired = validateReservation({
    ok: true, reservationId: "reservation_test_0002", model: base.model,
    maxPromptChars: 100, maxOutputTokens: 128, expiresAt: clock,
  }, base, clock);
  assert.equal(expired, "budget_reservation_expired_or_invalid");
  assert.ok(validateTransportInput({ ...base, apiToken: "bad" }).includes("api_token_invalid"));
  console.log("Cloudflare Workers AI transport budget-reservation contract passed (mock fetch only)");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
