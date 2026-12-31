"use strict";

import { createOwnerApprovalHandler } from "./owner_approval_handler.ts";

const ownerId = "11111111-1111-4111-8111-111111111111";
const baseEnv: Record<string, string> = {
  APP_ALLOWED_ORIGINS: "https://app.example.test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role",
  PLATFORM_APPROVAL_SIGNING_KEY: "synthetic-owner-approval-key-with-at-least-32-bytes",
  PLATFORM_OWNER_APPROVAL_ENABLED: "true",
};
const sha = "a".repeat(40);
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function request(body: unknown, auth = true, origin = "https://app.example.test") {
  return new Request("https://project.supabase.co/functions/v1/platform-owner-approval", {
    method: "POST",
    headers: {
      ...(auth ? { Authorization: "Bearer synthetic-owner-jwt" } : {}),
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}
function fixture(options: {
  enabled?: boolean; user?: boolean; member?: boolean;
  fetchImpl?: typeof fetch; env?: Record<string, string>;
} = {}) {
  const values = { ...baseEnv, ...(options.env ?? {}) };
  if (options.enabled === false) values.PLATFORM_OWNER_APPROVAL_ENABLED = "false";
  const calls: unknown[] = [];
  const deps = {
    env: (name: string) => values[name],
    now: () => 1800000000000,
    crypto,
    fetchImpl: options.fetchImpl ?? (async () => new Response(JSON.stringify({ workflow_runs: [] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    })),
    createUserClient: () => ({
      auth: { getUser: async () => ({
        data: { user: options.user === false ? null : { id: ownerId } }, error: null,
      }) },
    }),
    createAdmin: () => ({
      from: (table: string) => {
        const query: any = {
          select: (_columns: string) => query,
          eq: (_column: string, _value: unknown) => query,
          order: (_column: string, _options: unknown) => query,
          limit: (_count: number) => query,
          maybeSingle: async () => ({
            data: table === "platform_memberships" && options.member !== false
              ? { user_id: ownerId } : null,
            error: null,
          }),
          then: (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  return { deps, calls };
}
function run(id = 123, runNumber = 1808) {
  return {
    id, run_number: runNumber, name: "AUTONOMIQ branch checks",
    status: "completed", conclusion: "success", head_sha: sha,
    event: "push", created_at: "2026-12-31T10:00:00Z",
    updated_at: "2026-12-31T10:02:00Z",
    html_url: "https://github.com/ikerato/Autonomiq/actions/runs/123",
  };
}

Deno.test("CI read model is owner-authenticated and fails closed before GitHub fetch", async () => {
  let fetches = 0;
  const fetchImpl = async () => {
    fetches++;
    return new Response(JSON.stringify({ workflow_runs: [] }));
  };
  const disabled = fixture({ enabled: false, fetchImpl });
  const a = await createOwnerApprovalHandler(disabled.deps as any)(request({ action: "ci" }));
  const noAuth = fixture({ fetchImpl });
  const b = await createOwnerApprovalHandler(noAuth.deps as any)(request({ action: "ci" }, false));
  const nonOwner = fixture({ member: false, fetchImpl });
  const c = await createOwnerApprovalHandler(nonOwner.deps as any)(request({ action: "ci" }));
  assert(a.status === 503 && b.status === 401 && c.status === 403,
    "CI model must require enabled endpoint, valid session and active platform owner");
  assert(fetches === 0, "unauthorized requests must not call GitHub");
});

Deno.test("CI read model returns bounded sanitized runs with source and freshness metadata", async () => {
  let requestedUrl = "";
  const f = fixture({ fetchImpl: async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ workflow_runs: [run()] }), { status: 200 });
  } });
  const response = await createOwnerApprovalHandler(f.deps as any)(request({ action: "ci" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner can read CI status");
  assert(requestedUrl.includes("branch=feature%2Fauth-recovery-test") && requestedUrl.endsWith("&per_page=5"),
    "GitHub query must be pinned to the working branch and limited to five runs");
  assert(body.ci.runs.length === 1 && body.ci.runs[0].runNumber === 1808 &&
    body.ci.runs[0].conclusion === "success", "only normalized run metadata is returned");
  assert(body.ci.source.type === "github_actions_api" && body.ci.source.fetchedAt === 1800000000000 &&
    body.ci.source.staleAfterSeconds === 900, "source and freshness metadata are explicit");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "CI read model never grants execution or performs side effects");
  assert(body.ci.runs[0].headSha === sha && body.ci.runs[0].url.startsWith("https://github.com/"),
    "commit and safe GitHub link are preserved");
});

Deno.test("CI read model rejects extra request fields and invalid upstream payloads", async () => {
  const f = fixture();
  const handler = createOwnerApprovalHandler(f.deps as any);
  const extra = await handler(request({ action: "ci", branch: "main" }));
  const invalid = fixture({ fetchImpl: async () => new Response(JSON.stringify({
    workflow_runs: [{ ...run(), head_sha: "not-a-sha" }],
  }), { status: 200 }) });
  const bad = await createOwnerApprovalHandler(invalid.deps as any)(request({ action: "ci" }));
  const upstreamFailure = fixture({ fetchImpl: async () => new Response("unavailable", { status: 502 }) });
  const failed = await createOwnerApprovalHandler(upstreamFailure.deps as any)(request({ action: "ci" }));
  assert(extra.status === 400 && bad.status === 503 && failed.status === 503,
    "extra fields, malformed run data and GitHub failures must fail closed");
});


Deno.test("task read model returns the disabled queue and blocked task from the pinned branch source", async () => {
  const taskSource = {
    version: 1, enabled: false, branch: "feature/auth-recovery-test", maxTasksPerRun: 1,
    tasks: [{
      id: "DEVAGENT-001", title: "Read-only runner bootstrap", status: "blocked",
      validationProfile: "node-contract-only",
      allowedPaths: [".github/autonomiq-development-tasks.json", "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md"],
      dependencies: [],
    }],
  };
  let requestedUrl = "";
  const f = fixture({ fetchImpl: async (input) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify(taskSource), { status: 200 });
  } });
  const response = await createOwnerApprovalHandler(f.deps as any)(request({ action: "tasks" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner can read the development task plan");
  assert(requestedUrl.includes("raw.githubusercontent.com/ikerato/Autonomiq/feature/auth-recovery-test/") &&
    requestedUrl.endsWith(".github/autonomiq-development-tasks.json"),
    "task source must be pinned to the AUTONOMIQ feature branch");
  assert(body.taskPlan.enabled === false && body.taskPlan.maxTasksPerRun === 1 &&
    body.taskPlan.scope === "repository_task_plan_configuration_only",
    "queue state and single-task limit must be source-backed");
  assert(body.taskPlan.tasks.length === 1 && body.taskPlan.tasks[0].id === "DEVAGENT-001" &&
    body.taskPlan.tasks[0].status === "blocked", "blocked task must remain visibly blocked");
  assert(body.taskPlan.source.type === "github_raw_content" &&
    body.taskPlan.source.fetchedAt === 1800000000000 &&
    /^[a-f0-9]{64}$/.test(body.taskPlan.source.sha256),
    "task model must expose source, fetch time and content digest");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "task read model cannot enable the queue or execution");
});

Deno.test("task read model rejects malformed task definitions and upstream failures", async () => {
  const malformed = fixture({ fetchImpl: async () => new Response(JSON.stringify({
    version: 1, enabled: true, branch: "feature/auth-recovery-test", maxTasksPerRun: 1,
    tasks: [{ id: "DEVAGENT-001", title: "bad", status: "running", validationProfile: "x",
      allowedPaths: ["../../.env"], dependencies: [] }],
  }), { status: 200 }) });
  const bad = await createOwnerApprovalHandler(malformed.deps as any)(request({ action: "tasks" }));
  const unavailable = fixture({ fetchImpl: async () => new Response("unavailable", { status: 502 }) });
  const failed = await createOwnerApprovalHandler(unavailable.deps as any)(request({ action: "tasks" }));
  assert(bad.status === 503 && failed.status === 503,
    "malformed task data and source failures must fail closed");
});


Deno.test("audit read model returns bounded proposal and approval metadata without nonce secrets", async () => {
  const reviewRows = [{
    review_id: "REV-TEST-001", task_id: "DEVAGENT-001",
    repository: "ikerato/Autonomiq", branch: "feature/auth-recovery-test",
    base_sha: sha, path: "docs/AUTONOMIQ_DEVELOPMENT_AGENT.md",
    status: "awaiting_owner_review", created_at: "2026-12-31T10:00:00.000Z",
  }];
  const approvalRows = [{
    approval_id: "APR-TEST-001", proposal_sha256: "b".repeat(64),
    issued_at: "2026-12-31T10:01:00.000Z", expires_at: "2026-12-31T10:06:00.000Z",
    consumed_at: "2026-12-31T10:02:00.000Z",
  }];
  const decisionRows = [{
    review_id: "REV-TEST-002", decision: "rejected",
    reason: "Proposal scope was not sufficiently constrained.",
    decided_at: "2026-12-31T10:03:00.000Z",
  }];
  const base = fixture();
  const eqCalls: Array<{ table: string; column: string; value: unknown }> = [];
  const deps = {
    ...base.deps,
    createAdmin: () => ({
      from: (table: string) => {
        const query: any = {
          select: (_columns: string) => query,
          eq: (column: string, value: unknown) => { eqCalls.push({ table, column, value }); return query; },
          order: (_column: string, _options: unknown) => query,
          limit: (_count: number) => query,
          maybeSingle: async () => ({ data: { user_id: ownerId }, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({
            data: table === "platform_development_proposal_reviews" ? reviewRows :
              table === "platform_development_proposal_review_decisions" ? decisionRows : approvalRows,
            error: null,
          }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  const response = await createOwnerApprovalHandler(deps as any)(request({ action: "audit" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner can read proposal/approval audit metadata");
  assert(eqCalls.some((call) => call.table === "platform_approval_nonces" && call.column === "owner_user_id" && call.value === ownerId),
    "approval audit rows must be scoped to the authenticated owner");
  assert(body.audit.events.length === 4 && body.audit.events[0].type === "proposal_decision" &&
    body.audit.events[1].type === "approval_consumed",
    "decision, review, issue and consume events are ordered newest first");
  assert(body.audit.sources.length === 3 && body.audit.sources.every((source: any) =>
    source.type === "supabase_table" && source.staleAfterSeconds === 300),
    "review, approval and decision audit streams declare database source and freshness");
  assert(body.audit.events.every((event: any) => event.sourceTable &&
    event.nonce === undefined && event.nonceSha256 === undefined && event.ownerUserId === undefined),
    "audit exposes no raw nonce, nonce hash or owner UUID");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "audit model is strictly read-only");
});

Deno.test("audit read model fails closed for invalid rows and database errors", async () => {
  const base = fixture();
  const invalidDeps = {
    ...base.deps,
    createAdmin: () => ({
      from: (table: string) => {
        const query: any = {
          select: (_columns: string) => query,
          eq: (_column: string, _value: unknown) => query,
          order: (_column: string, _options: unknown) => query,
          limit: (_count: number) => query,
          maybeSingle: async () => ({ data: { user_id: ownerId }, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({
            data: table === "platform_development_proposal_reviews"
              ? [{ review_id: "bad", task_id: "DEVAGENT-001", repository: "ikerato/Autonomiq",
                  branch: "feature/auth-recovery-test", base_sha: sha, path: "docs/ok.md",
                  status: "awaiting_owner_review", created_at: "2026-12-31T10:00:00Z" }]
              : [],
            error: null,
          }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  const bad = await createOwnerApprovalHandler(invalidDeps as any)(request({ action: "audit" }));
  const errorDeps = {
    ...base.deps,
    createAdmin: () => ({
      from: (_table: string) => {
        const query: any = {
          select: (_columns: string) => query,
          eq: (_column: string, _value: unknown) => query,
          order: (_column: string, _options: unknown) => query,
          limit: (_count: number) => query,
          maybeSingle: async () => ({ data: { user_id: ownerId }, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({ data: null, error: { message: "db unavailable" } }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  const unavailable = await createOwnerApprovalHandler(errorDeps as any)(request({ action: "audit" }));
  assert(bad.status === 503 && unavailable.status === 503,
    "invalid audit rows and unavailable audit sources must fail closed");
});


Deno.test("agent control read model cross-checks roadmap, task config and private database state", async () => {
  const taskPlan = {
    version: 1, enabled: false, branch: "feature/auth-recovery-test", maxTasksPerRun: 1,
    tasks: [{ id: "DEVAGENT-001", title: "Read-only runner bootstrap", status: "blocked",
      validationProfile: "node-contract-only", allowedPaths: ["docs/AUTONOMIQ_DEVELOPMENT_AGENT.md"],
      dependencies: [] }],
  };
  const roadmap = {
    schemaVersion: 1, repository: "ikerato/Autonomiq", workingBranch: "feature/auth-recovery-test",
    currentVerifiedState: {
      taskQueueEnabled: false, queueEnabled: false, executionAllowed: false,
      automaticRepositoryWrites: false, productionDeployments: false,
      proposalGeneration: "offline_contract_only_no_model_calls",
      singleWorkerEnforcement: { invariants: {
        agentCount: 1, maxConcurrentModelCalls: 1, modelCallsAllowed: false,
        queueEnabled: false, executionAllowed: false,
      } },
    },
  };
  const base = fixture();
  const eqCalls: Array<{ table: string; column: string; value: unknown }> = [];
  const deps = {
    ...base.deps,
    fetchImpl: async (input: RequestInfo | URL) => new Response(
      String(input).includes("autonomiq-development-tasks.json")
        ? JSON.stringify(taskPlan) : JSON.stringify(roadmap),
      { status: 200 },
    ),
    createAdmin: () => ({
      from: (table: string) => {
        const query: any = {
          select: (_columns: string) => query,
          eq: (column: string, value: unknown) => { eqCalls.push({ table, column, value }); return query; },
          order: (_column: string, _options: unknown) => query,
          limit: (_count: number) => query,
          maybeSingle: async () => ({ data: { user_id: ownerId }, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({
            data: table === "platform_development_tasks"
              ? [{ task_id: "DEVAGENT-001", repository: "ikerato/Autonomiq",
                  branch: "feature/auth-recovery-test", status: "blocked",
                  updated_at: "2026-12-31T10:00:00Z" }]
              : [],
            error: null,
          }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  const response = await createOwnerApprovalHandler(deps as any)(request({ action: "agent" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner can read agent control state");
  assert(eqCalls.some((call) => call.table === "platform_autonomy_policies" && call.column === "owner_user_id" && call.value === ownerId),
    "autonomy policy rows must be scoped to the authenticated owner");
  assert(body.agent.status === "disabled_by_policy" && body.agent.configurationDrift === false &&
    body.agent.taskStatusDrift === false, "consistent sources report disabled-by-policy state");
  assert(body.agent.controls.executionAllowed === false && body.agent.controls.modelCallsAllowed === false &&
    body.agent.controls.queueEnabled === false && body.agent.controls.automaticRepositoryWrites === false,
    "agent execution, model calls, queue and writes remain disabled");
  assert(body.agent.tasks[0].id === "DEVAGENT-001" && body.agent.tasks[0].status === "blocked" &&
    body.agent.activePolicyCount === 0, "private DB task state and active policy count are visible without IDs");
  assert(body.agent.sources.length === 4 && body.agent.sources.every((source: any) =>
    source.fetchedAt === 1800000000000 && source.staleAfterSeconds > 0),
    "all four sources declare freshness");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "agent status read model is strictly read-only");
});

Deno.test("agent control read model fails closed on task drift or unavailable sources", async () => {
  const taskPlan = { version: 1, enabled: false, branch: "feature/auth-recovery-test", maxTasksPerRun: 1,
    tasks: [{ id: "DEVAGENT-001", status: "blocked" }] };
  const roadmap = { schemaVersion: 1, repository: "ikerato/Autonomiq", workingBranch: "feature/auth-recovery-test",
    currentVerifiedState: { taskQueueEnabled: false, queueEnabled: false, executionAllowed: false,
      automaticRepositoryWrites: false, productionDeployments: false,
      proposalGeneration: "offline_contract_only_no_model_calls",
      singleWorkerEnforcement: { invariants: { agentCount: 1, maxConcurrentModelCalls: 1,
        modelCallsAllowed: false, queueEnabled: false, executionAllowed: false } } } };
  const base = fixture();
  const driftDeps = {
    ...base.deps,
    fetchImpl: async (input: RequestInfo | URL) => new Response(
      String(input).includes("autonomiq-development-tasks.json") ? JSON.stringify(taskPlan) : JSON.stringify(roadmap),
      { status: 200 },
    ),
    createAdmin: () => ({
      from: (table: string) => {
        const query: any = {
          select: (_columns: string) => query, eq: (_column: string, _value: unknown) => query,
          order: (_column: string, _options: unknown) => query, limit: (_count: number) => query,
          maybeSingle: async () => ({ data: { user_id: ownerId }, error: null }),
          then: (resolve: (value: unknown) => unknown) => resolve({
            data: table === "platform_development_tasks"
              ? [{ task_id: "DEVAGENT-001", repository: "ikerato/Autonomiq",
                  branch: "feature/auth-recovery-test", status: "pending",
                  updated_at: "2026-12-31T10:00:00Z" }] : [],
            error: null,
          }),
        };
        return query;
      },
      rpc: async () => ({ data: false, error: null }),
    }),
  };
  const drift = await createOwnerApprovalHandler(driftDeps as any)(request({ action: "agent" }));
  const driftBody = await drift.json();
  assert(drift.status === 200 && driftBody.agent.configurationDrift === true &&
    driftBody.agent.status === "configuration_drift_fail_closed" &&
    driftBody.executionAllowed === false, "task status drift must fail closed");

  const unavailableDeps = { ...base.deps, fetchImpl: async () => new Response("unavailable", { status: 502 }) };
  const unavailable = await createOwnerApprovalHandler(unavailableDeps as any)(request({ action: "agent" }));
  assert(unavailable.status === 503, "unavailable roadmap/task source must fail closed");
});


Deno.test("roadmap read model returns bounded phase summaries with source digest and freshness", async () => {
  const roadmap = {
    schemaVersion: 1, repository: "ikerato/Autonomiq", workingBranch: "feature/auth-recovery-test",
    environment: "AUTONOMIQ-TEST", updatedAt: "2026-12-31",
    safeNextStep: "Build read-only roadmap UI; keep execution disabled.",
    currentVerifiedState: {
      ownerControlPlane: "CI/task/audit/agent controls verified",
      lastSuccessfulCiRun: 1850, lastCodeCommitValidated: sha,
      taskQueueEnabled: false, queueEnabled: false, executionAllowed: false,
      automaticRepositoryWrites: false, productionDeployments: false,
      proposalGeneration: "offline_contract_only_no_model_calls",
    },
    phases: [{
      id: "OCP-01", name: "Owner Control Plane", domain: "owner_control_plane",
      status: "in_progress", dependsOn: ["AGENT-01"],
      ownerGate: "Platform owner auth required.", progressNote: "Read-only views validated.",
    }],
  };
  const f = fixture({ fetchImpl: async (input) => {
    assert(String(input).includes(".github/autonomiq-development-roadmap.json"),
      "roadmap source must be pinned to the roadmap file");
    return new Response(JSON.stringify(roadmap), { status: 200 });
  } });
  const response = await createOwnerApprovalHandler(f.deps as any)(request({ action: "roadmap" }));
  const body = await response.json();
  assert(response.status === 200 && body.success === true, "owner can read roadmap summary");
  assert(body.roadmap.phases.length === 1 && body.roadmap.phases[0].id === "OCP-01" &&
    body.roadmap.phases[0].status === "in_progress", "roadmap phases are summarized");
  assert(body.roadmap.currentVerifiedState.executionAllowed === false &&
    body.roadmap.currentVerifiedState.taskQueueEnabled === false &&
    body.roadmap.currentVerifiedState.lastSuccessfulCiRun === 1850, "safety controls remain explicit and no extra fields leak");
  assert(body.roadmap.source.type === "github_raw_content" &&
    /^[a-f0-9]{64}$/.test(body.roadmap.source.sha256) &&
    body.roadmap.source.fetchedAt === 1800000000000 &&
    body.roadmap.source.staleAfterSeconds === 900, "roadmap source digest and freshness are returned");
  assert(body.executionAllowed === false && body.sideEffectsPerformed === false,
    "roadmap read model is strictly read-only");
});

Deno.test("roadmap read model rejects malformed phases and unavailable source", async () => {
  const malformed = {
    schemaVersion: 1, repository: "ikerato/Autonomiq", workingBranch: "feature/auth-recovery-test",
    environment: "AUTONOMIQ-TEST", updatedAt: "2026-12-31", safeNextStep: "next",
    currentVerifiedState: { ownerControlPlane: "ok", lastSuccessfulCiRun: 1850,
      lastCodeCommitValidated: sha, taskQueueEnabled: false, queueEnabled: false,
      executionAllowed: false, automaticRepositoryWrites: false, productionDeployments: false,
      proposalGeneration: "offline_contract_only_no_model_calls" },
    phases: [{ id: "OCP-01", name: "Owner Control Plane", domain: "owner_control_plane",
      status: "completed", dependsOn: [] }],
  };
  const base = fixture({ fetchImpl: async () => new Response(JSON.stringify(malformed), { status: 200 }) });
  const bad = await createOwnerApprovalHandler(base.deps as any)(request({ action: "roadmap" }));
  const unavailable = fixture({ fetchImpl: async () => new Response("unavailable", { status: 503 }) });
  const failed = await createOwnerApprovalHandler(unavailable.deps as any)(request({ action: "roadmap" }));
  assert(bad.status === 503 && failed.status === 503,
    "invalid phase status and unavailable roadmap source must fail closed");
});
