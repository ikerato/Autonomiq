import { verifyGitHubActionsOidcToken } from "../../supabase/functions/_shared/github_actions_oidc_verifier.ts";

const EXPECTED = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq",
  repositoryId: "1503359773",
  repositoryOwnerId: "371124626",
  ref: "refs/heads/feature/auth-recovery-test",
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-development-agent.yml@refs/heads/feature/auth-recovery-test",
} as const;

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error("required_runner_identity_input_missing:" + name);
  return value;
}

async function main() {
  const repository = required("GITHUB_REPOSITORY");
  const ref = required("GITHUB_REF");
  const event = required("GITHUB_EVENT_NAME");
  const sha = required("GITHUB_SHA");
  if (repository !== EXPECTED.repository || ref !== EXPECTED.ref || event !== "workflow_dispatch" ||
      !/^[a-f0-9]{40}$/.test(sha)) throw new Error("runner_workflow_context_not_allowed");

  const requestUrl = new URL(required("ACTIONS_ID_TOKEN_REQUEST_URL"));
  if (requestUrl.protocol !== "https:" || requestUrl.hostname !== "pipelines.actions.githubusercontent.com" ||
      requestUrl.port !== "" || requestUrl.username !== "" || requestUrl.password !== "" ||
      requestUrl.hash !== "") throw new Error("github_oidc_token_request_url_not_trusted");
  requestUrl.searchParams.set("audience", EXPECTED.audience);
  const response = await fetch(requestUrl, {
    method: "GET",
    redirect: "error",
    headers: { Authorization: "Bearer " + required("ACTIONS_ID_TOKEN_REQUEST_TOKEN"), Accept: "application/json" },
  });
  if (!response.ok || !response.body) throw new Error("github_oidc_token_request_failed:" + response.status);
  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null && (!/^\d+$/.test(declaredLength) || Number(declaredLength) > 32768)) {
    await response.body.cancel();
    throw new Error("github_oidc_token_response_too_large");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 32768) {
        await reader.cancel();
        throw new Error("github_oidc_token_response_too_large");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let payload: unknown;
  try { payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new Error("github_oidc_token_response_invalid"); }
  if (!payload || typeof payload !== "object" || typeof (payload as { value?: unknown }).value !== "string" ||
      (payload as { value: string }).value.length < 100) {
    throw new Error("github_oidc_token_response_invalid");
  }

  const tokenValue = (payload as { value: string }).value;
  const result = await verifyGitHubActionsOidcToken(tokenValue, { ...EXPECTED, sha });
  if (!result.verified || !result.identity) {
    throw new Error("github_oidc_identity_verification_failed:" + String(result.reason ?? "unknown"));
  }
  const identity = result.identity;
  console.log(JSON.stringify({
    verified: true, repository: identity.repository, ref: identity.ref, sha: identity.sha,
    workflowRef: identity.workflowRef, eventName: identity.eventName, runId: identity.runId,
    runAttempt: identity.runAttempt, runnerEnvironment: identity.runnerEnvironment,
    executionAllowed: false, sideEffectsPerformed: false, tokenPrinted: false, tokenPersisted: false,
    nextGate: result.nextGate,
  }, null, 2));
}
try { await main(); }
catch (error) {
  console.error(error instanceof Error ? error.message : "github_oidc_identity_check_failed");
  Deno.exit(1);
}
