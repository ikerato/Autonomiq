"use strict";

const crypto = require("node:crypto");
const { buildSignedProposalIngestRequest, validateEndpoint } = require("../scripts/development-agent/proposal_ingest_client.cjs");

const key = "synthetic-agent-ingest-signing-key-with-32-bytes-minimum";
const record = { version: 1, reviewId: "REV-AGENT-001", status: "awaiting_owner_review" };
const endpoint = "https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/platform-proposal-ingest";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const request = buildSignedProposalIngestRequest({
  record, endpoint, signingKey: key, keyId: "agent-key-2026a", timestamp: 1800000000, nonce: "a".repeat(64),
});
assert(request.method === "POST" && request.networkPerformed === false &&
  request.executionAllowed === false && request.sideEffectsPerformed === false,
"client must build a request without performing network or execution side effects");
assert(request.url === endpoint && request.body === JSON.stringify({ record }),
"client must preserve the signed endpoint and exact JSON body");
const bodyHash = crypto.createHash("sha256").update(request.body, "utf8").digest("hex");
const signedPayload = "agent-key-2026a." + "1800000000." + "a".repeat(64) + "." + bodyHash;
const expected = crypto.createHmac("sha256", key).update(signedPayload, "utf8").digest("hex");
assert(request.headers["x-autonomiq-signature"] === expected && request.headers["x-autonomiq-key-id"] === "agent-key-2026a",
"request signature must match the server HMAC contract");
assert(request.headers["x-autonomiq-timestamp"] === "1800000000" &&
  request.headers["x-autonomiq-nonce"] === "a".repeat(64),
"request must carry the timestamp and one-time nonce");

let rejected = 0;
for (const run of [
  () => buildSignedProposalIngestRequest({ record, endpoint, signingKey: "short", keyId: "agent-key-2026a", timestamp: 1800000000 }),
  () => buildSignedProposalIngestRequest({ record, endpoint: "https://attacker.example/functions/v1/platform-proposal-ingest", signingKey: key, keyId: "agent-key-2026a", timestamp: 1800000000 }),
  () => buildSignedProposalIngestRequest({ record, endpoint, signingKey: key, keyId: "agent-key-2026a", timestamp: 1 }),
  () => buildSignedProposalIngestRequest({ record, endpoint, signingKey: key, keyId: "bad", timestamp: 1800000000 }),
  () => validateEndpoint("https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/other"),
  () => buildSignedProposalIngestRequest({ record: null, endpoint, signingKey: key, keyId: "agent-key-2026a", timestamp: 1800000000 }),
]) {
  try { run(); } catch { rejected++; }
}
assert(rejected === 6, "invalid key, endpoint, timestamp, path and record must be rejected");

const generated = buildSignedProposalIngestRequest({ record, endpoint, signingKey: key, keyId: "agent-key-2026a", timestamp: 1800000000 });
assert(/^[a-f0-9]{64}$/.test(generated.headers["x-autonomiq-nonce"]),
"generated nonce must contain 256 random bits");
console.log("Proposal ingest client: 7 assertions passed.");
