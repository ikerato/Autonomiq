"use strict";

const crypto = require("node:crypto");

function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
}
function sha256(value) { return crypto.createHash("sha256").update(value, "utf8").digest("hex"); }

/**
 * Host-side summary joining pre-start and post-run Docker observations with
 * process outcome and independently verified cleanup. It is an integrity
 * envelope, not a cryptographic signature or an authorization to execute.
 */
function buildSandboxLifecycleEvidence(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("sandbox_lifecycle_input_invalid");
  if (typeof input.commitSha !== "string" || !/^[a-f0-9]{40}$/.test(input.commitSha)) throw new Error("sandbox_lifecycle_commit_invalid");
  if (typeof input.containerIdHash !== "string" || !/^[a-f0-9]{64}$/.test(input.containerIdHash)) throw new Error("sandbox_lifecycle_container_hash_invalid");
  const pre = input.preStartInspectionSha256;
  const post = input.postRunInspectionSha256;
  if (typeof pre !== "string" || !/^[a-f0-9]{64}$/.test(pre)) throw new Error("sandbox_lifecycle_prestart_hash_invalid");
  if (post !== null && (typeof post !== "string" || !/^[a-f0-9]{64}$/.test(post))) throw new Error("sandbox_lifecycle_postrun_hash_invalid");
  const outcome = input.outcome;
  if (!outcome || !["completed", "failed", "interrupted"].includes(outcome.state) ||
      !(outcome.exitCode === null || Number.isInteger(outcome.exitCode)) ||
      typeof outcome.timedOut !== "boolean" ||
      !(outcome.signal === null || (typeof outcome.signal === "string" && /^[A-Z0-9]+$/.test(outcome.signal)))) {
    throw new Error("sandbox_lifecycle_outcome_invalid");
  }
  const cleanup = input.cleanup;
  if (!cleanup || typeof cleanup.containerAbsent !== "boolean" ||
      typeof cleanup.cidFileRemoved !== "boolean" || typeof cleanup.workspaceRemoved !== "boolean") {
    throw new Error("sandbox_lifecycle_cleanup_invalid");
  }
  const cleanupVerified = cleanup.containerAbsent && cleanup.cidFileRemoved && cleanup.workspaceRemoved;
  const postRunObserved = post !== null;
  const complete = postRunObserved && cleanupVerified && outcome.state !== "interrupted";
  const evidence = {
    version: 1,
    commitSha: input.commitSha,
    containerIdHash: input.containerIdHash,
    preStartInspectionSha256: pre,
    postRunInspectionSha256: post,
    postRunObserved,
    outcome: { state: outcome.state, exitCode: outcome.exitCode, timedOut: outcome.timedOut, signal: outcome.signal },
    cleanup: { ...cleanup, verified: cleanupVerified },
    lifecycleComplete: complete,
    executionAllowed: false,
    sideEffectsPerformed: false,
  };
  return Object.freeze({ ...evidence, evidenceSha256: sha256(canonical(evidence)) });
}

module.exports = { buildSandboxLifecycleEvidence, canonical };
