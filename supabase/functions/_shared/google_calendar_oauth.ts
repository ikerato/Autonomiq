const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";

export type GoogleCalendarOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

export type GoogleCalendarAuthorizationRequest = {
  url: string;
  state: string;
  codeVerifier: string;
  codeChallenge: string;
};

export type GoogleCalendarTokenResult =
  | { ok: true; accessToken: string; refreshToken: string; expiresIn: number; scope: string }
  | { ok: false; error: "invalid_input" | "provider_unavailable" | "provider_rejected" | "invalid_provider_response" | "refresh_token_missing" };

function isBase64Url(value: unknown, min = 43, max = 128): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max &&
    /^[A-Za-z0-9_-]+$/.test(value);
}

function validRedirectUri(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64Url(new Uint8Array(digest));
}

export function generateGoogleCalendarOAuthPkce(): { state: string; codeVerifier: string } {
  const stateBytes = crypto.getRandomValues(new Uint8Array(32));
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  return { state: base64Url(stateBytes), codeVerifier: base64Url(verifierBytes) };
}

export async function buildGoogleCalendarAuthorizationRequest(
  config: Pick<GoogleCalendarOAuthConfig, "clientId" | "redirectUri">,
  state: string,
  codeVerifier: string,
): Promise<GoogleCalendarAuthorizationRequest | null> {
  if (typeof config.clientId !== "string" || config.clientId.length < 10 ||
      config.clientId.length > 256 || /\s/.test(config.clientId) ||
      !validRedirectUri(config.redirectUri) || !isBase64Url(state) || !isBase64Url(codeVerifier)) {
    return null;
  }
  const codeChallenge = await sha256Base64Url(codeVerifier);
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_CALENDAR_SCOPE,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return { url: url.toString(), state, codeVerifier, codeChallenge };
}

export async function exchangeGoogleCalendarAuthorizationCode(
  input: {
    code: string;
    codeVerifier: string;
  },
  config: GoogleCalendarOAuthConfig,
  fetcher: typeof fetch = fetch,
): Promise<GoogleCalendarTokenResult> {
  if (typeof input.code !== "string" || input.code.length < 1 || input.code.length > 4096 ||
      input.code.trim() !== input.code || !isBase64Url(input.codeVerifier) ||
      typeof config.clientId !== "string" || config.clientId.length < 10 || config.clientId.length > 256 ||
      typeof config.clientSecret !== "string" || config.clientSecret.length < 1 || config.clientSecret.length > 512 ||
      !validRedirectUri(config.redirectUri)) {
    return { ok: false, error: "invalid_input" };
  }

  let response: Response;
  try {
    response = await fetcher(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: input.code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
        code_verifier: input.codeVerifier,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, error: "provider_unavailable" };
  }

  let body: unknown;
  try { body = await response.json(); } catch { body = null; }
  if (!response.ok) return { ok: false, error: "provider_rejected" };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "invalid_provider_response" };
  }

  const token = body as Record<string, unknown>;
  if (typeof token.access_token !== "string" || token.access_token.length < 16 ||
      token.access_token.length > 8192 || token.token_type !== "Bearer" ||
      typeof token.expires_in !== "number" || !Number.isInteger(token.expires_in) ||
      token.expires_in < 60 || token.expires_in > 86400 ||
      typeof token.scope !== "string" ||
      !token.scope.split(/\s+/).includes(GOOGLE_CALENDAR_SCOPE)) {
    return { ok: false, error: "invalid_provider_response" };
  }
  if (typeof token.refresh_token !== "string" || token.refresh_token.length < 16 ||
      token.refresh_token.length > 8192 || token.refresh_token.trim() !== token.refresh_token) {
    return { ok: false, error: "refresh_token_missing" };
  }

  return {
    ok: true,
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresIn: token.expires_in,
    scope: token.scope,
  };
}
