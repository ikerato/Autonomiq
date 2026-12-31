import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";

type Query = PromiseLike<{ data: any; error: any }> & {
  select(columns: string): Query;
  eq(column: string, value: unknown): Query;
  order(column: string, options: { ascending: boolean }): Query;
  limit(count: number): Query;
  maybeSingle(): PromiseLike<{ data: any; error: any }>;
};
type SupabaseClient = {
  auth: { getUser(): PromiseLike<{ data: { user: any }; error: any }> };
  from(table: string): Query;
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: any }>;
};
export type OwnerApprovalDependencies = {
  env(name: string): string | undefined;
  createUserClient(url: string, key: string, authorization: string): SupabaseClient;
  createAdmin(url: string, key: string): SupabaseClient;
  now?: () => number;
  crypto?: Crypto;
  fetchImpl?: typeof fetch;
};
const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const MAX_BODY_BYTES = 24000;
const MAX_DIFF_LENGTH = 18000;
const MAX_APPROVAL_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SHA40 = /^[a-f0-9]{40}$/i;
const SHA64 = /^[a-f0-9]{64}$/i;
const PROPOSAL_KEYS = [
  "version", "proposalId", "repository", "branch", "baseSha", "taskId",
  "summary", "path", "baseBlobSha", "unifiedDiff",
] as const;
const APPROVAL_FIELDS = [
  "version", "approvalId", "proposalSha256", "repository", "branch",
  "baseSha", "path", "ownerSubject", "issuedAt", "expiresAt", "nonce",
] as const;
const APPROVAL_KEYS = [...APPROVAL_FIELDS, "signature"];
const REVIEW_RECORD_KEYS = [
  "version", "reviewId", "status", "createdAt", "proposal", "proposalSha256",
  "preview", "approvalRequired", "executionAllowed", "sideEffectsPerformed", "recordSha256",
];
const REVIEW_PREVIEW_KEYS = ["path", "baseBlobSha", "proposedBlobSha", "content", "changedLines", "diffHunks"];

function response(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...headers, "Cache-Control": "no-store" },
  });
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const length = Number(request.headers.get("content-length") || "0");
    if (length > MAX_BODY_BYTES || !request.body) return null;
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > MAX_BODY_BYTES) { await reader.cancel(); return null; }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}
function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function gitBlobSha1(content: string, cryptoImpl: Crypto): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const header = new TextEncoder().encode("blob " + bytes.length + "\0");
  const payload = new Uint8Array(header.length + bytes.length);
  payload.set(header);
  payload.set(bytes, header.length);
  return hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-1", payload)));
}
function safePath(path: unknown): path is string {
  if (typeof path !== "string" || path.length < 1 || path.length > 300 ||
      !/^(?:docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+$/.test(path)) return false;
  return !path.split("/").some((part) =>
    ["", ".", "..", ".git", ".env", "secrets", "credentials"].includes(part.toLowerCase())
  );
}
function validateDiff(diff: unknown, expectedPath: string): boolean {
  if (typeof diff !== "string" || diff.length < 1 || diff.length > MAX_DIFF_LENGTH ||
      diff.includes("\r") || diff.includes("\0")) return false;
  const lines = diff.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length < 5) return false;
  const header = /^diff --git a\/(.+) b\/(.+)$/.exec(lines[0]);
  if (!header || header[1] !== expectedPath || header[2] !== expectedPath) return false;
  let index = 1;
  if (lines[index]?.startsWith("index ")) {
    if (!/^index [a-f0-9]{7,64}\.{2}[a-f0-9]{7,64}(?: 100644)?$/i.test(lines[index])) return false;
    index++;
  }
  if (lines[index] !== "--- a/" + expectedPath || lines[index + 1] !== "+++ b/" + expectedPath) return false;
  index += 2;
  let hunks = 0;
  while (index < lines.length) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: .*)?$/.exec(lines[index]);
    if (!match) return false;
    const oldExpected = match[2] === undefined ? 1 : Number(match[2]);
    const newExpected = match[4] === undefined ? 1 : Number(match[4]);
    if (![oldExpected, newExpected].every((n) => Number.isSafeInteger(n) && n <= 10000)) return false;
    index++;
    let oldActual = 0, newActual = 0;
    while (index < lines.length && !lines[index].startsWith("@@ ")) {
      const line = lines[index];
      if (/^(?:diff --git |GIT binary patch|Binary files |old mode |new mode |deleted file mode |new file mode |rename |copy )/.test(line)) return false;
      if (line.startsWith("\\ No newline at end of file")) { index++; continue; }
      if (line.startsWith(" ")) { oldActual++; newActual++; }
      else if (line.startsWith("+")) newActual++;
      else if (line.startsWith("-")) oldActual++;
      else return false;
      index++;
    }
    if (oldActual !== oldExpected || newActual !== newExpected) return false;
    hunks++;
  }
  return hunks > 0;
}
function validateProposal(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proposal = value as Record<string, unknown>;
  if (Object.keys(proposal).length !== PROPOSAL_KEYS.length ||
      Object.keys(proposal).some((key) => !PROPOSAL_KEYS.includes(key as typeof PROPOSAL_KEYS[number])) ||
      PROPOSAL_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(proposal, key))) return false;
  if (proposal.version !== 1 ||
      typeof proposal.proposalId !== "string" || !/^PROP-[A-Z0-9-]{3,48}$/.test(proposal.proposalId) ||
      proposal.repository !== REPOSITORY || proposal.branch !== BRANCH ||
      typeof proposal.baseSha !== "string" || !SHA40.test(proposal.baseSha) ||
      typeof proposal.taskId !== "string" || !/^DEVAGENT-[A-Z0-9-]{3,48}$/.test(proposal.taskId) ||
      typeof proposal.summary !== "string" || proposal.summary.trim().length < 8 || proposal.summary.length > 500 ||
      !safePath(proposal.path) || typeof proposal.baseBlobSha !== "string" || !SHA40.test(proposal.baseBlobSha)) return false;
  return validateDiff(proposal.unifiedDiff, proposal.path);
}
function proposalHashPayload(proposal: Record<string, unknown>) {
  return {
    version: proposal.version, proposalId: proposal.proposalId,
    repository: proposal.repository, branch: proposal.branch, baseSha: proposal.baseSha,
    taskId: proposal.taskId, summary: proposal.summary, path: proposal.path,
    baseBlobSha: proposal.baseBlobSha, unifiedDiff: proposal.unifiedDiff,
  };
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
async function sha256Hex(value: string, cryptoImpl: Crypto): Promise<string> {
  const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return hex(new Uint8Array(digest));
}
function reviewRecordPayload(record: Record<string, unknown>) {
  return Object.fromEntries(REVIEW_RECORD_KEYS.filter((key) => key !== "recordSha256")
    .map((key) => [key, record[key]]));
}
export async function validateStoredReview(
  row: any, reviewId: string, cryptoImpl: Crypto,
): Promise<Record<string, unknown> | null> {
  if (!row || row.review_id !== reviewId || row.status !== "awaiting_owner_review" ||
      row.repository !== REPOSITORY || row.branch !== BRANCH ||
      typeof row.base_sha !== "string" || !SHA40.test(row.base_sha) ||
      !safePath(row.path) || !SHA64.test(row.proposal_sha256 ?? "") ||
      !SHA64.test(row.record_sha256 ?? "")) return null;
  const record = row.record_payload;
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).length !== REVIEW_RECORD_KEYS.length ||
      Object.keys(record).some((key) => !REVIEW_RECORD_KEYS.includes(key)) ||
      REVIEW_RECORD_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(record, key)) ||
      record.version !== 1 || record.reviewId !== reviewId ||
      record.status !== row.status || !Number.isSafeInteger(record.createdAt) ||
      record.approvalRequired !== true || record.executionAllowed !== false ||
      record.sideEffectsPerformed !== false || record.proposalSha256 !== row.proposal_sha256 ||
      record.recordSha256 !== row.record_sha256 ||
      await sha256Hex(stableJson(reviewRecordPayload(record)), cryptoImpl) !== row.record_sha256) return null;
  const proposal = record.proposal;
  if (!validateProposal(proposal) ||
      reviewId !== "REV-" + String(proposal.proposalId).slice(5) ||
      row.task_id !== proposal.taskId || row.base_sha !== proposal.baseSha ||
      row.path !== proposal.path) return null;
  const preview = record.preview;
  if (!preview || typeof preview !== "object" || Array.isArray(preview) ||
      Object.keys(preview).length !== REVIEW_PREVIEW_KEYS.length ||
      Object.keys(preview).some((key) => !REVIEW_PREVIEW_KEYS.includes(key)) ||
      REVIEW_PREVIEW_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(preview, key)) ||
      preview.path !== proposal.path || preview.baseBlobSha !== proposal.baseBlobSha ||
      !SHA40.test(preview.proposedBlobSha ?? "") ||
      typeof preview.content !== "string" || new TextEncoder().encode(preview.content).length > 1048576 ||
      preview.content.includes("\0") || preview.content.includes("\r") ||
      await gitBlobSha1(preview.content, cryptoImpl) !== preview.proposedBlobSha ||
      !Number.isSafeInteger(preview.changedLines) || preview.changedLines < 1 ||
      !Number.isSafeInteger(preview.diffHunks) || preview.diffHunks < 1 ||
      preview.diffHunks !== (proposal.unifiedDiff as string).split("\n").filter((line) => line.startsWith("@@ ")).length) return null;
  return proposal;
}
function approvalPayload(approval: Record<string, unknown>) {
  return JSON.stringify(Object.fromEntries(APPROVAL_FIELDS.map((key) => [key, approval[key]])));
}
async function hmacHex(keyText: string, payload: string, cryptoImpl: Crypto): Promise<string> {
  const key = await cryptoImpl.subtle.importKey(
    "raw", new TextEncoder().encode(keyText), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await cryptoImpl.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return hex(new Uint8Array(signature));
}
async function verifyHmac(keyText: string, payload: string, signatureHex: string, cryptoImpl: Crypto): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/i.test(signatureHex)) return false;
  const key = await cryptoImpl.subtle.importKey(
    "raw", new TextEncoder().encode(keyText), { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  const signature = Uint8Array.from(signatureHex.match(/.{2}/g)!, (part) => parseInt(part, 16));
  return cryptoImpl.subtle.verify("HMAC", key, signature, new TextEncoder().encode(payload));
}
function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const parts = value.match(/.{2}/g)!;
  const bytes = new Uint8Array(parts.length);
  parts.forEach((part, index) => { bytes[index] = parseInt(part, 16); });
  return bytes;
}
export function createOwnerApprovalHandler(deps: OwnerApprovalDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => response(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    if (deps.env("PLATFORM_OWNER_APPROVAL_ENABLED") !== "true") {
      return respond({ error: "Owner approval is disabled" }, 503);
    }
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ") || authorization.length <= 7) {
      return respond({ error: "Authentication required" }, 401);
    }
    const body = await readBody(request);
    if (!body || !["list", "inspect", "issue", "consume", "reject", "withdraw", "ci", "tasks", "audit", "agent", "roadmap"].includes(String(body.action)) ||
        (["list", "ci", "tasks", "audit", "agent", "roadmap"].includes(String(body.action)) && (Object.keys(body).length !== 1)) ||
        (!["list", "ci", "tasks", "audit", "agent", "roadmap"].includes(String(body.action)) && (typeof body.reviewId !== "string" ||
          !/^REV-[A-Z0-9-]{3,48}$/.test(body.reviewId))) ||
        (["inspect", "issue"].includes(String(body.action)) && (Object.keys(body).length !== 2 ||
          Object.keys(body).some((key) => !["action", "reviewId"].includes(key)))) ||
        (["reject", "withdraw"].includes(String(body.action)) && (Object.keys(body).length !== 3 ||
          Object.keys(body).some((key) => !["action", "reviewId", "reason"].includes(key)) ||
          typeof body.reason !== "string" || body.reason.trim().length < 8 || body.reason.length > 500)) ||
        (body.action === "consume" && (Object.keys(body).length !== 3 ||
          Object.keys(body).some((key) => !["action", "reviewId", "approval"].includes(key)) ||
          !Object.prototype.hasOwnProperty.call(body, "approval")))) {
      return respond({ error: "Invalid approval request" }, 400);
    }
    const url = deps.env("SUPABASE_URL");
    const anonKey = deps.env("SUPABASE_ANON_KEY");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const signingKey = deps.env("PLATFORM_APPROVAL_SIGNING_KEY");
    if (!url || !anonKey || !serviceKey || !signingKey || new TextEncoder().encode(signingKey).length < 32) {
      return respond({ error: "Owner approval is not configured" }, 503);
    }
    const cryptoImpl = deps.crypto ?? crypto;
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

      if (body.action === "ci") {
        const sourceUrl = "https://api.github.com/repos/" + REPOSITORY +
          "/actions/runs?branch=" + encodeURIComponent(BRANCH) + "&per_page=5";
        const fetchImpl = deps.fetchImpl ?? fetch;
        const upstream = await fetchImpl(sourceUrl, {
          method: "GET",
          headers: {
            Accept: "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "AUTONOMIQ-Owner-Control-Plane",
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!upstream.ok || !upstream.body) {
          return respond({ error: "GitHub Actions status is temporarily unavailable" }, 503);
        }
        const reader = upstream.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > 65536) { await reader.cancel(); return respond({ error: "GitHub Actions response exceeded the limit" }, 503); }
            chunks.push(part.value);
          }
        } finally { reader.releaseLock(); }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        let payload: any;
        try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
        catch { return respond({ error: "GitHub Actions response was invalid" }, 503); }
        if (!payload || !Array.isArray(payload.workflow_runs) || payload.workflow_runs.length > 100) {
          return respond({ error: "GitHub Actions response was invalid" }, 503);
        }
        const runs = payload.workflow_runs.slice(0, 5).map((run: any) => {
          if (!run || !Number.isSafeInteger(run.id) || !Number.isSafeInteger(run.run_number) ||
              typeof run.status !== "string" || typeof run.head_sha !== "string" ||
              !/^[a-f0-9]{40}$/i.test(run.head_sha) ||
              typeof run.html_url !== "string" || !run.html_url.startsWith("https://github.com/") ||
              typeof run.created_at !== "string" || typeof run.updated_at !== "string") return null;
          return {
            id: run.id, runNumber: run.run_number, name: String(run.name ?? "GitHub Actions").slice(0, 120),
            status: run.status, conclusion: typeof run.conclusion === "string" ? run.conclusion : null,
            headSha: run.head_sha, event: String(run.event ?? "").slice(0, 40),
            createdAt: run.created_at, updatedAt: run.updated_at, url: run.html_url,
          };
        });
        if (runs.some((run: any) => run === null)) {
          return respond({ error: "GitHub Actions response contained an invalid run" }, 503);
        }
        const fetchedAt = (deps.now ?? Date.now)();
        return respond({
          success: true,
          ci: {
            repository: REPOSITORY, branch: BRANCH, runs,
            source: { type: "github_actions_api", url: sourceUrl, fetchedAt, staleAfterSeconds: 900 },
          },
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "tasks") {
        const sourceUrl = "https://raw.githubusercontent.com/" + REPOSITORY + "/" +
          BRANCH + "/.github/autonomiq-development-tasks.json";
        const fetchImpl = deps.fetchImpl ?? fetch;
        const upstream = await fetchImpl(sourceUrl, {
          method: "GET",
          headers: { Accept: "application/json", "User-Agent": "AUTONOMIQ-Owner-Control-Plane" },
          signal: AbortSignal.timeout(8000),
        });
        if (!upstream.ok || !upstream.body) {
          return respond({ error: "Development task source is temporarily unavailable" }, 503);
        }
        const reader = upstream.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > 16384) { await reader.cancel(); return respond({ error: "Development task source exceeded the limit" }, 503); }
            chunks.push(part.value);
          }
        } finally { reader.releaseLock(); }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        let payload: any;
        try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
        catch { return respond({ error: "Development task source was invalid" }, 503); }
        if (!payload || payload.version !== 1 || payload.branch !== BRANCH ||
            typeof payload.enabled !== "boolean" || payload.maxTasksPerRun !== 1 ||
            !Array.isArray(payload.tasks) || payload.tasks.length > 50) {
          return respond({ error: "Development task source failed validation" }, 503);
        }
        const tasks = payload.tasks.map((task: any) => {
          if (!task || typeof task.id !== "string" || !/^DEVAGENT-[A-Z0-9-]{1,48}$/.test(task.id) ||
              typeof task.title !== "string" || task.title.length < 1 || task.title.length > 200 ||
              !["pending", "blocked", "completed", "cancelled"].includes(task.status) ||
              typeof task.validationProfile !== "string" || task.validationProfile.length > 80 ||
              !Array.isArray(task.allowedPaths) || task.allowedPaths.length > 20 ||
              task.allowedPaths.some((path: unknown) => typeof path !== "string" || path.length > 300 ||
                path.includes("..") || path.startsWith("/") || path.includes("\\") ||
                !/^(?:\.github|docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+\/?$/.test(path)) ||
              !Array.isArray(task.dependencies) || task.dependencies.length > 20 ||
              task.dependencies.some((id: unknown) => typeof id !== "string" || !/^DEVAGENT-[A-Z0-9-]{1,48}$/.test(id))) {
            return null;
          }
          return {
            id: task.id, title: task.title, status: task.status,
            validationProfile: task.validationProfile,
            allowedPaths: task.allowedPaths, dependencies: task.dependencies,
          };
        });
        if (tasks.some((task: any) => task === null)) {
          return respond({ error: "Development task source contained an invalid task" }, 503);
        }
        const fetchedAt = (deps.now ?? Date.now)();
        const sourceDigest = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes)));
        return respond({
          success: true,
          taskPlan: {
            enabled: payload.enabled, branch: payload.branch,
            maxTasksPerRun: payload.maxTasksPerRun, tasks,
            scope: "repository_task_plan_configuration_only",
            source: { type: "github_raw_content", url: sourceUrl, fetchedAt,
              staleAfterSeconds: 900, sha256: sourceDigest },
          },
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "audit") {
        const [reviewResult, approvalResult, decisionResult] = await Promise.all([
          admin.from("platform_development_proposal_reviews")
            .select("review_id, task_id, repository, branch, base_sha, path, status, created_at")
            .eq("repository", REPOSITORY).eq("branch", BRANCH)
            .order("created_at", { ascending: false }).limit(25),
          admin.from("platform_approval_nonces")
            .select("approval_id, proposal_sha256, issued_at, expires_at, consumed_at")
            .eq("owner_user_id", ownerId)
            .order("issued_at", { ascending: false }).limit(25),
          admin.from("platform_development_proposal_review_decisions")
            .select("review_id, decision, reason, decided_at")
            .order("decided_at", { ascending: false }).limit(25),
        ]);
        if (reviewResult.error || approvalResult.error || decisionResult.error ||
            !Array.isArray(reviewResult.data) || !Array.isArray(approvalResult.data) ||
            !Array.isArray(decisionResult.data)) {
          return respond({ error: "Owner audit sources are temporarily unavailable" }, 503);
        }
        const events: Record<string, unknown>[] = [];
        for (const row of reviewResult.data) {
          if (!row || typeof row.review_id !== "string" || !/^REV-[A-Z0-9-]{3,48}$/.test(row.review_id) ||
              typeof row.task_id !== "string" || !/^DEVAGENT-[A-Z0-9-]{1,48}$/.test(row.task_id) ||
              row.repository !== REPOSITORY || row.branch !== BRANCH ||
              typeof row.base_sha !== "string" || !SHA40.test(row.base_sha) ||
              !safePath(row.path) ||
              !["awaiting_owner_review", "rejected", "withdrawn", "stale"].includes(row.status) ||
              typeof row.created_at !== "string" || !Number.isFinite(Date.parse(row.created_at))) {
            return respond({ error: "Owner review audit data failed validation" }, 503);
          }
          events.push({
            type: "proposal_review", id: row.review_id, taskId: row.task_id,
            status: row.status, path: row.path, baseSha: row.base_sha,
            occurredAt: row.created_at, sourceTable: "platform_development_proposal_reviews",
          });
        }
        for (const row of decisionResult.data) {
          if (!row || typeof row.review_id !== "string" || !/^REV-[A-Z0-9-]{3,48}$/.test(row.review_id) ||
              !["rejected", "withdrawn"].includes(row.decision) ||
              typeof row.reason !== "string" || row.reason.length < 8 || row.reason.length > 500 ||
              typeof row.decided_at !== "string" || !Number.isFinite(Date.parse(row.decided_at))) {
            return respond({ error: "Owner decision audit data failed validation" }, 503);
          }
          events.push({
            type: "proposal_decision", id: row.review_id, decision: row.decision,
            reason: row.reason, occurredAt: row.decided_at,
            sourceTable: "platform_development_proposal_review_decisions",
          });
        }
        for (const row of approvalResult.data) {
          if (!row || typeof row.approval_id !== "string" || !/^APR-[A-Z0-9-]{3,48}$/.test(row.approval_id) ||
              typeof row.proposal_sha256 !== "string" || !SHA64.test(row.proposal_sha256) ||
              typeof row.issued_at !== "string" || !Number.isFinite(Date.parse(row.issued_at)) ||
              typeof row.expires_at !== "string" || !Number.isFinite(Date.parse(row.expires_at)) ||
              (row.consumed_at !== null && (typeof row.consumed_at !== "string" ||
                !Number.isFinite(Date.parse(row.consumed_at))))) {
            return respond({ error: "Owner approval audit data failed validation" }, 503);
          }
          events.push({
            type: "approval_issued", id: row.approval_id, proposalSha256: row.proposal_sha256,
            occurredAt: row.issued_at, expiresAt: row.expires_at,
            state: row.consumed_at ? "consumed" : "not_consumed",
            sourceTable: "platform_approval_nonces",
          });
          if (row.consumed_at) {
            events.push({
              type: "approval_consumed", id: row.approval_id, proposalSha256: row.proposal_sha256,
              occurredAt: row.consumed_at, sourceTable: "platform_approval_nonces",
            });
          }
        }
        events.sort((a, b) => Date.parse(String(b.occurredAt)) - Date.parse(String(a.occurredAt)));
        const fetchedAt = (deps.now ?? Date.now)();
        return respond({
          success: true,
          audit: {
            events: events.slice(0, 50),
            sources: [
              { type: "supabase_table", table: "platform_development_proposal_reviews",
                fetchedAt, staleAfterSeconds: 300, limit: 25 },
              { type: "supabase_table", table: "platform_approval_nonces",
                fetchedAt, staleAfterSeconds: 300, limit: 25 },
              { type: "supabase_table", table: "platform_development_proposal_review_decisions",
                fetchedAt, staleAfterSeconds: 300, limit: 25 },
            ],
          },
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "agent") {
        const fetchImpl = deps.fetchImpl ?? fetch;
        const readRawJson = async (sourceUrl: string, maxBytes: number) => {
          const upstream = await fetchImpl(sourceUrl, {
            method: "GET",
            headers: { Accept: "application/json", "User-Agent": "AUTONOMIQ-Owner-Control-Plane" },
            signal: AbortSignal.timeout(8000),
          });
          if (!upstream.ok || !upstream.body) return null;
          const reader = upstream.body.getReader();
          const chunks: Uint8Array[] = [];
          let total = 0;
          try {
            while (true) {
              const part = await reader.read();
              if (part.done) break;
              total += part.value.byteLength;
              if (total > maxBytes) { await reader.cancel(); return null; }
              chunks.push(part.value);
            }
          } finally { reader.releaseLock(); }
          const bytes = new Uint8Array(total);
          let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
          try {
            return {
              payload: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
              sha256: hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes))),
            };
          } catch { return null; }
        };
        const taskUrl = "https://raw.githubusercontent.com/" + REPOSITORY + "/" +
          BRANCH + "/.github/autonomiq-development-tasks.json";
        const roadmapUrl = "https://raw.githubusercontent.com/" + REPOSITORY + "/" +
          BRANCH + "/.github/autonomiq-development-roadmap.json";
        const [taskSource, roadmapSource, taskResult, policyResult] = await Promise.all([
          readRawJson(taskUrl, 16384),
          readRawJson(roadmapUrl, 131072),
          admin.from("platform_development_tasks")
            .select("task_id, repository, branch, status, updated_at")
            .eq("repository", REPOSITORY).eq("branch", BRANCH)
            .order("updated_at", { ascending: false }).limit(50),
          admin.from("platform_autonomy_policies")
            .select("policy_id, status, issued_at, expires_at, revoked_at")
            .eq("status", "active").eq("owner_user_id", ownerId)
            .order("issued_at", { ascending: false }).limit(10),
        ]);
        if (!taskSource || !roadmapSource || taskResult.error || policyResult.error ||
            !Array.isArray(taskResult.data) || !Array.isArray(policyResult.data)) {
          return respond({ error: "Agent control sources are temporarily unavailable" }, 503);
        }
        const taskPlan = taskSource.payload;
        const roadmap = roadmapSource.payload;
        const state = roadmap?.currentVerifiedState;
        const invariants = state?.singleWorkerEnforcement?.invariants;
        if (!taskPlan || taskPlan.version !== 1 || taskPlan.branch !== BRANCH ||
            taskPlan.enabled !== false || taskPlan.maxTasksPerRun !== 1 ||
            !Array.isArray(taskPlan.tasks) || taskPlan.tasks.length > 50 ||
            taskPlan.tasks.some((task: any) => !task || typeof task.id !== "string" ||
              !/^DEVAGENT-[A-Z0-9-]{1,48}$/.test(task.id) ||
              !["pending", "blocked", "completed", "cancelled"].includes(task.status)) ||
            !roadmap || roadmap.schemaVersion !== 1 ||
            roadmap.workingBranch !== BRANCH || roadmap.repository !== REPOSITORY ||
            !state || typeof state.taskQueueEnabled !== "boolean" ||
            typeof state.queueEnabled !== "boolean" || typeof state.executionAllowed !== "boolean" ||
            typeof state.automaticRepositoryWrites !== "boolean" ||
            typeof state.productionDeployments !== "boolean" ||
            typeof state.proposalGeneration !== "string" ||
            !invariants || invariants.agentCount !== 1 || invariants.maxConcurrentModelCalls !== 1 ||
            typeof invariants.modelCallsAllowed !== "boolean" ||
            typeof invariants.queueEnabled !== "boolean" || typeof invariants.executionAllowed !== "boolean") {
          return respond({ error: "Agent control configuration failed validation" }, 503);
        }
        const tasks = taskResult.data.map((row: any) => {
          if (!row || typeof row.task_id !== "string" || !/^DEVAGENT-[A-Z0-9-]{1,48}$/.test(row.task_id) ||
              row.repository !== REPOSITORY || row.branch !== BRANCH ||
              !["pending", "blocked", "completed", "cancelled"].includes(row.status) ||
              typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) return null;
          return { id: row.task_id, status: row.status, updatedAt: row.updated_at };
        });
        if (tasks.some((task: any) => task === null)) {
          return respond({ error: "Agent task database state failed validation" }, 503);
        }
        const policies = policyResult.data.map((row: any) => {
          if (!row || typeof row.policy_id !== "string" || !/^AUP-[A-F0-9]{32}$/.test(row.policy_id) ||
              row.status !== "active" || typeof row.issued_at !== "string" ||
              !Number.isFinite(Date.parse(row.issued_at)) || typeof row.expires_at !== "string" ||
              !Number.isFinite(Date.parse(row.expires_at)) ||
              (row.revoked_at !== null && (typeof row.revoked_at !== "string" ||
                !Number.isFinite(Date.parse(row.revoked_at))))) return null;
          return { expiresAt: row.expires_at, revokedAt: row.revoked_at };
        });
        if (policies.some((policy: any) => policy === null)) {
          return respond({ error: "Agent policy database state failed validation" }, 503);
        }
        const taskPlanStatuses = new Map(taskPlan.tasks.map((task: any) => [task.id, task.status]));
        const taskStatusDrift = tasks.some((task: any) => taskPlanStatuses.get(task.id) !== task.status) ||
          taskPlan.tasks.some((task: any) => !tasks.some((dbTask: any) => dbTask.id === task.id));
        const declaredControlsSafe = state.taskQueueEnabled === false && state.queueEnabled === false &&
          state.executionAllowed === false && state.automaticRepositoryWrites === false &&
          state.productionDeployments === false && state.proposalGeneration === "offline_contract_only_no_model_calls" &&
          invariants.modelCallsAllowed === false && invariants.queueEnabled === false &&
          invariants.executionAllowed === false && taskPlan.enabled === false;
        const configurationDrift = !declaredControlsSafe || taskStatusDrift;
        const now = (deps.now ?? Date.now)();
        const activePolicies = policies.filter((policy: any) =>
          policy.revokedAt === null && Date.parse(policy.expiresAt) > now).length;
        return respond({
          success: true,
          agent: {
            status: configurationDrift ? "configuration_drift_fail_closed" : "disabled_by_policy",
            controls: {
              taskQueueEnabled: state.taskQueueEnabled, taskPlanEnabled: taskPlan.enabled,
              queueEnabled: state.queueEnabled, executionAllowed: false, modelCallsAllowed: false,
              automaticRepositoryWrites: state.automaticRepositoryWrites,
              productionDeployments: state.productionDeployments,
              configuredAgentCount: invariants.agentCount,
              maxConcurrentModelCalls: invariants.maxConcurrentModelCalls,
              maxTasksPerRun: taskPlan.maxTasksPerRun,
              proposalGeneration: state.proposalGeneration,
            },
            tasks, activePolicyCount: activePolicies, taskStatusDrift, configurationDrift,
            sources: [
              { type: "github_raw_content", name: "development_task_plan", url: taskUrl,
                sha256: taskSource.sha256, fetchedAt: now, staleAfterSeconds: 900 },
              { type: "github_raw_content", name: "development_roadmap", url: roadmapUrl,
                sha256: roadmapSource.sha256, fetchedAt: now, staleAfterSeconds: 900 },
              { type: "supabase_table", table: "platform_development_tasks",
                fetchedAt: now, staleAfterSeconds: 300, limit: 50 },
              { type: "supabase_table", table: "platform_autonomy_policies",
                fetchedAt: now, staleAfterSeconds: 300, limit: 10 },
            ],
          },
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "roadmap") {
        const sourceUrl = "https://raw.githubusercontent.com/" + REPOSITORY + "/" +
          BRANCH + "/.github/autonomiq-development-roadmap.json";
        const fetchImpl = deps.fetchImpl ?? fetch;
        const upstream = await fetchImpl(sourceUrl, {
          method: "GET",
          headers: { Accept: "application/json", "User-Agent": "AUTONOMIQ-Owner-Control-Plane" },
          signal: AbortSignal.timeout(8000),
        });
        if (!upstream.ok || !upstream.body) {
          return respond({ error: "Development roadmap is temporarily unavailable" }, 503);
        }
        const reader = upstream.body.getReader();
        const chunks: Uint8Array[] = [];
        let total = 0;
        try {
          while (true) {
            const part = await reader.read();
            if (part.done) break;
            total += part.value.byteLength;
            if (total > 131072) { await reader.cancel(); return respond({ error: "Development roadmap exceeded the limit" }, 503); }
            chunks.push(part.value);
          }
        } finally { reader.releaseLock(); }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        let payload: any;
        try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
        catch { return respond({ error: "Development roadmap was invalid" }, 503); }
        const state = payload?.currentVerifiedState;
        const phases = payload?.phases;
        if (!payload || payload.schemaVersion !== 1 || payload.repository !== REPOSITORY ||
            payload.workingBranch !== BRANCH || payload.environment !== "AUTONOMIQ-TEST" ||
            typeof payload.updatedAt !== "string" || !Array.isArray(phases) || phases.length > 100 ||
            !state || typeof state.ownerControlPlane !== "string" ||
            !Number.isSafeInteger(state.lastSuccessfulCiRun) ||
            typeof state.lastCodeCommitValidated !== "string" || !SHA40.test(state.lastCodeCommitValidated) ||
            typeof state.taskQueueEnabled !== "boolean" || typeof state.queueEnabled !== "boolean" ||
            typeof state.executionAllowed !== "boolean" || typeof state.automaticRepositoryWrites !== "boolean" ||
            typeof state.productionDeployments !== "boolean" || typeof state.proposalGeneration !== "string" ||
            typeof payload.safeNextStep !== "string") {
          return respond({ error: "Development roadmap failed validation" }, 503);
        }
        const safePhases = phases.map((phase: any) => {
          if (!phase || typeof phase.id !== "string" || !/^[A-Z0-9-]{2,48}$/.test(phase.id) ||
              typeof phase.name !== "string" || phase.name.length < 1 || phase.name.length > 160 ||
              typeof phase.domain !== "string" || phase.domain.length > 80 ||
              !["pending", "in_progress", "blocked"].includes(phase.status) ||
              !Array.isArray(phase.dependsOn) || phase.dependsOn.length > 20 ||
              phase.dependsOn.some((id: unknown) => typeof id !== "string" || !/^[A-Z0-9-]{2,48}$/.test(id)) ||
              (phase.ownerGate !== undefined && (typeof phase.ownerGate !== "string" || phase.ownerGate.length > 1200)) ||
              (phase.progressNote !== undefined && (typeof phase.progressNote !== "string" || phase.progressNote.length > 1500))) {
            return null;
          }
          return {
            id: phase.id, name: phase.name, domain: phase.domain, status: phase.status,
            dependsOn: phase.dependsOn,
            ownerGate: typeof phase.ownerGate === "string" ? phase.ownerGate : "",
            progressNote: typeof phase.progressNote === "string" ? phase.progressNote : "",
          };
        });
        if (safePhases.some((phase: any) => phase === null)) {
          return respond({ error: "Development roadmap contained an invalid phase" }, 503);
        }
        const fetchedAt = (deps.now ?? Date.now)();
        const digest = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes)));
        return respond({
          success: true,
          roadmap: {
            updatedAt: payload.updatedAt, repository: REPOSITORY, branch: BRANCH,
            environment: payload.environment, phases: safePhases,
            safeNextStep: payload.safeNextStep.slice(0, 1500),
            currentVerifiedState: {
              ownerControlPlane: state.ownerControlPlane.slice(0, 1200),
              lastSuccessfulCiRun: state.lastSuccessfulCiRun,
              lastCodeCommitValidated: state.lastCodeCommitValidated,
              taskQueueEnabled: state.taskQueueEnabled, queueEnabled: state.queueEnabled,
              executionAllowed: state.executionAllowed,
              automaticRepositoryWrites: state.automaticRepositoryWrites,
              productionDeployments: state.productionDeployments,
              proposalGeneration: state.proposalGeneration.slice(0, 120),
            },
            source: { type: "github_raw_content", url: sourceUrl, sha256: digest,
              fetchedAt, staleAfterSeconds: 900 },
          },
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "list") {
        const [reviewResult, decisionResult] = await Promise.all([
          admin.from("platform_development_proposal_reviews")
            .select("review_id, task_id, repository, branch, base_sha, path, status, created_at")
            .eq("repository", REPOSITORY).eq("branch", BRANCH)
            .order("created_at", { ascending: false }).limit(50),
          admin.from("platform_development_proposal_review_decisions")
            .select("review_id, decision, reason, decided_at")
            .order("decided_at", { ascending: false }).limit(100),
        ]);
        if (reviewResult.error || decisionResult.error ||
            !Array.isArray(reviewResult.data) || !Array.isArray(decisionResult.data)) {
          return respond({ error: "Proposal review list is temporarily unavailable" }, 503);
        }
        const decisions = new Map<string, any>();
        for (const decision of decisionResult.data) {
          if (!decision || typeof decision.review_id !== "string" ||
              !["rejected", "withdrawn"].includes(decision.decision) ||
              typeof decision.reason !== "string" || typeof decision.decided_at !== "string") {
            return respond({ error: "Proposal decision data failed validation" }, 503);
          }
          decisions.set(decision.review_id, decision);
        }
        const reviews = reviewResult.data.filter((row) =>
          row && typeof row.review_id === "string" && /^REV-[A-Z0-9-]{3,48}$/.test(row.review_id) &&
          typeof row.task_id === "string" && /^DEVAGENT-[A-Z0-9-]{1,48}$/.test(row.task_id) &&
          row.repository === REPOSITORY && row.branch === BRANCH &&
          typeof row.base_sha === "string" && SHA40.test(row.base_sha) &&
          safePath(row.path) && row.status === "awaiting_owner_review" &&
          typeof row.created_at === "string"
        ).map((row) => {
          const decision = decisions.get(row.review_id);
          return {
            reviewId: row.review_id, taskId: row.task_id, repository: row.repository,
            branch: row.branch, baseSha: row.base_sha, path: row.path,
            status: decision ? decision.decision : row.status,
            decisionReason: decision?.reason ?? null,
            decidedAt: decision?.decided_at ?? null,
            createdAt: row.created_at,
          };
        });
        return respond({ success: true, reviews, limit: 50, executionAllowed: false,
          approvalIssued: false, sideEffectsPerformed: false });
      }

      const { data: review, error: reviewError } = await admin.from("platform_development_proposal_reviews")
        .select("review_id, task_id, repository, branch, base_sha, path, proposal_sha256, record_sha256, status, record_payload")
        .eq("review_id", body.reviewId).maybeSingle();
      const reviewId = String(body.reviewId); // Validated against the review ID contract above.
      const proposal = reviewError ? null : await validateStoredReview(review, reviewId, cryptoImpl);
      if (!proposal) return respond({ error: "Proposal review not found or is no longer eligible" }, 409);
      const { data: task, error: taskError } = await admin.from("platform_development_tasks")
        .select("task_id, repository, branch, status, allowed_paths")
        .eq("task_id", proposal.taskId).maybeSingle();
      const allowedPaths = task?.allowed_paths;
      const pathAllowed = Array.isArray(allowedPaths) && allowedPaths.some((allowed: unknown) =>
        typeof allowed === "string" && (allowed.endsWith("/")
          ? (proposal.path as string).startsWith(allowed)
          : proposal.path === allowed)
      );
      if (taskError || !task || !["pending", "blocked"].includes(task.status) ||
          task.repository !== REPOSITORY || task.branch !== BRANCH || !pathAllowed) {
        return respond({ error: "Development task is not eligible for owner review" }, 403);
      }
      if (["issue", "consume"].includes(String(body.action)) && task.status !== "pending") {
        return respond({ error: "Blocked development tasks cannot receive or consume approvals" }, 403);
      }
      const canonical = JSON.stringify(proposalHashPayload(proposal));
      const digest = await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
      const proposalSha256 = hex(new Uint8Array(digest));
      if (proposalSha256 !== review.proposal_sha256) {
        return respond({ error: "Persisted proposal hash does not match its content" }, 409);
      }
      const { data: terminalDecision, error: decisionError } = await admin
        .from("platform_development_proposal_review_decisions")
        .select("decision_id, review_id, decision, reason, decided_at")
        .eq("review_id", reviewId).maybeSingle();
      if (decisionError) return respond({ error: "Proposal decision state is temporarily unavailable" }, 503);
      const effectiveStatus = terminalDecision?.decision ?? review.status;
      if (terminalDecision && body.action !== "inspect") {
        return respond({ error: "Proposal review already has a terminal decision", status: effectiveStatus }, 409);
      }
      const preview = review.record_payload.preview as Record<string, unknown>;
      const reviewPacket = {
        reviewId: body.reviewId,
        status: effectiveStatus,
        decision: terminalDecision ? {
          type: terminalDecision.decision, reason: terminalDecision.reason, decidedAt: terminalDecision.decided_at,
        } : null,
        createdAt: review.record_payload.createdAt,
        repository: proposal.repository,
        branch: proposal.branch,
        baseSha: proposal.baseSha,
        taskId: proposal.taskId,
        summary: proposal.summary,
        path: proposal.path,
        proposalSha256,
        recordSha256: review.record_sha256,
        diffSha256: await sha256Hex(String(proposal.unifiedDiff), cryptoImpl),
        baseBlobSha: proposal.baseBlobSha,
        proposedBlobSha: preview.proposedBlobSha,
        unifiedDiff: proposal.unifiedDiff,
        preview: {
          content: preview.content,
          changedLines: preview.changedLines,
          diffHunks: preview.diffHunks,
        },
        approvalRequired: true,
        executionAllowed: false,
        sideEffectsPerformed: false,
      };
      if (body.action === "reject" || body.action === "withdraw") {
        const { data: decided, error: decideError } = await admin.rpc(
          "decide_platform_development_proposal_review",
          {
            p_owner_user_id: ownerId,
            p_review_id: reviewId,
            p_task_id: proposal.taskId,
            p_decision: body.action === "reject" ? "rejected" : "withdrawn",
            p_reason: (body.reason as string).trim(),
          },
        );
        if (decideError || decided !== true) {
          return respond({ error: "Proposal decision is no longer eligible or already recorded" }, 409);
        }
        return respond({
          success: true, reviewId, status: body.action === "reject" ? "rejected" : "withdrawn",
          decisionRecorded: true, executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      if (body.action === "inspect") {
        return respond({ success: true, reviewPacket, approvalAvailable: !terminalDecision,
          executionAllowed: false, sideEffectsPerformed: false });
      }

      const now = (deps.now ?? Date.now)();
      if (!Number.isSafeInteger(now)) return respond({ error: "Owner approval unavailable" }, 503);

      if (body.action === "consume") {
        const approval = body.approval;
        if (!approval || typeof approval !== "object" || Array.isArray(approval)) {
          return respond({ error: "Invalid owner approval" }, 403);
        }
        const candidate = approval as Record<string, unknown>;
        if (Object.keys(candidate).length !== APPROVAL_KEYS.length ||
            Object.keys(candidate).some((key) => !APPROVAL_KEYS.includes(key as typeof APPROVAL_KEYS[number])) ||
            APPROVAL_KEYS.some((key) => !Object.prototype.hasOwnProperty.call(candidate, key)) ||
            candidate.version !== 1 || typeof candidate.approvalId !== "string" ||
            !/^APR-[A-Z0-9-]{3,48}$/.test(candidate.approvalId) ||
            candidate.proposalSha256 !== proposalSha256 ||
            candidate.repository !== REPOSITORY || candidate.branch !== BRANCH ||
            candidate.baseSha !== proposal.baseSha || candidate.path !== proposal.path ||
            candidate.ownerSubject !== ownerId ||
            !Number.isSafeInteger(candidate.issuedAt) || !Number.isSafeInteger(candidate.expiresAt) ||
            (candidate.issuedAt as number) > now || (candidate.expiresAt as number) <= now ||
            (candidate.expiresAt as number) <= (candidate.issuedAt as number) ||
            (candidate.expiresAt as number) - (candidate.issuedAt as number) > MAX_APPROVAL_MS ||
            typeof candidate.nonce !== "string" || !/^[a-f0-9]{64}$/i.test(candidate.nonce) ||
            typeof candidate.signature !== "string" ||
            !await verifyHmac(signingKey, approvalPayload(candidate), candidate.signature, cryptoImpl)) {
          return respond({ error: "Owner approval is invalid, expired or outside its scope" }, 403);
        }
        const nonceDigest = await cryptoImpl.subtle.digest("SHA-256", fromHex(candidate.nonce));
        const { data: consumed, error: consumeError } = await admin.rpc("consume_platform_approval_nonce", {
          p_owner_user_id: ownerId,
          p_nonce_sha256: "\\x" + hex(new Uint8Array(nonceDigest)),
          p_approval_id: candidate.approvalId,
          p_proposal_sha256: proposalSha256,
          p_review_id: reviewId,
          p_task_id: proposal.taskId,
          p_path: proposal.path,
        });
        if (consumeError || consumed !== true) return respond({ error: "Approval is expired, unavailable or already consumed" }, 409);
        const diffDigest = await cryptoImpl.subtle.digest(
          "SHA-256", new TextEncoder().encode(String(proposal.unifiedDiff)),
        );
        const receipt: Record<string, unknown> = {
          version: 1,
          approvalVerified: true,
          approvalConsumed: true,
          reviewId: body.reviewId,
          approvalId: candidate.approvalId,
          proposalSha256,
          diffSha256: hex(new Uint8Array(diffDigest)),
          repository: REPOSITORY,
          branch: BRANCH,
          baseSha: proposal.baseSha,
          path: proposal.path,
          ownerSubject: ownerId,
          consumedAt: now,
        };
        // A signed receipt proves only that the review approval nonce was consumed.
        // It is not an execution capability and must never set executionAllowed=true.
        const receiptPayload = JSON.stringify(receipt);
        receipt.signature = await hmacHex(signingKey, receiptPayload, cryptoImpl);
        return respond({
          success: true, approvalVerified: true, approvalConsumed: true,
          consumptionReceipt: receipt,
          executionAllowed: false, sideEffectsPerformed: false,
        });
      }

      const issuedAt = now;
      const expiresAt = now + 5 * 60 * 1000;
      const nonceBytes = new Uint8Array(32);
      cryptoImpl.getRandomValues(nonceBytes);
      const nonce = hex(nonceBytes);
      const approvalId = "APR-" + hex(cryptoImpl.getRandomValues(new Uint8Array(16))).toUpperCase();
      const approval: Record<string, unknown> = {
        version: 1, approvalId, proposalSha256,
        repository: REPOSITORY, branch: BRANCH, baseSha: proposal.baseSha,
        path: proposal.path, ownerSubject: ownerId, issuedAt, expiresAt, nonce,
      };
      approval.signature = await hmacHex(signingKey, approvalPayload(approval), cryptoImpl);
      const nonceDigest = await cryptoImpl.subtle.digest("SHA-256", nonceBytes);
      const { data: issued, error: issueError } = await admin.rpc("issue_platform_approval", {
        p_owner_user_id: ownerId,
        p_nonce_sha256: "\\x" + hex(new Uint8Array(nonceDigest)),
        p_approval_id: approvalId,
        p_proposal_sha256: proposalSha256,
        p_expires_at: new Date(expiresAt).toISOString(),
      });
      if (issueError || issued !== true) return respond({ error: "Could not issue owner approval" }, 409);
      return respond({
        success: true, approval, executionAllowed: false,
        approvalRequired: true, sideEffectsPerformed: false,
      });
    } catch {
      return respond({ error: "Owner approval is temporarily unavailable" }, 503);
    }
  };
}
