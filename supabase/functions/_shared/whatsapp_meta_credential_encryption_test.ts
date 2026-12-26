import {
  decryptWhatsAppMetaCredential,
  encryptWhatsAppMetaCredential,
} from "./whatsapp_meta_credential_encryption.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function rejects(action: () => Promise<unknown>, message: string): Promise<void> {
  let failed = false;
  try { await action(); } catch { failed = true; }
  assert(failed, message);
}

const key = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i + 1)));
const otherKey = btoa(String.fromCharCode(...Array.from({ length: 32 }, (_, i) => 255 - i)));
const token = "test-business-integration-access-token";
const wabaId = "123456789012345";
const phoneNumberId = "98765432109876";
const version = "meta-key-v1";

Deno.test("AES-256-GCM encrypts and decrypts a Meta business credential", async () => {
  const encrypted = await encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, version);
  const decrypted = await decryptWhatsAppMetaCredential(encrypted, wabaId, phoneNumberId, key, version);
  assert(decrypted === token, "credential round-trip mismatch");
  assert(encrypted.algorithm === "A256GCM" && encrypted.keyVersion === version, "metadata mismatch");
  assert(!encrypted.ciphertextBase64.includes(token), "ciphertext must not contain plaintext token");
});

Deno.test("uses a fresh nonce for every credential encryption", async () => {
  const first = await encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, version);
  const second = await encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, version);
  assert(first.nonceBase64 !== second.nonceBase64, "AES-GCM nonce must be fresh");
  assert(atob(first.nonceBase64).length === 12, "nonce must be 96 bits");
});

Deno.test("binds ciphertext to its exact WABA, phone number and key version", async () => {
  const encrypted = await encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, version);
  await rejects(() => decryptWhatsAppMetaCredential(encrypted, "123456789012346", phoneNumberId, key, version), "wrong WABA must fail");
  await rejects(() => decryptWhatsAppMetaCredential(encrypted, wabaId, "98765432109877", key, version), "wrong phone number must fail");
  await rejects(() => decryptWhatsAppMetaCredential(encrypted, wabaId, phoneNumberId, key, "meta-key-v2"), "wrong key version must fail");
});

Deno.test("rejects a wrong key and modified ciphertext", async () => {
  const encrypted = await encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, version);
  await rejects(() => decryptWhatsAppMetaCredential(encrypted, wabaId, phoneNumberId, otherKey, version), "wrong key must fail");
  const bytes = Uint8Array.from(atob(encrypted.ciphertextBase64), character => character.charCodeAt(0));
  bytes[0] ^= 1;
  await rejects(() => decryptWhatsAppMetaCredential({
    ...encrypted,
    ciphertextBase64: btoa(String.fromCharCode(...bytes)),
  }, wabaId, phoneNumberId, key, version), "tampered ciphertext must fail");
});

Deno.test("fails closed for missing keys, malformed versions, IDs and token values", async () => {
  await rejects(() => encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId), "missing key must fail");
  await rejects(() => encryptWhatsAppMetaCredential(token, wabaId, phoneNumberId, key, " "), "bad version must fail");
  await rejects(() => encryptWhatsAppMetaCredential("short", wabaId, phoneNumberId, key, version), "short token must fail");
  await rejects(() => encryptWhatsAppMetaCredential(token, "bad-id", phoneNumberId, key, version), "bad WABA ID must fail");
  await rejects(() => encryptWhatsAppMetaCredential(token, wabaId, "bad-id", key, version), "bad phone ID must fail");
});
