# Trusted Development Agent Handoff Contract

Status: PARTIAL FOUNDATION IMPLEMENTED — CLAIM/RUNTIME NOT IMPLEMENTED — NOT AUTHORIZED FOR EXECUTION
Date: 2026-12-31
Branch: feature/auth-recovery-test

This document defines the required security boundary between an attested proposal and a short-lived read-only worker session. Existing owner-approval nonce consumption is not a worker session and must never be treated as execution authorization.

## Non-goals
- No production access, deployment, remote migration, Git write, commit, PR, customer communication or payment.
- No Gemini/model invocation, worker activation or queue activation.
- No reuse of owner-approval nonces as handoff credentials.
- No long-lived credentials in the worker.

## Atomic claim requirements
A future service-role-only PostgreSQL RPC must create a handoff session and claim exactly one task in one transaction. Fail closed unless:
1. Global emergency pause is false and queue is enabled.
2. Exactly one worker slot is available, enforced in PostgreSQL.
3. Task is pending and matches fixed repository, development branch, proposal and review.
4. Review has a separately defined explicit execution authorization; awaiting-owner-review alone is not execution permission.
5. Active owner membership and signed autonomy policy are valid and locked against concurrent revocation.
6. Persisted OIDC identity and Sigstore attestation are valid, unexpired and bound to repository, branch, workflow, commit and proposal base SHA.
7. A fresh, unique, unconsumed handoff nonce is bound to owner/session and expires within 120 seconds. It is distinct from the owner-approval nonce.
8. Path, operation, file count, diff size, runtime, memory and retries fit signed policy.
9. Workspace identity is session-bound and ephemeral; exact host mount source is checked against a trusted expected workspace path. Destination /workspace alone is insufficient.
10. No duplicate active/completed handoff exists.

Use a documented deterministic lock order. Create session, claim task and consume handoff nonce atomically. Any failed check rolls back all writes. Return only an opaque session ID and minimum claims.

## Session and lifecycle
Store opaque session ID, task/review/owner/policy IDs, policy hash, repository/branch/base SHA, workspace ID (not arbitrary host path), worker identity, scope/limits snapshot, timestamps, status, nonce digest and terminal reason. Never store raw nonce or credentials.

States: claimed -> running -> completed|failed|expired|revoked. Terminal states are immutable. Reclaim requires a new session and fresh authorization.

## Emergency pause and revocation
Check global pause inside the claim transaction. Provide a server-side stop operation that revokes active sessions. Re-check session validity before every operation and completion. Owner/policy revocation, task blocking, review rejection/withdrawal, expiry or emergency pause stops work. Do not rely on process memory or UI flags.

## First worker profile
Read-only proposal worker: read bounded task/repository snapshot, create patch preview and test report in ephemeral workspace, run allowlisted offline tests with pinned dependencies. No GitHub write token, Supabase service key, production credentials, unrestricted network, host filesystem or arbitrary shell. No apply/commit/PR; those require a separate owner-approved operation and audit record.

## Required tests
- Disabled queue / emergency pause: deny with zero DB writes.
- Concurrent claims: exactly one active session.
- Duplicate request / nonce replay: deny.
- Expired nonce/session or stale attestation: deny.
- Concurrent owner/policy revocation: serialize and deny.
- Blocked/completed/changed task: deny.
- Rejected/withdrawn/stale/mismatched review: deny.
- Wrong repo/branch/workflow/base SHA/path/policy hash: deny.
- Workspace outside trusted ephemeral root, symlink escape, extra RW mount, privileged or network-enabled container: deny.
- Git write/network/secret access attempt: deny and audit.
- Kill switch mid-session: next operation denied; session revoked.
- Cleanup failure: quarantine workspace; never reuse.

## Audit and implementation sequence
Log actor, session/task/review IDs, policy hash, reason code, timestamps and correlation ID; redact tokens, nonces, customer data and environment values. Update both AUTONOMIQ_MASTER.md and AUTONOMIQ_DEVELOPMENT_AGENT.md for every implementation, test, failure, correction and CI result, citing commit/run identifiers. Never claim a test passed without actual output.

Sequence: (1) verify real schemas/RLS/lock order; (2) add session and nonce ledger migration plus SQL contracts; (3) atomic claim/revoke RPCs and disposable-local concurrency tests; (4) Edge coordinator with server-side evidence verification; (5) session-bound ephemeral workspace and cleanup; (6) read-only worker; (7) isolated CI while worker/queue remain off. Only later consider a synthetic task after separate authorization. No live Gemini or write capability in this phase.

## Verified status
### Schema gaps to close before implementing claim RPC

- `platform_development_agent_handoff_sessions` does not yet carry an `authorization_id` foreign key. A future claim must bind the session to the exact active authorization, not merely repeat task/review/policy/attestation IDs; add the link before claim implementation.
- `nonce_sha256` exists on the session row, but there is no separate handoff nonce issuance/consumption ledger or RPC. Do not reuse owner-approval nonce or receipt hash.
- `platform_development_agent_one_session_per_task_idx` includes `completed`, so a task can never receive another completed session. Treat this as one successful execution per task unless product policy explicitly defines retry/re-execution; if retries are needed, model attempt identity and policy caps rather than casually weakening uniqueness.
- The current `claimed/running` session table has no RPC writer; do not grant direct table access to a service role as a shortcut.

The branch now contains a fail-closed ledger foundation in `supabase/migrations/202612310004_platform_development_agent_handoff_ledger.sql`: global control row defaults to `queue_enabled=false`, `emergency_paused=true`, and `max_active_sessions=1`; private session and append-only event tables exist with RLS and direct grants revoked. `supabase/tests/platform_development_agent_handoff_ledger.test.sql` checks these defaults and access boundaries. A separate owner-bound execution-authorization ledger and atomic receipt-to-authorization RPC are implemented in migrations `202612310005` and `202612310007`; the positive SQL path and rollback passed CI #53008817872. However, there is still NO atomic handoff claim/start/heartbeat/revoke-session RPC, no runtime coordinator and no worker execution. The session table is currently a schema foundation only. Owner-approval nonce and execution authorization are distinct from a handoff-session nonce. This contract remains not authorized for execution; queue is off, emergency pause on, model calls disabled.


### Lock-order invariant for receipt consumption

Receipt consumption now follows the global lock order: active owner membership -> task -> review -> receipt ledger insert. It first discovers the task ID without locking, then locks/validates the task before locking its review. This prevents a review-first path from conflicting with task-first decision/authorization paths. Static contract was added; CI validation is pending. Do not introduce any RPC that locks review before task.


### CI verification — receipt/task/review lock order

Verified in `AUTONOMIQ branch checks` run `53138275044`: static migration contract SUCCESS; ephemeral local Supabase migration reset SUCCESS; PostgreSQL concurrency/isolation script SUCCESS; SQL test suite 26 files / 535 tests PASS; TEST smoke SUCCESS. OIDC/Sigstore optional jobs skipped, TEST email deployment workflow skipped. This verifies the task-before-review lock-order correction and receipt replay concurrency test. It does not implement or authorize handoff claim/session runtime. Queue remains disabled and emergency pause remains enabled.


## Atomic handoff session lifecycle — implementation pending CI

Migration `202701010001_atomic_development_agent_handoff_sessions.sql` adds the mandatory authorization FK, unique session-per-authorization, heartbeat timestamp and service-role-only RPCs for claim, shared validation, start, heartbeat, owner revoke and emergency stop. Claim binds exact owner, active authorization, task, review, policy and attestation, checks the closed-by-default global gate, generates a 256-bit nonce and stores only its SHA-256 digest. Worker start/heartbeat revalidate the full chain using membership -> control -> task -> review -> policy -> attestation -> authorization -> session lock order. Start is single-use; heartbeat is short-lived with a 30-minute absolute cap. Emergency stop disables queue, enables pause and revokes active sessions. The local PostgreSQL integration script now exercises claim/start/replay denial/heartbeat/emergency stop; pgTAP contains 29 assertions and static contract checks the lock order and lifecycle. All changes remain unverified until the next CI run. The queue's persistent default remains disabled and emergency pause remains enabled. No remote migration, deployment or worker/model activation is authorized.


### Corrección de generación del nonce de handoff (01-01-2027)

La ejecución CI `53167962478` detectó que el entorno PostgreSQL aislado no expone `gen_random_bytes(integer)` con el `search_path` de la RPC. Se sustituyó por dos UUID generados mediante `gen_random_uuid()` (64 caracteres hexadecimales en total) y el hash se calcula con `sha256(convert_to(...,'UTF8'))`, evitando depender de funciones de pgcrypto no visibles en ese contexto. Commit de corrección: `e9d374029d48e56de9dbd032490cb2241c64a68e`. Nueva ejecución `53194766221` quedó en estado `queued` al documentar este cambio; por tanto la corrección está implementada, pero todavía NO verificada por CI. No se aplicó migración remota, no hubo despliegue y el worker sigue desactivado.
