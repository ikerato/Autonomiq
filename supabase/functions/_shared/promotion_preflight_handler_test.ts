import { createPromotionPreflightHandler } from "./promotion_preflight_handler.ts";

const ownerId = "11111111-1111-4111-8111-111111111111";
const baseSha = "a".repeat(40);
const now = 1800000000000;
const path = "scripts/development-agent/example.cjs";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const proposal = {
  version: 1,
  proposalId: "PROP-PREFLIGHT-001",
  repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test",
  baseSha,
  taskId: "DEVAGENT-PREFLIGHT-001",
  summary: "Prepare one isolated source change for owner review.",
  path,
  baseBlobSha: "b".repeat(40),
  unifiedDiff: [
    `diff --git a/${path} b/${path}`,
    "index 1111111..2222222 100644",
    `--- a/${path}`,
    `+++ b/${path}`,
    "@@ -1 +1 @@",
    "-old",
    "+new",
  ].join("\n"),
};
const proposalPayload = {
  version: proposal.version, proposalId: proposal.proposalId,
  repository: proposal.repository, branch: proposal.branch, baseSha: proposal.baseSha,
  taskId: proposal.taskId, summary: proposal.summary, path: proposal.path,
  baseBlobSha: proposal.baseBlobSha, unifiedDiff: proposal.unifiedDiff,
};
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
function reorderObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reorderObjectKeys);
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().reverse().map((key) => [key, reorderObjectKeys(object[key])]));
  }
  return value;
}
async function hash(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function makeReviewRow() {
  const proposalSha256 = await hash(JSON.stringify(proposalPayload));
  const reviewId = "REV-PREFLIGHT-001";
  const record: Record<string, unknown> = {
    version: 1, reviewId, status: "awaiting_owner_review", createdAt: now - 10000,
    proposal, proposalSha256,
    preview: {
      path, baseBlobSha: proposal.baseBlobSha, proposedBlobSha: "c".repeat(40),
      content: "new\n", changedLines: 2, diffHunks: 1,
    },
    approvalRequired: true, executionAllowed: false, sideEffectsPerformed: false,
    recordSha256: "",
  };
  const payload = {
    version: record.version, reviewId: record.reviewId, status: record.status,
    createdAt: record.createdAt, proposal: record.proposal, proposalSha256: record.proposalSha256,
    preview: record.preview, approvalRequired: record.approvalRequired,
    executionAllowed: record.executionAllowed, sideEffectsPerformed: record.sideEffectsPerformed,
  };
  record.recordSha256 = await hash(stableJson(payload));
  return {
    review_id: reviewId, task_id: proposal.taskId, repository: proposal.repository,
    branch: proposal.branch, base_sha: baseSha, path, proposal_sha256: proposalSha256,
    record_sha256: record.recordSha256, status: "awaiting_owner_review", record_payload: reorderObjectKeys(record),
  };
}
function request(body: unknown = { reviewId: "REV-PREFLIGHT-001", approvalId: "APR-PREFLIGHT-001" }) {
  return new Request("https://project.supabase.co/functions/v1/platform-promotion-preflight", {
    method: "POST",
    headers: { Authorization: "Bearer valid-test-jwt", Origin: "https://app.example.test", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
async function fixture(options: {
  enabled?: boolean;
  taskStatus?: string;
  consumed?: boolean;
  owner?: string;
  head?: string;
  approvalId?: string;
  expiresAt?: string;
  consumedAt?: string | null;
  member?: boolean;
  headStatus?: number;
} = {}) {
  const review = await makeReviewRow();
  const calls: string[] = [];
  const values: Record<string, string> = {
    APP_ALLOWED_ORIGINS: "https://app.example.test",
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_ANON_KEY: "test-anon",
    SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
    PLATFORM_PROMOTION_PREFLIGHT_ENABLED: options.enabled === false ? "false" : "true",
  };
  const deps = {
    env: (name: string) => values[name],
    now: () => now,
    fetch: async () => {
      calls.push("github-head");
      return new Response(JSON.stringify({ commit: { sha: options.head ?? baseSha } }), {
        status: options.headStatus ?? 200,
      });
    },
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: ownerId } }, error: null }) },
    }) as any,
    createAdmin: () => ({
      from: (table: string) => {
        const filters: Record<string, unknown> = {};
        const query = {
          select() { return this; },
          eq(column: string, value: unknown) { filters[column] = value; return this; },
          maybeSingle: async () => {
            if (table === "platform_memberships") return { data: options.member === false ? null : { user_id: ownerId }, error: null };
            if (table === "platform_development_proposal_reviews") return { data: review, error: null };
            if (table === "platform_development_tasks") return { data: {
              task_id: proposal.taskId, repository: proposal.repository, branch: proposal.branch,
              status: options.taskStatus ?? "pending", allowed_paths: ["scripts/development-agent/"],
            }, error: null };
            if (table === "platform_approval_nonces") return { data: {
              approval_id: options.approvalId ?? "APR-PREFLIGHT-001",
              proposal_sha256: review.proposal_sha256,
              owner_user_id: options.owner ?? ownerId,
              expires_at: options.expiresAt ?? new Date(now + 60000).toISOString(),
              consumed_at: options.consumedAt !== undefined
                ? options.consumedAt
                : options.consumed === false ? null : new Date(now - 1000).toISOString(),
            }, error: null };
            return { data: null, error: null };
          },
        };
        return query as any;
      },
    }) as any,
  };
  return { handler: createPromotionPreflightHandler(deps as any), review, calls };
}
Deno.test("promotion preflight is disabled by default unless explicitly enabled", async () => {
  const f = await fixture({ enabled: false });
  const result = await f.handler(request());
  assert(result.status === 503, "disabled preflight must fail before reading authorization data");
});
Deno.test("promotion preflight verifies exact consumed approval, task and current GitHub HEAD without writes", async () => {
  const f = await fixture();
  const result = await f.handler(request());
  const body = await result.json();
  assert(result.status === 200 && body.preflightPassed === true, "valid preflight should pass");
  assert(body.state === "preflight_passed_disabled", "preflight must remain disabled");
  assert(body.promotionAllowed === false && body.executionAllowed === false &&
    body.sideEffectsPerformed === false && body.filesWritten === 0 &&
    body.commitsCreated === false && body.pushPerformed === false,
    "preflight must never execute or mutate");
});
Deno.test("promotion preflight rejects a blocked task", async () => {
  const f = await fixture({ taskStatus: "blocked" });
  const result = await f.handler(request());
  assert(result.status === 403, "blocked task must fail closed");
});
Deno.test("promotion preflight rejects an unconsumed nonce", async () => {
  const f = await fixture({ consumed: false });
  const result = await f.handler(request());
  assert(result.status === 403, "unconsumed approval must fail closed");
});
Deno.test("promotion preflight rejects owner substitution in nonce ledger", async () => {
  const f = await fixture({ owner: "22222222-2222-4222-8222-222222222222" });
  const result = await f.handler(request());
  assert(result.status === 403, "nonce must belong to the authenticated owner");
});
Deno.test("promotion preflight rejects an expired approval before checking GitHub", async () => {
  const f = await fixture({ expiresAt: new Date(now - 1).toISOString() });
  const result = await f.handler(request());
  assert(result.status === 403 && !f.calls.includes("github-head"),
    "expired approval must fail before branch verification");
});
Deno.test("promotion preflight rejects an approval consumed in the future", async () => {
  const f = await fixture({ consumedAt: new Date(now + 1).toISOString() });
  const result = await f.handler(request());
  assert(result.status === 403 && !f.calls.includes("github-head"),
    "future consumption timestamp must fail closed");
});
Deno.test("promotion preflight rejects an approval ledger row for another approval ID", async () => {
  const f = await fixture({ approvalId: "APR-OTHER-001" });
  const result = await f.handler(request());
  assert(result.status === 403 && !f.calls.includes("github-head"),
    "approval ID must match the exact ledger row");
});
Deno.test("promotion preflight rejects revoked or missing owner membership", async () => {
  const f = await fixture({ member: false });
  const result = await f.handler(request());
  assert(result.status === 403 && !f.calls.includes("github-head"),
    "owner membership must still be active");
});
Deno.test("promotion preflight fails closed when GitHub cannot verify the branch head", async () => {
  const f = await fixture({ headStatus: 503 });
  const result = await f.handler(request());
  assert(result.status === 503, "GitHub API failure must not pass preflight");
});
Deno.test("promotion preflight rejects stale branch HEAD", async () => {
  const f = await fixture({ head: "d".repeat(40) });
  const result = await f.handler(request());
  assert(result.status === 409, "approved base must still be current HEAD");
});
Deno.test("promotion preflight rejects oversized bodies with a streaming byte limit", async () => {
  const f = await fixture();
  const result = await f.handler(request({
    reviewId: "REV-PREFLIGHT-001",
    approvalId: "APR-PREFLIGHT-001",
    padding: "x".repeat(5000),
  }));
  assert(result.status === 400, "oversized request must be rejected before JSON validation");
});
Deno.test("promotion preflight rejects extra request fields", async () => {
  const f = await fixture();
  const result = await f.handler(request({ reviewId: "REV-PREFLIGHT-001", approvalId: "APR-PREFLIGHT-001", proposal }));
  assert(result.status === 400, "caller cannot supply proposal payload");
});
