export type ResendEmailInput = {
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  idempotencyKey: string;
};

export type ResendSendResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string };

type FetchLike = typeof fetch;

export async function sendResendEmail(
  input: ResendEmailInput,
  apiKey: string | undefined,
  fetcher: FetchLike = fetch,
): Promise<ResendSendResult> {
  if (!apiKey?.trim()) {
    return { ok: false, status: 503, error: "Email provider is not configured" };
  }

  if (!input.from.trim() || !input.to.trim() || !input.subject.trim()) {
    return { ok: false, status: 400, error: "Sender, recipient, and subject are required" };
  }
  if ((!input.html || !input.html.trim()) && (!input.text || !input.text.trim())) {
    return { ok: false, status: 400, error: "Email content is required" };
  }
  if (!input.idempotencyKey.trim() || input.idempotencyKey.length > 256) {
    return { ok: false, status: 400, error: "A valid idempotency key is required" };
  }

  const payload: Record<string, unknown> = {
    from: input.from,
    to: [input.to],
    subject: input.subject,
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
    return { ok: false, status: 502, error: "Email provider is temporarily unavailable" };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, status: 502, error: "Email provider returned an unreadable response" };
  }

  if (!response.ok) {
    const status = response.status === 429 ? 429 : response.status >= 500 ? 502 : 400;
    return { ok: false, status, error: "Email provider rejected the request" };
  }

  if (!body || typeof body !== "object" || Array.isArray(body) ||
      typeof (body as Record<string, unknown>).id !== "string" ||
      !(body as Record<string, unknown>).id) {
    return { ok: false, status: 502, error: "Email provider returned an invalid response" };
  }

  return { ok: true, id: (body as Record<string, string>).id };
}
