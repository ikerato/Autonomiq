import { verifyGitHubActionsOidcToken } from "../../supabase/functions/_shared/github_actions_oidc_verifier.ts";

const EXPECTED = {
  audience: "autonomiq-development-agent",
  repository: "ikerato/Autonomiq",
  repositoryId: "1503359773",
  repositoryOwnerId: "371124626",
  ref: "refs/heads/feature/auth-recovery-test",
  workflowRef: "ikerato/Autonomiq/.github/workflows/autonomiq-checks.yml@refs/heads/feature/auth-recovery-test",
  eventName: "push",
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
  if (repository !== EXPECTED.repository || ref !== EXPECTED.ref || event !== "push" ||
      !/^[a-f0-9]{40}$/.test(sha)) throw new Error("runner_workflow_context_not_allowed");

  const requestUrl = new URL(required("ACTIONS_ID_TOKEN_REQUEST_URL"));
  requestUrl.searchParams.set("audience", EXPECTED.audience);
  const response = await fetch(requestUrl, {
    method: "GET",
    headers: { Authorization: "Bearer " + required("ACTIONS_ID_TOKEN_REQUEST_TOKEN"), Accept: "application/json" },
    redirect: "error",
  });
  if (!response.ok) throw new Error("github_oidc_token_request_failed:" + response.status);
  const payload = await response.json();
  if (!payload || typeof payload.value !== "string" || payload.value.length < 100) {
    throw new Error("github_oidc_token_response_invalid");
  }

  const result = await verifyGitHubActionsOidcToken(payload.value, { ...EXPECTED, sha });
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
