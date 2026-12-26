import {
  exchangeAndVerifyWhatsAppEmbeddedSignup,
  type WhatsAppEmbeddedSignupInput,
  type WhatsAppMetaConfig,
} from "./whatsapp_meta_onboarding.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const input: WhatsAppEmbeddedSignupInput = {
  code: "short-lived-test-code",
  wabaId: "123456789012345",
  phoneNumberId: "98765432109876",
};
const config: WhatsAppMetaConfig = {
  apiVersion: "v27.0",
  appId: "112233445566",
  appSecret: "local-test-app-secret",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.test("exchanges the one-time code server-side and verifies the phone belongs to the WABA", async () => {
  const calls: { url: URL; init?: RequestInit }[] = [];
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async (request, init) => {
    const url = new URL(String(request));
    calls.push({ url, init });
    if (url.pathname.endsWith("/oauth/access_token")) {
      return json({ access_token: "test-business-access-token-value", token_type: "bearer" });
    }
    return json({ data: [{ id: "98765432109876" }, { id: "98765432109877" }] });
  });

  assert(result.ok, "valid onboarding should pass");
  assert(result.credential.accessToken === "test-business-access-token-value", "server must receive the credential for later encryption");
  assert(result.credential.wabaId === input.wabaId && result.credential.phoneNumberId === input.phoneNumberId, "verified asset IDs mismatch");
  assert(calls.length === 2, "expected one code exchange and one read-only asset lookup");
  assert(calls[0].url.pathname === "/v27.0/oauth/access_token", "OAuth endpoint mismatch");
  assert(calls[0].url.searchParams.get("client_id") === config.appId, "app ID missing from exchange");
  assert(calls[0].url.searchParams.get("client_secret") === config.appSecret, "app secret missing from server-side exchange");
  assert(calls[0].url.searchParams.get("code") === input.code, "one-time code missing from exchange");
  assert(!new Headers(calls[0].init?.headers).has("Authorization"), "code exchange must not require a bearer token");
  assert(calls[1].url.pathname === "/v27.0/123456789012345/phone_numbers", "WABA phone-number lookup mismatch");
  assert(new Headers(calls[1].init?.headers).get("Authorization") === "Bearer test-business-access-token-value", "exchanged token must be used only server-side");
  assert(calls[1].url.searchParams.get("fields") === "id", "asset lookup must request only the required identifier");
});

Deno.test("rejects malformed input before any provider request", async () => {
  let called = false;
  const invalidInputs = [
    { ...input, code: "" },
    { ...input, code: " " + input.code },
    { ...input, wabaId: "not-an-id" },
    { ...input, phoneNumberId: "123" },
  ];
  for (const invalid of invalidInputs) {
    const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(invalid, config, async () => {
      called = true;
      return json({});
    });
    assert(!result.ok && result.error === "invalid_input", "malformed input must be rejected");
  }
  assert(!called, "invalid input must not reach Meta");
});

Deno.test("rejects invalid app configuration before network access", async () => {
  let called = false;
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, {
    ...config,
    apiVersion: "latest",
  }, async () => {
    called = true;
    return json({});
  });
  assert(!result.ok && result.error === "invalid_input", "Graph API version must be explicit");
  assert(!called, "invalid config must not reach Meta");
});

Deno.test("maps rejected, unavailable and malformed OAuth responses without leaking provider details", async () => {
  const rejected = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () =>
    json({ error: { message: "private token detail" } }, 400));
  assert(!rejected.ok && rejected.error === "provider_rejected", "OAuth rejection must be generic");

  const unavailable = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () => {
    throw new Error("private network detail");
  });
  assert(!unavailable.ok && unavailable.error === "provider_unavailable", "network failure must be generic");

  const malformed = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () =>
    new Response("not-json", { status: 200 }));
  assert(!malformed.ok && malformed.error === "invalid_provider_response", "malformed OAuth response must fail closed");
  assert(!JSON.stringify([rejected, unavailable, malformed]).includes("private"), "provider details must not leak");
});

Deno.test("rejects an invalid access token response before looking up WABA assets", async () => {
  let calls = 0;
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () => {
    calls++;
    return json({ access_token: "tiny", token_type: "bearer" });
  });
  assert(!result.ok && result.error === "invalid_provider_response", "invalid token must be rejected");
  assert(calls === 1, "invalid token must not be used for a second request");
});

Deno.test("rejects a phone number that is not part of the authorized WABA", async () => {
  let calls = 0;
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () => {
    calls++;
    return calls === 1
      ? json({ access_token: "test-business-access-token-value", token_type: "bearer" })
      : json({ data: [{ id: "11111111111111" }] });
  });
  assert(!result.ok && result.error === "asset_not_accessible", "unshared phone number must be rejected");
});

Deno.test("does not subscribe, register, send, or retry a consumed authorization code", async () => {
  const paths: string[] = [];
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async (request) => {
    const url = new URL(String(request));
    paths.push(url.pathname);
    if (paths.length === 1) return json({ access_token: "test-business-access-token-value", token_type: "bearer" });
    return json({ data: [{ id: input.phoneNumberId }] });
  });
  assert(result.ok, "read-only verification should pass");
  assert(paths.length === 2, "single-use code must be exchanged once without retry");
  assert(paths.every(path => path.endsWith("/oauth/access_token") || path.endsWith("/phone_numbers")), "adapter must perform read-only onboarding checks only");
});

Deno.test("fails closed when the provider returns malformed phone-number data", async () => {
  let calls = 0;
  const result = await exchangeAndVerifyWhatsAppEmbeddedSignup(input, config, async () => {
    calls++;
    return calls === 1
      ? json({ access_token: "test-business-access-token-value", token_type: "bearer" })
      : json({ data: [{ id: "not-a-meta-id" }] });
  });
  assert(!result.ok && result.error === "invalid_provider_response", "malformed asset list must fail closed");
});
