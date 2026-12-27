import { createGoogleCalendarRecoveryHandler } from "./google_calendar_sync_recovery_handler.ts";
const ownerId = "11111111-1111-4111-8111-111111111111";
const companyId = "22222222-2222-4222-8222-222222222222";
const env: Record<string,string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  GOOGLE_CALENDAR_SYNC_RECOVERY_ENABLED: "true",
};
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
function request(company = companyId, auth = true, extra: Record<string,unknown> = {}) {
  return new Request("https://project.supabase.co/functions/v1/google-calendar-sync-recovery", {
    method: "POST",
    headers: { ...(auth ? { Authorization: "Bearer valid-test-jwt" } : {}),
      Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: company, ...extra }),
  });
}
function fixture(options: { enabled?: string; auth?: boolean; company?: boolean; rows?: any; dbError?: boolean } = {}) {
  const calls: string[] = [];
  const values = { ...env, ...(options.enabled === undefined ? {} : { GOOGLE_CALENDAR_SYNC_RECOVERY_ENABLED: options.enabled }) };
  const deps = {
    env: (name: string) => values[name as keyof typeof values],
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: options.auth === false ? null : { id: ownerId } }, error: null }) },
      from: (table: string) => ({
        select() { calls.push("select:" + table); return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: options.company === false ? null : { id: companyId }, error: null }),
      }),
    }) as any,
    createAdmin: () => ({
      rpc: async (name: string, args: any) => {
        calls.push("rpc:" + name + ":" + String(args.p_limit));
        return { data: options.rows === undefined ? [{
          appointment_id: "33333333-3333-4333-8333-333333333333",
          appointment_title: "Review appointment",
          appointment_date: "2026-12-28T10:00:00.000Z",
          sync_status: "reconciliation_required",
          last_error_code: "provider_unavailable",
          last_synced_at: "2026-12-27T09:00:00.000Z",
          updated_at: "2026-12-27T10:00:00.000Z",
        }] : options.rows, error: options.dbError ? new Error("database failure") : null };
      },
    }) as any,
  };
  return { deps, calls };
}
Deno.test("Google sync recovery queue is fail-closed when disabled or malformed", async () => {
  for (const enabled of ["false", "TRUE", ""]) {
    const f = fixture({ enabled });
    const response = await createGoogleCalendarRecoveryHandler(f.deps as any)(request());
    assert(response.status === 403 && f.calls.length === 0, "recovery must remain disabled before auth/storage");
  }
});
Deno.test("Google sync recovery requires authentication and owner-scoped company access", async () => {
  const unauth = fixture({ auth: false });
  const unauthResponse = await createGoogleCalendarRecoveryHandler(unauth.deps as any)(request(companyId, false));
  const crossTenant = fixture({ company: false });
  const tenantResponse = await createGoogleCalendarRecoveryHandler(crossTenant.deps as any)(request());
  assert(unauthResponse.status === 401, "valid user JWT is required");
  assert(tenantResponse.status === 404 && !crossTenant.calls.some(x => x.startsWith("rpc:")),
    "cross-tenant request must not query recovery records");
});
Deno.test("Google sync recovery returns only safe appointment and ledger fields", async () => {
  const f = fixture();
  const response = await createGoogleCalendarRecoveryHandler(f.deps as any)(request(companyId, true, { limit: 25 }));
  const body = await response.json();
  assert(response.status === 200 && body.count === 1, "recovery list should be returned");
  assert(body.items[0].status === "reconciliation_required", "uncertain remote outcome must be visible");
  assert(f.calls.includes("rpc:list_google_calendar_sync_recovery:25"), "requested limit must be passed to scoped RPC");
  const serialized = JSON.stringify(body);
  assert(!serialized.includes("google_event_id") && !serialized.includes("calendar_id") &&
    !serialized.includes("ciphertext") && !serialized.includes("token"), "provider identifiers and secrets must never leave the server");
});
Deno.test("Google sync recovery validates bounds and malformed database rows", async () => {
  const invalidLimit = fixture();
  const invalidLimitResponse = await createGoogleCalendarRecoveryHandler(invalidLimit.deps as any)(request(companyId, true, { limit: 101 }));
  const malformedRows = fixture({ rows: [{ appointment_id: "not-a-uuid" }] });
  const malformedResponse = await createGoogleCalendarRecoveryHandler(malformedRows.deps as any)(request());
  const dbFailure = fixture({ dbError: true });
  const dbResponse = await createGoogleCalendarRecoveryHandler(dbFailure.deps as any)(request());
  assert(invalidLimitResponse.status === 400, "limit above 100 must be rejected");
  assert(malformedResponse.status === 503 && dbResponse.status === 503, "invalid rows and database errors must fail closed");
});
