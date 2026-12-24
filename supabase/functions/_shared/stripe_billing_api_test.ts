import { createStripeBillingHandler } from "./stripe_billing_api.ts";

const companyId = "52000000-0000-4000-8000-000000000001";
const ownerId = "51000000-0000-4000-8000-000000000001";
const checkoutRequestId = "53000000-0000-4000-8000-000000000001";
const reservationId = "54000000-0000-4000-8000-000000000001";
const baseEnv: Record<string, string> = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  STRIPE_SECRET_KEY: "sk_test_unit",
  STRIPE_CHECKOUT_ENABLED: "true",
  STRIPE_PORTAL_ENABLED: "true",
  STRIPE_PRICE_MONTHLY: "price_monthlytest",
  STRIPE_PRICE_ANNUAL: "price_annualtest",
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  APP_BASE_URL: "https://app.example.test/",
  TRIAL_IDENTITY_HMAC_SECRET: "test-only-hmac-secret-with-at-least-32-bytes",
};

function setup(options: {
  env?: Record<string, string | undefined>;
  user?: any;
  company?: any;
  billing?: any;
  reservation?: any;
  stripe?: (url: string, init?: RequestInit) => Promise<Response>;
} = {}) {
  const env = { ...baseEnv, ...options.env };
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const company = options.company === undefined ? { id: companyId, name: "Test Co" } : options.company;
  const billing = options.billing === undefined ? null : options.billing;
  const user = options.user === undefined ? { id: ownerId, email: "owner@example.test", email_confirmed_at: "2026-01-01T00:00:00.000Z" } : options.user;
  const userClient = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        single: async () => ({ data: table === "companies" ? company : null, error: company ? null : { code: "PGRST116" } }),
        maybeSingle: async () => ({ data: null, error: null }),
      };
      return query;
    },
  };
  const admin = {
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: table === "company_billing" ? billing : null, error: null }),
        single: async () => ({ data: null, error: null }),
      };
      return query;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      if (name === "reserve_company_trial") return { data: [options.reservation ?? { reservation_id: reservationId, reservation_status: "pending", reserved_company_id: companyId }], error: null };
      if (name === "attach_company_trial_checkout") return { data: true, error: null };
      return { data: true, error: null };
    },
  };
  const fetchStripe = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (options.stripe) return options.stripe(url, init);
    if (url.endsWith("/customers")) return Response.json({ id: "cus_unit123" });
    if (url.endsWith("/checkout/sessions")) return Response.json({ id: "cs_test_unit", url: "https://checkout.stripe.com/c/pay/cs_test_unit" });
    if (url.endsWith("/billing_portal/sessions")) return Response.json({ id: "bps_unit", url: "https://billing.stripe.com/p/session/unit" });
    return new Response("not found", { status: 404 });
  };
  const handler = createStripeBillingHandler({
    env: (name) => env[name],
    createUserClient: () => userClient as any,
    createAdmin: () => admin as any,
    fetchStripe,
  });
  const request = (body: unknown, authorization = "Bearer user-jwt") => new Request("https://edge.example.test", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: authorization,
      Origin: "https://app.example.test",
    },
    body: JSON.stringify(body),
  });
  return { handler, request, calls, rpcCalls };
}

Deno.test("Checkout uses only server-configured price and test-mode Stripe key", async () => {
  const test = setup();
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId, price_id: "price_attacker",
  }));
  const result = await response.json();
  if (response.status !== 200 || result.url !== "https://checkout.stripe.com/c/pay/cs_test_unit") {
    throw new Error("Checkout session was not returned");
  }
  if (test.calls.length !== 2) throw new Error("Expected one customer and one Checkout API call");
  const checkout = test.calls[1];
  const form = new URLSearchParams(String(checkout.init?.body));
  if (form.get("line_items[0][price]") !== "price_monthlytest") throw new Error("Client price override was accepted");
  if (form.get("customer") !== "cus_unit123") throw new Error("Checkout customer mapping missing");
  if (form.get("mode") !== "subscription") throw new Error("Checkout mode must be subscription");
  if (form.get("subscription_data[trial_period_days]") !== "14") throw new Error("Checkout must configure the approved 14-day trial");
  if (form.get("metadata[trial_reservation_id]") !== reservationId ||
      form.get("subscription_data[metadata][trial_reservation_id]") !== reservationId) {
    throw new Error("Checkout and subscription reservation metadata must match");
  }
  if (String((checkout.init?.headers as Record<string, string>)["Idempotency-Key"]) !== `autonomiq-checkout-${reservationId}`) {
    throw new Error("Checkout idempotency key must be tied to the durable reservation");
  }
  const reserve = test.rpcCalls.find((call) => call.name === "reserve_company_trial");
  const attach = test.rpcCalls.find((call) => call.name === "attach_company_trial_checkout");
  if (!reserve || reserve.args.p_company_id !== companyId || reserve.args.p_idempotency_key !== checkoutRequestId) {
    throw new Error("Trial reservation must be owner-scoped and idempotent");
  }
  if (!attach || attach.args.p_reservation_id !== reservationId || attach.args.p_session_id !== "cs_test_unit") {
    throw new Error("Created Checkout session must be attached to its reservation");
  }
  if (!test.rpcCalls.some((call) => call.name === "set_stripe_customer_for_company")) {
    throw new Error("Stripe customer mapping was not persisted");
  }
});

Deno.test("Checkout fails closed unless the explicit TEST feature flag is true", async () => {
  const test = setup({ env: { STRIPE_CHECKOUT_ENABLED: "false" } });
  const response = await test.handler(test.request({ action: "checkout", company_id: companyId, interval: "monthly" }));
  if (response.status !== 503 || test.calls.length !== 0) throw new Error("Disabled Checkout reached Stripe");
});

Deno.test("live Stripe secret keys are rejected before any provider request", async () => {
  const test = setup({ env: { STRIPE_SECRET_KEY: "sk_live_never" } });
  const response = await test.handler(test.request({ action: "checkout", company_id: companyId, interval: "monthly" }));
  if (response.status !== 503 || test.calls.length !== 0) throw new Error("Live Stripe key was accepted");
});

Deno.test("Customer Portal requires an existing mapped customer", async () => {
  const test = setup({ billing: { stripe_customer_id: "cus_existing123", stripe_subscription_id: "sub_existing123", subscription_status: "active" } });
  const response = await test.handler(test.request({ action: "portal", company_id: companyId }));
  const result = await response.json();
  if (response.status !== 200 || result.url !== "https://billing.stripe.com/p/session/unit") {
    throw new Error("Customer Portal session was not returned");
  }
  const form = new URLSearchParams(String(test.calls[0]?.init?.body));
  if (form.get("customer") !== "cus_existing123") throw new Error("Portal used an untrusted customer ID");
});

Deno.test("non-owner company access is rejected before contacting Stripe", async () => {
  const test = setup({ company: null });
  const response = await test.handler(test.request({ action: "checkout", company_id: companyId, interval: "monthly" }));
  if (response.status !== 404 || test.calls.length !== 0) throw new Error("Non-owner was allowed to create a Checkout session");
});

Deno.test("unauthenticated requests are rejected", async () => {
  const test = setup();
  const response = await test.handler(test.request({ action: "checkout", company_id: companyId, interval: "monthly" }, ""));
  if (response.status !== 401 || test.calls.length !== 0) throw new Error("Unauthenticated request reached billing logic");
});
Deno.test("oversized request bodies are rejected without contacting Stripe", async () => {
  const test = setup();
  const response = await test.handler(new Request("https://edge.example.test", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer user-jwt",
      Origin: "https://app.example.test",
    },
    body: JSON.stringify({
      action: "checkout",
      company_id: companyId,
      interval: "monthly",
      extra: "x".repeat(9_000),
    }),
  }));
  if (response.status !== 400 || test.calls.length !== 0) {
    throw new Error("Oversized request body was not rejected before Stripe access");
  }
});

Deno.test("failed Checkout does not consume trial eligibility", async () => {
  const test = setup({
    stripe: async (url) => {
      if (url.endsWith("/customers")) return Response.json({ id: "cus_unit123" });
      if (url.endsWith("/checkout/sessions")) return new Response("temporary Stripe failure", { status: 503 });
      return new Response("unexpected Stripe endpoint", { status: 404 });
    },
  });
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  if (response.status !== 502) throw new Error("Stripe Checkout failure should be surfaced as a gateway error");
  if (!test.rpcCalls.some((call) => call.name === "reserve_company_trial")) {
    throw new Error("Checkout must reserve eligibility before creating a session");
  }
  if (test.rpcCalls.some((call) => call.name === "attach_company_trial_checkout" ||
      call.name === "consume_company_trial_reservation" || call.name === "claim_company_trial")) {
    throw new Error("A failed Checkout attempt must not attach or consume a trial reservation");
  }
});


Deno.test("Checkout retry after an uncertain network result reuses the durable reservation idempotency key", async () => {
  let checkoutAttempts = 0;
  const test = setup({
    stripe: async (url, init) => {
      if (url.endsWith("/customers")) return Response.json({ id: "cus_unit123" });
      if (url.endsWith("/checkout/sessions")) {
        checkoutAttempts += 1;
        const key = (init?.headers as Record<string, string>)["Idempotency-Key"];
        if (key !== `autonomiq-checkout-${reservationId}`) {
          throw new Error("Checkout retry changed its Stripe idempotency key");
        }
        if (checkoutAttempts === 1) throw new TypeError("simulated network timeout after Stripe accepted request");
        return Response.json({ id: "cs_test_unit", url: "https://checkout.stripe.com/c/pay/cs_test_unit" });
      }
      return new Response("unexpected Stripe endpoint", { status: 404 });
    },
  });
  const first = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  if (first.status !== 502) throw new Error("uncertain first attempt should return a retryable gateway error");
  if (test.rpcCalls.some((call) => call.name === "attach_company_trial_checkout")) {
    throw new Error("timed-out attempt must not attach an unconfirmed Checkout session");
  }
  const retryRequestId = "53000000-0000-4000-8000-000000000002";
  const second = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: retryRequestId,
  }));
  const result = await second.json();
  if (second.status !== 200 || result.url !== "https://checkout.stripe.com/c/pay/cs_test_unit") {
    throw new Error("retry did not recover the idempotent Checkout session");
  }
  const reservationCalls = test.rpcCalls.filter((call) => call.name === "reserve_company_trial");
  if (reservationCalls.length !== 2) throw new Error("both attempts should recover the durable reservation");
  if (reservationCalls[0].args.p_idempotency_key !== checkoutRequestId ||
      reservationCalls[1].args.p_idempotency_key !== retryRequestId) {
    throw new Error("request idempotency keys were not passed to reservation recovery");
  }
  if (test.rpcCalls.filter((call) => call.name === "attach_company_trial_checkout").length !== 1) {
    throw new Error("recovered Checkout session must be attached exactly once");
  }
});


Deno.test("Checkout rejects an identity that has already consumed its trial before contacting Stripe", async () => {
  const test = setup({
    reservation: {
      reservation_id: reservationId,
      reservation_status: "consumed",
      reserved_company_id: companyId,
    },
  });
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  const result = await response.json();
  if (response.status !== 409 || result.error !== "This account has already used its trial") {
    throw new Error("A previously consumed trial identity must be rejected");
  }
  if (test.calls.length !== 0 || test.rpcCalls.some((call) => call.name === "attach_company_trial_checkout")) {
    throw new Error("A consumed trial identity must be rejected before Stripe side effects");
  }
});

Deno.test("trial identity HMAC normalizes email casing and surrounding whitespace", async () => {
  const first = setup({
    user: { id: ownerId, email: "  Owner@Example.Test ", email_confirmed_at: "2026-01-01T00:00:00.000Z" },
  });
  const second = setup({
    user: { id: ownerId, email: "owner@example.test", email_confirmed_at: "2026-01-01T00:00:00.000Z" },
  });
  const request = (test: ReturnType<typeof setup>) => test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  const [firstResponse, secondResponse] = await Promise.all([request(first), request(second)]);
  if (firstResponse.status !== 200 || secondResponse.status !== 200) {
    throw new Error("Both verified email variants should pass normalization");
  }
  const firstHash = first.rpcCalls.find((call) => call.name === "reserve_company_trial")?.args.p_identity_key_hash;
  const secondHash = second.rpcCalls.find((call) => call.name === "reserve_company_trial")?.args.p_identity_key_hash;
  if (typeof firstHash !== "string" || firstHash.length !== 64 || firstHash !== secondHash) {
    throw new Error("Email casing/whitespace must produce the same keyed identity digest");
  }
});

Deno.test("Checkout fails closed when the verified-email identity secret is missing", async () => {
  const test = setup({ env: { TRIAL_IDENTITY_HMAC_SECRET: undefined } });
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  if (response.status !== 503 || test.rpcCalls.length !== 0 || test.calls.length !== 0) {
    throw new Error("Checkout must not proceed without durable identity protection");
  }
});

Deno.test("Checkout fails closed when the account email is not verified", async () => {
  const test = setup({ user: { id: ownerId, email: "owner@example.test", email_confirmed_at: null } });
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly", checkout_request_id: checkoutRequestId,
  }));
  if (response.status !== 503 || test.rpcCalls.length !== 0 || test.calls.length !== 0) {
    throw new Error("Unverified email must not receive a trial reservation");
  }
});

Deno.test("Checkout rejects missing idempotency key before contacting Stripe", async () => {
  const test = setup();
  const response = await test.handler(test.request({
    action: "checkout", company_id: companyId, interval: "monthly",
  }));
  if (response.status !== 400 || test.calls.length !== 0 || test.rpcCalls.length !== 0) {
    throw new Error("Checkout without a stable request id must be rejected before side effects");
  }
});

