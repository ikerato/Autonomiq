import { createWhatsAppInboundWorkerHandler } from "./whatsapp_inbound_worker.ts";

const serviceKey = "test-service-role-secret";
const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const keyVersion = "test-v1";
const timestamp = "1798300800";
const receivedAt = new Date(Number(timestamp) * 1000).toISOString();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fixtureEvent(encryptedPayload: { nonceBase64: string; ciphertextBase64: string }) {
  return {
    event_id: "00000000-0000-4000-8000-000000000001",
    waba_id: "123456789012345",
    phone_number_id: "987654321098765",
    event_type: "message.received",
    provider_message_id: "wamid.worker-test",
    event_timestamp: receivedAt,
    payload_sha256: "a".repeat(64),
    key_version: keyVersion,
    nonce_base64: encryptedPayload.nonceBase64,
    ciphertext_base64: encryptedPayload.ciphertextBase64,
    lease_token: "00000000-0000-4000-8000-000000000002",
    processing_attempts: 1,
  };
}

function dependencies(options: {
  enabled?: string;
  claimData?: unknown;
  claimError?: unknown;
  processData?: unknown;
  processError?: unknown;
  completeData?: unknown;
  completeError?: unknown;
  failData?: unknown;
  failError?: unknown;
} = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const env = (name: string) => ({
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    WHATSAPP_INBOUND_PROCESSING_ENABLED: options.enabled ?? "true",
    SUPABASE_URL: "https://test-project.supabase.co",
    WHATSAPP_EVENT_ENCRYPTION_KEY: key,
    WHATSAPP_EVENT_ENCRYPTION_KEY_VERSION: keyVersion,
  } as Record<string, string>)[name];
  return {
    calls,
    handler: createWhatsAppInboundWorkerHandler({
      env,
      createAdmin: () => ({
        rpc: async (name, args) => {
          calls.push({ name, args });
          if (name === "claim_whatsapp_inbound_events") {
            return { data: options.claimData ?? [], error: options.claimError ?? null };
          }
          if (name === "process_whatsapp_inbound_message") {
            return { data: options.processData ?? { status: "created" }, error: options.processError ?? null };
          }
          if (name === "complete_whatsapp_inbound_event") {
            return { data: options.completeData ?? true, error: options.completeError ?? null };
          }
          if (name === "fail_whatsapp_inbound_event") {
            return { data: options.failData ?? "pending", error: options.failError ?? null };
          }
          return { data: null, error: new Error("unexpected_rpc") };
        },
      }),
    }),
  };
}

async function encryptedFixture() {
  const { encryptWhatsAppEventPayload } = await import("./whatsapp_event_encryption.ts");
  return await encryptWhatsAppEventPayload({
    waba_id: "123456789012345",
    phone_number_id: "987654321098765",
    field: "messages",
    event: {
      id: "wamid.worker-test",
      from: "15550002222",
      timestamp,
      type: "text",
      text: { body: "Necesito presupuesto." },
    },
  }, key, keyVersion);
}

Deno.test("worker rejects unauthenticated requests before reading the queue", async () => {
  const deps = dependencies();
  const response = await deps.handler(new Request("https://worker.test", { method: "POST" }));
  assert(response.status === 401, "unauthenticated call must be rejected");
  assert(deps.calls.length === 0, "unauthenticated call must not access the queue");
});

Deno.test("worker is disabled unless the exact true flag is configured", async () => {
  const deps = dependencies({ enabled: "TRUE" });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  assert(response.status === 503, "non-exact flag must remain disabled");
  assert(deps.calls.length === 0, "disabled worker must not claim events");
});

Deno.test("worker rejects non-POST methods", async () => {
  const deps = dependencies();
  const response = await deps.handler(new Request("https://worker.test", { method: "GET" }));
  assert(response.status === 405, "GET must not run the worker");
});

Deno.test("worker decrypts, processes and completes a valid inbound event", async () => {
  const encrypted = await encryptedFixture();
  const deps = dependencies({ claimData: [fixtureEvent(encrypted)] });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  const body = await response.json();
  assert(response.status === 200 && body.processed === 1, "valid event should complete");
  assert(deps.calls.map((call) => call.name).join(",") ===
    "claim_whatsapp_inbound_events,process_whatsapp_inbound_message,complete_whatsapp_inbound_event",
    "worker must claim, process, and complete in order");
  const args = deps.calls[1].args;
  assert(args.p_text_body === "Necesito presupuesto.", "decoded text should reach the processor");
  assert(args.p_payload_sha256 === "a".repeat(64), "original ledger digest should be bound to the processing call");
  assert(!("ciphertext_base64" in args) && !("textBody" in body), "response must not expose payload content");
});

Deno.test("worker sends unsupported media to manual review and completes the event", async () => {
  const { encryptWhatsAppEventPayload } = await import("./whatsapp_event_encryption.ts");
  const encrypted = await encryptWhatsAppEventPayload({
    waba_id: "123456789012345",
    phone_number_id: "987654321098765",
    field: "messages",
    event: { id: "wamid.worker-test", from: "15550002222", timestamp, type: "image", image: { id: "media" } },
  }, key, keyVersion);
  const deps = dependencies({
    claimData: [fixtureEvent(encrypted.ciphertextBase64)],
    processData: { status: "needs_review", review_reason: "unsupported_message_type" },
  });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  const body = await response.json();
  assert(response.status === 200 && body.needs_review === 1, "media should be counted as review");
  assert(deps.calls.some((call) => call.name === "complete_whatsapp_inbound_event"), "review outcome should be acknowledged");
});

Deno.test("worker marks invalid ciphertext as permanent failure without retrying its content", async () => {
  const deps = dependencies({ claimData: [fixtureEvent({ nonceBase64: "AAAAAAAAAAAAAAAA", ciphertextBase64: "invalid-ciphertext" })] });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  const body = await response.json();
  const failCall = deps.calls.find((call) => call.name === "fail_whatsapp_inbound_event");
  assert(response.status === 200 && body.dead_letter === 1, "invalid ciphertext should be quarantined");
  assert(failCall?.args.p_error_code === "invalid_payload" && failCall.args.p_retryable === false,
    "invalid ciphertext must not retry forever");
});

Deno.test("worker releases transient processing failures for safe retry", async () => {
  const encrypted = await encryptedFixture();
  const deps = dependencies({
    claimData: [fixtureEvent(encrypted.ciphertextBase64)],
    processError: new Error("database unavailable"),
    failData: "pending",
  });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  const body = await response.json();
  const failCall = deps.calls.find((call) => call.name === "fail_whatsapp_inbound_event");
  assert(response.status === 200 && body.retryable === 1, "transient failures should be retried");
  assert(failCall?.args.p_error_code === "processing_failed" && failCall.args.p_retryable === true,
    "transient failure should release the lease for retry");
});

Deno.test("worker returns a generic unavailable response when the queue RPC fails", async () => {
  const deps = dependencies({ claimError: new Error("private database detail") });
  const response = await deps.handler(new Request("https://worker.test", {
    method: "POST", headers: { authorization: `Bearer ${serviceKey}` },
  }));
  const body = await response.text();
  assert(response.status === 503 && body.includes("inbound_queue_unavailable"), "queue error should be generic");
  assert(!body.includes("private database detail"), "database details must not be exposed");
});
