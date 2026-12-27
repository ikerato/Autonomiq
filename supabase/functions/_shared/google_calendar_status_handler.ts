import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";

type Query = PromiseLike<{ error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type Client = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
  from(table: string): Query;
};
export type GoogleCalendarStatusDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): Client;
  createAdmin(url: string, key: string): Client;
};
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function response(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...headers, "Cache-Control": "no-store" },
  });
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

export function createGoogleCalendarStatusHandler(deps: GoogleCalendarStatusDependencies) {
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
    if (deps.env("GOOGLE_CALENDAR_STATUS_ENABLED") !== "true") {
      return respond({ error: "Google Calendar status is not enabled" }, 403);
    }
    const body = await readBody(request);
    if (!body || typeof body.company_id !== "string" || !UUID.test(body.company_id)) {
      return respond({ error: "Valid company ID is required" }, 400);
    }
    const url = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "Google Calendar status is temporarily unavailable" }, 503);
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
      const { data: credential, error: credentialError } = await admin.from("google_calendar_credentials")
        .select("connection_status, connected_at").eq("company_id", body.company_id)
        .eq("owner_id", ownerId).maybeSingle();
      if (credentialError) return respond({ error: "Google Calendar status is temporarily unavailable" }, 503);
      if (!credential) return respond({ status: "not_connected" });
      if (!["connected", "reauthorization_required", "disconnecting"].includes(credential.connection_status) ||
          typeof credential.connected_at !== "string" ||
          !Number.isFinite(Date.parse(credential.connected_at))) {
        return respond({ error: "Google Calendar connection status is invalid" }, 503);
      }
      return respond({ status: credential.connection_status, connected_at: credential.connected_at });
    } catch {
      return respond({ error: "Google Calendar status is temporarily unavailable" }, 503);
    }
  };
}
