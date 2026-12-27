const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";

export type GoogleCalendarRevocationResult =
  | { ok: true; status: "revoked" | "already_invalid" }
  | { ok: false; error: "invalid_input" | "provider_unavailable" | "provider_rejected" };

/** Revokes a refresh token server-side. Never returns or logs token/provider payloads. */
export async function revokeGoogleCalendarRefreshToken(
  refreshToken: string,
  fetcher: typeof fetch = fetch,
): Promise<GoogleCalendarRevocationResult> {
  if (typeof refreshToken !== "string" || refreshToken.length < 16 ||
      refreshToken.length > 8192 || refreshToken.trim() !== refreshToken) {
    return { ok: false, error: "invalid_input" };
  }
  let response: Response;
  try {
    response = await fetcher(GOOGLE_REVOKE_ENDPOINT, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return { ok: false, error: "provider_unavailable" };
  }
  if (response.ok) return { ok: true, status: "revoked" };
  if (response.status === 400) {
    let payload: unknown;
    try { payload = await response.json(); } catch { payload = null; }
    if (payload && typeof payload === "object" && !Array.isArray(payload) &&
        (payload as Record<string, unknown>).error === "invalid_token") {
      return { ok: true, status: "already_invalid" };
    }
  }
  return { ok: false, error: "provider_rejected" };
}
