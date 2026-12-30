# AUTONOMIQ — política de agente único y ejecución de coste cero

**Estado:** diseño vinculante; ejecución de modelos desactivada.  
**Rama:** `feature/auth-recovery-test`  
**Objetivo:** construir y operar AUTONOMIQ con un solo agente de desarrollo, evitando consumo duplicado de cuotas gratuitas.

## 1. Decisión de arquitectura

AUTONOMIQ utilizará **un único agente de desarrollo**. No se desplegará un enjambre de agentes ni workers especializados en paralelo.

El agente único puede recorrer roles internos secuenciales —planificador, analista, implementador, revisor y verificador— como fases del mismo ciclo, pero conserva:
- una identidad de agente y una única cola;
- un único worker y como máximo una llamada al modelo concurrente;
- una sola tarea seleccionada por ejecución;
- un solo workspace efímero por tarea;
- un único informe/diff para revisión;
- estado persistente y auditado entre ejecuciones, sin procesos residentes.

El módulo `multi_agent_dispatch_plan.cjs` permanece desactivado y no forma parte del camino de ejecución. No crear agentes adicionales para separar esos roles.

## 2. Límites de consumo

- Presupuesto inicial: 0 €; no habilitar facturación, fallback de pago ni proveedores de pago.
- No efectuar llamadas a Gemini, Cloudflare Workers AI u otro modelo hasta verificar el plan y la cuota gratuita disponible y recibir autorización expresa para activar el primer piloto.
- La política actual mantiene `EXECUTION_HARD_LOCKED=true`; no se puede invocar ningún modelo aunque exista un adaptador.
- Una vez autorizado un piloto gratuito, aplicar límites conservadores: una llamada concurrente, máximo 3 llamadas de modelo por ejecución y máximo diario de 3 llamadas. El límite efectivo debe ser el menor entre el tope de AUTONOMIQ y la cuota gratuita confirmada del proveedor.
- Sin reintento automático por cuota agotada, 429 o rate limit; no cambiar de proveedor ni activar fallback pagado.
- Si no se puede verificar la cuota, el plan, el modelo permitido o el contador durable, bloquear antes de llamar.
- No guardar prompts/código completo en logs de uso; registrar identificador de tarea, proveedor/modelo, contadores, estado y metadatos mínimos.

Los límites de 3 llamadas son tech caps, no una afirmación de que la cuota gratuita del proveedor permita ese uso. Hasta verificarla, el límite operativo real es **cero llamadas**.

## 3. Ciclo secuencial de una tarea

1. Leer una única tarea pendiente de la cola autorizada; comprobar dependencias, branch, SHA, allowlist y aceptación.
2. Capturar un snapshot inmutable del commit fijado, sin credenciales ni remotos.
3. Si el piloto de modelo está autorizado y la cuota verificada, hacer una sola petición acotada al agente único. La respuesta se trata como entrada no confiable y solo puede proponer un diff de un archivo dentro de allowlist.
4. Validar el diff en un workspace temporal separado; el checkout fuente permanece inmutable.
5. Ejecutar únicamente el perfil de pruebas versionado y allowlisted dentro del contenedor read-only, con red none, rootfs read-only, usuario no root, capacidades eliminadas, no-new-privileges y límites de recursos.
6. El host inspecciona el contenedor antes y después, observa exit/timeout y limpia contenedor y directorios temporales.
7. Emitir informe con hashes, resultados, diff y estado de limpieza. No aplicar el diff al repositorio, crear commit, hacer push ni desplegar automáticamente.
8. Una aprobación humana separada y vinculada al hash exacto será necesaria para promover cualquier cambio.

## 4. Límites de confianza y activación

- El worker no recibe OIDC token, GitHub token, credenciales Supabase, claves de proveedores, socket Docker ni secretos.
- El host genera/verifica evidencia; el worker no puede declararse confiable ni atestiguar su propio entorno.
- OIDC/Sigstore #1694 valida identidad y evidencia Docker pre-start, pero el contenedor de ese proof no se inició y el mount `/workspace` era RW. No confundir ese proof con ejecución aislada de código.
- El validador Docker read-only existente ejecuta pruebas allowlisted; no es todavía el agente escritor ni una prueba de que código generado por el modelo se ejecute en un workspace escribible.
- Cola, writer, ejecución de modelos, ingesta remota OIDC, scheduler y workers permanecen apagados.
- Cualquier falta de permisos, evidencia, cuota, aprobación o limpieza produce estado bloqueado.

## 5. Componentes existentes y su estado

| Componente | Estado |
|---|---|
| `task_queue.cjs` | Límite de una tarea por ejecución; cola desactivada |
| `single_worker_execution_policy.cjs` | Contrato de un agente, una llamada concurrente, sin fallback pagado; ejecución desactivada |
| `usage_budget_controller.cjs` | `EXECUTION_HARD_LOCKED=true`; llamadas bloqueadas |
| `isolated_validation_runner.cjs` | Ejecuta perfil allowlisted en contenedor Docker read-only y valida inspección host-side pre/post |
| `workspace_patch_runner.cjs` | Aplica diff validado en workspace temporal, no en checkout fuente |
| `workspace_patch_cycle.cjs` | Ejecuta validación read-only del workspace temporal y limpia ambos workspaces |
| `multi_agent_dispatch_plan.cjs` | No usar; multi-agent dispatch permanece desactivado |
| `runner_bootstrap.cjs` | Solo informe read-only; `executionAllowed=false` |

## 6. Gaps antes de un piloto

1. Integrar el contrato de agente único con el bootstrap/selector de tarea para que la política no sea solo un módulo de test.
2. Diseñar el workspace del agente como dos mounts separados: fuente inmutable read-only y scratch temporal de escritura limitada; el worker nunca modifica el checkout fuente.
3. Verificar límites de CPU/memoria/PIDs/tiempo, salida máxima, symlinks/traversal, ausencia de secretos/red y cleanup en éxito, fallo, timeout y cancelación.
4. Añadir evidencia host-side post-run enlazada criptográficamente a la evidencia pre-start, exit code, SHA de fuente, hash del diff y cleanup. El proof OIDC #1694 solo cubre pre-start.
5. Probar con tareas sintéticas y sin llamadas de modelo. Solo después, solicitar autorización para comprobar cuota gratuita y habilitar un único piloto con una llamada acotada.

**No habilitar ejecución autónoma por un CI verde aislado. No usar más de un agente. No gastar cuotas gratuitas en ejecuciones paralelas.**


## Implementación verificada en progreso — lifecycle host-side (2026-12-30)

El trabajo existente de snapshot, workspace efímero, diff allowlisted, source immutability y Docker read-only pre/post se conserva. Se añadió `sandbox_lifecycle_evidence.cjs` para enlazar SHA del commit, hash del container, hashes de inspección pre/post, outcome y cleanup. El runner ahora comprueba de forma independiente que el contenedor desapareció tras `docker rm --force`, que el cidfile se eliminó y que el temp-root desapareció. Si falla cualquier verificación, bloquea. Un timeout/interrupción sin inspección post-run no se considera lifecycle completo.

El perfil aislado contiene ahora 33 pruebas (31 anteriores + lifecycle evidence + cleanup). CI #1711 ha pasado el runner contract, la validación Docker de las 33 pruebas y el E2E del workspace cycle; jobs globales aún en curso al escribir esta actualización.

Queda pendiente: pruebas explícitas de timeout/cancelación con mocks que acrediten parada/cleanup y evidencia incompleta segura; después decidir si el host debe detener explícitamente antes de inspeccionar. No activar modelo, agente writer, queue, workers ni servicios pagados.


## CI and interruption classification correction (2026-12-30)

Correction to the previous status note: CI #1713 (run ID `52780649480`, HEAD `695106b3...`) completed with all three required jobs SUCCESS: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. The two optional OIDC jobs were skipped by design. That version's required CI gate is green.

A follow-up change added `classifySandboxExecution()` to the real runner path. Lifecycle tests now cover successful exit, non-zero exit, ETIMEDOUT + SIGTERM, SIGKILL, and host error without signal. The allowlisted profile remains at 33 tests; no duplicate test or sandbox rebuild was introduced. Test commit: `ff685c8a3c2b45b69731c2c3d12ce4a18695b14b`; its CI result is pending.

There is still no separate explicit stop command: on timeout/interruption cleanup uses `docker rm --force` and independently verifies absence; missing post-run inspection keeps the lifecycle blocked/incomplete. The added test validates classification only, not a real Docker daemon timeout. Model execution remains disabled.


## Verified interruption orchestration (2026-12-30)

The actual host runner path is now covered for timeout and cancellation using mocked Git/Docker. Tests verify forced container removal, independent absence inspection, cidfile and workspace cleanup, fail-closed state, and incomplete evidence without post-run inspection. The allowlisted validation profile remains 33 tests. Git is mocked in this integration test because the pinned Node slim image does not ship Git.

CI #1730 (`52783607214`, HEAD `4381348677a48629c7c7a472833bf1561878243d`) passed all 3 required jobs. No model call or external provider was invoked; execution hard lock remains in force. Next: verify single-worker policy is consumed by selector and queue; do not activate writer or workers.


## Single-worker policy consumption verified (2026-12-30)

The canonical single-worker policy is now consumed by bootstrap, task snapshot and task selector. Invalid multi-agent/concurrent-call values block; sandbox entrypoint and host runner independently verify one agent, one concurrent call and zero model calls. The queue stays disabled and selection remains paused.

CI #1740 (`52784892399`, HEAD `65692382754d6c2f2241ca14567498c931ccc4f3`) passed all required jobs 3/3. No model calls, writer activation, worker activation or production changes. Next gate: inspect proposal workspace write boundaries and selector bypass paths.


## Owner approval is not execution permission (2026-12-30)

The owner approval endpoint verifies a persisted review, active platform-owner identity, pending task, allowed path and canonical proposal hash (including unified diff and base SHA). It signs the scope to the authenticated owner and uses a hashed, atomically consumed nonce with replay protection. Issuance lifetime is five minutes. Tests cover tampering, expiry, owner substitution and replay.

Both issue and consume keep `executionAllowed=false` and `sideEffectsPerformed=false`. No source mutation, commit, push, merge or deployment occurs. Any future promotion must be a separate disabled operation with exact proposal/diff hash binding and current HEAD/task revalidation. External actions remain separately authorized.


## Promotion preflight remains disabled (2026-12-30)

Approval expiry is five minutes in both Edge issuer and Node verifier. A successful atomic nonce consumption returns an exact-scope receipt containing review/approval IDs, proposal hash, diff hash, repo/branch/base SHA/path, owner subject and consumed timestamp.

The local preflight checks receipt, review, proposal/diff hashes, current HEAD, pending task/path and one-worker policy. Passing preflight does not authorize promotion: `promotionAllowed=false`, `executionAllowed=false`, zero writes/commits/push. A future server endpoint must independently re-query the consumed nonce ledger and current authorization facts. Client receipts are not trusted as authorization.

CI #1755 passed 3/3 required jobs. The actual seeded task DEVAGENT-001 remains blocked; synthetic pending fixtures do not establish live eligibility. Keep approval endpoint and promotion disabled pending explicit owner provisioning/task-unblock authorization.


## Server-side promotion preflight stays read-only and disabled (2026-12-30)

The new Edge preflight re-reads owner membership, review record/hash, proposal/diff hashes, task/path scope, consumed approval ledger and current GitHub branch HEAD. It rejects stale or mismatched state. It has no write/commit/push/merge/deploy operation and is disabled by default; no deployment or activation was performed.

CI #1761 passed 3/3 required jobs, including Deno type-check and handler tests. The real DEVAGENT-001 task remains blocked and no owner has been provisioned. Do not change either state without explicit authorization. Model calls remain zero.


## Canonical persisted-review hashing — verified (2026-12-30)

All review-record hash producers/verifiers now use recursive canonical JSON serialization to tolerate PostgreSQL JSONB key reordering without weakening integrity. Owner approval and promotion preflight recompute the persisted record hash. Node/Deno regression tests simulate recursive key reordering; CI #1770 passed 3/3 required jobs.

This does not enable execution: DEVAGENT-001 remains blocked, promotion preflight remains disabled, owner identity is not provisioned and model calls remain zero.


## Preflight input boundary and rejection coverage (2026-12-30)

Promotion preflight enforces a streaming 4,000-byte body cap and cancels oversized input; malformed UTF-8 is rejected. Negative tests cover expired/future-consumed approvals, approval ID mismatch, missing owner membership and GitHub API failure. CI #1774 passed 3/3 required jobs. Execution remains disabled, DEVAGENT-001 blocked and model calls zero.


## Owner approval database boundary verified (2026-12-30)

Required CI now checks private-table RLS, minimal service_role grants, protected SECURITY DEFINER RPCs, active owner checks, one-use/unexpired nonce consumption and task/path scope enforcement. CI #1777 passed 3/3 required jobs. No remote migration; agent remains paused and model calls zero.


## OIDC ingestion evidence and replay checks (2026-12-30)

CI now tests rejection of tampered Docker isolation evidence, sandbox evidence from another run and oversized streamed envelopes. Migration contract covers JTI/run-attempt uniqueness and final Sigstore-bound RPC scope. CI #1781 passed 3/3 required jobs. Synthetic tests only; no live ingestion. Model hardlock and task block remain unchanged.


## Proposal preview provenance check (2026-12-30)

Before a review record is created, the trusted pipeline recomputes preview from the exact base-file snapshot and unified diff and rejects any mismatch. Regression covers forged preview content with a valid self-consistent blob hash. CI #1787 passed 3/3 required jobs. Edge does not independently reconstruct the diff from GitHub; keep human review of both artifacts mandatory.


## Owner review packet is read-only (2026-12-31)

The owner approval handler exposes a read-only `inspect` action returning exact diff, preview and their binding hashes. It does not issue or consume approval nonces. Stored preview Git blob SHA-1 and hunk count are validated. UI must show diff and preview and require a separate explicit owner action. CI #1795 passed 3/3 required jobs. No live approval or execution; model hardlock remains active.
