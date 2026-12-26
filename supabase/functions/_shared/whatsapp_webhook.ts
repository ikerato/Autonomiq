import { verifyWhatsAppWebhookSignature } from "./whatsapp_webhook_signature.ts";
import { encryptWhatsAppEventPayload, type EncryptedWhatsAppPayload } from "./whatsapp_event_encryption.ts";

const MAX_BODY_BYTES = 3_000_000;
const MAX_EVENTS_PER_DELIVERY = 1000;

type WebhookConfig = {
  appSecret?: string;
  verifyToken?: string;
  encryptionKey?: string;
  encryptionKeyVersion?: string;
  storeEvents?: (events: StoredWhatsAppEvent[]) => Promise<{ stored: number; duplicates: number }>;
};

export type StoredWhatsAppEvent = {
  wabaId: string;
  phoneNumberId: string;
  eventKey: string;
  eventType: "message.received" | "message.status.sent" | "message.status.delivered" | "message.status.read" | "message.status.failed";
  providerMessageId: string;
  eventTimestamp: string;
  payloadSha256: string;
  encryptedPayload: EncryptedWhatsAppPayload;
};

type NormalizedEvent = {
  wabaId: string;
  phoneNumberId: string;
  eventType: StoredWhatsAppEvent["eventType"];
  providerMessageId: string;
  eventTimestamp: string;
  identity: string;
  payload: Record<string, unknown>;
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isValidUserIdentity(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 128 &&
    /^[A-Za-z0-9._:-]+$/.test(value);
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function readLimitedBody(request: Request): Promise<string | null> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_BODY_BYTES)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timestampIso(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{1,12}$/.test(value)) return null;
  const seconds = Number(value);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function contactProfileName(contacts: unknown, message: Record<string, unknown>): string | undefined {
  if (!Array.isArray(contacts)) return undefined;
  const contact = contacts.find((candidate) => {
    if (!isRecord(candidate)) return false;
    const matchesPhone = typeof message.from === "string" && candidate.wa_id === message.from;
    const matchesBusinessScopedId = typeof message.from_user_id === "string" &&
      (candidate.user_id === message.from_user_id || candidate.wa_id === message.from_user_id);
    return matchesPhone || matchesBusinessScopedId;
  });
  if (!isRecord(contact) || !isRecord(contact.profile) || typeof contact.profile.name !== "string") return undefined;
  const name = contact.profile.name.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return name.length > 0 && name.length <= 256 ? name : undefined;
}
function normalizeEvents(payload: unknown): NormalizedEvent[] | null {
  if (!isRecord(payload) || payload.object !== "whatsapp_business_account" ||
      !Array.isArray(payload.entry) || payload.entry.length < 1 || payload.entry.length > 1000) return null;

  const normalized: NormalizedEvent[] = [];
  for (const entry of payload.entry) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !/^\d{5,40}$/.test(entry.id) ||
        !Array.isArray(entry.changes) || entry.changes.length < 1 || entry.changes.length > 1000) return null;

    for (const change of entry.changes) {
      if (!isRecord(change) || typeof change.field !== "string" || !isRecord(change.value)) return null;
      if (change.field !== "messages") continue;

      const value = change.value;
      const metadata = value.metadata;
      if (!isRecord(metadata) || typeof metadata.phone_number_id !== "string" ||
          !/^\d{5,32}$/.test(metadata.phone_number_id)) return null;
      const phoneNumberId = metadata.phone_number_id;
      const contacts = value.contacts;
      if (contacts !== undefined && !Array.isArray(contacts)) return null;

      if (value.messages !== undefined) {
        if (!Array.isArray(value.messages) || value.messages.length > 1000) return null;
        for (const message of value.messages) {
          if (!isRecord(message) || typeof message.id !== "string" ||
              message.id.length < 1 || message.id.length > 256) return null;
          const hasPhoneIdentity = typeof message.from === "string" && /^\d{7,15}$/.test(message.from);
          const hasBusinessScopedIdentity = isValidUserIdentity(message.from_user_id);
          if ((!hasPhoneIdentity && !hasBusinessScopedIdentity) ||
              (message.from !== undefined && !hasPhoneIdentity) ||
              (message.from_user_id !== undefined && !hasBusinessScopedIdentity)) return null;
          const timestamp = timestampIso(message.timestamp);
          if (!timestamp) return null;
          normalized.push({
            wabaId: entry.id,
            phoneNumberId,
            eventType: "message.received",
            providerMessageId: message.id,
            eventTimestamp: timestamp,
            identity: `message.received|${entry.id}|${phoneNumberId}|${message.id}`,
            payload: { waba_id: entry.id, phone_number_id: phoneNumberId, field: change.field, event: message, ...(contactProfileName(contacts, message) ? { contact_name: contactProfileName(contacts, message) } : {}) },
          });
          if (normalized.length > MAX_EVENTS_PER_DELIVERY) return null;
        }
      }

      if (value.statuses !== undefined) {
        if (!Array.isArray(value.statuses) || value.statuses.length > 1000) return null;
        for (const status of value.statuses) {
          if (!isRecord(status) || typeof status.id !== "string" ||
              status.id.length < 1 || status.id.length > 256 ||
              typeof status.status !== "string" ||
              !["sent", "delivered", "read", "failed"].includes(status.status)) return null;
          const recipientIdentity = status.recipient_id ?? status.recipient_participant_user_id ??
            status.recipient_participant_id;
          if (!isValidUserIdentity(recipientIdentity)) return null;
          const timestamp = timestampIso(status.timestamp);
          if (!timestamp) return null;
          const eventType = `message.status.${status.status}` as StoredWhatsAppEvent["eventType"];
          normalized.push({
            wabaId: entry.id,
            phoneNumberId,
            eventType,
            providerMessageId: status.id,
            eventTimestamp: timestamp,
            identity: `${eventType}|${entry.id}|${phoneNumberId}|${status.id}|${status.timestamp}|${recipientIdentity}`,
            payload: { waba_id: entry.id, phone_number_id: phoneNumberId, field: change.field, event: status },
          });
          if (normalized.length > MAX_EVENTS_PER_DELIVERY) return null;
        }
      }
    }
  }
  return normalized;
}

/** Validate the outer Meta WhatsApp Business webhook envelope without retaining PII. */
export function isWhatsAppWebhookEnvelope(value: unknown): boolean {
  return normalizeEvents(value) !== null ||
    (isRecord(value) && value.object === "whatsapp_business_account" &&
      Array.isArray(value.entry) && value.entry.length > 0 && value.entry.length <= 1000 &&
      value.entry.every((entry) => isRecord(entry) && typeof entry.id === "string" &&
        /^\d{5,40}$/.test(entry.id) && Array.isArray(entry.changes) &&
        entry.changes.length > 0 && entry.changes.length <= 1000 &&
        entry.changes.every((change) => isRecord(change) && typeof change.field === "string" &&
          /^[a-z_]{1,80}$/.test(change.field) && isRecord(change.value))));
}

/**
 * The handler ACKs a supported event only after the encrypted event has been
 * durably inserted or identified as an identical duplicate by the server RPC.
 */
export function createWhatsAppWebhookHandler(config: WebhookConfig) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      if (mode !== "subscribe" || !config.verifyToken?.trim() || !token || !challenge ||
          challenge.length > 2048 || !constantTimeEqual(token, config.verifyToken)) {
        return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405, headers: { Allow: "GET, POST", "Cache-Control": "no-store" },
      });
    }
    if ((request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      return jsonResponse(415, { error: "unsupported_media_type" });
    }

    const rawBody = await readLimitedBody(request);
    if (rawBody === null || !rawBody.trim()) return jsonResponse(400, { error: "invalid_or_oversized_body" });
    if (!await verifyWhatsAppWebhookSignature(
      rawBody, request.headers.get("x-hub-signature-256"), config.appSecret,
    )) return jsonResponse(401, { error: "invalid_signature" });

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: "invalid_json" });
    }

    const events = normalizeEvents(payload);
    if (!events) return jsonResponse(400, { error: "invalid_event_envelope" });
    if (events.length === 0) return jsonResponse(200, { received: true, stored: 0, ignored: true });

    if (!config.storeEvents || !config.encryptionKey || !config.encryptionKeyVersion) {
      return jsonResponse(503, { error: "webhook_persistence_not_ready" });
    }

    try {
      const preparedEvents: StoredWhatsAppEvent[] = await Promise.all(events.map(async (event) => {
        const canonicalPayload = canonicalJson(event.payload);
        const [eventKey, payloadSha256] = await Promise.all([
          sha256Hex(event.identity),
          sha256Hex(canonicalPayload),
        ]);
        const encryptedPayload = await encryptWhatsAppEventPayload(
          event.payload, config.encryptionKey, config.encryptionKeyVersion,
        );
        return {
          wabaId: event.wabaId,
          phoneNumberId: event.phoneNumberId,
          eventKey,
          eventType: event.eventType,
          providerMessageId: event.providerMessageId,
          eventTimestamp: event.eventTimestamp,
          payloadSha256,
          encryptedPayload,
        };
      }));
      const result = await config.storeEvents(preparedEvents);
      if (!Number.isInteger(result.stored) || !Number.isInteger(result.duplicates) ||
          result.stored < 0 || result.duplicates < 0 ||
          result.stored + result.duplicates !== events.length) {
        return jsonResponse(503, { error: "webhook_persistence_unavailable" });
      }
      return jsonResponse(200, { received: true, stored: result.stored, duplicates: result.duplicates });
    } catch (error) {
      if (error instanceof Error && error.message === "whatsapp_event_identity_conflict") {
        return jsonResponse(409, { error: "conflicting_event_identity" });
      }
      if (error instanceof Error && error.message === "whatsapp_event_account_unlinked") {
        return jsonResponse(503, { error: "webhook_account_not_linked" });
      }
      return jsonResponse(503, { error: "webhook_persistence_unavailable" });
    }
  };
}
