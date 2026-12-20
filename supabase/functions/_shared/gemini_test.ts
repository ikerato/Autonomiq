import { getGeminiProviderError, parseGeminiAnalysis } from "./gemini.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function payload(text: string): unknown {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}
const valid = JSON.stringify({ language: "en", category: "Plumbing", priority: "medium", summary: "Tap is leaking.", reply: "Thanks for contacting us. We will review your request." });

Deno.test("parses valid Gemini output and bounds persisted fields", () => {
  const result = parseGeminiAnalysis(payload(valid));
  assert(result.ok, "valid analysis should pass");
  assert(result.value.language === "en" && result.value.priority === "medium", "enum values mismatch");
  const long = payload(JSON.stringify({ language: "es", category: "c".repeat(150), priority: "low", summary: "s".repeat(250), reply: "r".repeat(1600) }));
  const bounded = parseGeminiAnalysis(long);
  assert(bounded.ok, "long valid fields should be bounded");
  assert(bounded.value.category.length === 100 && bounded.value.summary.length === 200 && bounded.value.reply.length === 1500, "field bounds mismatch");
});

Deno.test("rejects empty and malformed provider payloads", () => {
  for (const value of [null, {}, { candidates: [] }, { candidates: [{ content: { parts: [] } }] }]) assert(!parseGeminiAnalysis(value).ok, "empty payload must fail");
  const malformed = parseGeminiAnalysis(payload("{not-json"));
  assert(!malformed.ok && malformed.reason === "invalid JSON", "malformed JSON must fail");
});

Deno.test("rejects missing fields, wrong types, and unsupported enum values", () => {
  const cases = [
    { language: "xx", category: "Plumbing", priority: "low", summary: "s", reply: "r" },
    { language: "en", category: "Plumbing", priority: "urgent", summary: "s", reply: "r" },
    { language: "en", category: "", priority: "low", summary: "s", reply: "r" },
    { language: "en", category: "Plumbing", priority: "low", summary: "", reply: "r" },
    { language: "en", category: "Plumbing", priority: "low", summary: "s", reply: "" },
    { language: "en", category: 12, priority: "low", summary: "s", reply: "r" },
  ];
  for (const value of cases) assert(!parseGeminiAnalysis(payload(JSON.stringify(value))).ok, "invalid fields must fail");
});

Deno.test("maps rate limits and provider failures safely", () => {
  assert(getGeminiProviderError(429).status === 429, "429 must remain distinct");
  assert(getGeminiProviderError(503).status === 502, "provider 5xx must map to 502");
  assert(getGeminiProviderError(400).status === 502, "other provider errors must map to 502");
});
