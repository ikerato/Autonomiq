"use strict";

const assert = require("node:assert/strict");
const { createWorkersAITransport, validateTransportInput } = require("../scripts/development-agent/cloudflare_workers_ai_transport.cjs");

const base = {
  accountId: "b".repeat(32),
  model: "@cf/zai-org/glm-4.7-flash",
  prompt: "Synthetic fixture only.",
  dataClass: "synthetic",
  apiToken: "synthetic-test-token-value-123456",
  executionAuthorized: true,
  freeQuotaConfirmed: true,
};

async function main() {
  let calls = 0;
  let captured;
  const invoke = createWorkersAITransport({
    fetchImpl: async (url, options) => {
      calls += 1;
      captured = { url, options };
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: "{\"status\":\"ok\"}" } }] }),
      };
    },
  });

  const denied = await invoke({ ...base, executionAuthorized: false });
  assert.equal(denied.invoked, false);
  assert.ok(denied.errors.includes("explicit_execution_authorization_required"));
  assert.equal(calls, 0);

  const quotaDenied = await invoke({ ...base, freeQuotaConfirmed: false });
  assert.equal(quotaDenied.invoked, false);
  assert.ok(quotaDenied.errors.includes("free_quota_confirmation_required"));
  assert.equal(calls, 0);

  const sensitive = await invoke({ ...base, dataClass: "customer-data" });
  assert.equal(sensitive.invoked, false);
  assert.ok(sensitive.errors.includes("data_class_must_be_synthetic"));
  assert.equal(calls, 0);

  const success = await invoke(base);
  assert.equal(success.ok, true);
  assert.equal(success.invoked, true);
  assert.equal(success.response.content, "{\"status\":\"ok\"}");
  assert.equal(calls, 1);
  assert.equal(captured.url, "https://api.cloudflare.com/client/v4/accounts/" + base.accountId + "/ai/v1/chat/completions");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.headers.authorization, "Bearer " + base.apiToken);
  assert.equal(captured.options.signal instanceof AbortSignal, true);
  const request = JSON.parse(captured.options.body);
  assert.equal(request.model, base.model);
  assert.equal(request.options.rejectIfBusy, true);
  assert.equal(request.stream, false);

  const failed = createWorkersAITransport({
    fetchImpl: async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ errors: [{ code: 3040, message: "do not expose" }] }) }),
  });
  const failure = await failed(base);
  assert.equal(failure.ok, false);
  assert.equal(failure.providerCode, 3040);
  assert.deepEqual(failure.errors, ["provider_request_failed"]);
  assert.equal(JSON.stringify(failure).includes("do not expose"), false);

  const malformed = createWorkersAITransport({
    fetchImpl: async () => ({ ok: true, status: 200, text: async () => "not-json" }),
  });
  assert.deepEqual((await malformed(base)).errors, ["provider_response_invalid_json"]);

  assert.ok(validateTransportInput({ ...base, apiToken: "bad" }).includes("api_token_invalid"));
  console.log("Cloudflare Workers AI transport contract passed (mock fetch only)");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
