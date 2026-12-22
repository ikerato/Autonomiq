import { Webhook } from "npm:svix@2.11.2";

export type SvixHeaders = {
  "svix-id": string;
  "svix-timestamp": string;
  "svix-signature": string;
};

/**
 * Verifies the exact raw request body and Svix headers before JSON parsing.
 * The official Svix SDK enforces its timestamp tolerance (five minutes by default).
 */
export function verifyResendWebhookSignature(
  rawBody: string,
  headers: SvixHeaders,
  secret: string | undefined,
): boolean {
  if (!secret?.trim() || !rawBody || rawBody.length > 256_000) return false;
  if (!headers["svix-id"]?.trim() ||
      !headers["svix-timestamp"]?.trim() ||
      !headers["svix-signature"]?.trim()) return false;

  try {
    const webhook = new Webhook(secret);
    webhook.verify(rawBody, headers);
    return true;
  } catch {
    return false;
  }
}
