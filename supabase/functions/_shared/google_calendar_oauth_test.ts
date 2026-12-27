import {
  buildGoogleCalendarAuthorizationRequest,
  exchangeGoogleCalendarAuthorizationCode,
  generateGoogleCalendarOAuthPkce,
  GOOGLE_CALENDAR_SCOPE,
} from "./google_calendar_oauth.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const config = {
  clientId: "123456789012-example.apps.googleusercontent.com",
  clientSecret: "test-google-client-secret",
  redirectUri: "https://app.example.test/oauth/google/callback",
};
function tokenResponse(overrides: Record<string, unknown> = {}, status = 200): Response {
  return Response.json({
    access_token: "test-google-access-token-value",
    refresh_token: "test-google-refresh-token-value",
    token_type: "Bearer",
    expires_in: 3600,
    scope: GOOGLE_CALENDAR_SCOPE,
    ...overrides,
  }, { status });
}

Deno.test("creates one-time state and PKCE S256 authorization request with offline access", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const request = await buildGoogleCalendarAuthorizationRequest(config, pkce.state, pkce.codeVerifier);
  assert(request !== null, "authorization request should be created");
  assert(request.state === pkce.state && request.codeVerifier === pkce.codeVerifier, "state/verifier must be preserved for server-side state storage");
  const url = new URL(request.url);
  assert(url.origin === "https://accounts.google.com" && url.pathname === "/o/oauth2/v2/auth", "unexpected Google authorization endpoint");
  assert(url.searchParams.get("access_type") === "offline", "offline access is required for server-side refresh");
  assert(url.searchParams.get("prompt") === "consent", "initial connection must explicitly request consent");
  assert(url.searchParams.get("scope") === GOOGLE_CALENDAR_SCOPE, "scope must remain least-privilege events-owned");
  assert(url.searchParams.get("state") === pkce.state, "OAuth state must be sent");
  assert(url.searchParams.get("code_challenge_method") === "S256", "PKCE must use S256");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pkce.codeVerifier));
  const expected = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  assert(url.searchParams.get("code_challenge") === expected, "PKCE challenge must match verifier");
});

Deno.test("rejects malformed OAuth configuration and PKCE input", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const badRedirect = await buildGoogleCalendarAuthorizationRequest({ ...config, redirectUri: "http://app.example.test/callback" }, pkce.state, pkce.codeVerifier);
  const badState = await buildGoogleCalendarAuthorizationRequest(config, "bad", pkce.codeVerifier);
  const badClient = await buildGoogleCalendarAuthorizationRequest({ ...config, clientId: " " }, pkce.state, pkce.codeVerifier);
  assert(badRedirect === null && badState === null && badClient === null, "invalid authorization input must fail closed");
});

Deno.test("exchanges code server-side and requires a refresh token", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const pkce = generateGoogleCalendarOAuthPkce();
  const result = await exchangeGoogleCalendarAuthorizationCode(
    { code: "one-time-authorization-code", codeVerifier: pkce.codeVerifier },
    config,
    async (url, init) => {
      requestUrl = String(url);
      requestInit = init;
      return tokenResponse();
    },
  );
  assert(result.ok, "valid token response should be accepted");
  assert(result.refreshToken === "test-google-refresh-token-value", "refresh token must be returned to server caller only");
  assert(requestUrl === "https://oauth2.googleapis.com/token", "unexpected token endpoint");
  assert(requestInit?.method === "POST", "token exchange must use POST");
  const form = new URLSearchParams(String(requestInit?.body));
  assert(form.get("client_secret") === config.clientSecret, "client secret must be sent only to token endpoint");
  assert(form.get("code_verifier") === pkce.codeVerifier, "PKCE verifier must be exchanged");
  assert(form.get("redirect_uri") === config.redirectUri, "redirect URI must match exactly");

  const missingRefresh = await exchangeGoogleCalendarAuthorizationCode(
    { code: "one-time-authorization-code", codeVerifier: pkce.codeVerifier },
    config,
    async () => tokenResponse({ refresh_token: undefined }),
  );
  assert(!missingRefresh.ok && missingRefresh.error === "refresh_token_missing", "missing refresh token must not be persisted as a valid connection");
});

Deno.test("maps provider/network errors without leaking response details", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const rejected = await exchangeGoogleCalendarAuthorizationCode(
    { code: "one-time-authorization-code", codeVerifier: pkce.codeVerifier },
    config,
    async () => tokenResponse({ error_description: "private diagnostic" }, 400),
  );
  const network = await exchangeGoogleCalendarAuthorizationCode(
    { code: "one-time-authorization-code", codeVerifier: pkce.codeVerifier },
    config,
    async () => { throw new Error("private network diagnostic"); },
  );
  assert(!rejected.ok && rejected.error === "provider_rejected", "provider rejection must be generic");
  assert(!network.ok && network.error === "provider_unavailable", "network failure must be generic");
  assert(!JSON.stringify([rejected, network]).includes("private"), "provider diagnostics must not leak");
});

Deno.test("rejects malformed token responses and invalid input before provider request", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  let called = false;
  const invalid = await exchangeGoogleCalendarAuthorizationCode(
    { code: "bad code ", codeVerifier: pkce.codeVerifier }, config,
    async () => { called = true; return tokenResponse(); },
  );
  const malformed = await exchangeGoogleCalendarAuthorizationCode(
    { code: "one-time-authorization-code", codeVerifier: pkce.codeVerifier }, config,
    async () => tokenResponse({ expires_in: "3600" }),
  );
  assert(!invalid.ok && invalid.error === "invalid_input" && !called, "invalid authorization code must not call Google");
  assert(!malformed.ok && malformed.error === "invalid_provider_response", "malformed token response must fail closed");
});
