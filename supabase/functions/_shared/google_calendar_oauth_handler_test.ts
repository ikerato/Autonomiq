import { createGoogleCalendarOAuthHandler } from "./google_calendar_oauth_handler.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function dependencies(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    APP_ALLOWED_ORIGINS: "https://app.example.test",
    APP_OAUTH_RETURN_URL: "https://app.example.test/settings",
    ...overrides,
  };
  let clientCalls = 0;
  return {
    deps: {
      env: (name: string) => values[name],
      createUserClient: () => { clientCalls++; throw new Error("must not create user client"); },
      createAdmin: () => { clientCalls++; throw new Error("must not create admin client"); },
    },
    calls: () => clientCalls,
  };
}

Deno.test("Google Calendar OAuth start is fail-closed when feature flag is absent", async () => {
  const fixture = dependencies();
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request("https://project.supabase.co/functions/v1/google-calendar-oauth", {
    method: "POST",
    headers: { Authorization: "Bearer test-jwt", Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: "11111111-1111-4111-8111-111111111111" }),
  }));
  assert(response.status === 403, "OAuth start must remain disabled by default");
  assert(fixture.calls() === 0, "disabled OAuth must not create clients or access storage");
});

Deno.test("Google Calendar OAuth start requires an authenticated bearer", async () => {
  const fixture = dependencies({ GOOGLE_CALENDAR_OAUTH_ENABLED: "true" });
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request("https://project.supabase.co/functions/v1/google-calendar-oauth", {
    method: "POST",
    headers: { Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify({ company_id: "11111111-1111-4111-8111-111111111111" }),
  }));
  assert(response.status === 401, "OAuth start must require a bearer token");
  assert(fixture.calls() === 0, "unauthenticated request must not access storage");
});

Deno.test("Google Calendar callback is fail-closed and redirects without exposing OAuth parameters", async () => {
  const fixture = dependencies();
  const handler = createGoogleCalendarOAuthHandler(fixture.deps);
  const response = await handler(new Request(
    "https://project.supabase.co/functions/v1/google-calendar-oauth/callback?state=" +
    "A".repeat(43) + "&code=private-authorization-code",
  ));
  assert(response.status === 303, "callback should return a controlled redirect");
  const target = new URL(response.headers.get("Location") || "");
  assert(target.origin === "https://app.example.test" && target.pathname === "/settings", "callback must use fixed configured return URL");
  assert(target.searchParams.get("google_calendar") === "error", "disabled callback must report generic error");
  assert(!target.search.includes("private-authorization-code") && !target.search.includes("state="), "callback must not forward code or state");
  assert(fixture.calls() === 0, "disabled callback must not access storage or Google");
});
