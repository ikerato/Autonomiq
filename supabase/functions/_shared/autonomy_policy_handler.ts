import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { verifyGitHubActionsOidcToken } from "./github_actions_oidc_verifier.ts";

type Query = PromiseLike<{ data: any; error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  is(column: string, value: null): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type AdminClient = {
  from(table: string): Query;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: any }>;
};
type UserClient = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
};
export type AutonomyPolicyDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): UserClient;
  createAdmin(url: string, key: string): AdminClient;
  now?: () => number;
  crypto?: Crypto;
  fetchImpl?: typeof fetch;
};
const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const REPOSITORY_ID = "1503359773";
const REPOSITORY_OWNER_ID = "371124626";
const OIDC_AUDIENCE = "autonomiq-development-agent";
const OIDC_WORKFLOW_REF = "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test";
const MAX_POLICY_MS = 30 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const POLICY_FIELDS = [
  "version", "policyId", "repository", "branch", "sourceCommitSha", "ownerSubject",
  "issuedAt", "expiresAt", "maxTasksPerRun", "maxFilesPerTask",
  "maxChangedLines", "maxRetries", "allowedPathPrefixes", "allowedOperations",
] as const;
const PATH_PREFIXES = ["docs/", "tests/", "scripts/development-agent/"];
const OPERATIONS = ["isolated_patch", "run_tests", "generate_report"];
function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function sign(payload: string, keyText: string, cryptoImpl: Crypto) {
  const key = await cryptoImpl.subtle.importKey("raw", new TextEncoder().encode(keyText),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await cryptoImpl.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
}
async function sha256(payload: string, cryptoImpl: Crypto) {
  return hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(payload))));
}
function orderedPayload(policy: Record<string, unknown>) {
  return JSON.stringify(Object.fromEntries(POLICY_FIELDS.map((field) => [field, policy[field]])));
}
function policyRecord(policy: Record<string, unknown>) {
  return JSON.stringify({ ...Object.fromEntries(POLICY_FIELDS.map((field) => [field, policy[field]])), signature: policy.signature });
}
function requestBodyValid(value: unknown): value is Record<string, any> & { action: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (record.action === "attest") {
    return keys.length === 2 && keys.includes("action") && keys.includes("token") &&
      typeof record.token === "string" && record.token.length > 0 && record.token.length <= 16 * 1024;
  }
  if (record.action === "issue") {
    return keys.length === 2 && keys.includes("action") && keys.includes("commitSha") &&
      typeof record.commitSha === "string" && /^[a-f0-9]{40}$/.test(record.commitSha);
  }
  return keys.length === 1 && keys[0] === "action" &&
    ["status", "revoke", "verify"].includes(String(record.action));
}
async function readJson(request: Request) {
  if (!request.body) return null;
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > 20 * 1024) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 20 * 1024) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
  } catch { return null; }
  finally { reader.releaseLock(); }
  try {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch { return null; }
}
export async function verifyStoredPolicy(
  activePolicy: any,
  ownerId: string,
  signingKey: string,
  cryptoImpl: Crypto,
  now: number,
) {
  if (!activePolicy || activePolicy.status !== "active" || activePolicy.revoked_at !== null ||
      activePolicy.owner_user_id !== ownerId || typeof activePolicy.policy_id !== "string") {
    return { verified: false, policyId: null, expiresAt: null };
  }
  const storedPolicy = activePolicy.policy_payload;
  if (!storedPolicy || typeof storedPolicy !== "object" || Array.isArray(storedPolicy)) {
    return { verified: false, policyId: null, expiresAt: null };
  }
  const expiresAt = Date.parse(String(activePolicy.expires_at ?? ""));
  const issuedAt = Date.parse(String(activePolicy.issued_at ?? ""));
  const storedIssuedAt = Number(storedPolicy.issuedAt);
  const storedExpiresAt = Number(storedPolicy.expiresAt);
  const policyId = activePolicy.policy_id;
  const recordHash = await sha256(policyRecord(storedPolicy), cryptoImpl);
  const expectedSignature = await sign(orderedPayload(storedPolicy), signingKey, cryptoImpl);
  const signatureMatches = typeof storedPolicy.signature === "string" &&
    storedPolicy.signature.length === 64 && storedPolicy.signature === expectedSignature;
  const policyShapeValid =
    POLICY_FIELDS.every((field) => Object.prototype.hasOwnProperty.call(storedPolicy, field)) &&
    Object.keys(storedPolicy).length === POLICY_FIELDS.length + 1 &&
    storedPolicy.version === 1 && storedPolicy.policyId === policyId &&
    storedPolicy.ownerSubject === ownerId &&
    storedPolicy.repository === REPOSITORY && storedPolicy.branch === BRANCH &&
    typeof storedPolicy.sourceCommitSha === "string" && /^[a-f0-9]{40}$/.test(storedPolicy.sourceCommitSha) &&
    storedPolicy.maxTasksPerRun === 1 && storedPolicy.maxFilesPerTask === 1 &&
    storedPolicy.maxChangedLines === 40 && storedPolicy.maxRetries === 1 &&
    JSON.stringify(storedPolicy.allowedPathPrefixes) === JSON.stringify(PATH_PREFIXES) &&
    JSON.stringify(storedPolicy.allowedOperations) === JSON.stringify(OPERATIONS) &&
    Number.isSafeInteger(storedIssuedAt) && Number.isSafeInteger(storedExpiresAt) &&
    storedIssuedAt <= now && storedExpiresAt > now &&
    storedExpiresAt - storedIssuedAt <= MAX_POLICY_MS &&
    Number.isFinite(issuedAt) && Number.isFinite(expiresAt) &&
    Math.abs(issuedAt - storedIssuedAt) < 1000 &&
    Math.abs(expiresAt - storedExpiresAt) < 1000;
  if (!policyShapeValid || recordHash !== activePolicy.policy_sha256 || !signatureMatches) {
    return { verified: false, policyId: null, expiresAt: null };
  }
  return { verified: true, policyId, expiresAt: activePolicy.expires_at };
}
export function createAutonomyPolicyHandler(deps: AutonomyPolicyDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (origins.length === 0) return respond({ error: "Allowed origins are not configured" }, 503);
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    if (deps.env("PLATFORM_AUTONOMY_POLICY_ENABLED") !== "true") {
      return respond({ error: "Autonomy policy management is disabled" }, 503);
    }
    const body = await readJson(request);
    if (!requestBodyValid(body)) return respond({ error: "Invalid autonomy policy request" }, 400);
    const url = deps.env("SUPABASE_URL");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const signingKey = deps.env("PLATFORM_AUTONOMY_POLICY_SIGNING_KEY");
    if (!url || !serviceKey || !signingKey || new TextEncoder().encode(signingKey).length < 32) {
      return respond({ error: "Autonomy policy service is not configured" }, 503);
    }
    try {
      const admin = deps.createAdmin(url, serviceKey);
      const cryptoImpl = deps.crypto ?? crypto;
      const now = (deps.now ?? Date.now)();
      if (!Number.isSafeInteger(now) || now < 0) return respond({ error: "Policy clock unavailable" }, 503);

      if (body.action === "attest") {
        if (deps.env("PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED") !== "true") {
          return respond({ error: "Runner identity attestation is disabled" }, 503);
        }
        const identityResult = await verifyGitHubActionsOidcToken(body.token, {
          audience: OIDC_AUDIENCE,
          repository: REPOSITORY,
          repositoryId: REPOSITORY_ID,
          repositoryOwnerId: REPOSITORY_OWNER_ID,
          ref: "refs/heads/feature/auth-recovery-test",
          workflowRef: OIDC_WORKFLOW_REF,
        }, { fetchImpl: deps.fetchImpl, now: deps.now, cryptoImpl });
        if (!identityResult.verified || !identityResult.identity) {
          return respond({
            success: true, attested: false, reason: identityResult.reason ?? "oidc_identity_invalid",
            executionAllowed: false, sideEffectsPerformed: false,
          }, 401);
        }
        const { data: activePolicy, error: policyError } = await admin.from("platform_autonomy_policies")
          .select("policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at, status, revoked_at")
          .eq("status", "active").maybeSingle();
        if (policyError) return respond({ error: "Autonomy policy verification unavailable" }, 503);
        const ownerId = activePolicy?.owner_user_id;
        if (typeof ownerId !== "string" || !UUID.test(ownerId)) {
          return respond({ success: true, attested: false, reason: "active_policy_not_found",
            executionAllowed: false, sideEffectsPerformed: false }, 409);
        }
        const { data: membership, error: membershipError } = await admin.from("platform_memberships")
          .select("user_id").eq("user_id", ownerId).eq("role", "platform_owner")
          .eq("status", "active").is("revoked_at", null).maybeSingle();
        if (membershipError || !membership) {
          return respond({ success: true, attested: false, reason: "platform_owner_membership_inactive",
            executionAllowed: false, sideEffectsPerformed: false }, 403);
        }
        const policyCheck = await verifyStoredPolicy(activePolicy, ownerId, signingKey, cryptoImpl, now);
        if (!policyCheck.verified) {
          return respond({ success: true, attested: false, reason: "active_policy_integrity_check_failed",
            executionAllowed: false, sideEffectsPerformed: false }, 409);
        }
        const identity = identityResult.identity;
        if (activePolicy.policy_payload?.sourceCommitSha !== identity.sha) {
          return respond({ success: true, attested: false, reason: "oidc_commit_not_owner_approved",
            executionAllowed: false, sideEffectsPerformed: false }, 409);
        }
        const { data, error } = await admin.rpc("record_platform_autonomy_runner_attestation", {
          p_policy_id: policyCheck.policyId,
          p_owner_user_id: ownerId,
          p_jti: identity.jti,
          p_audience: identity.audience,
          p_repository: identity.repository,
          p_repository_id: identity.repositoryId,
          p_repository_owner: identity.repositoryOwner,
          p_repository_owner_id: identity.repositoryOwnerId,
          p_repository_visibility: identity.repositoryVisibility,
          p_ref: identity.ref,
          p_commit_sha: identity.sha,
          p_workflow_ref: identity.workflowRef,
          p_workflow_sha: identity.sha,
          p_event_name: identity.eventName,
          p_runner_environment: identity.runnerEnvironment,
          p_run_id: identity.runId,
          p_run_attempt: Number(identity.runAttempt),
          p_token_issued_at: new Date(identity.issuedAt * 1000).toISOString(),
          p_token_expires_at: new Date(identity.expiresAt * 1000).toISOString(),
        });
        if (error || data !== true) {
          return respond({ success: true, attested: false, reason: "oidc_replay_or_policy_rejected",
            executionAllowed: false, sideEffectsPerformed: false }, 409);
        }
        return respond({
          success: true, attested: true, policyId: policyCheck.policyId,
          identity: {
            repository: identity.repository, branch: BRANCH, commitSha: identity.sha,
            workflowRef: identity.workflowRef, runId: identity.runId, runAttempt: identity.runAttempt,
          },
          replayChecked: true, executionAllowed: false, sideEffectsPerformed: false,
          nextGate: "isolated_writer_workspace_not_enabled",
        }, 201);
      }

      const authorization = request.headers.get("Authorization");
      if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
        return respond({ error: "Authentication required" }, 401);
      }
      const anonKey = deps.env("SUPABASE_ANON_KEY");
      if (!anonKey) return respond({ error: "Autonomy policy service is not configured" }, 503);
      const userClient = deps.createUserClient(url, anonKey, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      const ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
        return respond({ error: "Invalid session" }, 401);
      }
      const { data: membership, error: membershipError } = await admin.from("platform_memberships")
        .select("user_id").eq("user_id", ownerId).eq("role", "platform_owner")
        .eq("status", "active").is("revoked_at", null).maybeSingle();
      if (membershipError || !membership) return respond({ error: "Platform owner access denied" }, 403);

      if (body.action === "issue") {
        const nonce = new Uint8Array(16);
        cryptoImpl.getRandomValues(nonce);
        const policy: Record<string, unknown> = {
          version: 1,
          policyId: "AUP-" + hex(nonce).toUpperCase(),
          repository: REPOSITORY,
          branch: BRANCH,
          sourceCommitSha: body.commitSha,
          ownerSubject: ownerId,
          issuedAt: now,
          expiresAt: now + MAX_POLICY_MS,
          maxTasksPerRun: 1,
          maxFilesPerTask: 1,
          maxChangedLines: 40,
          maxRetries: 1,
          allowedPathPrefixes: PATH_PREFIXES,
          allowedOperations: OPERATIONS,
        };
        policy.signature = await sign(orderedPayload(policy), signingKey, cryptoImpl);
        const policySha256 = await sha256(policyRecord(policy), cryptoImpl);
        const { data, error } = await admin.rpc("issue_platform_autonomy_policy", {
          p_owner_user_id: ownerId,
          p_policy_id: policy.policyId,
          p_policy_sha256: policySha256,
          p_policy_payload: policy,
          p_expires_at: new Date(policy.expiresAt as number).toISOString(),
        });
        if (error || data !== true) return respond({ error: "Could not issue autonomy policy" }, 409);
        return respond({
          success: true, policy, policySha256,
          approvalRequired: false, executionAllowed: false, sideEffectsPerformed: false,
        }, 201);
      }

      if (body.action === "revoke") {
        const { data, error } = await admin.rpc("revoke_platform_autonomy_policy", {
          p_owner_user_id: ownerId,
        });
        if (error) return respond({ error: "Could not revoke autonomy policy" }, 503);
        return respond({
          success: true, revoked: data === true,
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "verify") {
        const { data: activePolicy, error: policyError } = await admin.from("platform_autonomy_policies")
          .select("policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at, status, revoked_at")
          .eq("owner_user_id", ownerId).eq("status", "active").maybeSingle();
        if (policyError) return respond({ error: "Autonomy policy verification unavailable" }, 503);
        const policyCheck = await verifyStoredPolicy(activePolicy, ownerId, signingKey, cryptoImpl, now);
        if (!policyCheck.verified) {
          return respond({
            success: true, verified: false, reason: "active_policy_integrity_check_failed",
            policyId: null, executionAllowed: false, sideEffectsPerformed: false,
          });
        }
        return respond({
          success: true, verified: true, policyId: policyCheck.policyId,
          ownerMembershipVerified: true, revocationChecked: true,
          expiresAt: policyCheck.expiresAt,
          executionAllowed: false, sideEffectsPerformed: false,
          nextGate: "trusted_sandbox_attestation_required",
        });
      }

      const { data: active, error: statusError } = await admin.from("platform_autonomy_policies")
        .select("policy_id, policy_sha256, issued_at, expires_at, status")
        .eq("owner_user_id", ownerId).eq("status", "active").maybeSingle();
      if (statusError) return respond({ error: "Autonomy policy status unavailable" }, 503);
      const expiresAt = active?.expires_at ? Date.parse(active.expires_at) : NaN;
      const isActive = !!active && Number.isFinite(expiresAt) && expiresAt > now;
      return respond({
        success: true,
        active: isActive,
        policyId: isActive ? active.policy_id : null,
        policySha256: isActive ? active.policy_sha256 : null,
        expiresAt: isActive ? active.expires_at : null,
        executionAllowed: false,
        sideEffectsPerformed: false,
      });
    } catch {
      return respond({ error: "Autonomy policy service is temporarily unavailable" }, 503);
    }
  };
}
