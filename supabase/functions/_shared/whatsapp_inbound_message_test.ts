import { decodeWhatsAppInboundMessage } from "./whatsapp_inbound_message.ts";
import { encryptWhatsAppEventPayload } from "./whatsapp_event_encryption.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const encryptionKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const keyVersion = "test-v1";
const timestamp = "1798300800";
const eventTimestamp = new Date(Number(timestamp) * 1000).toISOString();

async function makeStored(message: Record<string, unknown>) {
  const payload = {
    waba_id: "123456789012345",
    phone_number_id: "987654321098765",
    field: "messages",
    contact_name: "Alex Example",
    event: message,
  };
  return {
    eventType: "message.received",
    providerMessageId: String(message.id ?? "wamid.test"),
    eventTimestamp,
    encryptedPayload: await encryptWhatsAppEventPayload(payload, encryptionKey, keyVersion),
  };
}

Deno.test("decrypts a text message into a minimal contact and request descriptor", async () => {
  const stored = await makeStored({
    id: "wamid.text-1", from: "15550002222", timestamp, type: "text",
    text: { body: "Necesito presupuesto para reparar una persiana." },
  });
  const decoded = await decodeWhatsAppInboundMessage(stored, encryptionKey, keyVersion);
  assert(decoded?.phoneNumber === "15550002222", "phone should be extracted");
  assert(decoded?.providerUserId === "15550002222", "phone should be used as provider identity");
  assert(decoded?.contactName === "Alex Example", "matched profile name should be extracted");
  assert(decoded?.textBody === "Necesito presupuesto para reparar una persiana.", "text body should be extracted");
  assert(decoded?.messageKind === "text" && !decoded.requiresManualReview, "plain text can enter the later processing queue");
  assert(!("event" in decoded), "original provider payload must not be returned");
});

Deno.test("supports business-scoped IDs when the sender phone is not provided", async () => {
  const stored = await makeStored({
    id: "wamid.bsuid-1", from_user_id: "US.13491208655302741918",
    timestamp, type: "text", text: { body: "Hola" },
  });
  const decoded = await decodeWhatsAppInboundMessage(stored, encryptionKey, keyVersion);
  assert(decoded?.providerUserId === "US.13491208655302741918", "BSUID should be the stable contact identity");
  assert(decoded?.phoneNumber === undefined, "missing phone should stay missing");
  assert(decoded?.textBody === "Hola", "text should still be available");
});

Deno.test("extracts interactive replies but marks media for human review", async () => {
  const interactive = await makeStored({
    id: "wamid.interactive-1", from: "15550002222", timestamp, type: "interactive",
    interactive: { type: "button_reply", button_reply: { id: "quote", title: "Solicitar presupuesto" } },
  });
  const reply = await decodeWhatsAppInboundMessage(interactive, encryptionKey, keyVersion);
  assert(reply?.messageKind === "interactive" && reply.textBody === "Solicitar presupuesto", "interactive choice should be extracted");

  const media = await makeStored({
    id: "wamid.media-1", from: "15550002222", timestamp, type: "image", image: { id: "media-id" },
  });
  const attachment = await decodeWhatsAppInboundMessage(media, encryptionKey, keyVersion);
  assert(attachment?.messageKind === "media" && attachment.requiresManualReview, "media must be queued for manual review");
  assert(attachment?.textBody === undefined, "media payload is not copied into a text field");
});

Deno.test("does not turn oversized or empty text into an automatic request", async () => {
  const oversized = await makeStored({
    id: "wamid.long-1", from: "15550002222", timestamp, type: "text",
    text: { body: "x".repeat(10_001) },
  });
  const longResult = await decodeWhatsAppInboundMessage(oversized, encryptionKey, keyVersion);
  assert(longResult?.requiresManualReview && longResult.reviewReason === "message_too_long", "oversized text needs review");
  assert(longResult?.textBody === undefined, "oversized text should not be forwarded");

  const empty = await makeStored({
    id: "wamid.empty-1", from: "15550002222", timestamp, type: "text", text: { body: "  " },
  });
  const emptyResult = await decodeWhatsAppInboundMessage(empty, encryptionKey, keyVersion);
  assert(emptyResult?.requiresManualReview && emptyResult.reviewReason === "missing_text", "empty text needs review");
});

Deno.test("rejects wrong event type, identity mismatch, timestamp mismatch and invalid ciphertext", async () => {
  const stored = await makeStored({
    id: "wamid.valid-1", from: "15550002222", timestamp, type: "text", text: { body: "hello" },
  });
  assert(await decodeWhatsAppInboundMessage({ ...stored, eventType: "message.status.read" }, encryptionKey, keyVersion) === null, "status event must not be decoded as inbound");
  assert(await decodeWhatsAppInboundMessage({ ...stored, providerMessageId: "wamid.other" }, encryptionKey, keyVersion) === null, "provider ID mismatch must fail");
  assert(await decodeWhatsAppInboundMessage({ ...stored, eventTimestamp: new Date(Date.now()).toISOString() }, encryptionKey, keyVersion) === null, "timestamp mismatch must fail");
  assert(await decodeWhatsAppInboundMessage({ ...stored, encryptedPayload: { ...stored.encryptedPayload, ciphertextBase64: "invalid" } }, encryptionKey, keyVersion) === null, "invalid ciphertext must fail closed");
});

Deno.test("rejects a message without a valid sender identity", async () => {
  const noSender = await makeStored({
    id: "wamid.no-sender", timestamp, type: "text", text: { body: "hello" },
  });
  const decoded = await decodeWhatsAppInboundMessage(noSender, encryptionKey, keyVersion);
  assert(decoded === null, "missing sender identity must fail");
});
