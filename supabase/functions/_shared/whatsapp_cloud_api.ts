export type WhatsAppTemplateInput = {
  to: string;
  templateName: string;
  languageCode: string;
  idempotencyKey: string;
  components?: Record<string, unknown>[];
};

export type WhatsAppCloudConfig = {
  apiVersion: string;
  phoneNumberId: string;
  accessToken?: string;
  sendEnabled?: string;
};

export type WhatsAppSendResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; outcome: "rejected" | "uncertain" };

type FetchLike = typeof fetch;

/**
 * Fail closed: WhatsApp delivery is disabled unless explicitly enabled with
 * the exact literal "true". No caller or environment default may enable it.
 */
export function isWhatsAppSendEnabled(value: string | undefined): boolean {
  return value === "true";
}

export async function sendWhatsAppTemplate(
  input: WhatsAppTemplateInput,
  config: WhatsAppCloudConfig,
  fetcher: FetchLike = fetch,
): Promise<WhatsAppSendResult> {
  if (!isWhatsAppSendEnabled(config.sendEnabled)) {
    return { ok: false, status: 503, error: "WhatsApp sending is disabled", outcome: "rejected" };
  }

  if (!config.accessToken?.trim() || !/^\d{5,30}$/.test(config.phoneNumberId) ||
      !/^v\d+\.\d+$/.test(config.apiVersion)) {
    return { ok: false, status: 503, error: "WhatsApp provider is not configured", outcome: "rejected" };
  }

  if (!/^\d{7,15}$/.test(input.to) ||
      !/^[a-z0-9_]{1,512}$/.test(input.templateName) ||
      !/^[a-z]{2}_[A-Z]{2}$/.test(input.languageCode) ||
      !input.idempotencyKey.trim() || input.idempotencyKey.length > 256) {
    return { ok: false, status: 400, error: "Invalid WhatsApp template request", outcome: "rejected" };
  }

  if (input.components && (
    !Array.isArray(input.components) ||
    input.components.length > 10 ||
    input.components.some((component) => !component || typeof component !== "object" || Array.isArray(component))
  )) {
    return { ok: false, status: 400, error: "Invalid WhatsApp template components", outcome: "rejected" };
  }

  const payload: Record<string, unknown> = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: input.to,
    type: "template",
    template: {
      name: input.templateName,
      language: { code: input.languageCode },
      ...(input.components?.length ? { components: input.components } : {}),
    },
  };

  let response: Response;
  try {
    response = await fetcher(
      `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      },
    );
  } catch {
    return { ok: false, status: 502, error: "WhatsApp provider is temporarily unavailable", outcome: "uncertain" };
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, status: 502, error: "WhatsApp provider returned an unreadable response", outcome: "uncertain" };
  }

  if (!response.ok) {
    const status = response.status === 429 ? 429 : response.status >= 500 ? 502 : 400;
    return {
      ok: false,
      status,
      error: "WhatsApp provider rejected the request",
      outcome: response.status >= 500 ? "uncertain" : "rejected",
    };
  }

  const messages = body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>).messages
    : null;
  const first = Array.isArray(messages) ? messages[0] : null;
  if (!first || typeof first !== "object" || typeof (first as Record<string, unknown>).id !== "string" ||
      !(first as Record<string, unknown>).id) {
    return { ok: false, status: 502, error: "WhatsApp provider returned an invalid response", outcome: "uncertain" };
  }

  return { ok: true, id: (first as Record<string, string>).id };
}
