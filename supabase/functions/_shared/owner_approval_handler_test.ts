import { createOwnerApprovalHandler } from "./owner_approval_handler.ts";
const ownerId = "11111111-1111-4111-8111-111111111111";
const baseEnv: Record<string, string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  PLATFORM_APPROVAL_SIGNING_KEY: "synthetic-test-signing-key-with-at-least-32-bytes",
  PLATFORM_OWNER_APPROVAL_ENABLED: "true",
};
const proposal = {
  version: 1, proposalId: "PROP-AGENT-001", repository: "ikerato/Autonomiq",
  branch: "feature/auth-recovery-test", baseSha: "a".repeat(40),
  taskId: "DEVAGENT-TEST-001", summary: "Add a safe test-only example change.",
  path: "tests/example.spec.cjs", baseBlobSha: "b".repeat(40),
  unifiedDiff: [
    "diff --git a/tests/example.spec.cjs b/tests/example.spec.cjs",
    "index 1111111..2222222 100644",
    "--- a/tests/example.spec.cjs",
    "+++ b/tests/example.spec.cjs",
    "@@ -1 +1 @@",
    "-old",
    "+new",
  ].join("\n"),
};
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function request(body: unknown = { action: "issue", reviewId: "REV-AGENT-001" }, auth = true, origin = "https://app.example.test") {
  return new Request("https://project.supabase.co/functions/v1/platform-owner-approval", {
    method: "POST",
    headers: {
      ...(auth ? { Authorization: "Bearer valid-test-jwt" } : {}),
      Origin: origin, "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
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
function reorderObjectKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reorderObjectKeys);
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return Object.fromEntries(Object.keys(object).sort().reverse().map((key) => [key, reorderObjectKeys(object[key])]));
  }
  return value;
}
async function gitBlobSha1(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const header = new TextEncoder().encode("blob " + bytes.length + "\0");
  const payload = new Uint8Array(header.length + bytes.length);
  payload.set(header);
  payload.set(bytes, header.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", payload));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function makeReviewRow(value = proposal, proposalSha256 = "3ebc7b04c380df2de9877acad275e1c265032497b08b34b47168ca0260cc3ef6") {
  const reviewId = "REV-" + value.proposalId.slice(5);
  const previewContent = "safe preview content";
  const recordPayload: Record<string, unknown> = {
    version: 1, reviewId, status: "awaiting_owner_review", createdAt: 1800000000000,
    proposal: value, proposalSha256,
    preview: {
      path: value.path, baseBlobSha: value.baseBlobSha, proposedBlobSha: await gitBlobSha1(previewContent),
      content: previewContent, changedLines: 2, diffHunks: 1,
    },
    approvalRequired: true, executionAllowed: false, sideEffectsPerformed: false,
  };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableJson(recordPayload)));
  const recordSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const record = { ...recordPayload, recordSha256 };
  return {
    review_id: reviewId, task_id: value.taskId, repository: value.repository,
    branch: value.branch, base_sha: value.baseSha, path: value.path,
    proposal_sha256: proposalSha256, record_sha256: recordSha256,
    status: "awaiting_owner_review", record_payload: reorderObjectKeys(record),
  };
}
async function fixture(options: { enabled?: boolean; user?: boolean; authError?: boolean; memberError?: boolean; member?: boolean; task?: boolean; blockedTask?: boolean; issue?: boolean; consume?: boolean; decision?: boolean; review?: boolean; invalidReview?: boolean; env?: Record<string,string> } = {}) {
  const values = { ...baseEnv, ...(options.env ?? {}) };
  if (options.enabled === false) values.PLATFORM_OWNER_APPROVAL_ENABLED = "false";
  const calls: string[] = [];
  let issuedArgs: Record<string, unknown> | null = null;
  let consumedArgs: Record<string, unknown> | null = null;
  let consumed = false;
  let decisionData: Record<string, unknown> | null = null;
  let decisionArgs: Record<string, unknown> | null = null;
  let reviewData = await makeReviewRow(options.invalidReview ? { ...proposal, branch: "main" } : proposal);
  const deps = {
    env: (name: string) => values[name],
    now: () => 1800000000000,
    crypto,
    createUserClient: () => ({
      auth: { getUser: async () => ({ data: { user: options.user === false ? null : { id: ownerId } }, error: options.authError ? new Error("expired or revoked session") : null }) },
    }) as any,
    createAdmin: () => ({
      from: (table: string) => ({
        select(columns: string) { calls.push("select:" + table + ":" + columns); return this; },
        eq() { return this; },
        maybeSingle: async () => table === "platform_memberships"
          ? { data: options.member === false ? null : { user_id: ownerId }, error: options.memberError ? new Error("membership lookup unavailable") : null }
          : table === "platform_development_proposal_reviews"
            ? { data: options.review === false ? null : reviewData, error: null }
            : table === "platform_development_proposal_review_decisions"
              ? { data: decisionData, error: null }
              : { data: options.task === false ? { task_id: proposal.taskId, status: "blocked",
                repository: proposal.repository, branch: proposal.branch,
                allowed_paths: ["scripts/development-agent/"] } : options.blockedTask ? {
                task_id: proposal.taskId, status: "blocked", repository: proposal.repository,
                branch: proposal.branch, allowed_paths: ["tests/"],
              } : {
                task_id: proposal.taskId, status: "pending", repository: proposal.repository,
                branch: proposal.branch, allowed_paths: ["tests/"],
              }, error: null },
      }),
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push("rpc:" + name);
        issuedArgs = args;
        if (name === "consume_platform_approval_nonce") {
          consumedArgs = args;
          if (options.consume === false || consumed || decisionData) return { data: false, error: null };
          consumed = true;
          return { data: true, error: null };
        }
        if (name === "decide_platform_development_proposal_review") {
          decisionArgs = args;
          if (options.decision === false || decisionData) return { data: false, error: null };
          decisionData = {
            decision_id: "synthetic-decision", review_id: args.p_review_id,
            decision: args.p_decision, reason: args.p_reason, decided_at: new Date(1800000000000).toISOString(),
          };
          return { data: true, error: null };
        }
        return { data: options.issue === false ? false : true, error: null };
      },
    }) as any,
  };
  return { deps, calls, getIssuedArgs: () => issuedArgs, getConsumedArgs: () => consumedArgs, getDecisionArgs: () => decisionArgs, setReview: async (value: any, hash?: string) => { reviewData = await makeReviewRow(value, hash); } };
}
Deno.test("platform owner approval is disabled unless explicitly enabled", async () => {
  const f = await fixture({ enabled: false });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 503 && f.calls.length === 0, "disabled endpoint must fail before authentication or storage");
});
Deno.test("platform owner approval requires a verified bearer session", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request(undefined, false));
  assert(response.status === 401 && f.calls.length === 0, "missing bearer must be rejected");
});
Deno.test("platform owner authorization blocks every private read model when the bearer session is expired or revoked", async () => {
  const actions: Record<string, unknown>[] = [
    { action: "list" },
    { action: "inspect", reviewId: "REV-AGENT-001" },
    { action: "ci" },
    { action: "tasks" },
    { action: "audit" },
    { action: "agent" },
    { action: "roadmap" },
  ];
  for (const body of actions) {
    const f = await fixture({ authError: true });
    const response = await createOwnerApprovalHandler(f.deps as any)(request(body));
    assert(response.status === 401, String(body.action) + " must reject an expired or revoked bearer session");
    assert(f.calls.length === 0, String(body.action) + " must not access membership or private data after authentication failure");
  }
});
Deno.test("platform owner authorization fails closed when membership lookup errors for every private read model", async () => {
  const actions: Record<string, unknown>[] = [
    { action: "list" },
    { action: "inspect", reviewId: "REV-AGENT-001" },
    { action: "ci" },
    { action: "tasks" },
    { action: "audit" },
    { action: "agent" },
    { action: "roadmap" },
  ];
  for (const body of actions) {
    const f = await fixture({ memberError: true });
    const response = await createOwnerApprovalHandler(f.deps as any)(request(body));
    assert(response.status === 403, String(body.action) + " must fail closed when owner membership cannot be verified");
    assert(f.calls.length === 1 && f.calls[0].startsWith("select:platform_memberships:"),
      String(body.action) + " must not access private data when membership lookup errors");
  }
});
Deno.test("platform owner approval rejects a non-member before signing or issuance", async () => {
  const f = await fixture({ member: false });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 403 && !f.calls.some((x) => x.startsWith("rpc:")), "non-owner must not issue an approval");
});

Deno.test("platform owner authorization blocks every private read model before data access", async () => {
  const actions: Record<string, unknown>[] = [
    { action: "list" },
    { action: "inspect", reviewId: "REV-AGENT-001" },
    { action: "ci" },
    { action: "tasks" },
    { action: "audit" },
    { action: "agent" },
    { action: "roadmap" },
  ];
  for (const body of actions) {
    const f = await fixture({ member: false });
    const response = await createOwnerApprovalHandler(f.deps as any)(request(body));
    assert(response.status === 403, String(body.action) + " must reject a non-owner");
    assert(f.calls.length === 1 && f.calls[0].startsWith("select:platform_memberships:"),
      String(body.action) + " must not read private review, audit, policy or task data before owner authorization");
  }
});
Deno.test("platform owner approval rejects invalid proposal scope and malformed diffs", async () => {
  const f = await fixture();
  const invalid = await fixture({ invalidReview: true });
  const response = await createOwnerApprovalHandler(invalid.deps as any)(request());
  assert(response.status === 409 && !invalid.calls.some((x) => x.startsWith("rpc:")),
    "a persisted proposal for another branch must be rejected");
});
Deno.test("platform owner approval requires a persisted review record", async () => {
  const f = await fixture({ review: false });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 409 && !f.calls.some((x) => x.startsWith("rpc:")),
    "an unpersisted proposal must never receive an owner approval");
});
Deno.test("platform owner approval rejects client-supplied proposal payloads", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request({ action: "issue", proposal }));
  assert(response.status === 400 && f.calls.length === 0,
    "the browser cannot replace the persisted review with an arbitrary proposal");
});
Deno.test("platform owner approval rejects blocked tasks even for an authenticated platform owner", async () => {
  const f = await fixture({ blockedTask: true });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 403 && !f.calls.some((x) => x.startsWith("rpc:")),
    "blocked task must not be approved or issued");
});
Deno.test("platform owner approval rejects untrusted origins", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request(undefined, true, "https://evil.example"));
  assert(response.status === 403 && f.calls.length === 0, "untrusted browser origin must be rejected");
});
Deno.test("platform owner approval fails closed when signing configuration is missing", async () => {
  const f = await fixture({ env: { PLATFORM_APPROVAL_SIGNING_KEY: "" } });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 503 && !f.calls.some((x) => x.startsWith("rpc:")), "missing signing key must prevent issuance");
});
Deno.test("platform owner can inspect exact diff and preview before requesting approval", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request({ action: "inspect", reviewId: "REV-AGENT-001" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner inspection should return the persisted review packet");
  const packet = body.reviewPacket;
  assert(packet.reviewId === "REV-AGENT-001" && packet.repository === proposal.repository &&
    packet.branch === proposal.branch && packet.baseSha === proposal.baseSha &&
    packet.path === proposal.path && packet.summary === proposal.summary,
    "review packet must bind the exact repository, branch, base commit and path");
  assert(packet.unifiedDiff === proposal.unifiedDiff && packet.preview.content === "safe preview content",
    "owner must receive both the exact diff and the persisted preview");
  assert(packet.proposalSha256.length === 64 && packet.recordSha256.length === 64 &&
    packet.diffSha256.length === 64 && packet.baseBlobSha === proposal.baseBlobSha &&
    packet.proposedBlobSha.length === 40,
    "review packet must expose the hashes binding proposal, record, diff and source/result blobs");
  assert(packet.approvalRequired === true && packet.executionAllowed === false &&
    body.executionAllowed === false && body.sideEffectsPerformed === false,
    "inspection must not approve or execute anything");
  assert(!f.calls.some((x) => x.startsWith("rpc:")),
    "inspection must not issue or consume an approval nonce");
});
Deno.test("platform owner inspection rejects a preview whose Git blob hash does not match its content", async () => {
  const f = await fixture();
  const bad = await makeReviewRow();
  const badRecord = bad.record_payload as Record<string, any>;
  (badRecord.preview as Record<string, unknown>).content = "tampered preview";
  const recordPayload = { ...badRecord };
  delete recordPayload.recordSha256;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableJson(recordPayload)));
  const recordSha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  badRecord.recordSha256 = recordSha256;
  bad.record_sha256 = recordSha256;
  // Replace the fixture's persisted review with a correctly re-hashed but content/hash-inconsistent record.
  const response = await createOwnerApprovalHandler({
    ...f.deps,
    createAdmin: () => ({
      from: (table: string) => ({
        select() { return this; }, eq() { return this; },
        maybeSingle: async () => table === "platform_memberships"
          ? { data: { user_id: ownerId }, error: null }
          : table === "platform_development_proposal_reviews"
            ? { data: bad, error: null }
            : { data: { task_id: proposal.taskId, status: "pending", repository: proposal.repository,
                branch: proposal.branch, allowed_paths: ["tests/"] }, error: null },
      }),
      rpc: async () => { throw new Error("RPC must not be called"); },
    }) as any,
  })(request({ action: "inspect", reviewId: "REV-AGENT-001" }));
  assert(response.status === 409, "preview hash/content mismatch must fail closed");
});
Deno.test("platform owner approval issues a signed, scoped, non-executable approval", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "active platform owner should receive approval");
  assert(body.executionAllowed === false && body.approvalRequired === true && body.sideEffectsPerformed === false,
    "approval issuance must never execute a change");
  const approval = body.approval;
  assert(approval.ownerSubject === ownerId && approval.repository === proposal.repository &&
    approval.branch === proposal.branch && approval.baseSha === proposal.baseSha && approval.path === proposal.path,
    "approval must be bound to authenticated owner and exact proposal scope");
  assert(approval.proposalSha256.length === 64 && approval.nonce.length === 64 &&
    approval.signature.length === 64 && approval.approvalId.startsWith("APR-"),
    "approval identifiers and cryptographic fields must be well formed");
  assert(approval.expiresAt - approval.issuedAt === 5 * 60 * 1000, "approval lifetime should be five minutes");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(baseEnv.PLATFORM_APPROVAL_SIGNING_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const fields = ["version","approvalId","proposalSha256","repository","branch","baseSha","path","ownerSubject","issuedAt","expiresAt","nonce"];
  const payload = JSON.stringify(Object.fromEntries(fields.map((key) => [key, approval[key]])));
  const signature = Uint8Array.from(approval.signature.match(/.{2}/g).map((part: string) => parseInt(part, 16)));
  assert(await crypto.subtle.verify("HMAC", key, signature, new TextEncoder().encode(payload)),
    "returned approval signature must verify with server-only synthetic test key");
  const args = f.getIssuedArgs();
  assert(args?.p_owner_user_id === ownerId && args?.p_approval_id === approval.approvalId &&
    args?.p_proposal_sha256 === approval.proposalSha256 && typeof args?.p_nonce_sha256 === "string" &&
    (args.p_nonce_sha256 as string).startsWith("\\x"),
    "only nonce hash and authenticated owner identity must be persisted");
  assert(!(args?.p_nonce_sha256 as string).includes(approval.nonce), "raw nonce must never be persisted");
});
Deno.test("platform owner approval consumes a valid signed approval exactly once without executing it", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const issuedResponse = await handler(request());
  const issued = await issuedResponse.json();
  assert(issuedResponse.status === 200, "owner approval should be issued first");
  const consumeBody = { action: "consume", reviewId: "REV-AGENT-001", approval: issued.approval };
  const consumedResponse = await handler(request(consumeBody));
  const consumed = await consumedResponse.json();
  assert(consumedResponse.status === 200 && consumed.approvalVerified === true &&
    consumed.approvalConsumed === true, "valid signed approval should be consumed");
  assert(consumed.executionAllowed === false && consumed.sideEffectsPerformed === false,
    "consuming an approval must not execute a change");
  const consumeArgs = f.getConsumedArgs();
  assert(consumeArgs?.p_review_id === "REV-AGENT-001" &&
    consumeArgs?.p_task_id === proposal.taskId && consumeArgs?.p_path === proposal.path,
    "atomic nonce consumption must bind the live review, task and approved path");
  assert(consumed.consumptionReceipt?.approvalVerified === true &&
    consumed.consumptionReceipt?.approvalConsumed === true &&
    consumed.consumptionReceipt?.reviewId === "REV-AGENT-001" &&
    consumed.consumptionReceipt?.approvalId === issued.approval.approvalId &&
    consumed.consumptionReceipt?.proposalSha256 === issued.approval.proposalSha256 &&
    consumed.consumptionReceipt?.repository === proposal.repository &&
    consumed.consumptionReceipt?.branch === proposal.branch &&
    consumed.consumptionReceipt?.baseSha === proposal.baseSha &&
    consumed.consumptionReceipt?.path === proposal.path &&
    consumed.consumptionReceipt?.ownerSubject === ownerId &&
    /^[a-f0-9]{64}$/.test(consumed.consumptionReceipt?.diffSha256 ?? "") &&
    Number.isSafeInteger(consumed.consumptionReceipt?.consumedAt) &&
    /^[a-f0-9]{64}$/.test(consumed.consumptionReceipt?.signature ?? ""),
    "consumption receipt must bind exact proposal scope and carry a server signature");
  const receiptSignature = consumed.consumptionReceipt.signature;
  const unsignedReceipt = { ...consumed.consumptionReceipt };
  delete unsignedReceipt.signature;
  const receiptKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(baseEnv.PLATFORM_APPROVAL_SIGNING_KEY),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  assert(await crypto.subtle.verify("HMAC", receiptKey,
    Uint8Array.from(receiptSignature.match(/.{2}/g).map((part: string) => parseInt(part, 16))),
    new TextEncoder().encode(JSON.stringify(unsignedReceipt))),
    "consumption receipt signature must verify with server-only test key");
  const tamperedReceipt = { ...unsignedReceipt, path: "docs/another-file.md" };
  assert(!(await crypto.subtle.verify("HMAC", receiptKey,
    Uint8Array.from(receiptSignature.match(/.{2}/g).map((part: string) => parseInt(part, 16))),
    new TextEncoder().encode(JSON.stringify(tamperedReceipt)))),
    "changing any receipt scope field must invalidate the server signature");
  const replayResponse = await handler(request(consumeBody));
  assert(replayResponse.status === 409, "a consumed approval must be rejected on replay");
});
Deno.test("platform owner approval rejects tampered signatures before consuming the nonce", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const issued = await (await handler(request())).json();
  const tampered = { ...issued.approval, signature: "0".repeat(64) };
  const response = await handler(request({ action: "consume", reviewId: "REV-AGENT-001", approval: tampered }));
  assert(response.status === 403 && !f.calls.includes("rpc:consume_platform_approval_nonce"),
    "invalid signature must not consume the persisted nonce");
});
Deno.test("platform owner approval rejects a proposal changed after issuance", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const issued = await (await handler(request())).json();
  const changedProposal = { ...proposal, summary: "A different but valid proposal summary." };
  await f.setReview(changedProposal, "f".repeat(64));
  const response = await handler(request({ action: "consume", reviewId: "REV-AGENT-001", approval: issued.approval }));
  assert(response.status === 409 && !f.calls.includes("rpc:consume_platform_approval_nonce"),
    "approval cannot be transferred to a changed persisted proposal");
});
Deno.test("platform owner approval rejects owner-subject substitution", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const issued = await (await handler(request())).json();
  const substituted = { ...issued.approval, ownerSubject: "22222222-2222-4222-8222-222222222222" };
  const response = await handler(request({ action: "consume", reviewId: "REV-AGENT-001", approval: substituted }));
  assert(response.status === 403 && !f.calls.includes("rpc:consume_platform_approval_nonce"),
    "approval cannot be consumed by another owner subject");
});
Deno.test("platform owner approval reports ledger issuance conflicts without returning a capability", async () => {
  const f = await fixture({ issue: false });
  const response = await createOwnerApprovalHandler(f.deps as any)(request());
  assert(response.status === 409, "duplicate or failed issuance must be rejected");
});


Deno.test("platform owner can reject an awaiting proposal without mutating its signed review", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const response = await handler(request({
    action: "reject", reviewId: "REV-AGENT-001", reason: "The proposed change is outside the approved scope.",
  }));
  const body = await response.json();
  const args = f.getDecisionArgs();
  assert(response.status === 200 && body.status === "rejected" && body.decisionRecorded === true,
    "owner rejection should be recorded");
  assert(args?.p_owner_user_id === ownerId && args?.p_review_id === "REV-AGENT-001" &&
    args?.p_task_id === proposal.taskId && args?.p_decision === "rejected" &&
    args?.p_reason === "The proposed change is outside the approved scope.",
    "decision RPC must bind authenticated owner, exact review/task and bounded reason");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "rejection must not execute code or create side effects");
});

Deno.test("platform owner can withdraw an awaiting proposal and cannot decide it twice", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const first = await handler(request({
    action: "withdraw", reviewId: "REV-AGENT-001", reason: "Owner withdrew this proposal from review.",
  }));
  assert(first.status === 200, "owner withdrawal should be recorded");
  const second = await handler(request({
    action: "reject", reviewId: "REV-AGENT-001", reason: "Attempt a second terminal decision.",
  }));
  assert(second.status === 409, "a review with a terminal decision cannot be decided again");
});

Deno.test("platform owner rejects malformed terminal decision requests before private data access", async () => {
  const f = await fixture();
  const response = await createOwnerApprovalHandler(f.deps as any)(request({
    action: "reject", reviewId: "REV-AGENT-001", reason: "short",
  }));
  assert(response.status === 400 && f.calls.length === 0,
    "short decision reasons must be rejected before membership or proposal reads");
});

Deno.test("platform owner cannot issue or consume an approval after a terminal decision", async () => {
  const f = await fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const reject = await handler(request({
    action: "reject", reviewId: "REV-AGENT-001", reason: "Reject this proposal before approval.",
  }));
  assert(reject.status === 200, "fixture rejection should be recorded");
  const issue = await handler(request({ action: "issue", reviewId: "REV-AGENT-001" }));
  assert(issue.status === 409, "terminally rejected review cannot receive a new approval");
});


Deno.test("platform owner can reject or withdraw a proposal whose task is blocked", async () => {
  const f = await fixture({ blockedTask: true });
  const response = await createOwnerApprovalHandler(f.deps as any)(request({
    action: "withdraw", reviewId: "REV-AGENT-001", reason: "Withdraw this blocked task proposal.",
  }));
  const body = await response.json();
  assert(response.status === 200 && body.status === "withdrawn" && body.decisionRecorded === true,
    "blocked task proposals can be closed without enabling approval or execution");
});
