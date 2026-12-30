"use strict";

const { spawnSync } = require("node:child_process");
const { buildSandboxEvidenceEnvelope } = require("./sandbox_evidence_envelope.cjs");

/**
 * Trusted-host orchestration primitive. Creates a stopped container, inspects
 * the actual Docker object, and builds the server-compatible evidence envelope.
 * It deliberately does not start the container or submit evidence anywhere.
 * The caller must supply identity obtained from a server-verified workflow
 * context; worker-provided identity is never authoritative.
 */
function createSandboxPreStartEvidence({ dockerArgs, expected, identity, attestationId, inspectedAt, spawnSyncImpl = spawnSync }) {
  if (!Array.isArray(dockerArgs) || dockerArgs.length === 0 || dockerArgs[0] !== "create") {
    throw new Error("sandbox_docker_create_args_invalid");
  }
  const run = (args) => {
    const result = spawnSyncImpl("docker", args, { encoding: "utf8", timeout: 30000, windowsHide: true });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error("sandbox_docker_command_failed:" + String(result.stderr || result.stdout || "").slice(-1000));
    return String(result.stdout || "").trim();
  };
  const containerId = run(dockerArgs);
  if (!/^[a-f0-9]{64}$/.test(containerId)) throw new Error("sandbox_container_id_invalid");
  if (expected.containerId && expected.containerId !== containerId) throw new Error("sandbox_expected_container_id_mismatch");
  const inspected = JSON.parse(run(["inspect", containerId]));
  const effectiveExpected = { ...expected, containerId };
  const envelope = buildSandboxEvidenceEnvelope({ inspected, expected: effectiveExpected, identity, attestationId, inspectedAt });
  return Object.freeze({ containerId, envelope, started: false, submitted: false, sideEffectsPerformed: false });
}

module.exports = { createSandboxPreStartEvidence };
