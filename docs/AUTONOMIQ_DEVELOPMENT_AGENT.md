# AUTONOMIQ — Agente interno de desarrollo

> Documento operativo del agente interno. El estado global del producto, arquitectura SaaS e historial de decisiones se mantiene en `docs/AUTONOMIQ_MASTER.md`; el roadmap ejecutable está en `.github/autonomiq-development-roadmap.json`.
> Última actualización: 2026-12-31.
> Repositorio: `ikerato/Autonomiq` · rama de trabajo: `feature/auth-recovery-test` · entorno de pruebas: `AUTONOMIQ-TEST`.
> Este documento sustituye el contenido duplicado del documento maestro que ocupaba anteriormente este archivo.

## 1. Objetivo y límites

El agente interno debe ayudar a AUTONOMIQ a inspeccionar el repositorio, seleccionar trabajo seguro, preparar cambios acotados, validarlos en un entorno desechable y presentar propuestas verificables al propietario. No es un agente con permisos generales ni puede desplegar, fusionar o cambiar sus propias políticas.

El objetivo final es reducir la intervención técnica cotidiana del propietario, sin delegar decisiones sensibles ni romper el presupuesto inicial de 0 €.

## 2. Política de ejecución vigente

- **Un solo agente y un solo worker.** Los pasos se ejecutan secuencialmente; no se usa un enjambre ni concurrencia de modelos.
- **Una tarea por ejecución**, un único archivo por tarea, máximo 40 líneas modificadas y máximo un reintento.
- **Cero llamadas de modelo por defecto.** Gemini/Workers AI permanecen hard-locked. No se hacen llamadas de prueba ni fallback de pago. La cuota gratuita no se considera disponible hasta comprobarla y obtener autorización expresa.
- La cola interna está desactivada. `DEVAGENT-001` permanece en estado `blocked`.
- La ingesta OIDC está implementada detrás de feature flags apagados.
- Writer, scheduler persistente, workers y escrituras automáticas permanecen desactivados.
- Ningún agente puede aprobar su propio trabajo ni modificar permisos, flags, presupuesto o controles de emergencia.

La existencia de contratos, tests o workflows no implica que el agente esté ejecutándose de forma autónoma.

## 3. Flujo técnico implementado

1. **Observación read-only:** inspección de GitHub y del estado del repositorio sin escribir en la rama fuente.
2. **Selección/planificación:** lectura de tareas y dependencias; las tareas bloqueadas no se seleccionan.
3. **Snapshot:** captura del commit y del contenido base exactos para la propuesta.
4. **Propuesta offline:** contratos de propuesta y productor sintético disponibles. El adaptador de Gemini tiene pruebas offline, pero no se invoca ningún proveedor.
5. **Preview:** aplicación determinista de un diff permitido sobre una copia temporal; el preview se vuelve a calcular desde el blob base y el diff exactos.
6. **Validación aislada:** pruebas allowlisted en Docker desechable, con controles de solo lectura y comprobación del ciclo de vida. La evidencia de prearranque OIDC/Sigstore no debe confundirse con ejecución real del agente escritor.
7. **Registro de revisión:** propuesta, diff, preview y hashes quedan vinculados en un paquete de revisión.
8. **Revisión del propietario:** la consola OCP muestra el alcance, diff, preview y hashes. Inspeccionar es solo lectura y no emite ni consume aprobaciones.
9. **Promoción:** no existe autorización general de promoción. Cualquier futuro mecanismo deberá volver a verificar en servidor propietario, tarea, HEAD, hashes, nonce y alcance. Push, merge, migraciones y despliegues seguirán siendo autorizaciones separadas.

## 4. Aislamiento y límites del sandbox

- La rama fuente debe permanecer inmutable durante el trabajo de propuesta.
- El workspace de propuesta es temporal y solo puede contener el archivo permitido.
- No se permite introducir `.git`, `.env`, credenciales, secretos, dependencias o rutas con suplantación Unicode.
- El sandbox no recibe tokens de GitHub OIDC ni claves de proveedor.
- La política de Docker debe verificarse desde el host; los claims del cliente o del worker no son evidencia de confianza.
- Se comprueba el estado antes/después y la limpieza. Si falta evidencia de inspección posterior, el ciclo queda bloqueado/incompleto.
- Los tests del sandbox son pruebas de validación acotada; no habilitan un runner de producción.

## 5. Identidad, aprobación y Owner Control Plane

La identidad administrativa es independiente de los propietarios de empresas cliente. Cada endpoint privilegiado debe validar una sesión bearer y una membresía activa `platform_owner` en servidor.

El endpoint `platform-owner-approval` ofrece actualmente:
- `list`: listado mínimo de propuestas pendientes.
- `inspect`: paquete de revisión íntegro, sin efectos secundarios.
- `issue` y `consume`: mecanismos de aprobación hash-bound con expiración y nonce de un solo uso; no ejecutan cambios ni conceden por sí mismos permiso de ejecución.

La consola `owner-control.html` es privada y de solo lectura. La vista de propuestas y paquete de revisión fue validada en CI #1808. La página no está desplegada ni enlazada en producción. La UI ahora mantiene controles deshabilitados hasta que `action=list` confirme en servidor la membresía `platform_owner`; incluye noindex y no aparece en la navegación cliente. CI #1863 validó el gate y el contrato.

### Read models de Owner Control Plane (solo lectura)

Se ha añadido la acción `ci` al endpoint de propietario. Consulta la API pública de GitHub Actions para el repositorio y la rama de trabajo, limita el resultado a cinco ejecuciones, aplica timeout y límite de respuesta, normaliza los campos y devuelve fuente y frescura. No necesita token GitHub y no expone secretos. La UI representa los datos con `textContent` y enlaces HTTPS de GitHub.

Este incremento pasó CI #1820 (run `52866527237`, código `d22022a20759cb326472cad25ef4f9bec95d2793`): 3/3 jobs obligatorios SUCCESS, incluidos Edge security unit tests, contrato de UI, validación de navegador, PostgreSQL aislado y smoke AUTONOMIQ-TEST. Los jobs opcionales OIDC/Sigstore se omitieron.

El read model de tareas pasó CI #1834 y refleja solo configuración de repositorio, no elegibilidad runtime de Supabase. El read model de auditoría pasó CI #1842 y expone metadatos mínimos, sin nonces ni payloads. El snapshot de controles del agente pasó CI #1850: cruza task config, roadmap, tabla de tareas y ledger de políticas; falla cerrado ante drift y no afirma que un worker esté ejecutándose. La vista read-only del roadmap pasó CI #1858. La UI de propietario, con noindex y gate server-side previo a habilitar botones, pasó CI #1863. Finalmente, CI #1867 verificó que las consultas de `platform_approval_nonces` y `platform_autonomy_policies` se filtran por `owner_user_id` del propietario autenticado. Todos los read models OCP son read-only y siguen sin desplegarse.

## 6. Evidencia CI relevante

- CI #1694: proof integrado real OIDC + caller/callee + evidencia Docker pre-start + GitHub Artifact Attestation + verificación Edge local. Ocho mutaciones negativas rechazadas. El contenedor no se inició.
- CI #1805: consola inicial de propuestas y controles de revisión owner-only, 3/3 jobs obligatorios.
- CI #1808: paquete completo de revisión en UI (scope, diff, preview y hashes), pruebas de navegador y contratos, 3/3 jobs obligatorios.
- CI #1820: read model de CI y su interfaz, 3/3 jobs obligatorios.
- CI #1834: read model de configuración del plan de tareas, 3/3 jobs obligatorios.
- CI #1842: auditoría de propuestas/aprobaciones, 3/3 jobs obligatorios.
- CI #1850: snapshot de controles del agente con cruce de fuentes, 3/3 jobs obligatorios.
- CI #1858: read model y UI del roadmap, 3/3 jobs obligatorios.
- CI #1863: gate de propietario en la UI y noindex, 3/3 jobs obligatorios.
- CI #1867: aislamiento por `owner_user_id` en ledgers de aprobación/políticas, 3/3 jobs obligatorios.

Los jobs opcionales OIDC/Sigstore que aparezcan como `skipped` no cuentan como ejecutados. Los tests autenticados de Resend, Gemini o preferencias omitidos en un smoke tampoco se consideran revalidados.

## 7. Comandos de validación principales

Desde la raíz del repositorio y en la rama de trabajo:

```bash
node tests/development-agent-task-queue.spec.cjs
node tests/development-agent-runner-bootstrap.spec.cjs
node tests/development-agent-owner-review-list.spec.cjs
node tests/owner-control-ui-contract.spec.cjs
node tests/development-agent-promotion-preflight-contract.spec.cjs
deno test supabase/functions/_shared/owner_approval_handler_test.ts
deno test supabase/functions/_shared/owner_ci_read_model_test.ts
```

La CI obligatoria es la fuente de evidencia compartida. No sustituirla por una afirmación de que una prueba “debería pasar”.

## 8. Próximos bloques seguros

1. CI #1867 validó el aislamiento por propietario de los ledgers. CI #1868 está ejecutándose sobre un commit documental posterior; esperar su resultado antes de registrar su estado como validado.
2. Mantener la auditoría de autenticación y comportamiento no-owner de OCP como siguiente bloque técnico: revisar respuestas 401/403/503, ausencia de datos antes del gate, expiración de sesión, fallos de red y representación segura de contenido.
3. No repetir los read models de CI, plan de tareas, auditoría, controles del agente ni roadmap: ya están implementados y cubiertos por sus CI correspondientes (#1820, #1834, #1842, #1850 y #1858).
4. La consola sigue sin desplegarse ni enlazarse. El checklist `docs/OWNER_CONTROL_PLANE_TEST_DEPLOYMENT_CHECKLIST.md` está preparado; cualquier provisión de `platform_owner`, inspección/aplicación de migraciones remotas, configuración de secretos, activación del flag o despliegue en AUTONOMIQ-TEST requiere autorización explícita.
5. Mantener `DEVAGENT-001` bloqueada y todas las funciones de ejecución apagadas hasta completar las autorizaciones y gates de seguridad.

## 9. Acciones que requieren autorización explícita

No realizar sin autorización del propietario: activar llamadas IA o proveedor, configurar/rotar secretos, habilitar flags, provisionar identidad de propietario, desbloquear tareas, habilitar cola o workers, ejecutar migraciones remotas, desplegar Edge Functions o web, escribir en la rama fuente, hacer push/merge a `main`, enviar comunicaciones externas, activar pagos o incurrir en gasto.

**Estado de seguridad al cierre:** sin llamadas de modelo, sin promoción automática, sin merge, sin despliegue ni migración remota. `main` permanece separado de `feature/auth-recovery-test`.


## Continuidad 2026-12-31 — auditoría de autorización de Owner Control Plane

Siguiente bloque iniciado tras CI #1867. Se confirmó que el handler server-side ya falla cerrado ante endpoint desactivado/configuración incompleta (503), bearer ausente o sesión inválida (401) y membresía inexistente/inactiva (403). La suite Deno cubría los casos base. Gap detectado en UI: las consultas posteriores a la verificación inicial no revocaban el estado privilegiado local al recibir 401/403/503.

Cambio en `owner-control.html`, commit `d8f88beaa4ce8bb0e2a60125f4278e5f37aad2a8`: helper compartido para revocar `ownerVerified`, deshabilitar todos los controles y mostrar estado de sesión cuando cualquiera de las consultas secundarias o la inspección reciba esos códigos. Cambio guardado y releído desde GitHub. El commit documental posterior es `db61ebfb52fe59e570e57f8773dc92c903661a96`.

**CI del cambio:** todavía no hay runs ni status checks visibles para el commit de código al momento de esta actualización. No afirmar PASS. Pendiente añadir pruebas automatizadas de expiración/revocación para todos los read models y verificar CI.

Mantener la consola sin despliegue, `DEVAGENT-001` blocked, cola/worker apagados, cero llamadas de modelo y sin migraciones/secretos/producción. `main` sigue en `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`.


## Continuidad 2026-12-31 — pruebas del cierre de sesión en Owner Control Plane

La auditoría continuó sobre el cambio de revocación local introducido en `owner-control.html` (commit `d8f88beaa4ce8bb0e2a60125f4278e5f37aad2a8`). Se añadieron aserciones al contrato automatizado `tests/owner-control-ui-contract.spec.cjs`: códigos 401/403/503, limpieza de `ownerVerified`, desactivación de controles y cobertura de los seis flujos secundarios. Commit final de test `507fb72b702e6257e72393b2c69889d99fed11ab`; la primera versión `fbb905ad4891dfb57f06e3fc1fe5a0a563dfa515` se corrigió inmediatamente por un escape de regex y no debe tomarse como versión final.

CI #1868 seguía ejecutándose cuando se consultó: static-checks y resend-postgres-isolated en progreso, deployed-test-smoke SUCCESS, OIDC/Sigstore opcionales omitidos. Todavía no se había observado run asociado al commit final de test. Pendiente comprobar CI y no marcar el contrato como validado hasta que pase.

Mantener la cola/worker apagados, sin llamadas de modelo, sin deploy/migraciones/secretos remotos y sin cambios en `main` (HEAD `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`).


**Actualización de verificación:** el nuevo run `52872526058` asociado al commit `507fb72b702e6257e72393b2c69889d99fed11ab` ya ejecutó correctamente `Verify private read-only Owner Control Plane UI`, junto con `Verify scoped owner approval contract without execution` y `Verify owner-only read-only proposal review index`. El run global sigue en progreso y `resend-postgres-isolated` no ha terminado; no marcar CI completa aún.


## Continuidad 2026-12-31 — test de autorización para todos los read models

Se incorporó en `supabase/functions/_shared/owner_approval_handler_test.ts` una prueba Deno parametrizada para `list`, `inspect`, `ci`, `tasks`, `audit`, `agent` y `roadmap`. Con usuario sin membresía activa `platform_owner`, cada acción debe devolver 403 y no puede consultar ninguna tabla/fuente privada antes de la comprobación de membresía. Commit `ef4842c3a23a908f1f32aaca656eb47a8bf89b51`. CI asociada todavía no visible; pendiente validar antes de cerrar.



**Actualización CI:** run `52872657802` ya visible para el test de siete read models, pero sigue en progreso y aún no ha ejecutado `Run Edge Function security unit tests`. Los workflows de despliegue Resend a AUTONOMIQ-TEST están `skipped`. Esperar resultado del test antes de marcarlo como validado.


## Continuidad 2026-12-31 — sesión expirada/revocada en Owner Control Plane

CI run `52872657802` terminó correctamente en sus jobs principales: `static-checks`, `resend-postgres-isolated` y `deployed-test-smoke` SUCCESS. La suite de Edge Functions pasó, incluyendo el test que verifica rechazo 403 para los siete read models antes de acceder a datos privados cuando no existe membresía activa `platform_owner`. Jobs opcionales OIDC/Sigstore y despliegues Resend quedaron omitidos.

Se amplió `owner_approval_handler_test.ts` con un caso de autenticación fallida: un error de `auth.getUser()` (sesión expirada/revocada) debe producir 401 en `list`, `inspect`, `ci`, `tasks`, `audit`, `agent` y `roadmap`, sin consultas posteriores, ni siquiera a `platform_memberships`. Commit `5d65f09ee8dba48f32228f4fddb7035bdb9958bf`. CI pendiente para esta ampliación.

Mantener `DEVAGENT-001` bloqueada, cola/worker apagados y cero llamadas de modelo. Sin deploy, migraciones remotas, secretos, producción ni gasto.


**Actualización de continuidad (2026-12-31):** el paso `Run Edge Function security unit tests` del run `52873052760` terminó SUCCESS, por lo que queda verificada la prueba de sesión bearer expirada/revocada (401, cero consultas posteriores) para `list`, `inspect`, `ci`, `tasks`, `audit`, `agent` y `roadmap`. El run global y `resend-postgres-isolated` aún estaban en progreso en la última consulta. Nueva prueba añadida para fallo/error de consulta a `platform_memberships`: todos los read models deben fallar cerrado con 403 sin acceso a datos privados. Commit `1695366369b334d570496aded890ba60905950c0`; CI pendiente. Sin despliegues ni cambios en producción.


## Continuidad 2026-12-31 — cierre CI y auditoría del ledger de aprobaciones

El run `52873256981`, asociado al commit de código `1695366369b334d570496aded890ba60905950c0`, ha terminado con los tres jobs obligatorios en SUCCESS: `static-checks`, `resend-postgres-isolated` y `deployed-test-smoke`. Dentro de `static-checks`, `Run Edge Function security unit tests` pasó. Queda validado el test que cubre error al consultar `platform_memberships`: los siete read models privados responden 403 sin consultar datos posteriores. Los jobs opcionales OIDC/Sigstore quedaron `skipped`; no se ejecutaron despliegues Resend (pasos omitidos).

Auditoría estática del flujo de aprobación: la migración `202612290001_platform_owner_identity_and_approval_nonces.sql` define el ledger con nonce SHA-256 como clave primaria, `approval_id` único, propietario asociado, vencimiento máximo de 15 minutos y consumo atómico mediante UPDATE condicionado a owner, nonce, approval ID, hash de propuesta, no consumido, no expirado y membresía activa. Los RPC están restringidos a `service_role`. El handler vuelve a comprobar sesión y membresía, vincula HMAC al owner/propuesta/rama/commit/ruta, y el consumo devuelve recibo sin ejecutar cambios. La suite Deno ya cubre replay, firma manipulada, cambio de propuesta y sustitución del owner subject. No se modificó el ledger ni se ejecutó migración remota.

Siguiente bloque: comprobar con pruebas PostgreSQL aisladas los casos de concurrencia/replay y de aislamiento entre dos propietarios del RPC `consume_platform_approval_nonce` (y emisión), verificando que solo una operación concurrente consume el nonce y que otro owner no puede consumirlo. No duplicar las pruebas Deno existentes. Mantener el worker, la cola y llamadas IA apagados; sin despliegues, secretos, producción ni gasto. `main` permanece intacta.


## Continuidad 2026-12-31 — contrato explícito de atomicidad del nonce

Se amplió `tests/platform-owner-approval-migration-contract.spec.cjs` para comprobar explícitamente, sobre la migración existente y sin ejecutarla en remoto, que la emisión exige la membresía exacta activa, que conflictos de nonce/approval ID devuelven false, y que el consumo atómico liga nonce, approval ID, hash de propuesta y owner; además exige nonce no consumido, no expirado, owner activo y exactamente una fila actualizada. Commit final del test: `5b5372ff923f97362adf359e25cdbc7a6bb216a9` (corrige una primera expresión regular defectuosa del commit intermedio `aee110e9007011e1098929b8e18bff178bec5321`). **CI pendiente**; no marcar PASS hasta ejecución. No se ha tocado SQL ni se ha ejecutado migración remota.


**Incidencia CI y corrección (2026-12-31):** el run `52873653312` detectó un fallo en el nuevo contrato de migración, no en la migración SQL: las expresiones regulares añadidas estaban doblemente escapadas y el test no reconocía correctamente el bloque PL/pgSQL. Se corrigió el escape en `tests/platform-owner-approval-migration-contract.spec.cjs`; commit correctivo final `c3d13236cbb0334007389b94616cd983e90a14cc`. El run anterior queda FAILED en `static-checks` por esa aserción; `deployed-test-smoke` SUCCESS y el job Resend aislado seguía en progreso cuando se consultó. Nuevo CI `52873843414` en cola. Workflow de despliegue Resend a AUTONOMIQ-TEST asociado al push aparece con job `deploy-resend-webhook-test` SKIPPED; no se desplegó. La corrección solo toca el test de contrato.


## Continuidad 2026-12-31 — CI #1877 y carrera PostgreSQL del nonce

El run 52873843414 terminó con static-checks, resend-postgres-isolated y deployed-test-smoke en SUCCESS. El contrato de migración del ledger y las pruebas Deno de seguridad pasaron. OIDC/Sigstore opcionales quedaron omitidos.

Se añadió scripts/test-platform-owner-approval-nonce-concurrency.sh al job local y efímero resend-postgres-isolated. La prueba cubre emisión duplicada, intento cross-owner y dos sesiones concurrentes consumiendo el mismo nonce; una pausa de trigger local fuerza la carrera y se exige un único consumo. Se limita a la base Supabase local creada por CI, sin URL ni secretos remotos. Commits: eb12b85fa4069cfb990badf87e8b6dd606d83cd1 (script) y a7fbfa857be2b72c85bb8516fbe15f6996e6dab4 (workflow). La nueva ejecución está pendiente de CI. Mantener DEVAGENT-001 bloqueada, worker/cola apagados y sin llamadas IA, despliegues, migraciones remotas, secretos ni producción.


## Continuidad 2026-12-31 — CI #1878 y revisión de ciclo proposal → owner approval

CI #1878 (run `52874240343`) terminó completamente SUCCESS en los tres jobs obligatorios: `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`. El job PostgreSQL local completó con éxito Stripe webhook concurrency, WhatsApp inbound concurrency, automation worker concurrency, AI usage ledger atomic reservation, platform owner approval nonce concurrency/isolation, Stripe webhook recovery DB tests y Resend PostgreSQL/Auth/RLS integration tests. Se confirma que la carrera de consumo del nonce se probó en PostgreSQL real local y pasó. OIDC/Sigstore opcionales y tests autenticados opcionales del smoke quedaron omitidos. Run: https://github.com/ikerato/Autonomiq/actions/runs/52874240343.

Auditoría de código/migraciones: ingestion HMAC valida credencial/tiempo/nonce/firma/record antes del RPC atómico; ingestion OIDC verifica claims de GitHub, política firmada, membership, sandbox inspection y Sigstore antes de su RPC atómico. Review registry valida el payload y limita repositorio/rama/path/tarea; la unicidad impide duplicar task+proposal hash. Owner approval revalida review, integridad/hash, tarea pendiente y path, firma HMAC y consume nonce ligado a owner/approval/proposal. El receipt no ejecuta código ni cambios de repositorio.

**Pendiente de hardening antes de permitir ejecución:** existe una ventana TOCTOU entre la lectura de estado review/task en el handler y el RPC SQL que consume el nonce. El RPC liga nonce, approval, proposal hash y owner, y comprueba membership activa, pero no comprueba review `awaiting_owner_review` ni task `pending` dentro de la misma transacción. Aunque el handler revalida ambos estados y `DEVAGENT-001` sigue bloqueada (por lo que el flujo se detiene antes del consumo), antes de desbloquear tareas hay que ampliar el RPC con reviewId/taskId y verificar estado+allowed_paths atómicamente, con prueba PostgreSQL que cambie el estado concurrentemente. No habilitar ejecución hasta cerrar ese punto.

No se ha cambiado código ni SQL en este bloque. Mantener `DEVAGENT-001` blocked, un solo agente/worker máximo, cola/worker apagados, cero llamadas IA y cero coste. Sin migraciones remotas, despliegues, secretos ni producción.


## Continuidad 2026-12-31 — cierre atómico de elegibilidad en Owner Approval (CI pendiente)

Se cerró en código la ventana TOCTOU identificada en el consumo de aprobación. Nueva migración `supabase/migrations/202612310001_atomic_owner_approval_eligibility.sql`: elimina la antigua firma de cuatro parámetros de `consume_platform_approval_nonce` y crea una firma que además recibe `p_review_id`, `p_task_id` y `p_path`. El RPC comprueba membership activa con lock `FOR SHARE`, bloquea la tarea y exige `pending` + repositorio/rama + path permitido; bloquea la revisión y exige `awaiting_owner_review` + task/repository/branch/path/proposal hash; después consume el nonce ligado a owner/approval/hash y aún no expirado/consumido. Todo ocurre en una única transacción.

`owner_approval_handler.ts` envía los nuevos parámetros. `owner_approval_handler_test.ts` verifica su propagación. `tests/platform-owner-approval-migration-contract.spec.cjs` exige la firma nueva, eliminación de la antigua, locks y predicados. `scripts/test-platform-owner-approval-nonce-concurrency.sh` ahora prepara review/task sintéticas, prueba tarea bloqueada y review stale, y fuerza una carrera en la que el cambio de task a blocked obtiene primero el lock; el consumo debe esperar y rechazar. Se añadieron limpieza y sincronización de `record_payload.status` con el estado SQL para respetar constraints.

Commits: `87517b128a3ab27c337a5f1718067393012a7d08`, `25275c4bbd339fc4bff6325b1a3a4188df128bbc`, `c5e90e0102287d01b6b4d3d23def5d3a5726826f`, `495e6d8103056af64a60acb1eadf54045ced1a68`, `59d644aa008617601288bb26bd644510b95189c3`, `b23b69660ab9ca359b31fab2228f12cbaa96ff8f`, `bc4205da2e7af888e003808eaadfbde325cf2115` y `0566c4102ee8a12eae763c6adf01311410b44322`.

**CI no verificada:** GitHub no devuelve workflow runs ni status checks para los commits nuevos. No marcar ninguna de estas pruebas como pasada. Ejecutar `AUTONOMIQ branch checks` manualmente con `workflow_dispatch` en `feature/auth-recovery-test` si no aparece ejecución automática. No desplegar ni aplicar migración remota. Mantener `DEVAGENT-001` bloqueada, worker/cola apagados, sin llamadas IA ni gasto.


## Continuidad 2026-12-31 — harness de aprobación adaptado a la nueva firma y carreras concurrentes

El test PostgreSQL de nonce se adaptó a la firma nueva del RPC (owner, nonce hash, approval ID, proposal hash, review ID, task ID y path). La fixture task/review se crea antes de las pruebas de consumo. Todas las llamadas del harness usan el RPC actualizado. Se añadió al job estático la comprobación `bash -n` del script de concurrencia.

Cobertura del harness: replay concurrente (exactamente un consumo), owner cruzado, tarea bloqueada, review stale, path fuera de allowlist, carrera real de cambio task→blocked y carrera real de review→stale. Las dos carreras esperan a que la transacción modificadora alcance un trigger `pg_sleep`, ejecutan el consumo concurrente y exigen false + nonce sin consumir. Cleanup retira triggers, funciones, fixtures, memberships y usuarios sintéticos.

Commits: `74d195054281548fb46e7028f43635ac766e7aa7`, `c55ec1f2bafecc45d200c791ad42b060e2a537df`, `3f32dc9372e5ba7a7df5caac68a5cc2f7ea8e0d1`, `42195e7fabe03c41cc22a159bc8ad98de1dce55a`, `fa5c9d5884b718e9f22398a5d9778e33d18c16f1`, `f8ada7f79591e497dd32fd4212edebb9d3aaee40`.

CI #1894 (run `52875770176`) se disparó automáticamente por push; no se necesita intervención del usuario para iniciarlo. Smoke AUTONOMIQ-TEST SUCCESS; tests opcionales autenticados Resend/preferencias/Gemini SKIPPED. Static checks y Supabase PostgreSQL local seguían in progress. No marcar migración o concurrencia como PASS hasta que los jobs terminen. Los deploy workflows relacionados quedaron SKIPPED. No tocar producción ni habilitar workers/IA.


## Continuidad 2026-12-31 — pgTAP actualizado tras CI #1894

CI #1894 (run `52875770176`) confirmó:
- Static checks: SUCCESS (incluido bash -n del harness y contrato estático de migración).
- AUTONOMIQ-TEST smoke: SUCCESS.
- Supabase local reset y aplicación de la migración atómica: SUCCESS.
- PostgreSQL concurrency: Stripe, WhatsApp, automation, AI usage y **owner approval nonce** SUCCESS. El harness nuevo probó replay, cross-owner, tarea blocked, review stale, path no permitido y carrera de cambio task→blocked.
- El job PostgreSQL terminó FAILURE únicamente porque el pgTAP anterior `platform_owner_approval_nonces.test.sql` seguía buscando/llamando a la antigua función de cuatro parámetros que la migración elimina.

Corregido pgTAP para la firma nueva de siete parámetros, con fixture de task/review válida y comprobaciones de privilegios, consumo y replay. Commit `3db46504d168323cbfaab5deb9c0207c2a1eda83`. CI #1895 run `52876070339` se disparó automáticamente y está pendiente. No tocar producción ni aplicar migraciones remotas.


## Continuidad 2026-12-31 — CI #1895 y revisión integral de aprobación/ingesta

CI #1895 (run `52876070339`) completó los tres jobs obligatorios en SUCCESS: static-checks, deployed-test-smoke y resend-postgres-isolated. La prueba PostgreSQL de owner approval nonce concurrency/isolation y Stripe webhook recovery database tests pasaron. Contratos de migración y `bash -n` pasaron. OIDC/Sigstore opcionales y deploy workflows quedaron SKIPPED.

Auditoría del flujo:
1. HMAC ingestion valida ventana temporal ±60 s, key ID activo/anterior, HMAC ligado al hash del body y nonce; el RPC consume nonce e inserta review atómicamente.
2. OIDC ingestion valida identidad GitHub Actions fijada a repo/IDs/ref/workflow/audience, policy firmada y evidencia de sandbox antes del RPC atómico.
3. Review registry aplica constraints de shape, hashes, task/repo/branch/path/status y unique(task_id, proposal_sha256); el trigger de scope solo permite task pending/blocked y path autorizado al insertar.
4. Owner handler verifica sesión/membership, registro íntegro, proposal hash, preview Git blob SHA, task pending y allowed_paths. Emite aprobación HMAC ligada a owner y propuesta; consume mediante RPC de siete argumentos con locks de membership/task/review y nonce.
5. Consume produce receipt, no cambia repositorio ni ejecuta código; respuesta fija executionAllowed=false y sideEffectsPerformed=false. Pruebas Deno verifican emisión, firma, consumo, replay, propuesta cambiada y owner-substitution.

No se encontró bypass de ejecución. Si task/review cambia entre la validación previa a la emisión y la emisión del nonce, el nonce podría quedar huérfano, pero el RPC de consumo revalida atómicamente y lo rechaza. Esto afecta limpieza/UX, no autorización final.

Siguiente bloque seguro: auditar transiciones review rejected/withdrawn/stale, retención y limpieza de nonces, y quién puede cambiar estados/tareas. Mantener DEVAGENT-001 blocked, un solo agente, worker/queue/model calls apagados. Sin secretos, migraciones remotas, deploy, producción ni gasto.


## Continuidad 2026-12-31 — gap de lifecycle/retención detectado

La tabla `platform_development_proposal_reviews` es append-only (service_role SELECT/INSERT; sin UPDATE). Aunque el CHECK admite estados rejected/withdrawn/stale, Owner Approval solo implementa list/inspect/issue/consume y no ofrece transición de cierre. Las revisiones se insertan awaiting_owner_review; no hay una acción de rechazo/retirada ni una transición terminal controlada. El gate final sigue seguro: el RPC de consumo exige review awaiting + task pending con locks, por lo que un task no elegible no consume nonce.

No se encontró job/función de retención para `platform_agent_ingest_nonces` ni `platform_approval_nonces`. No borrar registros sin definir políticas diferenciadas de retención/replay.

Próximo bloque seguro: proponer lifecycle append-only de decisión/retiro separado del payload firmado; integrar list/inspect/audit y pruebas. Después especificar retención y limpieza segura con protección contra replay. No dar UPDATE directo, no mutar el payload firmado y no habilitar ejecución. Sin cambios de código en este bloque.


## 2026-12-31 — diseño acordado para cierre de propuestas

Diseño append-only: review original y su payload firmado permanecen inmutables. Se añadirá ledger independiente de decisiones terminales (rejected/withdrawn), unique(review_id), owner activo, motivo acotado y timestamp. RPC service_role-only validará/lockeará membership, task y review, y registrará la decisión una sola vez. No cambiará task, GitHub ni ejecutará código.

Owner handler tendrá acciones estrictas reject/withdraw; list/inspect/audit mostrarán estado efectivo combinando review original + decision ledger. El RPC de consumo de nonce comprobará ausencia de decisión terminal de forma atómica, para impedir consumir aprobaciones ya emitidas tras un rechazo/retirada. Stale se derivará de task/base/blob desactualizados, no se escribirá sobre el payload firmado.

No borrar nonces todavía: ingesta requiere replay protection duradera; approvals requieren tombstone/deduplicación persistente si se archivan. No fijar retención ni limpiar hasta tener tests de replay tras archivo.

Orden: migración + SQL tests; guard atómico consume; handler y Deno tests; UI; después retención. Feature branch y Supabase local/CI solamente. No deploy, secretos, producción, IA ni workers.


## Continuidad 2026-12-31 — ledger append-only de decisiones implementado (pendiente CI)

Implementación en `feature/auth-recovery-test`:
1. Nueva migración `202612310002_platform_development_proposal_decisions.sql`: ledger separado con una decisión terminal única por review, solo rejected/withdrawn, owner, reason 8–500 chars, timestamp. RLS; service_role solo SELECT; RPC SECURITY DEFINER es la única ruta de escritura.
2. RPC decision bloquea membership activa, task y review (mismo orden de locks que nonce consume), exige task pending/blocked + review awaiting y registra una sola decisión. No muta payload firmado ni task ni GitHub.
3. RPC consume actualizado para rechazar nonce si existe decisión terminal dentro de su transacción.
4. Owner handler acepta reject/withdraw con reason validado; lista expone estado efectivo, inspect devuelve decisión, audit incluye eventos, issue rechaza review terminal. Consume sigue protegido por SQL.
5. Tests: nuevo pgTAP con 13 assertions y cuatro tests Deno para reject, withdraw, duplicate, malformed reason e issue posterior. Contrato estático actualizado.

Commits: `6fb716fdaab36e981b2c88b6a7006fedeeaad0de`, `c8eab9a7afc0c152e7ce589d6a9db3e88a2cf48b`, `31f5ffd815588fd5473001f838ddeca4f56a50b7`, `cf41d3052e7f0d3150991d3d7179ee587de30997`, `6fdaa97cdab702c5d33f0b43a35f26de4bd3f5de`, `ca7497da02e7d8862b5ace64f6b0f4811be24a0a`, `f2a39aee8e1a8a46887ebf0e984363e075e463ba`, `a3fe05f538cda29f5958f1ffd09c6f89c0b269ae`, `e4b3c6d78d0bfc8528c02ef71333dcd0725e5a62`.

CI aún no confirmado. Ejecutar/verificar static, Deno y PostgreSQL local antes de avanzar UI. Sin deploy, migraciones remotas, workers, IA o producción.


## Continuidad 2026-12-31 — seguimiento de fallos CI

CI run `52936827589` sobre el commit `d32066c961857da4e28ca61cb586caa7321dc36e` pasó el contrato de lista actualizado, pero falló el contrato de migración por escapes regex duplicados en nuevas aserciones. Se sustituyeron por comprobaciones robustas:
- `d32066c961857da4e28ca61cb586caa7321dc36e`: el contrato de lista ya espera reject/withdraw y el decision ledger.
- `c5229bbbbc48bd4418c22b05afc07d2fdc726786`: primera corrección del contrato de migración.
- `02f5faf614b551ccfb073a52301757e8dd8f256f`: corrección adicional de assertions de grants.

CI run `52937015255` en curso; no se ha confirmado aún el resultado final. Verificar el último push en una ejecución completa antes de considerar terminado. No deploy/remote migration/worker/IA.


## Continuidad 2026-12-31 — UI de decisiones y cierre del grant directo

La consola Owner Control Plane ahora presenta estado efectivo de review, motivo de decisión y controles reject/withdraw para reviews pendientes. Motivo obligatorio 8–500 caracteres, botones deshabilitados hasta owner verificado + motivo válido, confirmación nativa, refresco tras éxito. Traducciones es/en/fr/it/de. No se añadieron acciones de ejecución, emisión o consumo de approvals.

Commits UI: `322a30b2a9ff569f69742542786fc6ee69fbb6aa`, `5d33fb855ad2d525a82c23dcfca02b1248f436c6`, `6b1c41c241bfa707b9c60c1d828bc0bbdacd2d00`.

CI run `52937039941` reveló que la migración aún conservaba grant INSERT directo al ledger; se corrigió en `b408c16ce4a3a198b23c3036292cf0a6ccbbff9d`. El ledger solo permite SELECT directo a service_role y la escritura queda detrás del RPC. El siguiente CI debe validar migración, pgTAP, Deno y UI antes de cerrar.


## Continuidad 2026-12-31 — prueba de auditoría adaptada al decision ledger

CI run `52937403418`: static contracts (incluidos migration y Owner Control Plane UI) SUCCESS; smoke SUCCESS; Edge tests 346 passed / 1 failed. Causa exacta: el fixture antiguo de `owner_ci_read_model_test.ts` no contemplaba la tercera consulta al ledger de decisiones, por lo que su respuesta de approvalRows era inválida para el nuevo shape. Se añadió `decisionRows` sintético y se comprueba evento proposal_decision ordenado antes de approval_consumed; sources esperado=3. Commit `903fb9a56759d3e42f8ecab591c0cd0a66e018bf`. Nuevo CI run `52937628617` queued; pendiente resultado Deno y PostgreSQL.


## Continuidad 2026-12-31 — evidencia parcial CI del nuevo lifecycle

CI run `52937628617`: static migration contract SUCCESS, shell syntax SUCCESS, Edge Function unit tests SUCCESS, Edge Function type-check SUCCESS, AUTONOMIQ-TEST smoke SUCCESS. Supabase local aplicó todas las migraciones SUCCESS, incluida la migración de decisiones append-only. PostgreSQL concurrency/pgTAP seguía in progress; esperar el resultado final antes de marcar bloque completo.


## Continuidad 2026-12-31 — tareas blocked y evidencia CI

Las acciones inspect/reject/withdraw ahora aceptan tasks pending o blocked; issue/consume siguen requiriendo pending. Deno añade caso de retirada con task blocked y refuerza el test de rechazo de approval para blocked. Etiquetas/estado vacío de consola ajustados para que el listado completo incluya reviews terminales.

CI #1914 (run `52937628617`, commit `903fb9a...`) terminó SUCCESS en static-checks, deployed-test-smoke y resend-postgres-isolated. Supabase local aplicó la migración de decisions; ambos pgTAP relevantes (decisions y owner approval nonces) pasaron, nonce concurrency pasó y PostgreSQL informó All tests successful. Browser/Edge tests/typecheck/migration contract SUCCESS.

Run `52938005907` (commit `da201612...`) confirma static-checks/browser/Edge tests y migraciones locales SUCCESS; 25 tests owner approval pasan incluyendo decisión sobre task blocked. El job PostgreSQL aún ejecutaba otras suites. Run `52938037752` (commit `a33c9e7...`) también tiene Edge tests, migration contract y browser validation SUCCESS; DB pendiente. Esperar CI más reciente para cerrar.


## Continuidad 2026-12-31 — CI #1919 SUCCESS

CI #1919 (run `52938037752`, commit `a33c9e7fb88f2776c950f6f947a0f336e299643f`) terminó SUCCESS en static-checks, deployed-test-smoke y resend-postgres-isolated. Static/browser/AI Manager/Owner Control Plane contracts SUCCESS; Edge Function tests SUCCESS (incluye 25 owner approval tests y el caso de cierre de propuesta con task blocked); migraciones locales y nonce concurrency/isolation SUCCESS. CI #1914 había confirmado pgTAP de `platform_development_proposal_decisions.test.sql` y `platform_owner_approval_nonces.test.sql` con All tests successful.

OIDC/Sigstore opcionales SKIPPED; deploy workflows email/Resend SKIPPED. main HEAD comprobado sin cambio: `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`. Sin remote migrations/deploy/secrets/model calls/worker activation/spend.

Pendiente de este sub-bloque: definir retención/archivado de nonces con replay protection persistente. No ejecutar limpieza todavía.


## Continuidad 2026-12-31 — nonce ledger RPC-only

La auditoría detectó INSERT/UPDATE directos innecesarios de service_role en `platform_approval_nonces`. Nueva migración `202612310003_restrict_approval_nonce_ledger_writes.sql` revoca todos los permisos y restaura solo SELECT a service_role. Los RPCs SECURITY DEFINER de issue/consume son las únicas vías de escritura. Sin purge automático: se retienen hashes de nonce y metadatos mínimos como replay tombstones; no se almacena nonce crudo. No cambiar retención sin revisar replay y autorizar.

Commits: migration `5b53a2642e89d66d5605013365317baf9f0bdcb7`, pgTAP `a478cfb9345d1f644053cf8e99c43819afd4aa7f` (30 assertions), contract `3d2cc2d52b2d4332a5ee58cbda4b807f8a4cb394`. CI de estos cambios aún pendiente.


## Continuidad 2026-12-31 — verificación de nonce RPC-only

Run `52938997535` (commit `a478cfb9345d1f644053cf8e99c43819afd4aa7f`) terminó SUCCESS en static, browser, Edge tests, smoke y PostgreSQL aislado; nonce pgTAP (30 assertions) y DB `All tests successful`. La revisión del contrato añadió assertions de grants y requirió dos correcciones de regex (commits `ebd9646b4a1c8f27aefe9ba08a103650bab95cc5`, `5f9cba5bc80b487639bc7bba6366b1ef5310cf74`). Run `52939443355`: contrato owner nonce, contratos estáticos, Edge tests, type-check y smoke SUCCESS; browser y DB aún en ejecución. No marcar el commit final como completo hasta cierre.


## Continuidad 2026-12-31 — CI #1924 parcial

Run `52939443355` (commit `5f9cba5bc80b487639bc7bba6366b1ef5310cf74`): static-checks SUCCESS, migration contracts SUCCESS, Edge Function security tests SUCCESS, type-check SUCCESS, browser/AI Manager SUCCESS, deployed-test-smoke SUCCESS. Supabase local migrations SUCCESS y nonce concurrency/isolation harness SUCCESS con permisos RPC-only. Job DB seguía ejecutando suites adicionales Stripe recovery y Resend/Auth/RLS; no marcar run completo hasta que termine.


## Continuidad 2026-12-31 — CI #1924 COMPLETO SUCCESS

Run `52939443355`, commit `5f9cba5bc80b487639bc7bba6366b1ef5310cf74`: static-checks, deployed-test-smoke y resend-postgres-isolated SUCCESS. Incluye contratos de nonce RPC-only, Edge tests, type-check, browser/AI Manager, migraciones locales, nonce concurrency/isolation, Stripe webhook concurrency/recovery y Resend PostgreSQL/Auth/RLS. OIDC/Sigstore opcionales SKIPPED; deploy workflows SKIPPED.

Cierre: `platform_approval_nonces` permite SELECT directo a service_role, sin INSERT/UPDATE/DELETE. Emisión/consumo por RPCs SECURITY DEFINER comprobados en DB local. No purge automático.


## Continuidad 2026-12-31 — replay protection de ingesta HMAC/OIDC verificada

Se corrigió un caso de duplicado autenticado: antes, `unique_violation` podía revertir el nonce/JTI insertado junto con la review. Ahora ambas funciones insertan review con `ON CONFLICT DO NOTHING RETURNING review_id`: la review duplicada devuelve false, pero el nonce HMAC/JTI OIDC queda consumido. Los errores de constraints de payload/path siguen haciendo rollback.

Pruebas: pgTAP HMAC 14 assertions (nonce replay, duplicate proposal consumes fresh nonce, invalid path rollback, one review); pgTAP OIDC 27 assertions (JTI/run replay, identity/policy, first review, duplicate review consumes second JTI). Static contract cubre ambos RPC.

CI #1935 (run `52941435879`, commit `9329b48a6292ee57d437e8a89b1ccf89524bbc89`) SUCCESS en static-checks, deployed-test-smoke y resend-postgres-isolated. PostgreSQL: 24 archivos / 507 assertions PASS; migraciones locales, nonce concurrency/isolation, Stripe recovery/concurrency, WhatsApp, automation, AI usage, Resend/Auth/RLS PASS. Edge tests/type-check, browser/AI Manager y contratos PASS. OIDC/Sigstore opcionales SKIPPED; deploy workflows SKIPPED.

No purge automático de nonce/JTI tombstones; retención indefinida por ahora. No aplicar migraciones remotas, deploy, worker o IA. main HEAD continúa `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`.


## Continuidad 2026-12-31 — HMAC timestamp boundary test

Test Deno confirma ventana inclusiva ±60 s: timestamp +60 s aceptado; +61 s rechazado antes de DB. La primera ejecución detectó una fixture inválida (`g` fuera de hexadecimal); se corrigió a `7`, sin cambio de código de producción.

CI #1937 (run `52942153120`, commit `f105bd9f918d0eed4147f09ce0178a8c9352225e`) SUCCESS en static-checks, deployed-test-smoke y resend-postgres-isolated. Deno/type-check, contratos, migraciones locales, concurrency suites, Stripe recovery y Resend/Auth/RLS PASS. OIDC/Sigstore opcionales SKIPPED; deploy workflows SKIPPED.


## Continuidad 2026-12-31 — caducidad de clave anterior HMAC

La credencial HMAC anterior ya no se acepta indefinidamente: requiere ID/clave configurados y `PLATFORM_AGENT_INGEST_PREVIOUS_KEY_EXPIRES_AT` en Unix seconds (10 dígitos), con vencimiento futuro. La clave activa sigue siendo aceptada. Clave anterior vencida, desconocida o rotación incompleta rechazada antes de DB. No se han tocado secretos; la configuración real del vencimiento queda pendiente de autorización cuando se habilite ingesta.

Tests proposal ingest: 9 casos; incluye rotación vigente/vencida, incomplete config, unknown ID, timestamp +60s válido/+61s rechazado. CI #1941 (run `52942897891`, commit `414e366307a8c2f9b8bafe8fb8a5f80508b7627a`) SUCCESS en static, smoke y PostgreSQL aislado; Edge tests/type-check, browser, migration contracts y todas las suites DB PASS. Suite Edge: 349 passed, 0 failed. OIDC/Sigstore opcionales y deploy workflows SKIPPED.

El cliente HMAC genera nonce aleatorio de 256 bits, limita endpoint y firma ID/timestamp/nonce/body hash; solo crea un request, sin red ni reintentos. Tombstones sin purga automática.


## Continuidad 2026-12-31 — manual OIDC workflow_dispatch preparado

Se detectó y corrigió un mismatch: el verifier/RPC OIDC esperan `workflow_dispatch`, mientras el workflow solo tenía `workflow_call` y el job aceptaba `push`. Se añadió el trigger manual directo, conservando el reusable call, y el job admite push o workflow_dispatch sólo en feature branch/repo exactos. Los contratos estáticos comprueban triggers y condición.

Commits: workflow `5ec1f23176cceb7db6b1f1feb2140d31228d8783`; tests `530f2e390d9e2b87536b342640b84f6b5d56e205`, `bc1e6b01063ad7ed3f24e22c065310f20c9202fe`, `f67c3bb12868c3bae97e35007f6798889332da80`, `c046cad12a269898cf47905485239de632ae16bb`; roadmap `7449a5a8474a22e818ed494c6fbd827c8e603f7b`.

No se ejecutó workflow_dispatch. OIDC live manual sigue sin verificar. No Supabase call, deploy, remote migration, model call ni worker. CI de los cambios pendiente; revisar #1942–#1944. main sin cambios.


Seguimiento CI: #1946 (run `52944619247`, commit `f67c3bb12868c3bae97e35007f6798889332da80`) SUCCESS en los tres jobs obligatorios. Contratos de manual workflow_dispatch, reusable push, Edge/type-check/browser y PostgreSQL/concurrency PASS; OIDC live opcional SKIPPED. #1947 (run `52944639619`, commit `c046cad12a269898cf47905485239de632ae16bb`) seguía en curso: smoke y PostgreSQL SUCCESS, static-checks en Chromium. No marcar el último SHA validado hasta completar.


## Continuidad 2026-12-31 — OIDC direct-dispatch context fix

CI #1947 (run `52944639619`) SUCCESS en los tres jobs obligatorios; ambos jobs OIDC live fueron SKIPPED, así que no acreditan identidad OIDC real.

Se encontró un mismatch adicional: el coordinator de evidencia todavía asumía push/reusable claims. Ahora separa de forma explícita:
- Push reusable: workflow_ref `autonomiq-checks.yml`, job_workflow_ref `autonomiq-development-agent.yml`.
- Manual dispatch directo: workflow_ref `autonomiq-development-agent.yml`, sin claims de reusable workflow.
Ambos contextos atan repository IDs, ref, SHA, run ID/attempt y event name. Contrato estático añadido.

Commits: `fa573ace8741c238039e89c150eedc69a66ca23d`, `9f3df4cd832caacd5fa6f795598a2335b4919a88`. CI de estos cambios pendiente. Sin workflow_dispatch, token live, Supabase remoto, worker, deploy ni cambios de secretos. main intacta.


### CI follow-up — OIDC context split type-check fix

CI #1948 falló por TS2304: el token requester seguía referenciando `EXPECTED.audience` después del split a `EXPECTED_BASE`. Corregido en `fa76cda826cacb4c2a486924f150979bb8ad52ae` a `EXPECTED_BASE.audience`. #1949 ejecutaba el SHA anterior y no valida la corrección. CI #1950 run `52946320514` queued para el SHA corregido. Esperar PASS antes de validar.


### OIDC final Edge fixture: direct dispatch support

Se encontró el último punto fijo push-only en el fixture Edge. Ahora el script pasa `GITHUB_EVENT_NAME`; el fixture Edge selecciona claims esperados de forma estricta según push reusable o workflow_dispatch directo. Workflow y contrato estático actualizados.

Commits: `03740fb44c42ab6128804e80ddafcbd29c89f11c`, `46d5a6ae2d03acb88cdade6ecc6e6e49a42454e2`, `c530cb3c1260fa5821a3ca9207b0b011b06046fc`, `12d439225cf77debebf54ceaef3a71caf49db5e2`. CI de esta capa pendiente. #1950 (SHA anterior) Deno y PostgreSQL SUCCESS, Chromium aún en curso; no equivale a validar estos commits ni prueba OIDC live.


### CI #1954 — direct-dispatch OIDC contract PASS

Run `52946965551`, SHA `12d439225cf77debebf54ceaef3a71caf49db5e2`: SUCCESS. Static checks (Deno, OIDC, proposal ingest, browser/AI Manager), isolated PostgreSQL migrations/suites y deployed smoke SUCCESS. OIDC live/Sigstore opcionales SKIPPED; la prueba de identidad real por workflow_dispatch aún no está ejecutada.


### 31-12-2026 — strict direct-dispatch OIDC unit test

Added explicit verifier unit coverage for manual `workflow_dispatch`: exact direct workflow accepted, reusable-workflow claims rejected, and push event rejected under manual expectation. Commit `3080ea1fc058cd0ef36e5c4119dc96c80a64c36c`. CI pending. No live dispatch/token, remote Supabase, deploy or worker.


### CI #1955 PASS — strict direct-dispatch unit test

Run `52948030444`, SHA `3080ea1fc058cd0ef36e5c4119dc96c80a64c36c`: all required jobs SUCCESS (static-checks, isolated PostgreSQL, deployed smoke). OIDC live and same-run Sigstore optional jobs SKIPPED. Manual live identity proof remains outstanding.

Audited manual workflow permissions: contents read, id-token write, attestations/artifact-metadata write; no repository write, deployment, Supabase secrets or worker. Local disposable Supabase only; OIDC token removed in always cleanup; Docker probe is network-none/read-only and does not execute agent tasks. No production changes.


### GitHub UI dispatch limitation and safe trigger

The agent reusable workflow exists only on `feature/auth-recovery-test`; repository default branch is `main`, whose tree currently has no `.github/workflows/` files. GitHub therefore returns Not Found for the workflow URL and does not expose its manual Run workflow action. Previous instruction to use that URL was incorrect. No workflow was copied to main.

Used the existing feature-branch push trigger instead. Added a negative OIDC unit case rejecting a direct-dispatch token whose `workflow_ref` points to a different workflow file. Commit `36851185e8632ffd0e84967df5c4623c0ea92dd0` includes `[run-live-oidc-sigstore-edge]` in its message, intended to invoke the reusable local OIDC/Docker/Sigstore/Edge proof from `autonomiq-checks.yml`. CI run for this SHA not yet visible at documentation time; verify before claiming pass. No production changes, remote Supabase, Gemini, agent writer or worker activation.


### CI #1956 PASS — real OIDC + Docker + Sigstore + Edge proof

Run `52949681962`, triggered by feature push commit `36851185e8632ffd0e84967df5c4623c0ea92dd0` with `[run-live-oidc-sigstore-edge]`:
- static checks SUCCESS
- isolated PostgreSQL suites SUCCESS
- deployed smoke SUCCESS
- integrated same-run OIDC + Docker + GitHub Artifact Attestation + local Supabase Edge verification SUCCESS
- optional standalone OIDC proof skipped (redundant; integrated proof succeeded)

All 21 steps in the integrated proof job succeeded. The real short-lived OIDC token was verified with Docker pre-start evidence and real GitHub attestation inside local Edge Runtime; evidence artifacts were preserved, token deleted, disposable Supabase stopped. This validates identity/evidence plumbing only; the agent did not execute a task and writer/worker remain disabled. No remote deployment, remote migration, Gemini call or spend. Main unchanged at `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`.


### 31-12-2026 — proposal/approval lifecycle audit

Audited classic HMAC ingestion, OIDC ingestion, review scope trigger, owner issue/consume/reject/withdraw handlers, SQL migrations and SQL tests, plus Gemini adapter and single-worker policy. Replay protection, exact repo/branch/task/path/hash binding, OIDC + sandbox + Sigstore evidence, active-owner checks, append-only terminal decisions, and one-use approval nonce are present. Rejection ledger is checked by atomic nonce consumption; SQL test covers rejection blocking consumption. Approval consumption only verifies/consumes a nonce; it does not apply diffs, write GitHub, create commits, or execute tasks. Gemini adapter only builds/parses requests; model calls remain explicitly disabled.

Operational gates remain closed: queue disabled, `DEVAGENT-001` blocked, one task/run, one concurrent model call, no paid fallback, no quota retry. No eligible real task, no real Gemini proposal, no writer/commit path, and no end-to-end autonomous execution have been validated. CI #1956 proves OIDC/Docker/Sigstore/local Edge evidence plumbing and isolated test suites only. Next safe block: validate a synthetic read-only proposal cycle isolated from the real queue, then prepare a docs-only first task policy without enabling worker/model calls. No code change, remote migration, deployment or cost in this audit.


### Synthetic task cycle CI evidence and next gate

Inspected CI #1956 (`52949681962`) job steps: deterministic synthetic proposal producer, synthetic task-to-owner-review cycle end-to-end, real Git HEAD attestation, isolated writable proposal workspace, workspace cycle orchestration and disposable sandbox all SUCCESS. The synthetic cycle reaches `awaiting_owner_review` with an attested checkout and verified review record while reporting no execution, file writes, repository commits, network or side effects. This is synthetic local validation only, not a real queue task or Gemini invocation.

Real queue remains disabled and `DEVAGENT-001` blocked. Do not unblock it yet. Next inspect runner entrypoint authorization, token permissions, log sanitization and kill-switch behavior against the task's acceptance criteria; add negative unauthorized-start coverage before any activation. No Gemini, writer, worker or queue activation.


### Runner bootstrap / handoff audit — execution gap

Audited read-only bootstrap, handoff envelope, isolated Docker validation runner, single-worker policy and reusable OIDC/Sigstore workflow. Bootstrap only reports state and always denies execution; the `enabled` env flag cannot override a disabled queue. Handoff validates OIDC/sandbox/policy/limits/nonce state but has no filesystem/network/DB capability and always returns `executionAllowed=false`; trusted server-side evidence verification and atomic nonce consumption are explicit upstream requirements. Docker runner validates isolated snapshots only; it is not a repository-writing task worker. Reusable OIDC workflow proves identity/evidence, not task execution.

No existing task executor was found in the audited paths. Missing component: trusted handoff coordinator that verifies evidence, atomically consumes nonce, rechecks queue/task/kill switch and creates a bounded session without a write token; then an isolated proposal worker with a separate approval-controlled apply/commit path. Define deny-by-default contract/tests before implementation. Keep DEVAGENT-001 blocked and queue disabled. No Gemini, deploy, remote migration, production write or spend.


### OIDC policy and proposal intake audit — handoff still absent

Reviewed policy handler, OIDC proposal ingestion, Docker inspection verifier, Sigstore verifier and autonomy/attestation SQL migrations. Owner policy issuance is bounded (1 task/run, 1 file, 40 changed lines, 1 retry, three allowed path prefixes and isolated operations) and does not enable execution. OIDC attestation is one-time per jti/run attempt. OIDC proposal intake verifies identity, signed policy, active owner membership, Docker evidence, Sigstore attestation and proposal base SHA, then atomically persists an awaiting-owner-review record. It does not claim tasks, create a worker session, or grant execution/write credentials. No handoff/session ledger or atomic task-claim RPC exists.

A contract gap remains: host-side Docker coordinator validates `expected.workspacePath`, while Edge inspection verifier only requires one writable mount at `/workspace` and does not compare the mount source to a separately trusted session workspace. Resolve this before any execution by binding an ephemeral workspace identity/path to the trusted handoff and rejecting sensitive host paths. Do not treat current sandbox evidence as sufficient for a future writer.

Proposed next implementation (not yet implemented): service-role-only atomic handoff RPC validating active policy/owner lock, stored OIDC+Sigstore attestation, pending task/review, queue/kill-switch, worker limit, unique nonce/TTL, and exact scope; create opaque session in same transaction. Keep first worker read-only/proposal-only, with separate owner-approved apply/commit later. Workspace provisioning/cleanup contract still needs design. No remote migrations, deployment, Gemini, writer, worker or spend; queue disabled and DEVAGENT-001 blocked.


### Trusted Handoff contract recorded — 2026-12-31

Created `docs/DEVELOPMENT_AGENT_HANDOFF_CONTRACT.md` in commit `fb78221d88d095257388cc209e4d0290709f5776`. Design only; no runtime implementation or execution authorization. Defines atomic single-task claim, separate handoff nonce/session ledger, owner/policy/OIDC/Sigstore/task/review checks, transactional kill switch, session-bound ephemeral workspace and read-only first worker profile, plus required negative/concurrency tests. No migration or runtime code was added. Documentation rule reaffirmed: update this file and AUTONOMIQ_MASTER.md for each implementation, failure, correction and CI result with verifiable commit/run evidence. Queue and worker remain disabled; DEVAGENT-001 blocked; Gemini and writer off; no deployment, remote migration or spend.


### Handoff ledger foundation added — not executable

Added migration `202612310004_platform_development_agent_handoff_ledger.sql` (initial commit `e3ec77aeecd010fac14b3322311051f59b41cf15`, corrected global-active unique index and lifecycle check in `878e574fd21ab6158f793cea3030c5d696355292`). It creates a singleton control row defaulting to queue disabled and emergency paused, a private session ledger bound to task/review/owner/policy/attestation with ephemeral workspace ID and nonce digest, and an append-only event ledger. RLS is enabled and direct table privileges are revoked from all application/service roles; future narrow SECURITY DEFINER RPCs are required. A partial unique index on a constant enforces one global active session; per-task index prevents duplicate active/completed claims.

Added pgTAP contract `supabase/tests/platform_development_agent_handoff_ledger.test.sql` in commit `7eae7ed4e0967496b563f016d03218b4f633cb07` to verify existence, fail-closed defaults, concurrency cap, RLS and privileges. It has not yet run. This is schema foundation only: no claim/revoke RPC, no worker, no queue activation, DEVAGENT-001 remains blocked. Next implement atomic authorization/claim/revoke RPCs and local concurrency/revocation/expiry/kill-switch tests. No remote migration or production changes.


### Handoff precondition audit — positive execution authorization is missing

Re-read actual migrations for owner/task/approval (`202612290001`), proposal reviews (`202612290003`), autonomy policy (`202612290005`), OIDC attestations (`202612290006`), atomic approval eligibility (`202612310001`), owner decisions (`202612310002`) and handoff ledger (`202612310004`). Found a blocking gap: review status only allows `awaiting_owner_review`, `rejected`, `withdrawn`, `stale`; current owner decision RPC only records rejection/withdrawal. There is no positive, append-only execution authorization record. Thus no review can currently satisfy a safe claim precondition. `DEVAGENT-001` is seeded blocked and its allowed paths do not align with the approval-consumption path allowlist; no task is currently eligible. Do not unlock the task or repurpose review/approval nonces to bypass this.

Before claim RPC, define a distinct owner-bound positive execution authorization ledger, append-only and scoped to task/review/policy/attestation/hash with expiry and revocation. Resolve task allowed-path mismatch through an explicitly reviewed policy/task scope update. No runtime code or migration added in this audit. Handoff schema remains private and fail-closed; queue disabled, emergency pause on, no CI claim, remote migration, worker, Gemini or production changes.


### Positive execution authorization ledger added — not wired to worker

Added `supabase/migrations/202612310005_platform_development_agent_execution_authorizations.sql` (initial commit `fd1f3d00d6fdd6f7e55feae851f3ac4380d83cf9`; cleanup correction `72e7ae20e0b863f8f86574c344ee624ef0ce407e`). It adds an independent owner-bound authorization record scoped to task/review/policy/OIDC attestation, repository/branch/base SHA, proposal and review hashes, path, scope snapshot, authorization digest, reason, correlation ID and <=10-minute expiry. Service-role-only issue/revoke RPCs lock and validate active owner membership, pending task, exact awaiting review without terminal decision, active policy, current OIDC attestation and exact hashes/path. It does not claim a task or start a worker. Added pgTAP contract `supabase/tests/platform_development_agent_execution_authorizations.test.sql` in `637a64a95ef54304a171726ba7fd479ee4a11cea` for table/RLS/privilege/function contracts; not yet executed.

DEVAGENT-001 remains blocked, so the new issue RPC currently rejects authorization for it. No task was unlocked. Queue remains disabled and emergency pause remains asserted. Not connected to UI/Edge handler; no CI validation, remote migration, worker/Gemini or production changes. Next: local SQL validation, explicit owner approval UX/handler and authorization expiry/consume lifecycle, then atomic linkage with handoff claim.


### Owner Control Plane integration audit — approval receipt is not execution permission

Reviewed actual `owner_approval_handler.ts` and policy/attestation/review/decision/authorization migrations. Existing `consume` verifies HMAC, ownerSubject, proposal hash, repo/branch/base SHA/path, expiry and nonce; consumes `platform_approval_nonces` and returns a receipt explicitly stating `executionAllowed: false` and `sideEffectsPerformed: false`. Do not reinterpret this receipt as execution authorization.

The handler does not call `issue_platform_development_agent_execution_authorization` and has no separate explicit execution-approval action. The new SQL RPC is service-role-only and validates owner/task/review/policy/attestation/hash/path, but does not itself verify the HMAC receipt. It must only be invoked through a dedicated Edge handler that verifies the signed receipt and authenticated owner. Do not wire it to current `issue` or `consume` actions.

Additional hardening before integration: validate `scope_snapshot` against the signed `policy_payload` (never trust caller-supplied limits); lock the attestation row; ensure attestation/review/proposal are bound to the same current HEAD and proposal identity; serialize policy/membership revocation and check task/review unchanged. Existing SQL currently locks task/review/policy but not attestation. No tests or CI were run in this audit. No runtime change, real authorization, task unblock, worker/queue/Gemini activation, remote migration or production change. Next: SQL scope/attestation hardening and tests, then a dedicated second-approval Edge handler with verified receipt and append-only audit.


### Positive authorization hardening — policy-bound scope and one-time attestation

Hardened `supabase/migrations/202612310005_platform_development_agent_execution_authorizations.sql` in commit `26dab1148cd84808282f7c058e961db414eb64ab`: authorization issuance now requires `scope_snapshot` to equal the stored, locked (`FOR SHARE`) `policy_payload` exactly, and enforces the current narrow limits (1 task/run, 1 file/task, 40 changed lines, 1 retry, fixed path prefixes and operations). OIDC attestation is selected `FOR UPDATE` and bound to policy, owner, repository, ref, base commit and unexpired token. A unique index on `attestation_id` prevents one attestation from backing multiple authorizations. Expanded pgTAP contract in `supabase/tests/platform_development_agent_execution_authorizations.test.sql`, commit `dd46dc1fc26d522cbeb85487bb5465682fa27353`, to check one-time attestation and exact policy scope. Tests have not run; no verified CI run. This does not yet verify policy/receipt cryptographic signatures in an Edge handler and does not add positive approval UI. No handler wiring or real authorization. Queue disabled, emergency pause true, worker off, DEVAGENT-001 blocked; no remote migration, deployment, Gemini or production changes.


### Second-level approval integration review — dedicated endpoint required

Re-inspected `owner_approval_handler.ts`, autonomy policy handler and policy/OIDC/authorization/handoff migrations. Existing `platform-owner-approval` only implements proposal approval (`issue`/`consume`) and reject/withdraw. `consume` verifies HMAC, owner subject, proposal hash, repository/branch/base SHA/path, expiry and nonce; its receipt explicitly keeps `executionAllowed:false` and `sideEffectsPerformed:false`. There is no positive execution approval Edge action and no call to `issue_platform_development_agent_execution_authorization`.

Static review confirms the stored policy shape matches SQL-enforced limits: one task/run, one file/task, 40 changed lines, one retry, fixed path prefixes and operations. `verifyStoredPolicy` verifies policy HMAC/hash in the Edge layer; SQL compares the provided snapshot exactly to stored `policy_payload`, locks policy `FOR SHARE` and attestation `FOR UPDATE`, and a unique index prevents attestation reuse. This is static review only, not runtime validation.

Do not extend `consume` into execution approval: its receipt lacks policy/attestation IDs and is not an execution capability. Implement a separate endpoint requiring owner bearer session, revalidating receipt against stored review/hash, verifying policy with `verifyStoredPolicy`, selecting an attestation for the same owner/policy/base commit, calculating authorization digest server-side, setting short expiry and calling only the service-role RPC. Return a non-reusable receipt; do not start a worker or claim a task. Add Deno negative tests for invalid session/non-owner, tampered or replayed receipt, stale/decided review, revoked/invalid policy signature, expired/wrong-commit attestation and RPC failure. Never accept client-supplied policy/scope/attestation identifiers without server-side verification.

No CI or local PostgreSQL test was run in this block; no PASS claim. No runtime change, real authorization, task unblock, worker/queue/Gemini activation, remote migration or production changes.


### Signed review-consumption receipt added

Updated `supabase/functions/_shared/owner_approval_handler.ts` in commit `db08a7b605d6da2e36b228f5b1cae5b6ef6e5877`: after a review approval nonce is successfully consumed, the handler now returns a receipt binding reviewId, approvalId, proposalSha256, diffSha256, repository, branch, baseSha, path, ownerSubject and consumedAt, with a server HMAC-SHA256 signature using `PLATFORM_APPROVAL_SIGNING_KEY` over the exact unsigned receipt JSON. The code explicitly states this signature proves review-approval consumption only; it is not an execution capability and `executionAllowed` remains false. Deno test expanded in commit `d1c9941e5506afd6cc59c622149ab444196d0fd1` to verify receipt shape and HMAC using a synthetic test key. Deno/CI has not run after these commits; do not claim validation. The signed receipt can be verified by a future dedicated second-approval endpoint, but positive execution authorization is not wired or issued. No worker/queue/Gemini, remote migration or production changes.


### CI diagnosis and local Supabase startup fix (31-Dec-2026)

Inspected run `52978720519` at commit `d1c9941e5506afd6cc59c622149ab444196d0fd1`. `static-checks` passed and `deployed-test-smoke` passed; authenticated Resend/preferences/Gemini tests were skipped due to missing credentials/conditions. `resend-postgres-isolated` failed before database tests: Supabase CLI warned `inbucket` is not a valid `-x` service name (valid list includes `mailpit`), then Docker could not bind port `54324` for the inbucket container. Local migrations, including `202612310005_platform_development_agent_execution_authorizations.sql`, were applied before container startup failed; no concurrency scripts or pgTAP tests ran.

Fixed `.github/workflows/autonomiq-checks.yml` to use `supabase start -x studio,edge-runtime,logflare,vector,mailpit` instead of `inbucket`, commit `b50f448c31480a47b1c3e943c70b7d422df4e017`. CI configuration only; no production change. Follow-up run pending. Do not claim PostgreSQL suite passed.


### CI #... — isolated PostgreSQL suites passed after Supabase startup fix (31-Dec-2026)

Run `52979526368`, exact checkout `b50f448c31480a47b1c3e943c70b7d422df4e017`, completed with `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` all SUCCESS. Logs confirm 20/20 Playwright tests passed; Stripe webhook, WhatsApp inbound, automation worker, AI usage and owner approval nonce concurrency scripts completed (nonce script reports replay/cross-owner and task/review/path eligibility protection, including a concurrent task-state change); both `supabase test db --local` and `supabase test db` returned PASS, each with 26 files and 531 tests. `platform_development_agent_execution_authorizations.test.sql` ran in both pgTAP suites. Remote authenticated tests and optional OIDC/Sigstore proofs were SKIPPED due to conditions/credentials and are not validated. `deployed-test-smoke` passed but its authenticated Resend/preferences/Gemini subtests were skipped. TEST deploy workflows for documentation commits remained skipped. Important: this run checked SHA `b50f448...`, before later signed receipt commits (`db08a7b...` and test `d1c9941...`); it does not validate those newer Edge Function changes. Next: run CI against current HEAD before considering signed receipt verified. No deployment or remote migration.


### Negative HMAC receipt tampering test

Expanded `supabase/functions/_shared/owner_approval_handler_test.ts` in commit `a559480fdb799b391033683b88d9e47170b7db35`: after verifying a valid receipt signature, the test changes the `path` while retaining the original signature and requires `crypto.subtle.verify` to reject the modified payload. Existing nonce replay and `executionAllowed=false` / `sideEffectsPerformed=false` assertions remain. This test still needs CI execution against current HEAD. No second-level approval endpoint was created; the signature proves review consumption only and is not execution permission. No deployment, remote migration, worker or Gemini activity.


### CI #... — signed HMAC receipt and tampering test validated

Run `52980533196` (`AUTONOMIQ branch checks`) completed with `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` SUCCESS for commit `a559480fdb799b391033683b88d9e47170b7db35`, containing the HMAC-signed receipt and negative tampering test. Logs confirm Playwright 20/20 PASS and pgTAP 26 files / 531 tests PASS; `platform_development_agent_execution_authorizations.test.sql` ran successfully. PostgreSQL concurrency scripts in the job also completed. External authenticated tests and optional OIDC/Sigstore proofs were SKIPPED due to missing conditions/credentials and are not validated. Smoke job PASS while authenticated Resend/preferences/Gemini subtests were SKIPPED. This run validates receipt HMAC code/test at SHA `a559480...`; later commits `23299a1...` and `055dd37...` only updated docs. No deployment or remote migration. Next: implement a dedicated second-approval endpoint with negative tests and actual receipt/policy/owner/attestation verification; no execution permission has been issued and no worker is active.


### Second-level execution approval endpoint — reviewed contract and schema blocker

Static review at HEAD `a8565d5841804a219bdcd2e24e13827bdd2a3e07`. Existing `platform-autonomy-policy` only accepts `status`, `revoke`, `verify`, `issue` and `attest`; it does not grant execution. Policies are HMAC-signed with `PLATFORM_AUTONOMY_POLICY_SIGNING_KEY`; `verifyStoredPolicy` checks shape, fixed limits, owner, expiry, hash and signature. OIDC is validated against audience/repository/owner/ref/workflow/event/runner and recorded through the replay RPC; attestation proves identity only and does not execute.

`issue_platform_development_agent_execution_authorization` requires service role and binds active owner, pending task, awaiting-owner-review review with no decision, repo/branch/base SHA, proposal hash, review record hash, allowed path, active policy, exact scope/policy payload, valid attestation for the same owner/policy/base commit, and expiry ≤10 minutes. There is no authorization-consumption or worker-claim RPC/endpoint yet; inserting this ledger row must not start a worker.

**Recommended dedicated endpoint contract**: exact `authorize_execution` action in a new Edge Function, disabled by default. Minimal request: only `consumptionReceipt` and `reason` (never trust client-supplied ownerId, policyId, attestationId, taskId, hashes, path, scope or expiry). Revalidate bearer and active platform_owner membership; verify receipt HMAC with `PLATFORM_APPROVAL_SIGNING_KEY` over canonical unsigned JSON; check receipt version/approvalVerified/approvalConsumed and ownerSubject against session; fetch review by reviewId and compare `record_sha256`, proposal hash, repository, branch, base SHA and path; require awaiting_owner_review and no decision; verify active policy using `verifyStoredPolicy`; find server-side attestation for same owner/policy/repo/ref/base commit and unexpired; compute authorization_sha256 server-side from canonical receipt/review hash/policy hash/attestation ID/owner/scope/expiry; set ≤10-minute expiry; call service-role-only RPC. Return a separate signed authorization receipt, keeping `executionAllowed:false` and `sideEffectsPerformed:false` until a distinct claim/runner gate exists. To prevent replay, the endpoint must atomically consume/register receipt/approval ID. **Schema blocker:** current authorization table has no `approval_id` or unique `receipt_sha256`, so it cannot enforce receipt replay/idempotency by itself. Add approval ID/receipt hash uniqueness or a dedicated receipt-consumption ledger before endpoint implementation. Add Deno and pgTAP tests for replay, cross-owner, tampering, stale review, revoked policy, expired/wrong-commit attestation, concurrent duplicate calls and RPC failure. No endpoint or real authorization implemented. No new CI in this block; no deployment, remote migration, worker, Gemini or production changes.


### Atomic one-time review receipt consumption ledger

Added `supabase/migrations/202612310006_platform_review_receipt_consumption_ledger.sql`, commit `e67b57447a4b40528c9af565402a042d4ed501b0`. It creates `platform_development_review_receipt_consumptions` with independent unique constraints for `approval_id` and `receipt_sha256`, bound owner/review/proposal hash, RLS enabled and all direct table access revoked including service_role. `consume_platform_development_review_receipt` is service-role-only, locks active `platform_owner` membership (`FOR SHARE`) and review (`FOR UPDATE`), requires `awaiting_owner_review`, matching proposal hash and no decision, then performs an atomic INSERT; duplicate/replay returns NULL on unique_violation. This consumes only a review-approval receipt: it does not grant execution, claim tasks or start a worker. Receipt consumption and future authorization issuance are separate transactions; if issuance fails after receipt consumption, fail-closed behavior requires a fresh approval. PgTAP contract expanded from 10 to 14 assertions in commit `cef2323ae4e29a3887c912bbd97eb642a36332f2` for table existence, RLS, no direct INSERT and RPC existence. CI/PostgreSQL have not run after these commits. Pending functional/concurrent replay tests with owner/review fixtures, dedicated endpoint integration and HMAC verification before RPC invocation. No remote migration, deployment, worker, Gemini or production changes.


### PostgreSQL concurrent replay test for signed review receipts

Expanded `scripts/test-platform-owner-approval-nonce-concurrency.sh` in commits `eb28c14915321e5ff30e4887885ec464a85e12de` and `8236e99c2f0242accf7d4bb1909f2f1fe61205ee`. The test adds a deliberate pause in the ledger INSERT and launches two PostgreSQL sessions against the same receipt hash and review: the first must return a UUID, the second NULL due to uniqueness, and exactly one row must remain. Not executed yet. Removed an incorrect SQL-level cross-owner expectation: the service-role RPC receives owner identity from the Edge endpoint and does not verify receipt HMAC; Edge must enforce receipt `ownerSubject` ↔ authenticated session before invoking RPC. This is a mandatory endpoint requirement and must not be attributed to the SQL ledger. Test does not execute worker or grant authorization. CI/PostgreSQL pending.


### CI diagnosis and receipt replay test fixes (31-Dec-2026)

Run `52983095297` failed at two specific points. `static-checks` found an accidental newline inside a `grep` expression in `scripts/test-platform-owner-approval-nonce-concurrency.sh` (`bash -n`, line 371); fixed in commit `e938bc59d22fe5841bbddf89d6cfe0a4f8135e32`. The PostgreSQL job applied local migrations and passed Stripe, WhatsApp, automation and AI-usage concurrency; the new receipt race failed because the preceding test left the synthetic review in `stale` state, so the RPC rejected it before reaching the deliberate pause trigger. Fixed by restoring the review to `awaiting_owner_review` before the independent receipt test in commit `35574333aef994ba377b5fee1506760f102e71df`. Cleanup was expanded for triggers/functions and dependent synthetic rows. Prior Deno tests finished 56/56 PASS. New CI pending; do not claim the receipt race passed. No deployment or remote migration.


### Additional receipt test shell syntax correction

Run `52983839890` failed before executing the PostgreSQL receipt test: the `RECEIPT_A` assignment still contained a newline inside the grep pattern, causing `unexpected EOF while looking for matching ')'` at line 377. Direct inspection of the GitHub file showed the previous replacement had not fixed the malformed line. Replaced the exact two lines in commit `dd14d0295fda93889fc2bdb215f2fa3458f05966`. Prior Deno job passed 56/56; PostgreSQL applied all local migrations but did not reach the script due to this syntax error. Concurrent receipt test remains unexecuted. Inspect the next CI run before proceeding.


### CI #52984684259 — concurrent receipt replay validated (31-Dec-2026)

Run `52984684259` completed with `static-checks`, `deployed-test-smoke` and `resend-postgres-isolated` SUCCESS. In the local PostgreSQL job, `scripts/test-platform-owner-approval-nonce-concurrency.sh` explicitly printed: `PASS: nonce replay/cross-owner and atomic task/review eligibility, plus one-time signed receipt replay/cross-owner race protection.` Receipt ledger migration applied successfully and concurrent receipt race passed. `supabase test db`: 26 files, 535 tests, Result PASS. Optional OIDC/Sigstore jobs were SKIPPED and are not validated by this run. Smoke job SUCCESS; no deployment. Branch HEAD when documenting: `5ac096aa956eb76008d021a8047a677c5ea7a8a1`. Next: dedicated Edge endpoint to verify bearer, membership, receipt HMAC and ownerSubject, load review/policy/attestation server-side and call one-time consumption RPC; it must not activate worker or perform side effects. No remote migrations or production changes.


### Dedicated second execution approval endpoint — initial implementation (31-Dec-2026)

HEAD before docs: `fd0c0f479fcbcb34910536f4a3d3132b4704d08a`. Added `supabase/functions/platform-second-execution-approval/index.ts` and `supabase/functions/_shared/second_execution_approval_handler.ts` (commits `e013745b18a935ec96a35fb1ec186ef8ec129159`, `1c34571a84ce66335f69e830dfb43935c6bbaed0`, `35ecf17d70dcc8e1f34619c47cad6bc710d99240`). Endpoint is disabled unless `PLATFORM_SECOND_EXECUTION_APPROVAL_ENABLED=true`; requires bearer and active platform_owner membership; accepts only `action`, `consumptionReceipt`, and `reason`; verifies receipt shape/HMAC/age/ownerSubject; re-reads review and decisions; validates signed policy through `verifyStoredPolicy`; requires a current OIDC attestation for the same owner/policy/base commit; computes receipt and authorization hashes server-side; atomically consumes the receipt via the ledger RPC and then requests positive authorization through the service-role-only RPC. Returns a separately HMAC-signed authorization expiring in five minutes while keeping `executionAllowed:false` and `sideEffectsPerformed:false`; no worker claim or execution exists.

Initial fail-closed tests added in `supabase/functions/_shared/second_execution_approval_handler_test.ts` (commits `76edcb3139aea2bd302a6e6225d1a0aee0209187`, `6693406d9913abd3e89f966b5ec1e56a101117a2`, `fd0c0f479fcbcb34910536f4a3d3132b4704d08a`): disabled flag, extra client claims, invalid signature and receipt bound to another owner. Not yet run by CI; do not claim compilation/tests PASS until results are available. Known limitation: receipt consumption and authorization issuance are two RPC transactions; if issuance fails after consumption, fail-closed behavior requires a fresh approval. Before enabling endpoint, review/test record_payload hash, positive signed end-to-end fixtures, RPC failure, endpoint-level concurrent replay and all error paths. Flag remains off, no new secrets, no deployment, no remote migration, worker off and production untouched.


### CI explicitly includes the new second approval endpoint

Found that `AUTONOMIQ branch checks` did not include the new endpoint files in its explicit `deno check`/`deno test` lists; therefore CI #52991668336 (static-checks SUCCESS and Deno 56/56 PASS) did not validate the new handler. Fixed `.github/workflows/autonomiq-checks.yml` in commit `7498c6fdaafcd1718c76ce322ccd8a4492cf5705`, adding handler, entrypoint and test to type-check, and the test to Edge Function security unit tests. New run pending. Do not claim endpoint validation until this run confirms type-check and tests. Endpoint remains disabled-by-default; no deployment.


### Final CI adjustment to actually execute endpoint tests

The first workflow update `7498c6f...` added the endpoint test file to `deno check` but not to the explicit `deno test` file list. Run `52992157820` confirmed type-check SUCCESS and the existing suite 56/56 PASS, but the new test had not run. Fixed the `deno test` command in `.github/workflows/autonomiq-checks.yml`, commit `e2c77727fbdf851e739a9284491aa06abc8791f0`, explicitly adding `second_execution_approval_handler_test.ts`. New CI pending. Do not claim the new tests PASS until their output is explicitly observed.


### Additional hardening: canonical review revalidation before second approval

Review found that the endpoint checked review columns but did not recompute the full `record_payload` hash. It now reuses `validateStoredReview` from the owner approval handler, exported in commit `3a39fb133522876f6da8f5ce3f364617c1f559d5`; the endpoint also selects `record_payload` and requires full canonical validation before policy/attestation/RPC checks (commit `edeeb175b7dc0a36b3d007ec08aa9a886480e654`). Added a test that signs a valid receipt but supplies an incomplete/tampered review record and requires rejection before policy lookup or RPC invocation (commit `07fd29e9dc14952346230cfaeda9be9254662a5b`). New CI pending; do not mark validated until tests and PostgreSQL finish. Endpoint remains disabled-by-default.


### CI #52993170312 — second approval endpoint, checks and PostgreSQL PASS (31-Dec-2026)

Run `52993170312` completed `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` with SUCCESS. Static logs: endpoint and entrypoint `deno check` SUCCESS; Edge Function security unit tests `61 passed | 0 failed`, including endpoint tests for disabled-by-default, extra client claims, invalid signature, foreign ownerSubject and tampered canonical review validation. PostgreSQL job: nonce/receipt script explicitly printed concurrent replay PASS; `supabase test db` 26 files / 535 tests PASS. Smoke PASS; authenticated Resend/preferences/Gemini tests SKIPPED. Optional OIDC/Sigstore jobs SKIPPED. No deployments; TEST deploy jobs skipped. Endpoint remains disabled and has no positive end-to-end authorization issuance test; expand before any enablement. No remote migration, worker or production changes.


### Atomicity between receipt consumption and authorization issuance (31-Dec-2026)

Removed the failure window between two independent RPC calls. New migration `202612310007_atomic_receipt_and_execution_authorization.sql` defines service_role-only `consume_receipt_and_issue_execution_authorization`. It calls the consumption ledger and authorization issuer inside a PL/pgSQL subtransaction; if issuance returns null, it raises P0001 and the exception handler rolls back the entire block, including receipt consumption. The endpoint now makes one combined RPC (`ee99c86c8abdcbbdc4e1aa63ca4961befee0ce7d`); migration `041256e23d64522f16d9733044d5630069129a84`. Added SQL contract assertions in `tests/platform-owner-approval-migration-contract.spec.cjs` (`a2ab34072e27d220e52bc24aa7e8b790ee6dd3db`). CI pending: this migration has not yet been applied or tested in local Supabase. Do not mark PASS until workflow confirms migration and contract test. Endpoint remains disabled and worker off.


### Atomicity contract regex correction (31-Dec-2026)

The first CI for the atomic migration (`52995138022`) found an over-escaped regular expression in the new JS contract test, not a SQL failure. `deno check`/Edge security suite passed 61/61 before the contract step; PostgreSQL local job was still running when inspected. Fixed the regexes using exact JS regex literals in commit `d663405e0702abfcb0d741d0994d19e58de0f9ba`. Await new CI for migration + contract + full PostgreSQL validation; do not mark PASS yet.


### Second atomic contract adjustment (31-Dec-2026)

Second CI (`52995536835`) found the contract regex expected a space after the comma in `coalesce(auth.role(),'')` and spaces in grants, while SQL uses compact formatting. Migration did not fail; the static contract failed on formatting. Replaced those checks with literal `includes` assertions in commit `e5eb6d1e96347df23d465d0623b0baef2c49f4d7`. Local PostgreSQL job was still running when inspected; final result pending. New CI pending.


### CI #52996035769 — atomic migration applied to local Supabase (31-Dec-2026)

Run `52996035769` completed `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` SUCCESS. Corrected SQL contract passed. PostgreSQL logs confirm migrations `202612310005`, `202612310006` and `202612310007_atomic_receipt_and_execution_authorization.sql` applied; nonce/receipt concurrency script PASS; pgTAP suite 26 files / 535 tests PASS. Edge Function tests 61/61 PASS (in prior code run `52993170312`; this run's static-checks also SUCCESS). Smoke PASS; authenticated Resend/Gemini SKIPPED; optional OIDC/Sigstore SKIPPED; TEST deploys skipped. Important: CI confirms local migration application and static contract, but there is still NO direct PostgreSQL test forcing authorization issuance failure after receipt insert and verifying ledger rollback, nor a positive endpoint end-to-end authorization issuance test. Do not enable endpoint/worker; no remote migration.


### Real PostgreSQL rollback test for authorization issuance failure

Expanded `scripts/test-platform-owner-approval-nonce-concurrency.sh` in commit `d47953007e225f649c4ecbbd0828b59f1089c0b0`. The test creates a consumable receipt for a valid owner/review, then forces `issue_platform_development_agent_execution_authorization` to fail using a nonexistent task_id. It invokes the combined RPC as `service_role` and requires NULL plus zero ledger rows for the approval_id/receipt_sha256, proving in real PostgreSQL that the PL/pgSQL block rolls back the preceding insert. CI execution is pending; do not claim PASS until the explicit log `PASS: authorization issuance failure rolls back the preceding receipt consumption.` is observed. Disposable local Supabase only. No production, deployment or enablement.


### CI #52997135031 — atomic rollback proven in real PostgreSQL (31-Dec-2026)

Run `52997135031` completed `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` SUCCESS. Explicit script log: `PASS: authorization issuance failure rolls back the preceding receipt consumption.` The test forced a real issuer RPC failure using a nonexistent task and verified that the combined RPC returned NULL and left zero receipt-ledger rows; this was not merely a static assertion. Nonce/review/task/receipt replay and race checks also PASS. Static checks SUCCESS; Edge Function tests/type-check SUCCESS; smoke SUCCESS. Full PostgreSQL job SUCCESS. Authenticated Resend/Gemini tests and optional OIDC/Sigstore remained SKIPPED. TEST deploy jobs skipped. Still pending: positive full endpoint-to-issued-authorization flow with valid receipt, policy, attestation and cryptographic fixtures. Endpoint remains disabled-by-default; no worker, deployment or remote migration.


### Positive PostgreSQL execution authorization path test (31-Dec-2026)

Expanded `scripts/test-platform-owner-approval-nonce-concurrency.sh` with a positive integration test (commit `1b9d22fff37a90295747e8f3a3e2c6a70dac305e`, generated attestation ID resolution fix `474825b234fbdecf509692fd62e3962701b96b19`). In disposable local Supabase it creates a bounded policy for the synthetic owner and exact commit, records a synthetic OIDC attestation satisfying ledger constraints, resolves its generated UUID, then calls the combined RPC with valid receipt/review/task/policy/attestation fixtures. It requires an authorization UUID and exactly one receipt-consumption row plus one active authorization. Cleanup removes authorization, policy/attestation, receipt, review/task and synthetic users. This covers the positive SQL/RPC path, NOT the full HTTP endpoint or real OIDC/HMAC cryptographic verification; keep these layers distinct. CI pending; do not claim PASS until explicit log. Local/CI only, worker off and endpoint disabled-by-default.


### CI diagnosis for positive path: synthetic OIDC identifiers (31-Dec-2026)

First run `53003537531` passed static checks and rollback test, but the new positive test failed while recording the attestation (`record_platform_autonomy_runner_attestation` returned false). This is not a production bug and the positive test is not PASS. To rule out collision with fixed `jti`/`run_id`, changed them to per-run synthetic identifiers (`date +%s`) in commit `73bcc8be046938465e1a4b2cd9bb80acdd52fc92`. New CI pending; if it fails again, add explicit diagnostics for policy/attestation preconditions and fix only the demonstrated cause.


### Additional positive attestation diagnostics (31-Dec-2026)

Second run (`53004055254`) reproduced attestation rejection despite unique identifiers, ruling out a simple collision. Added output of persisted policy fields (owner, status, expiry, commit and bounds) before the RPC, commit `ce38e676fa8c1127af2b5becbd554683b8b2c1c9`. Rollback test still passes; static checks also pass. Positive path remains FAIL/pending until the exact precondition is identified and CI passes.


### CI #53004594947 — infrastructure blocked before positive test

Correction to the previous record: run `53004594947` did NOT execute the nonce/receipt script. `resend-postgres-isolated` failed while starting local Supabase because Docker could not bind `0.0.0.0:54322` (`address already in use`). Therefore this run produced no policy/attestation diagnostics; positive path remains unvalidated. Static checks and smoke did pass. Do not change the test based on this infrastructure failure; first obtain a clean local Supabase startup. No deploys; endpoint disabled and worker off.


### Positive attestation root cause identified and fixed (31-Dec-2026)

The positive test failed because of a test-script bug, not the attestation RPC: the boolean result of `issue_platform_autonomy_policy` was assigned to `POSITIVE_POLICY`, overwriting the `AUP-...` policy ID with `t`; the next call therefore sent `t` as policy_id and the ledger correctly rejected it. Split the variables into `POSITIVE_POLICY_ID` and `POSITIVE_POLICY_RESULT`, and fixed the diagnostic message. Commits `ff06c33b020c9612de2924280868614c084e1ec1` and `a5f4b074fb0550b79184115dca1d74d77fe82480`. This is a statically identified correction, NOT yet CI-validated. Positive test remains pending until it runs against local Supabase. Its attestation is a synthetic SQL claims fixture, not a substitute for cryptographic OIDC/HMAC validation of the HTTP endpoint.


### CI #53005880334 — policy/attestation valid; final issuance still fails

The variable fix resolved the first failure: CI shows the persisted policy active with exact owner, commit and bounds; `record_platform_autonomy_runner_attestation` returns true (the script passes that stage). Remaining failure is in `consume_receipt_and_issue_execution_authorization`: it returns NULL and leaves no rows (`0|0`). Rollback remains PASS; static checks and smoke PASS; PostgreSQL job fails only at positive-path test. Added explicit task/review/policy/attestation precondition diagnostics before the RPC in commit `2450151d47e8713823f158848abd8c53be051cbd`. Next CI should identify the failing precondition. Do not change SQL logic until cause is identified. No enablement or deployment.


### Preconditions diagnostic: JSON query correction (31-Dec-2026)

CI `53006689306` restarted local Supabase and passed rollback; the test failed before calling the positive RPC because the diagnostic query compared JSONB against an incorrectly escaped literal (`invalid input syntax for type json`). This is not an authorization failure. Replaced the comparison with `->>0/1/2` JSONB array-element checks in commit `931485482f3461ef1f886b6df2446d9e184f2801`. Next CI can reach the precondition checks and actual RPC. Keep status pending until results.


### Positive authorization diagnostic: allowed_paths precision (31-Dec-2026)

CI `53007293250` passed static checks, smoke and rollback, and recorded valid policy/attestation. Diagnostic showed `task_ok=false`, but review found the diagnostic compared the full path to `tests/` by equality rather than prefix; therefore that indicator was incorrect and does NOT prove a task failure. Fixed it to use the same prefix semantics as the RPC in commit `7a0d9030134288e31b4ffc2464fcc9ee086dbd4e`. Positive RPC still returned NULL; next run with corrected diagnostics is required to isolate the actual condition. Do not change SQL yet.


### Persistent task_ok=false — expanded fixture diagnostics (31-Dec-2026)

CI `53007795506` still reports `task_ok=false` with prefix matching; review/policy/attestation are true. Positive authorization still returns NULL. Added output of actual task values (`task_id`, status, repo, branch, allowed_paths and prefix evaluation) in commit `aa94612de852383e9ef2d931dc1e15bc10f40a3a`. This evidence will distinguish bad fixture persistence from an authorization-function failure. Do not change SQL until those values are observed. Static checks and smoke PASS; PostgreSQL job fails only at this positive test.


### Positive authorization root cause: task fixture remained blocked (31-Dec-2026)

CI `53008345039` identified the exact cause: the synthetic task remained `blocked` after the earlier test that rejects consumption for blocked tasks. The test did not restore it to `pending` before the positive path; diagnostics showed `DEVAGENT-NONCE-RACE-001|blocked|...|{tests/}|t`. Policy, review and attestation were valid; SQL rejection was correct and fail-closed. Added an explicit task reset to `pending` immediately before the positive path in commit `b80b737557984a3cb663c1ea41673b203b04f51f`. Next CI must confirm the positive path creates exactly one authorization. No production SQL changed. Static checks/smoke PASS; PostgreSQL script remains FAIL until rerun.


### CI #53008817872 — positive path and atomic rollback passed (31-Dec-2026)

Run `53008817872` completed `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke` SUCCESS. Explicit PostgreSQL logs: `PASS: authorization issuance failure rolls back the preceding receipt consumption.` and `PASS: valid owner receipt + active policy + matching runner attestation issue exactly one execution authorization.` Preconditions diagnostic `t|t|t|t`; synthetic task was `pending` with `tests/` prefix. Positive path inserted exactly one receipt-consumption row and one active authorization. Nonce/replay/cross-owner and nonce/review/task/receipt races also PASS; full PostgreSQL job SUCCESS. Static checks SUCCESS; TEST smoke SUCCESS; authenticated Resend/Gemini and optional OIDC/Sigstore SKIPPED. Deploy workflows skipped. This proves SQL/RPC path with synthetic OIDC claims, NOT real cryptographic OIDC token/HMAC verification in HTTP endpoint or worker claim/execution. Endpoint remains disabled-by-default and worker off. Production unchanged.


### Next phase audit: worker task claim (31-Dec-2026)

Reviewed migrations `202612310004_platform_development_agent_handoff_ledger.sql` and `202612310005_platform_development_agent_execution_authorizations.sql`, pgTAP tests and reusable workflow `autonomiq-development-agent.yml`. Handoff ledger has private control/session/event tables, a unique single-active-session index and append-only events, but the migration explicitly states that the session creation/claim RPC is not implemented yet. Global control initializes as `queue_enabled=false`, `emergency_paused=true`, `max_active_sessions=1`; RLS and direct privileges are revoked. Positive authorization only issues an authorization; it does not claim or start a worker. Next engineering block: design a service_role-only claim RPC bound to active authorization, owner membership, current task/review/policy/attestation, enabled global control, one-time nonce, one active session and append-only event; add concurrency, expiry, revocation, replay and emergency-pause tests. Implementation must preserve closed-by-default gate and must not enable, deploy or execute the real worker. No runtime was changed and worker was not activated during this audit.


### Authorization-to-worker-session boundary audit (31-Dec-2026)

Reviewed `202612310004_platform_development_agent_handoff_ledger.sql`, `202612310005_platform_development_agent_execution_authorizations.sql`, `202612310007_atomic_receipt_and_execution_authorization.sql`, `runner_bootstrap.cjs`, reusable OIDC/Sigstore workflow and SQL contracts. The handoff foundation already exists (do not describe it as absent): global control defaults to `queue_enabled=false`, `emergency_paused=true`, `max_active_sessions=1`; private session and append-only event tables have RLS and direct grants revoked. Execution authorization ledger is separate; positive SQL path and rollback passed CI #53008817872. Runner bootstrap remains strictly read-only with `executionAllowed=false`, `modelCallsAllowed=false`, one logical worker and zero model calls. OIDC/Sigstore identity workflow is opt-in; optional OIDC/Sigstore jobs in regular CI #53008817872 were skipped. Current gap: no atomic session claim/start/heartbeat/revoke RPC, Edge coordinator or worker runtime exists. Thus there is no implemented path from authorization to an executable session; this is an intentional fail-closed boundary, not a positive-test failure. Updated `docs/DEVELOPMENT_AGENT_HANDOFF_CONTRACT.md` to reflect partial status (commit `9756bc83137f699b82e891f7bb748026a3ab5e84`). Next block: design and implement atomic claim/revoke RPC with global pause, active authorization, eligible task/review, deterministic lock order, separate handoff nonce and local concurrency tests. Do not enable queue, invoke Gemini, deploy or touch production.


### Handoff schema gaps found before atomic claim (31-Dec-2026)

Review of `platform_development_agent_handoff_sessions` identified three decisions required before adding a claim RPC: (1) session has no `authorization_id` FK linking it to the exact consumed authorization; (2) `nonce_sha256` is stored on the session but no separate handoff nonce issuance/consumption ledger or RPC exists (never reuse approval nonce or receipt); (3) `one_session_per_task` index includes `completed`, preventing any second execution of a completed task. Keep one successful execution per task unless retry policy is explicitly decided; if retries are needed, model attempt ID and signed limits rather than casually weakening uniqueness. Do not grant direct table access as a shortcut. Added these gaps to `docs/DEVELOPMENT_AGENT_HANDOFF_CONTRACT.md` (commit `93ad52213c31dc426bf06143c92e8c39d8a46a91`). Next design block: authorization linkage, handoff nonce and attempt semantics before any RPC. System remains fail-closed, no worker or model calls.


### Lock-order audit: receipt consumption (01-Jan-2027)

While preparing session claim, found a real lock-order inconsistency: `consume_platform_development_review_receipt` locked review first, then nested `issue_platform_development_agent_execution_authorization` locked task and review. The decision RPC uses membership -> task -> review. Keeping review -> task in the receipt path could deadlock against concurrent decision/task-state operations. Fixed `supabase/migrations/202612310006_platform_review_receipt_consumption_ledger.sql`: read `task_id` without a lock, lock task, require `pending` + fixed repo/branch, then lock the matching review. Added static contract in `tests/platform-owner-approval-migration-contract.spec.cjs` requiring task-before-review and blocked-task rejection. Code/test commits: `6b9e877cc5612bc1c011298d87c97bd2c3a0751f`, `6bb51ed2cd73d71848ac767c2eac5c3e10f14f4e`. No subsequent CI yet, so correction remains unverified. No remote migration or production change.


### CI 01-Jan-2027: contract and fixture failures corrected

Run `53137670390` exposed that the new static contract compared the first `FROM platform_development_proposal_reviews` occurrence (the preliminary task_id lookup) instead of comparing the effective `SELECT ... FOR UPDATE` lock statements; corrected to compare actual locked-row queries in commit `c56b02c78d1d8082993a3d782ff8aedc353f0522`. PostgreSQL job also failed because the prior test leaves the synthetic task `blocked`, while the new receipt consumer correctly requires `pending`; fixture now restores `pending` before the independent receipt replay test, commit `c33754f506365979c3c48a546591e1a6b6b3ed1b`. Local migrations applied successfully and TEST smoke passed; no deployment (email workflow skipped). Next CI must validate both corrections. No further SQL change until results.


### CI #53138275044 — task/review lock order and concurrent receipt validated (01-Jan-2027)

Run `53138275044` completed `static-checks`, `deployed-test-smoke` and `resend-postgres-isolated` SUCCESS. Migration contract passed with effective task -> review lock order; concurrent receipt PostgreSQL test and the full 26-file/535-test SQL suite completed `Result: PASS`. All migrations were applied only to ephemeral local Supabase. Optional OIDC/Sigstore jobs were skipped and email-to-TEST workflow was skipped; no deployment occurred. The fix removes the review->task path that could conflict with task->review and deadlock. Remaining unimplemented work: session FK to authorization_id, separate handoff nonce ledger, and atomic claim/start/heartbeat/revoke RPC with global pause and max concurrency 1. Do not enable worker or model.


### Atomic handoff session lifecycle implementation (01-Jan-2027)

Added `supabase/migrations/202701010001_atomic_development_agent_handoff_sessions.sql` on the feature branch. Adds mandatory `authorization_id` FK to the exact authorization, unique index per authorization and `heartbeat_at`. Service-role-only RPCs: `claim_platform_development_agent_session` (validates owner, global gate, task/review, policy, attestation and authorization; creates session and random 256-bit nonce, stores only SHA-256), `start...`, `heartbeat...`, `revoke...` and `emergency_stop...`. Shared validator rechecks owner/task/review/policy/attestation/authorization/nonce/gate under deterministic lock order; start is one-way claimed->running; heartbeat has a 2-minute window and 30-minute hard cap; emergency stop disables queue, enables pause and revokes active sessions. Expanded pgTAP to 29 assertions and isolated PostgreSQL script to claim, start, reject replay, heartbeat and emergency stop. Added static contracts. Commits: migration `89c6db54b67344fdec164efb0d90a065562bb1bc`, lock-order fix `d006323c51d35d7e99b806757cfbd99dd028168e`, emergency stop `254c22bc49f4d84f7d02632db16628930ec58d35`, revalidation `471ca67c002672a1eb452dd68c98cc3771ab68e6`, review binding `b203b2df6831a6bf1435b3b70d0d8804b557e406`, pgTAP `c739f53ff528fa9fa07584948857a71e5851bd9b` + `c5e5f6ed2bded91c408c1e1070cbb6189ffa3b03`, contract `ecddb3f94910f83326ebd176a9220303a8fc6954` + `ba399574addac6e56e5f1098e6e804227773f4c3` + correction `c53b2dd677297af00bec71886b34a58e29b6fe0e`, PostgreSQL integration `862e46e067db6fc00802817405aebc7fe7966fa1`. Status: IMPLEMENTED ON BRANCH, CI PENDING. Do not run remote migrations, enable the gate in persistent environments, start worker or Gemini. Temporary queue enablement in test script is confined to ephemeral local Supabase and test cleanup.


### Corrección de generación del nonce de handoff (01-01-2027)

La ejecución CI `53167962478` detectó que el entorno PostgreSQL aislado no expone `gen_random_bytes(integer)` con el `search_path` de la RPC. Se sustituyó por dos UUID generados mediante `gen_random_uuid()` (64 caracteres hexadecimales en total) y el hash se calcula con `sha256(convert_to(...,'UTF8'))`, evitando depender de funciones de pgcrypto no visibles en ese contexto. Commit de corrección: `e9d374029d48e56de9dbd032490cb2241c64a68e`. Nueva ejecución `53194766221` quedó en estado `queued` al documentar este cambio; por tanto la corrección está implementada, pero todavía NO verificada por CI. No se aplicó migración remota, no hubo despliegue y el worker sigue desactivado.


### Resultado de validación posterior a la corrección del nonce (01-01-2027)

CI run `53195301274` terminó con `static-checks=FAILURE`, `resend-postgres-isolated=FAILURE`, `deployed-test-smoke=SUCCESS`; los dos jobs OIDC/Sigstore opcionales fueron skipped. El job estático señala aún la aserción de nonce en `tests/platform-owner-approval-migration-contract.spec.cjs` (línea 163), aunque el contenido actual de la rama contiene `gen_random_uuid()` + `sha256(convert_to(...))`; requiere reconciliar exactamente el checkout/log y la aserción antes de marcarlo verde. El job PostgreSQL falla además en `platform_autonomy_runner_attestations.test.sql` (tests 10,11,21,23,24,25,27) y `platform_development_proposal_reviews.test.sql` (test 11). No se atribuyen todavía a esta migración ni se corrigen a ciegas: falta inspeccionar sus causas. La corrección crypto está en commit `e9d374029d48e56de9dbd032490cb2241c64a68e`; contrato actualizado en `b94569d0c49434b350d0c8ee5e58a81dc22ebf0c`. Estado global: NO PASS. No deploy ni migración remota; worker permanece apagado.


### Ajustes de tests y contrato tras CI (01-01-2027)

Revisión de logs de `53195301274` y `53199201175`: el test PostgreSQL de handoff `platform_development_agent_handoff_ledger.test.sql` pasó íntegro (29 assertions); el smoke TEST también pasó. Se corrigió el contrato estático: el helper `read()` normaliza el SQL a minúsculas, por lo que la aserción debe buscar `utf8` en minúsculas. Commit `795ce56432032dc604070f66f9e1bc1fae328d6e`. Se aislaron dos assertions de recuento para filtrar por los IDs/owner sintéticos de cada test y no contar datos ajenos: commits `f8b1af6ce266837011c48aa6f014a68ae176a335` y `67dc77a2b4cc98c631b62be54fe4acb3cfd6004a`. Run `53199545072` está en curso sobre el contrato corregido; static-checks y PostgreSQL local todavía en ejecución. En la ejecución previa, el test de policy issuance y los tests derivados de attestation fallaron (10,11,21,23-25,27); causa raíz aún no confirmada, no se ha cambiado la lógica de policy a ciegas. El recuento global de reviews también estaba contaminado y se ha acotado al `REV-DB-001`. Estado: no declarar CI verde hasta revisar run `53199545072`.


### Última ejecución CI del ciclo handoff (01-01-2027)

Run `53199545072` sobre commit `795ce56432032dc604070f66f9e1bc1fae328d6e`: `static-checks=SUCCESS` (incluye 61 tests Deno y contrato estático corregido); `deployed-test-smoke=SUCCESS`; `resend-postgres-isolated=FAILURE`. En PostgreSQL, la suite nueva `platform_development_agent_handoff_ledger.test.sql` y la suite de autorizaciones pasaron; la suite de reviews también dejó de fallar tras limitar el recuento al review sintético. Sigue fallando `platform_autonomy_runner_attestations.test.sql`: la emisión de policy devuelve false (test 10), por lo que caen en cascada attestation y OIDC ingestion (tests 11,12,21,23-25,27). Se ha aislado el origen en la precondición de `issue_platform_autonomy_policy` / fixture de policy, pero aún no se ha identificado cuál de sus predicados rechaza el payload; no se cambia a ciegas. El worker permanece apagado, queue cerrada por defecto, sin deploy ni migraciones remotas. CI global NO PASS.


## Continuidad técnica — 2027-01-02

- La emisión de política y las attestations siguen sin validación completa: el CI anterior #53315921541 falló por sintaxis del bloque SQL de diagnóstico añadido al test PostgreSQL, no por una causa ya identificada en la RPC.
- Corrección del test registrada en `b23f06f91dceb18f5e6831a9dc5a9e74635de9f4`. El contenido se verificó en la rama, pero la búsqueda de runs para ese commit no devolvió el workflow principal. Requiere ejecución verificable antes de cerrar el defecto.
- Se actualizó el documento maestro con esta situación. No se modificó `main`, no se desplegó el agente ni se activó ejecución remota.
- Mantener la cola, scheduler, writer y workers apagados. El trabajo siguiente es conseguir CI verde y resolver la causa real de la emisión de política; después se implementará el coordinador autónomo operativo.


### Continuidad — corrección del test PostgreSQL (2027-01-02)

El CI #53317042632, sobre `b23f06f91dceb18f5e6831a9dc5a9e74635de9f4`, falló en el test de attestations porque una consulta diagnóstica intentaba leer `auth.users` bajo `service_role` y recibió `permission denied for table users`. Se eliminó solo esa lectura de diagnóstico (sin conceder permisos ni cambiar la RPC) y se saneó el archivo retirando los fragmentos duplicados que seguían después del primer `rollback;`. Commit `f41bcca250a5fb9ddac81f6e697e57db56911ebb`. Archivo releído: 253 líneas y cierre único. CI del commit nuevo pendiente; mantener cola, scheduler, writer y workers apagados hasta validar.
