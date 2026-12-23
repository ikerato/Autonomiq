import { buildCorsHeaders, parseJsonObject, parseRequiredAllowedOrigins } from "./security.ts";

type SelectedQuery = {
  eq: (column: string, value: unknown) => SelectedQuery;
  maybeSingle: () => PromiseLike<{ data: any; error: any }>;
  single: () => PromiseLike<{ data: any; error: any }>;
};
type TableQuery = { select: (columns: string) => SelectedQuery };
type SupabaseClient = {
  auth: { getUser: () => PromiseLike<{ data: { user: any }; error: any }> };
  from: (table: string) => TableQuery;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
};
export type StripeBillingDependencies = {
  env: (name: string) => string | undefined;
  createUserClient: (url: string, key: string, authorization: string) => SupabaseClient;
  createAdmin: (url: string, key: string) => SupabaseClient;
  fetchStripe: typeof fetch;
};
const MAX_BODY_BYTES = 8_192;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;


async function trialIdentityKeyHash(email: string, secret: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  if (!/^[^@ ]+@[^@ ]+\\.[^@ ]+$/.test(normalized) || /\\s/.test(normalized) || secret.length < 32) {
    throw new Error("Verified trial identity configuration is required");
  }
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(normalized)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers });
}
function safeAppBase(value: string | undefined, allowedOrigins: string[]): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        url.search || url.hash || !allowedOrigins.includes(url.origin)) return null;
    return url;
  } catch { return null; }
}
async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(req.headers.get("content-length") || "0");
  if (declared > MAX_BODY_BYTES || !req.body) return null;
  const reader = req.body.getReader();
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
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  const parsed = parseJsonObject(raw);
  return parsed.ok ? parsed.value : null;
}
async function stripePost(
  fetchStripe: typeof fetch,
  secret: string,
  path: string,
  values: Record<string, string>,
  idempotencyKey?: string,
): Promise<Record<string, unknown> | null> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  let response: Response;
  try {
    response = await fetchStripe(`https://api.stripe.com/v1/${path}`, {
      method: "POST",
      headers,
      body: new URLSearchParams(values),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
  } catch { return null; }
  if (!response.ok) return null;
  try {
    const value: unknown = await response.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown> : null;
  } catch { return null; }
}

export function createStripeBillingHandler(deps: StripeBillingDependencies) {
  return async (req: Request): Promise<Response> => {
    const allowedOrigins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(req, allowedOrigins);
    const respond = (data: unknown, status = 200) => json(data, status, cors);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = req.headers.get("Origin");
    if (origin && !allowedOrigins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return respond({ error: "Authentication required" }, 401);
    const supabaseUrl = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) return respond({ error: "Server configuration unavailable" }, 503);

    const userClient = deps.createUserClient(supabaseUrl, anonKey, authorization);
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user?.id) return respond({ error: "Invalid session" }, 401);

    const body = await readBody(req);
    if (!body) return respond({ error: "Invalid request body" }, 400);
    const action = body.action;
    const companyId = body.company_id;
    if (typeof companyId !== "string" || !UUID.test(companyId)) {
      return respond({ error: "A valid company_id is required" }, 400);
    }
    if (action !== "checkout" && action !== "portal") return respond({ error: "Unsupported billing action" }, 400);

    const enabledName = action === "checkout" ? "STRIPE_CHECKOUT_ENABLED" : "STRIPE_PORTAL_ENABLED";
    if (deps.env(enabledName) !== "true") return respond({ error: "Stripe billing actions are disabled" }, 503);

    const secret = deps.env("STRIPE_SECRET_KEY");
    if (!secret?.startsWith("sk_test_")) return respond({ error: "Stripe test-mode configuration is required" }, 503);
    const allowedBase = safeAppBase(deps.env("APP_BASE_URL"), allowedOrigins);
    if (!allowedBase) return respond({ error: "A valid HTTPS application return URL is required" }, 503);

    const { data: company, error: companyError } = await userClient
      .from("companies").select("id,name").eq("id", companyId).eq("owner_id", userData.user.id).single();
    if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);

    const admin = deps.createAdmin(supabaseUrl, serviceRoleKey);
    const { data: billing, error: billingError } = await admin
      .from("company_billing")
      .select("stripe_customer_id,stripe_subscription_id,subscription_status")
      .eq("company_id", companyId).maybeSingle();
    if (billingError) return respond({ error: "Billing state unavailable" }, 503);

    if (action === "checkout") {
      const interval = body.interval;
      if (interval !== "monthly" && interval !== "annual") return respond({ error: "A valid billing interval is required" }, 400);
      const checkoutRequestId = body.checkout_request_id;
      if (typeof checkoutRequestId !== "string" || !UUID.test(checkoutRequestId)) {
        return respond({ error: "A valid checkout_request_id is required for safe retries" }, 400);
      }
      const priceId = deps.env(interval === "monthly" ? "STRIPE_PRICE_MONTHLY" : "STRIPE_PRICE_ANNUAL");
      if (!priceId || !/^price_[A-Za-z0-9]+$/.test(priceId)) return respond({ error: "The selected plan is not configured" }, 503);
      if (billing?.stripe_subscription_id) {
        return respond({ error: "A subscription is already associated with this company" }, 409);
      }

      // Bind trial eligibility to a verified email as well as the owner UUID.
      // Only a keyed digest is persisted, so deleting/recreating an account with
      // the same verified email cannot reset trial eligibility.
      const identitySecret = deps.env("TRIAL_IDENTITY_HMAC_SECRET");
      if (typeof userData.user.email !== "string" || !userData.user.email_confirmed_at ||
          !identitySecret || identitySecret.length < 32) {
        return respond({ error: "A verified email and trial identity protection configuration are required" }, 503);
      }
      let identityKeyHash: string;
      try {
        identityKeyHash = await trialIdentityKeyHash(userData.user.email, identitySecret);
      } catch {
        return respond({ error: "Trial identity verification is unavailable" }, 503);
      }

      // Reserve once per owner and verified email identity. Browser retries
      // recover the same durable reservation and Stripe idempotency key.
      const { data: reservationData, error: reservationError } = await admin.rpc(
        "reserve_company_trial",
        { p_company_id: companyId, p_idempotency_key: checkoutRequestId, p_identity_key_hash: identityKeyHash },
      );
      const reservation = Array.isArray(reservationData) ? reservationData[0] : reservationData;
      if (reservationError || !reservation || typeof reservation.reservation_id !== "string" ||
          !UUID.test(reservation.reservation_id) || reservation.reservation_status !== "pending" || reservation.reserved_company_id !== companyId) {
        return respond({
          error: reservationError ? "Trial eligibility could not be reserved" :
            reservation?.reservation_status === "consumed" ? "This account has already used its trial" :
            reservation?.reservation_status === "pending" ? "Another Checkout attempt is already pending" :
            "Trial reservation is unavailable",
        }, reservationError ? 503 : 409);
      }
      const reservationId = reservation.reservation_id;

      let customerId = billing?.stripe_customer_id as string | null | undefined;
      if (!customerId) {
        const customerValues: Record<string, string> = {
          name: company.name,
          "metadata[company_id]": companyId,
          "metadata[owner_id]": userData.user.id,
        };
        if (typeof userData.user.email === "string" && userData.user.email.includes("@")) {
          customerValues.email = userData.user.email;
        }
        const customer = await stripePost(deps.fetchStripe, secret, "customers", customerValues,
          `autonomiq-customer-${companyId}`);
        customerId = typeof customer?.id === "string" && /^cus_[A-Za-z0-9]+$/.test(customer.id) ? customer.id : null;
        if (!customerId) return respond({ error: "Could not create or retrieve the billing customer" }, 502);
        const { data: saved, error: saveError } = await admin.rpc("set_stripe_customer_for_company", {
          p_company_id: companyId,
          p_stripe_customer_id: customerId,
        });
        if (saveError || saved !== true) return respond({ error: "Billing customer mapping could not be saved safely" }, 409);
      }

      const success = new URL(allowedBase.toString());
      success.searchParams.set("billing", "success");
      success.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
      const cancel = new URL(allowedBase.toString());
      cancel.searchParams.set("billing", "cancelled");
      const session = await stripePost(deps.fetchStripe, secret, "checkout/sessions", {
        mode: "subscription",
        customer: customerId,
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        "subscription_data[trial_period_days]": "14",
        success_url: success.toString(),
        cancel_url: cancel.toString(),
        client_reference_id: companyId,
        "metadata[company_id]": companyId,
        "metadata[trial_reservation_id]": reservationId,
        "subscription_data[metadata][company_id]": companyId,
        "subscription_data[metadata][trial_reservation_id]": reservationId,
      }, `autonomiq-checkout-${reservationId}`);
      if (typeof session?.id !== "string" || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(session.id) ||
          typeof session?.url !== "string" || !session.url.startsWith("https://checkout.stripe.com/")) {
        return respond({ error: "Stripe did not return a valid Checkout session" }, 502);
      }
      const { data: attached, error: attachError } = await admin.rpc("attach_company_trial_checkout", {
        p_reservation_id: reservationId,
        p_customer_id: customerId,
        p_session_id: session.id,
      });
      if (attachError || attached !== true) {
        return respond({ error: "Checkout was created but its trial reservation could not be attached; retry the same request" }, 409);
      }
      return respond({ success: true, url: session.url });
    }

    if (!billing?.stripe_customer_id || !/^cus_[A-Za-z0-9]+$/.test(billing.stripe_customer_id)) return respond({ error: "No valid Stripe customer is associated with this company" }, 409);
    const portal = await stripePost(deps.fetchStripe, secret, "billing_portal/sessions", {
      customer: billing.stripe_customer_id,
      return_url: allowedBase.toString(),
    });
    if (typeof portal?.url !== "string" || !portal.url.startsWith("https://billing.stripe.com/")) {
      return respond({ error: "Stripe did not return a valid customer portal URL" }, 502);
    }
    return respond({ success: true, url: portal.url });
  };
}
