import { createProposalIngestHandler } from "./proposal_ingest_handler.ts";

const signingKey = "synthetic-agent-ingest-signing-key-with-32-bytes-minimum";
const now = 1800000000000;
const env: Record<string, string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-role",
  PLATFORM_AGENT_INGEST_ACTIVE_KEY_ID: "agent-key-2026a",
  PLATFORM_AGENT_INGEST_ACTIVE_SIGNING_KEY: signingKey,
  PLATFORM_AGENT_INGEST_PREVIOUS_KEY_ID: "agent-key-2025b",
  PLATFORM_AGENT_INGEST_PREVIOUS_SIGNING_KEY: "synthetic-previous-agent-key-with-32-bytes-minimum",
  PLATFORM_AGENT_INGEST_PREVIOUS_KEY_EXPIRES_AT: "1800003600",
  PLATFORM_AGENT_INGEST_ENABLED: "true",
};
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function sha(algorithm: AlgorithmIdentifier, value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest(algorithm, new TextEncoder().encode(value))));
}
function ordered(value: Record<string, any>, keys: string[]) {
  return Object.fromEntries(keys.map((key) => [key, value[key]]));
}
async function makeRecord() {
  const proposal = {
    version: 1, proposalId: "PROP-AGENT-001", repository: "ikerato/Autonomiq",
    branch: "feature/auth-recovery-test", baseSha: "a".repeat(40),
    taskId: "DEVAGENT-TEST-001", summary: "Add a safe test-only example change.",
    path: "tests/example.spec.cjs", baseBlobSha: "b".repeat(40),
    unifiedDiff: [
      "diff --git a/tests/example.spec.cjs b/tests/example.spec.cjs",
      "index 1111111..2222222 100644",
      "--- a/tests/example.spec.cjs", "+++ b/tests/example.spec.cjs",
      "@@ -1 +1 @@", "-old", "+new",
    ].join("\n"),
  };
  const proposalKeys = ["version","proposalId","repository","branch","baseSha","taskId","summary","path","baseBlobSha","unifiedDiff"];
  const proposalSha256 = await sha("SHA-256", JSON.stringify(ordered(proposal, proposalKeys)));
  const content = "new";
  const blobHeader = `blob 3\0`;
  const proposedBlobSha = await sha("SHA-1", blobHeader + content);
  const record: Record<string, any> = {
    version: 1, reviewId: "REV-AGENT-001", status: "awaiting_owner_review",
    createdAt: now, proposal, proposalSha256,
    preview: {
      path: proposal.path, baseBlobSha: proposal.baseBlobSha, proposedBlobSha,
      content, changedLines: 2, diffHunks: 1,
    },
    approvalRequired: true, executionAllowed: false, sideEffectsPerformed: false,
  };
  const recordKeys = ["version","reviewId","status","createdAt","proposal","proposalSha256","preview","approvalRequired","executionAllowed","sideEffectsPerformed"];
  record.recordSha256 = await sha("SHA-256", JSON.stringify(ordered(record, recordKeys)));
  return record;
}
async function signedRequest(body: unknown, options: { timestamp?: string; nonce?: string; signature?: string; origin?: string; keyId?: string } = {}) {
  const timestamp = options.timestamp ?? String(now / 1000);
  const nonce = options.nonce ?? "a".repeat(64);
  const keyId = options.keyId ?? "agent-key-2026a";
  const selectedKey = keyId === "agent-key-2025b" ? "synthetic-previous-agent-key-with-32-bytes-minimum" : signingKey;
  const raw = JSON.stringify(body);
  const bodyHash = await sha("SHA-256", raw);
  const payload = keyId + "." + timestamp + "." + nonce + "." + bodyHash;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(selectedKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
  return new Request("https://project.supabase.co/functions/v1/platform-proposal-ingest", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-autonomiq-timestamp": timestamp,
      "x-autonomiq-nonce": nonce,
      "x-autonomiq-signature": options.signature ?? sig,
      "x-autonomiq-key-id": keyId,
      ...(options.origin ? { Origin: options.origin } : {}),
    },
    body: raw,
  });
}
function fixture(options: { enabled?: boolean; rpc?: boolean; envOverrides?: Record<string, string> } = {}) {
  const values = { ...env };
  if (options.enabled === false) values.PLATFORM_AGENT_INGEST_ENABLED = "false";
  Object.assign(values, options.envOverrides ?? {});
  const calls: any[] = [];
  const deps = {
    env: (name: string) => values[name],
    now: () => now,
    crypto,
    createAdmin: () => ({
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push({ name, args });
        return { data: options.rpc === false ? false : true, error: null };
      },
    }),
  };
  return { deps, calls };
}
Deno.test("agent proposal ingestion is disabled unless explicitly enabled", async () => {
  const f = fixture({ enabled: false });
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest({ record: await makeRecord() }));
  assert(response.status === 503 && f.calls.length === 0, "disabled ingestion must fail closed");
});
Deno.test("agent proposal ingestion accepts a signed record and stores only through the atomic RPC", async () => {
  const f = fixture();
  const record = await makeRecord();
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest({ record }));
  const body = await response.json();
  assert(response.status === 201 && body.reviewId === record.reviewId &&
    body.executionAllowed === false && body.sideEffectsPerformed === false,
    "valid signed proposal should be recorded without enabling execution");
  assert(f.calls.length === 1 && f.calls[0].name === "ingest_platform_development_proposal_review" &&
    f.calls[0].args.p_nonce === "a".repeat(64) && f.calls[0].args.p_record.reviewId === record.reviewId,
    "handler must use the single atomic replay-protected RPC");
});
Deno.test("agent proposal ingestion rejects an invalid signature before database access", async () => {
  const f = fixture();
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest(
    { record: await makeRecord() }, { signature: "0".repeat(64) },
  ));
  assert(response.status === 401 && f.calls.length === 0, "invalid signatures must not reach the database");
});
Deno.test("agent proposal ingestion rejects stale timestamps and invalid origins", async () => {
  const f = fixture();
  const stale = await createProposalIngestHandler(f.deps as any)(await signedRequest(
    { record: await makeRecord() }, { timestamp: "1799999000" },
  ));
  const origin = await createProposalIngestHandler(f.deps as any)(await signedRequest(
    { record: await makeRecord() }, { nonce: "b".repeat(64), origin: "https://evil.example" },
  ));
  assert(stale.status === 401 && origin.status === 403 && f.calls.length === 0,
    "stale and cross-origin requests must be rejected");
});
Deno.test("agent proposal ingestion enforces an inclusive 60-second timestamp window", async () => {
  const tooFarFuture = fixture();
  const rejected = await createProposalIngestHandler(tooFarFuture.deps as any)(await signedRequest(
    { record: await makeRecord() }, { timestamp: String(now / 1000 + 61), nonce: "f".repeat(64) },
  ));
  const boundary = fixture();
  const accepted = await createProposalIngestHandler(boundary.deps as any)(await signedRequest(
    { record: await makeRecord() }, { timestamp: String(now / 1000 + 60), nonce: "7".repeat(64) },
  ));
  assert(rejected.status === 401 && tooFarFuture.calls.length === 0,
    "timestamps more than 60 seconds in the future must be rejected before database access");
  assert(accepted.status === 201 && boundary.calls.length === 1,
    "the exact 60-second skew boundary remains valid");
});

Deno.test("agent proposal ingestion rejects tampered records before database access", async () => {
  const f = fixture();
  const record = await makeRecord();
  record.preview.content = "attacker-controlled";
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest({ record }));
  assert(response.status === 400 && f.calls.length === 0, "record hashes and blob identity must be verified");
});
Deno.test("agent proposal ingestion reports replay and duplicate rejection from the atomic ledger", async () => {
  const f = fixture({ rpc: false });
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest({ record: await makeRecord() }));
  assert(response.status === 409 && f.calls.length === 1, "duplicate nonce or proposal must be rejected");
});

Deno.test("agent proposal ingestion accepts the previous credential during planned rotation", async () => {
  const f = fixture();
  const response = await createProposalIngestHandler(f.deps as any)(await signedRequest(
    { record: await makeRecord() }, { keyId: "agent-key-2025b", nonce: "c".repeat(64) },
  ));
  assert(response.status === 201 && f.calls.length === 1,
    "the explicitly configured previous key should work during a bounded rotation window");
});
Deno.test("agent proposal ingestion rejects unknown, incomplete and expired previous credentials", async () => {
  const unknown = fixture();
  const unknownResponse = await createProposalIngestHandler(unknown.deps as any)(await signedRequest(
    { record: await makeRecord() }, { keyId: "agent-key-unknown", nonce: "d".repeat(64) },
  ));
  const partial = fixture({ envOverrides: { PLATFORM_AGENT_INGEST_PREVIOUS_KEY_ID: "" } });
  const partialResponse = await createProposalIngestHandler(partial.deps as any)(await signedRequest(
    { record: await makeRecord() }, { nonce: "e".repeat(64) },
  ));
  const expired = fixture({ envOverrides: { PLATFORM_AGENT_INGEST_PREVIOUS_KEY_EXPIRES_AT: "1799999999" } });
  const expiredResponse = await createProposalIngestHandler(expired.deps as any)(await signedRequest(
    { record: await makeRecord() }, { keyId: "agent-key-2025b", nonce: "8".repeat(64) },
  ));
  assert(unknownResponse.status === 401 && partialResponse.status === 401 &&
    expiredResponse.status === 401 && unknown.calls.length === 0 &&
    partial.calls.length === 0 && expired.calls.length === 0,
    "unknown ids, partial rotation and expired previous credentials must fail closed");
});
