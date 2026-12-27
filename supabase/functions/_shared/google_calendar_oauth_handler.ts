import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { encryptGoogleCalendarSecret, decryptGoogleCalendarSecret } from "./google_calendar_credential_encryption.ts";
import {
  buildGoogleCalendarAuthorizationRequest,
  exchangeGoogleCalendarAuthorizationCode,
  generateGoogleCalendarOAuthPkce,
} from "./google_calendar_oauth.ts";

type Query = PromiseLike<{ error: any }> & {
  select: (columns: string) => Query;
  eq: (column: string, value: unknown) => Query;
  is: (column: string, value: unknown) => Query;
  gt: (column: string, value: unknown) => Query;
  delete: () => Query;
  insert: (value: Record<string, unknown>) => PromiseLike<{ error: any }>;
  maybeSingle: () => PromiseLike<{ data: any; error: any }>;
};
type Client = {
  auth: { getUser: () => PromiseLike<{ data: { user: any }; error: any }> };
  from: (table: string) => Query;
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
};
export type GoogleCalendarOAuthHandlerDependencies = {
  env: (name: string) => string | undefined;
  createUserClient: (url: string, key: string, authorization: string) => Client;
  createAdmin: (url: string, key: string) => Client;
  fetchGoogle?: typeof fetch;
  now?: () => number;
};
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const STATE = /^[A-Za-z0-9_-]{43}$/;
const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Cache-Control": "no-store" } });

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const declared = Number(request.headers.get("content-length") || "0");
    if (declared > 4096 || !request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 4096) { await reader.cancel(); return null; }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}
async function hashState(state: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}
function safeReturnUrl(value: string | undefined, allowedOrigins: string[]): URL | null {
  try {
    if (!value) return null;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash ||
        !allowedOrigins.includes(url.origin)) return null;
    return url;
  } catch { return null; }
}
function redirectTo(url: URL | null, result: "connected" | "error"): Response {
  if (!url) return new Response("Google Calendar authorization could not be completed.", {
    status: 503, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
  const target = new URL(url.toString());
  target.searchParams.set("google_calendar", result);
  return new Response(null, { status: 303, headers: { Location: target.toString(), "Cache-Control": "no-store" } });
}

export function createGoogleCalendarOAuthHandler(deps: GoogleCalendarOAuthHandlerDependencies) {
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const isCallback = url.pathname.endsWith("/callback");
    const allowedOrigins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const returnUrl = safeReturnUrl(deps.env("APP_OAUTH_RETURN_URL"), allowedOrigins);

    if (isCallback) {
      if (request.method !== "GET") return redirectTo(returnUrl, "error");
      if (deps.env("GOOGLE_CALENDAR_OAUTH_ENABLED") !== "true") return redirectTo(returnUrl, "error");
      const state = url.searchParams.get("state") || "";
      const code = url.searchParams.get("code") || "";
      if (!STATE.test(state) || code.length > 4096 || code.trim() !== code) return redirectTo(returnUrl, "error");

      const supabaseUrl = deps.env("SUPABASE_URL");
      const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
      const encryptionKey = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY");
      const keyVersion = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION");
      const oauthConfig = {
        clientId: deps.env("GOOGLE_CALENDAR_CLIENT_ID") || "",
        clientSecret: deps.env("GOOGLE_CALENDAR_CLIENT_SECRET") || "",
        redirectUri: deps.env("GOOGLE_CALENDAR_REDIRECT_URI") || "",
      };
      if (!supabaseUrl || !serviceKey || !encryptionKey || !keyVersion ||
          !oauthConfig.clientId || !oauthConfig.clientSecret || !oauthConfig.redirectUri) {
        return redirectTo(returnUrl, "error");
      }

      try {
        const admin = deps.createAdmin(supabaseUrl, serviceKey);
        const stateHash = await hashState(state);
        const { data: pending, error: lookupError } = await admin.from("google_calendar_oauth_states")
          .select("owner_id").eq("state_hash", stateHash).is("consumed_at", null)
          .gt("expires_at", new Date(deps.now?.() ?? Date.now()).toISOString()).maybeSingle();
        if (lookupError || !pending || typeof pending.owner_id !== "string" || !UUID.test(pending.owner_id)) {
          return redirectTo(returnUrl, "error");
        }
        const { data: consumed, error: consumeError } = await admin.rpc("consume_google_calendar_oauth_state", {
          p_state_hash: stateHash, p_owner_id: pending.owner_id,
        });
        const stateRow = Array.isArray(consumed) ? consumed[0] : null;
        if (consumeError || !stateRow || stateRow.owner_id !== pending.owner_id ||
            typeof stateRow.company_id !== "string" || !UUID.test(stateRow.company_id)) {
          return redirectTo(returnUrl, "error");
        }
        if (url.searchParams.has("error") || !code) return redirectTo(returnUrl, "error");

        const verifier = await decryptGoogleCalendarSecret({
          algorithm: "A256GCM",
          keyVersion: stateRow.verifier_key_version,
          nonceBase64: stateRow.verifier_nonce_base64,
          ciphertextBase64: stateRow.verifier_ciphertext_base64,
        }, stateRow.company_id, stateRow.owner_id, encryptionKey, keyVersion, "pkce_verifier");

        const token = await exchangeGoogleCalendarAuthorizationCode(
          { code, codeVerifier: verifier }, oauthConfig, deps.fetchGoogle,
        );
        if (!token.ok) return redirectTo(returnUrl, "error");

        const encrypted = await encryptGoogleCalendarSecret(
          token.refreshToken, stateRow.company_id, stateRow.owner_id,
          encryptionKey, keyVersion, "refresh_token",
        );
        const { data: savedCredentialId, error: saveError } = await admin.rpc("store_google_calendar_credential", {
          p_company_id: stateRow.company_id,
          p_owner_id: stateRow.owner_id,
          p_calendar_id: "primary",
          p_key_version: encrypted.keyVersion,
          p_nonce_base64: encrypted.nonceBase64,
          p_ciphertext_base64: encrypted.ciphertextBase64,
          p_scopes: token.scope.split(/\s+/).filter(Boolean),
        });
        return redirectTo(returnUrl, saveError || typeof savedCredentialId !== "string" || !UUID.test(savedCredentialId)
          ? "error" : "connected");
      } catch {
        return redirectTo(returnUrl, "error");
      }
    }

    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) return respond({ error: "Authentication required" }, 401);
    if (deps.env("GOOGLE_CALENDAR_OAUTH_ENABLED") !== "true") return respond({ error: "Google Calendar connection is disabled" }, 403);

    const body = await readBody(request);
    if (!body || typeof body.company_id !== "string" || !UUID.test(body.company_id)) {
      return respond({ error: "Valid company ID is required" }, 400);
    }
    const supabaseUrl = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const encryptionKey = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY");
    const keyVersion = deps.env("GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION");
    const oauthConfig = {
      clientId: deps.env("GOOGLE_CALENDAR_CLIENT_ID") || "",
      redirectUri: deps.env("GOOGLE_CALENDAR_REDIRECT_URI") || "",
    };
    if (!supabaseUrl || !anonKey || !serviceKey || !encryptionKey || !keyVersion ||
        !oauthConfig.clientId || !oauthConfig.redirectUri) return respond({ error: "Google Calendar is not configured" }, 503);

    try {
      const userClient = deps.createUserClient(supabaseUrl, anonKey, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      const ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) return respond({ error: "Invalid session" }, 401);
      const { data: company, error: companyError } = await userClient.from("companies")
        .select("id").eq("id", body.company_id).eq("owner_id", ownerId).maybeSingle();
      if (companyError || !company) return respond({ error: "Company not found or access denied" }, 404);

      const admin = deps.createAdmin(supabaseUrl, serviceKey);
      const { data: rateLimitAllowed, error: rateLimitError } = await admin.rpc(
        "reserve_google_calendar_oauth_start",
        { p_company_id: body.company_id, p_owner_id: ownerId },
      );
      if (rateLimitError) return respond({ error: "Google authorization is temporarily unavailable" }, 503);
      if (rateLimitAllowed !== true) return respond({ error: "Google authorization rate limit reached" }, 429);

      const pkce = generateGoogleCalendarOAuthPkce();
      const authorizationRequest = await buildGoogleCalendarAuthorizationRequest(
        oauthConfig, pkce.state, pkce.codeVerifier,
      );
      if (!authorizationRequest) return respond({ error: "Google OAuth configuration is invalid" }, 503);
      const encryptedVerifier = await encryptGoogleCalendarSecret(
        pkce.codeVerifier, body.company_id, ownerId, encryptionKey, keyVersion, "pkce_verifier",
      );
      const now = deps.now?.() ?? Date.now();
      await admin.from("google_calendar_oauth_states").delete()
        .eq("company_id", body.company_id).is("consumed_at", null);
      const { error: insertError } = await admin.from("google_calendar_oauth_states").insert({
        state_hash: await hashState(pkce.state),
        company_id: body.company_id,
        owner_id: ownerId,
        verifier_key_version: encryptedVerifier.keyVersion,
        verifier_nonce_base64: encryptedVerifier.nonceBase64,
        verifier_ciphertext_base64: encryptedVerifier.ciphertextBase64,
        expires_at: new Date(now + 10 * 60 * 1000).toISOString(),
      });
      if (insertError) return respond({ error: "Google authorization could not be started" }, 409);
      return respond({ authorization_url: authorizationRequest.url });
    } catch {
      return respond({ error: "Google authorization is temporarily unavailable" }, 503);
    }
  };
}
