import { decryptWhatsAppEventPayload, type EncryptedWhatsAppPayload } from "./whatsapp_event_encryption.ts";

export type EncryptedInboundWhatsAppEvent = {
  eventType: string;
  providerMessageId: string;
  eventTimestamp: string;
  encryptedPayload: EncryptedWhatsAppPayload;
};

export type WhatsAppInboundMessage = {
  wabaId: string;
  phoneNumberId: string;
  providerMessageId: string;
  providerUserId: string;
  phoneNumber?: string;
  contactName?: string;
  receivedAt: string;
  messageKind: "text" | "interactive" | "media" | "other";
  textBody?: string;
  requiresManualReview: boolean;
  reviewReason?: "unsupported_message_type" | "missing_text" | "message_too_long";
};

const MAX_TEXT_LENGTH = 10_000;
type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validProviderId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 256 &&
    /^[A-Za-z0-9._:-]+$/.test(value);
}

function cleanOptionalName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned.length > 0 && cleaned.length <= 256 ? cleaned : undefined;
}

function timestampMatches(value: unknown, expected: string): boolean {
  if (typeof value !== "string" || !/^\d{1,12}$/.test(value)) return false;
  const seconds = Number(value);
  if (!Number.isSafeInteger(seconds) || seconds <= 0) return false;
  const parsed = new Date(seconds * 1000);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === expected;
}

/** Decrypts an inbound event into minimal fields; it never returns the provider payload. */
export async function decodeWhatsAppInboundMessage(
  stored: EncryptedInboundWhatsAppEvent,
  encryptionKey?: string,
  expectedKeyVersion?: string,
): Promise<WhatsAppInboundMessage | null> {
  if (!stored || stored.eventType !== "message.received" ||
      !validProviderId(stored.providerMessageId) ||
      typeof stored.eventTimestamp !== "string" ||
      !Number.isFinite(Date.parse(stored.eventTimestamp))) return null;

  let payload: unknown;
  try {
    payload = await decryptWhatsAppEventPayload(stored.encryptedPayload, encryptionKey, expectedKeyVersion);
  } catch {
    return null;
  }

  if (!isRecord(payload) || payload.field !== "messages" ||
      typeof payload.waba_id !== "string" || !/^\d{5,32}$/.test(payload.waba_id) ||
      typeof payload.phone_number_id !== "string" || !/^\d{5,32}$/.test(payload.phone_number_id) ||
      !isRecord(payload.event)) return null;

  const message = payload.event;
  if (message.id !== stored.providerMessageId ||
      !timestampMatches(message.timestamp, stored.eventTimestamp)) return null;

  const phoneNumber = typeof message.from === "string" && /^\d{7,15}$/.test(message.from)
    ? message.from : undefined;
  const businessScopedId = validProviderId(message.from_user_id) ? message.from_user_id : undefined;
  const providerUserId = businessScopedId ?? phoneNumber;
  if (!providerUserId) return null;

  const contactName = cleanOptionalName(payload.contact_name);
  const base: Omit<WhatsAppInboundMessage, "messageKind" | "requiresManualReview"> = {
    wabaId: payload.waba_id,
    phoneNumberId: payload.phone_number_id,
    providerMessageId: stored.providerMessageId,
    providerUserId,
    ...(phoneNumber ? { phoneNumber } : {}),
    ...(contactName ? { contactName } : {}),
    receivedAt: stored.eventTimestamp,
  };

  if (message.type === "text") {
    if (!isRecord(message.text) || typeof message.text.body !== "string" ||
        message.text.body.includes("\u0000")) {
      return { ...base, messageKind: "text", requiresManualReview: true, reviewReason: "missing_text" };
    }
    const body = message.text.body.trim();
    if (!body) {
      return { ...base, messageKind: "text", requiresManualReview: true, reviewReason: "missing_text" };
    }
    if (body.length > MAX_TEXT_LENGTH) {
      return { ...base, messageKind: "text", requiresManualReview: true, reviewReason: "message_too_long" };
    }
    return { ...base, messageKind: "text", textBody: body, requiresManualReview: false };
  }

  if (message.type === "interactive" && isRecord(message.interactive)) {
    const interactive = message.interactive;
    const reply = isRecord(interactive.button_reply) ? interactive.button_reply :
      isRecord(interactive.list_reply) ? interactive.list_reply : undefined;
    const title = reply && typeof reply.title === "string" ? reply.title.trim() : "";
    if (title && title.length <= MAX_TEXT_LENGTH && !title.includes("\u0000")) {
      return { ...base, messageKind: "interactive", textBody: title, requiresManualReview: false };
    }
    return { ...base, messageKind: "interactive", requiresManualReview: true, reviewReason: "missing_text" };
  }

  if (["image", "audio", "video", "document", "sticker", "location", "contacts"].includes(String(message.type))) {
    return { ...base, messageKind: "media", requiresManualReview: true, reviewReason: "unsupported_message_type" };
  }

  return { ...base, messageKind: "other", requiresManualReview: true, reviewReason: "unsupported_message_type" };
}
