import { createAutonomyPolicyHandler } from "./autonomy_policy_handler.ts";

const now = 1_800_000_000_000;
const nowSeconds = Math.floor(now / 1000);
const ownerId = "11111111-1111-4111-8111-111111111111";
const signingKey = "synthetic-autonomy-policy-signing-key-with-at-least-32-bytes";
const repoName = "ikerato/Autonomiq";
const branch = "feature/auth-recovery-test";
const workflowRef = "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test";
const audience = "autonomiq-development-agent";
const policyFields = [
  "version", "policyId", "repository", "branch", "sourceCommitSha", "ownerSubject", "issuedAt", "expiresAt",
  "maxTasksPerRun", "maxFilesPerTask", "maxChangedLines", "maxRetries", "allowedPathPrefixes", "allowedOperations",
];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function encodeJson(value: unknown) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function signedPolicy(overrides: Record<string, unknown> = {}) {
  const policy: Record<string, unknown> = {
    version: 1,
    policyId: "AUP-ABCDEF0123456789ABCDEF0123456789",
    repository: repoName,
    branch,
    sourceCommitSha: "a".repeat(40),
    ownerSubject: ownerId,
    issuedAt: now - 1000,
    expiresAt: now + 60 * 60 * 1000,
    maxTasksPerRun: 1,
    maxFilesPerTask: 1,
    maxChangedLines: 40,
    maxRetries: 1,
    allowedPathPrefixes: ["docs/", "tests/", "scripts/development-agent/"],
    allowedOperations: ["isolated_patch", "run_tests", "generate_report"],
    ...overrides,
  };
  const ordered = JSON.stringify(Object.fromEntries(policyFields.map((field) => [field, policy[field]])));
  const hmac = await crypto.subtle.importKey("raw", new TextEncoder().encode(signingKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  policy.signature = hex(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(ordered))));
  const record = JSON.stringify({ ...Object.fromEntries(policyFields.map((field) => [field, policy[field]])), signature: policy.signature });
  const digest = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(record))));
  return {
    policy_id: policy.policyId,
    owner_user_id: ownerId,
    policy_sha256: digest,
    policy_payload: policy,
    issued_at: new Date(Number(policy.issuedAt)).toISOString(),
    expires_at: new Date(Number(policy.expiresAt)).toISOString(),
    status: "active",
    revoked_at: null,
  };
}
async function oidcToken(overrides: Record<string, unknown> = {}) {
  const pair = await crypto.subtle.generateKey({
    name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256",
  }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const kid = "synthetic-runner-key";
  const publicJwk = { ...jwk, kid, alg: "RS256", use: "sig" };
  const claims = {
    iss: "https://token.actions.githubusercontent.com",
    aud: audience,
    sub: "repo:ikerato@371124626/Autonomiq@1503359773:ref:refs/heads/feature/auth-recovery-test",
    repository: repoName,
    repository_id: "1503359773",
    repository_owner: "ikerato",
    repository_owner_id: "371124626",
    repository_visibility: "public",
    ref: "refs/heads/feature/auth-recovery-test",
    ref_type: "branch",
    sha: "a".repeat(40),
    event_name: "workflow_dispatch",
    workflow_ref: workflowRef,
    workflow_sha: "a".repeat(40),
    runner_environment: "github-hosted",
    run_id: "52550000000",
    run_attempt: "1",
    jti: "synthetic-runner-jti-123456789",
    iat: nowSeconds - 10,
    nbf: nowSeconds - 10,
    exp: nowSeconds + 240,
    ...overrides,
  };
  const header = encodeJson({ alg: "RS256", kid, typ: "JWT" });
  const payload = encodeJson(claims);
  const input = header + "." + payload;
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" }, pair.privateKey, new TextEncoder().encode(input),
  ));
  const token = input + "." + base64Url(signature);
  const fetchImpl = async (url: RequestInfo | URL) => {
    const value = String(url);
    if (value === "https://token.actions.githubusercontent.com/.well-known/openid-configuration") {
      return new Response(JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      }), { status: 200 });
    }
    if (value === "https://token.actions.githubusercontent.com/.well-known/jwks") {
      return new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  };
  return { token, fetchImpl };
}
function request(body: unknown) {
  return new Request("https://project.supabase.co/functions/v1/platform-autonomy-policy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
async function fixture(options: {
  enabled?: boolean;
  oidcEnabled?: boolean;
  active?: any;
  member?: boolean;
  rpcData?: unknown;
  rpcError?: any;
  claims?: Record<string, unknown>;
} = {}) {
  const active = options.active === undefined ? await signedPolicy() : options.active;
  const calls: any[] = [];
  const values: Record<string, string> = {
    APP_ALLOWED_ORIGINS: "https://app.example.test",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-role",
    PLATFORM_AUTONOMY_POLICY_SIGNING_KEY: signingKey,
    PLATFORM_AUTONOMY_POLICY_ENABLED: options.enabled === false ? "false" : "true",
    PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED: options.oidcEnabled === false ? "false" : "true",
  };
  const token = await oidcToken(options.claims);
  const deps = {
    env: (name: string) => values[name],
    now: () => now,
    fetchImpl: token.fetchImpl,
    crypto,
    createUserClient: () => { throw new Error("OIDC attestation must not require a Supabase user session"); },
    createAdmin: () => ({
      from: (table: string) => {
        let filters: Record<string, unknown> = {};
        const query: any = {
          select(columns: string) { calls.push({ type: "select", table, columns }); return query; },
          eq(column: string, value: unknown) { filters[column] = value; return query; },
          is(column: string, value: null) { filters[column] = value; return query; },
          maybeSingle: async () => ({
            data: table === "platform_memberships"
              ? (options.member === false ? null : { user_id: ownerId })
              : (active && filters.status === "active" &&
                (filters.owner_user_id === undefined || filters.owner_user_id === ownerId) ? active : null),
            error: null,
          }),
        };
        return query;
      },
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push({ type: "rpc", name, args });
        return { data: options.rpcData === undefined ? true : options.rpcData, error: options.rpcError ?? null };
      },
    }),
  };
  return { deps, calls, token: token.token, active };
}

Deno.test("OIDC runner attestation is disabled unless the separate server gate is enabled", async () => {
  const f = await fixture({ oidcEnabled: false });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request({ action: "attest", token: f.token }));
  assert(response.status === 503 && f.calls.length === 0, "OIDC attestation gate must fail closed");
});

Deno.test("valid GitHub OIDC identity is bound to the active owner policy and recorded once without execution", async () => {
  const f = await fixture();
  const response = await createAutonomyPolicyHandler(f.deps as any)(request({ action: "attest", token: f.token }));
  const body = await response.json();
  assert(response.status === 201 && body.attested === true && body.replayChecked === true,
    "valid runner identity must be recorded");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false &&
    body.nextGate === "isolated_writer_workspace_not_enabled", "attestation must never enable a writer");
  const rpc = f.calls.find((call) => call.type === "rpc" && call.name === "record_platform_autonomy_runner_attestation");
  assert(rpc && rpc.args.p_policy_id === f.active.policy_id && rpc.args.p_owner_user_id === ownerId,
    "attestation must be linked to the active owner policy");
  assert(rpc.args.p_commit_sha === "a".repeat(40) && rpc.args.p_workflow_sha === "a".repeat(40) &&
    rpc.args.p_event_name === "workflow_dispatch" && rpc.args.p_runner_environment === "github-hosted",
    "only signed GitHub workflow identity claims may be persisted");
  assert(rpc.args.p_jti === "synthetic-runner-jti-123456789", "unique token identifier must be recorded for replay protection");
  assert(!JSON.stringify(rpc.args).includes(f.token), "raw OIDC token must never be persisted");
  assert(f.calls.some((call) => call.type === "select" && call.table === "platform_memberships"),
    "active platform owner membership must be checked");
});

Deno.test("OIDC runner attestation rejects missing, revoked, expired and tampered policy", async () => {
  const absent = await fixture({ active: null });
  const absentResponse = await createAutonomyPolicyHandler(absent.deps as any)(request({ action: "attest", token: absent.token }));
  assert(absentResponse.status === 409 && !absent.calls.some((call) => call.type === "rpc"),
    "no active policy must block attestation");
  const revokedPolicy = { ...await signedPolicy(), status: "revoked", revoked_at: new Date(now).toISOString() };
  const revoked = await fixture({ active: revokedPolicy });
  const revokedResponse = await createAutonomyPolicyHandler(revoked.deps as any)(request({ action: "attest", token: revoked.token }));
  assert(revokedResponse.status === 409 && !revoked.calls.some((call) => call.type === "rpc"),
    "revoked policy must block attestation");
  const expiredPolicy = await signedPolicy({ issuedAt: now - 60 * 60 * 1000, expiresAt: now - 1 });
  const expired = await fixture({ active: expiredPolicy });
  const expiredResponse = await createAutonomyPolicyHandler(expired.deps as any)(request({ action: "attest", token: expired.token }));
  assert(expiredResponse.status === 409 && !expired.calls.some((call) => call.type === "rpc"),
    "expired policy must block attestation");
  const tamperedPolicy = await signedPolicy();
  tamperedPolicy.policy_payload.maxChangedLines = 999;
  const tampered = await fixture({ active: tamperedPolicy });
  const tamperedResponse = await createAutonomyPolicyHandler(tampered.deps as any)(request({ action: "attest", token: tampered.token }));
  assert(tamperedResponse.status === 409 && !tampered.calls.some((call) => call.type === "rpc"),
    "tampered policy must block attestation");
});

Deno.test("OIDC runner attestation rejects inactive owner membership and duplicate/replayed token IDs", async () => {
  const noMember = await fixture({ member: false });
  const noMemberResponse = await createAutonomyPolicyHandler(noMember.deps as any)(request({ action: "attest", token: noMember.token }));
  assert(noMemberResponse.status === 403 && !noMember.calls.some((call) => call.type === "rpc"),
    "inactive owner membership must block attestation");
  const replay = await fixture({ rpcData: false });
  const replayResponse = await createAutonomyPolicyHandler(replay.deps as any)(request({ action: "attest", token: replay.token }));
  assert(replayResponse.status === 409, "duplicate jti or run identity must be rejected");
  const body = await replayResponse.json();
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "replayed OIDC identity must not grant execution");
});

Deno.test("OIDC runner attestation rejects a commit not explicitly bound by the owner policy", async () => {
  const wrongCommit = await fixture({ claims: { sha: "b".repeat(40), workflow_sha: "b".repeat(40) } });
  const response = await createAutonomyPolicyHandler(wrongCommit.deps as any)(request({
    action: "attest", token: wrongCommit.token,
  }));
  assert(response.status === 409 && !wrongCommit.calls.some((call) => call.type === "rpc"),
    "a valid GitHub identity for a different commit must not consume the policy or attest");
});

Deno.test("OIDC runner attestation rejects wrong workflow event and extra request claims", async () => {
  const wrongEvent = await fixture({ claims: { event_name: "push" } });
  const eventResponse = await createAutonomyPolicyHandler(wrongEvent.deps as any)(request({ action: "attest", token: wrongEvent.token }));
  assert(eventResponse.status === 401 && !wrongEvent.calls.some((call) => call.type === "rpc"),
    "push event must not attest");
  const extra = await fixture();
  const extraResponse = await createAutonomyPolicyHandler(extra.deps as any)(request({
    action: "attest", token: extra.token, executionAllowed: true,
  }));
  assert(extraResponse.status === 400 && extra.calls.length === 0,
    "caller cannot self-assert execution or add claims outside the signed token");
});
