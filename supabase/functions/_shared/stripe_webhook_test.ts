import {
  parseStripeSubscriptionEvent,
  parseStripeCheckoutSessionEvent,
  verifyStripeWebhookSignature,
} from "./stripe_webhook.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function sign(body: string, timestamp: number) {
  const keyBytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = `whsec_${base64(keyBytes)}`;
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`)));
  const signature = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { secret, header: `t=${timestamp},v1=${signature}` };
}

Deno.test("accepts a valid Stripe signature over exact raw body", async () => {
  const body = '{"id":"evt_123","type":"customer.subscription.updated"}';
  const now = 1_800_000_000;
  const signed = await sign(body, now);
  assert(await verifyStripeWebhookSignature(body, signed.header, signed.secret, now), "valid signature rejected");
});

Deno.test("rejects modified body, missing secret, malformed header and stale timestamp", async () => {
  const body = "{}";
  const now = 1_800_000_000;
  const signed = await sign(body, now);
  assert(!await verifyStripeWebhookSignature("{} ", signed.header, signed.secret, now), "modified body accepted");
  assert(!await verifyStripeWebhookSignature(body, signed.header, undefined, now), "missing secret accepted");
  assert(!await verifyStripeWebhookSignature(body, "v1=invalid", signed.secret, now), "malformed header accepted");
  assert(!await verifyStripeWebhookSignature(body, signed.header, signed.secret, now + 301), "stale signature accepted");
});

Deno.test("accepts only subscription lifecycle events as reconciliation triggers", () => {
  const base = {
    id: "evt_123",
    type: "customer.subscription.updated",
    created: 1_800_000_000,
    data: { object: { object: "subscription", id: "sub_123", customer: "cus_123" } },
  };
  const parsed = parseStripeSubscriptionEvent(base);
  assert(parsed.ok && parsed.subscriptionId === "sub_123" && parsed.customerId === "cus_123", "valid subscription/customer event rejected");

  const expandedCustomer = parseStripeSubscriptionEvent({
    ...base,
    data: { object: { object: "subscription", id: "sub_123", customer: { id: "cus_123" } } },
  });
  assert(expandedCustomer.ok && expandedCustomer.customerId === "cus_123", "expanded customer object rejected");

  const ignored = parseStripeSubscriptionEvent({ ...base, type: "invoice.paid" });
  assert(!ignored.ok && ignored.ignored === true, "unrelated event must be acknowledged as ignored");

  const malformed = parseStripeSubscriptionEvent({ ...base, data: { object: { object: "invoice", id: "in_123" } } });
  assert(!malformed.ok && malformed.ignored !== true, "malformed subscription object accepted");

  const missingCustomer = parseStripeSubscriptionEvent({
    ...base,
    data: { object: { object: "subscription", id: "sub_123" } },
  });
  assert(!missingCustomer.ok, "subscription event without a valid customer mapping accepted");
});

Deno.test("parses Checkout reservation events but does not treat event payload as canonical state", () => {
  const base = {
    id: "evt_checkout123",
    type: "checkout.session.completed",
    created: 1_800_000_000,
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      status: "complete",
      subscription: "sub_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const parsed = parseStripeCheckoutSessionEvent(base);
  assert(parsed.ok && parsed.sessionId === "cs_test_123", "valid Checkout event rejected");
  assert(parsed.ok && parsed.reservationId === "550e8400-e29b-41d4-a716-446655440000", "reservation metadata missing");
  assert(parsed.ok && parsed.companyId === "650e8400-e29b-41d4-a716-446655440000", "company metadata missing");

  const expired = parseStripeCheckoutSessionEvent({
    ...base,
    type: "checkout.session.expired",
    data: { object: { ...base.data.object, status: "expired", subscription: null } },
  });
  assert(expired.ok && expired.type === "checkout.session.expired", "valid expiry event rejected");

  const missingMetadata = parseStripeCheckoutSessionEvent({
    ...base,
    data: { object: { ...base.data.object, metadata: {} } },
  });
  assert(!missingMetadata.ok, "Checkout without reservation metadata accepted");

  const wrongObject = parseStripeCheckoutSessionEvent({
    ...base,
    data: { object: { ...base.data.object, object: "subscription" } },
  });
  assert(!wrongObject.ok, "non-Checkout object accepted");
});
