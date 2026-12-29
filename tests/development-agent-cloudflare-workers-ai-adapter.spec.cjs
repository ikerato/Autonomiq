"use strict";

const assert = require("node:assert/strict");
const {
  ALLOWED_MODELS,
  MAX_PROMPT_CHARS,
  MAX_OUTPUT_TOKENS,
  REQUEST_TIMEOUT_MS,
  buildWorkersAIRequest,
} = require("../scripts/development-agent/cloudflare_workers_ai_adapter.cjs");

const accountId = "a".repeat(32);
const prompt = "Synthetic benchmark case only.";
for (const model of ALLOWED_MODELS) {
  const result = buildWorkersAIRequest({ accountId, model, prompt, dataClass: "synthetic" });
  assert.equal(result.accepted, true);
  assert.equal(result.executable, false);
  assert.equal(result.networkCallPerformed, false);
  assert.equal(result.credentialsRead, false);
  assert.equal(result.request.method, "POST");
  assert.match(result.request.url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[a-f0-9]{32}\/ai\/v1\/chat\/completions$/);
  assert.equal(result.request.body.model, model);
  assert.equal(result.request.body.stream, false);
  assert.equal(result.request.body.temperature, 0);
  assert.deepEqual(result.request.body.options, { rejectIfBusy: true });
  assert.equal(result.request.body.max_tokens, 1024);
  assert.equal(result.request.timeoutMs, REQUEST_TIMEOUT_MS);
  assert.equal(Object.keys(result.request.headers).some((key) => /authorization|token|api-key/i.test(key)), false);
}

assert.equal(buildWorkersAIRequest({ accountId: "bad", model: [...ALLOWED_MODELS][0], prompt, dataClass: "synthetic" }).accepted, false);
assert.ok(buildWorkersAIRequest({ accountId, model: "untrusted/model", prompt, dataClass: "synthetic" }).errors.includes("model_not_allowlisted"));
assert.ok(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt: " ", dataClass: "synthetic" }).errors.includes("prompt_length_invalid"));
assert.ok(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt: "x".repeat(MAX_PROMPT_CHARS + 1), dataClass: "synthetic" }).errors.includes("prompt_length_invalid"));
assert.ok(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt, dataClass: "synthetic", maxTokens: 0 }).errors.includes("max_tokens_out_of_range"));
assert.ok(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt, dataClass: "synthetic", maxTokens: MAX_OUTPUT_TOKENS + 1 }).errors.includes("max_tokens_out_of_range"));
assert.ok(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt }).errors.includes("data_class_must_be_synthetic"));
assert.equal(buildWorkersAIRequest({ accountId, model: [...ALLOWED_MODELS][0], prompt, dataClass: "synthetic", maxTokens: 512 }).request.body.max_tokens, 512);

console.log("Cloudflare Workers AI offline request contract passed");
