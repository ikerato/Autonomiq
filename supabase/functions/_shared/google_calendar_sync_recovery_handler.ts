import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";

type Client = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
  from(table: string): any;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
};
export type GoogleCalendarRecoveryDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): Client;
  createAdmin(url: string, key: string): Client;
};
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STATUSES = new Set(["stale", "error", "reauthorization_required", "reconciliation_required"]);
const ERRORS = new Set(["provider_unavailable", "provider_rejected", "unauthorized", "invalid_provider_response", "invalid_input"]);
function response(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const length = Number(request.headers.get("content-length") || "0");
    if (length > 4096 || !request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > 4096) { await reader.cancel(); return null; }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}
export function createGoogleCalendarRecoveryHandler(deps: GoogleCalendarRecoveryDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => response(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }
    if (deps.env("GOOGLE_CALENDAR_SYNC_RECOVERY_ENABLED") !== "true") {
      return respond({ error: "Google Calendar sync recovery is disabled" }, 403);
    }
    const body = await readBody(request);
    if (!body || typeof body.company_id !== "string" || !UUID.test(body.company_id) ||
        (body.limit !== undefined && (!Number.isInteger(body.limit) || (body.limit as number) < 1 || (body.limit as number) > 100))) {
      return respond({ error: "Valid company ID and recovery limit are required" }, 400);
    }
    const url = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "Google Calendar recovery is temporarily unavailable" }, 503);
    try {
      const userClient = deps.createUserClient(url, anonKey, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      const ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
        return respond({ error: "Invalid session" }, 401);
      }
      const { data: company, error: companyError } = await userClient.from("companies")
        .select("id").eq("id", body.company_id).eq("owner_id", ownerId).maybeSingle();
      if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);
      const admin = deps.createAdmin(url, serviceKey);
      const { data, error } = await admin.rpc("list_google_calendar_sync_recovery", {
        p_company_id: body.company_id, p_owner_id: ownerId,
        p_limit: body.limit === undefined ? 50 : body.limit,
      });
      if (error || !Array.isArray(data) || data.length > 100) {
        return respond({ error: "Google Calendar recovery is temporarily unavailable" }, 503);
      }
      const items: Array<Record<string, unknown>> = [];
      for (const row of data) {
        if (!row || typeof row.appointment_id !== "string" || !UUID.test(row.appointment_id) ||
            typeof row.appointment_title !== "string" || row.appointment_title.length > 500 ||
            typeof row.appointment_date !== "string" || !Number.isFinite(Date.parse(row.appointment_date)) ||
            !STATUSES.has(row.sync_status) ||
            (row.last_error_code !== null && !ERRORS.has(row.last_error_code)) ||
            (row.last_synced_at !== null && (typeof row.last_synced_at !== "string" || !Number.isFinite(Date.parse(row.last_synced_at)))) ||
            typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) {
          return respond({ error: "Google Calendar recovery state is invalid" }, 503);
        }
        items.push({
          appointment_id: row.appointment_id,
          appointment_title: row.appointment_title,
          appointment_date: row.appointment_date,
          status: row.sync_status,
          last_error: row.last_error_code,
          last_synced_at: row.last_synced_at,
          updated_at: row.updated_at,
        });
      }
      return respond({ items, count: items.length });
    } catch {
      return respond({ error: "Google Calendar recovery is temporarily unavailable" }, 503);
    }
  };
}
