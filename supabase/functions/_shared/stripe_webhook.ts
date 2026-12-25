export type StripeWebhookHeaders = { "stripe-signature": string };

export type StripeWebhookEnvelope = {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
};

const MAX_BODY_BYTES = 256_000;
const SIGNATURE_TOLERANCE_SECONDS = 300;

function decodeHex(value: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(value)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function safeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Verifies Stripe's t=...,v1=... signature over the exact raw request body. */
export async function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!secret?.startsWith("whsec_") || rawBody.length === 0 ||
      new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES ||
      !signatureHeader || !Number.isSafeInteger(nowSeconds)) return false;

  const fields = signatureHeader.split(",").map((part) => part.trim());
  const timestampField = fields.find((part) => part.startsWith("t="));
  const signatures = fields.filter((part) => part.startsWith("v1=")).map((part) => part.slice(3));
  if (!timestampField || signatures.length === 0) return false;

  const timestampText = timestampField.slice(2);
  if (!/^\d{1,12}$/.test(timestampText)) return false;
  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;

  let secretBytes: Uint8Array;
  try {
    const encoded = secret.slice("whsec_".length);
    const binary = atob(encoded);
    secretBytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return false;
  }
  if (secretBytes.length < 16) return false;

  const keyData = new ArrayBuffer(secretBytes.length);
  new Uint8Array(keyData).set(secretBytes);
  const key = await crypto.subtle.importKey("raw", keyData, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signedPayload = new TextEncoder().encode(`${timestampText}.${rawBody}`);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, signedPayload));
  return signatures.some((signature) => {
    const candidate = decodeHex(signature);
    return candidate !== null && safeEqual(candidate, digest);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}


/** Parses signed Checkout lifecycle events without trusting their embedded state as canonical. */
export function parseStripeCheckoutSessionEvent(value: unknown):
  | {
    ok: true;
    event: StripeWebhookEnvelope;
    sessionId: string;
    customerId: string;
    reservationId: string;
    companyId: string;
    type: "checkout.session.completed" | "checkout.session.expired";
  }
  | { ok: false; reason: string; ignored?: boolean } {
  if (!isRecord(value) || typeof value.id !== "string" || !/^evt_[A-Za-z0-9]+$/.test(value.id) ||
      typeof value.type !== "string" || !Number.isSafeInteger(value.created) ||
      !isRecord(value.data) || !isRecord(value.data.object)) {
    return { ok: false, reason: "invalid_event_envelope" };
  }
  if (value.type !== "checkout.session.completed" && value.type !== "checkout.session.expired") {
    return { ok: false, reason: "unsupported_event_type", ignored: true };
  }
  const object = value.data.object;
  const customerValue = object.customer;
  const customerId = typeof customerValue === "string"
    ? customerValue
    : isRecord(customerValue) && typeof customerValue.id === "string"
      ? customerValue.id
      : null;
  const metadata = isRecord(object.metadata) ? object.metadata : null;
  const reservationId = metadata && typeof metadata.trial_reservation_id === "string"
    ? metadata.trial_reservation_id : null;
  const companyId = metadata && typeof metadata.company_id === "string"
    ? metadata.company_id : null;
  if (object.object !== "checkout.session" || typeof object.id !== "string" ||
      !/^cs_(test|live)_[A-Za-z0-9]+$/.test(object.id) ||
      typeof customerId !== "string" || !/^cus_[A-Za-z0-9]+$/.test(customerId) ||
      !reservationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reservationId) ||
      !companyId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)) {
    return { ok: false, reason: "invalid_checkout_session_mapping" };
  }
  return {
    ok: true,
    event: value as unknown as StripeWebhookEnvelope,
    sessionId: object.id,
    customerId,
    reservationId,
    companyId,
    type: value.type,
  };
}

/** Validates a Stripe API-retrieved event against the immutable ledger identity.
 * This is not signature verification: callers must obtain the event over an
 * authenticated Stripe API connection and compare its ID/type/object to the ledger.
 */
export function validateStripeRecoveredEventEnvelope(
  value: unknown,
  expected: { eventId: string; eventType: string; objectId: string },
):
  | { ok: true; event: StripeWebhookEnvelope; objectId: string; kind: "checkout" | "subscription" }
  | { ok: false; reason: string } {
  const checkout = parseStripeCheckoutSessionEvent(value);
  if (checkout.ok) {
    if (checkout.event.id !== expected.eventId || checkout.event.type !== expected.eventType ||
        checkout.sessionId !== expected.objectId) {
      return { ok: false, reason: "recovered_event_identity_mismatch" };
    }
    return { ok: true, event: checkout.event, objectId: checkout.sessionId, kind: "checkout" };
  }

  const subscription = parseStripeSubscriptionEvent(value);
  if (subscription.ok) {
    if (subscription.event.id !== expected.eventId || subscription.event.type !== expected.eventType ||
        subscription.subscriptionId !== expected.objectId) {
      return { ok: false, reason: "recovered_event_identity_mismatch" };
    }
    return {
      ok: true,
      event: subscription.event,
      objectId: subscription.subscriptionId,
      kind: "subscription",
    };
  }

  return { ok: false, reason: checkout.reason === "unsupported_event_type"
      ? "unsupported_recovered_event_type" : checkout.reason };
}

/** Only subscription lifecycle events are reconciliation triggers in this version. */
export function parseStripeSubscriptionEvent(value: unknown):
  | { ok: true; event: StripeWebhookEnvelope; subscriptionId: string; customerId: string }
  | { ok: false; reason: string; ignored?: boolean } {
  if (!isRecord(value) || typeof value.id !== "string" || !/^evt_[A-Za-z0-9]+$/.test(value.id) ||
      typeof value.type !== "string" || !Number.isSafeInteger(value.created) ||
      !isRecord(value.data) || !isRecord(value.data.object)) {
    return { ok: false, reason: "invalid_event_envelope" };
  }

  const supported = new Set([
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
  ]);
  if (!supported.has(value.type)) return { ok: false, reason: "unsupported_event_type", ignored: true };

  const object = value.data.object;
  const customerValue = object.customer;
  const customerId = typeof customerValue === "string"
    ? customerValue
    : isRecord(customerValue) && typeof customerValue.id === "string"
      ? customerValue.id
      : null;

  if (object.object !== "subscription" || typeof object.id !== "string" ||
      !/^sub_[A-Za-z0-9]+$/.test(object.id) ||
      typeof customerId !== "string" || !/^cus_[A-Za-z0-9]+$/.test(customerId)) {
    return { ok: false, reason: "invalid_subscription_object_or_customer" };
  }

  return {
    ok: true,
    event: value as unknown as StripeWebhookEnvelope,
    subscriptionId: object.id,
    customerId,
  };
}
