# AUTONOMIQ Development Agent Credential Lifecycle

**Status:** implementation contract and tests only. No credential has been generated, stored, distributed, or activated.

## Purpose and trust boundary

The development agent may submit a proposal for owner review. Its credential authenticates only that ingestion request. It is not a Supabase user token, service-role key, GitHub token, deployment credential, or permission to execute a proposal.

The agent must never receive `SUPABASE_SERVICE_ROLE_KEY`. The Edge Function holds its own service-role credential and writes only through the private atomic RPC. Proposal ingestion remains disabled until separately authorized.

## Versioned HMAC credentials

The Edge Function reads the following server-side environment values:

- `PLATFORM_AGENT_INGEST_ACTIVE_KEY_ID`
- `PLATFORM_AGENT_INGEST_ACTIVE_SIGNING_KEY`
- Optional pair: `PLATFORM_AGENT_INGEST_PREVIOUS_KEY_ID` and `PLATFORM_AGENT_INGEST_PREVIOUS_SIGNING_KEY`
- Existing kill switch: `PLATFORM_AGENT_INGEST_ENABLED`

The active ID/key pair is mandatory. The previous ID/key pair must be either both present or both absent. IDs must be distinct and match the strict identifier format. Each key must contain at least 32 UTF-8 bytes. Unknown IDs, malformed pairs, duplicate IDs and invalid keys fail closed.

The client sends `x-autonomiq-key-id`. The HMAC binds the key ID, timestamp, nonce and raw-body SHA-256:

`keyId.timestamp.nonce.bodySha256`

This prevents an attacker from changing the key selector without invalidating the signature. The timestamp window remains 60 seconds; the nonce ledger rejects replays.

Only the active and one previous key are accepted. No unbounded key list or database-stored secret is introduced.

## Planned rotation (no downtime)

For an ordinary rotation from K1 to K2:

1. Generate K2 outside the repository using a cryptographically secure random generator. Assign a new non-secret key ID.
2. Store K2 only in the selected runner's secret store and the Supabase Edge Function secret store. Do not put it in source, SQL, logs, project documentation, screenshots, GitHub files, or ordinary environment files committed to Git.
3. Configure the server with K1 as active and K2 as previous. Deploy only after explicit owner authorization. The agent continues using K1.
4. Switch the runner to K2. The server accepts both IDs during the overlap. Verify a synthetic, non-production proposal in an isolated environment.
5. Promote K2 to active and retain K1 as previous during the rollback window.
6. After confirming no legitimate K1 requests remain, remove K1 from the previous slot and deploy the retirement. K1 is then rejected.

For suspected compromise, disable ingestion immediately and rotate without retaining the compromised key as previous. Availability is secondary to revocation.

## Storage and operational decisions

- Server-side key material belongs only in Supabase Edge Function secrets (or a future dedicated secret manager), never in a database table.
- Runner-side key material must be injected at runtime by the selected host's secret manager. The host has not yet been selected; no secret has been created.
- The key ID is an identifier, not a secret.
- Never print keys, include them in errors, test fixtures beyond clearly synthetic constants, or expose them through the Owner Control Plane.
- No credential endpoint, self-service key issuance, key download UI, automatic secret rotation, or secret persistence in the agent process has been implemented.
- The current client is a pure request builder: it accepts the key as an explicit argument and does not read environment variables, perform network I/O, or persist it.
- A single shared HMAC key is a bounded first transport mechanism, not the final ideal identity system. Before broad autonomy, evaluate short-lived workload identity or an isolated signing broker so the agent does not need a long-lived shared secret.

## Verification performed

- Server verifier tests cover active key acceptance (existing valid-request test), previous key acceptance, unknown key rejection, and incomplete previous-key configuration rejection.
- Client tests cover key ID binding into the HMAC, header emission, invalid key ID rejection, endpoint restrictions, timestamp validation, nonce generation and offline/no-side-effect behavior.
- CI #1179 passed 3/3 jobs on the code SHA recorded in the master document.
- Tests use synthetic fixture keys only. No real key was generated or used.

## Explicitly not done

No Supabase secret changes, function deployment, runner secret injection, endpoint activation, production access, external calls, GitHub write token, service-role transfer, autonomous execution, or expenditure. `DEVAGENT-001` remains blocked.


## Short-lived GitHub Actions workload identity — design checkpoint (2026-12-29)

Prefer GitHub Actions OIDC over introducing a long-lived shared HMAC credential for runner identity. A pure verifier now validates GitHub's pinned issuer/discovery/JWKS and RS256 signature, plus exact audience, immutable repository subject, owner/repository IDs, ref, commit SHA, workflow path/SHA, `workflow_dispatch`, hosted runner, and bounded time claims. This is code/test work only: no OIDC token has been requested, no workflow has `id-token: write`, no Supabase endpoint is connected, and no secret or credential has been created. The `jti` replay ledger is still a required next gate. Identity verification alone never authorizes task execution.

Verifier tests passed in CI #1296 (3/3 jobs); all signatures and claims were synthetic. No real OIDC token requested, no workflow has `id-token: write`, no secret created, and no server endpoint integration or replay ledger is active.


The policy handler now contains a gated `attest` route using the short-lived GitHub OIDC token directly; it checks the active signed policy and records `jti`/run identity in a private replay ledger. This replaces any need for a long-lived runner HMAC secret for workload identity. Both server gates remain off unless explicitly configured; no OIDC token, secret, or `id-token: write` permission has been activated. The route never authorizes task execution.

CI #1310 validates the gated OIDC attestation handler and private replay ledger (3/3 jobs; 23 pgTAP checks). This is still code/test-only; the OIDC gate is off and no GitHub token permission or real token was activated.


## Credential lifecycle update — 2026-12-29

The new OIDC proposal-ingestion path does not require the legacy long-lived HMAC ingest signing key. It verifies short-lived GitHub Actions identity tokens and consumes their \`jti\`/run identity atomically with proposal insertion. The legacy HMAC endpoint and its active/previous-key rotation contract remain in the code for compatibility, but are not the preferred path for future runner integration. No OIDC workflow permission, new secret, provider credential, or endpoint activation has been added. Synthetic CI tests are not proof of a real GitHub OIDC exchange.


## Short-lived GitHub OIDC request permission — 2026-12-29

A manual-only feature-branch workflow requests GitHub's short-lived OIDC identity token using job-scoped id-token: write. No static GitHub PAT, Supabase key, provider key, signing secret or credential has been created. The token is verified in-memory, never printed, persisted, or passed into the Docker worker. This permission does not grant repository write, deployment, Supabase, billing, or external communication rights. The workflow has not yet been run against GitHub's live issuer.


CI #1368 (commit 48a256d7262a8ed9cf11b3bfc82ea0fd97a2d105) passed 3/3 jobs. The workflow contract and Deno type-check passed. This does not represent a live OIDC token run; the manual workflow has not been dispatched.
