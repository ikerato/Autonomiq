import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseResendEmailEvent } from "../_shared/resend_webhook.ts";
import { verifyResendWebhookSignature } from "../_shared/resend_webhook_signature.ts";

const MAX_BODY_BYTES = 256_000;

async function readLimitedBody(request: Request): Promise<string | null> {
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > MAX_BODY_BYTES) return null;
  if (!request.body) return null;

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  if (!(req.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return new Response("Unsupported media type", { status: 415 });
  }

  const rawBody = await readLimitedBody(req);
  if (rawBody === null || !rawBody.trim()) {
    return new Response("Invalid or oversized request body", { status: 400 });
  }

  const signatureHeaders = {
    "svix-id": req.headers.get("svix-id") || "",
    "svix-timestamp": req.headers.get("svix-timestamp") || "",
    "svix-signature": req.headers.get("svix-signature") || "",
  };
  if (!verifyResendWebhookSignature(
    rawBody,
    signatureHeaders,
    Deno.env.get("RESEND_WEBHOOK_SECRET"),
  )) {
    return new Response("Invalid webhook signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const parsed = parseResendEmailEvent(payload);
  if (!parsed.ok) {
    return new Response("Unsupported or invalid email event", { status: 400 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Resend webhook server configuration is incomplete");
    return new Response("Webhook temporarily unavailable", { status: 503 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const event = parsed.event;
  const { data: outcome, error } = await admin.rpc("record_resend_webhook_event", {
    p_svix_id: signatureHeaders["svix-id"],
    p_event_type: event.type,
    p_provider_email_id: event.emailId,
    p_body_sha256: await sha256Hex(rawBody),
    p_outbox_id: event.outboxId,
    p_recipient_email: event.recipient,
    p_event_created_at: event.created_at,
  });

  if (error) {
    // A reused Svix ID with a different body is a security conflict, not a retry.
    if (error.code === "23505") return new Response("Conflicting webhook delivery", { status: 409 });
    console.error("Could not persist Resend webhook event:", error.code || "unknown");
    return new Response("Webhook processing temporarily unavailable", { status: 503 });
  }

  // Also reconcile on duplicate delivery: the original event may have arrived
  // while the outbox was still in 'sending' and therefore remained pending.
  const { error: reconcileError } = await admin.rpc("reconcile_pending_resend_events", {
    p_email_id: event.outboxId,
  });
  if (reconcileError) {
    console.error("Could not reconcile pending Resend events:", reconcileError.code || "unknown");
    return new Response("Webhook reconciliation temporarily unavailable", { status: 503 });
  }

  return Response.json({ received: true, outcome });
});
