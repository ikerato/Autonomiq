const { test } = require("@playwright/test");

const FUNCTION_URL =
  process.env.AUTONOMIQ_TEST_FUNCTION_URL;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.AUTONOMIQ_TEST_PUBLISHABLE_KEY;

test("deployed AUTONOMIQ-TEST function responds to CORS preflight", async ({ request }) => {
  test.skip(!FUNCTION_URL, "Set AUTONOMIQ_TEST_FUNCTION_URL to the AUTONOMIQ-TEST function URL.");\n  expect(FUNCTION_URL.endsWith(`/functions/v1/${FUNCTION_NAME}`)).toBe(true);
  const response = await request.fetch(FUNCTION_URL, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:8005",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization, apikey, content-type",
    },
  });

  if (!response.ok()) {
    throw new Error(`CORS preflight returned HTTP ${response.status()}`);
  }

  if (response.headers()["access-control-allow-origin"] !== "http://localhost:8005") {
    throw new Error("The deployed function did not allow the configured test origin.");
  }
});

test("deployed AUTONOMIQ-TEST function rejects a request without a user session", async ({ request }) => {
  test.skip(!FUNCTION_URL || !SUPABASE_PUBLISHABLE_KEY, "Set AUTONOMIQ_TEST_FUNCTION_URL and AUTONOMIQ_TEST_PUBLISHABLE_KEY.");
  const response = await request.post(FUNCTION_URL, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Origin: "http://localhost:8005",
      "Content-Type": "application/json",
    },
    data: { request_id: "smoke-test-without-session" },
  });

  if (response.status() !== 401) {
    throw new Error(
      `Expected HTTP 401 for a request without a user session; received ${response.status()}.`,
    );
  }
});
