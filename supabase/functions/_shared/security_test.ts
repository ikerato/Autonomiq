import {
  buildCorsHeaders,
  parseAllowedOrigins,
  parseRequiredAllowedOrigins,
  parseJsonObject,
  validateRequestId,
} from "./security.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("accepts a valid JSON object", () => {
  const result = parseJsonObject('{"request_id":"abc"}');
  assert(result.ok && result.value.request_id === "abc", "valid object should parse");
});

Deno.test("rejects malformed JSON", () => {
  const result = parseJsonObject('{"request_id":');
  assert(!result.ok && result.error.includes("valid JSON"), "malformed JSON should fail");
});

Deno.test("rejects arrays, null, and primitive JSON values", () => {
  for (const raw of ["[]", "null", "42", '"text"']) {
    const result = parseJsonObject(raw);
    assert(!result.ok, raw + " should not be accepted as an object");
  }
});

Deno.test("accepts a bounded non-empty request id", () => {
  const result = validateRequestId({ request_id: "request-123" });
  assert(result.ok && result.value === "request-123", "valid request id should pass");
});

Deno.test("rejects missing, blank, non-string, and oversized request ids", () => {
  for (const body of [{}, { request_id: "  " }, { request_id: 123 }, { request_id: "x".repeat(101) }]) {
    const result = validateRequestId(body);
    assert(!result.ok, "invalid request id should fail");
  }
});

Deno.test("uses localhost as the safe default origin", () => {
  const origins = parseAllowedOrigins(undefined);
  assert(origins.length === 1 && origins[0] === "http://localhost:8005", "default origin mismatch");
});

Deno.test("parses configured origins without whitespace", () => {
  const origins = parseAllowedOrigins("https://app.example.com, https://staging.example.com ");
  assert(origins.length === 2, "expected two origins");
  assert(origins[0] === "https://app.example.com", "first origin mismatch");
  assert(origins[1] === "https://staging.example.com", "second origin mismatch");
});

Deno.test("adds CORS allow-origin only for an exact configured origin", () => {
  const allowed = ["https://app.example.com"];
  const accepted = buildCorsHeaders(new Request("https://edge.example.com", {
    headers: { Origin: "https://app.example.com" },
  }), allowed);
  const rejected = buildCorsHeaders(new Request("https://edge.example.com", {
    headers: { Origin: "https://evil.example.com" },
  }), allowed);
  assert(accepted["Access-Control-Allow-Origin"] === "https://app.example.com", "allowed origin missing");
  assert(!("Access-Control-Allow-Origin" in rejected), "unlisted origin must not be allowed");
  assert(!("Access-Control-Allow-Origin" in buildCorsHeaders(new Request("https://edge.example.com"), allowed)), "requests without Origin must not receive allow-origin");
});


Deno.test("email CORS configuration fails closed when no origins are configured", () => {
  const missing = parseRequiredAllowedOrigins(undefined);
  const configured = parseRequiredAllowedOrigins("https://ikerato.github.io/Autonomiq-preview/, https://app.example.test");
  assert(missing.length === 0, "email origins must not silently fall back to localhost");
  assert(configured.length === 2, "configured origins should be parsed");
  assert(configured[0] === "https://ikerato.github.io/Autonomiq-preview/", "preview origin mismatch");
});
