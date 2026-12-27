import { createGoogleCalendarDisconnectHandler } from "./google_calendar_disconnect_handler.ts";

const ownerId = "11111111-1111-4111-8111-111111111111";
const companyId = "22222222-2222-4222-8222-222222222222";
const credentialId = "33333333-3333-4333-8333-333333333333";
const env: Record<string,string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION: "v1",
  GOOGLE_CALENDAR_DISCONNECT_ENABLED: "true",
};
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function makeRequest(company = companyId) {
  return new Request("https://project.supabase.co/functions/v1/google-calendar-disconnect", {
    method: "POST",
    headers: {
      Authorization: "Bearer valid-test-jwt",
      Origin: "https://app.example.test",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ company_id: company }),
  });
}
function dependencies(options: {
  company?: boolean; credential?: any; revoke?: any; deleteResult?: boolean; deleteError?: boolean;
  credentialError?: boolean; auth?: boolean;
}) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      env: (name: string) => env[name],
      createUserClient: () => ({
        auth: { getUser: async () => ({ data: { user: options.auth === false ? null : { id: ownerId } }, error: null }) },
        from: () => ({
          select() { return this; }, eq() { return this; },
          maybeSingle: async () => ({ data: options.company === false ? null : { id: companyId }, error: null }),
        }),
      }) as any,
      createAdmin: () => ({
        from: (table: string) => ({
          select() { calls.push("select:" + table); return this; }, eq() { return this; },
          maybeSingle: async () => ({ data: options.credentialError ? null : Object.prototype.hasOwnProperty.call(options, "credential") ? options.credential : {
            id: credentialId, owner_id: ownerId, encryption_algorithm: "A256GCM",
            key_version: "v1", nonce_base64: "AAAAAAAAAAAAAAAA",
            ciphertext_base64: "A".repeat(60),
          }, error: options.credentialError ? new Error("db") : null }),
        }),
        rpc: async (name: string) => {
          calls.push("rpc:" + name);
          return { data: options.deleteResult ?? true, error: options.deleteError ? new Error("db") : null };
        },
      }) as any,
      decrypt: async () => "test-google-refresh-token-value",
      revoke: options.revoke || (async () => ({ ok: true, status: "revoked" })),
    },
  };
}

Deno.test("Google Calendar disconnect is fail-closed when its feature flag is absent or false", async () => {
  for (const flag of [undefined, "false", "TRUE"]) {
    const { deps, calls } = dependencies({});
    deps.env = (name: string) => name === "GOOGLE_CALENDAR_DISCONNECT_ENABLED" ? (flag ?? "") : (env[name] ?? "");
    const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
    assert(response.status === 403 && calls.length === 0,
      "disconnect must remain disabled before auth clients or credential storage are accessed");
  }
});

Deno.test("Google Calendar disconnect requires an authenticated company owner", async () => {
  const { deps, calls } = dependencies({ auth: false });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 401 && calls.length === 0, "unauthenticated request must not read credentials");
});

Deno.test("Google Calendar disconnect rejects cross-company access before reading vault", async () => {
  const { deps, calls } = dependencies({ company: false });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 404 && calls.length === 0, "cross-company request must not read vault");
});

Deno.test("Google Calendar disconnect keeps local credentials when Google rejects revocation", async () => {
  const { deps, calls } = dependencies({ revoke: async () => ({ ok: false, error: "provider_rejected" }) });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 502 && !calls.some(x => x.startsWith("rpc:")),
    "provider rejection must not delete local credentials");
});

Deno.test("Google Calendar disconnect keeps local credentials when Google is unavailable", async () => {
  const { deps, calls } = dependencies({ revoke: async () => ({ ok: false, error: "provider_unavailable" }) });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 502 && !calls.some(x => x.startsWith("rpc:")),
    "network failure must not delete local credentials");
});

Deno.test("Google Calendar disconnect revokes first and then conditionally deletes the matching credential", async () => {
  const order: string[] = [];
  const { deps } = dependencies({ revoke: async () => { order.push("revoke"); return { ok: true, status: "revoked" }; } });
  const original = deps.createAdmin;
  deps.createAdmin = ((url: string, key: string) => {
    const admin: any = original();
    const rpc = admin.rpc;
    admin.rpc = async (...args: any[]) => { order.push("delete"); return rpc(...args); };
    return admin;
  }) as any;
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 200 && order.join(",") === "revoke,delete",
    "Google revocation must succeed before local deletion");
});

Deno.test("Google Calendar disconnect does not delete a credential replaced during revocation", async () => {
  const { deps } = dependencies({ deleteResult: false });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 409, "replacement credential must be preserved");
});

Deno.test("Google Calendar disconnect reports cleanup failure after successful remote revocation", async () => {
  const { deps } = dependencies({ deleteError: true });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  assert(response.status === 503, "failed local cleanup must be reported for retry");
});

Deno.test("Google Calendar disconnect handles an already absent credential", async () => {
  const { deps } = dependencies({ credential: null });
  const response = await createGoogleCalendarDisconnectHandler(deps as any)(makeRequest());
  const body = await response.json();
  assert(response.status === 200 && body.status === "already_disconnected",
    "missing credential should be an idempotent no-op");
});
