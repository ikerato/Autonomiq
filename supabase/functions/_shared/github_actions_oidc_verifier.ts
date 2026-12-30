const ISSUER = "https://token.actions.githubusercontent.com";
const DISCOVERY_URL = "https://token.actions.githubusercontent.com/.well-known/openid-configuration";
const JWKS_URL = "https://token.actions.githubusercontent.com/.well-known/jwks";
const MAX_TOKEN_BYTES = 16 * 1024;
const MAX_TOKEN_LIFETIME_SECONDS = 10 * 60;
const CLOCK_SKEW_SECONDS = 60;

export type GitHubActionsIdentityExpectation = {
  audience: string;
  repository: "ikerato/Autonomiq";
  repositoryId: "1503359773";
  repositoryOwnerId: "371124626";
  ref: "refs/heads/feature/auth-recovery-test";
  sha?: string;
  workflowRef: string;
  jobWorkflowRef?: string;
  eventName?: "workflow_dispatch" | "push";
};

export type GitHubActionsOidcDependencies = {
  fetchImpl?: typeof fetch;
  now?: () => number;
  cryptoImpl?: Crypto;
};

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("jwt_segment_invalid");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonSegment(value: string): Record<string, unknown> {
  const decoded = new TextDecoder().decode(decodeBase64Url(value));
  const parsed = JSON.parse(decoded);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("jwt_json_object_required");
  return parsed as Record<string, unknown>;
}

function exactAudience(value: unknown, expected: string): boolean {
  if (typeof value === "string") return value === expected;
  return Array.isArray(value) && value.length === 1 && value[0] === expected;
}

async function readBoundedResponse(response: Response, maxBytes: number): Promise<string | null> {
  const declared = response.headers.get("content-length");
  if (declared !== null) {
    if (!/^\d+$/.test(declared) || Number(declared) > maxBytes) return null;
  }
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(part.value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function safeIdentityClaims(claims: Record<string, unknown>) {
  return {
    repository: String(claims.repository),
    repositoryId: String(claims.repository_id),
    repositoryOwner: String(claims.repository_owner),
    repositoryOwnerId: String(claims.repository_owner_id),
    repositoryVisibility: String(claims.repository_visibility),
    audience: "autonomiq-development-agent",
    ref: String(claims.ref),
    sha: String(claims.sha),
    workflowRef: String(claims.workflow_ref),
    jobWorkflowRef: typeof claims.job_workflow_ref === "string" ? claims.job_workflow_ref : undefined,
    eventName: String(claims.event_name),
    runId: String(claims.run_id),
    runAttempt: String(claims.run_attempt),
    runnerEnvironment: String(claims.runner_environment),
    jti: String(claims.jti),
    issuedAt: Number(claims.iat),
    expiresAt: Number(claims.exp),
  };
}

export async function verifyGitHubActionsOidcToken(
  token: string,
  expected: GitHubActionsIdentityExpectation,
  dependencies: GitHubActionsOidcDependencies = {},
) {
  const cryptoImpl = dependencies.cryptoImpl ?? crypto;
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const nowSeconds = Math.floor((dependencies.now?.() ?? Date.now()) / 1000);
  const rejected = (reason: string) => ({
    verified: false,
    reason,
    identity: null,
    replayChecked: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  });

  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_BYTES) {
    return rejected("oidc_token_size_invalid");
  }
  if (!expected || typeof expected.audience !== "string" || expected.audience.length < 8 ||
      (expected.sha !== undefined && !/^[a-f0-9]{40}$/.test(expected.sha))) return rejected("oidc_expectation_invalid");

  const parts = token.split(".");
  if (parts.length !== 3) return rejected("oidc_token_format_invalid");

  let header: Record<string, unknown>;
  let claims: Record<string, unknown>;
  let signature: Uint8Array;
  try {
    header = decodeJsonSegment(parts[0]);
    claims = decodeJsonSegment(parts[1]);
    signature = decodeBase64Url(parts[2]);
  } catch {
    return rejected("oidc_token_encoding_invalid");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length < 1 ||
      header.kid.length > 256 || (header.typ !== undefined && header.typ !== "JWT") ||
      header.crit !== undefined || header.jku !== undefined || header.x5u !== undefined ||
      header.jwk !== undefined || signature.length < 256 || signature.length > 512) {
    return rejected("oidc_token_header_invalid");
  }

  let jwks: Record<string, unknown>;
  try {
    const discoveryResponse = await fetchImpl(DISCOVERY_URL, { method: "GET", redirect: "error", headers: { Accept: "application/json" } });
    if (!discoveryResponse.ok) return rejected("oidc_discovery_unavailable");
    const discoveryText = await readBoundedResponse(discoveryResponse, 64 * 1024);
    if (discoveryText === null) return rejected("oidc_discovery_too_large_or_invalid");
    const discovery = JSON.parse(discoveryText);
    if (!discovery || discovery.issuer !== ISSUER || discovery.jwks_uri !== JWKS_URL ||
        !Array.isArray(discovery.id_token_signing_alg_values_supported) ||
        !discovery.id_token_signing_alg_values_supported.includes("RS256")) {
      return rejected("oidc_discovery_trust_mismatch");
    }
    const response = await fetchImpl(JWKS_URL, { method: "GET", redirect: "error", headers: { Accept: "application/json" } });
    if (!response.ok) return rejected("oidc_jwks_unavailable");
    const jwksText = await readBoundedResponse(response, 64 * 1024);
    if (jwksText === null) return rejected("oidc_jwks_too_large_or_invalid");
    const payload = JSON.parse(jwksText);
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.keys) ||
        payload.keys.length > 20) return rejected("oidc_jwks_invalid");
    jwks = payload as Record<string, unknown>;
  } catch {
    return rejected("oidc_jwks_unavailable");
  }

  const matchingKeys = (jwks.keys as Record<string, unknown>[]).filter((candidate) =>
    candidate && candidate.kid === header.kid && candidate.kty === "RSA" &&
    candidate.use === "sig" && candidate.alg === "RS256");
  if (matchingKeys.length !== 1) return rejected("oidc_signing_key_not_found");
  const key = matchingKeys[0];
  try {
    if (typeof key.n !== "string" || decodeBase64Url(key.n).length < 256 ||
        typeof key.e !== "string" || key.e !== "AQAB") return rejected("oidc_rsa_key_strength_invalid");
  } catch {
    return rejected("oidc_rsa_key_invalid");
  }

  let signatureValid = false;
  try {
    const publicKey = await cryptoImpl.subtle.importKey(
      "jwk", key as JsonWebKey, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
    );
    const signatureBuffer = new ArrayBuffer(signature.byteLength);
    new Uint8Array(signatureBuffer).set(signature);
    signatureValid = await cryptoImpl.subtle.verify(
      { name: "RSASSA-PKCS1-v1_5" },
      publicKey,
      signatureBuffer,
      new TextEncoder().encode(parts[0] + "." + parts[1]),
    );
  } catch {
    return rejected("oidc_signature_verification_failed");
  }
  if (!signatureValid) return rejected("oidc_signature_invalid");

  if (claims.iss !== ISSUER) return rejected("oidc_issuer_mismatch");
  if (!exactAudience(claims.aud, expected.audience)) return rejected("oidc_audience_mismatch");
  if (claims.sub !== "repo:ikerato@371124626/Autonomiq@1503359773:ref:refs/heads/feature/auth-recovery-test") {
    return rejected("oidc_subject_mismatch");
  }
  if (claims.repository !== expected.repository || String(claims.repository_id) !== expected.repositoryId ||
      claims.repository_owner !== "ikerato" ||
      String(claims.repository_owner_id) !== expected.repositoryOwnerId ||
      claims.repository_visibility !== "public") {
    return rejected("oidc_repository_mismatch");
  }
  if (claims.ref !== expected.ref || claims.ref_type !== "branch") return rejected("oidc_ref_mismatch");
  if (typeof claims.sha !== "string" || !/^[a-f0-9]{40}$/.test(claims.sha) ||
      (expected.sha !== undefined && claims.sha !== expected.sha)) return rejected("oidc_commit_mismatch");
  if (claims.event_name !== (expected.eventName ?? "workflow_dispatch")) return rejected("oidc_event_not_allowed");
  if (claims.workflow_ref !== expected.workflowRef || claims.workflow_sha !== claims.sha) {
    return rejected("oidc_workflow_mismatch");
  }
  if (expected.jobWorkflowRef !== undefined) {
    if (claims.job_workflow_ref !== expected.jobWorkflowRef || claims.job_workflow_sha !== claims.sha) {
      return rejected("oidc_reusable_workflow_mismatch");
    }
  } else if (claims.job_workflow_ref !== undefined || claims.job_workflow_sha !== undefined) {
    return rejected("oidc_unexpected_reusable_workflow");
  }
  if (claims.runner_environment !== "github-hosted") return rejected("oidc_runner_environment_not_allowed");
  if (typeof claims.run_id !== "string" || !/^\d{1,20}$/.test(claims.run_id) ||
      typeof claims.run_attempt !== "string" || !/^[1-9]\d{0,3}$/.test(claims.run_attempt) ||
      typeof claims.jti !== "string" || claims.jti.length < 8 || claims.jti.length > 256) {
    return rejected("oidc_run_identity_invalid");
  }
  if (typeof claims.iat !== "number" || typeof claims.nbf !== "number" || typeof claims.exp !== "number" ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.nbf) || !Number.isSafeInteger(claims.exp)) {
    return rejected("oidc_time_claims_invalid");
  }
  if (claims.iat > nowSeconds + CLOCK_SKEW_SECONDS ||
      claims.nbf > nowSeconds + CLOCK_SKEW_SECONDS ||
      claims.exp <= nowSeconds - CLOCK_SKEW_SECONDS ||
      claims.exp <= claims.iat || claims.nbf > claims.exp ||
      claims.exp - claims.iat > MAX_TOKEN_LIFETIME_SECONDS) {
    return rejected("oidc_token_expired_or_time_invalid");
  }

  return {
    verified: true,
    reason: null,
    identity: safeIdentityClaims(claims),
    replayChecked: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
    nextGate: "one_time_oidc_jti_ledger_required",
  };
}
