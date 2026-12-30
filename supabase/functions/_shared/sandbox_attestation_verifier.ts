const SHA256 = /^[a-f0-9]{64}$/;
const SHA40 = /^[a-f0-9]{40}$/;
const ID = /^[A-Z0-9][A-Z0-9-]{7,63}$/;
const TOP_KEYS = ["version","attestationId","repository","ref","commitSha","workflowRef","runId","runAttempt","containerIdHash","imageId","inspection","inspectionSha256","inspectedAt"] as const;

export type VerifiedRunnerIdentity = {
  repository: string; ref: string; sha: string; workflowRef: string; jobWorkflowRef?: string;
  runId: string; runAttempt: string; eventName: string;
};

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key)) &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + canonical(record[key])).join(",") + "}";
}
function hex(bytes: Uint8Array) { return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""); }

/**
 * Verifies the inspection object supplied by the trusted workflow coordinator.
 * This does not independently query Docker. Trust derives from the verified
 * GitHub workflow identity and the rule that only the host coordinator submits
 * this payload; the worker must never receive the OIDC token or submit evidence.
 */
export async function verifySandboxInspectionEvidence(
  evidence: unknown, identity: VerifiedRunnerIdentity, cryptoImpl: Crypto = crypto,
): Promise<{ verified: true; inspectionSha256: string } | { verified: false; reason: string }> {
  if (!exactKeys(evidence, TOP_KEYS)) return { verified: false, reason: "sandbox_evidence_shape_invalid" };
  if (evidence.version !== 1 || typeof evidence.attestationId !== "string" || !ID.test(evidence.attestationId) ||
      evidence.repository !== identity.repository || evidence.ref !== identity.ref ||
      evidence.commitSha !== identity.sha || evidence.workflowRef !== identity.workflowRef ||
      evidence.runId !== identity.runId || String(evidence.runAttempt) !== String(identity.runAttempt)) {
    return { verified: false, reason: "sandbox_runner_identity_binding_failed" };
  }
  const directWorkflow = identity.eventName === "workflow_dispatch" &&
    identity.workflowRef === "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test" &&
    identity.jobWorkflowRef === undefined;
  const reusableWorkflow = identity.eventName === "push" &&
    identity.workflowRef === "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test" &&
    identity.jobWorkflowRef === "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test";
  if (!directWorkflow && !reusableWorkflow) return { verified: false, reason: "sandbox_runner_identity_binding_failed" };
  if (!SHA256.test(evidence.containerIdHash) || typeof evidence.imageId !== "string" ||
      !/^sha256:[a-f0-9]{64}$/.test(evidence.imageId) || !SHA256.test(evidence.inspectionSha256) ||
      !Number.isSafeInteger(evidence.inspectedAt) || evidence.inspectedAt < 0) {
    return { verified: false, reason: "sandbox_evidence_metadata_invalid" };
  }
  const inspection = evidence.inspection;
  if (!inspection || typeof inspection !== "object" || Array.isArray(inspection)) {
    return { verified: false, reason: "sandbox_inspection_missing" };
  }
  const host = (inspection as any).HostConfig ?? {};
  const config = (inspection as any).Config ?? {};
  const mounts = Array.isArray((inspection as any).Mounts) ? (inspection as any).Mounts : [];
  const env = Array.isArray(config.Env) ? config.Env : [];
  const mount = mounts.length === 1 ? mounts[0] : null;
  if (typeof (inspection as any).Id !== "string" ||
      hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode((inspection as any).Id)))) !== evidence.containerIdHash ||
      typeof config.User !== "string" || !/^[1-9][0-9]*:[1-9][0-9]*$/.test(config.User) ||
      (inspection as any).State?.Status !== "created" || (inspection as any).State?.Running !== false ||
      (inspection as any).Image !== evidence.imageId || host.NetworkMode !== "none" ||
      host.ReadonlyRootfs !== true || host.Privileged === true ||
      !Array.isArray(host.CapDrop) || !host.CapDrop.includes("ALL") ||
      !Array.isArray(host.SecurityOpt) || !host.SecurityOpt.some((v: unknown) => v === "no-new-privileges" || v === "no-new-privileges:true") ||
      host.PidsLimit !== 64 || host.Memory !== 268435456 || host.NanoCpus !== 1000000000 ||
      typeof host.Tmpfs?.["/tmp"] !== "string" || !/^rw,noexec,nosuid,nodev,size=(?:16m|16777216)$/.test(host.Tmpfs["/tmp"]) ||
      host.PidMode === "host" || host.IpcMode === "host" || host.CgroupnsMode === "host" ||
      (Array.isArray(host.Binds) && host.Binds.length > 0) ||
      !mount || mount.Type !== "bind" || mount.Destination !== "/workspace" || mount.RW !== true ||
      mounts.length !== 1 || (Array.isArray(host.Devices) && host.Devices.length > 0) ||
      env.some((v: unknown) => typeof v === "string" && /(TOKEN|SECRET|API_KEY|PASSWORD|CREDENTIAL)/i.test(v))) {
    return { verified: false, reason: "sandbox_inspection_policy_failed" };
  }
  const actualDigest = hex(new Uint8Array(await cryptoImpl.subtle.digest("SHA-256", new TextEncoder().encode(canonical(inspection)))));
  if (actualDigest !== evidence.inspectionSha256) return { verified: false, reason: "sandbox_inspection_digest_mismatch" };
  return { verified: true, inspectionSha256: actualDigest };
}