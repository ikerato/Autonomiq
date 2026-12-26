const ALGORITHM = "AES-GCM";
const KEY_LENGTH_BYTES = 32;
const NONCE_LENGTH_BYTES = 12;
const TAG_LENGTH_BITS = 128;

export type EncryptedWhatsAppPayload = {
  algorithm: "A256GCM";
  keyVersion: string;
  nonceBase64: string;
  ciphertextBase64: string;
};

function decodeBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("invalid_encryption_configuration");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function validateKeyConfiguration(keyBase64?: string, keyVersion?: string): Uint8Array {
  if (!keyBase64 || !keyVersion || !/^[A-Za-z0-9._-]{1,32}$/.test(keyVersion)) {
    throw new Error("invalid_encryption_configuration");
  }
  const keyBytes = decodeBase64(keyBase64);
  if (keyBytes.byteLength !== KEY_LENGTH_BYTES) {
    throw new Error("invalid_encryption_configuration");
  }
  return keyBytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function importAesKey(keyBytes: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  return await crypto.subtle.importKey("raw", toArrayBuffer(keyBytes), { name: ALGORITHM }, false, usages);
}

function additionalData(keyVersion: string): Uint8Array {
  return new TextEncoder().encode(`AUTONOMIQ:WHATSAPP:EVENT:A256GCM:${keyVersion}`);
}

/**
 * Encrypts one event payload with AES-256-GCM. The key must be a base64-encoded
 * 32-byte random key provided by the Edge Function environment, never by SQL
 * or a browser. Each call generates a fresh 96-bit nonce.
 */
export async function encryptWhatsAppEventPayload(
  payload: unknown,
  keyBase64?: string,
  keyVersion?: string,
): Promise<EncryptedWhatsAppPayload> {
  const keyBytes = validateKeyConfiguration(keyBase64, keyVersion);
  let plaintext: string | undefined;
  try {
    plaintext = JSON.stringify(payload);
  } catch {
    throw new Error("invalid_event_payload");
  }
  if (plaintext === undefined) throw new Error("invalid_event_payload");

  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LENGTH_BYTES));
  const key = await importAesKey(keyBytes, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({
    name: ALGORITHM,
    iv: toArrayBuffer(nonce),
    additionalData: toArrayBuffer(additionalData(keyVersion!)),
    tagLength: TAG_LENGTH_BITS,
  }, key, toArrayBuffer(new TextEncoder().encode(plaintext)));

  return {
    algorithm: "A256GCM",
    keyVersion: keyVersion!,
    nonceBase64: encodeBase64(nonce),
    ciphertextBase64: encodeBase64(new Uint8Array(encrypted)),
  };
}

/** Decrypts only when the stored key version matches the supplied key version. */
export async function decryptWhatsAppEventPayload(
  encrypted: EncryptedWhatsAppPayload,
  keyBase64?: string,
  expectedKeyVersion?: string,
): Promise<unknown> {
  if (!encrypted || encrypted.algorithm !== "A256GCM" ||
      !encrypted.keyVersion || encrypted.keyVersion !== expectedKeyVersion) {
    throw new Error("invalid_encrypted_event");
  }
  const keyBytes = validateKeyConfiguration(keyBase64, expectedKeyVersion);
  const nonce = decodeBase64(encrypted.nonceBase64);
  const ciphertext = decodeBase64(encrypted.ciphertextBase64);
  if (nonce.byteLength !== NONCE_LENGTH_BYTES || ciphertext.byteLength < 16) {
    throw new Error("invalid_encrypted_event");
  }

  const key = await importAesKey(keyBytes, ["decrypt"]);
  try {
    const plaintext = await crypto.subtle.decrypt({
      name: ALGORITHM,
      iv: toArrayBuffer(nonce),
      additionalData: toArrayBuffer(additionalData(expectedKeyVersion!)),
      tagLength: TAG_LENGTH_BITS,
    }, key, toArrayBuffer(ciphertext));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext));
  } catch {
    throw new Error("event_decryption_failed");
  }
}
