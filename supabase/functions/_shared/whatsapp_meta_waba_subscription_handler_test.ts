import { createWhatsAppMetaWabaSubscriptionHandler } from "./whatsapp_meta_waba_subscription_handler.ts";
import { encryptWhatsAppMetaCredential } from "./whatsapp_meta_credential_encryption.ts";

const companyId = "52000000-0000-4000-8000-000000000001";
const ownerId = "51000000-0000-4000-8000-000000000001";
const otherOwnerId = "51000000-0000-4000-8000-000000000002";
const businessNumberId = "55000000-0000-4000-8000-000000000001";
const wabaId = "123456789012345";
const phoneNumberId = "98765432109876";
const encryptionKey = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
const envBase: Record<string, string> = {
  SUPABASE_URL: "https://test.supabase.co", SUPABASE_ANON_KEY: "anon",
  SUPABASE_SERVICE_ROLE_KEY: "service", APP_ALLOWED_ORIGINS: "https://app.example.test",
  WHATSAPP_META_WABA_SUBSCRIPTION_ENABLED: "true",
  WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY: encryptionKey,
  WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY_VERSION: "meta-key-v1",
  WHATSAPP_META_GRAPH_API_VERSION: "v27.0", WHATSAPP_META_APP_ID: "112233445566",
};
const encrypted = await encryptWhatsAppMetaCredential(
  "test-business-access-token-value", wabaId, phoneNumberId, encryptionKey, "meta-key-v1",
);
function json(value: unknown, status = 200) { return Response.json(value, { status }); }

function setup(options: {
  env?: Record<string, string | undefined>;
  user?: any;
  company?: any;
  number?: any;
  credential?: any;
  now?: () => number;
  fetchMeta?: typeof fetch;
  authThrows?: boolean;
} = {}) {
  const env = { ...envBase, ...options.env };
  const audits: Record<string, unknown>[] = [];
  let metaCalls = 0;
  const user = options.user === undefined ? { id: ownerId } : options.user;
  const company = options.company === undefined ? { id: companyId } : options.company;
  const number = options.number === undefined ? {
    id: businessNumberId, company_id: companyId, waba_id: wabaId,
    phone_number_id: phoneNumberId, status: "active",
  } : options.number;
  const credential = options.credential === undefined ? {
    business_number_id: businessNumberId, company_id: companyId, waba_id: wabaId,
    phone_number_id: phoneNumberId, encryption_algorithm: encrypted.algorithm,
    key_version: encrypted.keyVersion, nonce_base64: encrypted.nonceBase64,
    ciphertext_base64: encrypted.ciphertextBase64, expires_at: null,
  } : options.credential;
  const userClient = {
    auth: { getUser: async () => {
      if (options.authThrows) throw new Error("private auth provider diagnostic");
      return { data: { user }, error: null };
    } },
    from: (table: string) => {
      let filters: Record<string, unknown> = {};
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters[column] = value; return query; },
        maybeSingle: async () => ({
          data: table === "companies" && filters.id === companyId && filters.owner_id === ownerId ? company : null,
          error: null,
        }),
      };
      return query;
    },
  };
  const admin = {
    from: (table: string) => {
      let filters: Record<string, unknown> = {};
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters[column] = value; return query; },
        maybeSingle: async () => ({
          data: table === "whatsapp_business_numbers" &&
            filters.id === businessNumberId && filters.company_id === companyId ? number :
            table === "whatsapp_meta_credentials" &&
            filters.business_number_id === businessNumberId && filters.company_id === companyId ? credential : null,
          error: null,
        }),
        insert: async (value: Record<string, unknown>) => {
          if (table !== "whatsapp_meta_subscription_audit") return { error: { message: "unexpected table" } };
          audits.push(value); return { error: null };
        },
      };
      return query;
    },
  };
  const fetchMeta = options.fetchMeta || (async (_input: RequestInfo | URL, init?: RequestInit) => {
    metaCalls++;
    if (init?.method === "POST") return json({ success: true });
    return json({ data: [{ id: "112233445566" }] });
  });
  const handler = createWhatsAppMetaWabaSubscriptionHandler({
    env: (name) => env[name],
    createUserClient: () => userClient as any,
    createAdmin: () => admin as any,
    fetchMeta,
    now: options.now || (() => Date.now()),
  });
  const request = (body: unknown, authorization = "Bearer user-jwt") => new Request("https://edge.example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: authorization, Origin: "https://app.example.test" },
    body: JSON.stringify(body),
  });
  const body = { action: "subscribe", company_id: companyId, business_number_id: businessNumberId, confirm_subscription: true };
  return { handler, request, body, audits, getMetaCalls: () => metaCalls };
}

Deno.test("default-off feature flag prevents every database and Meta side effect", async () => {
  const test = setup({ env: { WHATSAPP_META_WABA_SUBSCRIPTION_ENABLED: "false" } });
  const response = await test.handler(test.request(test.body));
  if (response.status !== 403 || test.getMetaCalls() !== 0 || test.audits.length) throw new Error("Feature gate did not fail closed");
});
Deno.test("requires explicit confirmation", async () => {
  const test = setup();
  const response = await test.handler(test.request({ ...test.body, confirm_subscription: false }));
  if (response.status !== 400 || test.getMetaCalls() !== 0) throw new Error("Confirmation gate failed");
});
Deno.test("rejects unauthenticated and non-owner callers", async () => {
  const unauth = setup({ user: null });
  const a = await unauth.handler(unauth.request(unauth.body, ""));
  const nonOwner = setup({ user: { id: otherOwnerId } });
  const b = await nonOwner.handler(nonOwner.request(nonOwner.body));
  if (a.status !== 401 || b.status !== 404 || nonOwner.getMetaCalls() !== 0) throw new Error("Authentication/ownership gate failed");
});
Deno.test("rejects paused numbers and missing credentials", async () => {
  const paused = setup({ number: { id: businessNumberId, company_id: companyId, waba_id: wabaId, phone_number_id: phoneNumberId, status: "paused" } });
  const a = await paused.handler(paused.request(paused.body));
  const missing = setup({ credential: null });
  const b = await missing.handler(missing.request(missing.body));
  if (a.status !== 404 || b.status !== 409 || paused.getMetaCalls() || missing.getMetaCalls()) throw new Error("Number/credential checks failed");
});
Deno.test("fails closed when credential expiry is malformed", async () => {
  const test = setup({ credential: { ...{
    business_number_id: businessNumberId, company_id: companyId, waba_id: wabaId, phone_number_id: phoneNumberId,
    encryption_algorithm: encrypted.algorithm, key_version: encrypted.keyVersion,
    nonce_base64: encrypted.nonceBase64, ciphertext_base64: encrypted.ciphertextBase64,
  }, expires_at: "not-a-date" } });
  const response = await test.handler(test.request(test.body));
  if (response.status !== 409 || test.getMetaCalls() !== 0 || test.audits.length !== 0) {
    throw new Error("Malformed credential expiry did not fail closed");
  }
});

Deno.test("returns a generic authentication error when auth provider throws", async () => {
  const test = setup({ authThrows: true });
  const response = await test.handler(test.request(test.body));
  const result = await response.json();
  if (response.status !== 503 || result.error !== "Authentication unavailable" ||
      test.getMetaCalls() !== 0 || test.audits.length !== 0) {
    throw new Error("Auth provider exception was not handled safely");
  }
});

Deno.test("rejects expired credentials before contacting Meta", async () => {
  const test = setup({ credential: { ...{
    business_number_id: businessNumberId, company_id: companyId, waba_id: wabaId, phone_number_id: phoneNumberId,
    encryption_algorithm: encrypted.algorithm, key_version: encrypted.keyVersion,
    nonce_base64: encrypted.nonceBase64, ciphertext_base64: encrypted.ciphertextBase64,
  }, expires_at: "2020-01-01T00:00:00.000Z" } });
  const response = await test.handler(test.request(test.body));
  if (response.status !== 409 || test.getMetaCalls()) throw new Error("Expired credential was used");
});
Deno.test("subscribes only after gates, verifies read-after-write and audits without secrets", async () => {
  const test = setup();
  const response = await test.handler(test.request(test.body));
  const result = await response.json();
  if (response.status !== 200 || result.verified !== true || test.getMetaCalls() !== 2 ||
      test.audits.length !== 2 || test.audits[0].outcome !== "pending" ||
      test.audits[1].outcome !== "verified" ||
      JSON.stringify(test.audits).includes("test-business-access-token-value")) {
    throw new Error("Subscription success/audit contract failed: " + JSON.stringify(result));
  }
});
Deno.test("provider rejection is generic and is recorded without provider payload", async () => {
  const test = setup({ fetchMeta: async () => json({ error: { message: "private token diagnostic" } }, 400) });
  const response = await test.handler(test.request(test.body));
  const result = await response.json();
  if (response.status !== 409 || result.error !== "provider_rejected" ||
      test.audits.at(-1)?.outcome !== "provider_rejected" ||
      JSON.stringify(result).includes("private token diagnostic")) throw new Error("Provider error was not safely handled");
});

Deno.test("rejects oversized request bodies before any Meta or audit operation", async () => {
  const test = setup();
  const response = await test.handler(new Request("https://edge.example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer user-jwt", Origin: "https://app.example.test" },
    body: " ".repeat(5000),
  }));
  if (response.status !== 400 || test.getMetaCalls() !== 0 || test.audits.length !== 0) {
    throw new Error("Oversized body was not rejected before side effects");
  }
});
