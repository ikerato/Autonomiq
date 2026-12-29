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
- No claim that this design is implemented or cryptographically validated yet.

## Current implementation baseline
The local Docker lifecycle gate is implemented and CI-validated: docker create → docker inspect → fail-closed validation → docker start → wait/logs. The current local evidence remains host_observed_unverified. The dedicated workflow_dispatch proof remains blocked because the workflow is not registered on the repository default branch; do not modify that branch without owner approval.