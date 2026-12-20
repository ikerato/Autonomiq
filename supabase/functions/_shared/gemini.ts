export type GeminiAnalysis = {
  language: "es" | "en" | "fr" | "it" | "de";
  category: string;
  priority: "low" | "medium" | "high";
  summary: string;
  reply: string;
};

export type GeminiParseResult =
  | { ok: true; value: GeminiAnalysis }
  | { ok: false; reason: string; message: string };

const LANGUAGES = ["es", "en", "fr", "it", "de"];
const PRIORITIES = ["low", "medium", "high"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseGeminiAnalysis(payload: unknown): GeminiParseResult {
  if (!isRecord(payload)) return { ok: false, reason: "invalid provider payload", message: "Gemini returned an unreadable response. Please retry." };

  const parts = (payload.candidates as Array<{ content?: { parts?: Array<{ text?: unknown }> } }> | undefined)?.[0]?.content?.parts;
  const rawText = Array.isArray(parts) ? parts.map((part) => typeof part?.text === "string" ? part.text : "").join("").trim() : "";
  if (!rawText) return { ok: false, reason: "empty candidate text", message: "Gemini returned an empty response. Please retry." };

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, reason: "invalid JSON", message: "Gemini returned an unreadable analysis. Please retry." };
  }
  if (!isRecord(parsed)) return { ok: false, reason: "analysis is not an object", message: "Gemini returned an invalid analysis. Please retry." };
  if (typeof parsed.language !== "string" || !LANGUAGES.includes(parsed.language)) return { ok: false, reason: "unsupported language", message: "Gemini returned an invalid language. Please retry." };
  if (typeof parsed.priority !== "string" || !PRIORITIES.includes(parsed.priority)) return { ok: false, reason: "unsupported priority", message: "Gemini returned an invalid priority. Please retry." };
  if (typeof parsed.category !== "string" || !parsed.category.trim()) return { ok: false, reason: "missing category", message: "Gemini returned an incomplete analysis. Please retry." };
  if (typeof parsed.summary !== "string" || !parsed.summary.trim()) return { ok: false, reason: "missing summary", message: "Gemini returned an incomplete analysis. Please retry." };
  if (typeof parsed.reply !== "string" || !parsed.reply.trim()) return { ok: false, reason: "missing reply", message: "Gemini returned an incomplete analysis. Please retry." };

  return {
    ok: true,
    value: {
      language: parsed.language as GeminiAnalysis["language"],
      category: parsed.category.trim().slice(0, 100),
      priority: parsed.priority as GeminiAnalysis["priority"],
      summary: parsed.summary.trim().replace(/\s+/g, " ").slice(0, 200),
      reply: parsed.reply.trim().slice(0, 1500),
    },
  };
}

export function getGeminiProviderError(status: number): { status: number; message: string } {
  return status === 429
    ? { status: 429, message: "Gemini rate limit reached. Please try again later." }
    : { status: 502, message: "Gemini could not analyze this request. Please try again later." };
}
