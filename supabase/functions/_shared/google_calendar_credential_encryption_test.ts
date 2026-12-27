import { decryptGoogleCalendarSecret, encryptGoogleCalendarSecret } from "./google_calendar_credential_encryption.ts";
function assert(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(message); }
const company = "11111111-1111-4111-8111-111111111111";
const owner = "22222222-2222-4222-8222-222222222222";
const otherOwner = "33333333-3333-4333-8333-333333333333";
const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
Deno.test("Google Calendar secrets encrypt and decrypt with tenant-bound AAD", async () => {
  const encrypted = await encryptGoogleCalendarSecret("test-refresh-token-value", company, owner, key, "v1");
  assert(encrypted.algorithm === "A256GCM" && encrypted.keyVersion === "v1", "expected AES-GCM envelope");
  const clear = await decryptGoogleCalendarSecret(encrypted, company, owner, key, "v1");
  assert(clear === "test-refresh-token-value", "secret should round-trip");
  let wrongOwnerRejected = false;
  try { await decryptGoogleCalendarSecret(encrypted, company, otherOwner, key, "v1"); } catch { wrongOwnerRejected = true; }
  assert(wrongOwnerRejected, "ciphertext must not decrypt for another owner");
});
Deno.test("Google Calendar secret purpose and key version are cryptographically bound", async () => {
  const encrypted = await encryptGoogleCalendarSecret("test-pkce-verifier-value", company, owner, key, "v2", "pkce_verifier");
  let purposeRejected = false, versionRejected = false;
  try { await decryptGoogleCalendarSecret(encrypted, company, owner, key, "v2", "refresh_token"); } catch { purposeRejected = true; }
  try { await decryptGoogleCalendarSecret(encrypted, company, owner, key, "v1", "pkce_verifier"); } catch { versionRejected = true; }
  assert(purposeRejected && versionRejected, "wrong purpose/version must fail closed");
});
Deno.test("Google Calendar encryption rejects malformed keys and secret scopes", async () => {
  let badKey = false, badScope = false;
  try { await encryptGoogleCalendarSecret("test-refresh-token-value", company, owner, "bad", "v1"); } catch { badKey = true; }
  try { await encryptGoogleCalendarSecret("test-refresh-token-value", "not-a-uuid", owner, key, "v1"); } catch { badScope = true; }
  assert(badKey && badScope, "invalid key and tenant identifiers must fail closed");
});
