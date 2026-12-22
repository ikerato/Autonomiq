const { test, expect } = require("@playwright/test");
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("node:crypto");

const supabaseUrl = process.env.AUTONOMIQ_TEST_SUPABASE_URL;
const publishableKey = process.env.AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY;
const testEmail = process.env.AUTONOMIQ_TEST_EMAIL;
const testPassword = process.env.AUTONOMIQ_TEST_PASSWORD;
const expectedHost = "agizfwkfguahrkjxedrc.supabase.co";

test("AUTONOMIQ-TEST creates, recovers, replaces, and cleans up an authenticated Resend draft without sending", async () => {
  const missing = [
    ["AUTONOMIQ_TEST_SUPABASE_URL", supabaseUrl],
    ["AUTONOMIQ_TEST_SUPABASE_PUBLISHABLE_KEY", publishableKey],
    ["AUTONOMIQ_TEST_EMAIL", testEmail],
    ["AUTONOMIQ_TEST_PASSWORD", testPassword],
  ].filter(([, value]) => !value).map(([name]) => name);
  expect(missing, "All dedicated AUTONOMIQ-TEST credentials must be configured").toEqual([]);

  const parsedUrl = new URL(supabaseUrl);
  expect(parsedUrl.hostname, "Live draft test is hard-pinned to AUTONOMIQ-TEST").toBe(expectedHost);
  expect(parsedUrl.protocol).toBe("https:");

  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let userId;
  let companyId;
  let customerId;
  let requestId;
  let primaryError;
  const cleanupErrors = [];
  const unique = randomUUID();
  const customerEmail = `resend-draft-${unique}@example.invalid`;
  const originalSubject = `AUTONOMIQ TEST draft ${unique.slice(0, 8)}`;
  const originalText = "Temporary draft test content; this must never be sent.";
  const replacementSubject = `AUTONOMIQ TEST replacement ${unique.slice(0, 8)}`;
  const replacementText = "Replacement content for the isolated draft test; never send.";

  try {
    const { data: sessionData, error: signInError } = await supabase.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    expect(signInError, "Dedicated AUTONOMIQ-TEST account must sign in").toBeNull();
    expect(sessionData.user?.id).toBeTruthy();
    userId = sessionData.user.id;

    const { data: company, error: companyError } = await supabase
      .from("companies").select("id").limit(1).maybeSingle();
    expect(companyError, "The authenticated TEST user must be able to read its company").toBeNull();
    expect(company?.id, "The TEST account needs an existing company; the test will not create or alter one").toBeTruthy();
    companyId = company.id;

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .insert({ company_id: companyId, name: "AUTONOMIQ temporary Resend draft test", email: customerEmail })
      .select("id").single();
    expect(customerError, "A temporary customer row should be created under the TEST company").toBeNull();
    customerId = customer.id;

    const { data: request, error: requestError } = await supabase
      .from("service_requests")
      .insert({
        company_id: companyId,
        customer_id: customerId,
        service_type: "Automated integration test",
        description: "Temporary request used only to validate Resend draft persistence; no email may be sent.",
      })
      .select("id").single();
    expect(requestError, "A temporary service request should be created").toBeNull();
    requestId = request.id;

    const invokeDraft = (subject, text, replaceExisting = false) => supabase.functions.invoke("autonomiq-email", {
      body: { action: "draft", request_id: requestId, subject, text, replace_existing: replaceExisting },
    });

    const { data: created, error: createError } = await invokeDraft(originalSubject, originalText);
    expect(createError, "Deployed autonomiq-email must accept an authenticated draft action").toBeNull();
    expect(created?.success).toBe(true);
    expect(created?.draft).toMatchObject({ status: "draft", created: true });
    const draftId = created.draft.id;
    expect(draftId).toBeTruthy();

    const { data: recovered, error: recoverError } = await invokeDraft("Ignored recovery subject", "Ignored recovery body");
    expect(recoverError, "Second draft action should recover the existing draft").toBeNull();
    expect(recovered?.success).toBe(true);
    expect(recovered?.draft).toMatchObject({ id: draftId, status: "draft", created: false });

    const { data: unchanged, error: unchangedError } = await supabase
      .from("email_outbox")
      .select("id, subject, text_body, status, created_by, company_id, service_request_id, customer_id")
      .eq("id", draftId).single();
    expect(unchangedError, "The authenticated owner must be able to read its draft under RLS").toBeNull();
    expect(unchanged).toMatchObject({
      id: draftId, subject: originalSubject, text_body: originalText, status: "draft",
      created_by: userId, company_id: companyId, service_request_id: requestId, customer_id: customerId,
    });

    const { data: replaced, error: replaceError } = await invokeDraft(replacementSubject, replacementText, true);
    if (replaceError) {
      let responseBody = "unavailable";
      try {
        if (replaceError.context && typeof replaceError.context.clone === "function") {
          responseBody = (await replaceError.context.clone().text()).slice(0, 2_000);
        }
      } catch { responseBody = "response body could not be read"; }
      throw new Error(
        `Explicit draft replacement failed (HTTP ${replaceError.context?.status || "unknown"}): ${responseBody}`,
      );
    }
    expect(replaceError, "Explicit replacement of an existing draft should succeed").toBeNull();
    expect(replaced?.success).toBe(true);
    expect(replaced?.draft).toMatchObject({ id: draftId, status: "draft", created: false });

    const { data: persisted, error: persistedError } = await supabase
      .from("email_outbox").select("id, subject, text_body, status").eq("id", draftId).single();
    expect(persistedError).toBeNull();
    expect(persisted).toMatchObject({
      id: draftId, subject: replacementSubject, text_body: replacementText, status: "draft",
    });

    const { error: directInsertError } = await supabase.from("email_outbox").insert({
      company_id: companyId, service_request_id: requestId, customer_id: customerId,
      subject: "Direct insert must be denied", text_body: "This row must never be created.",
      created_by: userId, status: "draft", purpose: "service_request_reply",
    });
    expect(directInsertError, "Authenticated clients must not bypass the atomic draft RPC").toBeTruthy();

    const { data: rows, error: rowsError } = await supabase
      .from("email_outbox").select("id").eq("service_request_id", requestId);
    expect(rowsError).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(draftId);
  } catch (error) {
    primaryError = error;
  } finally {
    if (requestId) {
      try {
        const { error } = await supabase.from("service_requests").delete().eq("id", requestId);
        expect(error, "Temporary TEST service request must be deleted").toBeNull();
        const { data, error: verifyError } = await supabase.from("service_requests")
          .select("id").eq("id", requestId).maybeSingle();
        expect(verifyError).toBeNull();
        expect(data, "Temporary request must be absent after cleanup").toBeNull();
        const { data: remainingDrafts, error: draftVerifyError } = await supabase.from("email_outbox")
          .select("id").eq("service_request_id", requestId);
        expect(draftVerifyError).toBeNull();
        expect(remainingDrafts, "Deleting the request must cascade-delete its draft").toEqual([]);
      } catch (error) { cleanupErrors.push(error); }
    }
    if (customerId) {
      try {
        const { error } = await supabase.from("customers").delete().eq("id", customerId);
        expect(error, "Temporary TEST customer must be deleted").toBeNull();
        const { data, error: verifyError } = await supabase.from("customers")
          .select("id").eq("id", customerId).maybeSingle();
        expect(verifyError).toBeNull();
        expect(data, "Temporary customer must be absent after cleanup").toBeNull();
      } catch (error) { cleanupErrors.push(error); }
    }
    try {
      const { error } = await supabase.auth.signOut();
      expect(error, "AUTONOMIQ-TEST session must be closed").toBeNull();
    } catch (error) { cleanupErrors.push(error); }
  }

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError([primaryError, ...cleanupErrors], "Resend draft test and cleanup both failed.");
  }
  if (primaryError) throw primaryError;
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, "Resend draft test cleanup failed.");
});
