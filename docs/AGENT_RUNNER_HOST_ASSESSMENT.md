# AUTONOMIQ Development Agent Runner Host Assessment

**Decision:** GitHub-hosted standard Ubuntu runner is the leading zero-infrastructure candidate, but it is not activated and no secret is configured.

## Facts verified

- Repository: `ikerato/Autonomiq`.
- Visibility: public.
- Current development branch: `feature/auth-recovery-test`.
- Default branch: `main`.
- GitHub documents standard hosted runner usage as free and unlimited for public repositories. This applies to standard runners, not larger runners.
- GitHub-hosted jobs run in fresh runner instances. This gives a clean ephemeral execution environment rather than a persistent bot process.

## Candidate comparison

### GitHub-hosted standard runner — preferred candidate

Advantages:
- No VM or always-on server to pay for or maintain.
- Standard runner usage is free for this public repository.
- Ephemeral VM per job supports clean checkout, isolated validation and disposal.
- Existing CI and sandbox code can be reused.

Risks:
- A workflow that receives a secret and executes attacker-controlled code can leak that secret.
- A public repository's source and logs are visible; secrets must never be printed, written to artifacts, or embedded in command output.
- A workflow must not accept arbitrary refs or run untrusted pull-request code while the agent credential is available.
- Public standard runner usage is free, but this does not make model inference, external APIs, or any separate paid service free.

Required controls before any credential is added:
1. Dedicated workflow, separate from ordinary CI.
2. Start with `workflow_dispatch` only. Do not enable schedule until dry-run and security tests are accepted.
3. No `pull_request`, `pull_request_target`, `workflow_run`, or arbitrary external dispatch inputs for the credential-bearing job.
4. Checkout only the fixed trusted branch and a validated commit SHA; never checkout a PR head or user-supplied ref.
5. Explicit least-privilege permissions: `contents: read`; all other GITHUB_TOKEN permissions `none`. No GitHub write token or service-role key.
6. Pin third-party Actions to reviewed full commit SHAs.
7. Scope the HMAC key to a dedicated GitHub Actions Environment/secret, not repository-wide variables. Decide whether required reviewer approval is needed before first secret-bearing execution.
8. Pass the secret only to the single signing/ingestion step. Never echo it, serialize it, upload it, or expose it to build/test commands.
9. Keep the runner's only permitted network action as the signed proposal ingestion endpoint. It must not write GitHub files, merge, deploy, alter Supabase, or trigger external business communications.
10. Enforce a strict timeout and concurrency group; cancel stale runs; keep execution and proposal submission as separate permissions.
11. Run the initial end-to-end test with synthetic credentials against an isolated local endpoint, not the live Supabase project.

### Local Mac runner — fallback

Advantages:
- No hosted compute charge.
- Secret can be held in macOS Keychain.
- Full control over the machine and local test environment.

Disadvantages:
- Requires the Mac to be on, awake, connected and maintained.
- A persistent local process increases endpoint and workstation exposure.
- Less suitable for unattended, always-available autonomy.

## Recommendation

Use a dedicated GitHub-hosted standard runner for the first controlled pilot because the repository is public and the standard hosted runner is free. Begin with a manually dispatched, read-only/dry-run workflow. Only after it passes the security review should a narrowly scoped environment secret be considered. Scheduled autonomous operation is a later phase.

This is a host recommendation, not authorization to create a secret, add a credential, enable a workflow, or activate the ingestion endpoint.


## Current implementation checkpoint — 2026-12-29

- GitHub-hosted standard runners are now used by the ordinary branch-check workflow to run the disposable **read-only validation sandbox**. This is not a dedicated unattended development-agent workflow.
- The current job has `permissions: contents: read`, checkout credentials are not persisted, and the runner receives no repository secrets. It validates the fixed `feature/auth-recovery-test` commit and runs an allowlisted test profile in a disposable Docker container.
- CI #1272 completed with 3/3 jobs success. This proves the read-only validation path and existing checks, not autonomous task selection, model inference, file editing, proposal submission, or continuous scheduling.
- No `workflow_dispatch`-only credential-bearing workflow, OIDC trust, signing secret, ingestion activation, schedule, or persistent agent process exists. The host recommendation remains a candidate design, not an activated service.


## OIDC identity verification checkpoint — 2026-12-29

- A pure server-side GitHub Actions OIDC verifier has been added and is awaiting CI validation. It pins the official GitHub issuer/discovery/JWKS, RS256, the exact workflow/ref/SHA/event/audience, hosted-runner claim, and immutable repository/owner IDs.
- The repository was created on 2026-12-19, so its immutable subject includes owner ID `371124626` and repository ID `1503359773`.
- No dedicated workflow exists yet; `id-token: write` has not been granted; no token is requested; no secret is configured. The verifier is not connected to Supabase and does not check replay (`jti`) yet. It never authorizes execution.

- CI #1296 completed with 3/3 jobs success, including Deno type-check and synthetic RS256 OIDC verifier tests. No real OIDC token, workflow permission, secret, Supabase integration or task execution was enabled.


## Server-side OIDC attestation integration — 2026-12-29

- The policy Edge Function now has an `attest` route that verifies GitHub OIDC identity, checks the active owner-bound policy and membership, and records the one-time `jti` plus run identity through a service-role-only atomic RPC. The route has a separate `PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED` gate and never enables execution.
- Local migration `202612290006_platform_autonomy_runner_attestations.sql` creates a private RLS ledger and atomic replay constraints. CI #1307 applied it successfully to an isolated local Supabase database; its pgTAP test initially exposed a test-only privilege mistake, now corrected. CI #1308/#1309 pending.
- No real OIDC token has been requested, no workflow has `id-token: write`, no remote migration/deployment/secrets, and no writer is enabled.

- CI #1310 completed 3/3 success. Local Supabase applied migration `202612290006` and all 23 pgTAP assertions for the private OIDC replay ledger passed. OIDC remains disabled; no real token or workflow permission was used.

- CI #1316 also validates the first deterministic host-side proposal writer: a single allowlisted file is applied only inside a temporary export; the source checkout remains unchanged and no model code or commands execute. The workspace is not yet mounted into Docker for tests.

- CI #1322 validates the complete temporary proposal cycle: deterministic patch applied only to an ephemeral workspace, synthetic local validation commit, Docker read-only tests (31/31), host inspection and cleanup. The real branch checkout remains unchanged; no model provider is called.


## Gemini proposal generation boundary — CI #1346

The Gemini proposal adapter and request body are validated offline. Model calls remain disabled, no provider credentials are read, and no repository source is transmitted. CI #1346 passed 3/3 jobs. A future live connection must use short-lived runner identity, owner-bound policy, durable budget reservation and a verified no-billing/free-tier configuration.


## OIDC proposal ingestion boundary — CI #1361

An OIDC-only proposal-ingestion endpoint and atomic SQL RPC now exist in the test branch. The handler validates the signed GitHub identity, active owner policy, membership, and proposal base SHA. CI passed 3/3, including local isolated migrations and 36 Deno tests. This is not a live GitHub runner integration: the dedicated workflow file is absent, tests use synthetic JWTs/mock JWKS, and no \`id-token: write\` permission or endpoint feature flag has been enabled. No deployment, remote migration, or secret creation.


## Manual identity workflow and end-to-end roadmap — 2026-12-29

Added a manual-only identity-check workflow on the feature branch with contents: read and job-scoped id-token: write. It verifies a real GitHub Actions OIDC token locally against the pinned issuer/JWKS and expected repository/ref/workflow claims, without calling Supabase or persisting the token. The workflow has not been executed. GitHub requires workflow_dispatch workflows to be present on the default branch for manual dispatch; main remains untouched, so no live run is claimed. The complete task/dependency plan is in .github/autonomiq-development-roadmap.json and docs/DEVELOPMENT_AGENT_EXECUTION_PLAYBOOK.md.


CI #1368 (commit 48a256d7262a8ed9cf11b3bfc82ea0fd97a2d105) passed 3/3 jobs. The workflow contract and Deno type-check passed. This does not represent a live OIDC token run; the manual workflow has not been dispatched.
