import { createStripeWebhookRecoveryHandler } from "./stripe_webhook_recovery_handler.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function setup(overrides: {
  enabled?: string;
  candidates?: unknown;
  rpcError?: boolean;
  fetchStatuses?: number[];
  fetchDelayMs?: number;
  candidateAttempts?: number[];
} = {}) {
  const calls: string[] = [];
  const requests: { url: string; init?: RequestInit }[] = [];
  let fetchIndex = 0;
  let activeFetches = 0;
  let maxActiveFetches = 0;
  const serviceKey = "service-role-test-secret";
  const recoverySecret = "recovery-secret-test";
  const deps = {
    env: (name: string) => ({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      STRIPE_WEBHOOK_RECOVERY_SECRET: recoverySecret,
      STRIPE_WEBHOOK_RECOVERY_ENABLED: overrides.enabled ?? "false",
    } as Record<string, string>)[name],
    createAdmin: (_url: string, _key: string, options: unknown) => {
      calls.push("create_admin");
      assert((options as { auth?: { persistSession?: boolean } }).auth?.persistSession === false,
        "service client must not persist sessions");
      return {
        rpc: async (name: string, args: Record<string, unknown>) => {
          calls.push(name);
          assert(args.p_limit === 20, "recovery batch size must remain capped at 20");
          return {
            data: overrides.candidates ?? [{
              stripe_event_id: "evt_123",
              event_type: "customer.subscription.updated",
              stripe_object_id: "sub_123",
              attempt_count: overrides.candidateAttempts?.[0] ?? 2,
            }],
            error: overrides.rpcError ? { code: "db_error" } : null,
          };
        },
      };
    },
    fetchWebhook: async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push("fetch_webhook");
      requests.push({ url: String(input), init });
      activeFetches++;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      const status = overrides.fetchStatuses?.[fetchIndex++] ?? 200;
      if (overrides.fetchDelayMs) await new Promise((resolve) => setTimeout(resolve, overrides.fetchDelayMs));
      activeFetches--;
      return new Response("{}", { status });
    },
  };
  return { deps, calls, requests, serviceKey, recoverySecret, get maxActiveFetches() { return maxActiveFetches; } };
}

Deno.test("recovery worker is disabled by default and does not create an admin client", async () => {
  const s = setup();
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(response.status === 503, "disabled recovery worker must fail closed");
  assert(s.calls.length === 0, "disabled worker must not access the database");
});

Deno.test("recovery worker requires the exact service-role bearer credential", async () => {
  const s = setup({ enabled: "true" });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: "Bearer user-jwt" },
  }));
  assert(response.status === 401, "non-service caller must be rejected");
  assert(s.calls.length === 0, "unauthorized caller must not access the database");
});

Deno.test("recovery worker lists a bounded batch and invokes the authenticated internal webhook path", async () => {
  const s = setup({ enabled: "true" });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(response.status === 200, "authorized recovery worker should complete");
  assert(s.calls.includes("list_stripe_webhook_recovery_candidates"), "candidate listing RPC was not called");
  assert(s.requests.length === 1, "candidate was not sent to webhook processor");
  const request = s.requests[0];
  assert(request.url === "https://project.supabase.co/functions/v1/stripe-webhook",
    "worker must call the fixed Stripe webhook function URL");
  const headers = new Headers(request.init?.headers);
  assert(headers.get("authorization") === `Bearer ${s.serviceKey}`, "service-role authorization missing");
  assert(headers.get("x-autonomiq-stripe-recovery") === s.recoverySecret, "internal recovery secret missing");
  assert(request.init?.redirect === "error", "worker must reject redirects");
  const body = JSON.parse(String(request.init?.body));
  assert(body.event_id === "evt_123" && Object.keys(body).length === 1,
    "worker must send only the ledger event ID");
  const result = await response.json();
  assert(result.processed === 1 && result.retryable === 0, "worker result counters are incorrect");
  assert(result.attempts_near_ceiling === 0, "ordinary candidate must not be flagged near the attempt ceiling");
  assert(typeof result.duration_ms === "number" && result.duration_ms >= 0,
    "worker must report a non-negative aggregate duration");
});

Deno.test("recovery worker isolates failed events and rejects malformed candidate identifiers", async () => {
  const s = setup({
    enabled: "true",
    candidates: [
      { stripe_event_id: "evt_123" },
      { stripe_event_id: "not-an-event-id" },
      { stripe_event_id: "evt_456" },
    ],
    fetchStatuses: [503, 200],
  });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(response.status === 200, "worker should isolate per-event failures");
  assert(s.requests.length === 2, "invalid candidate must not be sent to webhook processor");
  const result = await response.json();
  assert(result.checked === 3 && result.processed === 1 && result.retryable === 1 && result.invalid === 1,
    "worker must report isolated per-event outcomes");
});

Deno.test("recovery worker rejects database errors and unsupported HTTP methods", async () => {
  const s = setup({ enabled: "true", rpcError: true });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const getResponse = await handler(new Request("https://local.test/recovery", {
    method: "GET",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(getResponse.status === 405, "non-POST method must be rejected");
  const postResponse = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(postResponse.status === 503, "database error must fail closed");
  assert(!s.calls.includes("fetch_webhook"), "database failure must not invoke event processor");
});

Deno.test("recovery worker processes batches concurrently with a hard cap of four", async () => {
  const candidates = Array.from({ length: 20 }, (_, index) => ({
    stripe_event_id: `evt_batch${index}`,
    event_type: "customer.subscription.updated",
    stripe_object_id: `sub_batch${index}`,
    attempt_count: 1,
  }));
  const s = setup({ enabled: "true", candidates, fetchDelayMs: 10 });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  const result = await response.json();
  assert(response.status === 200, "concurrent batch should complete");
  assert(result.checked === 20 && result.processed === 20 && result.retryable === 0,
    "all independent candidates should be processed");
  assert(s.maxActiveFetches > 1, "worker should process independent events concurrently");
  assert(s.maxActiveFetches <= 4, "worker must never exceed four concurrent webhook requests");
});

Deno.test("recovery worker enforces its hard batch cap even if the candidate RPC over-returns rows", async () => {
  const candidates = Array.from({ length: 60 }, (_, index) => ({
    stripe_event_id: `evt_cap${index}`,
  }));
  const s = setup({ enabled: "true", candidates });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  assert(response.status === 200, "worker should safely process a bounded subset of candidates");
  const result = await response.json();
  assert(result.checked === 20, "worker must report no more than its hard batch cap");
  assert(s.requests.length === 20, "worker must never fan out more than 20 candidate rows");
});


Deno.test("recovery worker reports aggregate near-ceiling attempts without exposing event identifiers", async () => {
  const s = setup({
    enabled: "true",
    candidates: [
      { stripe_event_id: "evt_near7", attempt_count: 7 },
      { stripe_event_id: "evt_normal", attempt_count: 2 },
    ],
  });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  const result = await response.json();
  assert(response.status === 200, "worker should complete aggregate metrics request");
  assert(result.attempts_near_ceiling === 1, "worker must count candidates about to consume their final attempt");
  assert(typeof result.duration_ms === "number" && result.duration_ms >= 0,
    "worker must expose aggregate execution duration");
  assert(!JSON.stringify(result).includes("evt_near7") && !JSON.stringify(result).includes("evt_normal"),
    "aggregate response must not expose Stripe event identifiers");
});


Deno.test("recovery worker reports oldest queue age as an aggregate without event identifiers", async () => {
  const receivedAt = new Date(Date.now() - 90_000).toISOString();
  const s = setup({
    enabled: "true",
    candidates: [
      { stripe_event_id: "evt_old_queue", attempt_count: 1, received_at: receivedAt },
      { stripe_event_id: "evt_new_queue", attempt_count: 1, received_at: new Date(Date.now() - 15_000).toISOString() },
      { stripe_event_id: "evt_bad_timestamp", attempt_count: 1, received_at: "not-a-date" },
    ],
  });
  const handler = createStripeWebhookRecoveryHandler(s.deps);
  const response = await handler(new Request("https://local.test/recovery", {
    method: "POST",
    headers: { authorization: `Bearer ${s.serviceKey}` },
  }));
  const result = await response.json();
  assert(response.status === 200, "worker should report queue age");
  assert(typeof result.oldest_candidate_age_seconds === "number" &&
    result.oldest_candidate_age_seconds >= 80 &&
    result.oldest_candidate_age_seconds <= 100,
    "worker must report the oldest valid received_at age in seconds");
  assert(!JSON.stringify(result).includes("evt_old_queue") &&
    !JSON.stringify(result).includes("evt_new_queue"),
    "queue-age metrics must not expose event identifiers");
});
