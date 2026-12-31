import { buildCorsHeaders, parseRequiredAllowedOrigins } from "./security.ts";
import { verifyGitHubActionsOidcToken } from "./github_actions_oidc_verifier.ts";
import { verifyStoredPolicy } from "./autonomy_policy_handler.ts";
import { verifySandboxInspectionEvidence } from "./sandbox_attestation_verifier.ts";
import { verifySandboxSigstoreAttestation } from "./sandbox_sigstore_attestation_verifier.ts";

type AdminClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: any }>;
};
export type ProposalIngestDependencies = {
  env(name: string): string | undefined;
  createAdmin(url: string, key: string): AdminClient;
  now?: () => number;
  crypto?: Crypto;
};
const REPOSITORY = "ikerato/Autonomiq";
const BRANCH = "feature/auth-recovery-test";
const MAX_BODY_BYTES = 1100000;
const RECORD_KEYS = [
  "version", "reviewId", "status", "createdAt", "proposal", "proposalSha256",
  "preview", "approvalRequired", "executionAllowed", "sideEffectsPerformed", "recordSha256",
] as const;
const PROPOSAL_KEYS = [
  "version", "proposalId", "repository", "branch", "baseSha", "taskId",
  "summary", "path", "baseBlobSha", "unifiedDiff",
] as const;
const PREVIEW_KEYS = ["path", "baseBlobSha", "proposedBlobSha", "content", "changedLines", "diffHunks"] as const;
const SHA40 = /^[a-f0-9]{40}$/i;
const SHA64 = /^[a-f0-9]{64}$/i;
const PATH = /^(?:docs|tests|scripts\/development-agent)\/[A-Za-z0-9._/-]+$/;

function json(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Cache-Control": "no-store" } });
}
function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key)) &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}
function canonical(value: Record<string, any>, keys: readonly string[]) {
  return Object.fromEntries(keys.map((key) => [key, value[key]]));
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function fromHex(value: string) {
  return Uint8Array.from(value.match(/.{2}/g) ?? [], (part) => parseInt(part, 16));
}
async function digest(algorithm: AlgorithmIdentifier, value: string, cryptoImpl: Crypto) {
  return hex(new Uint8Array(await cryptoImpl.subtle.digest(algorithm, new TextEncoder().encode(value))));
}
export async function validateProposalReviewRecord(record: unknown, cryptoImpl: Crypto): Promise<boolean> {
  if (!exactKeys(record, RECORD_KEYS)) return false;
  if (record.version !== 1 || typeof record.reviewId !== "string" ||
      !/^REV-[A-Z0-9-]{3,48}$/.test(record.reviewId) ||
      record.status !== "awaiting_owner_review" || !Number.isSafeInteger(record.createdAt) ||
      record.createdAt < 0 || record.approvalRequired !== true ||
      record.executionAllowed !== false || record.sideEffectsPerformed !== false ||
      !SHA64.test(record.proposalSha256) || !SHA64.test(record.recordSha256)) return false;
  const proposal = record.proposal;
  if (!exactKeys(proposal, PROPOSAL_KEYS) || proposal.version !== 1 ||
      typeof proposal.proposalId !== "string" || !/^PROP-[A-Z0-9-]{3,48}$/.test(proposal.proposalId) ||
      record.reviewId !== "REV-" + proposal.proposalId.slice(5) ||
      proposal.repository !== REPOSITORY || proposal.branch !== BRANCH ||
      !SHA40.test(proposal.baseSha) || typeof proposal.taskId !== "string" ||
      !/^DEVAGENT-[A-Z0-9-]{3,48}$/.test(proposal.taskId) ||
      typeof proposal.summary !== "string" || proposal.summary.trim().length < 8 ||
      proposal.summary.length > 500 || typeof proposal.path !== "string" ||
      proposal.path.length > 300 || !PATH.test(proposal.path) ||
      proposal.path.split("/").some((part: string) =>
        ["", ".", "..", ".git", ".env", "secrets", "credentials"].includes(part.toLowerCase())) ||
      !SHA40.test(proposal.baseBlobSha) || typeof proposal.unifiedDiff !== "string" ||
      proposal.unifiedDiff.length < 1 || proposal.unifiedDiff.length > 100000 ||
      proposal.unifiedDiff.includes("\0") || proposal.unifiedDiff.includes("\r")) return false;
  const preview = record.preview;
  if (!exactKeys(preview, PREVIEW_KEYS) || preview.path !== proposal.path ||
      preview.baseBlobSha !== proposal.baseBlobSha || !SHA40.test(preview.proposedBlobSha) ||
      typeof preview.content !== "string" || new TextEncoder().encode(preview.content).length > 1048576 ||
      preview.content.includes("\0") || preview.content.includes("\r") ||
      !Number.isSafeInteger(preview.changedLines) || preview.changedLines < 1 ||
      !Number.isSafeInteger(preview.diffHunks) || preview.diffHunks < 1) return false;
  const proposalHash = await digest("SHA-256", JSON.stringify(canonical(proposal, PROPOSAL_KEYS)), cryptoImpl);
  if (proposalHash !== record.proposalSha256) return false;
  const recordPayload = canonical(record, RECORD_KEYS.filter((key) => key !== "recordSha256"));
  if (await digest("SHA-256", JSON.stringify(recordPayload), cryptoImpl) !== record.recordSha256) return false;
  const blobHeader = `blob ${new TextEncoder().encode(preview.content).length}\0`;
  const blobBytes = new Uint8Array([...new TextEncoder().encode(blobHeader), ...new TextEncoder().encode(preview.content)]);
  const blobSha = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-1", blobBytes)));
  return blobSha === preview.proposedBlobSha;
}
function resolveSigningKey(deps: ProposalIngestDependencies, requestedKeyId: string, now: number): string | null {
  if (!/^[a-z0-9][a-z0-9_-]{7,31}$/.test(requestedKeyId)) return null;
  const activeId = deps.env("PLATFORM_AGENT_INGEST_ACTIVE_KEY_ID") ?? "";
  const activeKey = deps.env("PLATFORM_AGENT_INGEST_ACTIVE_SIGNING_KEY") ?? "";
  const previousId = deps.env("PLATFORM_AGENT_INGEST_PREVIOUS_KEY_ID") ?? "";
  const previousKey = deps.env("PLATFORM_AGENT_INGEST_PREVIOUS_SIGNING_KEY") ?? "";
  const previousExpiresAt = deps.env("PLATFORM_AGENT_INGEST_PREVIOUS_KEY_EXPIRES_AT") ?? "";
  if (!/^[a-z0-9][a-z0-9_-]{7,31}$/.test(activeId) ||
      new TextEncoder().encode(activeKey).length < 32) return null;
  const hasPreviousId = previousId.length > 0;
  const hasPreviousKey = previousKey.length > 0;
  if (hasPreviousId !== hasPreviousKey) return null;
  if (requestedKeyId === activeId) return activeKey;
  if (hasPreviousId && requestedKeyId === previousId) {
    const expiresAtSeconds = /^\d{10}$/.test(previousExpiresAt) ? Number(previousExpiresAt) : NaN;
    if (!/^[a-z0-9][a-z0-9_-]{7,31}$/.test(previousId) || previousId === activeId ||
        new TextEncoder().encode(previousKey).length < 32 ||
        !Number.isSafeInteger(expiresAtSeconds) || now >= expiresAtSeconds * 1000) return null;
    return previousKey;
  }
  return null;
}
async function verifySignature(keyText: string, payload: string, signature: string, cryptoImpl: Crypto) {
  if (!SHA64.test(signature)) return false;
  const key = await cryptoImpl.subtle.importKey("raw", new TextEncoder().encode(keyText),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return cryptoImpl.subtle.verify("HMAC", key, fromHex(signature), new TextEncoder().encode(payload));
}
export function createProposalIngestHandler(deps: ProposalIngestDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    if (deps.env("PLATFORM_AGENT_INGEST_ENABLED") !== "true") return respond({ error: "Agent ingestion is disabled" }, 503);
    const url = deps.env("SUPABASE_URL");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) {
      return respond({ error: "Agent ingestion is not configured" }, 503);
    }
    const timestamp = request.headers.get("x-autonomiq-timestamp") ?? "";
    const nonce = request.headers.get("x-autonomiq-nonce") ?? "";
    const signature = request.headers.get("x-autonomiq-signature") ?? "";
    const keyId = request.headers.get("x-autonomiq-key-id") ?? "";
    if (!/^[a-z0-9][a-z0-9_-]{7,31}$/.test(keyId) || !/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(nonce) || !SHA64.test(signature)) {
      return respond({ error: "Invalid agent authentication envelope" }, 401);
    }
    const now = (deps.now ?? Date.now)();
    const sentAt = Number(timestamp) * 1000;
    if (!Number.isSafeInteger(now) || Math.abs(now - sentAt) > 60000) {
      return respond({ error: "Agent request expired" }, 401);
    }
    try {
      const reader = request.body?.getReader();
      if (!reader) return respond({ error: "Request body required" }, 400);
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.byteLength;
          if (total > MAX_BODY_BYTES) { await reader.cancel(); return respond({ error: "Request too large" }, 413); }
          chunks.push(part.value);
        }
      } finally { reader.releaseLock(); }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const rawBody = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const body = JSON.parse(rawBody);
      if (!exactKeys(body, ["record"])) return respond({ error: "Invalid proposal envelope" }, 400);
      const cryptoImpl = deps.crypto ?? crypto;
      const bodyHash = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", bytes)));
      const keyText = resolveSigningKey(deps, keyId, now);
      if (!keyText) return respond({ error: "Agent credential is not recognized" }, 401);
      const signedPayload = keyId + "." + timestamp + "." + nonce + "." + bodyHash;
      if (!await verifySignature(keyText, signedPayload, signature, cryptoImpl)) {
        return respond({ error: "Agent signature invalid" }, 401);
      }
      if (!await validateProposalReviewRecord(body.record, cryptoImpl)) return respond({ error: "Proposal review record invalid" }, 400);
      const admin = deps.createAdmin(url, serviceKey);
      const { data, error } = await admin.rpc("ingest_platform_development_proposal_review", {
        p_nonce: nonce, p_record: body.record,
      });
      if (error || data !== true) return respond({ error: "Proposal review was rejected or already received" }, 409);
      return respond({
        success: true, reviewId: body.record.reviewId,
        approvalRequired: true, executionAllowed: false, sideEffectsPerformed: false,
      }, 201);
    } catch {
      return respond({ error: "Agent ingestion temporarily unavailable" }, 503);
    }
  };
}


type OidcAdminClient = {
  from(table: string): {
    select(columns: string): any;
    eq(column: string, value: unknown): any;
    is(column: string, value: null): any;
    maybeSingle(): PromiseLike<{ data: any; error: any }>;
  };
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: any }>;
};
export type OidcProposalIngestDependencies = {
  env(name: string): string | undefined;
  createAdmin(url: string, key: string): OidcAdminClient;
  now?: () => number;
  crypto?: Crypto;
  fetchImpl?: typeof fetch;
  verifySandboxAttestation?: typeof verifySandboxSigstoreAttestation;
};
const OIDC_EXPECTATION = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq" as const,
  repositoryId: "1503359773" as const,
  repositoryOwnerId: "371124626" as const,
  ref: "refs/heads/feature/auth-recovery-test" as const,
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test" as const,
};
async function readBoundedBody(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") || "0");
  if (declaredLength > MAX_BODY_BYTES + 20 * 1024 || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_BODY_BYTES + 20 * 1024) { await reader.cancel(); return null; }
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
export function createOidcProposalIngestHandler(deps: OidcProposalIngestDependencies) {
  return async (request: Request): Promise<Response> => {
    const origins = parseRequiredAllowedOrigins(deps.env("APP_ALLOWED_ORIGINS"));
    const cors = buildCorsHeaders(request, origins);
    const respond = (body: unknown, status = 200) => json(body, status, cors);
    if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
    const origin = request.headers.get("Origin");
    if (origin && !origins.includes(origin)) return respond({ error: "Origin not allowed" }, 403);
    if (deps.env("PLATFORM_AGENT_OIDC_INGEST_ENABLED") !== "true" ||
        deps.env("PLATFORM_AUTONOMY_POLICY_ENABLED") !== "true" ||
        deps.env("PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED") !== "true") {
      return respond({ error: "OIDC proposal ingestion is disabled" }, 503);
    }
    const url = deps.env("SUPABASE_URL");
    const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    const signingKey = deps.env("PLATFORM_AUTONOMY_POLICY_SIGNING_KEY");
    if (!url || !serviceKey || !signingKey || new TextEncoder().encode(signingKey).length < 32) {
      return respond({ error: "OIDC proposal ingestion is not configured" }, 503);
    }
    const body = await readBoundedBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 4 || !Object.hasOwn(body, "token") ||
        !Object.hasOwn(body, "record") || !Object.hasOwn(body, "sandboxEvidence") ||
        !Object.hasOwn(body, "sandboxAttestationBundle") ||
        typeof (body as any).token !== "string" ||
        (body as any).token.length < 1 || (body as any).token.length > 16 * 1024) {
      return respond({ error: "Invalid OIDC proposal envelope" }, 400);
    }
    try {
      const cryptoImpl = deps.crypto ?? crypto;
      const now = (deps.now ?? Date.now)();
      if (!Number.isSafeInteger(now) || now < 0) return respond({ error: "OIDC ingestion clock unavailable" }, 503);
      if (!await validateProposalReviewRecord((body as any).record, cryptoImpl)) {
        return respond({ error: "Proposal review record invalid" }, 400);
      }
      const identityResult = await verifyGitHubActionsOidcToken((body as any).token, OIDC_EXPECTATION, {
        fetchImpl: deps.fetchImpl, now: () => now, cryptoImpl,
      });
      if (!identityResult.verified || !identityResult.identity) {
        return respond({ error: "GitHub Actions identity rejected", reason: identityResult.reason }, 401);
      }
      const admin = deps.createAdmin(url, serviceKey);
      const { data: activePolicy, error: policyError } = await admin.from("platform_autonomy_policies")
        .select("policy_id, owner_user_id, policy_sha256, policy_payload, issued_at, expires_at, status, revoked_at")
        .eq("status", "active").maybeSingle();
      if (policyError) return respond({ error: "Autonomy policy verification unavailable" }, 503);
      const ownerId = activePolicy?.owner_user_id;
      if (typeof ownerId !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(ownerId)) {
        return respond({ error: "Active owner policy not found" }, 409);
      }
      const { data: membership, error: membershipError } = await admin.from("platform_memberships")
        .select("user_id").eq("user_id", ownerId).eq("role", "platform_owner")
        .eq("status", "active").is("revoked_at", null).maybeSingle();
      if (membershipError || !membership) return respond({ error: "Platform owner membership inactive" }, 403);
      const policyCheck = await verifyStoredPolicy(activePolicy, ownerId, signingKey, cryptoImpl, now);
      if (!policyCheck.verified) return respond({ error: "Active owner policy integrity check failed" }, 409);
      const identity = identityResult.identity;
      const sandboxCheck = await verifySandboxInspectionEvidence((body as any).sandboxEvidence, {
        repository: identity.repository, ref: identity.ref, sha: identity.sha,
        workflowRef: identity.workflowRef, runId: identity.runId,
        runAttempt: identity.runAttempt, eventName: identity.eventName,
      }, cryptoImpl);
      if (!sandboxCheck.verified) return respond({ error: "Sandbox inspection evidence rejected", reason: sandboxCheck.reason }, 401);
      const sigstoreCheck = await (deps.verifySandboxAttestation ?? verifySandboxSigstoreAttestation)(
        (body as any).sandboxAttestationBundle, (body as any).sandboxEvidence, identity, cryptoImpl,
      );
      if (!sigstoreCheck.verified) return respond({ error: "Cryptographic sandbox attestation rejected", reason: sigstoreCheck.reason }, 401);
      if (identity.sha !== (body as any).record.proposal.baseSha) {
        return respond({ error: "Proposal base commit does not match the attested runner commit" }, 409);
      }
      const { data, error } = await admin.rpc("ingest_platform_development_proposal_review_oidc", {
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
        p_sandbox_attestation: (body as any).sandboxEvidence,
        p_sandbox_inspection_sha256: sandboxCheck.inspectionSha256,
        p_sandbox_subject_sha256: sigstoreCheck.subjectSha256,
        p_sandbox_signer_identity: sigstoreCheck.signerIdentity,
        p_record: (body as any).record,
      });
      if (error || data !== true) return respond({ error: "OIDC proposal replay, policy or review rejected" }, 409);
      return respond({
        success: true, reviewId: (body as any).record.reviewId,
        runnerIdentityVerified: true, replayChecked: true,
        approvalRequired: true, executionAllowed: false, sideEffectsPerformed: false,
      }, 201);
    } catch {
      return respond({ error: "OIDC proposal ingestion temporarily unavailable" }, 503);
    }
  };
}
