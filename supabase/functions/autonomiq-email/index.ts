import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, parseJsonObject, parseRequiredAllowedOrigins } from "../_shared/security.ts";
import { isResendSendEnabled, sendResendEmail } from "../_shared/resend.ts";

const MAX_CONTENT_LENGTH = 20000;
const allowedOrigins = parseRequiredAllowedOrigins(Deno.env.get("APP_ALLOWED_ORIGINS"));

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req, allowedOrigins);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: corsHeaders });

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !anonKey) return json({ error: "Supabase is not configured" }, 500);

    const authorization = req.headers.get("Authorization");
    if (!authorization) return json({ error: "Authentication required" }, 401);

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) return json({ error: "Invalid session" }, 401);

    const rawBody = await req.text();
    if (rawBody.length > MAX_CONTENT_LENGTH + 1000) return json({ error: "Request is too large" }, 413);
    const parsed = parseJsonObject(rawBody);
    if (!parsed.ok) return json({ error: parsed.error }, 400);

    const action = parsed.value.action;
    if (action === "draft") {
      const requestId = parsed.value.request_id;
      const subject = parsed.value.subject;
      const textBody = parsed.value.text;
      const htmlBody = parsed.value.html;
      const replaceExisting = parsed.value.replace_existing === true;

      if (typeof requestId !== "string" || !requestId.trim() || requestId.length > 100) {
        return json({ error: "A valid request_id is required" }, 400);
      }
      if (typeof subject !== "string" || !subject.trim() || subject.length > 200) {
        return json({ error: "A valid subject is required" }, 400);
      }
      if ((typeof textBody !== "string" || !textBody.trim()) &&
          (typeof htmlBody !== "string" || !htmlBody.trim())) {
        return json({ error: "Email content is required" }, 400);
      }
      if ((typeof textBody === "string" && textBody.length > MAX_CONTENT_LENGTH) ||
          (typeof htmlBody === "string" && htmlBody.length > MAX_CONTENT_LENGTH)) {
        return json({ error: "Email content is too long" }, 400);
      }

      const { data: request, error: requestError } = await supabase
        .from("service_requests")
        .select("id, company_id, customer_id, customer:customers!service_requests_customer_company_fkey(id, email)")
        .eq("id", requestId)
        .single();

      if (requestError || !request) return json({ error: "Request not found or access denied" }, 404);
      const customer = Array.isArray(request.customer) ? request.customer[0] : request.customer;
      if (!customer || typeof customer.email !== "string" || !customer.email.includes("@")) {
        return json({ error: "The linked customer has no valid email address" }, 400);
      }

      const { data: draftRows, error: draftError } = await supabase.rpc(
        "create_or_get_service_request_email_draft",
        {
          p_request_id: request.id,
          p_subject: subject.trim(),
          p_text_body: typeof textBody === "string" && textBody.trim() ? textBody : null,
          p_html_body: typeof htmlBody === "string" && htmlBody.trim() ? htmlBody : null,
          p_replace_existing: replaceExisting,
        },
      );
      const draft = Array.isArray(draftRows) ? draftRows[0] : null;

      if (draftError || !draft) {
        console.error("Could not create or retrieve email draft:", {
          code: draftError?.code || "unknown",
          message: draftError?.message || "unknown",
          details: draftError?.details || null,
          hint: draftError?.hint || null,
        });
        return json({ error: "Could not create or retrieve email draft" }, 500);
      }
      return json({ success: true, draft });
    }

    if (action === "approve_and_send") {
      const emailId = parsed.value.email_id;
      if (typeof emailId !== "string" || !emailId.trim() || emailId.length > 100) {
        return json({ error: "A valid email_id is required" }, 400);
      }

      // External delivery stays disabled unless an owner explicitly enables it in TEST.
      // Missing/false flag must never trigger a provider request or claim the draft.
      if (!isResendSendEnabled(Deno.env.get("RESEND_SEND_ENABLED"))) {
        return json({ error: "Email sending is disabled" }, 503);
      }

      const apiKey = Deno.env.get("RESEND_API_KEY");
      const from = Deno.env.get("RESEND_FROM_EMAIL");
      const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!apiKey || !from) return json({ error: "Email provider is not configured" }, 503);
      if (!serviceRoleKey) return json({ error: "Email delivery finalization is not configured" }, 503);

      // Temporary one-message safety lock for the explicitly authorized TEST check.
      // Only the exact saved draft (recipient + subject + body) may pass this gate.
      // This is intentionally independent of browser-provided recipient fields.
      const { data: candidate, error: candidateError } = await supabase
        .from("email_outbox")
        .select("id, company_id, customer_id, subject, text_body, html_body, status")
        .eq("id", emailId)
        .eq("status", "draft")
        .maybeSingle();

      if (candidateError || !candidate) {
        return json({ error: "Draft unavailable or access denied" }, 409);
      }

      const { data: candidateCustomer, error: candidateCustomerError } = await supabase
        .from("customers")
        .select("email")
        .eq("id", candidate.customer_id)
        .eq("company_id", candidate.company_id)
        .maybeSingle();

      const authorizedTestDraft =
        !candidateCustomerError &&
        candidateCustomer?.email === "autonomiq.contact@gmail.com" &&
        candidate.subject === "Prueba tecnica AUTONOMIQ" &&
        candidate.html_body === null &&
        candidate.text_body === "Este es un único correo de prueba para verificar la integración de Resend con AUTONOMIQ-TEST.";

      if (!authorizedTestDraft) {
        return json({ error: "Only the explicitly authorized AUTONOMIQ-TEST message is permitted" }, 403);
      }

      // The service-role client is used only for the server-side finalization RPC.
      // The actor ID always comes from the verified session above.
      const admin = createClient(supabaseUrl, serviceRoleKey);

      // This RPC must run with the verified user's JWT: its SECURITY DEFINER
      // implementation relies on auth.uid() to enforce company ownership and
      // record the approving actor. Keep service_role for finalization only.
      const { data: claimedRows, error: claimError } = await supabase.rpc(
        "approve_and_claim_email",
        { p_email_id: emailId },
      );
      const claimed = Array.isArray(claimedRows) ? claimedRows[0] : null;
      if (claimError || !claimed) {
        return json({ error: "Draft unavailable, already processed, or customer email invalid" }, 409);
      }

      // Re-check the claimed values immediately before the provider call.
      if (
        claimed.recipient_email !== "autonomiq.contact@gmail.com" ||
        claimed.email_subject !== "Prueba tecnica AUTONOMIQ" ||
        claimed.email_html !== null ||
        claimed.email_text !== "Este es un único correo de prueba para verificar la integración de Resend con AUTONOMIQ-TEST."
      ) {
        await admin.rpc("finalize_email_send", {
          p_actor_id: userData.user.id,
          p_email_id: emailId,
          p_provider_message_id: null,
          p_error: "Blocked by the one-message AUTONOMIQ-TEST safety lock",
          p_outcome: "rejected",
        });
        return json({ error: "The claimed message did not match the authorized TEST message" }, 403);
      }

      const result = await sendResendEmail({
        from,
        to: claimed.recipient_email,
        subject: claimed.email_subject,
        text: claimed.email_text || undefined,
        html: claimed.email_html || undefined,
        idempotencyKey: claimed.idempotency_key,
        outboxId: claimed.email_id,
      }, apiKey);

      if (!result.ok) {
        await admin.rpc("finalize_email_send", {
          p_actor_id: userData.user.id,
          p_email_id: emailId,
          p_provider_message_id: null,
          p_error: result.error,
          p_outcome: result.outcome,
        });
        return json({ error: result.error }, result.status);
      }

      const { data: finalized, error: finalizeError } = await admin.rpc(
        "finalize_email_send",
        {
          p_actor_id: userData.user.id,
          p_email_id: emailId,
          p_provider_message_id: result.id,
          p_error: null,
          p_outcome: "sent",
        },
      );
      if (finalizeError || finalized !== true) {
        // Provider accepted the message, but persistence failed. Do not retry:
        // the provider idempotency key protects a deliberate recovery attempt.
        console.error("Email accepted but outbox finalization failed:", emailId);
        return json({ error: "Email was accepted but its status could not be saved" }, 502);
      }

      // A provider webhook can arrive before this finalization and be held pending.
      // Reconcile it now that the provider message ID and sent state are persisted.
      const { error: reconcileError } = await admin.rpc("reconcile_pending_resend_events", {
        p_email_id: emailId,
      });
      if (reconcileError) {
        // The email is already accepted and marked sent. Never resend because of
        // a reconciliation failure; the webhook's next delivery can retry it.
        console.error("Email sent but pending webhook reconciliation failed:", emailId);
      }

      return json({ success: true, email_id: emailId, status: "sent" });
    }

    return json({ error: "Action must be draft or approve_and_send" }, 400);
  } catch (error) {
    console.error("Unexpected autonomiq-email error:", error instanceof Error ? error.name : "unknown");
    return json({ error: "Internal server error" }, 500);
  }
});
