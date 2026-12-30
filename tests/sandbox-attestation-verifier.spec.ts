import { verifySandboxInspectionEvidence } from "../supabase/functions/_shared/sandbox_attestation_verifier.ts";

function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(message); }
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  const item = value as Record<string, unknown>;
  return "{" + Object.keys(item).sort().map((key) => JSON.stringify(key) + ":" + canonical(item[key])).join(",") + "}";
}
function hex(bytes: Uint8Array) { return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""); }
async function sha(value: string) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))); }

const identity = { repository: "ikerato/Autonomiq", ref: "refs/heads/feature/auth-recovery-test",
  sha: "a".repeat(40), workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
  runId: "52600000000", runAttempt: "1", eventName: "workflow_dispatch" };
const inspection = {
  Id: "c".repeat(64), Image: "sha256:" + "b".repeat(64),
  Config: { User: "1000:1000", Env: ["HOME=/tmp"] },
  HostConfig: { NetworkMode: "none", ReadonlyRootfs: true, Privileged: false, CapDrop: ["ALL"],
    SecurityOpt: ["no-new-privileges"], PidsLimit: 64, Memory: 268435456, NanoCpus: 1000000000,
    Tmpfs: { "/tmp": "rw,noexec,nosuid,nodev,size=16m" }, Devices: [], PidMode: "", IpcMode: "private", CgroupnsMode: "private" },
  Mounts: [{ Type: "bind", Source: "/tmp/task-workspace", Destination: "/workspace", RW: true }],
  State: { Status: "created", Running: false },
};
async function evidence(overrides: Record<string, unknown> = {}) {
  return { version: 1, attestationId: "SBOX-TEST-0001", repository: identity.repository, ref: identity.ref,
    commitSha: identity.sha, workflowRef: identity.workflowRef, runId: identity.runId, runAttempt: 1,
    containerIdHash: await sha(inspection.Id), imageId: inspection.Image, inspection,
    inspectionSha256: await sha(canonical(inspection)), inspectedAt: 1800000000000, ...overrides };
}
Deno.test("sandbox evidence binds the actual inspected object to the verified workflow identity", async () => {
  const result = await verifySandboxInspectionEvidence(await evidence(), identity);
  assert(result.verified, "valid inspection evidence should pass");
});
Deno.test("sandbox evidence rejects mismatched workflow commit and run identity", async () => {
  const wrongSha = await verifySandboxInspectionEvidence(await evidence({ commitSha: "d".repeat(40) }), identity);
  const wrongRun = await verifySandboxInspectionEvidence(await evidence({ runId: "52600000001" }), identity);
  assert(!wrongSha.verified && wrongSha.reason === "sandbox_runner_identity_binding_failed", "commit mismatch must fail");
  assert(!wrongRun.verified && wrongRun.reason === "sandbox_runner_identity_binding_failed", "run mismatch must fail");
});
Deno.test("sandbox evidence rejects a tampered inspection digest and unsafe Docker settings", async () => {
  const badDigest = await verifySandboxInspectionEvidence(await evidence({ inspectionSha256: "0".repeat(64) }), identity);
  const unsafe = structuredClone(inspection); unsafe.HostConfig.NetworkMode = "bridge";
  const badPolicy = await verifySandboxInspectionEvidence(await evidence({ inspection: unsafe }), identity);
  assert(!badDigest.verified && badDigest.reason === "sandbox_inspection_digest_mismatch", "tampered digest must fail");
  assert(!badPolicy.verified && badPolicy.reason === "sandbox_inspection_policy_failed", "unsafe network must fail");
});
Deno.test("sandbox evidence rejects self-asserted trust fields and non-dispatch identities", async () => {
  const extra = await verifySandboxInspectionEvidence(await evidence({ trustLevel: "host_authenticated" }), identity);
  const push = await verifySandboxInspectionEvidence(await evidence(), { ...identity, eventName: "push" });
  assert(!extra.verified && extra.reason === "sandbox_evidence_shape_invalid", "extra trust claims must fail");
  assert(!push.verified && push.reason === "sandbox_runner_identity_binding_failed", "push identity must fail");
});

Deno.test("sandbox evidence accepts only the exact reusable caller and called workflow pair", async () => {
  const reusableIdentity = {
    ...identity,
    workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test",
    jobWorkflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
    eventName: "push",
  };
  const valid = await verifySandboxInspectionEvidence(
    await evidence({ workflowRef: reusableIdentity.workflowRef }),
    reusableIdentity,
  );
  const wrongCalledWorkflow = await verifySandboxInspectionEvidence(
    await evidence({ workflowRef: reusableIdentity.workflowRef }),
    { ...reusableIdentity, jobWorkflowRef: "attacker/repo/.github/workflows/agent.yml@refs/heads/main" },
  );
  assert(valid.verified, "exact reusable caller/callee pair should pass");
  assert(!wrongCalledWorkflow.verified && wrongCalledWorkflow.reason === "sandbox_runner_identity_binding_failed",
    "different reusable workflow must fail closed");
});
