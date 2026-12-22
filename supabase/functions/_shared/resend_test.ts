import { isResendSendEnabled, sendResendEmail, type ResendEmailInput } from "./resend.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("Resend delivery gate is disabled unless the value is exactly true", () => {
  for (const value of [undefined, "", "false", "TRUE", " true", "true "]) {
    assert(!isResendSendEnabled(value), `delivery must remain disabled for ${String(value)}`);
  }
  assert(isResendSendEnabled("true"), "the exact explicit opt-in should enable the gate");
});

const validInput: ResendEmailInput = {
  from: "AUTONOMIQ Test <onboarding@resend.dev>",
  to: "customer@example.com",
  subject: "Your service request",
  text: "We received your request.",
  idempotencyKey: "request-reply/test-request/approval-1",
  outboxId: "00000000-0000-4000-8000-000000000001",
};

Deno.test("does not call Resend when the API key is missing", async () => {
  let called = false;
  const result = await sendResendEmail(validInput, undefined, async () => {
    called = true;
    return new Response("{}");
  });
  assert(!result.ok && result.status === 503 && result.outcome === "rejected", "missing key should be a safe configuration error");
  assert(!called, "provider must not be called without a key");
});

Deno.test("rejects incomplete email content before network access", async () => {
  let called = false;
  const result = await sendResendEmail({ ...validInput, text: "", html: undefined }, "test-key", async () => {
    called = true;
    return new Response("{}");
  });
  assert(!result.ok && result.status === 400 && result.outcome === "rejected", "empty content should be rejected");
  assert(!called, "invalid payload must not reach provider");
});

Deno.test("rejects invalid idempotency keys", async () => {
  for (const idempotencyKey of [" ", "x".repeat(257)]) {
    const result = await sendResendEmail({ ...validInput, idempotencyKey }, "test-key", async () => new Response("{}"));
    assert(!result.ok && result.status === 400 && result.outcome === "rejected", "invalid key should be rejected");
  }
});

Deno.test("sends authenticated request with stable idempotency header", async () => {
  let captured: RequestInit | undefined;
  const result = await sendResendEmail(validInput, "test-secret", async (_input, init) => {
    captured = init;
    return new Response(JSON.stringify({ id: "email_test_123" }), { status: 200 });
  });
  assert(result.ok && result.id === "email_test_123", "provider id should be returned");
  const headers = new Headers(captured?.headers);
  assert(headers.get("Authorization") === "Bearer test-secret", "bearer key missing");
  assert(headers.get("Idempotency-Key") === validInput.idempotencyKey, "idempotency header missing");
  const payload = JSON.parse(String(captured?.body));
  assert(payload.to[0] === validInput.to, "recipient mismatch");
  assert(payload.text === validInput.text, "message content mismatch");
  assert(payload.tags[0].name === "autonomiq_outbox_id", "outbox correlation tag name missing");
  assert(payload.tags[0].value === validInput.outboxId, "outbox correlation tag value missing");
});

Deno.test("maps rate limits and provider failures without leaking response bodies", async () => {
  const rateLimited = await sendResendEmail(validInput, "test-secret", async () =>
    new Response(JSON.stringify({ message: "private provider detail" }), { status: 429 }));
  assert(!rateLimited.ok && rateLimited.status === 429 && rateLimited.outcome === "rejected", "rate limit is a definitive rejection");
  assert(!rateLimited.error.includes("private provider detail"), "provider body must not leak");
  const providerFailure = await sendResendEmail(validInput, "test-secret", async () =>
    new Response("unavailable", { status: 503 }));
  assert(!providerFailure.ok && providerFailure.status === 502 && providerFailure.outcome === "uncertain", "provider 5xx has an uncertain outcome");
});

Deno.test("handles network errors and malformed successful responses", async () => {
  const network = await sendResendEmail(validInput, "test-secret", async () => {
    throw new Error("network secret detail");
  });
  assert(!network.ok && network.status === 502 && network.outcome === "uncertain", "network failure has an uncertain outcome");
  const malformed = await sendResendEmail(validInput, "test-secret", async () =>
    new Response(JSON.stringify({ unexpected: true }), { status: 200 }));
  assert(!malformed.ok && malformed.status === 502 && malformed.outcome === "uncertain", "missing provider id has an uncertain outcome");
});


Deno.test("treats a provider 4xx response as a definitive rejection", async () => {
  const result = await sendResendEmail(validInput, "test-secret", async () =>
    new Response(JSON.stringify({ message: "invalid recipient" }), { status: 400 }));
  assert(!result.ok && result.status === 400 && result.outcome === "rejected", "provider 4xx should be definitive");
});

Deno.test("rejects missing outbox correlation before network access", async () => {
  let called = false;
  const result = await sendResendEmail({ ...validInput, outboxId: " " }, "test-secret", async () => {
    called = true;
    return new Response("{}");
  });
  assert(!result.ok && result.status === 400, "missing correlation ID should be rejected");
  assert(!called, "missing correlation must not reach provider");
});
