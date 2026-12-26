import {
  parseStripeSubscriptionEvent,
  parseStripeCheckoutSessionEvent,
  verifyStripeWebhookSignature,
} from "./stripe_webhook.ts";

type AdminClient = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
  from: (table: string) => any;
};

export type StripeWebhookDependencies = {
  env: (name: string) => string | undefined;
  createAdmin: (url: string, key: string, options: any) => AdminClient;
  fetchStripe: typeof fetch;
};

const MAX_BODY_BYTES = 256_000;

async function readLimitedBody(request: Request): Promise<string | null> {
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > MAX_BODY_BYTES || !request.body) return null;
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

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function stripeTimestamp(value: unknown): string | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? new Date(value * 1000).toISOString()
    : null;
}

function safeErrorCode(error: { code?: string; message?: string } | null): string {
  return (error?.code || "processing_error").slice(0, 100);
}

export function createStripeWebhookHandler(deps: StripeWebhookDependencies) {
  return async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  if (!(req.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return new Response("Unsupported media type", { status: 415 });
  }

  const rawBody = await readLimitedBody(req);
  if (rawBody === null || !rawBody.trim()) {
    return new Response("Invalid or oversized request body", { status: 400 });
  }

  const recoverySecret = deps.env("STRIPE_WEBHOOK_RECOVERY_SECRET");
  const suppliedRecoverySecret = req.headers.get("x-autonomiq-stripe-recovery");
  const isRecoveryRequest = !!recoverySecret && !!suppliedRecoverySecret &&
    recoverySecret.length === suppliedRecoverySecret.length &&
    Array.from(recoverySecret).reduce((diff, char, index) =>
      diff | (char.charCodeAt(0) ^ suppliedRecoverySecret.charCodeAt(index)), 0) === 0;

  let payload: unknown;
  let recoveryEventId: string | null = null;
  if (isRecoveryRequest) {
    // The Stripe webhook gateway intentionally has verify_jwt=false so Stripe
    // can call it. Therefore the private recovery path must independently
    // require the exact service-role bearer as well as its dedicated secret.
    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = req.headers.get("authorization") || "";
    const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const bearerMatches = !!serviceRoleKey && bearer.length === serviceRoleKey.length &&
      Array.from(serviceRoleKey).reduce((diff, char, index) =>
        diff | (char.charCodeAt(0) ^ bearer.charCodeAt(index)), 0) === 0;
    if (!bearerMatches) return new Response("Unauthorized recovery request", { status: 401 });

    let recoveryBody: unknown;
    try {
      recoveryBody = JSON.parse(rawBody);
    } catch {
      return new Response("Invalid recovery request", { status: 400 });
    }
    if (!recoveryBody || typeof recoveryBody !== "object" || Array.isArray(recoveryBody) ||
        Object.keys(recoveryBody as Record<string, unknown>).length !== 1 ||
        typeof (recoveryBody as Record<string, unknown>).event_id !== "string" ||
        !/^evt_[A-Za-z0-9]+$/.test((recoveryBody as Record<string, unknown>).event_id as string)) {
      return new Response("Invalid recovery request", { status: 400 });
    }
    recoveryEventId = (recoveryBody as Record<string, unknown>).event_id as string;
    const stripeSecretKey = deps.env("STRIPE_SECRET_KEY");
    if (!stripeSecretKey) return new Response("Recovery temporarily unavailable", { status: 503 });
    let eventResponse: Response;
    try {
      eventResponse = await deps.fetchStripe(
        `https://api.stripe.com/v1/events/${encodeURIComponent(recoveryEventId)}`,
        {
          headers: { Authorization: `Bearer ${stripeSecretKey}` },
          signal: AbortSignal.timeout(10_000),
          redirect: "error",
        },
      );
    } catch {
      return new Response("Stripe event recovery will be retried", { status: 503 });
    }
    if (!eventResponse.ok) return new Response("Stripe event recovery will be retried", { status: 503 });
    try {
      payload = await eventResponse.json();
    } catch {
      return new Response("Invalid Stripe recovered event", { status: 502 });
    }
  } else {
    if (!await verifyStripeWebhookSignature(
      rawBody,
      req.headers.get("stripe-signature"),
      deps.env("STRIPE_WEBHOOK_SECRET"),
    )) {
      return new Response("Invalid webhook signature", { status: 401 });
    }
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return new Response("Invalid JSON", { status: 400 });
    }
  }

  const checkoutEvent = parseStripeCheckoutSessionEvent(payload);
  if (checkoutEvent.ok) {
    // Checkout completion is reconciled by the subsequent subscription event.
    // Only an expiry event can release a reservation, and only after a fresh
    // authenticated GET confirms the canonical Checkout state.
    if (checkoutEvent.type === "checkout.session.completed") {
      if (!isRecoveryRequest) {
        return Response.json({ received: true, ignored: true, reason: "subscription_event_is_reconciliation_source" });
      }
      // The completed Checkout event is not a reconciliation trigger. Mark it
      // terminal in the ledger so the recovery worker does not fetch it forever.
      const supabaseUrl = deps.env("SUPABASE_URL");
      const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
      if (!supabaseUrl || !serviceRoleKey) {
        return new Response("Webhook temporarily unavailable", { status: 503 });
      }
      const admin = deps.createAdmin(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: ledger, error: ledgerError } = await admin.from("stripe_webhook_events")
        .select("event_type,stripe_object_id,processing_status")
        .eq("stripe_event_id", checkoutEvent.event.id)
        .maybeSingle();
      if (ledgerError || !ledger || ledger.event_type !== checkoutEvent.type ||
          ledger.stripe_object_id !== checkoutEvent.sessionId) {
        return new Response("Recovered event does not match the ledger", { status: 409 });
      }
      if (ledger.processing_status === "processed") {
        return Response.json({ received: true, duplicate: true });
      }
      const { data: attempt, error: claimError } = await admin.rpc("claim_stripe_webhook_event", {
        p_stripe_event_id: checkoutEvent.event.id,
      });
      if (claimError || typeof attempt !== "number") {
        return new Response("Webhook event is already being processed", { status: 503 });
      }
      const { error: finishError } = await admin.rpc("finish_stripe_webhook_event", {
        p_stripe_event_id: checkoutEvent.event.id,
        p_attempt_count: attempt,
        p_success: true,
        p_error_code: null,
      });
      if (finishError) return new Response("Webhook finalization will be retried", { status: 503 });
      return Response.json({ received: true, ignored: true, terminal: true });
    }
    const supabaseUrl = deps.env("SUPABASE_URL");
    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const stripeSecretKey = deps.env("STRIPE_SECRET_KEY");
    if (!supabaseUrl || !serviceRoleKey || !stripeSecretKey) {
      return new Response("Webhook temporarily unavailable", { status: 503 });
    }
    const admin = deps.createAdmin(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const checkout = checkoutEvent;
    const event = checkout.event;
    if (isRecoveryRequest) {
      if (event.id !== recoveryEventId) return new Response("Recovered event ID mismatch", { status: 409 });
      const { data: ledger, error: ledgerError } = await admin.from("stripe_webhook_events")
        .select("event_type,stripe_object_id,processing_status")
        .eq("stripe_event_id", event.id)
        .maybeSingle();
      if (ledgerError || !ledger || ledger.event_type !== event.type ||
          ledger.stripe_object_id !== checkout.sessionId) {
        return new Response("Recovered event does not match the ledger", { status: 409 });
      }
      if (ledger.processing_status === "processed") {
        return Response.json({ received: true, duplicate: true });
      }
    } else {
      const { data: recorded, error: recordError } = await admin.rpc("record_stripe_webhook_event", {
        p_stripe_event_id: event.id,
        p_event_type: event.type,
        p_stripe_object_id: checkout.sessionId,
        p_payload_sha256: await sha256Hex(rawBody),
        p_event_created_at: new Date(event.created * 1000).toISOString(),
      });
      if (recordError) {
        if (recordError.code === "23505") return new Response("Conflicting webhook event", { status: 409 });
        return new Response("Webhook temporarily unavailable", { status: 503 });
      }
      const currentRecord = Array.isArray(recorded) ? recorded[0] : recorded;
      if (currentRecord?.recorded_status === "processed") {
        return Response.json({ received: true, duplicate: true });
      }
    }
    const { data: attempt, error: claimError } = await admin.rpc("claim_stripe_webhook_event", {
      p_stripe_event_id: event.id,
    });
    if (claimError || typeof attempt !== "number") {
      return new Response("Webhook event is already being processed", { status: 503 });
    }
    const finishCheckout = async (success: boolean, errorCode?: string) => {
      const { error } = await admin.rpc("finish_stripe_webhook_event", {
        p_stripe_event_id: event.id,
        p_attempt_count: attempt,
        p_success: success,
        p_error_code: errorCode || null,
      });
      return !error;
    };
    const failCheckout = async (code: string, status = 503) => {
      await finishCheckout(false, code);
      return new Response("Stripe Checkout expiry reconciliation will be retried", { status });
    };
    let canonicalResponse: Response;
    try {
      canonicalResponse = await deps.fetchStripe(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(checkout.sessionId)}`,
        {
          headers: { Authorization: `Bearer ${stripeSecretKey}` },
          signal: AbortSignal.timeout(10_000),
          redirect: "error",
        },
      );
    } catch {
      return await failCheckout("stripe_checkout_api_unreachable");
    }
    if (!canonicalResponse.ok) return await failCheckout(`stripe_checkout_api_${canonicalResponse.status}`);
    let canonical: Record<string, unknown>;
    try {
      canonical = await canonicalResponse.json();
    } catch {
      return await failCheckout("stripe_checkout_api_invalid_json");
    }
    const canonicalCustomer = typeof canonical.customer === "string"
      ? canonical.customer
      : canonical.customer && typeof canonical.customer === "object" &&
          typeof (canonical.customer as Record<string, unknown>).id === "string"
        ? (canonical.customer as Record<string, unknown>).id as string
        : null;
    const canonicalMetadata = canonical.metadata && typeof canonical.metadata === "object" &&
        !Array.isArray(canonical.metadata)
      ? canonical.metadata as Record<string, unknown>
      : null;
    if (canonical.id !== checkout.sessionId || canonical.object !== "checkout.session" ||
        canonical.status !== "expired" || canonical.subscription !== null ||
        canonicalCustomer !== checkout.customerId ||
        canonicalMetadata?.trial_reservation_id !== checkout.reservationId ||
        canonicalMetadata?.company_id !== checkout.companyId) {
      return await failCheckout("stripe_checkout_expiry_snapshot_mismatch", 409);
    }
    const { data: released, error: releaseError } = await admin.rpc(
      "release_company_trial_reservation_after_verified_expiry",
      {
        p_reservation_id: checkout.reservationId,
        p_customer_id: canonicalCustomer,
        p_session_id: checkout.sessionId,
      },
    );
    if (releaseError || released !== true) {
      return await failCheckout("trial_reservation_release_rejected", 409);
    }
    if (!await finishCheckout(true)) {
      return new Response("Webhook finalization will be retried", { status: 503 });
    }
    return Response.json({ received: true, released: true });
  }

  const parsed = parseStripeSubscriptionEvent(payload);
  if (!parsed.ok) {
    if (parsed.ignored) return Response.json({ received: true, ignored: true });
    return new Response("Invalid subscription event", { status: 400 });
  }

  const supabaseUrl = deps.env("SUPABASE_URL");
  const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  const stripeSecretKey = deps.env("STRIPE_SECRET_KEY");
  if (!supabaseUrl || !serviceRoleKey || !stripeSecretKey) {
    console.error("Stripe webhook server configuration is incomplete");
    return new Response("Webhook temporarily unavailable", { status: 503 });
  }

  const admin = deps.createAdmin(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const event = parsed.event;
  if (isRecoveryRequest) {
    if (event.id !== recoveryEventId) return new Response("Recovered event ID mismatch", { status: 409 });
    const { data: ledger, error: ledgerError } = await admin.from("stripe_webhook_events")
      .select("event_type,stripe_object_id,processing_status")
      .eq("stripe_event_id", event.id)
      .maybeSingle();
    if (ledgerError || !ledger || ledger.event_type !== event.type ||
        ledger.stripe_object_id !== parsed.subscriptionId) {
      return new Response("Recovered event does not match the ledger", { status: 409 });
    }
    if (ledger.processing_status === "processed") {
      return Response.json({ received: true, duplicate: true });
    }
  } else {
    const { data: recorded, error: recordError } = await admin.rpc("record_stripe_webhook_event", {
      p_stripe_event_id: event.id,
      p_event_type: event.type,
      p_stripe_object_id: parsed.subscriptionId,
      p_payload_sha256: await sha256Hex(rawBody),
      p_event_created_at: new Date(event.created * 1000).toISOString(),
    });

    if (recordError) {
      if (recordError.code === "23505") return new Response("Conflicting webhook event", { status: 409 });
      console.error("Could not persist Stripe webhook event:", recordError.code || "unknown");
      return new Response("Webhook temporarily unavailable", { status: 503 });
    }

    const currentRecord = Array.isArray(recorded) ? recorded[0] : recorded;
    if (currentRecord?.recorded_status === "processed") {
      return Response.json({ received: true, duplicate: true });
    }
  }

  const { data: attempt, error: claimError } = await admin.rpc("claim_stripe_webhook_event", {
    p_stripe_event_id: event.id,
  });
  if (claimError || typeof attempt !== "number") {
    return new Response("Webhook event is already being processed", { status: 503 });
  }

  const finish = async (success: boolean, errorCode?: string) => {
    const { error } = await admin.rpc("finish_stripe_webhook_event", {
      p_stripe_event_id: event.id,
      p_attempt_count: attempt,
      p_success: success,
      p_error_code: errorCode || null,
    });
    return !error;
  };

  const fail = async (code: string, status = 503) => {
    await finish(false, code);
    return new Response("Stripe subscription reconciliation will be retried", { status });
  };

  // A new subscription event is the first point at which Stripe supplies the
  // subscription ID. Bind it only to the company row already mapped to the
  // customer ID from the signature-verified event; the canonical API snapshot
  // below still verifies the customer and price before changing billing state.
  const { data: boundCompanyId, error: bindingError } = await admin.rpc(
    "bind_stripe_subscription_to_customer",
    {
      p_stripe_subscription_id: parsed.subscriptionId,
      p_stripe_customer_id: parsed.customerId,
    },
  );
  if (bindingError || typeof boundCompanyId !== "string") {
    return await fail("subscription_customer_mapping_unavailable", 409);
  }

  const { data: billing, error: billingError } = await admin
    .from("company_billing")
    .select("stripe_customer_id,stripe_price_id,subscription_status,past_due_since")
    .eq("stripe_subscription_id", parsed.subscriptionId)
    .maybeSingle();

  if (billingError || !billing?.stripe_customer_id ||
      billing.stripe_customer_id !== parsed.customerId || !billing?.stripe_price_id) {
    return await fail("subscription_mapping_unavailable");
  }

  const { error: enqueueError } = await admin.rpc("enqueue_stripe_subscription_reconciliation", {
    p_stripe_subscription_id: parsed.subscriptionId,
  });
  if (enqueueError) return await fail(safeErrorCode(enqueueError));

  const { data: generation, error: queueClaimError } = await admin.rpc(
    "claim_stripe_subscription_reconciliation",
    { p_stripe_subscription_id: parsed.subscriptionId },
  );
  if (queueClaimError || typeof generation !== "number") {
    return await fail("subscription_reconciliation_busy");
  }

  let stripeResponse: Response;
  try {
    stripeResponse = await deps.fetchStripe(
      `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(parsed.subscriptionId)}`,
      {
        headers: { Authorization: `Bearer ${stripeSecretKey}` },
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      },
    );
  } catch {
    return await fail("stripe_api_unreachable");
  }
  if (!stripeResponse.ok) return await fail(`stripe_api_${stripeResponse.status}`);

  let subscription: Record<string, unknown>;
  try {
    subscription = await stripeResponse.json();
  } catch {
    return await fail("stripe_api_invalid_json");
  }

  const customerId = typeof subscription.customer === "string"
    ? subscription.customer
    : subscription.customer && typeof subscription.customer === "object" &&
        typeof (subscription.customer as Record<string, unknown>).id === "string"
      ? (subscription.customer as Record<string, unknown>).id as string
      : null;
  const items = subscription.items && typeof subscription.items === "object"
    ? (subscription.items as Record<string, unknown>).data
    : null;
  const firstItem = Array.isArray(items) && items.length === 1 && items[0] && typeof items[0] === "object"
    ? items[0] as Record<string, unknown>
    : null;
  const price = firstItem?.price && typeof firstItem.price === "object"
    ? firstItem.price as Record<string, unknown>
    : null;
  const recurring = price?.recurring && typeof price.recurring === "object"
    ? price.recurring as Record<string, unknown>
    : null;
  const priceId = typeof price?.id === "string" ? price.id : null;
  const interval = recurring?.interval === "month" ? "monthly"
    : recurring?.interval === "year" ? "annual" : null;
  const status = typeof subscription.status === "string" ? subscription.status : null;
  const allowedStatuses = new Set([
    "trialing", "active", "past_due", "unpaid",
    "incomplete", "incomplete_expired", "canceled", "paused",
  ]);

  if (subscription.id !== parsed.subscriptionId || customerId !== billing.stripe_customer_id ||
      !priceId || priceId !== billing.stripe_price_id || !interval ||
      !status || !allowedStatuses.has(status)) {
    return await fail("stripe_snapshot_mapping_or_state_mismatch", 409);
  }

  const trialStart = stripeTimestamp(subscription.trial_start);
  const trialEnd = stripeTimestamp(subscription.trial_end);
  const periodStart = stripeTimestamp(subscription.current_period_start);
  const periodEnd = stripeTimestamp(subscription.current_period_end);
  const pastDueSince = status === "past_due"
    ? (billing.subscription_status === "past_due" && billing.past_due_since
      ? billing.past_due_since
      : new Date().toISOString())
    : null;

  if (status === "trialing") {
    const metadata = subscription.metadata && typeof subscription.metadata === "object" &&
        !Array.isArray(subscription.metadata)
      ? subscription.metadata as Record<string, unknown>
      : null;
    const reservationId = typeof metadata?.trial_reservation_id === "string"
      ? metadata.trial_reservation_id : null;
    const metadataCompanyId = typeof metadata?.company_id === "string"
      ? metadata.company_id : null;
    if (!reservationId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reservationId) ||
        metadataCompanyId !== boundCompanyId || !trialStart || !trialEnd ||
        Math.abs(Date.parse(trialEnd) - Date.parse(trialStart) - 14 * 24 * 60 * 60 * 1000) > 1000) {
      return await fail("trial_reservation_metadata_or_period_mismatch", 409);
    }
    const { data: consumed, error: consumeError } = await admin.rpc(
      "consume_company_trial_reservation",
      {
        p_reservation_id: reservationId,
        p_company_id: boundCompanyId,
        p_customer_id: customerId,
        p_subscription_id: parsed.subscriptionId,
        p_trial_started_at: trialStart,
        p_trial_ends_at: trialEnd,
      },
    );
    if (consumeError || consumed !== true) {
      return await fail("trial_reservation_consumption_rejected", 409);
    }
  }

  const { data: applied, error: applyError } = await admin.rpc("apply_stripe_subscription_snapshot", {
    p_stripe_subscription_id: parsed.subscriptionId,
    p_generation: generation,
    p_stripe_customer_id: customerId,
    p_stripe_price_id: priceId,
    p_plan_interval: interval,
    p_subscription_status: status,
    p_trial_started_at: trialStart,
    p_trial_ends_at: trialEnd,
    p_past_due_since: pastDueSince,
    p_current_period_start: periodStart,
    p_current_period_end: periodEnd,
    p_cancel_at_period_end: subscription.cancel_at_period_end === true,
  });

  if (applyError) return await fail(safeErrorCode(applyError));
  if (applied !== true) return await fail("stale_subscription_snapshot");


  if (!await finish(true)) {
    console.error("Stripe subscription reconciled but event ledger finalization failed");
    return new Response("Webhook finalization will be retried", { status: 503 });
  }

  return Response.json({ received: true, reconciled: true });

  };
}
