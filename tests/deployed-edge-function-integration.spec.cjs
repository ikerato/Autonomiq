const { test, expect } = require("@playwright/test");
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.AUTONOMIQ_TEST_SUPABASE_URL || "https://agizfwkfguahrkjxedrc.supabase.co";
const publishableKey = process.env.AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_QwDF1GpcRF0B5Ou1voeqPA_OQxuolOY";
const testEmail = process.env.AUTONOMIQ_TEST_EMAIL;
const testPassword = process.env.AUTONOMIQ_TEST_PASSWORD;

test("authenticated AUTONOMIQ-TEST request is analyzed by Gemini and saved", async () => {
  test.skip(
    !supabaseUrl || !publishableKey || !testEmail || !testPassword || process.env.AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED !== "true",
    "Set AUTONOMIQ_TEST_* credentials and explicitly confirm a no-billing Gemini free-tier setup with AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true to enable this test.",
  );

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: sessionData, error: signInError } = await supabase.auth.signInWithPassword({
    email: testEmail,
    password: testPassword,
  });
  expect(signInError, "Test account must be able to sign in").toBeNull();
  expect(sessionData.session?.access_token).toBeTruthy();

  let requestId;
  try {
    // Authenticated invalid-input checks must fail before any provider request is made.
    const { error: missingIdError } = await supabase.functions.invoke("autonomiq-ai", {
      body: {},
    });
    expect(missingIdError, "A request without request_id must be rejected").toBeTruthy();
    expect(missingIdError.context?.status).toBe(400);

    const { error: unknownRequestError } = await supabase.functions.invoke("autonomiq-ai", {
      body: { request_id: "00000000-0000-4000-8000-000000000000" },
    });
    expect(unknownRequestError, "An inaccessible request must be rejected").toBeTruthy();
    expect(unknownRequestError.context?.status).toBe(404);

    // Reuse the existing AUTONOMIQ-TEST company and customer created during setup.
    // This avoids recreating baseline data or changing the existing company.
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .select("id, name")
      .limit(1)
      .single();
    expect(companyError, "The existing AUTONOMIQ-TEST company must be visible to the test account").toBeNull();

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id")
      .eq("company_id", company.id)
      .limit(1)
      .single();
    expect(customerError, "The existing AUTONOMIQ-TEST company must have a customer").toBeNull();

    const description = "The kitchen tap has a slow leak and needs a repair.";
    const { data: request, error: requestError } = await supabase
      .from("service_requests")
      .insert({
        company_id: company.id,
        customer_id: customer.id,
        service_type: "Plumbing repair",
        description,
      })
      .select("id")
      .single();
    expect(requestError, "A temporary integration-test request should be created").toBeNull();
    requestId = request.id;

    const { data: analysis, error: analysisError } = await supabase.functions.invoke("autonomiq-ai", {
      body: { request_id: requestId },
    });
    expect(analysisError, "Deployed Edge Function should accept the authenticated test session").toBeNull();
    expect(analysis?.success).toBe(true);
    expect(analysis?.analysis?.id).toBe(requestId);
    expect(analysis?.analysis?.ai_summary).toBeTruthy();
    expect(analysis?.analysis?.ai_reply).toBeTruthy();
    expect(["low", "medium", "high"]).toContain(analysis?.analysis?.ai_priority);
    expect(["es", "en", "fr", "it", "de"]).toContain(analysis?.detected_language);

    const { data: savedRequest, error: readError } = await supabase
      .from("service_requests")
      .select("ai_category, ai_priority, ai_summary, ai_reply, ai_processed_at")
      .eq("id", requestId)
      .single();
    expect(readError).toBeNull();
    expect(savedRequest.ai_processed_at).toBeTruthy();
    expect(savedRequest.ai_summary).toBe(analysis.analysis.ai_summary);
    expect(savedRequest.ai_reply).toBe(analysis.analysis.ai_reply);
  } finally {
    if (requestId) {
      const { error: cleanupError } = await supabase
        .from("service_requests")
        .delete()
        .eq("id", requestId);
      expect(cleanupError, "The temporary integration-test request should be removed").toBeNull();

      // Verify that this exact temporary row is no longer visible after deletion.
      const { data: remainingRequest, error: verificationError } = await supabase
        .from("service_requests")
        .select("id")
        .eq("id", requestId)
        .maybeSingle();
      expect(verificationError, "The temporary request deletion should be verifiable").toBeNull();
      expect(remainingRequest, "The temporary integration-test request must no longer exist").toBeNull();
    }
    await supabase.auth.signOut();
  }
});
