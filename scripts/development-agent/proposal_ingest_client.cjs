"use strict";

const crypto = require("node:crypto");

const ENDPOINT_PATH = "/functions/v1/platform-proposal-ingest";
const MAX_RECORD_BYTES = 1100000;

function validateEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError("proposal_ingest_endpoint_invalid"); }
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  const supabase = /^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname);
  if ((!supabase && !local) || (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.pathname !== ENDPOINT_PATH || url.username || url.password || url.search || url.hash) {
    throw new TypeError("proposal_ingest_endpoint_not_allowed");
  }
  return url.toString();
}

function buildSignedProposalIngestRequest({ record, endpoint, signingKey, keyId, timestamp, nonce } = {}) {
  if (typeof signingKey !== "string" || Buffer.byteLength(signingKey, "utf8") < 32) {
    throw new TypeError("proposal_ingest_signing_key_invalid");
  }
  if (typeof keyId !== "string" || !/^[a-z0-9][a-z0-9_-]{7,31}$/.test(keyId)) {
    throw new TypeError("proposal_ingest_key_id_invalid");
  }
  const url = validateEndpoint(endpoint);
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new TypeError("proposal_ingest_record_invalid");
  }
  const sentAt = timestamp === undefined ? Math.floor(Date.now() / 1000) : timestamp;
  if (!Number.isSafeInteger(sentAt) || sentAt < 1000000000 || sentAt > 9999999999) {
    throw new TypeError("proposal_ingest_timestamp_invalid");
  }
  const requestNonce = nonce === undefined ? crypto.randomBytes(32).toString("hex") : nonce;
  if (typeof requestNonce !== "string" || !/^[a-f0-9]{64}$/.test(requestNonce)) {
    throw new TypeError("proposal_ingest_nonce_invalid");
  }
  const body = JSON.stringify({ record });
  if (Buffer.byteLength(body, "utf8") > MAX_RECORD_BYTES) {
    throw new TypeError("proposal_ingest_body_too_large");
  }
  const bodySha256 = crypto.createHash("sha256").update(body, "utf8").digest("hex");
  const signedPayload = keyId + "." + String(sentAt) + "." + requestNonce + "." + bodySha256;
  const signature = crypto.createHmac("sha256", signingKey).update(signedPayload, "utf8").digest("hex");
  return {
    url,
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-autonomiq-key-id": keyId,
      "x-autonomiq-timestamp": String(sentAt),
      "x-autonomiq-nonce": requestNonce,
      "x-autonomiq-signature": signature,
    },
    body,
    networkPerformed: false,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
}

module.exports = { buildSignedProposalIngestRequest, validateEndpoint };
