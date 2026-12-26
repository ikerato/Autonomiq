import { createStripeWebhookHandler } from "./stripe_webhook_handler.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
async function signedRequest(secretBytes: Uint8Array, payload: Record<string, unknown>, timestamp = Math.floor(Date.now() / 1000)) {
  const secret = `whsec_${base64(secretBytes)}`;
  const body = JSON.stringify(payload);
  const keyData = new ArrayBuffer(secretBytes.length);
  new Uint8Array(keyData).set(secretBytes);
  const key = await crypto.subtle.importKey("raw", keyData, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`)));
  const signature = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": `t=${timestamp},v1=${signature}` },
    body,
  });
}
function event() {
  return {
    id: "evt_123",
    type: "customer.subscription.updated",
    created: 1_800_000_000,
    data: { object: { object: "subscription", id: "sub_123", customer: "cus_123" } },
  };
}
function makeDependencies(overrides: {
  recordedStatus?: string;
  stripeStatus?: number;
  applied?: boolean;
  signatureSecret?: string;
  stripeSubscription?: Record<string, unknown>;
  stripeCheckoutSession?: Record<string, unknown>;
  billingStatus?: string;
  pastDueSince?: string | null;
  recoveryEvent?: Record<string, unknown>;
  ledgerEventType?: string;
  ledgerObjectId?: string;
  ledgerStatus?: string;
  finishError?: boolean;
  recoverySecret?: string;
  serviceRoleKey?: string;
} = {}) {
  const calls: string[] = [];
  const appliedSnapshots: Record<string, unknown>[] = [];
  const secretBytes = new Uint8Array(32).fill(7);
  const secret = `whsec_${base64(secretBytes)}`;
  const admin = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(name);
      if (name === "record_stripe_webhook_event") return { data: [{ recorded_status: overrides.recordedStatus || "received", is_new: true }], error: null };
      if (name === "bind_stripe_subscription_to_customer") return { data: "company_123", error: null };
      if (name === "claim_stripe_webhook_event") return { data: 1, error: null };
      if (name === "enqueue_stripe_subscription_reconciliation") return { data: 1, error: null };
      if (name === "claim_stripe_subscription_reconciliation") return { data: 1, error: null };
      if (name === "apply_stripe_subscription_snapshot") {
        appliedSnapshots.push(args);
        return { data: overrides.applied === false ? false : true, error: null };
      }
      if (name === "consume_company_trial_reservation") return { data: true, error: null };
      if (name === "release_company_trial_reservation_after_verified_expiry") return { data: true, error: null };
      if (name === "finish_stripe_webhook_event") return { data: null, error: overrides.finishError ? { code: "finish_failed" } : null };
      throw new Error(`Unexpected RPC: ${name}`);
    },
    from: (table: string) => ({
      select: (_columns: string) => ({
        eq: (_column: string, _value: string) => ({
          maybeSingle: async () => ({
            data: table === "stripe_webhook_events" ? {
              event_type: overrides.ledgerEventType || "customer.subscription.updated",
              stripe_object_id: overrides.ledgerObjectId || "sub_123",
              processing_status: overrides.ledgerStatus || "failed",
            } : {
              stripe_customer_id: "cus_123",
              stripe_price_id: "price_123",
              subscription_status: overrides.billingStatus || "active",
              past_due_since: overrides.pastDueSince ?? null,
            },
            error: null,
          }),
        }),
      }),
    }),
  };
  const deps = {
    env: (name: string) => ({
      STRIPE_WEBHOOK_SECRET: secret,
      SUPABASE_URL: "https://supabase.test",
      SUPABASE_SERVICE_ROLE_KEY: overrides.serviceRoleKey ?? "test-service-role",
      STRIPE_SECRET_KEY: "sk_test_mock_only",
      STRIPE_WEBHOOK_RECOVERY_SECRET: overrides.recoverySecret ?? "recovery-secret-for-tests",
    } as Record<string, string>)[name],
    createAdmin: (_url: string, _key: string, _options: any) => admin,
    fetchStripe: async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push("stripe_fetch");
      assert(init?.redirect === "error", "redirect policy missing");
      const status = overrides.stripeStatus ?? 200;
      if (String(input).includes("/v1/events/")) {
        return new Response(status === 200 ? JSON.stringify(overrides.recoveryEvent || event()) : "Stripe unavailable", { status });
      }
      if (String(input).includes("/v1/checkout/sessions/")) {
        return new Response(status === 200 ? JSON.stringify(overrides.stripeCheckoutSession || {
          id: "cs_test_123",
          object: "checkout.session",
          customer: "cus_123",
          status: "expired",
          subscription: null,
          metadata: {
            trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
            company_id: "650e8400-e29b-41d4-a716-446655440000",
          },
        }) : "Stripe unavailable", { status });
      }
      assert(String(input).includes("/v1/subscriptions/sub_123"), "unexpected Stripe URL");
      return new Response(status === 200 ? JSON.stringify(overrides.stripeSubscription || {
        id: "sub_123",
        customer: "cus_123",
        status: "active",
        items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
        trial_start: null,
        trial_end: null,
        current_period_start: 1_800_000_000,
        current_period_end: 1_802_592_000,
        cancel_at_period_end: false,
      }) : "Stripe unavailable", { status });
    },
  };
  return { deps, calls, appliedSnapshots, secretBytes, secret };
}

Deno.test("handler rejects invalid signatures before creating a privileged client", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const request = new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": "t=1800000000,v1=bad" },
    body: JSON.stringify(event()),
  });
  const response = await handler(request);
  assert(response.status === 401, "invalid signature should be rejected");
  assert(setup.calls.length === 0, "database or Stripe must not be called");
});

Deno.test("authenticated recovery fetches Stripe event, preserves ledger hash and claims exactly once", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": "Bearer test-service-role",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: "evt_123" }),
  }));
  assert(response.status === 200, "authenticated recovered event should reconcile");
  assert(setup.calls.includes("stripe_fetch"), "recovery must retrieve event and canonical subscription from Stripe");
  assert(!setup.calls.includes("record_stripe_webhook_event"),
    "recovery must not replace the original raw-body hash with Stripe API JSON serialization");
  assert(setup.calls.filter((name) => name === "claim_stripe_webhook_event").length === 1,
    "recovery must claim the event exactly once");
  assert(setup.calls.includes("apply_stripe_subscription_snapshot"), "recovered event must use canonical reconciliation");
});

Deno.test("recovery request with the internal secret but no service-role bearer is rejected", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: "evt_123" }),
  }));
  assert(response.status === 401, "recovery secret alone must not authorize internal processing");
  assert(setup.calls.length === 0, "unauthorized recovery request must not access Stripe or database");
});

Deno.test("recovery request with an invalid internal secret is rejected before Stripe or database access", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-autonomiq-stripe-recovery": "wrong-secret",
    },
    body: JSON.stringify({ event_id: "evt_123" }),
  }));
  assert(response.status === 401, "invalid recovery secret must be rejected");
  assert(setup.calls.length === 0, "invalid recovery secret must not access Stripe or database");
});

Deno.test("recovery rejects a Stripe event whose ID differs from the requested ledger event", async () => {
  const setup = makeDependencies({
    recoveryEvent: { ...event(), id: "evt_other" },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": "Bearer test-service-role",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: "evt_123" }),
  }));
  assert(response.status === 409, "mismatched recovered event ID must be rejected");
  assert(!setup.calls.includes("claim_stripe_webhook_event"), "mismatched event must not be claimed");
});

Deno.test("handler acknowledges already-processed duplicate without Stripe API access", async () => {
  const setup = makeDependencies({ recordedStatus: "processed" });
  const handler = createStripeWebhookHandler(setup.deps);
  const request = await signedRequest(setup.secretBytes, event());
  const response = await handler(request);
  assert(response.status === 200, "processed duplicate should be acknowledged");
  assert(!setup.calls.includes("stripe_fetch"), "duplicate must not call Stripe API");
  assert(!setup.calls.includes("claim_stripe_webhook_event"), "duplicate must not claim again");
});

Deno.test("handler reconciles a valid subscription using the canonical mocked Stripe snapshot", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const request = await signedRequest(setup.secretBytes, event());
  const response = await handler(request);
  assert(response.status === 200, "valid event should reconcile");
  assert(setup.calls.includes("record_stripe_webhook_event"), "event ledger was not written");
  assert(setup.calls.includes("bind_stripe_subscription_to_customer"), "subscription was not bound to its verified customer mapping");
  assert(setup.calls.includes("claim_stripe_webhook_event"), "event was not claimed");
  assert(setup.calls.includes("enqueue_stripe_subscription_reconciliation"), "reconciliation was not enqueued");
  assert(setup.calls.includes("claim_stripe_subscription_reconciliation"), "generation was not claimed");
  assert(setup.calls.includes("stripe_fetch"), "canonical Stripe object was not fetched");
  assert(setup.calls.includes("apply_stripe_subscription_snapshot"), "canonical snapshot was not applied");
  assert(setup.calls.includes("finish_stripe_webhook_event"), "event ledger was not finalized");
});


Deno.test("handler reconciles canonical cancellation and scheduled end-of-period cancellation", async () => {
  const setup = makeDependencies({
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "canceled",
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: null,
      trial_end: null,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: true,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 200, "canonical canceled subscription should reconcile");
  const snapshot = setup.appliedSnapshots[0];
  assert(snapshot?.p_subscription_status === "canceled", "canceled status was not persisted");
  assert(snapshot?.p_cancel_at_period_end === true, "cancellation-at-period-end flag was not persisted");
});

Deno.test("handler preserves the original past-due timestamp across repeated failed-payment updates", async () => {
  const originalPastDue = "2026-12-20T10:00:00.000Z";
  const setup = makeDependencies({
    billingStatus: "past_due",
    pastDueSince: originalPastDue,
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "past_due",
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: null,
      trial_end: null,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: false,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 200, "canonical past_due subscription should reconcile");
  assert(setup.appliedSnapshots[0]?.p_past_due_since === originalPastDue,
    "repeated past_due update must not reset the grace-period start");
});

Deno.test("handler starts a past-due grace period when status first changes to past_due", async () => {
  const setup = makeDependencies({
    billingStatus: "active",
    pastDueSince: null,
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "past_due",
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: null,
      trial_end: null,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: false,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 200, "first past_due transition should reconcile");
  const startedAt = setup.appliedSnapshots[0]?.p_past_due_since;
  assert(typeof startedAt === "string" && !Number.isNaN(Date.parse(startedAt)),
    "first past_due transition must persist a grace-period start");
});

Deno.test("handler leaves event retryable when Stripe API fails", async () => {
  const setup = makeDependencies({ stripeStatus: 503 });
  const handler = createStripeWebhookHandler(setup.deps);
  const request = await signedRequest(setup.secretBytes, event());
  const response = await handler(request);
  assert(response.status === 503, "Stripe API failure should be retryable");
  assert(setup.calls.includes("finish_stripe_webhook_event"), "failed attempt should be recorded");
  assert(!setup.calls.includes("apply_stripe_subscription_snapshot"), "failed Stripe response must not be applied");
});

Deno.test("handler retries stale generation instead of acknowledging it", async () => {
  const setup = makeDependencies({ applied: false });
  const handler = createStripeWebhookHandler(setup.deps);
  const request = await signedRequest(setup.secretBytes, event());
  const response = await handler(request);
  assert(response.status === 503, "stale generation must be retried");
  assert(setup.calls.includes("finish_stripe_webhook_event"), "stale attempt should be recorded as failed");
});

Deno.test("Checkout completed event is acknowledged while subscription event remains canonical", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const payload = {
    id: "evt_checkoutcompleted",
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const response = await handler(await signedRequest(setup.secretBytes, payload));
  assert(response.status === 200, "Checkout completion should be acknowledged");
  const result = await response.json();
  assert(result.ignored === true, "Checkout completion should defer to subscription reconciliation");
  assert(setup.calls.length === 0, "Checkout completion must not mutate billing or trial state");
});

Deno.test("expired Checkout releases reservation only after canonical Stripe verification", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const payload = {
    id: "evt_checkoutexpired",
    type: "checkout.session.expired",
    created: Math.floor(Date.now() / 1000),
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const response = await handler(await signedRequest(setup.secretBytes, payload));
  assert(response.status === 200, "verified expired Checkout should release reservation");
  assert(setup.calls.includes("release_company_trial_reservation_after_verified_expiry"), "verified expiry did not release reservation");
  assert(setup.calls.includes("stripe_fetch"), "canonical Checkout session was not fetched");
});

Deno.test("duplicate expired Checkout event is acknowledged without a second Stripe lookup or release", async () => {
  const setup = makeDependencies({ recordedStatus: "processed" });
  const handler = createStripeWebhookHandler(setup.deps);
  const payload = {
    id: "evt_checkoutexpiredduplicate",
    type: "checkout.session.expired",
    created: Math.floor(Date.now() / 1000),
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const response = await handler(await signedRequest(setup.secretBytes, payload));
  assert(response.status === 200, "processed expiry duplicate should be acknowledged");
  const result = await response.json();
  assert(result.duplicate === true, "processed expiry duplicate should be marked duplicate");
  assert(!setup.calls.includes("stripe_fetch"), "duplicate expiry must not fetch Stripe again");
  assert(!setup.calls.includes("release_company_trial_reservation_after_verified_expiry"), "duplicate expiry must not release twice");
});

Deno.test("expired Checkout with non-canonical state cannot release reservation", async () => {
  const setup = makeDependencies({
    stripeCheckoutSession: {
      id: "cs_test_123",
      object: "checkout.session",
      customer: "cus_123",
      status: "complete",
      subscription: "sub_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const payload = {
    id: "evt_checkoutexpiredbad",
    type: "checkout.session.expired",
    created: Math.floor(Date.now() / 1000),
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const response = await handler(await signedRequest(setup.secretBytes, payload));
  assert(response.status === 409, "non-expired canonical Checkout must be rejected");
  assert(!setup.calls.includes("release_company_trial_reservation_after_verified_expiry"), "unverified Checkout must not release reservation");
});

Deno.test("handler consumes a trial reservation only from a canonical trialing subscription with matching metadata", async () => {
  const setup = makeDependencies({
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "trialing",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "company_123",
      },
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: 1_800_000_000,
      trial_end: 1_801_209_600,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: false,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 200, "canonical trial should be reconciled");
  assert(setup.calls.includes("consume_company_trial_reservation"), "canonical trial reservation was not consumed");
});


Deno.test("handler rejects a canonical trial whose duration differs from the approved 14 days", async () => {
  const setup = makeDependencies({
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "trialing",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "company_123",
      },
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: 1_800_000_000,
      trial_end: 1_802_592_000,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: false,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 409, "non-14-day trial must be rejected");
  assert(!setup.calls.includes("consume_company_trial_reservation"), "wrong-duration trial must not consume reservation");
});

Deno.test("handler refuses to consume trial reservation when canonical subscription metadata is missing", async () => {
  const setup = makeDependencies({
    stripeSubscription: {
      id: "sub_123",
      customer: "cus_123",
      status: "trialing",
      metadata: {},
      items: { data: [{ price: { id: "price_123", recurring: { interval: "month" } } }] },
      trial_start: 1_800_000_000,
      trial_end: 1_801_209_600,
      current_period_start: 1_800_000_000,
      current_period_end: 1_802_592_000,
      cancel_at_period_end: false,
    },
  });
  const handler = createStripeWebhookHandler(setup.deps);
  const response = await handler(await signedRequest(setup.secretBytes, event()));
  assert(response.status === 409, "trial without reservation metadata must fail closed");
  assert(!setup.calls.includes("consume_company_trial_reservation"), "invalid trial metadata must not consume reservation");
});


Deno.test("internal recovery rejects an event that was not previously recorded in the ledger", async () => {
  const setup = makeDependencies();
  const handler = createStripeWebhookHandler(setup.deps);
  const originalFrom = setup.deps.createAdmin;
  const calls = setup.calls;
  setup.deps.createAdmin = (...args) => {
    const client = originalFrom(...args);
    const originalTable = client.from;
    client.from = ((table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    })) as unknown as typeof client.from;
    return client;
  };
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": "Bearer test-service-role",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: "evt_123" }),
  }));
  assert(response.status === 409, "unrecorded Stripe event must not be accepted for recovery");
  assert(!calls.includes("claim_stripe_webhook_event"), "unrecorded event must not be claimed");
});


Deno.test("recovery finalizes an ignored Checkout completion event instead of leaving it pending", async () => {
  const checkoutEvent = {
    id: "evt_checkoutcompleted",
    type: "checkout.session.completed",
    created: 1_800_000_000,
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const s = makeDependencies({
    recoveryEvent: checkoutEvent,
    ledgerEventType: "checkout.session.completed",
    ledgerObjectId: "cs_test_123",
    serviceRoleKey: "test-service-role",
  });
  const handler = createStripeWebhookHandler(s.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": "Bearer test-service-role",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: checkoutEvent.id }),
  }));
  assert(response.status === 200, `recovered Checkout completion should be terminally acknowledged; received ${response.status}: ${await response.clone().text()}`);
  assert(s.calls.includes("claim_stripe_webhook_event"), "ignored Checkout event must be claimed");
  assert(s.calls.includes("finish_stripe_webhook_event"), "ignored Checkout event must be finalized");
});

Deno.test("recovery Checkout completion returns retryable failure if ledger finalization fails", async () => {
  const checkoutEvent = {
    id: "evt_checkoutcompleted",
    type: "checkout.session.completed",
    created: 1_800_000_000,
    data: { object: {
      object: "checkout.session",
      id: "cs_test_123",
      customer: "cus_123",
      metadata: {
        trial_reservation_id: "550e8400-e29b-41d4-a716-446655440000",
        company_id: "650e8400-e29b-41d4-a716-446655440000",
      },
    } },
  };
  const s = makeDependencies({
    recoveryEvent: checkoutEvent,
    ledgerEventType: "checkout.session.completed",
    ledgerObjectId: "cs_test_123",
    serviceRoleKey: "test-service-role",
    finishError: true,
  });
  const handler = createStripeWebhookHandler(s.deps);
  const response = await handler(new Request("https://local.test/stripe-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "authorization": "Bearer test-service-role",
      "x-autonomiq-stripe-recovery": "recovery-secret-for-tests",
    },
    body: JSON.stringify({ event_id: checkoutEvent.id }),
  }));
  assert(response.status === 503, "failed ledger finalization must remain retryable");
});
