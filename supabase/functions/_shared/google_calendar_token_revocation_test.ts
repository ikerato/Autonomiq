import { revokeGoogleCalendarRefreshToken } from "./google_calendar_token_revocation.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("Google Calendar token revocation sends refresh token only to Google over HTTPS", async () => {
  let calls = 0;
  const result = await revokeGoogleCalendarRefreshToken("test-refresh-token-value", async (input, init) => {
    calls++;
    assert(String(input) === "https://oauth2.googleapis.com/revoke", "must use Google's HTTPS revoke endpoint");
    assert(init?.method === "POST", "revocation must use POST");
    const body = new URLSearchParams(String(init?.body));
    assert(body.get("token") === "test-refresh-token-value", "refresh token must be in form body");
    assert(!JSON.stringify(init?.headers).includes("test-refresh-token-value"), "token must not appear in headers");
    return new Response(null, { status: 200 });
  });
  assert(calls === 1 && result.ok && result.status === "revoked", "successful revocation must be reported");
});

Deno.test("Google Calendar token revocation treats Google's invalid_token as already revoked", async () => {
  const result = await revokeGoogleCalendarRefreshToken("test-refresh-token-value", async () =>
    Response.json({ error: "invalid_token" }, { status: 400 }));
  assert(result.ok && result.status === "already_invalid", "invalid token can be safely removed locally");
});

Deno.test("Google Calendar token revocation fails closed on provider and network errors", async () => {
  const rejected = await revokeGoogleCalendarRefreshToken("test-refresh-token-value", async () =>
    Response.json({ error: "server_error" }, { status: 503 }));
  const unavailable = await revokeGoogleCalendarRefreshToken("test-refresh-token-value", async () => {
    throw new Error("network failure");
  });
  assert(!rejected.ok && rejected.error === "provider_rejected", "provider failure must not be treated as revoked");
  assert(!unavailable.ok && unavailable.error === "provider_unavailable", "network failure must not be treated as revoked");
});
