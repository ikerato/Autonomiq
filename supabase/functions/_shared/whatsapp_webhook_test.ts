import { createWhatsAppWebhookHandler, isWhatsAppWebhookEnvelope } from "./whatsapp_webhook.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function signBody(rawBody: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)),
  );
  return "sha256=" + Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const appSecret = "test-app-secret";
const verifyToken = "test-verify-token";
const validPayload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "123456789012345",
    changes: [{
      field: "messages",
      value: {
        messaging_product: "whatsapp",
        metadata: { display_phone_number: "15550001111", phone_number_id: "123456789012345" },
        messages: [{ id: "wamid.test", from: "15550002222", type: "text", text: { body: "hello" } }],
      },
    }],
  }],
};

function makeHandler() {
  return createWhatsAppWebhookHandler({ appSecret, verifyToken });
}

Deno.test("answers Meta GET verification challenge only for matching subscribe token", async () => {
  const handler = makeHandler();
  const ok = await handler(new Request(
    "https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=challenge-123",
  ));
  assert(ok.status === 200 && await ok.text() === "challenge-123", "valid challenge should be echoed exactly");

  const bad = await handler(new Request(
    "https://local.test/?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=secret-value",
  ));
  assert(bad.status === 403, "wrong verify token must be forbidden");
  assert(await bad.text() !== "secret-value", "challenge must not leak on failed verification");
});

Deno.test("rejects wrong mode, missing parameters, and oversized challenge", async () => {
  const handler = makeHandler();
  for (const url of [
    "https://local.test/?hub.mode=unsubscribe&hub.verify_token=test-verify-token&hub.challenge=x",
    "https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token",
    "https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=" + "x".repeat(2049),
  ]) {
    assert((await handler(new Request(url))).status === 403, "invalid challenge request must be rejected");
  }
});

Deno.test("rejects unsupported methods and non-JSON POST requests", async () => {
  const handler = makeHandler();
  assert((await handler(new Request("https://local.test/", { method: "PUT" }))).status === 405, "PUT must fail");
  assert((await handler(new Request("https://local.test/", {
    method: "POST", headers: { "content-type": "text/plain" }, body: "{}",
  }))).status === 415, "non-JSON POST must fail");
});

Deno.test("rejects missing and invalid signatures before parsing payload", async () => {
  const handler = makeHandler();
  const rawBody = JSON.stringify(validPayload);
  const missing = await handler(new Request("https://local.test/", {
    method: "POST", headers: { "content-type": "application/json" }, body: rawBody,
  }));
  assert(missing.status === 401, "missing signature must fail");

  const invalid = await handler(new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + "0".repeat(64) },
    body: rawBody,
  }));
  assert(invalid.status === 401, "invalid signature must fail");
});

Deno.test("rejects malformed JSON even when its raw-body signature is valid", async () => {
  const rawBody = "{not-json";
  const signature = await signBody(rawBody, appSecret);
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
    body: rawBody,
  }));
  assert(response.status === 400, "signed malformed JSON must fail parsing");
});

Deno.test("valid signed Meta envelope is checked but not acknowledged before durable storage exists", async () => {
  const rawBody = JSON.stringify(validPayload);
  const signature = await signBody(rawBody, appSecret);
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
    body: rawBody,
  }));
  assert(response.status === 503, "valid event must not be ACKed before durable persistence exists");
  assert((await response.json()).error === "webhook_persistence_not_ready", "response should be generic");
});

Deno.test("rejects invalid Meta envelope shapes", () => {
  assert(!isWhatsAppWebhookEnvelope(null), "null envelope must fail");
  assert(!isWhatsAppWebhookEnvelope({ object: "wrong", entry: [] }), "wrong object must fail");
  assert(!isWhatsAppWebhookEnvelope({ object: "whatsapp_business_account", entry: [] }), "empty entry must fail");
  assert(!isWhatsAppWebhookEnvelope({
    object: "whatsapp_business_account",
    entry: [{ id: "12345", changes: [{ field: "messages", value: [] }] }],
  }), "invalid change value must fail");
});

Deno.test("rejects oversized bodies before signature validation", async () => {
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "x".repeat(256_001),
  }));
  assert(response.status === 400, "oversized body must fail");
});

Deno.test("does not echo event payload, phone numbers, tokens, or signatures in error responses", async () => {
  const rawBody = JSON.stringify(validPayload);
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + "0".repeat(64) },
    body: rawBody,
  }));
  const responseText = await response.text();
  assert(!responseText.includes("15550002222"), "response must not expose sender number");
  assert(!responseText.includes(appSecret) && !responseText.includes(verifyToken), "response must not expose secrets");
  assert(!responseText.includes("sha256="), "response must not expose signature");
});
