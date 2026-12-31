import { createRequire } from "node:module";
import { join } from "node:path";
import { verifyGitHubActionsOidcToken } from "../../supabase/functions/_shared/github_actions_oidc_verifier.ts";

const require = createRequire(import.meta.url);
const { createSandboxPreStartEvidence } = require("../../scripts/development-agent/sandbox_host_coordinator.cjs");
const { canonical } = require("../../scripts/development-agent/sandbox_evidence_envelope.cjs");

const EXPECTED_BASE = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq",
  repositoryId: "1503359773",
  repositoryOwnerId: "371124626",
  ref: "refs/heads/feature/auth-recovery-test",
} as const;

const CHECKS_WORKFLOW_REF =
  "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test";
const AGENT_WORKFLOW_REF =
  "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test";

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error("required_live_sandbox_input_missing:" + name);
  return value;
}

async function requestOidcToken(): Promise<string> {
  const url = new URL(required("ACTIONS_ID_TOKEN_REQUEST_URL"));
  if (url.protocol !== "https:" || !/^(?:pipelines|run-actions-[a-z0-9-]+)\.actions\.githubusercontent\.com$/.test(url.hostname) ||
      (url.port !== "" && url.port !== "443") || url.username || url.password || url.hash ||
      !url.pathname.startsWith("/") || url.pathname.startsWith("//")) {
    throw new Error("github_oidc_request_url_untrusted:" + JSON.stringify({
      protocol: url.protocol, hostname: url.hostname, portAllowed: url.port === "" || url.port === "443",
      hasCredentials: Boolean(url.username || url.password), hasFragment: Boolean(url.hash),
      pathShapeAllowed: url.pathname.startsWith("/") && !url.pathname.startsWith("//"),
    }));
  }
  url.searchParams.set("audience", EXPECTED_BASE.audience);
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + required("ACTIONS_ID_TOKEN_REQUEST_TOKEN"), Accept: "application/json" },
  });
  if (!response.ok || !response.body) throw new Error("github_oidc_token_request_failed:" + response.status);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 32768) { await reader.cancel(); throw new Error("github_oidc_token_response_too_large"); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (typeof payload?.value !== "string" || payload.value.length < 100) throw new Error("github_oidc_token_response_invalid");
  return payload.value;
}

async function main() {
  const repository = required("GITHUB_REPOSITORY");
  const ref = required("GITHUB_REF");
  const sha = required("GITHUB_SHA");
  const eventName = required("GITHUB_EVENT_NAME");
  const runId = required("GITHUB_RUN_ID");
  const runAttempt = required("GITHUB_RUN_ATTEMPT");
  const runnerTemp = required("RUNNER_TEMP");
  const imageRef = required("AUTONOMIQ_SANDBOX_IMAGE");
  if (repository !== EXPECTED_BASE.repository || ref !== EXPECTED_BASE.ref ||
      (eventName !== "push" && eventName !== "workflow_dispatch") ||
      !/^[a-f0-9]{40}$/.test(sha) || !/^\d+$/.test(runId) || !/^[1-9]\d{0,3}$/.test(runAttempt)) {
    throw new Error("live_sandbox_workflow_context_not_allowed");
  }

  // Push is a reusable call from autonomiq-checks.yml. Manual dispatch runs
  // this workflow directly and must not carry reusable-workflow claims.
  const expected = eventName === "push"
    ? { ...EXPECTED_BASE, sha, workflowRef: CHECKS_WORKFLOW_REF, jobWorkflowRef: AGENT_WORKFLOW_REF, eventName: "push" as const }
    : { ...EXPECTED_BASE, sha, workflowRef: AGENT_WORKFLOW_REF, eventName: "workflow_dispatch" as const };

  const token = await requestOidcToken();
  const oidc = await verifyGitHubActionsOidcToken(token, expected);
  if (!oidc.verified || !oidc.identity) throw new Error("live_oidc_identity_rejected:" + String(oidc.reason));
  const identity = oidc.identity;
  if (identity.runId !== runId || identity.runAttempt !== runAttempt ||
      identity.workflowRef !== expected.workflowRef ||
      identity.jobWorkflowRef !== ("jobWorkflowRef" in expected ? expected.jobWorkflowRef : undefined) ||
      identity.eventName !== eventName) {
    throw new Error("live_oidc_run_context_mismatch");
  }

  const imageResult = await new Deno.Command("docker", {
    args: ["image", "inspect", "--format", "{{.Id}}", imageRef],
    stdout: "piped", stderr: "piped",
  }).output();
  if (!imageResult.success) throw new Error("pinned_sandbox_image_inspect_failed");
  const imageId = new TextDecoder().decode(imageResult.stdout).trim();
  if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) throw new Error("pinned_sandbox_image_id_invalid");

  const workspace = join(runnerTemp, "autonomiq-live-oidc-sandbox-" + runId + "-" + runAttempt);
  await Deno.mkdir(workspace, { recursive: true });
  const label = "autonomiq-live-oidc-" + runId + "-" + runAttempt;
  const command = ["node", "-e", "console.log('AUTONOMIQ live OIDC pre-start probe')"];
  const dockerArgs = [
    "create", "--label", label, "--network", "none", "--read-only", "--user", "1000:1000",
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "64",
    "--memory", "256m", "--cpus", "1", "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m",
    "--mount", `type=bind,src=${workspace},dst=/workspace`, "--env", "HOME=/tmp",
    imageId, ...command,
  ];
  let createdId: string | null = null;
  try {
    const result = createSandboxPreStartEvidence({
      dockerArgs,
      expected: { imageId, user: "1000:1000", workspacePath: workspace, command },
      identity,
      attestationId: "SBOX-" + runId + "-" + runAttempt,
      inspectedAt: Date.now(),
    });
    createdId = result.containerId;
    const evidencePath = join(Deno.cwd(), "dist", "autonomiq-live-oidc-sandbox-evidence.json");
    await Deno.mkdir(join(Deno.cwd(), "dist"), { recursive: true });
    await Deno.writeTextFile(evidencePath, canonical(result.envelope));
    const predicatePath = join(Deno.cwd(), "dist", "autonomiq-live-oidc-sandbox-predicate.json");
    await Deno.writeTextFile(predicatePath, JSON.stringify({
      repository: identity.repository, ref: identity.ref, commit: identity.sha,
      workflow: ".github/workflows/autonomiq-development-agent.yml", runId: identity.runId,
      runAttempt: identity.runAttempt,
    }));
    const tokenPath = join(runnerTemp, "autonomiq-live-oidc-token-" + runId + "-" + runAttempt + ".tmp");
    await Deno.writeTextFile(tokenPath, token, { mode: 0o600 });
    await Deno.chmod(tokenPath, 0o600);
    console.log(JSON.stringify({
      oidcVerified: true, sandboxEvidenceCreated: true, started: result.started,
      submitted: result.submitted, repository: identity.repository, ref: identity.ref,
      sha: identity.sha, workflowRef: identity.workflowRef, runId: identity.runId,
      runAttempt: identity.runAttempt, containerIdHash: result.envelope.containerIdHash,
      inspectionSha256: result.envelope.inspectionSha256, tokenPrinted: false,
      tokenStoredOnlyInRunnerTemp: true, executionAllowed: false,
    }));
  } finally {
    const cleanup = await new Deno.Command("docker", {
      args: ["ps", "-aq", "--filter", "label=" + label], stdout: "piped", stderr: "null",
    }).output();
    const ids = new TextDecoder().decode(cleanup.stdout).trim().split(/\s+/).filter(Boolean);
    for (const id of new Set([...ids, ...(createdId ? [createdId] : [])])) {
      await new Deno.Command("docker", { args: ["rm", "--force", id], stdout: "null", stderr: "null" }).output();
    }
    await Deno.remove(workspace, { recursive: true }).catch(() => {});
  }
}

try { await main(); }
catch (error) {
  console.error(error instanceof Error ? error.message : "live_oidc_sandbox_evidence_failed");
  Deno.exit(1);
}
