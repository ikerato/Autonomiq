import {
  AUTONOMIQ_OUTBOX_TAG,
  parseResendEmailEvent,
} from "./resend_webhook.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sampleEvent(overrides: Record<string, unknown> = {}) {
  return {
    type: "email.sent",
    created_at: "2026-12-22T12:00:00.000Z",
    data: {
      email_id: "resend_email_123",
      to: ["customer@example.com"],
      tags: { [AUTONOMIQ_OUTBOX_TAG]: "123e4567-e89b-42d3-a456-426614174000" },
    },
    ...overrides,
  };
}

Deno.test("parses a documented single-recipient Resend event and correlation tag", () => {
  const result = parseResendEmailEvent(sampleEvent());
  assert(result.ok, "valid event should parse");
  assert(result.event.emailId === "resend_email_123", "provider ID mismatch");
  assert(result.event.recipient === "customer@example.com", "recipient mismatch");
  assert(result.event.outboxId === "123e4567-e89b-42d3-a456-426614174000", "outbox correlation mismatch");
});

Deno.test("rejects unknown event types", () => {
  const result = parseResendEmailEvent(sampleEvent({ type: "contact.updated" }));
  assert(!result.ok && result.reason === "unsupported_event_type", "non-email event must be rejected");
});

Deno.test("rejects malformed envelopes and timestamps", () => {
  assert(!parseResendEmailEvent(null).ok, "null event must be rejected");
  assert(!parseResendEmailEvent(sampleEvent({ created_at: "not-a-date" })).ok, "invalid timestamp must be rejected");
  assert(!parseResendEmailEvent(sampleEvent({ data: null })).ok, "missing data must be rejected");
});

Deno.test("rejects missing provider ID, multiple recipients, and missing correlation", () => {
  assert(!parseResendEmailEvent(sampleEvent({
    data: { email_id: "", to: ["customer@example.com"], tags: { [AUTONOMIQ_OUTBOX_TAG]: "123e4567-e89b-42d3-a456-426614174000" } },
  })).ok, "missing provider ID must be rejected");

  assert(!parseResendEmailEvent(sampleEvent({
    data: { email_id: "email-1", to: ["a@example.com", "b@example.com"], tags: { [AUTONOMIQ_OUTBOX_TAG]: "123e4567-e89b-42d3-a456-426614174000" } },
  })).ok, "multiple recipients must be rejected");

  assert(!parseResendEmailEvent(sampleEvent({
    data: { email_id: "email-1", to: ["customer@example.com"], tags: {} },
  })).ok, "missing correlation tag must be rejected");
});

Deno.test("rejects malformed tags and invalid recipient values", () => {
  assert(!parseResendEmailEvent(sampleEvent({
    data: { email_id: "email-1", to: ["customer@example.com"], tags: [] },
  })).ok, "array tags must be rejected");

  assert(!parseResendEmailEvent(sampleEvent({
    data: { email_id: "email-1", to: ["not-an-email"], tags: { [AUTONOMIQ_OUTBOX_TAG]: "123e4567-e89b-42d3-a456-426614174000" } },
  })).ok, "invalid recipient must be rejected");
});
