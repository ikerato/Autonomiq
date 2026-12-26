const ALGORITHM = "AES-GCM";
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const TAG_BITS = 128;

export type EncryptedWhatsAppMetaCredential = {
  algorithm: "A256GCM";
  keyVersion: string;
  nonceBase64: string;
  ciphertextBase64: string;
};

function decodeBase64(value: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("invalid_credential_encryption_configuration");
  }
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

function encodeBase64(value: Uint8Array): string {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function keyBytes(keyBase64?: string, version?: string): Uint8Array {
  if (!keyBase64 || !version || !/^[A-Za-z0-9._-]{1,32}$/.test(version)) {
    throw new Error("invalid_credential_encryption_configuration");
  }
  const bytes = decodeBase64(keyBase64);
  if (bytes.length !== KEY_BYTES) throw new Error("invalid_credential_encryption_configuration");
  return bytes;
}

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const result = new ArrayBuffer(bytes.length);
  new Uint8Array(result).set(bytes);
  return result;
}

function aad(version: string, wabaId: string, phoneNumberId: string): Uint8Array {
  return new TextEncoder().encode(
    `AUTONOMIQ:WHATSAPP:META_CREDENTIAL:A256GCM:${version}:${wabaId}:${phoneNumberId}`,
  );
}

function validAssetIds(wabaId: string, phoneNumberId: string): boolean {
  return /^\d{5,32}$/.test(wabaId) && /^\d{5,32}$/.test(phoneNumberId);
}

/** Encrypts a Meta business token with a dedicated key, separate from webhook-event encryption. */
export async function encryptWhatsAppMetaCredential(
  accessToken: string,
  wabaId: string,
  phoneNumberId: string,
  keyBase64?: string,
  version?: string,
): Promise<EncryptedWhatsAppMetaCredential> {
  const bytes = keyBytes(keyBase64, version);
  if (!validAssetIds(wabaId, phoneNumberId) || typeof accessToken !== "string" ||
    accessToken.length < 16 || accessToken.length > 8192 || accessToken.trim() !== accessToken) {
    throw new Error("invalid_whatsapp_meta_credential");
  }

  const key = await crypto.subtle.importKey("raw", toBuffer(bytes), { name: ALGORITHM }, false, ["encrypt"]);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const ciphertext = await crypto.subtle.encrypt({
    name: ALGORITHM,
    iv: toBuffer(nonce),
    additionalData: toBuffer(aad(version!, wabaId, phoneNumberId)),
    tagLength: TAG_BITS,
  }, key, toBuffer(new TextEncoder().encode(accessToken)));

  return {
    algorithm: "A256GCM",
    keyVersion: version!,
    nonceBase64: encodeBase64(nonce),
    ciphertextBase64: encodeBase64(new Uint8Array(ciphertext)),
  };
}

/** Decrypts only for the exact key version and Meta account/number identity. */
export async function decryptWhatsAppMetaCredential(
  encrypted: EncryptedWhatsAppMetaCredential,
  wabaId: string,
  phoneNumberId: string,
  keyBase64?: string,
  expectedVersion?: string,
): Promise<string> {
  if (!encrypted || encrypted.algorithm !== "A256GCM" ||
    encrypted.keyVersion !== expectedVersion || !validAssetIds(wabaId, phoneNumberId)) {
    throw new Error("invalid_encrypted_whatsapp_meta_credential");
  }
  const bytes = keyBytes(keyBase64, expectedVersion);
  const nonce = decodeBase64(encrypted.nonceBase64);
  const ciphertext = decodeBase64(encrypted.ciphertextBase64);
  if (nonce.length !== NONCE_BYTES || ciphertext.length < 32 || ciphertext.length > 8208) {
    throw new Error("invalid_encrypted_whatsapp_meta_credential");
  }

  const key = await crypto.subtle.importKey("raw", toBuffer(bytes), { name: ALGORITHM }, false, ["decrypt"]);
  try {
    const plaintext = await crypto.subtle.decrypt({
      name: ALGORITHM,
      iv: toBuffer(nonce),
      additionalData: toBuffer(aad(expectedVersion!, wabaId, phoneNumberId)),
      tagLength: TAG_BITS,
    }, key, toBuffer(ciphertext));
    const token = new TextDecoder("utf-8", { fatal: true }).decode(plaintext);
    if (token.length < 16 || token.length > 8192 || token.trim() !== token) {
      throw new Error("invalid_whatsapp_meta_credential");
    }
    return token;
  } catch {
    throw new Error("whatsapp_meta_credential_decryption_failed");
  }
}
