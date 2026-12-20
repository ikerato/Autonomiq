const { test, expect } = require("@playwright/test");
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.AUTONOMIQ_TEST_SUPABASE_URL;
const publishableKey = process.env.AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY;
const testEmail = process.env.AUTONOMIQ_TEST_EMAIL;
const testPassword = process.env.AUTONOMIQ_TEST_PASSWORD;

test("authenticated AUTONOMIQ-TEST request is analyzed by Gemini and saved", async () => {
  test.skip(
    !supabaseUrl || !publishableKey || !testEmail || !testPassword,
    "Configure AUTONOMIQ_TEST_SUPABASE_URL, AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY, AUTONOMIQ_TEST_EMAIL and AUTONOMIQ_TEST_PASSWORD in GitHub Actions secrets to enable the live integration test.",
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

  let companyId;
  try {
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .insert({ name: `AUTONOMIQ integration test ${Date.now()}`, owner_id: sessionData.user.id })
      .select("id")
      .single();
    expect(companyError, "AUTONOMIQ-TEST baseline migration must be applied and company RLS must allow the test owner").toBeNull();
    companyId = company.id;

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .insert({ company_id: companyId, name: "AUTONOMIQ Automated Test Customer", email: "integration-test@example.invalid" })
      .select("id")
      .single();
    expect(customerError, "Test customer should be created under the isolated test company").toBeNull();

    const description = "The kitchen tap has a slow leak and needs a repair.";
    const { data: request, error: requestError } = await supabase
      .from("service_requests")
      .insert({
        company_id: companyId,
        customer_id: customer.id,
        service_type: "Plumbing repair",
        description,
      })
      .select("id")
      .single();
    expect(requestError, "Test service request should be created").toBeNull();

    const { data: analysis, error: analysisError } = await supabase.functions.invoke("autonom-a-ai", {
      body: { request_id: request.id },
    });
    expect(analysisError, "Deployed Edge Function should accept the authenticated test session").toBeNull();
    expect(analysis?.success).toBe(true);
    expect(analysis?.analysis?.id).toBe(request.id);
    expect(analysis?.analysis?.ai_summary).toBeTruthy();
    expect(analysis?.analysis?.ai_reply).toBeTruthy();
    expect(["low", "medium", "high"]).toContain(analysis?.analysis?.ai_priority);
    expect(["es", "en", "fr", "it", "de"]).toContain(analysis?.detected_language);

    const { data: savedRequest, error: readError } = await supabase
      .from("service_requests")
      .select("ai_category, ai_priority, ai_summary, ai_reply, ai_processed_at")
      .eq("id", request.id)
      .single();
    expect(readError).toBeNull();
    expect(savedRequest.ai_processed_at).toBeTruthy();
    expect(savedRequest.ai_summary).toBe(analysis.analysis.ai_summary);
    expect(savedRequest.ai_reply).toBe(analysis.analysis.ai_reply);
  } finally {
    if (companyId) {
      const { error: cleanupError } = await supabase.from("companies").delete().eq("id", companyId);
      expect(cleanupError, "Integration-test company and its synthetic data should be cleaned up").toBeNull();
    }
    await supabase.auth.signOut();
  }
});
