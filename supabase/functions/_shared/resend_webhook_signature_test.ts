import { verifyResendWebhookSignature } from "./resend_webhook_signature.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function signedRequest(rawBody: string, timestamp = Math.floor(Date.now() / 1000)) {
  const secretBytes = crypto.getRandomValues(new Uint8Array(32));
  const secret = `whsec_${base64(secretBytes)}`;
  const id = "msg_autonomiq_test_001";
  const timestampText = String(timestamp);
  const key = await crypto.subtle.importKey("raw", secretBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = new TextEncoder().encode(`${id}.${timestampText}.${rawBody}`);
  const signature = base64(new Uint8Array(await crypto.subtle.sign("HMAC", key, signed)));
  return {
    secret,
    headers: {
      "svix-id": id,
      "svix-timestamp": timestampText,
      "svix-signature": `v1,${signature}`,
    },
  };
}

Deno.test("accepts a valid signature over the exact raw body", async () => {
  const body = '{"type":"email.sent","data":{"email_id":"email_1"}}';
  const signed = await signedRequest(body);
  assert(verifyResendWebhookSignature(body, signed.headers, signed.secret), "valid signature should pass");
});

Deno.test("rejects a body changed after signing", async () => {
  const signed = await signedRequest('{"type":"email.sent"}');
  assert(!verifyResendWebhookSignature('{"type":"email.sent"} ', signed.headers, signed.secret), "modified raw body must fail");
});

Deno.test("rejects invalid signatures and missing secrets", async () => {
  const signed = await signedRequest("{}");
  assert(!verifyResendWebhookSignature("{}", { ...signed.headers, "svix-signature": "v1,invalid" }, signed.secret), "invalid signature must fail");
  assert(!verifyResendWebhookSignature("{}", signed.headers, undefined), "missing secret must fail closed");
});

Deno.test("rejects timestamps outside Svix default tolerance", async () => {
  const stale = await signedRequest("{}", Math.floor(Date.now() / 1000) - 600);
  assert(!verifyResendWebhookSignature("{}", stale.headers, stale.secret), "stale signed request must fail");
  const future = await signedRequest("{}", Math.floor(Date.now() / 1000) + 600);
  assert(!verifyResendWebhookSignature("{}", future.headers, future.secret), "future signed request must fail");
});

Deno.test("rejects missing headers and oversized payloads before verification", async () => {
  const signed = await signedRequest("{}");
  assert(!verifyResendWebhookSignature("{}", { ...signed.headers, "svix-id": "" }, signed.secret), "missing ID must fail");
  assert(!verifyResendWebhookSignature("x".repeat(256_001), signed.headers, signed.secret), "oversized payload must fail");
});
