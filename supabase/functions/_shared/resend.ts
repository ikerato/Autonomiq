export type ResendEmailInput = {
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  idempotencyKey: string;
  outboxId: string;
};

export type ResendSendResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; outcome: "rejected" | "uncertain" };

/**
 * The delivery gate is deliberately exact: only the literal string "true"
 * enables external email delivery. Missing, false, or malformed values fail closed.
 */
export function isResendSendEnabled(value: string | undefined): boolean {
  return value === "true";
}

type FetchLike = typeof fetch;

export async function sendResendEmail(
  input: ResendEmailInput,
  apiKey: string | undefined,
  fetcher: FetchLike = fetch,
): Promise<ResendSendResult> {
  if (!apiKey?.trim()) {
    return { ok: false, status: 503, error: "Email provider is not configured", outcome: "rejected" };
  }

  if (!input.from.trim() || !input.to.trim() || !input.subject.trim()) {
    return { ok: false, status: 400, error: "Sender, recipient, and subject are required", outcome: "rejected" };
  }
  if ((!input.html || !input.html.trim()) && (!input.text || !input.text.trim())) {
    return { ok: false, status: 400, error: "Email content is required", outcome: "rejected" };
  }
  if (!input.outboxId.trim() || input.outboxId.length > 100) {
    return { ok: false, status: 400, error: "A valid outbox correlation ID is required", outcome: "rejected" };
  }
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 256) {
    return { ok: false, status: 400, error: "A valid idempotency key is required", outcome: "rejected" };
  }

  const payload: Record<string, unknown> = {
    from: input.from,
    to: [input.to],
    subject: input.subject,
    tags: [{ name: "autonomiq_outbox_id", value: input.outboxId }],
  };
  if (input.html?.trim()) payload.html = input.html;
  if (input.text?.trim()) payload.text = input.text;

  let response: Response;
  try {
    response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return { ok: false, status: 502, error: "Email provider is temporarily unavailable", outcome: "uncertain" };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, status: 502, error: "Email provider returned an unreadable response", outcome: "uncertain" };
  }

  if (!response.ok) {
    const status = response.status === 429 ? 429 : response.status >= 500 ? 502 : 400;
    return { ok: false, status, error: "Email provider rejected the request", outcome: response.status >= 500 ? "uncertain" : "rejected" };
  }

  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof (body as Record<string, unknown>).id !== "string" ||
      !(body as Record<string, unknown>).id) {
    return { ok: false, status: 502, error: "Email provider returned an invalid response", outcome: "uncertain" };
  }

  return { ok: true, id: (body as Record<string, string>).id };
}
