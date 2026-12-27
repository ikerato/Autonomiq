const API = "https://www.googleapis.com/calendar/v3";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export type GoogleCalendarEventInput = {
  calendarId: string;
  appointmentId: string;
  title: string;
  description?: string | null;
  appointmentDate: string;
  durationMinutes: number;
  status: "scheduled" | "completed" | "cancelled";
};
export type GoogleCalendarEventResult =
  | { ok: true; action: "created" | "updated" | "deleted" | "already_absent"; eventId: string }
  | { ok: false; error: "invalid_input" | "unauthorized" | "not_found" | "provider_unavailable" | "provider_rejected" };

export function googleCalendarEventId(appointmentId: string): string | null {
  if (!UUID.test(appointmentId)) return null;
  return "autonomiq" + appointmentId.replace(/-/g, "").toLowerCase();
}
function validInput(input: GoogleCalendarEventInput): boolean {
  const date = Date.parse(input.appointmentDate);
  return typeof input.calendarId === "string" && input.calendarId.length >= 1 &&
    input.calendarId.length <= 512 && !/[\u0000-\u001f]/.test(input.calendarId) &&
    !!googleCalendarEventId(input.appointmentId) &&
    typeof input.title === "string" && input.title.trim().length > 0 && input.title.length <= 200 &&
    (input.description == null || (typeof input.description === "string" && input.description.length <= 8000)) &&
    Number.isFinite(date) && Number.isInteger(input.durationMinutes) &&
    input.durationMinutes >= 5 && input.durationMinutes <= 1440 &&
    ["scheduled", "completed", "cancelled"].includes(input.status);
}
function classify(response: Response): GoogleCalendarEventResult {
  if (response.status === 401 || response.status === 403) return { ok: false, error: "unauthorized" };
  if (response.status === 404 || response.status === 410) return { ok: false, error: "not_found" };
  if (response.status === 429 || response.status >= 500) return { ok: false, error: "provider_unavailable" };
  return { ok: false, error: "provider_rejected" };
}
async function call(
  fetcher: typeof fetch, url: string, method: string, accessToken: string, body?: unknown,
): Promise<Response | null> {
  try {
    return await fetcher(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch { return null; }
}

/** Idempotently mirrors one AUTONOMIQ appointment to a Google-owned calendar. No attendees are added. */
export async function syncGoogleCalendarEvent(
  input: GoogleCalendarEventInput,
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<GoogleCalendarEventResult> {
  const eventId = googleCalendarEventId(input.appointmentId);
  if (!eventId || !validInput(input) || typeof accessToken !== "string" ||
      accessToken.length < 16 || accessToken.length > 8192) return { ok: false, error: "invalid_input" };
  const eventUrl = `${API}/calendars/${encodeURIComponent(input.calendarId)}/events/${eventId}`;
  if (input.status === "cancelled") {
    const deleted = await call(fetcher, `${eventUrl}?sendUpdates=none`, "DELETE", accessToken);
    if (!deleted) return { ok: false, error: "provider_unavailable" };
    if (deleted.ok || deleted.status === 404 || deleted.status === 410) {
      return { ok: true, action: deleted.ok ? "deleted" : "already_absent", eventId };
    }
    return classify(deleted);
  }
  const start = new Date(input.appointmentDate);
  const end = new Date(start.getTime() + input.durationMinutes * 60000);
  const resource = {
    id: eventId,
    summary: input.title.trim(),
    ...(input.description ? { description: input.description } : {}),
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
  };
  // PATCH first for an existing event. If missing, INSERT with a deterministic ID;
  // a concurrent duplicate (409) is resolved with a second PATCH.
  const patched = await call(fetcher, eventUrl, "PATCH", accessToken, {
    summary: resource.summary,
    ...(resource.description ? { description: resource.description } : {}),
    start: resource.start,
    end: resource.end,
  });
  if (!patched) return { ok: false, error: "provider_unavailable" };
  if (patched.ok) return { ok: true, action: "updated", eventId };
  if (patched.status !== 404) return classify(patched);
  const inserted = await call(fetcher, `${API}/calendars/${encodeURIComponent(input.calendarId)}/events`, "POST", accessToken, resource);
  if (!inserted) return { ok: false, error: "provider_unavailable" };
  if (inserted.ok) return { ok: true, action: "created", eventId };
  if (inserted.status === 409) {
    const retryPatch = await call(fetcher, eventUrl, "PATCH", accessToken, {
      summary: resource.summary,
      ...(resource.description ? { description: resource.description } : {}),
      start: resource.start,
      end: resource.end,
    });
    if (retryPatch?.ok) return { ok: true, action: "updated", eventId };
    return retryPatch ? classify(retryPatch) : { ok: false, error: "provider_unavailable" };
  }
  return classify(inserted);
}
