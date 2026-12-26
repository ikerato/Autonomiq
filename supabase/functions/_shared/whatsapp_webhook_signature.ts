const MAX_WEBHOOK_BODY_BYTES = 256_000;

/**
 * Verifies Meta's X-Hub-Signature-256 against the exact raw HTTP body.
 * The signature format is "sha256=" followed by a 32-byte hexadecimal HMAC.
 * Fail closed on missing configuration, malformed headers, or oversized bodies.
 */
export async function verifyWhatsAppWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string | undefined,
): Promise<boolean> {
  if (!appSecret?.trim() || !rawBody || !signatureHeader ||
      new TextEncoder().encode(rawBody).byteLength > MAX_WEBHOOK_BODY_BYTES) {
    return false;
  }

  const match = /^sha256=([a-f0-9]{64})$/i.exec(signatureHeader.trim());
  if (!match) return false;

  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(appSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signature = new Uint8Array(
      match[1].match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16)),
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      signature,
      new TextEncoder().encode(rawBody),
    );
  } catch {
    return false;
  }
}
