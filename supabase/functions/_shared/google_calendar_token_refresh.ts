const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export type GoogleCalendarRefreshResult =
  | { ok: true; accessToken: string; expiresIn: number }
  | { ok: false; error: "invalid_input" | "invalid_grant" | "provider_unavailable" | "provider_rejected" | "invalid_provider_response" };

export async function refreshGoogleCalendarAccessToken(
  refreshToken: string,
  config: { clientId: string; clientSecret: string },
  fetcher: typeof fetch = fetch,
): Promise<GoogleCalendarRefreshResult> {
  if (typeof refreshToken !== "string" || refreshToken.length < 16 || refreshToken.length > 8192 ||
      refreshToken.trim() !== refreshToken || typeof config.clientId !== "string" ||
      config.clientId.length < 10 || config.clientId.length > 256 ||
      typeof config.clientSecret !== "string" || config.clientSecret.length < 1 ||
      config.clientSecret.length > 512) return { ok: false, error: "invalid_input" };
  let response: Response;
  try {
    response = await fetcher(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId, client_secret: config.clientSecret,
        refresh_token: refreshToken, grant_type: "refresh_token",
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch { return { ok: false, error: "provider_unavailable" }; }
  let payload: unknown;
  try { payload = await response.json(); } catch { payload = null; }
  if (!response.ok) {
    if (response.status === 400 && payload && typeof payload === "object" &&
        (payload as Record<string, unknown>).error === "invalid_grant") {
      return { ok: false, error: "invalid_grant" };
    }
    if (response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500) {
      return { ok: false, error: "provider_unavailable" };
    }
    return { ok: false, error: "provider_rejected" };
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, error: "invalid_provider_response" };
  }
  const token = payload as Record<string, unknown>;
  if (typeof token.access_token !== "string" || token.access_token.length < 16 ||
      token.access_token.length > 8192 || token.token_type !== "Bearer" ||
      typeof token.expires_in !== "number" || !Number.isInteger(token.expires_in) ||
      token.expires_in < 60 || token.expires_in > 86400 ||
      (token.scope !== undefined && (typeof token.scope !== "string" ||
        !token.scope.split(/\s+/).includes("https://www.googleapis.com/auth/calendar.events.owned")))) {
    return { ok: false, error: "invalid_provider_response" };
  }
  return { ok: true, accessToken: token.access_token, expiresIn: token.expires_in };
}
