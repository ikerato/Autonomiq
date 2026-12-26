import { verifyWhatsAppWebhookSignature } from "./whatsapp_webhook_signature.ts";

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
  const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `sha256=${hex}`;
}

Deno.test("accepts a valid Meta HMAC-SHA256 signature for the exact raw body", async () => {
  const body = '{"object":"whatsapp_business_account","entry":[]}';
  const secret = "local-test-app-secret";
  const signature = await signBody(body, secret);
  assert(await verifyWhatsAppWebhookSignature(body, signature, secret), "valid Meta signature should pass");
});

Deno.test("rejects a body modified after signature generation", async () => {
  const body = '{"object":"whatsapp_business_account"}';
  const signature = await signBody(body, "local-test-app-secret");
  assert(!await verifyWhatsAppWebhookSignature(body + " ", signature, "local-test-app-secret"), "modified raw body must fail");
});

Deno.test("rejects a signature created with a different app secret", async () => {
  const body = '{"entry":[]}';
  const signature = await signBody(body, "correct-secret");
  assert(!await verifyWhatsAppWebhookSignature(body, signature, "different-secret"), "wrong app secret must fail");
});

Deno.test("rejects malformed, truncated, or unsupported signature headers", async () => {
  const body = "{}";
  for (const header of ["", "sha1=" + "a".repeat(40), "sha256=abc", "sha256=" + "z".repeat(64), "v1," + "a".repeat(64), "sha256=" + "a".repeat(64) + ",sha256=" + "a".repeat(64)]) {
    assert(!await verifyWhatsAppWebhookSignature(body, header, "local-test-app-secret"), `malformed header should fail: ${header}`);
  }
});

Deno.test("rejects missing secret, missing signature, and empty body", async () => {
  const signature = await signBody("{}", "local-test-app-secret");
  assert(!await verifyWhatsAppWebhookSignature("{}", signature, undefined), "missing app secret must fail");
  assert(!await verifyWhatsAppWebhookSignature("{}", undefined, "local-test-app-secret"), "missing signature must fail");
  assert(!await verifyWhatsAppWebhookSignature("", signature, "local-test-app-secret"), "empty body must fail");
});

Deno.test("rejects oversized raw payload before cryptographic verification", async () => {
  const body = "x".repeat(256_001);
  assert(!await verifyWhatsAppWebhookSignature(body, "sha256=" + "a".repeat(64), "local-test-app-secret"), "oversized body must fail");
});

Deno.test("rejects signatures with invalid hexadecimal bytes", async () => {
  const body = "{}";
  const header = "sha256=" + "g".repeat(64);
  assert(!await verifyWhatsAppWebhookSignature(body, header, "local-test-app-secret"), "invalid hex must fail");
});
