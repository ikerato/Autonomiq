export type WhatsAppNormalizedEvent = {
  eventKey: string;
  eventType: "message.received" | "message.status.sent" | "message.status.delivered" |
    "message.status.read" | "message.status.failed";
  providerMessageId: string;
  eventTimestamp: string;
  payloadSha256: string;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256 &&
    /^[A-Za-z0-9._:-]+$/.test(value);
}

function validUserIdentity(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 128 &&
    /^[A-Za-z0-9._:-]+$/.test(value);
}

function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{1,12}$/.test(value) &&
    Number.isSafeInteger(Number(value));
}

/**
 * Produces one privacy-minimized ledger descriptor per individual WhatsApp
 * message or status update. The stable key is derived from provider identity,
 * not the whole HTTP delivery, so batching/retries do not create new records.
 *
 * The original item is deliberately not returned: content persistence must be
 * encrypted and governed by a separately approved retention policy.
 */
export async function normalizeWhatsAppWebhookEvents(
  envelope: unknown,
): Promise<WhatsAppNormalizedEvent[] | null> {
  if (!isRecord(envelope) || envelope.object !== "whatsapp_business_account" ||
      !Array.isArray(envelope.entry) || envelope.entry.length < 1 || envelope.entry.length > 1000) {
    return null;
  }

  const events: WhatsAppNormalizedEvent[] = [];
  for (const entry of envelope.entry) {
    if (!isRecord(entry) || !validId(entry.id) || !Array.isArray(entry.changes) ||
        entry.changes.length < 1 || entry.changes.length > 1000) return null;

    for (const change of entry.changes) {
      if (!isRecord(change) || change.field !== "messages" || !isRecord(change.value)) return null;
      const value = change.value;
      const messages = value.messages === undefined ? [] : value.messages;
      const statuses = value.statuses === undefined ? [] : value.statuses;
      if (!Array.isArray(messages) || !Array.isArray(statuses)) return null;

      for (const message of messages) {
        if (!isRecord(message) || !validId(message.id) || !validTimestamp(message.timestamp)) return null;
        const identity = `message|${entry.id}|${message.id}`;
        events.push({
          eventKey: await sha256Hex(identity),
          eventType: "message.received",
          providerMessageId: message.id,
          eventTimestamp: message.timestamp,
          payloadSha256: await sha256Hex(JSON.stringify(message)),
        });
      }

      for (const status of statuses) {
        if (!isRecord(status) || !validId(status.id) || !validTimestamp(status.timestamp) ||
            !["sent", "delivered", "read", "failed"].includes(String(status.status))) return null;
        const recipientIdentity = status.recipient_id ?? status.recipient_participant_user_id ??
          status.recipient_participant_id;
        if (!validUserIdentity(recipientIdentity)) return null;
        const state = status.status as "sent" | "delivered" | "read" | "failed";
        const identity = `status|${entry.id}|${status.id}|${state}|${status.timestamp}|${recipientIdentity}`;
        events.push({
          eventKey: await sha256Hex(identity),
          eventType: `message.status.${state}`,
          providerMessageId: status.id,
          eventTimestamp: status.timestamp,
          payloadSha256: await sha256Hex(JSON.stringify(status)),
        });
      }
    }
  }

  if (events.length === 0 || events.length > 1000) return null;
  return events;
}
