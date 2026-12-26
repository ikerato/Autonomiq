import {
  decryptWhatsAppEventPayload,
  encryptWhatsAppEventPayload,
} from "./whatsapp_event_encryption.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function rejects(action: () => Promise<unknown>, message: string): Promise<void> {
  let rejected = false;
  try {
    await action();
  } catch {
    rejected = true;
  }
  assert(rejected, message);
}

const key = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
const otherKey = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)));
const version = "key-v1";
const payload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "123456789012345",
    changes: [{
      field: "messages",
      value: {
        messages: [{ id: "wamid.private", from: "15550002222", text: { body: "Texto privado con acentos: información" } }],
      },
    }],
  }],
};

Deno.test("AES-256-GCM encrypts and decrypts a WhatsApp event payload", async () => {
  const encrypted = await encryptWhatsAppEventPayload(payload, key, version);
  const decrypted = await decryptWhatsAppEventPayload(encrypted, key, version);
  assert(JSON.stringify(decrypted) === JSON.stringify(payload), "round-trip payload mismatch");
  assert(encrypted.algorithm === "A256GCM", "algorithm label mismatch");
  assert(encrypted.keyVersion === version, "key version mismatch");
});

Deno.test("uses a fresh 96-bit nonce for every encryption", async () => {
  const first = await encryptWhatsAppEventPayload(payload, key, version);
  const second = await encryptWhatsAppEventPayload(payload, key, version);
  assert(first.nonceBase64 !== second.nonceBase64, "nonces must be unique");
  assert(atob(first.nonceBase64).length === 12, "nonce must be 12 bytes");
});

Deno.test("ciphertext does not expose message content or phone number", async () => {
  const encrypted = await encryptWhatsAppEventPayload(payload, key, version);
  const serialized = JSON.stringify(encrypted);
  assert(!serialized.includes("Texto privado"), "ciphertext must not expose message text");
  assert(!serialized.includes("15550002222"), "ciphertext must not expose phone number");
});

Deno.test("rejects decryption with a different key", async () => {
  const encrypted = await encryptWhatsAppEventPayload(payload, key, version);
  await rejects(() => decryptWhatsAppEventPayload(encrypted, otherKey, version), "wrong key must fail");
});

Deno.test("rejects modified ciphertext and mismatched key versions", async () => {
  const encrypted = await encryptWhatsAppEventPayload(payload, key, version);
  const bytes = Uint8Array.from(atob(encrypted.ciphertextBase64), (c) => c.charCodeAt(0));
  bytes[0] ^= 1;
  const tampered = { ...encrypted, ciphertextBase64: btoa(String.fromCharCode(...bytes)) };
  await rejects(() => decryptWhatsAppEventPayload(tampered, key, version), "tampered ciphertext must fail");
  await rejects(() => decryptWhatsAppEventPayload(encrypted, key, "key-v2"), "wrong version must fail");
});

Deno.test("fails closed when key material or version is missing or malformed", async () => {
  await rejects(() => encryptWhatsAppEventPayload(payload), "missing key must fail");
  await rejects(() => encryptWhatsAppEventPayload(payload, key, ""), "missing version must fail");
  await rejects(() => encryptWhatsAppEventPayload(payload, "not-base64", version), "malformed base64 must fail");
  await rejects(() => encryptWhatsAppEventPayload(payload, btoa("short"), version), "short key must fail");
});

Deno.test("rejects payloads that cannot be represented as JSON", async () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  await rejects(() => encryptWhatsAppEventPayload(circular, key, version), "circular payload must fail");
  await rejects(() => encryptWhatsAppEventPayload(undefined, key, version), "undefined payload must fail");
});
