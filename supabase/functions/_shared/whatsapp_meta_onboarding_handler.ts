import { buildCorsHeaders, parseJsonObject, parseRequiredAllowedOrigins } from "./security.ts";
import { encryptWhatsAppMetaCredential } from "./whatsapp_meta_credential_encryption.ts";
import { exchangeAndVerifyWhatsAppEmbeddedSignup } from "./whatsapp_meta_onboarding.ts";

type Query = {
  select: (columns: string) => Query;
  eq: (column: string, value: unknown) => Query;
  maybeSingle: () => PromiseLike<{ data: any; error: any }>;
  insert: (value: Record<string, unknown>) => PromiseLike<{ error: any }>;
};
type Client = {
  auth: { getUser: () => PromiseLike<{ data: { user: any }; error: any }> };
  from: (table: string) => Query;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
};
export type WhatsAppMetaOnboardingHandlerDependencies = {
  env: (name: string) => string | undefined;
  createUserClient: (url: string, key: string, authorization: string) => Client;
  createAdmin: (url: string, key: string) => Client;
  fetchMeta?: typeof fetch;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
const STATE_HEX = /^[0-9a-f]{64}$/;
const MAX_BODY_BYTES = 8_192;
const STATE_TTL_MS = 10 * 60 * 1000;

function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (declared > MAX_BODY_BYTES || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let raw: string;
  try {
    raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  const parsed = parseJsonObject(raw);
  return parsed.ok ? parsed.value : null;
}

function randomState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashState(state: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createWhatsAppMetaOnboardingHandler(deps: WhatsAppMetaOnboardingHandlerDependencies) {
  return async (request: Request): Promise<Response> => {
    const allowedOrigins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, allowedOrigins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);

    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);

    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }

    const supabaseUrl = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceRoleKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return respond({ error: "Server configuration unavailable" }, 503);
    }

    const userClient = deps.createUserClient(supabaseUrl, anonKey, authorization);
    const { data: userData, error: userError } = await userClient.auth.getUser();
    const ownerId = userData.user?.id;
    if (userError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
      return respond({ error: "Invalid session" }, 401);
    }

    const body = await readBody(request);
    if (!body) return respond({ error: "Invalid request body" }, 400);

    const action = body.action;
    if (action !== "start" && action !== "complete") {
      return respond({ error: "Unsupported onboarding action" }, 400);
    }

    const admin = deps.createAdmin(supabaseUrl, serviceRoleKey);

    if (action === "start") {
      const companyId = body.company_id;
      if (typeof companyId !== "string" || !UUID.test(companyId)) {
        return respond({ error: "A valid company_id is required" }, 400);
      }
      const { data: company, error: companyError } = await userClient
        .from("companies").select("id").eq("id", companyId).eq("owner_id", ownerId).maybeSingle();
      if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);

      const state = randomState();
      const stateHash = await hashState(state);
      const expiresAt = new Date(Date.now() + STATE_TTL_MS).toISOString();
      const { error: insertError } = await admin.from("whatsapp_meta_signup_states").insert({
        state_hash: stateHash,
        company_id: companyId,
        owner_id: ownerId,
        expires_at: expiresAt,
      });
      if (insertError) return respond({ error: "Could not initialize secure Meta authorization" }, 503);
      return respond({ success: true, state, expires_at: expiresAt });
    }

    const state = body.state;
    const code = body.code;
    const wabaId = body.waba_id;
    const phoneNumberId = body.phone_number_id;
    if (typeof state !== "string" || !STATE_HEX.test(state) ||
        typeof code !== "string" || code.length < 8 || code.length > 4096 ||
        code.trim() !== code ||
        typeof wabaId !== "string" || !/^\d{5,32}$/.test(wabaId) ||
        typeof phoneNumberId !== "string" || !/^\d{5,32}$/.test(phoneNumberId)) {
      return respond({ error: "Invalid Meta authorization response" }, 400);
    }

    let stateHash: string;
    try {
      stateHash = await hashState(state);
    } catch {
      return respond({ error: "Authorization state could not be verified" }, 503);
    }
    const { data: consumed, error: consumeError } = await admin.rpc("consume_whatsapp_meta_signup_state", {
      p_state_hash: stateHash,
      p_owner_id: ownerId,
    });
    const stateRecord = Array.isArray(consumed) ? consumed[0] : consumed;
    if (consumeError || !stateRecord || typeof stateRecord.company_id !== "string" ||
        stateRecord.owner_id !== ownerId || !UUID.test(stateRecord.company_id)) {
      return respond({ error: "Meta authorization state is invalid, expired, or already used" }, 409);
    }

    const companyId = stateRecord.company_id;
    const { data: company, error: companyError } = await userClient
      .from("companies").select("id").eq("id", companyId).eq("owner_id", ownerId).maybeSingle();
    if (companyError || !company) return respond({ error: "Company access could not be verified" }, 403);

    const metaConfig = {
      apiVersion: deps.env("WHATSAPP_META_GRAPH_API_VERSION") || "",
      appId: deps.env("WHATSAPP_META_APP_ID") || "",
      appSecret: deps.env("WHATSAPP_META_APP_SECRET"),
    };
    const encryptionKey = deps.env("WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY");
    const encryptionVersion = deps.env("WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY_VERSION");
    if (!metaConfig.apiVersion || !metaConfig.appId || !metaConfig.appSecret ||
        !encryptionKey || !encryptionVersion) {
      return respond({ error: "Meta onboarding is not configured" }, 503);
    }

    const verified = await exchangeAndVerifyWhatsAppEmbeddedSignup(
      { code, wabaId, phoneNumberId }, metaConfig, deps.fetchMeta,
    );
    if (!verified.ok) {
      const status = verified.error === "provider_unavailable" ? 502 : 400;
      return respond({ error: verified.error }, status);
    }

    let encrypted;
    try {
      encrypted = await encryptWhatsAppMetaCredential(
        verified.credential.accessToken,
        verified.credential.wabaId,
        verified.credential.phoneNumberId,
        encryptionKey,
        encryptionVersion,
      );
    } catch {
      return respond({ error: "Meta credential could not be secured" }, 503);
    }

    const { data: connectedNumberId, error: saveError } = await admin.rpc(
      "connect_whatsapp_business_number_with_credential",
      {
        p_company_id: companyId,
        p_waba_id: verified.credential.wabaId,
        p_phone_number_id: verified.credential.phoneNumberId,
        p_key_version: encrypted.keyVersion,
        p_nonce_base64: encrypted.nonceBase64,
        p_ciphertext_base64: encrypted.ciphertextBase64,
        p_expires_at: null,
      },
    );
    if (saveError || typeof connectedNumberId !== "string" || !UUID.test(connectedNumberId)) {
      return respond({ error: "Verified Meta number could not be connected safely" }, 409);
    }

    return respond({ success: true, connected: true, business_number_id: connectedNumberId });
  };
}
