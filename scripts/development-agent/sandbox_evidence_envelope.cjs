"use strict";

const crypto = require("node:crypto");
const { validateSandboxPreStart } = require("./sandbox_prestart_gate.cjs");

function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
}
function sha256(value) { return crypto.createHash("sha256").update(value, "utf8").digest("hex"); }

/**
 * Builds the exact v1 envelope accepted by the server verifier from a raw,
 * pre-start Docker inspect result. Caller must run on the trusted host before
 * starting the container. This envelope is not a cryptographic host signature;
 * the API must still authenticate the workflow identity and apply replay/policy
 * checks. Never expose the OIDC token or this host-side coordinator to workers.
 */
function buildSandboxEvidenceEnvelope({ inspected, expected, identity, attestationId, inspectedAt }) {
  if (!identity || typeof identity !== "object") throw new Error("sandbox_identity_required");
  if (typeof attestationId !== "string" || !/^[A-Z0-9][A-Z0-9-]{7,63}$/.test(attestationId)) throw new Error("sandbox_attestation_id_invalid");
  if (!Number.isSafeInteger(inspectedAt) || inspectedAt < 0) throw new Error("sandbox_inspected_at_invalid");
  const gate = validateSandboxPreStart(inspected, expected);
  if (!gate.accepted) throw new Error("sandbox_prestart_rejected:" + gate.errors.join(","));
  const inspection = inspected[0];
  return {
    version: 1,
    attestationId,
    repository: identity.repository,
    ref: identity.ref,
    commitSha: identity.sha,
    workflowRef: identity.workflowRef,
    runId: identity.runId,
    runAttempt: Number(identity.runAttempt),
    containerIdHash: sha256(inspection.Id),
    imageId: inspection.Image,
    inspection,
    inspectionSha256: sha256(canonical(inspection)),
    inspectedAt,
  };
}

module.exports = { buildSandboxEvidenceEnvelope, canonical };
