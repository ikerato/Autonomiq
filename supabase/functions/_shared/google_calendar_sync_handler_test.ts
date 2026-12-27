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
function fixture(options: { flag?: string | null; auth?: boolean; company?: boolean; appointment?: any;
  credential?: any; refresh?: any; sync?: any; record?: boolean; rateLimit?: boolean; lease?: boolean; leaseError?: boolean; afterSyncAppointment?: any } = {}) {
  const calls: string[] = [];
  const rpcRecords: Array<{ name: string; args: any }> = [];
  let appointmentReads = 0;
  const deps = {
     env: (name: string) => name === "GOOGLE_CALENDAR_SYNC_ENABLED" && Object.prototype.hasOwnProperty.call(options, "flag") ? (options.flag ?? undefined) : env[name],
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: options.auth === false ? null : { id: ownerId } }, error: null }) },
      from: (table: string) => ({
        select() { return this; }, eq() { return this; },
        maybeSingle: async () => table === "companies"
          ? ({ data: options.company === false ? null : { id: companyId }, error: null })
          : (() => {
              appointmentReads++;
              const initial = options.appointment === null ? null : options.appointment ?? {
                id: appointmentId, company_id: companyId, title: "Test visit", description: null,
                appointment_date: "2026-12-28T10:00:00Z", duration_minutes: 30, status: "scheduled",
              };
              return { data: appointmentReads > 2 && options.afterSyncAppointment !== undefined
                ? options.afterSyncAppointment : initial, error: null };
            })(),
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
      rpc: async (name: string, args: any) => {
        calls.push(name);
        rpcRecords.push({ name, args });
        if (name === "reserve_google_calendar_sync") return { data: options.rateLimit !== false, error: null };
        if (name === "acquire_google_calendar_sync_lease") return { data: options.lease !== false, error: options.leaseError ? new Error("ambiguous lease response") : null };
        if (name === "record_google_calendar_event_sync" && options.record === false) return { data: false, error: null };
        return { data: true, error: null };
      },
    }) as any,
    decrypt: async () => "test-google-refresh-token-value",
    refresh: options.refresh || (async () => ({ ok: true, accessToken: "test-google-access-token-value", expiresIn: 3600 })),
    syncEvent: options.sync || (async () => ({ ok: true, action: "created", eventId: "autonomiq33333333444443338333" })),
  };
  return { deps, calls, rpcRecords };
}

Deno.test("Google sync remains disabled when its server flag is absent, false, or malformed", async () => {
  for (const flag of [null, "false", "TRUE"]) {
    const { deps, calls } = fixture({ flag });
    const response = await createGoogleCalendarSyncHandler(deps as any)(request());
    assert(response.status === 403 && calls.length === 0, "sync must fail closed before rate-limit or vault access");
  }
});


Deno.test("Google sync rejects non-POST methods and untrusted origins", async () => {
  const methodFixture = fixture();
  const methodResponse = await createGoogleCalendarSyncHandler(methodFixture.deps as any)(
    new Request("https://project.supabase.co/functions/v1/google-calendar-sync", { method: "GET" }),
  );
  const originFixture = fixture();
  const originResponse = await createGoogleCalendarSyncHandler(originFixture.deps as any)(
    new Request("https://project.supabase.co/functions/v1/google-calendar-sync", {
      method: "POST", headers: { Authorization: "Bearer valid-jwt", Origin: "https://attacker.example",
        "Content-Type": "application/json" },
      body: JSON.stringify({ company_id: companyId, appointment_id: appointmentId }),
    }),
  );
  assert(methodResponse.status === 405, "only POST is supported");
  assert(originResponse.status === 403, "untrusted browser origins must be rejected");
});

Deno.test("Google sync rejects oversized and malformed JSON bodies", async () => {
  const oversized = fixture();
  const oversizedResponse = await createGoogleCalendarSyncHandler(oversized.deps as any)(
    new Request("https://project.supabase.co/functions/v1/google-calendar-sync", {
      method: "POST", headers: { Authorization: "Bearer valid-jwt", Origin: "https://app.example.test",
        "Content-Type": "application/json", "Content-Length": "4097" }, body: "{}",
    }),
  );
  const malformed = fixture();
  const malformedResponse = await createGoogleCalendarSyncHandler(malformed.deps as any)(
    new Request("https://project.supabase.co/functions/v1/google-calendar-sync", {
      method: "POST", headers: { Authorization: "Bearer valid-jwt", Origin: "https://app.example.test",
        "Content-Type": "application/json" }, body: "{invalid",
    }),
  );
  assert(oversizedResponse.status === 400, "oversized request must be rejected");
  assert(malformedResponse.status === 400, "malformed JSON must be rejected");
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
    const client: any = original();
    const from = client.from;
    client.from = (table: string) => { credentialReads++; return from(table); };
    return client;
  }) as any;
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 429 && calls.includes("reserve_google_calendar_sync"),
    "rate-limited request must be rejected");
  assert(credentialReads === 0, "rate-limited request must not read the credential vault");
});


Deno.test("Google sync reserves quota only after acquiring its appointment lease", async () => {
  const { deps, rpcRecords } = fixture();
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const leaseIndex = rpcRecords.findIndex((call) => call.name === "acquire_google_calendar_sync_lease");
  const quotaIndex = rpcRecords.findIndex((call) => call.name === "reserve_google_calendar_sync");
  assert(response.status === 200 && leaseIndex >= 0 && quotaIndex > leaseIndex,
    "quota must be consumed only after the appointment lease is acquired");
});
Deno.test("Google sync releases the acquired lease when company quota is exhausted", async () => {
  const { deps, rpcRecords } = fixture({ rateLimit: false });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const release = rpcRecords.find((call) => call.name === "release_google_calendar_sync_lease");
  assert(response.status === 429, "quota exhaustion must be returned");
  assert(release?.args.p_appointment_id === appointmentId, "quota rejection must release the exact acquired lease");
});

Deno.test("Google sync acquires and releases a per-appointment lease", async () => {
  const { deps, calls, rpcRecords } = fixture();
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 200, "sync should complete");
  assert(calls.includes("acquire_google_calendar_sync_lease"), "lease must be acquired");
  assert(calls.includes("release_google_calendar_sync_lease"), "lease must be released");
  const release = rpcRecords.find((call) => call.name === "release_google_calendar_sync_lease");
  assert(release?.args.p_appointment_id === appointmentId, "release must target the exact appointment lease");
});


Deno.test("Google sync attempts token-scoped lease release when acquisition response is ambiguous", async () => {
  const { deps, rpcRecords } = fixture({ leaseError: true });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const release = rpcRecords.find((call) => call.name === "release_google_calendar_sync_lease");
  assert(response.status === 503, "ambiguous lease acquisition must fail closed");
  assert(release?.args.p_appointment_id === appointmentId &&
    typeof release.args.p_lease_token === "string",
    "handler must attempt a token-scoped release if lease acquisition may have committed");
});

Deno.test("Google sync refuses overlapping work while an appointment lease is held", async () => {
  const { deps, calls } = fixture({ lease: false });
  let credentialReads = 0;
  const original = deps.createAdmin;
  deps.createAdmin = ((url: string, key: string) => {
    const client: any = original();
    const from = client.from;
    client.from = (table: string) => { credentialReads++; return from(table); };
    return client;
  }) as any;
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 409, "active lease must prevent overlapping sync");
  assert(credentialReads === 0, "active lease must stop before reading credentials");
  assert(!calls.includes("release_google_calendar_sync_lease"), "unacquired lease must not be released");
  assert(!calls.includes("reserve_google_calendar_sync"), "duplicate work must not consume company quota");
});

Deno.test("Google sync releases its lease after a downstream failure", async () => {
  const { deps, calls } = fixture({ sync: async () => ({ ok: false, error: "provider_unavailable" }) });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  assert(response.status === 502, "provider failure remains visible");
  assert(calls.includes("release_google_calendar_sync_lease"), "lease must release on early return");
});

Deno.test("Google sync refreshes token and records successful event sync", async () => {
  const { deps, calls } = fixture();
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const body = await response.json();
  assert(response.status === 200 && body.status === "created", "sync should return created");
  assert(calls.includes("record_google_calendar_event_sync"), "sync ledger must be recorded");
});

Deno.test("Google sync records uncertain provider outcomes for reconciliation", async () => {
  const { deps, rpcRecords } = fixture({ sync: async () => ({ ok: false, error: "provider_unavailable" }) });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const record = rpcRecords.find((call) => call.name === "record_google_calendar_event_sync");
  assert(response.status === 502, "uncertain provider result should not be reported as success");
  assert(record?.args.p_sync_status === "reconciliation_required", "ambiguous provider outcome must be queued for reconciliation");
});

Deno.test("Google sync records reconciliation state when the provider call throws after starting", async () => {
  const { deps, rpcRecords } = fixture({ sync: async () => { throw new Error("network response lost"); } });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const record = rpcRecords.find((call) => call.name === "record_google_calendar_event_sync");
  assert(response.status === 503, "unexpected provider exception must return a safe unavailable response");
  assert(record?.args.p_sync_status === "reconciliation_required", "ambiguous thrown provider call must be recorded for recovery");
});

Deno.test("Google sync marks the ledger stale when an appointment changes during the remote write", async () => {
  const { deps, calls } = fixture({ afterSyncAppointment: {
    id: appointmentId, company_id: companyId, title: "Edited while syncing", description: null,
    appointment_date: "2026-12-28T10:00:00Z", duration_minutes: 30, status: "scheduled",
  } });
  const response = await createGoogleCalendarSyncHandler(deps as any)(request());
  const body = await response.json();
  assert(response.status === 409 && body.status === "stale", "changed appointment must not be reported as synced");
  assert(calls.includes("record_google_calendar_event_sync"), "stale state must be recorded");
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
