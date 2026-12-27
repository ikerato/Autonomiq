import { createWhatsAppMetaOnboardingHandler } from "./whatsapp_meta_onboarding_handler.ts";

const companyId = "52000000-0000-4000-8000-000000000001";
const ownerId = "51000000-0000-4000-8000-000000000001";
const otherOwnerId = "51000000-0000-4000-8000-000000000002";
const numberId = "98765432109876";
const wabaId = "123456789012345";
const key = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
const envBase: Record<string, string> = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  WHATSAPP_META_GRAPH_API_VERSION: "v27.0",
  WHATSAPP_META_APP_ID: "112233445566",
  WHATSAPP_META_APP_SECRET: "test-meta-app-secret",
  WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY: key,
  WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY_VERSION: "meta-key-v1",
};

async function sha(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}
function setup(options: {
  env?: Record<string, string | undefined>;
  user?: any;
  company?: any;
  meta?: typeof fetch;
} = {}) {
  const env = { ...envBase, ...options.env };
  const inserts: Array<Record<string, unknown>> = [];
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const company = options.company === undefined ? { id: companyId } : options.company;
  let consumed = false;
  const user = options.user === undefined ? { id: ownerId } : options.user;
  const userClient = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: table === "companies" ? company : null, error: null }),
      };
      return query;
    },
  };
  const admin = {
    from: (table: string) => ({
      insert: async (value: Record<string, unknown>) => {
        if (table !== "whatsapp_meta_signup_states") return { error: { message: "unexpected table" } };
        inserts.push(value);
        return { error: null };
      },
    }),
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      if (name === "consume_whatsapp_meta_signup_state") {
        if (consumed || !inserts.length || args.p_state_hash !== inserts[0].state_hash || args.p_owner_id !== ownerId) {
          return { data: [], error: null };
        }
        consumed = true;
        return { data: [{ company_id: companyId, owner_id: ownerId }], error: null };
      }
      if (name === "connect_whatsapp_business_number_with_credential") return { data: "55000000-0000-4000-8000-000000000001", error: null };
      return { data: null, error: { message: "unexpected rpc" } };
    },
  };
  const meta = options.meta || (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/oauth/access_token")) {
      return json({ access_token: "test-business-access-token-value", token_type: "bearer" });
    }
    return json({ data: [{ id: numberId }] });
  });
  const handler = createWhatsAppMetaOnboardingHandler({
    env: (name) => env[name],
    createUserClient: () => userClient as any,
    createAdmin: () => admin as any,
    fetchMeta: meta,
  });
  const request = (body: unknown, authorization = "Bearer user-jwt", origin = "https://app.example.test") =>
    new Request("https://edge.example.test", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authorization, Origin: origin },
      body: JSON.stringify(body),
    });
  return { handler, request, inserts, rpcCalls };
}

Deno.test("requires a valid Supabase session before any state or Meta operation", async () => {
  const test = setup({ user: null });
  const response = await test.handler(test.request({ action: "start", company_id: companyId }));
  if (response.status !== 401 || test.inserts.length) throw new Error("Unauthenticated request was not rejected");
});

Deno.test("rejects a non-owner before creating a signup state", async () => {
  const test = setup({ company: null });
  const response = await test.handler(test.request({ action: "start", company_id: companyId }));
  if (response.status !== 404 || test.inserts.length) throw new Error("Non-owner check: " + response.status + " " + await response.clone().text());
});

Deno.test("creates only a hashed, expiring, owner-bound state", async () => {
  const test = setup();
  const response = await test.handler(test.request({ action: "start", company_id: companyId }));
  const body = await response.json();
  if (response.status !== 200 || typeof body.state !== "string" || !/^[0-9a-f]{64}$/.test(body.state)) {\n    console.log("start diagnostic", response.status, body);
    throw new Error("Secure signup state was not returned");
  }
  if (test.inserts.length !== 1 || test.inserts[0].state_hash !== await sha(body.state) ||
      test.inserts[0].owner_id !== ownerId || test.inserts[0].company_id !== companyId ||
      typeof test.inserts[0].expires_at !== "string") {
    throw new Error("Only a hash and correct owner/company scope must be persisted");
  }
});

Deno.test("completes signup server-side, encrypts the token and stores only the encrypted envelope", async () => {
  const test = setup();
  const started = await (await test.handler(test.request({ action: "start", company_id: companyId }))).json();
  const response = await test.handler(test.request({
    action: "complete", state: started.state, code: "short-lived-test-code", waba_id: wabaId, phone_number_id: numberId,
  }));
  const body = await response.json();
  if (response.status !== 200 || body.connected !== true || body.business_number_id !== "55000000-0000-4000-8000-000000000001") {
    throw new Error("Completion check: " + response.status + " " + JSON.stringify(body));
  }
  const save = test.rpcCalls.find((call) => call.name === "connect_whatsapp_business_number_with_credential");
  if (!save || save.args.p_company_id !== companyId || save.args.p_waba_id !== wabaId ||
      save.args.p_phone_number_id !== numberId || save.args.p_key_version !== "meta-key-v1" ||
      typeof save.args.p_ciphertext_base64 !== "string" ||
      String(save.args.p_ciphertext_base64).includes("test-business-access-token-value")) {
    throw new Error("Encrypted credential envelope was not passed to the private persistence RPC");
  }
  if (JSON.stringify(body).includes("test-business-access-token-value")) throw new Error("Token leaked to the browser");
});

Deno.test("consumes the state once and rejects replay before calling Meta again", async () => {
  let metaCalls = 0;
  const test = setup({ meta: async (input) => {
    metaCalls++;
    const url = new URL(String(input));
    return url.pathname.endsWith("/oauth/access_token")
      ? json({ access_token: "test-business-access-token-value", token_type: "bearer" })
      : json({ data: [{ id: numberId }] });
  } });
  const started = await (await test.handler(test.request({ action: "start", company_id: companyId }))).json();
  const body = { action: "complete", state: started.state, code: "short-lived-test-code", waba_id: wabaId, phone_number_id: numberId };
  const first = await test.handler(test.request(body));
  const beforeReplay = metaCalls;
  const second = await test.handler(test.request(body));
  if (first.status !== 200 || second.status !== 409 || metaCalls !== beforeReplay) {
    throw new Error("Replay check: first=" + first.status + " second=" + second.status + " metaCalls=" + metaCalls);
  }
});

Deno.test("rejects a state belonging to a different owner", async () => {
  const test = setup({ user: { id: otherOwnerId } });
  const response = await test.handler(test.request({
    action: "complete", state: "a".repeat(64), code: "short-lived-test-code", waba_id: wabaId, phone_number_id: numberId,
  }));
  if (response.status !== 409 || test.rpcCalls.some((call) => call.name === "connect_whatsapp_business_number_with_credential")) {
    throw new Error("Cross-owner check: " + response.status + " " + await response.clone().text());
  }
});

Deno.test("fails closed when Meta rejects the code and never persists a credential", async () => {
  const test = setup({ meta: async () => json({ error: { message: "sensitive provider detail" } }, 400) });
  const started = await (await test.handler(test.request({ action: "start", company_id: companyId }))).json();
  const response = await test.handler(test.request({
    action: "complete", state: started.state, code: "short-lived-test-code", waba_id: wabaId, phone_number_id: numberId,
  }));
  const body = await response.json();
  if (response.status !== 400 || test.rpcCalls.some((call) => call.name === "connect_whatsapp_business_number_with_credential") ||
      JSON.stringify(body).includes("sensitive provider detail")) {
    throw new Error("Provider failure check: " + response.status + " " + JSON.stringify(body));
  }
});

Deno.test("rejects untrusted origins and malformed completion input", async () => {
  const test = setup();
  const originResponse = await test.handler(test.request({ action: "start", company_id: companyId }, "Bearer user-jwt", "https://attacker.example"));
  const malformedResponse = await test.handler(test.request({ action: "complete", state: "bad", code: "x", waba_id: "bad", phone_number_id: "bad" }));
  if (originResponse.status !== 403 || malformedResponse.status !== 400) {
    throw new Error("Validation check: origin=" + originResponse.status + " malformed=" + malformedResponse.status);
  }
});
