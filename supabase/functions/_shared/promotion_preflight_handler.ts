import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";

type Query = PromiseLike<{ data: any; error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type SupabaseClient = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
  from(table: string): Query;
};
export type PromotionPreflightDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): SupabaseClient;
  createAdmin(url: string, key: string): SupabaseClient;
  fetch?: typeof fetch;
  now?: () => number;
};
const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SHA40 = /^[a-f0-9]{40}$/i;
const SHA64 = /^[a-f0-9]{64}$/i;
const PROPOSAL_KEYS = [
  "version", "proposalId", "repository", "branch", "baseSha", "taskId",
  "summary", "path", "baseBlobSha", "unifiedDiff",
] as const;
const REVIEW_KEYS = [
  "version", "reviewId", "status", "createdAt", "proposal", "proposalSha256",
  "preview", "approvalRequired", "executionAllowed", "sideEffectsPerformed", "recordSha256",
] as const;

function response(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...headers, "Cache-Control": "no-store" },
  });
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const declaredLength = request.headers.get("content-length");
    if (declaredLength !== null && (!/^\\d+$/.test(declaredLength) || Number(declaredLength) > 4000)) {
      return null;
    }
    if (!request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > 4000) {
          await reader.cancel();
          return null;
        }
        chunks.push(part.value);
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
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch { return null; }
}
function safePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 1 || value.length > 300 ||
      !/^(?:docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+$/.test(value)) return false;
  return !value.split("/").some((part) =>
    ["", ".", "..", ".git", ".env", "secrets", "credentials"].includes(part.toLowerCase())
  );
}
function proposalValid(value: any): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== PROPOSAL_KEYS.length ||
      Object.keys(value).some((key) => !PROPOSAL_KEYS.includes(key as typeof PROPOSAL_KEYS[number])) ||
      PROPOSAL_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) return false;
  return value.version === 1 &&
    typeof value.proposalId === "string" && /^PROP-[A-Z0-9-]{3,48}$/.test(value.proposalId) &&
    value.repository === REPOSITORY && value.branch === BRANCH &&
    typeof value.baseSha === "string" && SHA40.test(value.baseSha) &&
    typeof value.taskId === "string" && /^DEVAGENT-[A-Z0-9-]{1,48}$/.test(value.taskId) &&
    typeof value.summary === "string" && value.summary.trim().length >= 8 && value.summary.length <= 500 &&
    safePath(value.path) && typeof value.baseBlobSha === "string" && SHA40.test(value.baseBlobSha) &&
    typeof value.unifiedDiff === "string" && value.unifiedDiff.length > 0 &&
    value.unifiedDiff.length <= 18000 && !value.unifiedDiff.includes("\r") &&
    !value.unifiedDiff.includes("\0");
}
function proposalPayload(proposal: Record<string, unknown>) {
  return Object.fromEntries(PROPOSAL_KEYS.map((key) => [key, proposal[key]]));
}
function reviewPayload(record: Record<string, unknown>) {
  return Object.fromEntries(REVIEW_KEYS.filter((key) => key !== "recordSha256").map((key) => [key, record[key]]));
}
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().map((key) =>
      JSON.stringify(key) + ":" + stableJson(object[key])
    ).join(",") + "}";
  }
  return JSON.stringify(value);
}
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
export function createPromotionPreflightHandler(deps: PromotionPreflightDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => response(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    if (deps.env("PLATFORM_PROMOTION_PREFLIGHT_ENABLED") !== "true") {
      return respond({ error: "Promotion preflight is disabled" }, 503);
    }
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }
    const body = await readBody(request);
    if (!body || Object.keys(body).length !== 2 ||
        Object.keys(body).some((key) => !["reviewId", "approvalId"].includes(key)) ||
        typeof body.reviewId !== "string" || !/^REV-[A-Z0-9-]{3,48}$/.test(body.reviewId) ||
        typeof body.approvalId !== "string" || !/^APR-[A-Z0-9-]{3,48}$/.test(body.approvalId)) {
      return respond({ error: "Invalid promotion preflight request" }, 400);
    }
    const url = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "Promotion preflight is not configured" }, 503);
    const now = (deps.now ?? Date.now)();
    if (!Number.isSafeInteger(now)) return respond({ error: "Promotion preflight unavailable" }, 503);

    try {
      const userClient = deps.createUserClient(url, anonKey, authorization);
      const { data: userData, error: authError } = await userClient.auth.getUser();
      const ownerId = userData.user?.id;
      if (authError || typeof ownerId !== "string" || !UUID.test(ownerId)) {
        return respond({ error: "Invalid session" }, 401);
      }
      const admin = deps.createAdmin(url, serviceKey);
      const { data: membership, error: membershipError } = await admin.from("platform_memberships")
        .select("user_id").eq("user_id", ownerId).eq("role", "platform_owner")
        .eq("status", "active").maybeSingle();
      if (membershipError || !membership) return respond({ error: "Platform owner access denied" }, 403);

      const { data: review, error: reviewError } = await admin.from("platform_development_proposal_reviews")
        .select("review_id, task_id, repository, branch, base_sha, path, proposal_sha256, record_sha256, status, record_payload")
        .eq("review_id", body.reviewId).maybeSingle();
      if (reviewError || !review || review.review_id !== body.reviewId ||
          review.status !== "awaiting_owner_review" || review.repository !== REPOSITORY ||
          review.branch !== BRANCH || !SHA40.test(review.base_sha ?? "") ||
          !safePath(review.path) || !SHA64.test(review.proposal_sha256 ?? "") ||
          !SHA64.test(review.record_sha256 ?? "")) {
        return respond({ error: "Proposal review is not eligible" }, 409);
      }
      const record = review.record_payload;
      if (!record || typeof record !== "object" || Array.isArray(record) ||
          Object.keys(record).length !== REVIEW_KEYS.length ||
          Object.keys(record).some((key) => !REVIEW_KEYS.includes(key as typeof REVIEW_KEYS[number])) ||
          REVIEW_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(record, key)) ||
          record.version !== 1 || record.reviewId !== body.reviewId ||
          record.status !== "awaiting_owner_review" || record.approvalRequired !== true ||
          record.executionAllowed !== false || record.sideEffectsPerformed !== false ||
          record.recordSha256 !== review.record_sha256 ||
          await sha256(stableJson(reviewPayload(record))) !== review.record_sha256) {
        return respond({ error: "Persisted review record integrity failed" }, 409);
      }
      const proposal = record.proposal;
      if (!proposalValid(proposal) || proposal.taskId !== review.task_id ||
          proposal.baseSha !== review.base_sha || proposal.path !== review.path ||
          body.reviewId !== "REV-" + String(proposal.proposalId).slice(5)) {
        return respond({ error: "Persisted proposal scope is invalid" }, 409);
      }
      const proposalSha256 = await sha256(JSON.stringify(proposalPayload(proposal)));
      const diffSha256 = await sha256(proposal.unifiedDiff);
      if (proposalSha256 !== review.proposal_sha256) {
        return respond({ error: "Persisted proposal hash mismatch" }, 409);
      }

      const { data: task, error: taskError } = await admin.from("platform_development_tasks")
        .select("task_id, repository, branch, status, allowed_paths")
        .eq("task_id", proposal.taskId).maybeSingle();
      const pathAllowed = Array.isArray(task?.allowed_paths) && task.allowed_paths.some((allowed: unknown) =>
        typeof allowed === "string" && (allowed.endsWith("/")
          ? proposal.path.startsWith(allowed) : proposal.path === allowed)
      );
      if (taskError || !task || task.status !== "pending" || task.repository !== REPOSITORY ||
          task.branch !== BRANCH || !pathAllowed) {
        return respond({ error: "Development task is not eligible for promotion preflight" }, 403);
      }

      const { data: nonce, error: nonceError } = await admin.from("platform_approval_nonces")
        .select("approval_id, proposal_sha256, owner_user_id, expires_at, consumed_at")
        .eq("approval_id", body.approvalId).eq("proposal_sha256", proposalSha256)
        .eq("owner_user_id", ownerId).maybeSingle();
      const expiresAt = nonce?.expires_at ? Date.parse(nonce.expires_at) : NaN;
      const consumedAt = nonce?.consumed_at ? Date.parse(nonce.consumed_at) : NaN;
      if (nonceError || !nonce || nonce.approval_id !== body.approvalId ||
          nonce.proposal_sha256 !== proposalSha256 || nonce.owner_user_id !== ownerId ||
          !Number.isFinite(expiresAt) || expiresAt <= now ||
          !Number.isFinite(consumedAt) || consumedAt < 0 || consumedAt > now) {
        return respond({ error: "A matching unexpired consumed owner approval is required" }, 403);
      }

      const fetchImpl = deps.fetch ?? fetch;
      const headResponse = await fetchImpl(
        "https://api.github.com/repos/ikerato/Autonomiq/branches/feature%2Fauth-recovery-test",
        { method: "GET", headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } },
      );
      if (!headResponse.ok) return respond({ error: "Could not verify current GitHub branch head" }, 503);
      const headBody = await headResponse.json();
      const currentHead = headBody?.commit?.sha;
      if (typeof currentHead !== "string" || !SHA40.test(currentHead) || currentHead !== proposal.baseSha) {
        return respond({ error: "Approved base SHA is no longer the current branch head" }, 409);
      }

      return respond({
        success: true,
        preflightPassed: true,
        state: "preflight_passed_disabled",
        reviewId: body.reviewId,
        approvalId: body.approvalId,
        proposalSha256,
        diffSha256,
        currentHead,
        ownerSubject: ownerId,
        approvalConsumed: true,
        promotionAllowed: false,
        executionAllowed: false,
        sideEffectsPerformed: false,
        filesWritten: 0,
        commitsCreated: false,
        pushPerformed: false,
        requiresSeparatePromotionAuthorization: true,
      });
    } catch {
      return respond({ error: "Promotion preflight is temporarily unavailable" }, 503);
    }
  };
}
