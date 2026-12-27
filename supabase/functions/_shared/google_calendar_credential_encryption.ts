const ALGORITHM = "AES-GCM";
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BITS = 128;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export type EncryptedGoogleCalendarSecret = {
  algorithm: "A256GCM";
  keyVersion: string;
  nonceBase64: string;
  ciphertextBase64: string;
};

function decodeBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("invalid_google_calendar_encryption_configuration");
  }
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}
function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.length);
  new Uint8Array(result).set(bytes);
  return result;
}
function keyBytes(keyBase64?: string, version?: string): Uint8Array {
  if (!keyBase64 || !version || !/^[A-Za-z0-9._-]{1,32}$/.test(version)) {
    throw new Error("invalid_google_calendar_encryption_configuration");
  }
  const bytes = decodeBase64(keyBase64);
  if (bytes.length !== KEY_BYTES) throw new Error("invalid_google_calendar_encryption_configuration");
  return bytes;
}
function aad(version: string, companyId: string, ownerId: string, purpose: string): Uint8Array {
  if (!UUID.test(companyId) || !UUID.test(ownerId) ||
      !["refresh_token", "pkce_verifier"].includes(purpose)) {
    throw new Error("invalid_google_calendar_secret_scope");
  }
  return new TextEncoder().encode(
    `AUTONOMIQ:GOOGLE_CALENDAR:${purpose}:A256GCM:${version}:${companyId.toLowerCase()}:${ownerId.toLowerCase()}`,
  );
}

/** Encrypts Google secrets with a dedicated key and tenant/purpose-bound authenticated data. */
export async function encryptGoogleCalendarSecret(
  secret: string, companyId: string, ownerId: string, keyBase64?: string,
  version?: string, purpose: "refresh_token" | "pkce_verifier" = "refresh_token",
): Promise<EncryptedGoogleCalendarSecret> {
  const bytes = keyBytes(keyBase64, version);
  aad(version!, companyId, ownerId, purpose);
  if (typeof secret !== "string" || secret.length < 16 || secret.length > 8192 || secret.trim() !== secret) {
    throw new Error("invalid_google_calendar_secret");
  }
  const key = await crypto.subtle.importKey("raw", toBuffer(bytes), { name: ALGORITHM }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const ciphertext = await crypto.subtle.encrypt({
    name: ALGORITHM, iv: toBuffer(nonce), additionalData: toBuffer(aad(version!, companyId, ownerId, purpose)),
    tagLength: TAG_BITS,
  }, key, toBuffer(new TextEncoder().encode(secret)));
  return { algorithm: "A256GCM", keyVersion: version!, nonceBase64: encodeBase64(nonce),
    ciphertextBase64: encodeBase64(new Uint8Array(ciphertext)) };
}

/** Decrypts only for the exact key version, tenant, owner, and secret purpose. */
export async function decryptGoogleCalendarSecret(
  encrypted: EncryptedGoogleCalendarSecret, companyId: string, ownerId: string,
  keyBase64?: string, expectedVersion?: string,
  purpose: "refresh_token" | "pkce_verifier" = "refresh_token",
): Promise<string> {
  if (!encrypted || encrypted.algorithm !== "A256GCM" || encrypted.keyVersion !== expectedVersion) {
    throw new Error("invalid_encrypted_google_calendar_secret");
  }
  const bytes = keyBytes(keyBase64, expectedVersion);
  const additionalData = aad(expectedVersion!, companyId, ownerId, purpose);
  const nonce = decodeBase64(encrypted.nonceBase64);
  const ciphertext = decodeBase64(encrypted.ciphertextBase64);
  if (nonce.length !== NONCE_BYTES || ciphertext.length < 32 || ciphertext.length > 8208) {
    throw new Error("invalid_encrypted_google_calendar_secret");
  }
  const key = await crypto.subtle.importKey("raw", toBuffer(bytes), { name: ALGORITHM }, false, ["decrypt"]);
  try {
    const plaintext = await crypto.subtle.decrypt({ name: ALGORITHM, iv: toBuffer(nonce),
      additionalData: toBuffer(additionalData), tagLength: TAG_BITS }, key, toBuffer(ciphertext));
    const value = new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
    if (value.length < 16 || value.length > 8192 || value.trim() !== value) {
      throw new Error("invalid_google_calendar_secret");
    }
    return value;
  } catch {
    throw new Error("google_calendar_secret_decryption_failed");
  }
}
