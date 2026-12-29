import { createAutonomyPolicyHandler } from "./autonomy_policy_handler.ts";

const ownerId = "11111111-1111-4111-8111-111111111111";
const signingKey = "synthetic-autonomy-policy-signing-key-with-at-least-32-bytes";
const now = 1800000000000;
const baseEnv: Record<string, string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  PLATFORM_AUTONOMY_POLICY_SIGNING_KEY: signingKey,
  PLATFORM_AUTONOMY_POLICY_ENABLED: "true",
};
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function request(action: string, auth = true, origin = "https://app.example.test") {
  return new Request("https://project.supabase.co/functions/v1/platform-autonomy-policy", {
    method: "POST",
    headers: {
      ...(auth ? { Authorization: "Bearer synthetic-owner-jwt" } : {}),
      Origin: origin, "Content-Type": "application/json",
    },
    body: JSON.stringify(action === "issue" ? { action, commitSha: "a".repeat(40) } : { action }),
  });
}
function fixture(options: { enabled?: boolean; user?: boolean; member?: boolean; env?: Record<string,string>; active?: any } = {}) {
  const values = { ...baseEnv, ...(options.env ?? {}) };
  if (options.enabled === false) values.PLATFORM_AUTONOMY_POLICY_ENABLED = "false";
  const calls: any[] = [];
  let active = options.active ?? null;
  const deps = {
    env: (name: string) => values[name],
    now: () => now,
    crypto,
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: options.user === false ? null : { id: ownerId } }, error: null }) },
    }),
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
              : (active && filters.owner_user_id === ownerId && filters.status === "active" ? active : null),
            error: null,
          }),
        };
        return query;
      },
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push({ type: "rpc", name, args });
        if (name === "issue_platform_autonomy_policy") {
          active = {
            policy_id: args.p_policy_id,
            policy_sha256: args.p_policy_sha256,
            expires_at: args.p_expires_at,
            issued_at: new Date(now).toISOString(),
            status: "active",
          };
          return { data: true, error: null };
        }
        if (name === "revoke_platform_autonomy_policy") {
          const wasActive = !!active;
          active = null;
          return { data: wasActive, error: null };
        }
        return { data: false, error: null };
      },
    }),
  };
  return { deps, calls, getActive: () => active };
}
Deno.test("autonomy policy endpoint is disabled by default and before authentication", async () => {
  const f = fixture({ enabled: false });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("issue"));
  assert(response.status === 503 && f.calls.length === 0, "disabled endpoint must not access auth or storage");
});
Deno.test("autonomy policy endpoint requires a valid bearer session and platform membership", async () => {
  const noBearer = fixture();
  const a = await createAutonomyPolicyHandler(noBearer.deps as any)(request("issue", false));
  const noUser = fixture({ user: false });
  const b = await createAutonomyPolicyHandler(noUser.deps as any)(request("issue"));
  const nonMember = fixture({ member: false });
  const c = await createAutonomyPolicyHandler(nonMember.deps as any)(request("issue"));
  assert(a.status === 401 && b.status === 401 && c.status === 403, "only authenticated platform owner may manage policy");
});
Deno.test("autonomy policy issuance requires an exact owner-approved commit SHA", async () => {
  const f = fixture();
  const response = await createAutonomyPolicyHandler(f.deps as any)(new Request(
    "https://project.supabase.co/functions/v1/platform-autonomy-policy", {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-owner-jwt", Origin: "https://app.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "issue" }),
    },
  ));
  assert(response.status === 400 && f.calls.length === 0,
    "policy issuance without an exact commit SHA must fail before storage access");
});

Deno.test("autonomy policy endpoint rejects invalid actions, extra fields and untrusted origins", async () => {
  const f = fixture();
  const handler = createAutonomyPolicyHandler(f.deps as any);
  const extra = await handler(new Request("https://project.supabase.co/functions/v1/platform-autonomy-policy", {
    method: "POST", headers: { Authorization: "Bearer x", Origin: "https://app.example.test" },
    body: JSON.stringify({ action: "issue", ownerSubject: ownerId }),
  }));
  const badAction = await handler(request("activate"));
  const badOrigin = await handler(request("issue", true, "https://evil.example"));
  assert(extra.status === 400 && badAction.status === 400 && badOrigin.status === 403 && f.calls.length === 0,
    "only exact owner actions and trusted origins are accepted");
});
Deno.test("autonomy policy endpoint fails closed without a server signing key", async () => {
  const f = fixture({ env: { PLATFORM_AUTONOMY_POLICY_SIGNING_KEY: "" } });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("issue"));
  assert(response.status === 503 && !f.calls.some((call) => call.type === "rpc"),
    "missing server signing key prevents policy issuance");
});
Deno.test("OIDC runner attestation remains disabled by default and rejects extra client claims", async () => {
  const f = fixture();
  const handler = createAutonomyPolicyHandler(f.deps as any);
  const disabled = await handler(new Request(
    "https://project.supabase.co/functions/v1/platform-autonomy-policy", {
      method: "POST",
      headers: { Origin: "https://app.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "attest", token: "synthetic-token" }),
    },
  ));
  assert(disabled.status === 503 && f.calls.length === 0,
    "OIDC attestation must remain disabled and must not query or mutate policy state");

  const extraClaim = await handler(new Request(
    "https://project.supabase.co/functions/v1/platform-autonomy-policy", {
      method: "POST",
      headers: { Origin: "https://app.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "attest", token: "synthetic-token", sandboxVerified: true }),
    },
  ));
  assert(extraClaim.status === 400 && f.calls.length === 0,
    "client-supplied sandbox claims must be rejected before any database access");
});

Deno.test("autonomy policy issuance creates a bounded owner-bound signed policy without enabling execution", async () => {
  const f = fixture();
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("issue"));
  const body = await response.json();
  assert(response.status === 201 && body.success === true, "active owner can issue a bounded policy");
  const policy = body.policy;
  assert(policy.ownerSubject === ownerId && policy.repository === "ikerato/Autonomiq" &&
    policy.branch === "feature/auth-recovery-test", "policy is bound to the authenticated owner, repo and branch");
  assert(policy.sourceCommitSha === "a".repeat(40), "policy is bound to the exact commit approved by the owner request");
  assert(policy.maxTasksPerRun === 1 && policy.maxFilesPerTask === 1 &&
    policy.maxChangedLines === 40 && policy.maxRetries === 1, "policy limits are fixed by server");
  assert(JSON.stringify(policy.allowedPathPrefixes) === JSON.stringify(["docs/","tests/","scripts/development-agent/"]) &&
    JSON.stringify(policy.allowedOperations) === JSON.stringify(["isolated_patch","run_tests","generate_report"]),
    "policy scope is fixed by server allowlists");
  assert(policy.expiresAt - policy.issuedAt === 30 * 24 * 60 * 60 * 1000 &&
    /^[A-F0-9]{32}$/.test(policy.policyId.slice(4)) && /^[a-f0-9]{64}$/.test(policy.signature),
    "policy has a bounded lifetime and cryptographic identifiers");
  const fields = ["version","policyId","repository","branch","sourceCommitSha","ownerSubject","issuedAt","expiresAt",
    "maxTasksPerRun","maxFilesPerTask","maxChangedLines","maxRetries","allowedPathPrefixes","allowedOperations"];
  const payload = JSON.stringify(Object.fromEntries(fields.map((key) => [key, policy[key]])));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(signingKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(policy.signature.match(/.{2}/g).map((part: string) => parseInt(part, 16)));
  assert(await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(payload)),
    "policy HMAC must verify with server-only synthetic key");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false &&
    body.approvalRequired === false, "issuing a policy never executes tasks or changes repository");
  const rpc = f.calls.find((call) => call.type === "rpc" && call.name === "issue_platform_autonomy_policy");
  assert(rpc?.args.p_owner_user_id === ownerId && rpc.args.p_policy_payload.signature === policy.signature &&
    rpc.args.p_policy_sha256 === body.policySha256, "server persists policy hash and signed policy under owner identity");
});
Deno.test("autonomy policy status returns metadata only and never grants execution", async () => {
  const active = { policy_id: "AUP-ABCDEF0123456789ABCDEF0123456789",
    policy_sha256: "a".repeat(64), expires_at: new Date(now + 60000).toISOString(), status: "active" };
  const f = fixture({ active });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("status"));
  const body = await response.json();
  assert(response.status === 200 && body.active === true && body.policyId === active.policy_id,
    "owner can inspect active policy metadata");
  assert(body.policy === undefined && body.executionAllowed === false && body.sideEffectsPerformed === false,
    "status must not disclose signed policy or enable execution");
});
Deno.test("autonomy policy status reports expired policy as inactive", async () => {
  const f = fixture({ active: { policy_id: "AUP-EXPIRED", policy_sha256: "b".repeat(64),
    expires_at: new Date(now - 1).toISOString(), status: "active" } });
  const body = await (await createAutonomyPolicyHandler(f.deps as any)(request("status"))).json();
  assert(body.active === false && body.policyId === null, "expired policy is not reported active");
});
Deno.test("autonomy policy can be revoked by its authenticated owner", async () => {
  const f = fixture({ active: { policy_id: "AUP-ACTIVE", status: "active" } });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("revoke"));
  const body = await response.json();
  assert(response.status === 200 && body.revoked === true &&
    body.executionAllowed === false && body.sideEffectsPerformed === false,
    "owner can revoke the policy without invoking a runner");
  assert(f.calls.some((call) => call.type === "rpc" && call.name === "revoke_platform_autonomy_policy" &&
    call.args.p_owner_user_id === ownerId), "revocation is scoped to authenticated owner");
});
Deno.test("autonomy policy endpoint rejects non-POST methods and missing allowed-origin configuration", async () => {
  const f = fixture();
  const handler = createAutonomyPolicyHandler(f.deps as any);
  const get = await handler(new Request("https://project.supabase.co/functions/v1/platform-autonomy-policy", { method: "GET" }));
  const missingOrigins = fixture({ env: { APP_ALLOWED_ORIGINS: "" } });
  const missingOriginsResponse = await createAutonomyPolicyHandler(missingOrigins.deps as any)(request("issue"));
  assert(get.status === 405 && missingOriginsResponse.status === 503,
    "unsupported method and missing CORS allowlist must fail closed");
});


Deno.test("autonomy policy verification checks persisted owner binding, active membership, expiry and server signature without enabling execution", async () => {
  const policy: Record<string, unknown> = {
    version: 1,
    policyId: "AUP-ABCDEF0123456789ABCDEF0123456789",
    repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test",
    sourceCommitSha: "a".repeat(40),
    ownerSubject: ownerId,
    issuedAt: now - 1000,
    expiresAt: now + 60_000,
    maxTasksPerRun: 1,
    maxFilesPerTask: 1,
    maxChangedLines: 40,
    maxRetries: 1,
    allowedPathPrefixes: ["docs/","tests/","scripts/development-agent/"],
    allowedOperations: ["isolated_patch","run_tests","generate_report"],
  };
  const ordered = JSON.stringify(Object.fromEntries([
    "version","policyId","repository","branch","sourceCommitSha","ownerSubject","issuedAt","expiresAt",
    "maxTasksPerRun","maxFilesPerTask","maxChangedLines","maxRetries","allowedPathPrefixes","allowedOperations",
  ].map((key) => [key, (policy as any)[key]])));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(signingKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  policy.signature = Array.from(new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(ordered),
  )), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const record = JSON.stringify({ ...policy });
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(record))),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  const active = {
    policy_id: policy.policyId, owner_user_id: ownerId, policy_sha256: digest,
    policy_payload: policy, issued_at: new Date(Number(policy.issuedAt)).toISOString(),
    expires_at: new Date(Number(policy.expiresAt)).toISOString(), status: "active", revoked_at: null,
  };
  const f = fixture({ active });
  const response = await createAutonomyPolicyHandler(f.deps as any)(request("verify"));
  const body = await response.json();
  assert(response.status === 200 && body.verified === true, "valid server-stored policy verifies");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false &&
    body.nextGate === "trusted_sandbox_attestation_required", "policy verification never enables runner execution");
  assert(f.calls.some((call) => call.type === "select" && call.table === "platform_autonomy_policies" &&
    call.columns.includes("policy_payload")), "verification reads the server-side policy ledger");
});

Deno.test("autonomy policy verification fails closed for altered, revoked, expired and absent policy", async () => {
  const base = {
    version: 1, policyId: "AUP-ABCDEF0123456789ABCDEF0123456789",
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test", ownerSubject: ownerId,
    issuedAt: now - 1000, expiresAt: now + 60_000, maxTasksPerRun: 1, maxFilesPerTask: 1,
    maxChangedLines: 40, maxRetries: 1, allowedPathPrefixes: ["docs/","tests/","scripts/development-agent/"],
    allowedOperations: ["isolated_patch","run_tests","generate_report"], signature: "0".repeat(64),
  };
  const revoked = fixture({ active: { ...base, policy_id: base.policyId, owner_user_id: ownerId,
    policy_sha256: "a".repeat(64), policy_payload: base, issued_at: new Date(now-1000).toISOString(),
    expires_at: new Date(now+60000).toISOString(), status: "revoked", revoked_at: new Date(now).toISOString() } });
  const missing = fixture();
  const tampered = fixture({ active: { ...revoked.getActive(), status: "active", revoked_at: null } });
  const expired = fixture({ active: { ...revoked.getActive(), status: "active", revoked_at: null,
    expires_at: new Date(now-1).toISOString() } });
  for (const f of [revoked, missing, tampered, expired]) {
    const body = await (await createAutonomyPolicyHandler(f.deps as any)(request("verify"))).json();
    assert(body.verified === false && body.executionAllowed === false,
      "revoked, absent, modified or expired policy must never verify");
  }
});

Deno.test("autonomy policy verification rejects requests that attempt to supply runtime or task claims", async () => {
  const f = fixture();
  const response = await createAutonomyPolicyHandler(f.deps as any)(new Request(
    "https://project.supabase.co/functions/v1/platform-autonomy-policy", {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-owner-jwt", Origin: "https://app.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", runtime: { isolatedCheckout: true }, executionAllowed: true }),
    },
  ));
  assert(response.status === 400 && f.calls.length === 0, "client cannot self-assert runtime or task context");
});
