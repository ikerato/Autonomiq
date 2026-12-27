import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { decryptWhatsAppMetaCredential } from "./whatsapp_meta_credential_encryption.ts";
import { subscribeAndVerifyWhatsAppWaba } from "./whatsapp_meta_waba_subscription.ts";

type Query = {
  select: (columns: string) => Query;
  eq: (column: string, value: unknown) => Query;
  maybeSingle: () => PromiseLike<{ data: any; error: any }>;
  insert: (value: Record<string, unknown>) => PromiseLike<{ error: any }>;
};
type Client = {
  auth: { getUser: () => PromiseLike<{ data: { user: any }; error: any }> };
  from: (table: string) => Query;
};
export type WhatsAppMetaWabaSubscriptionDependencies = {
  env: (name: string) => string | undefined;
  createUserClient: (url: string, key: string, authorization: string) => Client;
  createAdmin: (url: string, key: string) => Client;
  fetchMeta?: typeof fetch;
  now?: () => number;
};

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function json(data: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}

export function createWhatsAppMetaWabaSubscriptionHandler(deps: WhatsAppMetaWabaSubscriptionDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);

    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }
    const url = deps.env("SUPABASE_URL");
    const anon = deps.env("SUPABASE_ANON_KEY");
    const service = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return respond({ error: "Server configuration unavailable" }, 503);

    let userClient: Client;
    let ownerId: string | undefined;
    try {
      userClient = deps.createUserClient(url, anon, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
        return respond({ error: "Invalid session" }, 401);
      }
    } catch {
      return respond({ error: "Authentication unavailable" }, 503);
    }

    let body: Record<string, unknown>;
    try {
      const declaredLength = Number(request.headers.get("content-length") || "0");
      if (declaredLength > 4096 || !request.body) return respond({ error: "Invalid request body" }, 400);
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > 4096) {
            await reader.cancel();
            return respond({ error: "Invalid request body" }, 400);
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return respond({ error: "Invalid request body" }, 400);
      body = parsed;
    } catch {
      return respond({ error: "Invalid request body" }, 400);
    }
    if (body.action !== "subscribe" || body.confirm_subscription !== true ||
      typeof body.company_id !== "string" || !UUID.test(body.company_id) ||
      typeof body.business_number_id !== "string" || !UUID.test(body.business_number_id)) {
      return respond({ error: "Explicit confirmation and valid company/number IDs are required" }, 400);
    }

    // Default-off kill switch: this endpoint cannot call Meta until explicitly enabled in its TEST environment.
    if (deps.env("WHATSAPP_META_WABA_SUBSCRIPTION_ENABLED") !== "true") {
      return respond({ error: "WhatsApp webhook subscription is disabled" }, 403);
    }

    const { data: company, error: companyError } = await userClient.from("companies")
      .select("id").eq("id", body.company_id).eq("owner_id", ownerId).maybeSingle();
    if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);

    const admin = deps.createAdmin(url, service);
    const { data: number, error: numberError } = await admin.from("whatsapp_business_numbers")
      .select("id,company_id,waba_id,phone_number_id,status")
      .eq("id", body.business_number_id).eq("company_id", body.company_id).maybeSingle();
    if (numberError || !number || number.status !== "active" ||
      typeof number.waba_id !== "string" || typeof number.phone_number_id !== "string") {
      return respond({ error: "Active WhatsApp business number not found" }, 404);
    }

    const { data: credential, error: credentialError } = await admin.from("whatsapp_meta_credentials")
      .select("business_number_id,company_id,waba_id,phone_number_id,encryption_algorithm,key_version,nonce_base64,ciphertext_base64,expires_at")
      .eq("business_number_id", body.business_number_id).eq("company_id", body.company_id).maybeSingle();
    if (credentialError || !credential || credential.waba_id !== number.waba_id ||
      credential.phone_number_id !== number.phone_number_id) {
      return respond({ error: "WhatsApp Meta credential not found" }, 409);
    }
    if (credential.expires_at !== null && credential.expires_at !== undefined) {
      const expiresAt = Date.parse(credential.expires_at);
      if (!Number.isFinite(expiresAt) || expiresAt <= (deps.now?.() ?? Date.now())) {
        return respond({ error: "WhatsApp Meta credential has expired or has an invalid expiry" }, 409);
      }
    }

    const key = deps.env("WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY");
    const keyVersion = deps.env("WHATSAPP_META_CREDENTIAL_ENCRYPTION_KEY_VERSION");
    const apiVersion = deps.env("WHATSAPP_META_GRAPH_API_VERSION");
    const appId = deps.env("WHATSAPP_META_APP_ID");
    if (!key || !keyVersion || !apiVersion || !appId) {
      return respond({ error: "WhatsApp Meta subscription is not configured" }, 503);
    }

    let accessToken: string;
    try {
      accessToken = await decryptWhatsAppMetaCredential({
        algorithm: credential.encryption_algorithm,
        keyVersion: credential.key_version,
        nonceBase64: credential.nonce_base64,
        ciphertextBase64: credential.ciphertext_base64,
      }, number.waba_id, number.phone_number_id, key, keyVersion);
    } catch {
      return respond({ error: "WhatsApp Meta credential could not be decrypted" }, 503);
    }

    const auditBase = {
      company_id: body.company_id,
      business_number_id: body.business_number_id,
      actor_id: ownerId,
      waba_id: number.waba_id,
    };
    const { error: auditStartError } = await admin.from("whatsapp_meta_subscription_audit")
      .insert({ ...auditBase, event_type: "subscription_requested", outcome: "pending" });
    if (auditStartError) return respond({ error: "Subscription audit could not be recorded" }, 503);

    const result = await subscribeAndVerifyWhatsAppWaba(
      { wabaId: number.waba_id, accessToken },
      { apiVersion, appId },
      deps.fetchMeta,
    );
    // Drop the plaintext token reference before returning; it is never serialized or logged.
    accessToken = "";
    const { error: auditResultError } = await admin.from("whatsapp_meta_subscription_audit")
      .insert({
        ...auditBase,
        event_type: "subscription_result",
        outcome: result.ok ? "verified" : result.error,
      });
    if (auditResultError) return respond({ error: "Subscription result could not be audited" }, 503);
    if (!result.ok) {
      const status = result.error === "provider_unavailable" ? 502 :
        result.error === "provider_rejected" ? 409 : 502;
      return respond({ error: result.error }, status);
    }
    return respond({ success: true, subscribed: true, verified: true });
  };
}
