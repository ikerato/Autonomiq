export type ParsedBody =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string };

export function parseJsonObject(raw: string): ParsedBody {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Request body must contain valid JSON" };
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  return { ok: true, value: value as Record<string, unknown> };
}

export function validateRequestId(body: Record<string, unknown>):
  | { ok: true; value: string }
  | { ok: false; error: string } {
  const requestId = body.request_id;
  if (typeof requestId !== "string" || !requestId.trim() || requestId.length > 100) {
    return { ok: false, error: "A valid request_id is required" };
  }
  return { ok: true, value: requestId };
}

export function parseAllowedOrigins(configured: string | undefined): string[] {
  return (configured || "http://localhost:8005")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function buildCorsHeaders(req: Request, allowedOrigins: string[]): Record<string, string> {
  const origin = req.headers.get("Origin");
  const headers: Record<string, string> = {
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  return headers;
}


/** Email delivery must not inherit the localhost fallback used by local AI development. */
export function parseRequiredAllowedOrigins(configured: string | undefined): string[] {
  return (configured || "").split(",").map((origin) => origin.trim()).filter(Boolean);
}
