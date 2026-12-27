import { googleCalendarEventId, syncGoogleCalendarEvent } from "./google_calendar_events.ts";
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new Error(message); }
const appointmentId = "11111111-2222-4333-8444-abcdefabcdef";
const input = { calendarId: "primary", appointmentId, title: "Service appointment",
  description: "Customer requested maintenance", appointmentDate: "2026-12-28T10:00:00.000Z",
  durationMinutes: 30, status: "scheduled" as const };
const token = "test-google-access-token-value";

Deno.test("Google event ID is deterministic and conforms to base32hex alphabet", () => {
  const id = googleCalendarEventId(appointmentId);
  assert(id === "autonomiq11111111222243338444abcdefabcdef", "event ID must be deterministic");
  assert(/^[0-9a-v]{5,1024}$/.test(id || ""), "event ID must use Google base32hex alphabet");
  assert(googleCalendarEventId("bad-id") === null, "invalid appointment ID must be rejected");
});

Deno.test("Google event sync inserts with deterministic ID after a missing-event patch", async () => {
  const calls: string[] = [];
  const result = await syncGoogleCalendarEvent(input, token, async (url, init) => {
    calls.push(init?.method + ":" + String(url));
    if (init?.method === "PATCH") return new Response(null, { status: 404 });
    const body = JSON.parse(String(init?.body));
    assert(body.id === googleCalendarEventId(appointmentId), "insert must supply deterministic event ID");
    assert(!("attendees" in body), "sync must not add attendees");
    assert(body.end.dateTime === "2026-12-28T10:30:00.000Z", "end time must honor duration");
    return Response.json({ id: body.id }, { status: 200 });
  });
  assert(result.ok && result.action === "created" && calls.length === 2, "missing event should be inserted");
});

Deno.test("Google event sync patches an existing event without inserting duplicates", async () => {
  let calls = 0;
  const result = await syncGoogleCalendarEvent(input, token, async (_url, init) => {
    calls++;
    assert(init?.method === "PATCH", "existing event must be patched");
    const payload = JSON.parse(String(init?.body));
    assert(payload.summary === input.title && payload.description === input.description &&
      payload.start.dateTime === input.appointmentDate &&
      payload.end.dateTime === "2026-12-28T10:30:00.000Z",
      "next AUTONOMIQ sync must overwrite managed Google event fields with the canonical appointment");
    return Response.json({ id: googleCalendarEventId(appointmentId) });
  });
  assert(result.ok && result.action === "updated" && calls === 1, "existing event should update once");
});

Deno.test("Google event sync resolves a concurrent insert conflict with patch", async () => {
  const methods: string[] = [];
  let patchCount = 0;
  const result = await syncGoogleCalendarEvent(input, token, async (_url, init) => {
    methods.push(String(init?.method));
    if (init?.method === "PATCH" && patchCount++ === 0) return new Response(null, { status: 404 });
    if (init?.method === "POST") return new Response(null, { status: 409 });
    return Response.json({ id: googleCalendarEventId(appointmentId) });
  });
  assert(result.ok && result.action === "updated" && methods.join(",") === "PATCH,POST,PATCH",
    "concurrent duplicate must update existing event");
});

Deno.test("Google cancellation deletes the deterministic event and tolerates absence", async () => {
  let url = "";
  const result = await syncGoogleCalendarEvent({ ...input, status: "cancelled" }, token, async (value, init) => {
    url = String(value);
    assert(init?.method === "DELETE", "cancelled appointment must delete event");
    return new Response(null, { status: 404 });
  });
  assert(result.ok && result.action === "already_absent" && url.includes("/events/"),
    "missing event should be treated as already deleted");
});


Deno.test("Google Calendar API classifies timeout, early throttling, rate limits and server errors as temporary", async () => {
  for (const status of [408, 425, 429, 500, 502, 503, 504]) {
    const result = await syncGoogleCalendarEvent(input, token, async (_url, init) => {
      if (init?.method === "PATCH") return new Response(null, { status });
      throw new Error("Unexpected request after transient failure");
    });
    assert(!result.ok && result.error === "provider_unavailable",
      `HTTP ${status} must be retryable by an owner-initiated sync`);
  }
});

Deno.test("Google event sync fails closed on provider and input errors", async () => {
  const bad = await syncGoogleCalendarEvent({ ...input, durationMinutes: 1 }, token);
  const offline = await syncGoogleCalendarEvent(input, token, async () => { throw new Error("offline"); });
  const denied = await syncGoogleCalendarEvent(input, token, async () => new Response(null, { status: 403 }));
  assert(!bad.ok && bad.error === "invalid_input", "invalid duration must be rejected");
  assert(!offline.ok && offline.error === "provider_unavailable", "network failure must be classified");
  assert(!denied.ok && denied.error === "unauthorized", "Google permission failure must be classified");
});
