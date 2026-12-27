import { createGoogleCalendarStatusHandler } from "./google_calendar_status_handler.ts";
const ownerId = "11111111-1111-4111-8111-111111111111";
const companyId = "22222222-2222-4222-8222-222222222222";
const baseEnv: Record<string,string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  GOOGLE_CALENDAR_STATUS_ENABLED: "true",
};
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function req(company = companyId, auth = true) {
  return new Request("https://project.supabase.co/functions/v1/google-calendar-status", {
    method: "POST",
    headers: {
      ...(auth ? { Authorization: "Bearer valid-test-jwt" } : {}),
      Origin: "https://app.example.test", "Content-Type": "application/json",
    },
    body: JSON.stringify({ company_id: company }),
  });
}
function fixture(options: { enabled?: boolean; user?: boolean; company?: boolean; credential?: any; dbError?: boolean } = {}) {
  const values: Record<string, string> = { ...baseEnv, ...(options.enabled === false ? { GOOGLE_CALENDAR_STATUS_ENABLED: "false" } : {}) };
  const calls: string[] = [];
  return {
    calls,
    deps: {
      env: (name: string) => values[name],
      createUserClient: () => ({
        auth: { getUser: async () => ({ data: { user: options.user === false ? null : { id: ownerId } }, error: null }) },
        from: (table: string) => ({
          select() { calls.push("user-select:" + table); return this; },
          eq() { return this; },
          maybeSingle: async () => ({ data: options.company === false ? null : { id: companyId }, error: null }),
        }),
      }) as any,
      createAdmin: () => ({
        from: (table: string) => ({
          select(columns: string) { calls.push("admin-select:" + table + ":" + columns); return this; },
          eq() { return this; },
          maybeSingle: async () => ({
            data: options.credential === undefined ? { connection_status: "connected", connected_at: "2026-12-27T12:00:00.000Z" } : options.credential,
            error: options.dbError ? new Error("database failure") : null,
          }),
        }),
      }) as any,
    },
  };
}
Deno.test("Google Calendar status is fail-closed when disabled", async () => {
  const f = fixture({ enabled: false });
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  assert(response.status === 403 && f.calls.length === 0, "disabled status must not access auth or storage");
});
Deno.test("Google Calendar status requires an authenticated bearer", async () => {
  const f = fixture();
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req(companyId, false));
  assert(response.status === 401 && f.calls.length === 0, "missing bearer must be rejected");
});
Deno.test("Google Calendar status rejects cross-company access before reading credential vault", async () => {
  const f = fixture({ company: false });
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  assert(response.status === 404 && !f.calls.some(x => x.startsWith("admin-select:")), "cross-company request must not read vault");
});
Deno.test("Google Calendar status returns only safe connected metadata", async () => {
  const f = fixture();
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  const body = await response.json();
  assert(response.status === 200 && body.status === "connected", "connected state should be returned");
  assert(body.connected_at === "2026-12-27T12:00:00.000Z", "connection timestamp should be returned");
  assert(Object.keys(body).sort().join(",") === "connected_at,status", "no credential or scope fields may be returned");
});
Deno.test("Google Calendar status returns not_connected when the vault has no row", async () => {
  const f = fixture({ credential: null });
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  const body = await response.json();
  assert(response.status === 200 && body.status === "not_connected", "missing vault row should be a safe disconnected state");
});
Deno.test("Google Calendar status returns reauthorization_required without exposing secrets", async () => {
  const f = fixture({ credential: { connection_status: "reauthorization_required", connected_at: "2026-12-27T12:00:00.000Z" } });
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  const body = await response.json();
  assert(response.status === 200 && body.status === "reauthorization_required", "revoked grant should be visible");
});
Deno.test("Google Calendar status reports a disconnect in progress without exposing secrets", async () => {
  const f = fixture({ credential: { connection_status: "disconnecting", connected_at: "2026-12-27T12:00:00.000Z" } });
  const response = await createGoogleCalendarStatusHandler(f.deps as any)(req());
  const body = await response.json();
  assert(response.status === 200 && body.status === "disconnecting",
    "disconnecting state must be visible while sync is safely blocked");
  assert(Object.keys(body).sort().join(",") === "connected_at,status",
    "disconnect status must not expose credential metadata");
});
Deno.test("Google Calendar status fails closed on malformed state and database errors", async () => {
  const invalid = fixture({ credential: { connection_status: "unknown", connected_at: "not-a-date" } });
  const invalidResponse = await createGoogleCalendarStatusHandler(invalid.deps as any)(req());
  const failed = fixture({ dbError: true });
  const failedResponse = await createGoogleCalendarStatusHandler(failed.deps as any)(req());
  assert(invalidResponse.status === 503 && failedResponse.status === 503, "invalid state and DB errors must not be reported as connected");
});
