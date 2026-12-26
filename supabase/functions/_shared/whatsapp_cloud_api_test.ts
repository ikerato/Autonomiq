import {
  isWhatsAppSendEnabled,
  sendWhatsAppTemplate,
  type WhatsAppTemplateInput,
} from "./whatsapp_cloud_api.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const validInput: WhatsAppTemplateInput = {
  to: "34600111222",
  templateName: "service_request_update",
  languageCode: "es_ES",
  idempotencyKey: "whatsapp/request-1/approval-1",
};

const validConfig = {
  apiVersion: "v27.0",
  phoneNumberId: "123456789012345",
  accessToken: "test-access-token",
  sendEnabled: "true",
};

Deno.test("WhatsApp delivery gate is disabled unless the value is exactly true", () => {
  for (const value of [undefined, "", "false", "TRUE", " true", "true "]) {
    assert(!isWhatsAppSendEnabled(value), `delivery must remain disabled for ${String(value)}`);
  }
  assert(isWhatsAppSendEnabled("true"), "only explicit true should enable the gate");
});

Deno.test("does not call Meta when delivery is disabled", async () => {
  let called = false;
  const result = await sendWhatsAppTemplate(validInput, { ...validConfig, sendEnabled: undefined }, async () => {
    called = true;
    return new Response("{}");
  });
  assert(!result.ok && result.status === 503 && result.outcome === "rejected", "disabled delivery should fail closed");
  assert(!called, "Meta must not be called while delivery is disabled");
});

Deno.test("rejects missing credentials and malformed destination before network access", async () => {
  let called = false;
  const missing = await sendWhatsAppTemplate(validInput, { ...validConfig, accessToken: undefined }, async () => {
    called = true;
    return new Response("{}");
  });
  assert(!missing.ok && missing.status === 503, "missing token should be a configuration error");
  const invalid = await sendWhatsAppTemplate({ ...validInput, to: "+34 600 111 222" }, validConfig, async () => {
    called = true;
    return new Response("{}");
  });
  assert(!invalid.ok && invalid.status === 400, "destination must be normalized before provider call");
  assert(!called, "invalid requests must not reach Meta");
});

Deno.test("sends a template using the configured Graph API version and bearer token", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const result = await sendWhatsAppTemplate({
    ...validInput,
    components: [{ type: "body", parameters: [{ type: "text", text: "Solicitud recibida" }] }],
  }, validConfig, async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ messaging_product: "whatsapp", messages: [{ id: "wamid.test123" }] }), { status: 200 });
  });
  assert(result.ok && result.id === "wamid.test123", "provider message ID should be returned");
  assert(capturedUrl === "https://graph.facebook.com/v27.0/123456789012345/messages", "Graph API URL mismatch");
  const headers = new Headers(capturedInit?.headers);
  assert(headers.get("Authorization") === "Bearer test-access-token", "bearer token missing");
  const payload = JSON.parse(String(capturedInit?.body));
  assert(payload.messaging_product === "whatsapp" && payload.to === validInput.to, "recipient envelope mismatch");
  assert(payload.template.name === validInput.templateName, "template name mismatch");
  assert(payload.template.language.code === validInput.languageCode, "template language mismatch");
  assert(payload.template.components[0].type === "body", "template components mismatch");
});

Deno.test("maps rate limits and provider failures without leaking response bodies", async () => {
  const rateLimited = await sendWhatsAppTemplate(validInput, validConfig, async () =>
    new Response(JSON.stringify({ error: { message: "private account detail" } }), { status: 429 }));
  assert(!rateLimited.ok && rateLimited.status === 429 && rateLimited.outcome === "rejected", "rate limit should be a definitive rejection");
  assert(!rateLimited.error.includes("private account detail"), "provider response must not leak");
  const providerFailure = await sendWhatsAppTemplate(validInput, validConfig, async () =>
    new Response("unavailable", { status: 503 }));
  assert(!providerFailure.ok && providerFailure.status === 502 && providerFailure.outcome === "uncertain", "provider 5xx has an uncertain outcome");
});

Deno.test("handles network errors and malformed successful responses as uncertain", async () => {
  const network = await sendWhatsAppTemplate(validInput, validConfig, async () => {
    throw new Error("private network detail");
  });
  assert(!network.ok && network.status === 502 && network.outcome === "uncertain", "network failure must be uncertain");
  const malformed = await sendWhatsAppTemplate(validInput, validConfig, async () =>
    new Response(JSON.stringify({ messages: [] }), { status: 200 }));
  assert(!malformed.ok && malformed.status === 502 && malformed.outcome === "uncertain", "missing provider ID must be uncertain");
});

Deno.test("rejects invalid Graph API versions and idempotency keys before network access", async () => {
  let called = false;
  const badVersion = await sendWhatsAppTemplate(validInput, { ...validConfig, apiVersion: "latest" }, async () => {
    called = true;
    return new Response("{}");
  });
  const badKey = await sendWhatsAppTemplate({ ...validInput, idempotencyKey: " ".repeat(2) }, validConfig, async () => {
    called = true;
    return new Response("{}");
  });
  assert(!badVersion.ok && badVersion.status === 503, "Graph API version must be explicit");
  assert(!badKey.ok && badKey.status === 400, "idempotency key is required");
  assert(!called, "invalid configuration and input must not reach Meta");
});
