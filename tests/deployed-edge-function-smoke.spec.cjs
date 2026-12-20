const { test } = require("@playwright/test");

const FUNCTION_NAME = "autonom-a-ai";
const TEST_SUPABASE_URL = "https://agizfwkfguahrkjxedrc.supabase.co";
const FUNCTION_URL =
  process.env.AUTONOMIQ_TEST_FUNCTION_URL ||
  `${TEST_SUPABASE_URL}/functions/v1/${FUNCTION_NAME}`;
const SUPABASE_PUBLISHABLE_KEY =
  process.env.AUTONOMIQ_TEST_PUBLISHABLE_KEY ||
  "sb_publishable_QwDF1GpcRF0B5Ou1voeqPA_OQxuolOY";

test("deployed AUTONOMIQ-TEST function responds to CORS preflight", async ({ request }) => {
  if (!FUNCTION_URL.endsWith(`/functions/v1/${FUNCTION_NAME}`)) {
    throw new Error("AUTONOMIQ_TEST_FUNCTION_URL must point to the autonom-a-ai function in AUTONOMIQ-TEST.");
  }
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
