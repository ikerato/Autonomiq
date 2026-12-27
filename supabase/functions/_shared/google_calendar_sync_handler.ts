import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { decryptGoogleCalendarSecret } from "./google_calendar_credential_encryption.ts";
import { refreshGoogleCalendarAccessToken } from "./google_calendar_token_refresh.ts";
import { syncGoogleCalendarEvent, googleCalendarEventId } from "./google_calendar_events.ts";

type Query = PromiseLike<{ error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type Client = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
  from(table: string): Query;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: any; error: any }>;
};
export type GoogleCalendarSyncDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): Client;
  createAdmin(url: string, key: string): Client;
  decrypt?: typeof decryptGoogleCalendarSecret;
  refresh?: typeof refreshGoogleCalendarAccessToken;
  syncEvent?: typeof syncGoogleCalendarEvent;
};
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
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
export function createGoogleCalendarSyncHandler(deps: GoogleCalendarSyncDependencies) {
  return async (request: Request): Promise<Response> => {
    let leaseAdmin: Client | null = null;
    let leaseToken: string | null = null;
    let leaseAppointmentId: string | null = null;
    let remoteAttempted = false;
    let recoveryContext: { companyId: string; ownerId: string; appointmentId: string; calendarId: string; eventId: string } | null = null;
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) =>
      response(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }
    if (deps.env("GOOGLE_CALENDAR_SYNC_ENABLED") !== "true") {
      return respond({ error: "Google Calendar synchronization is disabled" }, 403);
    }
    const body = await readBody(request);
    if (!body || typeof body.company_id !== "string" || !UUID.test(body.company_id) ||
        typeof body.appointment_id !== "string" || !UUID.test(body.appointment_id)) {
      return respond({ error: "Valid company and appointment IDs are required" }, 400);
    }
    const supabaseUrl = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const encryptionKey = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY");
    const keyVersion = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION");
    const clientId = deps.env("GOOGLE_CALENDAR_CLIENT_ID");
    const clientSecret = deps.env("GOOGLE_CALENDAR_CLIENT_SECRET");
    if (!supabaseUrl || !anonKey || !serviceKey || !encryptionKey || !keyVersion || !clientId || !clientSecret) {
      return respond({ error: "Google Calendar synchronization is not configured" }, 503);
    }
    try {
      const userClient = deps.createUserClient(supabaseUrl, anonKey, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      const ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
        return respond({ error: "Invalid session" }, 401);
      }
      const { data: company, error: companyError } = await userClient.from("companies")
        .select("id").eq("id", body.company_id).eq("owner_id", ownerId).maybeSingle();
      if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);
      let { data: appointment, error: appointmentError } = await userClient.from("appointments")
        .select("id,company_id,title,description,appointment_date,duration_minutes,status")
        .eq("id", body.appointment_id).eq("company_id", body.company_id).maybeSingle();
      if (appointmentError || !appointment || appointment.company_id !== body.company_id ||
          !["scheduled", "completed", "cancelled"].includes(appointment.status) ||
          !Number.isInteger(appointment.duration_minutes) || appointment.duration_minutes < 5 ||
          appointment.duration_minutes > 1440) {
        return respond({ error: "Appointment not found or invalid" }, 404);
      }
      const eventId = googleCalendarEventId(appointment.id);
      if (!eventId) return respond({ error: "Appointment identifier is invalid" }, 400);
      const admin = deps.createAdmin(supabaseUrl, serviceKey);
      leaseAdmin = admin;
      // Acquire the per-appointment lease before consuming the company quota.
      // Duplicate requests must not spend quota while another sync owns this appointment.
      leaseToken = crypto.randomUUID();
      leaseAppointmentId = appointment.id;
      const { data: leaseAcquired, error: leaseError } = await admin.rpc("acquire_google_calendar_sync_lease", {
        p_company_id: body.company_id, p_owner_id: ownerId,
        p_appointment_id: appointment.id, p_lease_token: leaseToken,
      });
      if (leaseError) return respond({ error: "Google Calendar synchronization is temporarily unavailable" }, 503);
      if (leaseAcquired !== true) {
        leaseToken = null;
        leaseAppointmentId = null;
        return respond({ error: "This appointment is already being synchronized; retry shortly" }, 409);
      }
      const { data: syncAllowed, error: syncLimitError } = await admin.rpc("reserve_google_calendar_sync", {
        p_company_id: body.company_id, p_owner_id: ownerId, p_appointment_id: appointment.id,
      });
      if (syncLimitError) return respond({ error: "Google Calendar synchronization is temporarily unavailable" }, 503);
      if (syncAllowed !== true) return respond({ error: "Google Calendar synchronization rate limit reached" }, 429);
      // Refresh the snapshot after acquiring the lease so queued requests never
      // start by pushing a version that another completed sync already superseded.
      const currentAppointmentResult = await userClient.from("appointments")
        .select("id,company_id,title,description,appointment_date,duration_minutes,status")
        .eq("id", body.appointment_id).eq("company_id", body.company_id).maybeSingle();
      appointment = currentAppointmentResult.data;
      if (currentAppointmentResult.error || !appointment || appointment.company_id !== body.company_id ||
          !["scheduled", "completed", "cancelled"].includes(appointment.status) ||
          !Number.isInteger(appointment.duration_minutes) || appointment.duration_minutes < 5 ||
          appointment.duration_minutes > 1440) {
        return respond({ error: "Appointment changed or is no longer available" }, 409);
      }
      const { data: credential, error: credentialError } = await admin.from("google_calendar_credentials")
        .select("id,owner_id,calendar_id,connection_status,encryption_algorithm,key_version,nonce_base64,ciphertext_base64")
        .eq("company_id", body.company_id).eq("owner_id", ownerId).maybeSingle();
      if (credentialError) return respond({ error: "Google Calendar is temporarily unavailable" }, 503);
      if (!credential || credential.connection_status !== "connected") {
        return respond({ error: "Google Calendar requires connection or reauthorization" }, 409);
      }
      if (!UUID.test(credential.id) || credential.owner_id !== ownerId ||
          credential.encryption_algorithm !== "A256GCM" || typeof credential.calendar_id !== "string") {
        return respond({ error: "Google Calendar credential is invalid" }, 503);
      }
      const decrypt = deps.decrypt || decryptGoogleCalendarSecret;
      const refreshToken = await decrypt({
        algorithm: "A256GCM", keyVersion: credential.key_version,
        nonceBase64: credential.nonce_base64, ciphertextBase64: credential.ciphertext_base64,
      }, body.company_id, ownerId, encryptionKey, keyVersion, "refresh_token");
      const refresh = deps.refresh || refreshGoogleCalendarAccessToken;
      const access = await refresh(refreshToken, { clientId, clientSecret });
      if (!access.ok) {
        if (access.error === "invalid_grant") {
          const { data: marked, error: markError } = await admin.rpc("mark_google_calendar_reauthorization_required", {
            p_company_id: body.company_id, p_owner_id: ownerId, p_credential_id: credential.id,
          });
          const { data: recorded, error: recordError } = await admin.rpc("record_google_calendar_event_sync", {
            p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
            p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
            p_sync_status: "reauthorization_required", p_error_code: null,
          });
          if (markError || marked !== true || recordError || recorded !== true) {
            return respond({ error: "Google authorization expired; connection status needs reconciliation" }, 503);
          }
          return respond({ error: "Google authorization expired; reconnect Google Calendar" }, 409);
        }
        const code = access.error === "provider_unavailable" ? "provider_unavailable" :
          access.error === "provider_rejected" ? "provider_rejected" : "invalid_provider_response";
        await admin.rpc("record_google_calendar_event_sync", {
          p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
          p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
          p_sync_status: "error", p_error_code: code,
        });
        return respond({ error: "Google Calendar could not authorize synchronization" }, 502);
      }
      const sync = deps.syncEvent || syncGoogleCalendarEvent;
      recoveryContext = { companyId: body.company_id, ownerId, appointmentId: appointment.id,
        calendarId: credential.calendar_id, eventId };
      remoteAttempted = true;
      const result = await sync({
        calendarId: credential.calendar_id,
        appointmentId: appointment.id,
        title: appointment.title,
        description: appointment.description,
        appointmentDate: appointment.appointment_date,
        durationMinutes: appointment.duration_minutes,
        status: appointment.status,
      }, access.accessToken);
      if (!result.ok) {
        if (result.error === "unauthorized") {
          const { data: marked, error: markError } = await admin.rpc("mark_google_calendar_reauthorization_required", {
            p_company_id: body.company_id, p_owner_id: ownerId, p_credential_id: credential.id,
          });
          if (markError || marked !== true) {
            return respond({ error: "Google access was denied; connection status needs reconciliation" }, 503);
          }
        }
        const code = result.error === "unauthorized" ? "unauthorized" :
          result.error === "provider_unavailable" ? "provider_unavailable" :
          result.error === "invalid_input" ? "invalid_input" : "provider_rejected";
        await admin.rpc("record_google_calendar_event_sync", {
          p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
          p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
          p_sync_status: result.error === "unauthorized" ? "reauthorization_required" :
            result.error === "provider_unavailable" ? "reconciliation_required" : "error",
          p_error_code: code,
        });
        return respond({ error: "Google Calendar synchronization failed" }, 502);
      }
      // Re-read the authoritative row after the remote write. If it changed while
      // Google was processing the request, never mark this older snapshot as synced.
      const { data: latestAppointment, error: latestAppointmentError } = await userClient.from("appointments")
        .select("id,company_id,title,description,appointment_date,duration_minutes,status")
        .eq("id", appointment.id).eq("company_id", body.company_id).maybeSingle();
      if (latestAppointmentError || !latestAppointment) {
        await admin.rpc("record_google_calendar_event_sync", {
          p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
          p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
          p_sync_status: "reconciliation_required", p_error_code: "provider_unavailable",
        });
        return respond({ error: "Google event may be out of date; local status needs reconciliation" }, 503);
      }
      const appointmentChanged = latestAppointment.title !== appointment.title ||
        (latestAppointment.description ?? null) !== (appointment.description ?? null) ||
        latestAppointment.appointment_date !== appointment.appointment_date ||
        latestAppointment.duration_minutes !== appointment.duration_minutes ||
        latestAppointment.status !== appointment.status;
      if (appointmentChanged) {
        const { data: staleRecorded, error: staleError } = await admin.rpc("record_google_calendar_event_sync", {
          p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
          p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
          p_sync_status: "stale", p_error_code: null,
        });
        if (staleError || staleRecorded !== true) {
          await admin.rpc("record_google_calendar_event_sync", {
            p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
            p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
            p_sync_status: "reconciliation_required", p_error_code: "provider_unavailable",
          });
          return respond({ error: "Appointment changed during sync; local status needs reconciliation" }, 503);
        }
        return respond({ error: "Appointment changed during synchronization; retry to sync the latest version",
          status: "stale", appointment_id: appointment.id }, 409);
      }
      const { data: recorded, error: recordError } = await admin.rpc("record_google_calendar_event_sync", {
        p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
        p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
        p_sync_status: result.action === "deleted" || result.action === "already_absent" ? "deleted" : "synced",
        p_error_code: null,
      });
      if (recordError || recorded !== true) {
        await admin.rpc("record_google_calendar_event_sync", {
          p_appointment_id: appointment.id, p_company_id: body.company_id, p_owner_id: ownerId,
          p_calendar_id: credential.calendar_id, p_google_event_id: eventId,
          p_sync_status: "reconciliation_required", p_error_code: "provider_unavailable",
        });
        return respond({ error: "Google event synced but local status needs reconciliation" }, 503);
      }
      return respond({ status: result.action, appointment_id: appointment.id });
    } catch {
      if (remoteAttempted && leaseAdmin && recoveryContext) {
        try {
          await leaseAdmin.rpc("record_google_calendar_event_sync", {
            p_appointment_id: recoveryContext.appointmentId,
            p_company_id: recoveryContext.companyId,
            p_owner_id: recoveryContext.ownerId,
            p_calendar_id: recoveryContext.calendarId,
            p_google_event_id: recoveryContext.eventId,
            p_sync_status: "reconciliation_required",
            p_error_code: "provider_unavailable",
          });
        } catch {
          // A later idempotent manual sync can reconcile an outcome that could not be recorded.
        }
      }
      return respond({ error: "Google Calendar synchronization is temporarily unavailable" }, 503);
    } finally {
      if (leaseAdmin && leaseToken) {
        try {
          await leaseAdmin.rpc("release_google_calendar_sync_lease", {
            p_appointment_id: leaseAppointmentId, p_lease_token: leaseToken,
          });
        } catch {
          // The database lease expires automatically if release cannot be confirmed.
        }
      }
    }
  };
}
