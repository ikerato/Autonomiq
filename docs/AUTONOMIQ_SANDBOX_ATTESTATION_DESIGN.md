# AUTONOMIQ sandbox attestation design

Status: design proposal only — not enabled
Date: 2026-12-29
Branch: feature/auth-recovery-test

## Objective
Bind evidence from the real Docker pre-start inspection to a verified GitHub Actions workflow identity without granting the worker credentials, network access, repository write access, or production access.

## Trust boundary
1. The GitHub-hosted workflow job is the trusted host-side coordinator.
2. The worker container is untrusted. It receives only a read-only source checkout and the explicitly writable task workspace required for the bounded task. It receives no OIDC request URL/token, GitHub token, Supabase key, signing secret, Docker socket, or network.
3. The host coordinator creates the container, inspects it before start, validates the actual Docker object, computes the inspection digest, then starts the container only after validation.
4. The host coordinator obtains a short-lived GitHub OIDC token. The token must be verified server-side against GitHub issuer/JWKS and exact repository ID, owner ID, branch, commit SHA, workflow ref/SHA, event, run ID and attempt, audience, timestamps and JTI.
5. The host coordinator submits the OIDC token and normalized sandbox evidence in the same HTTPS request. The server verifies the OIDC token first, then validates the evidence schema and digest and binds both to the same repository/ref/SHA/workflow/run ID/attempt. The worker never constructs or submits this request.
6. The OIDC JWT signature authenticates the workflow job; the evidence digest binds the submitted inspection facts to that authenticated request. A bare SHA-256 without this OIDC-bound trusted host path is not authentication.

## Evidence contract
Minimum normalized evidence:
- schema version and unique sandbox attestation ID;
- repository, ref, commit SHA, workflow ref, run ID and run attempt copied from verified OIDC claims (not trusted from the body);
- full Docker container ID hash and pinned image ID/digest;
- SHA-256 of canonicalized docker inspect output;
- pre-start state exactly created, Running=false;
- NetworkMode=none, read-only rootfs, non-root configured user, capabilities dropped, no-new-privileges;
- bounded PID, memory and CPU settings;
- exact read-only checkout mount and no unexpected mounts/devices/host namespaces;
- no credential-like environment variables, no Docker socket, no secret mounts;
- host observation time and bounded validity window.

The server must derive identity fields from verified JWT claims and reject any mismatch. It must not accept trustLevel, verifiedBy, verified=true, or execution permission as authoritative fields supplied by the worker or request body.

## Persistence and replay
A future migration may add a separate one-use sandbox-attestation ledger or extend the runner-attestation ledger with the inspection digest, container hash, image digest and attested timestamp. Enforce unique JTI and run ID/attempt, exact commit binding, expiry, owner policy scope and atomic consumption with proposal ingestion. Do not apply remotely without explicit authorization.

## Failure behavior
Reject on any missing/extra evidence field, invalid digest, mismatch, expired token, replayed JTI/run attempt, unsafe Docker setting, or unavailable verifier. Remove the created container on pre-start failure. Keep proposal ingestion and all execution flags disabled until the entire path is tested.

## Explicit non-goals
- No worker writes to GitHub.
- No deployment or remote Supabase migration.
- No new secrets or paid services.
- No activation of autonomous task queue, writer, or execution.
- The direct Sigstore verifier core is now cryptographically validated in the local Supabase Edge Runtime using a pinned trust-root snapshot. The complete sandbox evidence pipeline, Docker host attestation, ingestion policy and proposal gating are NOT yet implemented or validated end-to-end.

## Current implementation baseline
The local Docker lifecycle gate is implemented and CI-validated: docker create → docker inspect → fail-closed validation → docker start → wait/logs. The current local evidence remains host_observed_unverified. The dedicated workflow_dispatch proof remains blocked because the workflow is not registered on the repository default branch; do not modify that branch without owner approval.

## Supabase Edge Runtime verifier compatibility investigation — 2026-12-30

### Findings
- The full `sigstore@5.0.3` API delegates trust-root retrieval to `@sigstore/tuf@5.0.2`. Its TUF client initializes a filesystem cache using Node `fs` synchronous operations. Supabase Edge Runtime blocks those calls in the user worker, including `Deno.mkdirSync`/`Deno.openSync` reached through Node fs. Attempts to pre-seed the cache with native Deno APIs did start the function but TUF bootstrap then failed with `root was signed by 0/3 keys`; do not treat this as verified.
- Candidate alternative under test: use the official lower-level packages `@sigstore/verify@4.1.5`, `@sigstore/bundle@5.0.1`, and `@sigstore/protobuf-specs@0.5.2` directly. Load the official `trusted_root.json` target from the pinned `@sigstore/tuf@5.0.2` package's embedded `seeds.json`, construct `TrustedRoot`, call `toTrustMaterial`, and instantiate `Verifier` with `tlogThreshold=1` and `ctlogThreshold=1`. Apply exact certificate issuer and workflow SAN policy, deserialize the bundle, and convert it with `toSignedEntity`.
- This alternative avoids runtime TUF cache initialization and filesystem calls. It uses a pinned trusted-root snapshot, not live TUF refresh. Any production adoption requires a documented trust-root refresh/version/provenance/validity process, review and rollout; stale or invalid trust material must fail closed.

### Current test status
- Workflow #31 (run 52654871626): genuine Artifact Attestation and Deno verification PASS; local Supabase function served and POST reached TUF bootstrap, but bootstrap failed (`root was signed by 0/3 keys`). No positive Edge bundle verification or negative suite completion.
- Workflow #32 (run 52656201625): direct verifier core positively verified the real bundle, but the first negative test used incorrect policy field names. Superseded by workflows #33–#35.
- All testing is on `feature/auth-recovery-test` with a disposable local Supabase project. No remote project link, TEST/production deployment, secret, migration, proposal ingestion, queue or worker activation.


### Direct verifier Edge Runtime result and policy correction — 2026-12-30

- Workflow #32 (run 52656201625) reached the local Supabase Edge Runtime, loaded the pinned official `trusted_root.json`, and successfully verified the genuine GitHub Artifact Attestation with `@sigstore/verify` (certificate chain, signer issuer/SAN, DSSE signature and transparency proof). The function then failed at the first negative test, `wrong_issuer`, because the fixture still passed the high-level `sigstore` option names (`certificateIssuer`/`certificateIdentityURI`) instead of the lower-level `Verifier` policy shape (`extensions.issuer`/`subjectAlternativeName`). This is a test-policy mapping error, not a failure of positive cryptographic verification.
- Corrected the negative fixtures to use the documented `Verifier` policy fields. Workflows #33, #34 and #35 subsequently passed the full positive and nine-case negative suite.
- Positive Edge Runtime verification and all nine negative cases are now demonstrated in three successful workflows using a pinned trust-root snapshot. Production adoption remains gated on a controlled trusted-root refresh/provenance/validity process; live TUF refresh is not tested.


### Supabase Edge Runtime direct-verifier gate PASS — 2026-12-30

- Workflow #33 (run 52656811292, commit 923297f297b8291c24fff803cd7ef26bd1a7d94f) completed SUCCESS. The actual Supabase Edge Runtime 1.82.0 / Deno 2.1.4 accepted the genuine GitHub Artifact Attestation and verified the pinned official trusted-root material, Fulcio certificate chain, exact issuer, exact workflow SAN, DSSE signature and Rekor inclusion proof.
- All nine negative outcomes were independently rejected: wrong issuer, wrong workflow, wrong repository identity, modified predicate, modified signature, modified transparency proof, modified subject digest, wrong source commit, and wrong predicate repository. The function returned `verified: true` and `rejected.length === 9`.
- Report-label correction: this test uses a pinned trusted-root snapshot from `@sigstore/tuf@5.0.2/seeds.json`, not live TUF metadata refresh. The next workflow #34 (commit `e777015394b81b79c7002f7e59978d8aeb37df3c`) asserts this mode explicitly in the JSON result. It is a rerun/metadata-accuracy check, not a new cryptographic design.
- This closes the direct official verifier compatibility gate in the local Edge Runtime. It does NOT mean the complete sandbox evidence pipeline is finished: Docker host evidence is still `host_observed_unverified`, OIDC proposal ingestion is disabled, and no worker/queue executes. Production use requires a controlled trust-root snapshot update process with package pin/provenance, validity/expiry monitoring, review and rollout; stale or invalid roots must fail closed.
- No remote Supabase project link, token, deployment, migration, production write, or paid service was used.


### Follow-up report integrity reruns — 2026-12-30

- Clarification to the previous entry: the trust-root label-only rerun is workflow #34 (run 52657167579, commit e418fe336dd126bd05fb4ed827765ce12a7c7a0b); it is in progress. Workflow #35 (run 52657199108, commit e777015394b81b79c7002f7e59978d8aeb37df3c) adds an explicit CI assertion that the result reports `trustRootUpdateMode=pinned_snapshot_not_live_tuf` and nine rejected cases; it is queued.
- AUTONOMIQ branch checks #1608 (run 52656811306) completed SUCCESS on commit 923297f297b8291c24fff803cd7ef26bd1a7d94f. Required static, isolated PostgreSQL/integration and deployed TEST smoke jobs passed; optional OIDC identity proof was skipped.


## Sigstore binding implementation checkpoint — 2026-12-30

- Added `sandbox_sigstore_attestation_verifier.ts`, using exact official package pins and a pinned official trust-root snapshot. It validates the bundle's DSSE signature/transparency proof and exact signer issuer/SAN, then binds the subject digest to canonical JSON bytes of the submitted sandbox evidence and checks signed predicate repo/ref/commit/workflow/run ID/attempt against the independently verified OIDC identity.
- OIDC proposal ingestion now requires `sandboxAttestationBundle`; it rejects invalid/missing proof before the atomic RPC. The RPC now receives/persists subject SHA-256 and exact signer identity. Migration `202612300001_require_sigstore_sandbox_attestation.sql` is local/CI only and has not been applied remotely.
- CI #38 (run 52727703458) PASS verified a genuine GitHub bundle inside local Supabase Edge Runtime and bound it to the exact canonical fixture evidence. CI #1626 (run 52727891431) PASS validated handler and local migration tests. CI #1628 is pending with an added negative handler test.
- This is not yet a full host-to-ingestion E2E: CI #38 signs a synthetic fixture JSON, not the actual Docker host coordinator output. The live development-agent workflow must generate and attest that exact evidence using its own workflow identity. The fixture workflow signer is explicitly not authorized by the ingest policy.
- Keep all ingestion flags, queue, writer and workers disabled. No remote project link, token, deployment, migration or production write.


## Real Docker-to-Sigstore Edge proof — CI #39 — 2026-12-30

- CI #39 (`52729486563`, commit `4df8dc11f50b7196d07feaa4feecd5948e1037f7`) passed end-to-end in an isolated GitHub-hosted runner and disposable local Supabase Edge Runtime.
- The host coordinator executed real Docker create → inspect → policy validation and serialized the canonical evidence. The container remained stopped (`created`) and was removed in cleanup. GitHub Artifact Attestations signed the exact evidence file.
- The same downloaded bundle and evidence were verified inside Supabase Edge Runtime 1.82.0 / Deno 2.1.4. The response asserted `sandboxEvidenceSigstoreVerified=true`, exact signer identity, subject SHA-256, pinned trust-root mode, and rejection of all nine negative cases.
- This closes the real Docker host evidence + Sigstore + local Edge Runtime cryptographic proof. It does not close live OIDC ingestion because the signer workflow was the isolated fixture workflow, not the exact `autonomiq-development-agent.yml` identity required by the ingest policy. No remote function/RPC call, migration or worker execution occurred.
- Next: port this workflow into the dedicated development-agent workflow, retain `workflow_dispatch` as the only authorized event, and locally verify the real OIDC token and Sigstore bundle from the same run. Manual dispatch remains blocked until the workflow is present on default branch; do not modify `main` without explicit owner approval.


## Same-run live OIDC integration prepared — 2026-12-30

The dedicated development-agent workflow now contains a single-run path: request a short-lived GitHub OIDC token with the pinned audience; independently verify its signature and claims; create and inspect a stopped Docker container using the trusted-host coordinator; attest the canonical evidence and run-bound predicate with GitHub Artifact Attestations; then verify the exact same token, evidence and bundle inside a disposable local Supabase Edge Runtime. The token stays in a mode-0600 runner-temp file and is removed in an always-run cleanup step. Only non-secret evidence and bundle are retained as artifacts.

CI #1644 (`52732534985`, commit `b229242ba68b131d3bab8e7e1e680d128f6bcdb0`) passed 3/3 required jobs including the new contract test and coordinator type-check. The dedicated workflow itself was not dispatched because GitHub requires workflow_dispatch to exist on the default branch. No main-branch change, remote Supabase call, migration, deploy, proposal ingestion or worker execution occurred. Mark this integration prepared, not live-verified.


## OIDC token lifetime hardening — CI #1649 — 2026-12-30

The disposable local Edge Runtime is now initialized and warmed before requesting the single short-lived OIDC token. The same token is then bound to Docker evidence and the GitHub Artifact Attestation and verified by the local Edge fixture. It is stored only in runner temp with mode 0600 and removed with an always-run cleanup step; it is not uploaded. The job timeout is 25 minutes for local stack initialization. CI #1649 (`52733844667`, commit `2c45396ba41b1ec5615bc040a0e3186abbf105f0`) passed 3/3 required jobs. Dedicated workflow dispatch is still blocked by default-branch registration, so the end-to-end proof remains prepared, not live-verified.


## Estado de verificación consolidado — CI #1650 — 2026-12-30

La verificación de una Artifact Attestation real dentro de Supabase Edge Runtime ya está demostrada en CI #33–#35 y CI #39. El test usa el bundle real generado por GitHub, evidencia de inspección Docker del host y el snapshot oficial fijado de Sigstore TUF; nueve mutaciones/casos negativos son rechazados. El snapshot no se actualiza mediante TUF en vivo.

El workflow integrado de OIDC real + Docker host evidence + Artifact Attestation + Edge Runtime sigue siendo una capa adicional preparada en `autonomiq-development-agent.yml`, todavía no ejecutada. CI #1650 pasó 3/3 jobs obligatorios; el job opcional OIDC fue omitido. No activar ingesta, replay ledger remoto, queue, writer ni workers por el mero resultado de CI.


## Caller/callee workflow identity binding — CI #1670 — 2026-12-30

The integrated proof is now invoked as a local reusable workflow from the existing feature-branch checks workflow, gated by the explicit commit marker `[run-live-oidc-sigstore-edge]`. No default-branch modification is needed. The OIDC verifier independently pins caller `workflow_ref` to `autonomiq-checks.yml` and reusable `job_workflow_ref` + `job_workflow_sha` to `autonomiq-development-agent.yml` at the same feature ref/commit. The Sigstore signer identity is pinned to the reusable workflow. Docker evidence accepts only this exact caller/callee pair and `push` event.

CI #1670 passed all 3 required jobs, including reusable identity tests and Sigstore verifier tests. The live integrated job was not run yet; the opt-in marker has not been used. Keep all remote ingestion and execution gates disabled.

## Estado revisado tras CI #1694 — 2026-12-30

El flujo reusable push-triggered ya completó en CI #1694 la identidad OIDC real de caller y callee, evidencia Docker pre-start, Artifact Attestation real y verificación del mismo bundle dentro de Supabase Edge Runtime local. El bundle original fue aceptado y ocho manipulaciones fueron rechazadas, incluida la mutación de un nodo Merkle real. El artefacto `18252960071` conserva la evidencia cuyo SHA-256 `0dd3a073ee99b0e59125ff73508428779b71d227a640c45774b1218954907aca` coincide con el subject firmado.

**Límite:** el contenedor de ese proof permaneció `created/not started` y el bind `/workspace` fue RW. La prueba no acredita ejecución de código dentro del sandbox. El runner de validación allowlisted sí tiene un ciclo local Docker pre-inspect → start → post-inspect → cleanup con el checkout `/repo` read-only, pero ejecuta un perfil fijo de pruebas, no código de un agente IA. Mantener esta distinción en cualquier reporte.

La política de agente único se documenta en `docs/SINGLE_AGENT_EXECUTION_POLICY.md`: un agente, roles secuenciales, una tarea/run, una llamada concurrente, sin multi-agent dispatch. Modelo hard-locked; cuota gratuita no verificada y cero llamadas permitidas hasta autorización. No habilitar ingesta remota, queue, writer ni workers.



## Real same-run GitHub OIDC + Docker + Artifact Attestation + Edge proof — CI #1694 — 2026-12-30

CI #1694 (`52777052269`, commit `025366aa27e50188145fdfe3570adb6613932e22`) completed the same-run flow using the exact caller/reusable-workflow identity pair. The host coordinator obtained a real short-lived GitHub OIDC token, created pre-start Docker evidence for the pinned image, and GitHub `actions/attest@v4` produced a real DSSE/Sigstore bundle. The bundle and evidence were verified inside disposable local Supabase Edge Runtime.

Eight negative mutations were rejected in that runtime: evidence bytes/digest mismatch; repository, commit, workflow and run identity predicate drift; subject digest drift; modified DSSE signature; and modified Rekor Merkle inclusion path. The bundle subject digest matched the downloaded evidence file; the certificate SAN matched the exact reusable workflow. The token was deleted and the local Supabase stack stopped. The artifact was retained for seven days.

This proves the integrated CI proof path, not production readiness. The verifier still uses a pinned trusted-root snapshot, not live TUF refresh; the trust-root lifecycle/provenance/validity process remains a separate gate. The Docker evidence is pre-start and does not authorize worker execution. Proposal ingestion, queue, writer, workers, remote Supabase operations and production remain disabled.