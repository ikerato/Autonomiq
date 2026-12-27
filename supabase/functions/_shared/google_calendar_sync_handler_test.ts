import { createGoogleCalendarSyncHandler } from "./google_calendar_sync_handler.ts";
const ownerId = "11111111-1111-4111-8111-111111111111";
const companyId = "22222222-2222-4222-8222-222222222222";
const appointmentId = "33333333-3333-4333-8333-333333333333";
const credentialId = "44444444-4444-4444-8444-444444444444";
const env: Record<string,string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test", GOOGLE_CALENDAR_SYNC_ENABLED: "true",
  SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION: "v1",
  GOOGLE_CALENDAR_CLIENT_ID: "123456789012-example.apps.googleusercontent.com",
  GOOGLE_CALENDAR_CLIENT_SECRET: "test-google-client-secret",
};
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
function request() {
  return new Request("https://project.supabase.co/functions/v1/google-calendar-sync", {
    method: "POST", headers: { Authorization: "Bearer valid-jwt", Origin: "https://app.example.test",
      "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: companyId, appointment_id: appointmentId }),
  });
}
function fixture(options: { flag?: string; auth?: boolean; company?: boolean; appointment?: any;
  credential?: any; refresh?: any; sync?: any; record?: boolean; rateLimit?: boolean } = {}) {
  const calls: string[] = [];
  const deps = {
    env: (name: string) => name === "GOOGLE_CALENDAR_SYNC_ENABLED" && options.flag !== undefined ? options.flag : env[name],
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: options.auth === false ? null : { id: ownerId } }, error: null }) },
      from: (table: string) => ({
        select() { return this; }, eq() { return this; },
        maybeSingle: async () => table === "companies"
          ? ({ data: options.company === false ? null : { id: companyId }, error: null })
          : ({ data: options.appointment === null ? null : options.appointment ?? {
              id: appointmentId, company_id: companyId, title: "Test visit", description: null,
              appointment_date: "2026-12-28T10:00:00Z", duration_minutes: 30, status: "scheduled",
            }, error: null }),
      }),
    }) as any,
    createAdmin: () => ({
      from: () => ({
        select() { return this; }, eq() { return this; },
        maybeSingle: async () => ({ data: options.credential === null ? null : options.credential ?? {
          id: credentialId, owner_id: ownerId, calendar_id: "primary", connection_status: "connected",
          encryption_algorithm: "A256GCM", key_version: "v1", nonce_base64: "AAAAAAAAAAAAAAAA",
          ciphertext_base64: "A".repeat(60),
        }, error: null }),
      }),
      rpc: async (name: string, args: any) => { calls.push(name); return { data: name === 'reserve_google_calendar_sync' ? options.rateLimit !== false : name === 'record_google_calendar_event_sync' && options.record === false ? false : true, error: null }; },
    }) as any,
    decrypt: async () => "test-google-refresh-token-value",
    refresh: options.refresh || (async () => ({ ok: true, accessToken: "test-google-access-token-value", expiresIn: 3600 })),
    syncEvent: options.sync || (async () => ({ ok: true, action: "created", eventId: "autonomiq33333333444443338333" })),
  };
  return { deps, calls };
}

Deno.test("Google sync remains disabled unless the exact feature flag is true", async () => {
  const { deps, calls } = fixture({ flag: "TRUE" });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 403 && calls.length === 0, "sync must fail closed");
});

Deno.test("Google sync requires authentication and company ownership", async () => {
  const unauth = fixture({ auth: false });
  const unauthResponse = await createGoogleCalendarSyncHandler(unauth.deps as any)(request());
  const crossTenant = fixture({ company: false });
  const tenantResponse = await createGoogleCalendarSyncHandler(crossTenant.deps as any)(request());
  assert(unauthResponse.status === 401, "must require user session");
  assert(tenantResponse.status === 404, "must reject another company");
});

Deno.test("Google sync rejects appointment outside the authenticated company", async () => {
  const { deps } = fixture({ appointment: null });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 404, "appointment must be scoped to company");
});


Deno.test("Google sync enforces the per-company quota before reading the credential vault", async () => {
  const { deps, calls } = fixture({ rateLimit: false });
  let credentialReads = 0;
  const original = deps.createAdmin;
  deps.createAdmin = ((url: string, key: string) => {
    const client: any = original(url, key);
    const from = client.from;
    client.from = (table: string) => { credentialReads++; return from(table); };
    return client;
  }) as any;
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 429 && calls.includes("reserve_google_calendar_sync"),
    "rate-limited request must be rejected");
  assert(credentialReads === 0, "rate-limited request must not read the credential vault");
});

Deno.test("Google sync refreshes token and records successful event sync", async () => {
  const { deps, calls } = fixture();
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const body = await response.json();
  assert(response.status === 200 && body.status === "created", "sync should return created");
  assert(calls.includes("record_google_calendar_event_sync"), "sync ledger must be recorded");
});

Deno.test("Google sync marks invalid_grant as reauthorization required without calling Calendar API", async () => {
  const { deps, calls } = fixture({ refresh: async () => ({ ok: false, error: "invalid_grant" }) });
  let calendarCalls = 0;
  deps.syncEvent = async () => { calendarCalls++; return { ok: true, action: "created", eventId: "x" }; };
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 409 && calendarCalls === 0, "revoked token must not call Calendar API");
  assert(calls.includes("mark_google_calendar_reauthorization_required"), "credential must require reauthorization");
});

Deno.test("Google sync records provider errors without claiming success", async () => {
  const { deps, calls } = fixture({ sync: async () => ({ ok: false, error: "provider_unavailable" }) });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 502 && calls.includes("record_google_calendar_event_sync"),
    "provider failure must be recorded and returned as failure");
});

Deno.test("Google sync reports local ledger failure after remote success", async () => {
  const { deps } = fixture({ record: false });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 503, "remote success without ledger confirmation needs reconciliation");
});
