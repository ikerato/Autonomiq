import { refreshGoogleCalendarAccessToken } from "./google_calendar_token_refresh.ts";
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const config = { clientId: "123456789012-example.apps.googleusercontent.com", clientSecret: "test-client-secret" };
const refreshToken = "test-google-refresh-token-value";

Deno.test("Google refresh exchanges token server-side and never sends it in URL", async () => {
  const result = await refreshGoogleCalendarAccessToken(refreshToken, config, async (input, init) => {
    assert(String(input) === "https://oauth2.googleapis.com/token", "unexpected endpoint");
    assert(init?.method === "POST" && init.cache === "no-store", "must use POST no-store");
    const form = new URLSearchParams(String(init.body));
    assert(form.get("grant_type") === "refresh_token", "wrong grant");
    assert(form.get("refresh_token") === refreshToken, "refresh token must be in body");
    assert(form.get("client_secret") === config.clientSecret, "client secret must be in body");
    return Response.json({ access_token: "test-access-token-value", token_type: "Bearer",
      expires_in: 3600, scope: "https://www.googleapis.com/auth/calendar.events.owned" });
  });
  assert(result.ok && result.accessToken === "test-access-token-value", "refresh should return access token");
});

Deno.test("Google refresh distinguishes revoked refresh token", async () => {
  const result = await refreshGoogleCalendarAccessToken(refreshToken, config,
    async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
  assert(!result.ok && result.error === "invalid_grant", "invalid_grant must require reauthorization");
});

Deno.test("Google refresh rejects malformed provider response", async () => {
  const result = await refreshGoogleCalendarAccessToken(refreshToken, config,
    async () => Response.json({ access_token: "short", token_type: "Bearer", expires_in: 1 }));
  assert(!result.ok && result.error === "invalid_provider_response", "malformed response must fail closed");
});

Deno.test("Google refresh handles server failure and network failure", async () => {
  const rejected = await refreshGoogleCalendarAccessToken(refreshToken, config,
    async () => Response.json({ error: "temporarily_unavailable" }, { status: 503 }));
  const offline = await refreshGoogleCalendarAccessToken(refreshToken, config, async () => { throw new Error("offline"); });
  assert(!rejected.ok && rejected.error === "provider_unavailable", "server failure must be classified as temporary");
  assert(!offline.ok && offline.error === "provider_unavailable", "network failure must be classified");
});


Deno.test("Google refresh classifies rate limits and server errors as temporary", async () => {
  for (const status of [408, 425, 429, 500, 502, 503, 504]) {
    const result = await refreshGoogleCalendarAccessToken(refreshToken, config,
      async () => Response.json({ error: "temporarily_unavailable" }, { status }));
    assert(!result.ok && result.error === "provider_unavailable",
      `HTTP ${status} must be retryable after a later manual sync`);
  }
});

Deno.test("Google refresh keeps permanent client rejection distinct from transient failure", async () => {
  const result = await refreshGoogleCalendarAccessToken(refreshToken, config,
    async () => Response.json({ error: "invalid_client" }, { status: 401 }));
  assert(!result.ok && result.error === "provider_rejected",
    "invalid client credentials must not be classified as a transient outage");
});

Deno.test("Google refresh validates input without network calls", async () => {
  let calls = 0;
  const result = await refreshGoogleCalendarAccessToken("short", config, async () => {
    calls++; return Response.json({});
  });
  assert(!result.ok && result.error === "invalid_input" && calls === 0, "invalid input must not call Google");
});
