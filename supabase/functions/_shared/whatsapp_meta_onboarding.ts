/**
 * Server-only Meta Embedded Signup code exchange and asset verification.
 *
 * The exchange code is short-lived and single-use: call this immediately from
 * the authenticated server callback. Never invoke it from browser code, log
 * its inputs/outputs, or return accessToken to the browser.
 *
 * This adapter performs read-only Graph API verification after exchanging the
 * code. It does not subscribe webhooks, register numbers, send messages, or
 * persist credentials.
 */
export type WhatsAppEmbeddedSignupInput = {
  code: string;
  wabaId: string;
  phoneNumberId: string;
};

export type WhatsAppMetaConfig = {
  apiVersion: string;
  appId: string;
  appSecret?: string;
};

export type WhatsAppMetaCredential = {
  /** Sensitive server-only value. Encrypt before persistence; never return to a client. */
  accessToken: string;
  wabaId: string;
  phoneNumberId: string;
};

export type WhatsAppMetaOnboardingResult =
  | { ok: true; credential: WhatsAppMetaCredential }
  | {
    ok: false;
    error:
      | "invalid_input"
      | "provider_unavailable"
      | "provider_rejected"
      | "asset_not_accessible"
      | "invalid_provider_response";
  };

type FetchLike = typeof fetch;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === "string" && /^\d{5,32}$/.test(value);
}

function validConfig(config: WhatsAppMetaConfig): boolean {
  return /^v\d+\.\d+$/.test(config.apiVersion) &&
    validId(config.appId) &&
    typeof config.appSecret === "string" &&
    config.appSecret.length >= 8 &&
    config.appSecret.length <= 512 &&
    config.appSecret.trim() === config.appSecret;
}

async function readJson(response: Response): Promise<unknown | null> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function graphGet(
  url: URL,
  accessToken: string | undefined,
  fetcher: FetchLike,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; kind: "network" | "rejected" | "invalid" }> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, kind: "network" };
  }

  const body = await readJson(response);
  if (!response.ok) return { ok: false, kind: "rejected" };
  if (!isRecord(body)) return { ok: false, kind: "invalid" };
  return { ok: true, body };
}

/**
 * Exchanges the short-lived Embedded Signup code and confirms that the
 * selected phone_number_id is actually visible under the authorized WABA.
 * No retry is attempted: the code is single-use and may already be consumed.
 */
export async function exchangeAndVerifyWhatsAppEmbeddedSignup(
  input: WhatsAppEmbeddedSignupInput,
  config: WhatsAppMetaConfig,
  fetcher: FetchLike = fetch,
): Promise<WhatsAppMetaOnboardingResult> {
  if (!validConfig(config) ||
    typeof input.code !== "string" ||
    input.code.length < 8 ||
    input.code.length > 4096 ||
    input.code.trim() !== input.code ||
    !validId(input.wabaId) ||
    !validId(input.phoneNumberId)) {
    return { ok: false, error: "invalid_input" };
  }

  // Meta's OAuth code exchange uses query parameters. This URL contains the
  // app secret and one-time code; never log it or include it in error details.
  const exchangeUrl = new URL(`https://graph.facebook.com/${config.apiVersion}/oauth/access_token`);
  exchangeUrl.searchParams.set("client_id", config.appId);
  exchangeUrl.searchParams.set("client_secret", config.appSecret!);
  exchangeUrl.searchParams.set("code", input.code);

  const exchanged = await graphGet(exchangeUrl, undefined, fetcher);
  if (!exchanged.ok) {
    return {
      ok: false,
      error: exchanged.kind === "network"
        ? "provider_unavailable"
        : exchanged.kind === "rejected"
        ? "provider_rejected"
        : "invalid_provider_response",
    };
  }

  const token = exchanged.body.access_token;
  const tokenType = exchanged.body.token_type;
  if (typeof token !== "string" || token.length < 16 || token.length > 8192 ||
    token.trim() !== token || (tokenType !== undefined &&
      (typeof tokenType !== "string" || tokenType.toLowerCase() !== "bearer"))) {
    return { ok: false, error: "invalid_provider_response" };
  }

  const phoneNumbersUrl = new URL(
    `https://graph.facebook.com/${config.apiVersion}/${input.wabaId}/phone_numbers`,
  );
  phoneNumbersUrl.searchParams.set("fields", "id");
  phoneNumbersUrl.searchParams.set("limit", "100");

  const assets = await graphGet(phoneNumbersUrl, token, fetcher);
  if (!assets.ok) {
    return {
      ok: false,
      error: assets.kind === "network"
        ? "provider_unavailable"
        : assets.kind === "rejected"
        ? "asset_not_accessible"
        : "invalid_provider_response",
    };
  }

  const data = assets.body.data;
  if (!Array.isArray(data) || data.length > 100 ||
    data.some((item) => !isRecord(item) || !validId(item.id))) {
    return { ok: false, error: "invalid_provider_response" };
  }

  if (!data.some((item) => isRecord(item) && item.id === input.phoneNumberId)) {
    return { ok: false, error: "asset_not_accessible" };
  }

  return {
    ok: true,
    credential: {
      accessToken: token,
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
    },
  };
}
