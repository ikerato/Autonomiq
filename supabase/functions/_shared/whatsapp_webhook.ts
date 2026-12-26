import { verifyWhatsAppWebhookSignature } from "./whatsapp_webhook_signature.ts";

const MAX_BODY_BYTES = 256_000;

type WebhookConfig = {
  appSecret?: string;
  verifyToken?: string;
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function constantTimeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** Reads the request stream once and enforces the byte limit even without Content-Length. */
async function readLimitedBody(request: Request): Promise<string | null> {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > MAX_BODY_BYTES)) {
    return null;
  }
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

/** Validate the outer Meta WhatsApp Business webhook envelope without retaining PII. */
export function isWhatsAppWebhookEnvelope(value: unknown): boolean {
  if (!isRecord(value) || value.object !== "whatsapp_business_account") return false;
  if (!Array.isArray(value.entry) || value.entry.length < 1 || value.entry.length > 100) return false;

  return value.entry.every((entry) => {
    if (!isRecord(entry) || typeof entry.id !== "string" || !/^\d{5,40}$/.test(entry.id)) return false;
    if (!Array.isArray(entry.changes) || entry.changes.length < 1 || entry.changes.length > 100) return false;
    return entry.changes.every((change) =>
      isRecord(change) &&
      typeof change.field === "string" &&
      /^[a-z_]{1,80}$/.test(change.field) &&
      isRecord(change.value)
    );
  });
}

/**
 * Builds a Meta callback handler. A verified POST deliberately returns 503 until
 * durable event storage is supplied, so Meta retries instead of us acknowledging
 * and silently discarding a real event.
 */
export function createWhatsAppWebhookHandler(config: WebhookConfig) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      if (
        mode !== "subscribe" ||
        !config.verifyToken?.trim() ||
        !token ||
        !challenge ||
        challenge.length > 2048 ||
        !constantTimeEqual(token, config.verifyToken)
      ) {
        return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
      }
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    if (request.method !== "POST") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, POST", "Cache-Control": "no-store" },
      });
    }

    if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return jsonResponse(415, { error: "unsupported_media_type" });
    }

    const rawBody = await readLimitedBody(request);
    if (rawBody === null || !rawBody.trim()) {
      return jsonResponse(400, { error: "invalid_or_oversized_body" });
    }

    if (!await verifyWhatsAppWebhookSignature(
      rawBody,
      request.headers.get("x-hub-signature-256"),
      config.appSecret,
    )) {
      return jsonResponse(401, { error: "invalid_signature" });
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return jsonResponse(400, { error: "invalid_json" });
    }

    if (!isWhatsAppWebhookEnvelope(payload)) {
      return jsonResponse(400, { error: "invalid_event_envelope" });
    }

    // Do not ACK until a deduplicated, durable event ledger is implemented.
    return jsonResponse(503, { error: "webhook_persistence_not_ready" });
  };
}
