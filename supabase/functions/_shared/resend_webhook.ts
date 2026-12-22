export const AUTONOMIQ_OUTBOX_TAG = "autonomiq_outbox_id";

export const RESEND_EMAIL_EVENT_TYPES = [
  "email.sent",
  "email.delivered",
  "email.delivery_delayed",
  "email.bounced",
  "email.complained",
] as const;

export type ResendEmailEventType = typeof RESEND_EMAIL_EVENT_TYPES[number];

export type ParsedResendEmailEvent = {
  type: ResendEmailEventType;
  created_at: string;
  emailId: string;
  recipient: string;
  outboxId: string;
};

export type ResendWebhookParseResult =
  | { ok: true; event: ParsedResendEmailEvent }
  | { ok: false; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validates only the documented email-event envelope and its correlation tag.
 * Cryptographic Svix signature verification must happen before calling this.
 */
export function parseResendEmailEvent(value: unknown): ResendWebhookParseResult {
  if (!isRecord(value)) return { ok: false, reason: "invalid_event" };

  const type = value.type;
  if (typeof type !== "string" ||
      !RESEND_EMAIL_EVENT_TYPES.includes(type as ResendEmailEventType)) {
    return { ok: false, reason: "unsupported_event_type" };
  }

  if (typeof value.created_at !== "string" ||
      !Number.isFinite(Date.parse(value.created_at))) {
    return { ok: false, reason: "invalid_event_timestamp" };
  }

  if (!isRecord(value.data)) return { ok: false, reason: "invalid_event_data" };
  const data = value.data;

  if (typeof data.email_id !== "string" || !data.email_id.trim() || data.email_id.length > 200) {
    return { ok: false, reason: "invalid_provider_email_id" };
  }

  if (!Array.isArray(data.to) || data.to.length !== 1 ||
      typeof data.to[0] !== "string" || !data.to[0].trim() ||
      !data.to[0].includes("@")) {
    return { ok: false, reason: "invalid_recipient" };
  }

  if (!isRecord(data.tags) ||
      typeof data.tags[AUTONOMIQ_OUTBOX_TAG] !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.tags[AUTONOMIQ_OUTBOX_TAG])) {
    return { ok: false, reason: "invalid_correlation_tag" };
  }

  return {
    ok: true,
    event: {
      type: type as ResendEmailEventType,
      created_at: value.created_at,
      emailId: data.email_id,
      recipient: data.to[0],
      outboxId: data.tags[AUTONOMIQ_OUTBOX_TAG],
    },
  };
}
