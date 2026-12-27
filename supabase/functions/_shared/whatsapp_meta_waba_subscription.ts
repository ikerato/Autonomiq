/**
 * Explicit, server-only subscription of AUTONOMIQ's Meta app to a customer WABA.
 * Call only after an owner-triggered confirmation. Never from onboarding implicitly.
 *
 * Meta's official Embedded Signup Postman collection documents POST
 * /{WABA_ID}/subscribed_apps. The Graph API reference exposes GET but currently
 * describes the edge as non-creatable; therefore we require a successful POST
 * response AND a read-after-write GET showing our app ID before reporting ready.
 */
export type WhatsAppWabaSubscriptionInput = {
  wabaId: string;
  accessToken: string;
};

export type WhatsAppWabaSubscriptionResult =
  | { ok: true; subscribed: true; verified: true }
  | { ok: false; error: "invalid_input" | "provider_unavailable" | "provider_rejected" | "invalid_provider_response" | "subscription_not_visible" };

export type WhatsAppWabaSubscriptionConfig = {
  apiVersion: string;
  appId: string;
};

type FetchLike = typeof fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && /^\d{5,32}$/.test(value);
}

async function parseJson(response: Response): Promise<unknown | null> {
  try { return await response.json(); } catch { return null; }
}

async function graphRequest(
  url: URL,
  method: "GET" | "POST",
  accessToken: string,
  fetcher: FetchLike,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; error: "network" | "rejected" | "invalid" }> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method,
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      ...(method === "POST" ? { body: new URLSearchParams() } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, error: "network" };
  }
  const body = await parseJson(response);
  if (!response.ok) return { ok: false, error: "rejected" };
  if (!isRecord(body)) return { ok: false, error: "invalid" };
  return { ok: true, body };
}

/**
 * Performs the WABA subscription only when explicitly invoked, then verifies
 * read-after-write visibility. It does not configure app-level webhook fields
 * in Meta App Dashboard and never sends messages.
 */
export async function subscribeAndVerifyWhatsAppWaba(
  input: WhatsAppWabaSubscriptionInput,
  config: WhatsAppWabaSubscriptionConfig,
  fetcher: FetchLike = fetch,
): Promise<WhatsAppWabaSubscriptionResult> {
  if (!/^v\d+\.\d+$/.test(config.apiVersion) || !validId(config.appId) ||
    !validId(input.wabaId) || typeof input.accessToken !== "string" ||
    input.accessToken.length < 16 || input.accessToken.length > 8192 ||
    input.accessToken.trim() !== input.accessToken) {
    return { ok: false, error: "invalid_input" };
  }

  const url = new URL(`https://graph.facebook.com/${config.apiVersion}/${input.wabaId}/subscribed_apps`);
  const subscribed = await graphRequest(url, "POST", input.accessToken, fetcher);
  if (!subscribed.ok) {
    return {
      ok: false,
      error: subscribed.error === "network" ? "provider_unavailable" :
        subscribed.error === "rejected" ? "provider_rejected" : "invalid_provider_response",
    };
  }
  if (subscribed.body.success !== true) return { ok: false, error: "invalid_provider_response" };

  const verified = await graphRequest(url, "GET", input.accessToken, fetcher);
  if (!verified.ok) {
    return {
      ok: false,
      error: verified.error === "network" ? "provider_unavailable" :
        verified.error === "rejected" ? "provider_rejected" : "invalid_provider_response",
    };
  }
  const data = verified.body.data;
  if (!Array.isArray(data) || data.length > 100 ||
    data.some((item) => !isRecord(item) || !validId(item.id))) {
    return { ok: false, error: "invalid_provider_response" };
  }
  if (!data.some((item) => isRecord(item) && item.id === config.appId)) {
    return { ok: false, error: "subscription_not_visible" };
  }
  return { ok: true, subscribed: true, verified: true };
}
