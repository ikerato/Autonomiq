import { normalizeWhatsAppWebhookEvents } from "./whatsapp_webhook_events.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const baseEnvelope: {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      field: string;
      value: {
        messages: Array<Record<string, unknown>>;
        statuses: Array<Record<string, unknown>>;
      };
    }>;
  }>;
} = {
  object: "whatsapp_business_account",
  entry: [{
    id: "123456789012345",
    changes: [{
      field: "messages",
      value: {
        messages: [{ id: "wamid.message-1", timestamp: "1798286400", type: "text", text: { body: "private message" } }],
        statuses: [{
          id: "wamid.outbound-1",
          status: "delivered",
          timestamp: "1798286401",
          recipient_id: "15550002222",
        }],
      },
    }],
  }],
};

Deno.test("normalizes each inbound message and status into privacy-minimized descriptors", async () => {
  const events = await normalizeWhatsAppWebhookEvents(baseEnvelope);
  assert(events?.length === 2, "one message and one status should produce two descriptors");
  assert(events[0].eventType === "message.received", "incoming message type mismatch");
  assert(events[1].eventType === "message.status.delivered", "status type mismatch");
  for (const event of events) {
    assert(/^[0-9a-f]{64}$/.test(event.eventKey), "event key must be SHA-256");
    assert(/^[0-9a-f]{64}$/.test(event.payloadSha256), "payload digest must be SHA-256");
    assert(!("payload" in event) && !("text" in event), "descriptor must not contain message content");
    assert(event.providerMessageId.length > 0, "provider message ID is required");
  }
});

Deno.test("repeated provider message delivery produces the same event key", async () => {
  const first = await normalizeWhatsAppWebhookEvents(baseEnvelope);
  const retry = await normalizeWhatsAppWebhookEvents(structuredClone(baseEnvelope));
  assert(first?.[0].eventKey === retry?.[0].eventKey, "same provider message must deduplicate");
});

Deno.test("status identity includes status, timestamp, recipient, and WABA", async () => {
  const original = await normalizeWhatsAppWebhookEvents(baseEnvelope);
  const changedStatus = structuredClone(baseEnvelope);
  changedStatus.entry[0].changes[0].value.statuses[0].status = "read";
  const changedTimestamp = structuredClone(baseEnvelope);
  changedTimestamp.entry[0].changes[0].value.statuses[0].timestamp = "1798286402";
  const changedRecipient = structuredClone(baseEnvelope);
  changedRecipient.entry[0].changes[0].value.statuses[0].recipient_id = "15550003333";
  const changedAccount = structuredClone(baseEnvelope);
  changedAccount.entry[0].id = "999999999999999";
  assert(original?.[1].eventKey !== (await normalizeWhatsAppWebhookEvents(changedStatus))?.[1].eventKey, "status change must have a new key");
  assert(original?.[1].eventKey !== (await normalizeWhatsAppWebhookEvents(changedTimestamp))?.[1].eventKey, "timestamp change must have a new key");
  assert(original?.[1].eventKey !== (await normalizeWhatsAppWebhookEvents(changedRecipient))?.[1].eventKey, "recipient change must have a new key");
  assert(original?.[1].eventKey !== (await normalizeWhatsAppWebhookEvents(changedAccount))?.[1].eventKey, "account change must have a new key");
});

Deno.test("rebatched provider events retain their individual identities", async () => {
  const one = structuredClone(baseEnvelope);
  one.entry[0].changes[0].value.statuses = [];
  const two = structuredClone(baseEnvelope);
  two.entry[0].changes[0].value.messages = [];
  const combined = await normalizeWhatsAppWebhookEvents(baseEnvelope);
  const first = await normalizeWhatsAppWebhookEvents(one);
  const second = await normalizeWhatsAppWebhookEvents(two);
  assert(combined?.[0].eventKey === first?.[0].eventKey, "message key must not depend on batch");
  assert(combined?.[1].eventKey === second?.[0].eventKey, "status key must not depend on batch");
});

Deno.test("supports business-scoped user IDs when phone identity is unavailable", async () => {
  const bsuid = structuredClone(baseEnvelope);
  delete bsuid.entry[0].changes[0].value.messages[0].from;
  bsuid.entry[0].changes[0].value.messages[0].from_user_id = "US.13491208655302741918";
  const events = await normalizeWhatsAppWebhookEvents(bsuid);
  assert(events?.[0].eventType === "message.received", "BSUID-only message should normalize");

  const status = structuredClone(baseEnvelope);
  delete status.entry[0].changes[0].value.statuses[0].recipient_id;
  status.entry[0].changes[0].value.statuses[0].recipient_participant_user_id = "US.13491208655302741918";
  const statusEvents = await normalizeWhatsAppWebhookEvents(status);
  assert(statusEvents?.[1].eventType === "message.status.delivered", "BSUID status recipient should normalize");
});

Deno.test("rejects malformed, unsupported, or empty event envelopes", async () => {
  assert(await normalizeWhatsAppWebhookEvents(null) === null, "null must fail");
  assert(await normalizeWhatsAppWebhookEvents({ ...baseEnvelope, object: "wrong" }) === null, "wrong object must fail");
  assert(await normalizeWhatsAppWebhookEvents({ ...baseEnvelope, entry: [] }) === null, "empty entries must fail");
  const unsupported = structuredClone(baseEnvelope);
  unsupported.entry[0].changes[0].field = "account_update";
  assert(await normalizeWhatsAppWebhookEvents(unsupported) === null, "unsupported change field must fail closed");
  const empty = structuredClone(baseEnvelope);
  empty.entry[0].changes[0].value.messages = [];
  empty.entry[0].changes[0].value.statuses = [];
  assert(await normalizeWhatsAppWebhookEvents(empty) === null, "empty events must fail");
});

Deno.test("rejects invalid provider identifiers, timestamps, and status values", async () => {
  const badMessage = structuredClone(baseEnvelope);
  badMessage.entry[0].changes[0].value.messages[0].id = "";
  assert(await normalizeWhatsAppWebhookEvents(badMessage) === null, "empty message ID must fail");
  const badTimestamp = structuredClone(baseEnvelope);
  badTimestamp.entry[0].changes[0].value.messages[0].timestamp = "not-a-timestamp";
  assert(await normalizeWhatsAppWebhookEvents(badTimestamp) === null, "invalid timestamp must fail");
  const badStatus = structuredClone(baseEnvelope);
  badStatus.entry[0].changes[0].value.statuses[0].status = "unknown";
  assert(await normalizeWhatsAppWebhookEvents(badStatus) === null, "unknown status must fail");
});

Deno.test("rejects batches above 1000 events", async () => {
  const tooMany = structuredClone(baseEnvelope);
  tooMany.entry[0].changes[0].value.messages = Array.from({ length: 1001 }, (_, i) => ({
    id: `wamid.${i}`, timestamp: "1798286400", type: "text",
  }));
  assert(await normalizeWhatsAppWebhookEvents(tooMany) === null, "oversized event batch must fail");
});
