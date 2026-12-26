import { createWhatsAppWebhookHandler, isWhatsAppWebhookEnvelope } from "./whatsapp_webhook.ts";
import { decryptWhatsAppEventPayload } from "./whatsapp_event_encryption.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function signBody(rawBody: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  return "sha256=" + Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const appSecret = "test-app-secret";
const verifyToken = "test-verify-token";
const encryptionKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
const encryptionKeyVersion = "test-v1";
const validPayload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "123456789012345",
    changes: [{
      field: "messages",
      value: {
        messaging_product: "whatsapp",
        metadata: { display_phone_number: "15550001111", phone_number_id: "987654321098765" },
        contacts: [{ wa_id: "15550002222", profile: { name: "Alex Example" } }],
        messages: [{ id: "wamid.test", from: "15550002222", timestamp: "1798300800", type: "text", text: { body: "hello" } }],
      },
    }],
  }],
};

type Stored = Parameters<NonNullable<Parameters<typeof createWhatsAppWebhookHandler>[0]["storeEvents"]>>[0][number];

function makeHandler(storeEvents?: (events: Stored[]) => Promise<{ stored: number; duplicates: number }>) {
  return createWhatsAppWebhookHandler({
    appSecret, verifyToken, encryptionKey, encryptionKeyVersion, storeEvents,
  });
}

async function signedRequest(payload: unknown) {
  const rawBody = JSON.stringify(payload);
  const signature = await signBody(rawBody, appSecret);
  return new Request("https://local.test/", {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
    body: rawBody,
  });
}

Deno.test("answers Meta GET verification challenge only for matching subscribe token", async () => {
  const handler = makeHandler();
  const ok = await handler(new Request("https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=challenge-123"));
  assert(ok.status === 200 && await ok.text() === "challenge-123", "valid challenge should be echoed exactly");
  const bad = await handler(new Request("https://local.test/?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=secret-value"));
  assert(bad.status === 403 && await bad.text() !== "secret-value", "wrong token must not reveal challenge");
});

Deno.test("rejects wrong mode, missing parameters, and oversized challenge", async () => {
  const handler = makeHandler();
  for (const url of [
    "https://local.test/?hub.mode=unsubscribe&hub.verify_token=test-verify-token&hub.challenge=x",
    "https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token",
    "https://local.test/?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=" + "x".repeat(2049),
  ]) assert((await handler(new Request(url))).status === 403, "invalid challenge request must fail");
});

Deno.test("rejects unsupported methods and non-JSON POST requests", async () => {
  const handler = makeHandler();
  assert((await handler(new Request("https://local.test/", { method: "PUT" }))).status === 405, "PUT must fail");
  assert((await handler(new Request("https://local.test/", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" }))).status === 415, "non-JSON must fail");
});

Deno.test("rejects missing and invalid signatures before parsing payload", async () => {
  const handler = makeHandler();
  const raw = JSON.stringify(validPayload);
  assert((await handler(new Request("https://local.test/", { method: "POST", headers: { "content-type": "application/json" }, body: raw }))).status === 401, "missing signature must fail");
  assert((await handler(new Request("https://local.test/", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + "0".repeat(64) }, body: raw }))).status === 401, "invalid signature must fail");
});

Deno.test("rejects malformed JSON even when raw-body signature is valid", async () => {
  const raw = "{not-json";
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": await signBody(raw, appSecret) }, body: raw,
  }));
  assert(response.status === 400, "malformed JSON must fail");
});

Deno.test("valid signed event is encrypted and persisted before returning HTTP 200", async () => {
  const received: Stored[] = [];
  const handler = makeHandler(async (events) => { received.push(...events); return { stored: events.length, duplicates: 0 }; });
  const response = await handler(await signedRequest(validPayload));
  const body = await response.json();
  assert(response.status === 200 && body.stored === 1, "persisted event should be acknowledged");
  assert(received.length === 1, "one message should be persisted");
  assert(received[0].eventType === "message.received", "event type should be normalized");
  assert(received[0].providerMessageId === "wamid.test", "provider message ID should be retained");
  assert(received[0].encryptedPayload.algorithm === "A256GCM", "payload must be encrypted");
  assert(!received[0].encryptedPayload.ciphertextBase64.includes("hello"), "ciphertext must not expose message text");
  assert(!received[0].encryptedPayload.ciphertextBase64.includes("Alex Example"), "ciphertext must not expose contact profile name");
  const decrypted = await decryptWhatsAppEventPayload(received[0].encryptedPayload, encryptionKey, encryptionKeyVersion);
  assert(typeof decrypted === "object" && decrypted !== null && !Array.isArray(decrypted), "encrypted event should decrypt to an object");
  assert((decrypted as Record<string, unknown>).contact_name === "Alex Example", "matched profile name should be retained only inside ciphertext");
  assert(received[0].payloadSha256.length === 64 && received[0].eventKey.length === 64, "digest and idempotency key should be SHA-256");
});

Deno.test("duplicate deliveries are acknowledged only after the store identifies them", async () => {
  let calls = 0;
  const handler = makeHandler(async (events) => { calls++; return calls === 1 ? { stored: events.length, duplicates: 0 } : { stored: 0, duplicates: events.length }; });
  const first = await handler(await signedRequest(validPayload));
  const second = await handler(await signedRequest(validPayload));
  assert(first.status === 200 && second.status === 200, "both durable first delivery and duplicate should be ACKed");
  assert((await second.json()).duplicates === 1, "duplicate should be counted");
  assert(calls === 2, "store must arbitrate duplicate delivery");
});

Deno.test("persists a multi-event delivery through one atomic batch call", async () => {
  const payload = structuredClone(validPayload);
  const value = payload.entry[0].changes[0].value as Record<string, unknown>;
  value.messages = [
    { id: "wamid.batch-1", from: "15550002222", timestamp: "1798300800", type: "text", text: { body: "one" } },
    { id: "wamid.batch-2", from: "15550002222", timestamp: "1798300801", type: "text", text: { body: "two" } },
  ];
  let calls = 0;
  let received: Stored[] = [];
  const handler = makeHandler(async (events) => {
    calls++;
    received = events;
    return { stored: events.length, duplicates: 0 };
  });
  const response = await handler(await signedRequest(payload));
  const body = await response.json();
  assert(response.status === 200 && body.stored === 2, "both events should be acknowledged together");
  assert(calls === 1 && received.length === 2, "the persistence layer must receive one complete batch");
});

Deno.test("does not acknowledge a partially counted batch result", async () => {
  const payload = structuredClone(validPayload);
  const value = payload.entry[0].changes[0].value as Record<string, unknown>;
  value.messages = [
    { id: "wamid.count-1", from: "15550002222", timestamp: "1798300800", type: "text", text: { body: "one" } },
    { id: "wamid.count-2", from: "15550002222", timestamp: "1798300801", type: "text", text: { body: "two" } },
  ];
  const handler = makeHandler(async () => ({ stored: 1, duplicates: 0 }));
  const response = await handler(await signedRequest(payload));
  assert(response.status === 503, "incomplete persistence result must not be acknowledged");
});

Deno.test("does not acknowledge an unlinked provider account", async () => {
  const handler = makeHandler(async () => { throw new Error("whatsapp_event_account_unlinked"); });
  const response = await handler(await signedRequest(validPayload));
  assert(response.status === 503, "unlinked provider account must not be silently ACKed");
});

Deno.test("does not acknowledge when encryption or durable storage is unavailable", async () => {
  const noKey = createWhatsAppWebhookHandler({ appSecret, verifyToken, storeEvents: async (events) => ({ stored: events.length, duplicates: 0 }) });
  assert((await noKey(await signedRequest(validPayload))).status === 503, "missing encryption key must fail closed");
  const failedStore = makeHandler(async () => { throw new Error("database unavailable"); });
  assert((await failedStore(await signedRequest(validPayload))).status === 503, "storage failure must trigger provider retry");
});

Deno.test("rejects conflicting event identity without acknowledging it", async () => {
  const handler = makeHandler(async () => { throw new Error("whatsapp_event_identity_conflict"); });
  const response = await handler(await signedRequest(validPayload));
  assert(response.status === 409, "identity conflict should not be acknowledged as success");
});

Deno.test("normalizes status events independently from incoming messages", async () => {
  const payload = structuredClone(validPayload);
  const value = payload.entry[0].changes[0].value as Record<string, unknown>;
  delete value.messages;
  value.statuses = [{ id: "wamid.status", status: "delivered", timestamp: "1798300801", recipient_id: "15550002222" }];
  const received: Stored[] = [];
  const response = await makeHandler(async (events) => { received.push(...events); return { stored: events.length, duplicates: 0 }; })(await signedRequest(payload));
  assert(response.status === 200 && received[0].eventType === "message.status.delivered", "delivery status should be stored separately");
});

Deno.test("accepts messages identified by Meta business-scoped user ID without a phone number", async () => {
  const payload = structuredClone(validPayload);
  const message = payload.entry[0].changes[0].value.messages[0] as Record<string, unknown>;
  delete message.from;
  message.from_user_id = "US.13491208655302741918";
  let stored = 0;
  const response = await makeHandler(async (events) => {
    stored = events.length;
    return { stored: events.length, duplicates: 0 };
  })(await signedRequest(payload));
  assert(response.status === 200 && stored === 1, "BSUID-only sender should be accepted and stored encrypted");
});

Deno.test("accepts status events addressed by business-scoped participant ID", async () => {
  const payload = structuredClone(validPayload);
  const value = payload.entry[0].changes[0].value as Record<string, unknown>;
  delete value.messages;
  value.statuses = [{
    id: "wamid.status-bsuid",
    status: "read",
    timestamp: "1798300801",
    recipient_participant_user_id: "US.13491208655302741918",
  }];
  let stored = 0;
  const response = await makeHandler(async (events) => {
    stored = events.length;
    return { stored: events.length, duplicates: 0 };
  })(await signedRequest(payload));
  assert(response.status === 200 && stored === 1, "BSUID status recipient should be accepted");
});

Deno.test("rejects invalid Meta envelope shapes", () => {
  assert(!isWhatsAppWebhookEnvelope(null), "null envelope must fail");
  assert(!isWhatsAppWebhookEnvelope({ object: "wrong", entry: [] }), "wrong object must fail");
  assert(!isWhatsAppWebhookEnvelope({ object: "whatsapp_business_account", entry: [] }), "empty entry must fail");
  assert(!isWhatsAppWebhookEnvelope({ object: "whatsapp_business_account", entry: [{ id: "12345", changes: [{ field: "messages", value: [] }] }] }), "invalid change must fail");
});

Deno.test("accepts only the exact application/json media type", async () => {
  const handler = makeHandler();
  for (const contentType of ["application/jsonp", "text/application/json", "text/plain"]) {
    const response = await handler(new Request("https://local.test/", {
      method: "POST", headers: { "content-type": contentType }, body: "{}",
    }));
    assert(response.status === 415, `media type ${contentType} must be rejected`);
  }
});

Deno.test("rejects more than 1000 events across the whole delivery before any write", async () => {
  let writes = 0;
  const handler = makeHandler(async (events) => { writes += events.length; return { stored: events.length, duplicates: 0 }; });
  const changes = Array.from({ length: 11 }, (_, changeIndex) => ({
    field: "messages",
    value: {
      metadata: { phone_number_id: "987654321098765" },
      messages: Array.from({ length: changeIndex === 10 ? 1 : 100 }, (_, messageIndex) => ({
        id: `wamid.${changeIndex}.${messageIndex}`,
        from: "15550002222",
        timestamp: "1798300800",
        type: "text",
        text: { body: "test" },
      })),
    },
  }));
  const payload = { object: "whatsapp_business_account", entry: [{ id: "123456789012345", changes }] };
  const response = await handler(await signedRequest(payload));
  assert(response.status === 400, "delivery above 1000 events must be rejected");
  assert(writes === 0, "oversized event batch must not partially persist");
});

Deno.test("rejects oversized bodies before signature validation", async () => {
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST", headers: { "content-type": "application/json" }, body: "x".repeat(3_000_001),
  }));
  assert(response.status === 400, "oversized body must fail");
});

Deno.test("does not echo event payload, phone numbers, tokens, or signatures in error responses", async () => {
  const response = await makeHandler()(new Request("https://local.test/", {
    method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=" + "0".repeat(64) },
    body: JSON.stringify(validPayload),
  }));
  const text = await response.text();
  assert(!text.includes("15550002222") && !text.includes(appSecret) && !text.includes(verifyToken) && !text.includes("sha256="), "response must not expose PII or secrets");
});

Deno.test("does not associate a profile name when the provider identity does not match", async () => {
  const payload = structuredClone(validPayload);
  payload.entry[0].changes[0].value.contacts = [
    { wa_id: "15550009999", profile: { name: "Unrelated Contact" } },
  ];
  let received: Stored[] = [];
  const handler = makeHandler(async (events) => {
    received = events;
    return { stored: events.length, duplicates: 0 };
  });
  const response = await handler(await signedRequest(payload));
  assert(response.status === 200 && received.length === 1, "valid message should still be persisted");
  const decrypted = await decryptWhatsAppEventPayload(received[0].encryptedPayload, encryptionKey, encryptionKeyVersion);
  assert(typeof decrypted === "object" && decrypted !== null && !Array.isArray(decrypted), "stored event should decrypt");
  assert(!("contact_name" in decrypted), "unmatched contact name must not be attached to the message");
});
