import { decodeWhatsAppInboundMessage } from "./whatsapp_inbound_message.ts";

type WorkerEvent = {
  event_id: string;
  waba_id: string;
  phone_number_id: string;
  event_type: string;
  provider_message_id: string;
  event_timestamp: string;
  payload_sha256: string;
  key_version: string;
  nonce_base64: string;
  ciphertext_base64: string;
  lease_token: string;
  processing_attempts: number;
};

type RpcResult = { data: unknown; error: unknown };
type AdminClient = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;
};

export type WhatsAppInboundWorkerDependencies = {
  env: (name: string) => string | undefined;
  createAdmin: (url: string, key: string, options: Record<string, unknown>) => AdminClient;
};

const BATCH_SIZE = 10;
const LEASE_SECONDS = 300;

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function isWorkerEvent(value: unknown): value is WorkerEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Record<string, unknown>;
  return typeof event.event_id === "string" &&
    typeof event.waba_id === "string" &&
    typeof event.phone_number_id === "string" &&
    event.event_type === "message.received" &&
    typeof event.provider_message_id === "string" &&
    typeof event.event_timestamp === "string" &&
    typeof event.payload_sha256 === "string" &&
    typeof event.key_version === "string" &&
    typeof event.nonce_base64 === "string" &&
    typeof event.ciphertext_base64 === "string" &&
    typeof event.lease_token === "string" &&
    typeof event.processing_attempts === "number";
}

export function createWhatsAppInboundWorkerHandler(deps: WhatsAppInboundWorkerDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" },
      });
    }

    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const authorization = request.headers.get("authorization") || "";
    const bearer = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!serviceRoleKey || !bearer || !constantTimeEqual(bearer, serviceRoleKey)) {
      return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    if (deps.env("WHATSAPP_INBOUND_PROCESSING_ENABLED") !== "true") {
      return jsonResponse(503, { error: "inbound_processing_disabled" });
    }

    const supabaseUrl = deps.env("SUPABASE_URL");
    const encryptionKey = deps.env("WHATSAPP_EVENT_ENCRYPTION_KEY");
    const keyVersion = deps.env("WHATSAPP_EVENT_ENCRYPTION_KEY_VERSION");
    if (!supabaseUrl || !encryptionKey || !keyVersion) {
      return jsonResponse(503, { error: "inbound_processing_not_configured" });
    }

    let endpoint: URL;
    try {
      endpoint = new URL(supabaseUrl);
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
        return jsonResponse(503, { error: "inbound_processing_not_configured" });
      }
    } catch {
      return jsonResponse(503, { error: "inbound_processing_not_configured" });
    }

    const admin = deps.createAdmin(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const claim = await admin.rpc("claim_whatsapp_inbound_events", {
      p_limit: BATCH_SIZE,
      p_lease_seconds: LEASE_SECONDS,
    });
    if (claim.error || !Array.isArray(claim.data)) {
      return jsonResponse(503, { error: "inbound_queue_unavailable" });
    }

    let processed = 0;
    let needsReview = 0;
    let retryable = 0;
    let deadLetter = 0;
    let invalid = 0;

    for (const candidate of claim.data.slice(0, BATCH_SIZE)) {
      if (!isWorkerEvent(candidate)) {
        invalid++;
        continue;
      }

      const event = candidate;
      const decoded = await decodeWhatsAppInboundMessage({
        eventType: event.event_type,
        providerMessageId: event.provider_message_id,
        eventTimestamp: event.event_timestamp,
        encryptedPayload: {
          algorithm: "A256GCM",
          keyVersion: event.key_version,
          nonceBase64: event.nonce_base64,
          ciphertextBase64: event.ciphertext_base64,
        },
      }, encryptionKey, keyVersion);

      if (!decoded || decoded.wabaId !== event.waba_id ||
          decoded.phoneNumberId !== event.phone_number_id) {
        const failed = await admin.rpc("fail_whatsapp_inbound_event", {
          p_event_id: event.event_id,
          p_lease_token: event.lease_token,
          p_error_code: "invalid_payload",
          p_retryable: false,
        });
        if (failed.error) retryable++;
        else if (failed.data === "dead_letter") deadLetter++;
        else invalid++;
        continue;
      }

      const result = await admin.rpc("process_whatsapp_inbound_message", {
        p_waba_id: decoded.wabaId,
        p_phone_number_id: decoded.phoneNumberId,
        p_provider_message_id: decoded.providerMessageId,
        p_provider_user_id: decoded.providerUserId,
        p_phone_number: decoded.phoneNumber ?? null,
        p_contact_name: decoded.contactName ?? null,
        p_received_at: decoded.receivedAt,
        p_message_kind: decoded.messageKind,
        p_text_body: decoded.textBody ?? null,
        p_requires_manual_review: decoded.requiresManualReview,
        p_review_reason: decoded.reviewReason ?? null,
        p_payload_sha256: event.payload_sha256,
      });

      if (result.error || !result.data || typeof result.data !== "object") {
        const failed = await admin.rpc("fail_whatsapp_inbound_event", {
          p_event_id: event.event_id,
          p_lease_token: event.lease_token,
          p_error_code: "processing_failed",
          p_retryable: true,
        });
        if (failed.error || failed.data === "lease_lost") retryable++;
        else if (failed.data === "dead_letter") deadLetter++;
        else retryable++;
        continue;
      }

      const outcome = result.data as Record<string, unknown>;
      if (outcome.status !== "created" && outcome.status !== "needs_review") {
        const failed = await admin.rpc("fail_whatsapp_inbound_event", {
          p_event_id: event.event_id,
          p_lease_token: event.lease_token,
          p_error_code: "processing_failed",
          p_retryable: false,
        });
        if (failed.error) retryable++;
        else deadLetter++;
        continue;
      }

      const completed = await admin.rpc("complete_whatsapp_inbound_event", {
        p_event_id: event.event_id,
        p_lease_token: event.lease_token,
      });
      if (completed.error || completed.data !== true) {
        // The processing RPC is idempotent. A later lease can safely retry it.
        retryable++;
        continue;
      }

      processed++;
      if (outcome.status === "needs_review") needsReview++;
    }

    return jsonResponse(200, {
      checked: claim.data.length,
      processed,
      needs_review: needsReview,
      retryable,
      dead_letter: deadLetter,
      invalid,
      enabled: true,
    });
  };
}
