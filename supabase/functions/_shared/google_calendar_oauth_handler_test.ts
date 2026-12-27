import { createGoogleCalendarOAuthHandler } from "./google_calendar_oauth_handler.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function dependencies(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    APP_ALLOWED_ORIGINS: "https://app.example.test",
    APP_OAUTH_RETURN_URL: "https://app.example.test/settings",
    ...overrides,
  };
  let clientCalls = 0;
  return {
    deps: {
      env: (name: string) => values[name],
      createUserClient: () => { clientCalls++; throw new Error("must not create user client"); },
      createAdmin: () => { clientCalls++; throw new Error("must not create admin client"); },
    },
    calls: () => clientCalls,
  };
}

Deno.test("Google Calendar OAuth start is fail-closed when feature flag is absent", async () => {
  const fixture = dependencies();
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request("https://project.supabase.co/functions/v1/google-calendar-oauth", {
    method: "POST",
    headers: { Authorization: "Bearer test-jwt", Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: "11111111-1111-4111-8111-111111111111" }),
  }));
  assert(response.status === 403, "OAuth start must remain disabled by default");
  assert(fixture.calls() === 0, "disabled OAuth must not create clients or access storage");
});

Deno.test("Google Calendar OAuth start requires an authenticated bearer", async () => {
  const fixture = dependencies({ GOOGLE_CALENDAR_OAUTH_ENABLED: "true" });
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request("https://project.supabase.co/functions/v1/google-calendar-oauth", {
    method: "POST",
    headers: { Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: "11111111-1111-4111-8111-111111111111" }),
  }));
  assert(response.status === 401, "OAuth start must require a bearer token");
  assert(fixture.calls() === 0, "unauthenticated request must not access storage");
});


Deno.test("Google Calendar OAuth callback rejects a return URL outside the configured application origins", async () => {
  const fixture = dependencies({
    APP_OAUTH_RETURN_URL: "https://attacker.example.test/settings",
  });
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    "A".repeat(43) + "&code=private-authorization-code",
  ));
  assert(response.status === 503, "callback must fail closed instead of redirecting off-origin");
  assert(!response.headers.has("Location"), "untrusted return URL must never receive a redirect");
  assert(fixture.calls() === 0, "invalid return URL must be rejected before storage or Google access");
});

Deno.test("Google Calendar callback is fail-closed and redirects without exposing OAuth parameters", async () => {
  const fixture = dependencies();
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    "A".repeat(43) + "&code=private-authorization-code",
  ));
  assert(response.status === 303, "callback should return a controlled redirect");
  const target = new URL(response.headers.get("Location") || "");
  assert(target.origin === "https://app.example.test" && target.pathname === "/settings", "callback must use fixed configured return URL");
  assert(target.searchParams.get("google_calendar") === "error", "disabled callback must report generic error");
  assert(!target.search.includes("private-authorization-code") && !target.search.includes("state="), "callback must not forward code or state");
  assert(fixture.calls() === 0, "disabled callback must not access storage or Google");
});

import { encryptGoogleCalendarSecret } from "./google_calendar_credential_encryption.ts";
import { generateGoogleCalendarOAuthPkce, GOOGLE_CALENDAR_SCOPE } from "./google_calendar_oauth.ts";

const companyId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";
const encryptionKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const oauthEnv: Record<string, string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  APP_OAUTH_RETURN_URL: "https://app.example.test/settings",
  GOOGLE_CALENDAR_OAUTH_ENABLED: "true",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY: encryptionKey,
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION: "v1",
  GOOGLE_CALENDAR_CLIENT_ID: "123456789012-example.apps.googleusercontent.com",
  GOOGLE_CALENDAR_CLIENT_SECRET: "test-google-client-secret",
  GOOGLE_CALENDAR_REDIRECT_URI: "https://project.supabase.co/functions/v1/google-calendar-oauth/callback",
};
async function stateHash(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}
function callbackAdmin(pendingOwner: string | null, consumed: any[], rpcCalls: Array<{ name: string; args: any }>) {
  const query: any = {
    select() { return this; }, eq() { return this; }, is() { return this; }, gt() { return this; },
    delete() { return this; }, insert() { return Promise.resolve({ error: null }); },
    maybeSingle() { return Promise.resolve({ data: pendingOwner ? { owner_id: pendingOwner } : null, error: null }); },
    then(resolve: (value: any) => unknown) { return Promise.resolve({ error: null }).then(resolve); },
  };
  return {
    from: () => query,
    rpc: async (name: string, args: any) => {
      rpcCalls.push({ name, args });
      if (name === "consume_google_calendar_oauth_state") return { data: consumed, error: null };
      return { data: "33333333-3333-4333-8333-333333333333", error: null };
    },
  };
}

Deno.test("Google Calendar callback consumes state once and stores only an encrypted refresh token", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const envelope = await encryptGoogleCalendarSecret(pkce.codeVerifier, companyId, ownerId,
    encryptionKey, "v1", "pkce_verifier");
  const rpcCalls: Array<{ name: string; args: any }> = [];
  const consumed = [{
    company_id: companyId, owner_id: ownerId, verifier_key_version: envelope.keyVersion,
    verifier_nonce_base64: envelope.nonceBase64, verifier_ciphertext_base64: envelope.ciphertextBase64,
  }];
  const handler = createGoogleCalendarOAuthHandler({
    env: name => oauthEnv[name],
    createUserClient: () => { throw new Error("callback must not use a browser user client"); },
    createAdmin: () => callbackAdmin(ownerId, consumed, rpcCalls) as any,
    fetchGoogle: async (input, init) => {
      assert(String(input) === "https://oauth2.googleapis.com/token", "unexpected Google token endpoint");
      const form = new URLSearchParams(String(init?.body));
      assert(form.get("code") === "one-time-code", "callback must exchange supplied authorization code");
      assert(form.get("code_verifier") === pkce.codeVerifier, "callback must decrypt stored PKCE verifier");
      return Response.json({
        access_token: "test-google-access-token-value",
        refresh_token: "test-google-refresh-token-value",
        token_type: "Bearer", expires_in: 3600, scope: GOOGLE_CALENDAR_SCOPE,
      });
    },
  });
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    encodeURIComponent(pkce.state) + "&code=one-time-code",
  ));
  assert(response.status === 303, "successful callback must redirect");
  assert(new URL(response.headers.get("Location") || "").searchParams.get("google_calendar") === "connected",
    "callback should report connected");
  assert(rpcCalls.map(call => call.name).join(",") ===
    "consume_google_calendar_oauth_state,store_google_calendar_credential", "callback must consume state before storing credentials");
  const stored = rpcCalls[1].args;
  assert(stored.p_company_id === companyId && stored.p_owner_id === ownerId, "credential must retain tenant ownership");
  assert(stored.p_ciphertext_base64 !== "test-google-refresh-token-value" &&
    !JSON.stringify(stored).includes("test-google-refresh-token-value"), "refresh token must be encrypted before persistence");
});


Deno.test("Google Calendar callback does not report connected when disconnect lock prevents credential replacement", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const envelope = await encryptGoogleCalendarSecret(pkce.codeVerifier, companyId, ownerId,
    encryptionKey, "v1", "pkce_verifier");
  const rpcCalls: Array<{ name: string; args: any }> = [];
  const consumed = [{
    company_id: companyId, owner_id: ownerId, verifier_key_version: envelope.keyVersion,
    verifier_nonce_base64: envelope.nonceBase64, verifier_ciphertext_base64: envelope.ciphertextBase64,
  }];
  const handler = createGoogleCalendarOAuthHandler({
    env: name => oauthEnv[name],
    createUserClient: () => { throw new Error("callback must not use a browser user client"); },
    createAdmin: () => {
      const admin = callbackAdmin(ownerId, consumed, rpcCalls) as any;
      admin.rpc = async (name: string, args: any) => {
        rpcCalls.push({ name, args });
        if (name === "consume_google_calendar_oauth_state") return { data: consumed, error: null };
        if (name === "store_google_calendar_credential") return { data: null, error: null };
        return { data: null, error: null };
      };
      return admin;
    },
    fetchGoogle: async () => Response.json({
      access_token: "test-google-access-token-value", refresh_token: "test-google-refresh-token-value",
      token_type: "Bearer", expires_in: 3600, scope: GOOGLE_CALENDAR_SCOPE,
    }),
  });
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    encodeURIComponent(pkce.state) + "&code=one-time-code",
  ));
  assert(new URL(response.headers.get("Location") || "").searchParams.get("google_calendar") === "error",
    "callback must not report connected when credential storage was blocked by disconnect");
});

Deno.test("Google Calendar callback rejects a replayed state without contacting Google", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const rpcCalls: Array<{ name: string; args: any }> = [];
  let googleCalls = 0;
  const handler = createGoogleCalendarOAuthHandler({
    env: name => oauthEnv[name],
    createUserClient: () => { throw new Error("callback must not use a browser user client"); },
    createAdmin: () => callbackAdmin(ownerId, [], rpcCalls) as any,
    fetchGoogle: async () => { googleCalls++; return Response.json({}); },
  });
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    encodeURIComponent(pkce.state) + "&code=one-time-code",
  ));
  assert(response.status === 303, "replayed callback should redirect with a generic result");
  assert(new URL(response.headers.get("Location") || "").searchParams.get("google_calendar") === "error",
    "replayed state must fail closed");
  assert(googleCalls === 0 && rpcCalls.length === 1, "replayed state must not contact Google or store credentials");
});

Deno.test("Google Calendar OAuth start enforces the company rate limit before creating state", async () => {
  const values: Record<string, string> = {
    ...oauthEnv,
    SUPABASE_ANON_KEY: "test-anon-key",
  };
  let reserved = false;
  const query: any = {
    select() { return this; }, eq() { return this; }, is() { return this; }, gt() { return this; },
    maybeSingle() { return Promise.resolve({ data: { id: companyId }, error: null }); },
    delete() { return this; }, insert() { throw new Error("state must not be inserted"); },
    then(resolve: (value: any) => unknown) { return Promise.resolve({ error: null }).then(resolve); },
  };
  const handler = createGoogleCalendarOAuthHandler({
    env: name => values[name],
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: ownerId } }, error: null }) },
      from: () => query,
    }) as any,
    createAdmin: () => ({
      from: () => query,
      rpc: async (name: string) => {
        assert(name === "reserve_google_calendar_oauth_start", "rate limit must be checked before state creation");
        reserved = true;
        return { data: false, error: null };
      },
    }) as any,
  });
  const response = await handler(new Request("https://project.supabase.co/functions/v1/google-calendar-oauth", {
    method: "POST",
    headers: {
      Authorization: "Bearer valid-test-jwt",
      Origin: "https://app.example.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ company_id: companyId }),
  }));
  assert(response.status === 429 && reserved, "rate-limited owner should receive HTTP 429");
});

Deno.test("Google Calendar callback rejects an expired or missing state before consuming or contacting Google", async () => {
  const rpcCalls: Array<{ name: string; args: any }> = [];
  let googleCalls = 0;
  const handler = createGoogleCalendarOAuthHandler({
    env: name => oauthEnv[name],
    createUserClient: () => { throw new Error("callback must not use a browser user client"); },
    createAdmin: () => callbackAdmin(null, [], rpcCalls) as any,
    fetchGoogle: async () => { googleCalls++; return Response.json({}); },
  });
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    "A".repeat(43) + "&code=one-time-code",
  ));
  assert(response.status === 303, "expired state should receive a generic redirect");
  assert(new URL(response.headers.get("Location") || "").searchParams.get("google_calendar") === "error",
    "expired state must not be reported as connected");
  assert(rpcCalls.length === 0 && googleCalls === 0,
    "missing or expired state must not be consumed, exchanged or persisted");
});

Deno.test("Google Calendar callback consumes provider-denied state and never exchanges an authorization code", async () => {
  const pkce = generateGoogleCalendarOAuthPkce();
  const rpcCalls: Array<{ name: string; args: any }> = [];
  const consumed = [{
    company_id: companyId, owner_id: ownerId, verifier_key_version: "v1",
    verifier_nonce_base64: "AAAAAAAAAAAAAAAA", verifier_ciphertext_base64: "A".repeat(60),
  }];
  let googleCalls = 0;
  const handler = createGoogleCalendarOAuthHandler({
    env: name => oauthEnv[name],
    createUserClient: () => { throw new Error("callback must not use a browser user client"); },
    createAdmin: () => callbackAdmin(ownerId, consumed, rpcCalls) as any,
    fetchGoogle: async () => { googleCalls++; return Response.json({}); },
  });
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    encodeURIComponent(pkce.state) + "&error=access_denied",
  ));
  assert(new URL(response.headers.get("Location") || "").searchParams.get("google_calendar") === "error",
    "provider denial must return generic failure");
  assert(rpcCalls.length === 1 && rpcCalls[0].name === "consume_google_calendar_oauth_state",
    "provider denial must consume the one-time state");
  assert(googleCalls === 0, "provider denial must not exchange a code");
});
