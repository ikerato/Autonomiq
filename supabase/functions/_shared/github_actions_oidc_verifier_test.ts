import { verifyGitHubActionsOidcToken } from "./github_actions_oidc_verifier.ts";

const now = 1_800_000_000_000;
const nowSeconds = Math.floor(now / 1000);
const expected = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq" as const,
  repositoryId: "1503359773" as const,
  repositoryOwnerId: "371124626" as const,
  ref: "refs/heads/feature/auth-recovery-test" as const,
  sha: "a".repeat(40),
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test" as const,
};

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeJson(value: unknown) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function fixture(claimOverrides: Record<string, unknown> = {}) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const kid = "synthetic-github-oidc-key";
  const publicJwk = { ...jwk, kid, alg: "RS256", use: "sig" };
  const claims = {
    iss: "https://token.actions.githubusercontent.com",
    aud: expected.audience,
    sub: "repo:ikerato@371124626/Autonomiq@1503359773:ref:refs/heads/feature/auth-recovery-test",
    repository: expected.repository,
    repository_id: expected.repositoryId,
    repository_owner: "ikerato",
    repository_owner_id: expected.repositoryOwnerId,
    repository_visibility: "public",
    ref: expected.ref,
    ref_type: "branch",
    sha: expected.sha,
    event_name: "workflow_dispatch",
    workflow_ref: expected.workflowRef,
    workflow_sha: expected.sha,
    runner_environment: "github-hosted",
    run_id: "52550000000",
    run_attempt: "1",
    jti: "synthetic-jti-123456789",
    iat: nowSeconds - 10,
    nbf: nowSeconds - 10,
    exp: nowSeconds + 240,
    ...claimOverrides,
  };
  const header = encodeJson({ alg: "RS256", kid, typ: "JWT" });
  const payload = encodeJson(claims);
  const signingInput = header + "." + payload;
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" }, pair.privateKey, new TextEncoder().encode(signingInput),
  ));
  const token = signingInput + "." + base64Url(signature);
  const fetchImpl = async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "https://token.actions.githubusercontent.com/.well-known/openid-configuration") {
      const body = JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      });
      return new Response(body, { status: 200, headers: {
        "content-type": "application/json",
        "content-length": String(new TextEncoder().encode(body).length),
      } });
    }
    if (url === "https://token.actions.githubusercontent.com/.well-known/jwks") {
      const body = JSON.stringify({ keys: [publicJwk] });
      return new Response(body, { status: 200, headers: {
        "content-type": "application/json",
        "content-length": String(new TextEncoder().encode(body).length),
      } });
    }
    return new Response("not found", { status: 404 });
  };
  return { token, pair, kid, publicJwk, fetchImpl };
}

Deno.test("GitHub Actions OIDC verifier accepts a signed token bound to the exact repo, branch, SHA and workflow", async () => {
  const f = await fixture();
  const result = await verifyGitHubActionsOidcToken(f.token, expected, { fetchImpl: f.fetchImpl, now: () => now });
  if (!result.verified) throw new Error("expected valid OIDC token, got " + result.reason);
  if (result.identity?.repository !== expected.repository ||
      result.identity?.repositoryId !== expected.repositoryId ||
      result.identity?.sha !== expected.sha ||
      result.identity?.runId !== "52550000000") {
    throw new Error("verified identity claims were not preserved");
  }
  if (result.replayChecked !== false || result.executionAllowed !== false ||
      result.sideEffectsPerformed !== false || !("nextGate" in result) || result.nextGate !== "one_time_oidc_jti_ledger_required") {
    throw new Error("OIDC verification must not authorize execution or claim replay protection");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects mismatched workflow, event, repository, branch, SHA and audience", async () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ["workflow", { workflow_ref: ".github/workflows/other.yml@refs/heads/feature/auth-recovery-test" }],
    ["event", { event_name: "push" }],
    ["repository", { repository_id: "1" }],
    ["repository name", { repository: "attacker/Other" }],
    ["branch", { ref: "refs/heads/main" }],
    ["commit", { sha: "b".repeat(40) }],
    ["audience", { aud: "another-service" }],
    ["runner", { runner_environment: "self-hosted" }],
    ["subject", { sub: "repo:attacker/repo:ref:refs/heads/main" }],
    ["owner id", { repository_owner_id: "1" }],
    ["visibility", { repository_visibility: "private" }],
    ["workflow SHA", { workflow_sha: "b".repeat(40) }],
  ];
  for (const [name, overrides] of cases) {
    const f = await fixture(overrides);
    const result = await verifyGitHubActionsOidcToken(f.token, expected, { fetchImpl: f.fetchImpl, now: () => now });
    if (result.verified) throw new Error("mismatched " + name + " must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects expired, future, overlong and malformed time claims", async () => {
  const cases = [
    { iat: nowSeconds - 1000, nbf: nowSeconds - 1000, exp: nowSeconds - 100 },
    { iat: nowSeconds + 120, nbf: nowSeconds + 120, exp: nowSeconds + 240 },
    { iat: nowSeconds - 1000, nbf: nowSeconds - 1000, exp: nowSeconds + 1000 },
    { iat: "not-a-number" },
  ];
  for (const overrides of cases) {
    const f = await fixture(overrides);
    const result = await verifyGitHubActionsOidcToken(f.token, expected, { fetchImpl: f.fetchImpl, now: () => now });
    if (result.verified) throw new Error("invalid token time claims must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects unknown signing keys and invalid signatures", async () => {
  const f = await fixture();
  const wrongKey = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"],
  ) as CryptoKeyPair;
  const header = encodeJson({ alg: "RS256", kid: f.kid, typ: "JWT" });
  const payload = f.token.split(".")[1];
  const signingInput = header + "." + payload;
  const wrongSignature = new Uint8Array(await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" }, wrongKey.privateKey, new TextEncoder().encode(signingInput),
  ));
  const invalidSignatureToken = signingInput + "." + base64Url(wrongSignature);
  const invalid = await verifyGitHubActionsOidcToken(invalidSignatureToken, expected, { fetchImpl: f.fetchImpl, now: () => now });
  if (invalid.verified || invalid.reason !== "oidc_signature_invalid") {
    throw new Error("a token signed by an unrelated key must be rejected");
  }
  const tokenParts = f.token.split(".");
  const unknownKidToken = encodeJson({ alg: "RS256", kid: "unknown-kid", typ: "JWT" }) + "." + tokenParts[1] + "." + tokenParts[2];
  const unknown = await verifyGitHubActionsOidcToken(unknownKidToken, expected, { fetchImpl: f.fetchImpl, now: () => now });
  if (unknown.verified || unknown.reason !== "oidc_signing_key_not_found") {
    throw new Error("unknown signing key must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier fails closed when JWKS cannot be retrieved", async () => {
  const f = await fixture();
  const result = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async (input: RequestInfo | URL) => String(input).endsWith("openid-configuration")
      ? new Response(JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      }), { status: 200 })
      : new Response("unavailable", { status: 503 }),
  });
  if (result.verified || result.reason !== "oidc_jwks_unavailable") {
    throw new Error("JWKS outage must fail closed");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects HTTP redirects for discovery and JWKS", async () => {
  const f = await fixture();
  const redirectedDiscovery = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async () => Response.redirect("https://attacker.example/oidc", 302),
  });
  if (redirectedDiscovery.verified) throw new Error("OIDC discovery redirects must be rejected");

  const redirectedJwks = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async (input: RequestInfo | URL) => String(input).endsWith("openid-configuration")
      ? new Response(JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      }), { status: 200 })
      : Response.redirect("https://attacker.example/keys", 302),
  });
  if (redirectedJwks.verified) throw new Error("JWKS redirects must be rejected");
});

Deno.test("GitHub Actions OIDC verifier enforces streamed response size limits without content-length", async () => {
  const f = await fixture();
  const result = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(64 * 1024));
        controller.enqueue(new Uint8Array(64 * 1024));
        controller.close();
      },
    }), { status: 200 }),
  });
  if (result.verified || result.reason !== "oidc_discovery_too_large_or_invalid") {
    throw new Error("oversized streamed discovery response must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects a discovery document that redirects trust or changes algorithms", async () => {
  const f = await fixture();
  const result = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async (input: RequestInfo | URL) => String(input).endsWith("openid-configuration")
      ? new Response(JSON.stringify({
        issuer: "https://attacker.example",
        jwks_uri: "https://attacker.example/keys",
        id_token_signing_alg_values_supported: ["ES256"],
      }), { status: 200 })
      : new Response(JSON.stringify({ keys: [f.publicJwk] }), { status: 200 }),
  });
  if (result.verified || result.reason !== "oidc_discovery_trust_mismatch") {
    throw new Error("untrusted OIDC discovery metadata must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects weak or ambiguous signing keys", async () => {
  const f = await fixture();
  const weakKey = { ...f.publicJwk, n: "AQAB" };
  const weak = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async (input: RequestInfo | URL) => String(input).endsWith("openid-configuration")
      ? new Response(JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      }), { status: 200 })
      : new Response(JSON.stringify({ keys: [weakKey] }), { status: 200 }),
  });
  if (weak.verified || weak.reason !== "oidc_rsa_key_strength_invalid") {
    throw new Error("weak RSA signing keys must be rejected");
  }
  const duplicate = await verifyGitHubActionsOidcToken(f.token, expected, {
    now: () => now,
    fetchImpl: async (input: RequestInfo | URL) => String(input).endsWith("openid-configuration")
      ? new Response(JSON.stringify({
        issuer: "https://token.actions.githubusercontent.com",
        jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
        id_token_signing_alg_values_supported: ["RS256"],
      }), { status: 200 })
      : new Response(JSON.stringify({ keys: [f.publicJwk, f.publicJwk] }), { status: 200 }),
  });
  if (duplicate.verified || duplicate.reason !== "oidc_signing_key_not_found") {
    throw new Error("ambiguous signing key IDs must be rejected");
  }
});

Deno.test("GitHub Actions OIDC verifier rejects malformed and oversized declared metadata content lengths", async () => {
  const f = await fixture();
  const validDiscovery = JSON.stringify({
    issuer: "https://token.actions.githubusercontent.com",
    jwks_uri: "https://token.actions.githubusercontent.com/.well-known/jwks",
    id_token_signing_alg_values_supported: ["RS256"],
  });
  for (const declaredLength of ["not-a-number", "999999999"]) {
    const result = await verifyGitHubActionsOidcToken(f.token, expected, {
      now: () => now,
      fetchImpl: async () => new Response(validDiscovery, {
        status: 200,
        headers: { "content-length": declaredLength },
      }),
    });
    if (result.verified || result.reason !== "oidc_discovery_too_large_or_invalid") {
      throw new Error("malformed or oversized content-length must be rejected");
    }
  }
});



Deno.test("GitHub Actions OIDC verifier accepts only a direct workflow_dispatch identity without reusable-workflow claims", async () => {
  const directExpected = {
    ...expected,
    eventName: "workflow_dispatch" as const,
  };
  const direct = await fixture({
    event_name: "workflow_dispatch",
    workflow_ref: expected.workflowRef,
    workflow_sha: expected.sha,
  });
  const accepted = await verifyGitHubActionsOidcToken(direct.token, directExpected, {
    fetchImpl: direct.fetchImpl,
    now: () => now,
  });
  if (!accepted.verified || accepted.identity?.eventName !== "workflow_dispatch" ||
      accepted.identity?.workflowRef !== expected.workflowRef ||
      accepted.identity?.jobWorkflowRef !== undefined) {
    throw new Error("direct manual dispatch must bind the agent workflow and omit reusable-workflow claims");
  }

  const unexpectedReusable = await fixture({
    event_name: "workflow_dispatch",
    workflow_ref: expected.workflowRef,
    workflow_sha: expected.sha,
    job_workflow_ref: "ikerato/Autonomiq/.github/workflows/other.yml@refs/heads/feature/auth-recovery-test",
    job_workflow_sha: expected.sha,
  });
  const rejected = await verifyGitHubActionsOidcToken(unexpectedReusable.token, directExpected, {
    fetchImpl: unexpectedReusable.fetchImpl,
    now: () => now,
  });
  if (rejected.verified || rejected.reason !== "oidc_unexpected_reusable_workflow") {
    throw new Error("direct dispatch carrying reusable-workflow claims must be rejected");
  }

  const wrongWorkflow = await fixture({
    event_name: "workflow_dispatch",
    workflow_ref: "ikerato/Autonomiq/.github/workflows/attacker.yml@refs/heads/feature/auth-recovery-test",
    workflow_sha: expected.sha,
  });
  const workflowRejected = await verifyGitHubActionsOidcToken(wrongWorkflow.token, directExpected, {
    fetchImpl: wrongWorkflow.fetchImpl,
    now: () => now,
  });
  if (workflowRejected.verified || workflowRejected.reason !== "oidc_workflow_mismatch") {
    throw new Error("direct dispatch must reject a token minted for a different workflow file");
  }

  const wrongEvent = await fixture({
    event_name: "push",
    workflow_ref: expected.workflowRef,
    workflow_sha: expected.sha,
  });
  const eventRejected = await verifyGitHubActionsOidcToken(wrongEvent.token, directExpected, {
    fetchImpl: wrongEvent.fetchImpl,
    now: () => now,
  });
  if (eventRejected.verified || eventRejected.reason !== "oidc_event_not_allowed") {
    throw new Error("direct dispatch policy must reject a push event");
  }
});

Deno.test("GitHub Actions OIDC verifier binds reusable caller and called workflow identities independently", async () => {
  const callerWorkflowRef = "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test";
  const calledWorkflowRef = expected.workflowRef;
  const reusableExpected = {
    ...expected,
    workflowRef: callerWorkflowRef,
    jobWorkflowRef: calledWorkflowRef,
    eventName: "push" as const,
  };
  const valid = await fixture({
    event_name: "push",
    workflow_ref: callerWorkflowRef,
    job_workflow_ref: calledWorkflowRef,
    job_workflow_sha: expected.sha,
  });
  const result = await verifyGitHubActionsOidcToken(valid.token, reusableExpected, {
    fetchImpl: valid.fetchImpl,
    now: () => now,
  });
  if (!result.verified || result.identity?.workflowRef !== callerWorkflowRef ||
      result.identity?.jobWorkflowRef !== calledWorkflowRef) {
    throw new Error("reusable workflow must preserve and verify caller and called workflow identities");
  }

  const invalidCases: Array<[string, Record<string, unknown>]> = [
    ["wrong caller workflow", { workflow_ref: calledWorkflowRef }],
    ["wrong called workflow", { job_workflow_ref: "attacker/repo/.github/workflows/agent.yml@refs/heads/main" }],
    ["wrong called workflow SHA", { job_workflow_sha: "b".repeat(40) }],
    ["missing called workflow", { job_workflow_ref: undefined, job_workflow_sha: undefined }],
  ];
  for (const [name, overrides] of invalidCases) {
    const candidate = await fixture({
      event_name: "push",
      workflow_ref: callerWorkflowRef,
      job_workflow_ref: calledWorkflowRef,
      job_workflow_sha: expected.sha,
      ...overrides,
    });
    const rejected = await verifyGitHubActionsOidcToken(candidate.token, reusableExpected, {
      fetchImpl: candidate.fetchImpl,
      now: () => now,
    });
    if (rejected.verified) throw new Error(name + " must be rejected");
  }

  const unexpectedReusable = await fixture({
    job_workflow_ref: calledWorkflowRef,
    job_workflow_sha: expected.sha,
  });
  const rejected = await verifyGitHubActionsOidcToken(unexpectedReusable.token, expected, {
    fetchImpl: unexpectedReusable.fetchImpl,
    now: () => now,
  });
  if (rejected.verified || rejected.reason !== "oidc_unexpected_reusable_workflow") {
    throw new Error("standalone identity policy must reject an unbound reusable workflow");
  }
});
