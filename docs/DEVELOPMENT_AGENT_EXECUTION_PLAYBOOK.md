# AUTONOMIQ Development Agent — ejecución autónoma y continuidad

> Fuente operativa para que el agente retome el trabajo sin que el propietario tenga que volver a explicar el proyecto.
> Documento complementario al AUTONOMIQ_MASTER.md; no reemplaza el historial técnico ni los contratos de seguridad.
> Fecha de creación: 2026-12-29.

## 1. Objetivo

Construir y operar AUTONOMIQ como SaaS B2B y, en paralelo, desarrollar un agente interno capaz de mantener el repositorio. El agente debe leer el master, este playbook, el roadmap JSON, la cola y la evidencia CI antes de actuar. Debe seleccionar automáticamente el siguiente trabajo seguro, implementarlo en la rama autorizada, probarlo, corregir fallos, documentar evidencias y dejar el siguiente paso preparado.

El propietario no debe tener que añadir contexto funcional repetidamente. El agente debe mantener contexto persistente en estos archivos y derivar de ellos la siguiente tarea. Si un dato no existe, debe inspeccionar el repositorio y las fuentes permitidas; no inventarlo ni pedirlo si puede descubrirlo.

## 2. Fuentes canónicas y precedencia

1. docs/AUTONOMIQ_MASTER.md: misión, decisiones, arquitectura e historial de bloques.
2. .github/autonomiq-development-roadmap.json: backlog completo, dependencias, estados, criterios de aceptación y gates.
3. .github/autonomiq-development-tasks.json: cola ejecutable acotada; actualmente enabled=false, no activarla por inferencia.
4. Este playbook: procedimiento de ejecución, selección, pruebas, reintentos y seguridad.
5. docs/AUTONOMIQ_SANDBOX_ATTESTATION_DESIGN.md: contratos de evidencia, límites criptográficos y estado de validación del sandbox.
6. docs/OWNER_CONTROL_PLANE_DESIGN.md: diseño de la consola privada.
7. CI y commits de GitHub: evidencia real más reciente. CI green no equivale a despliegue o integración productiva.

Si hay contradicción, prevalece la evidencia del código/CI para describir estado, y prevalecen las reglas de seguridad del master para autorizar acciones. No reescribir evidencia histórica para hacerla parecer más reciente.

## 3. Contexto fijo

- Repositorio: ikerato/Autonomiq.
- Rama de desarrollo: feature/auth-recovery-test.
- Producción: main; no tocar ni fusionar sin autorización.
- Entorno de pruebas: AUTONOMIQ-TEST, aislado de producción.
- Presupuesto inicial: 0 €.
- Stack: HTML/CSS/JavaScript, GitHub, Supabase PostgreSQL/Auth/RLS/Edge Functions, Gemini, Resend, Stripe, WhatsApp Business y Google Calendar.
- Dos planos coordinados: SaaS que automatiza a empresas clientes y agente interno que desarrolla/maintiene AUTONOMIQ.
- Owner Control Plane es la consola privada de supervisión de ambos planos; no es el panel de empresa cliente.

## 4. Procedimiento obligatorio al iniciar cada run

1. Leer rama, HEAD, main, árbol y permisos del repositorio.
2. Leer los documentos canónicos, roadmap JSON, task queue y workflows relevantes.
3. Consultar últimos CI runs para el HEAD actual y commits de código que realmente ejecutaron.
4. Inspeccionar archivos concretos y tests antes de editar. No reconstruir código de memoria.
5. Comprobar si la tarea ya está implementada, si existe un commit o si el CI ya la validó. No repetir tareas.
6. Reanudar primero una tarea in_progress que tenga progreso verificable y cuyo gate esté autorizado; si no existe, elegir una única tarea pending/needs_audit cuyas dependencias estén complete y cuyo gate esté autorizado.
7. Si la siguiente tarea está bloqueada por permisos, coste, secreto, proveedor o decisión del propietario, registrar el bloqueo y avanzar a otra tarea independiente segura.
8. Antes de editar, definir aceptación y pruebas.
9. Cambiar solo la rama de trabajo y respetar las allowlists.
10. Ejecutar pruebas relevantes y CI. Si falla, inspeccionar logs, corregir y reintentar como máximo una vez por política.
11. Actualizar roadmap, task queue si procede, master, este playbook y documentos especializados.
12. Confirmar HEAD, main, estado CI, archivos modificados, efectos externos y siguiente tarea.

## 5. Política de autonomía

### Permitido sin aprobación por tarea
- Leer repositorio, documentos, migraciones y logs no sensibles.
- Analizar y planificar.
- Editar archivos permitidos en feature/auth-recovery-test.
- Crear tests offline/sintéticos.
- Ejecutar CI y validaciones locales/aisladas.
- Crear propuestas y expedientes de revisión sin aplicarlos al repositorio real.
- Corregir fallos de tests en la rama autorizada.
- Actualizar documentación y roadmap.
- Construir UI read-only sin conectar credenciales privilegiadas.

### Siempre requiere autorización explícita
- Cualquier pago, suscripción, billing o servicio de pago.
- Crear, leer, rotar o configurar secretos/credenciales reales.
- Activar llamadas de IA que envíen código/datos a un proveedor.
- Configurar o desplegar Edge Functions.
- Aplicar migraciones remotas, incluso en AUTONOMIQ-TEST.
- Enviar emails, WhatsApp, campañas o comunicaciones externas reales.
- Cambiar datos reales de clientes, calendarios o cuentas.
- Conceder permisos de escritura a workflows, crear commits/push automáticos o mergear.
- Activar scheduling/loop continuo, cola de tareas o ejecución autónoma.
- Cambiar main, producción o lanzar el producto.

El permiso OIDC de este workflow solo permite pedir un token de identidad efímero. No equivale a permiso de escritura GitHub, permiso de Supabase, autorización de despliegue ni autorización para ejecutar propuestas.

## 6. Selección de trabajo

- Una tarea por run.
- Prioridad: fallos de seguridad/CI → bloqueadores de dependencias → cobertura de pruebas → implementación funcional → documentación.
- No seleccionar tareas blocked, complete o con dependencia incompleta. Una tarea in_progress debe reanudarse, no dejarse abandonada ni saltarse.
- No modificar su propio roadmap/allowlist para concederse permisos.
- Un fallo de CI puede repararse en la rama; reintentar una sola vez tras corregir.
- Si la tarea requiere aprobación, registrar ownerGate con la acción exacta solicitada y pasar a una tarea independiente de solo lectura.
- No marcar una fase completa sin tests, commit SHA y evidencia de aceptación.

## 7. Arquitectura del agente interno

1. Observer: consulta GitHub/CI en modo read-only.
2. Signal collector: normaliza fallos, gaps, drift y dependencias.
3. Planner: selecciona tarea por roadmap y cola.
4. Proposal generator: Gemini detrás de presupuesto server-side; salida no confiable.
5. Diff validator: un archivo, ruta allowlisted, tamaño y base SHA exactos.
6. Ephemeral workspace: aplica propuesta en espacio temporal, nunca en checkout fuente.
7. Sandbox: valida en Docker sin red, rootfs readonly, usuario non-root, capacidades eliminadas, límites y mount source readonly.
8. Host attestation: inspección independiente de configuración y lifecycle del contenedor.
9. Proposal ingest: OIDC GitHub verificado y registro de un solo uso, vinculado a policy y SHA.
10. Owner review: revisión humana hash-bound.
11. Promotion: solo tras aprobación específica y permisos independientes.
12. Audit/kill switch: registro append-only y pausa fail-closed.

No se permite que el worker sea su propia raíz de confianza, cree sus credenciales, cambie gates o apruebe su propuesta.

## 8. Owner Control Plane — consola web privada

Construir una aplicación web privada separada del panel SaaS cliente con estas secciones:

- Overview: estado global, fase activa, bloqueos, salud CI, última actualización.
- Development: roadmap, tarea actual, dependencias, commits y pruebas.
- Agents: procesos, capacidades, permisos, estado paused/running/blocked, consumo y errores.
- Proposals: diff, base SHA, hashes, preview, pruebas y decisión del propietario.
- Automations: reglas, ejecuciones, reintentos, límites y kill switches.
- Integrations: estado de Supabase/Gemini/Resend/Stripe/WhatsApp/Calendar, sin mostrar secretos.
- Business: clientes, MRR, conversión, revenue leaks y atribución cuando existan datos reales y autorización.
- Audit: actor, acción, scope, timestamp, outcome y correlation ID.
- Approvals: acciones pendientes, hash exacto, riesgos, expiración y consecuencias.
- Controls: pausa separada para SaaS y agente, nunca editable por el agente.

La primera versión debe ser read-only. Antes de exponer datos internos se necesita identidad de plataforma independiente de companies.owner_id, endpoints server-side y tests negativos. Nunca incluir service-role ni tokens en el navegador. No mostrar datos ficticios como reales. Todo dato debe indicar fuente y frescura.

## 9. Ruta completa de producto

1. Terminar y verificar i18n ES/EN/FR/IT/DE y persistencia de preferencia.
2. Resend: aprobación de emails, outbox, webhooks, idempotencia, consentimiento y pruebas TEST.
3. Stripe: test mode, suscripciones, trial de 14 días, binding de cliente y prevención de abuso; sin live charges.
4. WhatsApp Business: sandbox, opt-in/opt-out, plantillas y auditoría.
5. Google Calendar: OAuth mínimo, disponibilidad, reservas y prevención de duplicados.
6. Motor de automatizaciones: condiciones, permisos, logs, retries, límites, dedupe, pausa global/por empresa.
7. Captación: landing pages, formularios, atribución y pipeline.
8. Autonomía del negocio: soporte, ventas, recuperación de ingresos, métricas y playbooks.
9. Owner Control Plane integrado y controles de ambos planos.
10. Pruebas integrales, seguridad, privacidad, backup/restore, observabilidad y checklist.
11. Lanzamiento solo tras aprobación de producción.

La fuente de estados exactos y dependencias es el roadmap JSON; esta lista explica el orden estratégico.

La auditoría inicial de i18n confirmó los cinco diccionarios y la suite Playwright, pero la prueba real de persistencia AUTONOMIQ-TEST fue omitida por falta de credenciales. Se añadió una migración local de política DELETE propia para permitir el cleanup del test; no aplicarla remotamente sin autorización.

## 10. Criterios de calidad y pruebas

- Cada cambio tiene test de regresión o explicación verificable de por qué no aplica.
- Ejecutar pruebas unitarias, contratos, Deno type-check, Playwright, migraciones locales y CI relevante.
- No considerar tests sintéticos como prueba de proveedor real.
- No considerar CI como prueba de migración remota, deploy, OAuth real o envío real.
- Probar aislamiento multi-tenant, autenticación, permisos, replay, expiración, límites y kill switch.
- Logs sanitizados; no tokens, PII ni secretos.
- Todo proceso tiene timeout, recursos limitados, cleanup y estado final verificable.

## 11. Estado al crear este playbook

- Rama consultada: feature/auth-recovery-test; HEAD observado afce9f49c28b973fc883493b9f4801f4fd9de651.
- main observada en 2cdcaa15d6a18c5ba29013d7f9d86d929895aea0.
- Ingesta OIDC de propuestas existe en código, con feature gates apagados; CI previo cubrió JWT sintético/mock JWKS, no identidad real.
- El nuevo workflow manual de identidad OIDC se añade en este bloque; no realiza ingestión Supabase ni cambia flags.
- Workspace temporal y validación Docker read-only están implementados en tests/CI.
- Generador Gemini existe como contrato offline; no hace llamadas ni consume presupuesto.
- Cola sigue enabled=false; DEVAGENT-001 sigue bloqueada.
- Owner Control Plane sigue siendo diseño, no aplicación web.

## 12. Definición de terminado del agente autónomo

El agente podrá considerarse autónomo para desarrollo de bajo riesgo cuando:
- Puede detectar tareas reales y seleccionar una por dependencia.
- Puede generar propuestas mediante proveedor permitido y presupuesto validado.
- Puede aplicar diffs solo en workspace efímero.
- Puede probar y reparar con sandbox atestado.
- Puede registrar evidencias OIDC anti-replay.
- Puede mantener cola persistente y retomar tras interrupciones.
- Puede presentar propuestas al Owner Control Plane.
- Puede ejecutar únicamente acciones aprobadas y dentro de policy.
- Puede pausar y no reanudarse solo.
- Puede dejar informes y siguiente tarea sin pedir contexto adicional.

El selector actual solo propone una tarea y devuelve executionAllowed=false. CI #1376 validó el selector y su test; la primera tarea elegible es PRODUCT-01 (auditoría i18n). No ejecuta por sí mismo el trabajo; la ejecución autónoma requiere completar las fases de identidad, sandbox, writer, presupuesto, persistencia y OCP.

Esto não significa autonomia irrestricta: acciones económicas, externas, de producción o privilegiadas siguen bajo control del propietario.


### Sandbox host observation (2026-12-29)

The trusted host-side inspection module is .github/agent-runner/sandbox_host_observation.cjs, outside the worker proposal allowlist. The runner must use create -> inspect (state created) -> validate -> start --attach -> inspect (state exited) -> cleanup. Never replace this with docker run. The pre-start observation is local evidence only (trustLevel host_observed_unverified); it does not authorize execution or satisfy the server-side OIDC/attestation gate. CI #1391 passed all 3 jobs after retrying a transient Supabase local-registry/port infrastructure failure.


## 84. Ruta alternativa de prueba OIDC real desde CI push (2026-12-29)

- Se añadió un job opcional a `.github/workflows/autonomiq-checks.yml`, activable solo cuando el mensaje de commit contiene `[run-oidc-check]`. `id-token: write` está limitado a ese job; el workflow global mantiene `contents: read` y el job no llama a Supabase, no guarda el token y solo imprime claims no sensibles. La verificación espera exactamente repo, IDs, rama, SHA, workflow y evento `push`.
- Se añadió `.github/agent-runner/verify-live-oidc-push.ts`; el verificador OIDC acepta ahora un `eventName` esperado explícito (por defecto sigue siendo `workflow_dispatch`, que mantiene la expectativa del endpoint server-side). Esta prueba push no concede aceptación al endpoint Supabase ni ejecución.
- El primer intento real #1409 consiguió emitir el token, pero Deno bloqueó el host dinámico `run-actions-1-azure-eastus.actions.githubusercontent.com`; se amplió la allowlist de red a `actions.githubusercontent.com` en ambos workflows. No se imprimió ni persistió el token.
- CI #1411 validó con éxito `static-checks` y `deployed-test-smoke`; `resend-postgres-isolated` seguía ejecutándose al registrar esta nota. El job OIDC se omitió intencionadamente porque el commit no incluía el marcador; la nueva prueba live aún debe repetirse con el allowlist corregido.
- No se ha habilitado OIDC en Supabase ni se ha añadido secreto. La aceptación server-side sigue limitada al workflow manual dedicado y `executionAllowed=false`.


## 83. Primera verificación OIDC real de GitHub Actions (2026-12-29)

- Se añadió una prueba de regresión para rechazar `Content-Length` malformado o superior al límite en discovery/JWKS. Commit de código: `5bccd27ebd35cf90da5580f6a77f6b1ce6988750`.
- CI #1422 terminó **4/4 jobs success**: static-checks, optional real GitHub OIDC identity proof, deployed-test-smoke y resend-postgres-isolated.
- El job OIDC solicitó un token real a GitHub Actions y verificó firma RS256, issuer, audience, repositorio/IDs, owner ID, rama, SHA, workflow ref/SHA, evento `push`, runner environment, run ID/attempt, JTI y ventana temporal. La salida confirmó `verified: true`, `executionAllowed: false`, `sideEffectsPerformed: false`, `tokenPrinted: false` y `tokenPersisted: false`.
- Esto valida identidad del workflow GitHub-hosted para el SHA `5bccd27...`; no acredita todavía el sandbox de forma criptográfica, no comprueba replay porque el resultado indica `replayChecked: false`, no invoca Supabase y no autoriza ejecución ni escritura.
- La ruta manual `workflow_dispatch` continúa bloqueada por la exigencia de registro en la rama por defecto. No se modificó `main`, no se habilitó el endpoint de ingesta ni se configuraron secretos.


## 12. Auditoría de continuidad — 2026-12-29 (run #1422)

- HEAD de `feature/auth-recovery-test`: `5bccd27ebd35cf90da5580f6a77f6b1ce6988750`.
- HEAD de `main`: `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`; comparación 2309 ahead / 5 behind (diverged). No sincronizar ramas automáticamente.
- CI #1422 / run `52595127811`: 4/4 jobs correctos, incluida la prueba real de identidad OIDC push.
- La prueba live verifica identidad efímera del runner; no le confiere autorización de ejecución, acceso a Supabase ni escritura GitHub.
- Cola `enabled=false`; no habilitar scheduling/loop continuo. Respetar pausa de automatización programada.
- El siguiente bloque seguro puede trabajar en un contrato offline de handoff OIDC→sandbox, incluyendo replay protection, expiración y hash/SHA exacto, siempre fail-closed y sin side effects.



## 12. Auditoría de continuidad — 2026-12-29 (run #1422)

- HEAD auditado: `5bccd27ebd35cf90da5580f6a77f6b1ce6988750`; `main`: `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`.
- CI #1422 / run `52595127811`: 4/4 jobs correctos, incluida la prueba real de identidad OIDC push.
- La prueba live verifica identidad efímera del runner; no concede ejecución, acceso a Supabase ni escritura GitHub.
- Cola `enabled=false`; no habilitar scheduling/loop continuo. Automatización programada pausada.
- Compare: 2309 ahead / 5 behind (diverged). No sincronizar ramas automáticamente.
- Siguiente bloque seguro: contrato offline de handoff OIDC→sandbox, con anti-replay, expiración, audience y SHA exacto; sin side effects ni permisos de escritura.


## Registro CI — 2026-12-29

Runs #1436, #1439 y #1442 terminaron `success` en los tres jobs obligatorios (`static-checks`, `resend-postgres-isolated`, `deployed-test-smoke`). En #1442, el job opcional OIDC real fue `skipped`; tampoco se ejecutaron los tests autenticados de Resend/preferencias/Gemini en el smoke de TEST. Por tanto, este CI valida los contratos offline y los jobs indicados, pero no la identidad OIDC `workflow_dispatch`, la autenticidad server-side de sandbox ni las rutas autenticadas omitidas. Mantener el sistema fail-closed y las automatizaciones de desarrollo deshabilitadas.


## Handoff contract hardening — 2026-12-29

Cambios fail-closed: path validation rechaza backslash simple; `workflowRef` exige `.github` literal; la evidencia OIDC debe estar ligada a `workflow_dispatch` (no `push`). Tests negativos añadidos y ejecutados correctamente en el job `static-checks` de CI #1448. El run completo permanece `in_progress` al cierre de esta nota; no promocionar como CI verde hasta su conclusión. La prueba OIDC real opcional está `skipped`.


## CI #1448 final result — 2026-12-29

Run #1448 (`52599140556`), commit `0dd89a0865d7beea57c47ea4cd4cdce585cd3240`, completed `success`. All three required jobs passed: `static-checks`, `resend-postgres-isolated` and `deployed-test-smoke`. This includes the new handoff negative tests and local isolated Supabase/PostgreSQL concurrency/RLS checks. The optional real OIDC identity proof was `skipped`, so the dedicated `workflow_dispatch` identity has not been validated. No production changes, remote migrations, deployment, secrets, worker activation or repository writes by the agent were performed.


## OIDC token endpoint hardening — 2026-12-29

- El cliente del workflow dedicado valida que `ACTIONS_ID_TOKEN_REQUEST_URL` use HTTPS y el host exacto `pipelines.actions.githubusercontent.com`, sin puerto, credenciales URL ni fragmento. Se añadió `redirect: error` para impedir que el bearer de solicitud se reenvíe mediante redirecciones.
- La respuesta del endpoint OIDC se lee en streaming con límite máximo de 32 KiB, validación de JSON UTF-8 y comprobación del campo `value`; no se usa `response.json()` sin límite.
- El primer CI detectó un error de narrowing TypeScript (`TS2339`) al acceder al token parseado. Se corrigió mediante una comprobación de tipo explícita y cast estrecho, sin relajar validaciones.
- En CI #1454 (SHA `31cd31f49ccf44762162301f8c0e1c9c4d427694`), el type-check y test server-side OIDC/proposal-ingest terminó `success`; el job `static-checks` seguía ejecutando validaciones de navegador/Chromium y `resend-postgres-isolated` seguía aplicando migraciones únicamente a Supabase local al registrar esta nota. `deployed-test-smoke` terminó `success`. No declarar CI completo todavía.
- El job opcional de identidad OIDC real sigue `skipped`; no se ha ejecutado `workflow_dispatch` ni se ha probado la identidad real del workflow dedicado.
- No se ha añadido ni activado una fuente de attestation host. El digest Docker por sí solo no autentica el host; la evidencia host continúa sin confianza criptográfica independiente. No habilitar ingesta, workers, writer ni side effects.


## CI #1454 final result — 2026-12-29

Run #1454 (`52600178726`), code SHA `31cd31f49ccf44762162301f8c0e1c9c4d427694`, completed `success`. All three required jobs passed: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. This validates the OIDC token endpoint hardening and Deno type-check correction alongside the existing branch checks and isolated database tests. The optional real OIDC identity proof remained `skipped`; no live `workflow_dispatch` identity was exercised. The latest documentation-only commit may start a new CI run; the code SHA above is the one validated by #1454.


## Push OIDC request endpoint parity — 2026-12-29

- Se aplicó la misma protección del endpoint de token OIDC al verificador de `push`: host HTTPS exacto `pipelines.actions.githubusercontent.com`, sin redirecciones, límite streaming de 32 KiB y validación estricta del JSON/token.
- Se añadieron assertions al contrato del workflow para cubrir el verificador de `push` y evitar regresiones.
- CI #1457 (SHA `af36c811b554a62dff146f71c3ee14a202201855`) está en curso: `deployed-test-smoke` success; el type-check y pruebas server-side OIDC ya success; `static-checks` y `resend-postgres-isolated` siguen en ejecución. La prueba OIDC real opcional permanece `skipped`.
- Mantener la conclusión CI pendiente hasta que ambos jobs restantes terminen. No habilitar ingesta ni ejecución.


## CI #1457 final result — 2026-12-29

Run #1457 (`52600746581`), code SHA `af36c811b554a62dff146f71c3ee14a202201855`, completed `success`. All three required jobs passed: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. This includes the new `push` OIDC endpoint host/redirect/response-size guards, Deno type-check and server-side OIDC tests, browser validation, local PostgreSQL concurrency checks for Stripe/WhatsApp/automation/AI usage, Stripe recovery tests, and Resend Auth/RLS integration. The optional real OIDC identity proof remained `skipped`; no live dedicated `workflow_dispatch` identity was exercised. The final docs-only commit may start a new CI run; the code SHA above is the one validated by #1457.


## CI #1459 final result — 2026-12-29

Run #1459 (`52601044264`), commit `0a344b446bea056a8f6304e2ced4bb9a3b50a63c`, completed `success` with all three required jobs green: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. This run includes the parity tests for both `workflow_dispatch` and `push` OIDC token endpoint hardening. The optional real OIDC identity proof remained `skipped`; this is not evidence that the dedicated manual workflow identity has been exercised.


## Exact commit approval binding — 2026-12-29

- La política de autonomía ahora incluye `sourceCommitSha`, un SHA-1 Git de 40 caracteres que debe ser proporcionado explícitamente en la solicitud autenticada de emisión por el propietario de plataforma. No se acepta una emisión sin SHA exacto ni campos adicionales.
- `verifyStoredPolicy` valida formato y presencia de `sourceCommitSha`; el flujo de attestation rechaza con `oidc_commit_not_owner_approved` cualquier token OIDC cuyo `identity.sha` no coincida exactamente con el commit firmado por la política activa. El rechazo ocurre antes del RPC de consumo de jti/run.
- Los tests cubren emisión sin SHA (400 sin acceso a almacenamiento), inclusión del SHA aprobado y token OIDC válido de un commit distinto (409 sin consumir la identidad).
- Nueva migración local `supabase/migrations/202612290008_bind_autonomy_policy_to_commit.sql`: refuerza el RPC de emisión y el RPC de attestation con el mismo binding exacto. **No se ha aplicado a Supabase remoto**; requiere validación local/CI y autorización explícita antes de cualquier aplicación remota.
- CI #1464, #1465 y #1466 estaban `in_progress` al documentar este bloque. No declarar el cambio validado hasta un run de código posterior a todos los cambios que termine con los tres jobs obligatorios en `success`.
- La cola `.github/autonomiq-development-tasks.json` permanece `enabled=false`. No se han activado workers, writer, ingesta ni side effects.


## Commit-binding test correction — 2026-12-29

- El primer CI del binding detectó dos fixtures incompletos: una política firmada de verificación y una fixture de proposal-ingest no incluían `sourceCommitSha` en su payload/orden de firma. No se relajó la validación de producción.
- Corregidos ambos fixtures para incluir el SHA exacto `a…a` usado por sus tokens OIDC sintéticos, y la firma HMAC se calcula ahora sobre el campo de commit incluido.
- CI #1467/#1468 registraron los fallos de esos fixtures; CI #1470 (SHA `b213eb85381204611b117ed1bc776fcbeabb7ab8`) está validando la corrección. `deployed-test-smoke` success; `static-checks` y `resend-postgres-isolated` siguen en curso al cierre de esta nota.
- Mantener la migración 008 exclusivamente local hasta obtener CI verde y autorización explícita para cualquier cambio remoto.


## SQL migration correction and revalidation — 2026-12-29

- CI #1470 detected a malformed regex literal in migration `202612290008_bind_autonomy_policy_to_commit.sql` while starting isolated local Supabase. The SQL was corrected to require a non-null `sourceCommitSha`, match exactly 40 lowercase hex characters, and preserve the `expiresAt` equality check.
- CI #1473 (SHA `542edfd7cad695f09461100d34b4a338df65f47b`) is rerunning the corrected migration and complete checks. `deployed-test-smoke` success; `static-checks` and `resend-postgres-isolated` were in progress at the time of this update. Do not mark the commit-binding block complete until #1473 or a later code run finishes with all required jobs success.
- The migration remains local/CI-only; no remote Supabase push or deployment has been performed.


## Migration function-boundary fix — 2026-12-29

- CI #1473 reached the corrected commit-SHA validation but found a duplicated SQL fragment left between the end of the policy-issuance function and the runner-attestation function. Removed the duplicate; the actual function bodies retain the intended non-null/40-hex commit validation and exact policy-to-token SHA comparison.
- New code commit `050a4ec0292ce97147ee6f3ca8e700c3c6dd5da4` triggers the next full validation. CI #1474 is a docs/roadmap run and is not evidence for the corrected migration.
- No remote migration or production action has occurred.


## Commit-policy SQL validation follow-up — 2026-12-29

- CI #1475 still reported a migration parse error at the `sourceCommitSha` predicate. The migration now avoids the negated regex operator and checks exact length plus absence of non-hex characters, while separately rejecting NULL. This preserves the same 40-character lowercase hexadecimal requirement.
- Corrected code commit: `0eb05dc45d9f9f4290f16f5d3038487d669abc5c`. CI #1477 is running the full local migration and test suite; deployed TEST smoke has passed, but local database and static jobs were still in progress at the time of this note.
- No remote Supabase migration, deployment, secrets, worker activation or production writes.


## Policy expiry check simplification — 2026-12-29

- CI #1477 seguía fallando al parsear la comparación redundante `policy_payload.expiresAt` dentro del RPC SQL de emisión. Se ha retirado únicamente esa comparación duplicada de la migración 008. La comprobación de igualdad entre timestamps persistidos y payload firmado sigue realizándose en `verifyStoredPolicy`; el RPC conserva la vigencia máxima de 30 días y el SHA de commit exacto. La migración no concede permisos adicionales.
- Código corregido en `76a05ba88013bdd1e6759531f12101ffc5458c83`; CI #1479 está ejecutándose con `deployed-test-smoke` success y los jobs estático y PostgreSQL aislado en curso. Aún no declarar el bloque validado.
- Sin cambios remotos: migración 008 permanece local/CI-only.


## Unique migration version correction — 2026-12-29

- CI #1482 confirmó que la sintaxis SQL ya se supera: el fallo restante era una colisión de versión, porque ya existía `202612290008_user_preferences_delete_policy.sql`. La migración de binding se ha renumerado a `202612290009_bind_autonomy_policy_to_commit.sql`; el archivo 008 duplicado se eliminó de la rama. No se modificó ni se reordenó la migración existente de preferencias.
- CI #1482: `static-checks` y `deployed-test-smoke` success; `resend-postgres-isolated` falló únicamente al registrar la versión duplicada 202612290008. La nueva migración 009 queda pendiente de una ejecución completa.
- Se mantiene sin aplicar a Supabase remoto; la cola de tareas autónomas sigue desactivada.


## SQL policy fixtures aligned with commit binding — 2026-12-29

- CI #1484 successfully applied migration 009 but exposed stale pgTAP fixtures: the policy issuance tests still constructed pre-binding payloads without `sourceCommitSha`, so the new fail-closed RPC correctly rejected them. No production code validation was weakened.
- Updated `supabase/tests/platform_autonomy_policy.test.sql` (three policy payloads) and `supabase/tests/platform_autonomy_runner_attestations.test.sql` (runner policy payload) to include the exact synthetic 40-hex source commit matching their OIDC claims.
- The current run #1485 was started before these test-fixture commits and therefore does not validate the correction. A subsequent code-triggered CI run must pass all required jobs.
- Migration remains local/CI-only; no remote Supabase push or deployment.


## Commit-bound policy validation passed — CI #1487 — 2026-12-29

- CI #1487 (`52606473469`), code SHA `b6adfb95f1653bcde8f6c87f9a8b5c45b0ec504d`: required jobs all succeeded — `static-checks`, `resend-postgres-isolated` (including local migrations and 485 pgTAP assertions), and `deployed-test-smoke`. Optional real GitHub OIDC identity proof was skipped, so this run does not validate the dedicated `workflow_dispatch` OIDC path.
- The unique migration `202612290009_bind_autonomy_policy_to_commit.sql` applies in isolated PostgreSQL; SQL policy issuance and attestation fixtures now include and bind the exact approved commit SHA.
- This confirms CI/isolated SQL and tests only. No migration was applied to remote Supabase; no worker/writer or autonomy flag was enabled; execution remains `executionAllowed=false`.
- Next security gate: prove the dedicated workflow's real `workflow_dispatch` OIDC identity, then design and validate a trusted host-side sandbox attestation path. Do not treat the earlier `push` OIDC proof as equivalent.


## Dedicated OIDC workflow expression correction — 2026-12-29

- Audited `.github/workflows/autonomiq-development-agent.yml` and found five GitHub Actions expressions escaped with a literal backslash (`\\${{ ... }}`), which would prevent correct runtime interpolation of the concurrency ref and OIDC context environment variables. Restored the five expressions to native `${{ ... }}` syntax.
- The workflow remains restricted to `workflow_dispatch`, exact repository `ikerato/Autonomiq`, and `refs/heads/feature/auth-recovery-test`; permissions remain `contents: read` plus job-scoped `id-token: write` for identity proof only. No write token, deploy, secret or execution permission was added.
- Code commit `cbc82d3a3d39c453fd003acfa257977a215789c5` triggered AUTONOMIQ branch checks CI #1490. Its run is queued at documentation time. The actual dedicated `workflow_dispatch` OIDC proof is still not performed; the available GitHub connection exposes read/rerun operations but no workflow-dispatch action.
- To complete the real identity proof, owner intervention will be required once: GitHub → Actions → “AUTONOMIQ Development Agent - OIDC identity check” → Run workflow → select `feature/auth-recovery-test` → Run workflow. This only requests/verifies a short-lived OIDC identity and explicitly performs no task execution or repository writes.


## Sandbox host-attestation integration audit — 2026-12-29

- CI #1490 (`52607956712`), code SHA `cbc82d3a3d39c453fd003acfa257977a215789c5`, completed successfully: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke` all success. Optional real OIDC proof skipped.
- Follow-up source audit found the host observation module `.github/agent-runner/sandbox_host_observation.cjs` is currently a pure validator for a Docker pre-start inspection object. It emits `trustLevel: host_observed_unverified` and `verifiedLocally: true`; it is not connected to a trusted server-side verifier and cannot authenticate itself.
- The current `scripts/development-agent/sandbox_harness.cjs` starts its primary probe with `docker run --rm` (no `docker create` → host `docker inspect` → verify → `docker start` sequence), uses a 16 MiB `/tmp` tmpfs, and mounts `/workspace`. The host observation validator currently expects a pre-start created container with a 32 MiB `/tmp` tmpfs and a read-only `/repo` checkout mount. Therefore these two components are not yet an integrated attestation pipeline; do not mark sandbox authentication complete or feed its output to OIDC ingestion.
- Next implementation should be an explicit host-controlled create/inspect/validate/start sequence, with the inspection digest computed by the host and a separate trusted verifier binding it to repository/ref/SHA/workflow run. Any failure must remove the container and fail closed. Keep execution disabled until this path is tested end-to-end.
- The dedicated `workflow_dispatch` identity proof still requires a real run; the current GitHub connector cannot dispatch workflows. No user-side action or production change has been performed.


## GitHub workflow_dispatch default-branch gate — 2026-12-29

- Verified via GitHub Contents API: `.github/workflows/autonomiq-development-agent.yml` exists on `feature/auth-recovery-test`, but the same path returns 404 when read from the repository default branch. The dedicated workflow is therefore not registered on the default branch and GitHub does not expose it for manual `workflow_dispatch` from the feature branch.
- This is a GitHub Actions platform constraint, not a user configuration error. A workflow file must exist on the default branch for manual dispatch to be available. The branch-specific workflow remains safely restricted to `feature/auth-recovery-test`, read-only repository permissions plus job-scoped OIDC identity permission, and no execution.
- Deliberately do not copy or modify workflow files on `main` / default branch. Do not ask the owner to retry the unavailable workflow. Revisit only with explicit owner authorization for the minimum default-branch registration change; meanwhile continue sandbox integration and offline verification on the feature branch.


## Host-controlled Docker pre-start gate implemented — 2026-12-29

- Added `scripts/development-agent/sandbox_prestart_gate.cjs`, a fail-closed validator for the actual `docker inspect` JSON of the just-created container. It checks the full container ID and pinned image, configured user and command, `network=none`, read-only root filesystem, dropped capabilities, no-new-privileges, PID/memory/CPU limits, restricted `/tmp` tmpfs, the exact writable proposal workspace mount, created/not-running state, forbidden host namespaces/devices/legacy binds, and absence of credential-like environment variables. It computes a SHA-256 digest of the inspected Docker object.
- Added `tests/development-agent-sandbox-prestart-gate.spec.cjs` with accepted and rejection fixtures for running state, network, writable rootfs, credential env, unexpected mount and privileged mode. Added it to `autonomiq-checks.yml`.
- Reworked the primary probe in `sandbox_harness.cjs` from `docker run --rm` to `docker create` → host `docker inspect` → validate → `docker start` → `docker wait`/logs. The container command is not started until host validation passes; existing `finally` cleanup removes it on success or failure.
- Important trust boundary: the local attestation remains `host_observed_unverified`; a digest is integrity evidence, not cryptographic host authentication. No OIDC/server-side trusted-host verification was added, and `executionAllowed` remains false. This change only establishes the missing local pre-start lifecycle gate.
- CI for code commits `9c72935`, `ce74d6c`, `d027385` and `b4c80be` is pending. Do not mark the Docker lifecycle validated until the latest full CI run, including the actual Docker harness job, passes.


## Docker pre-start lifecycle gate verified — CI #1497 — 2026-12-29

- CI #1497 (`52612422061`), code SHA `b4c80bed21d7bda3a4c4cbdc0b186de8dd30d85f`, completed with all required jobs successful: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. Optional real GitHub OIDC identity proof was skipped.
- Static-checks step evidence confirms both `Verify fail-closed Docker pre-start inspection gate` and `Verify disposable development agent container sandbox` completed successfully, along with bounded read-only sandbox validation.
- Therefore the new host-controlled local lifecycle is validated in GitHub CI: create → inspect actual container → validate fail-closed → start → wait/logs, with cleanup in `finally`. This is not a cryptographically authenticated host attestation and does not authorize agent execution.
- `trustLevel` remains `host_observed_unverified`; server-side trusted-host verification and the dedicated workflow_dispatch OIDC proof remain blocked/pending. No remote migrations, production writes, deployments, paid services or worker activation.


## OIDC-bound sandbox attestation design recorded — 2026-12-29

- Added `docs/AUTONOMIQ_SANDBOX_ATTESTATION_DESIGN.md` defining the trust boundary and evidence contract for binding actual host-side Docker pre-start inspection to the same server-verified GitHub OIDC identity (repository/ref/SHA/workflow/run ID/attempt/JTI).
- Design explicitly keeps the worker untrusted and without OIDC/GitHub/Supabase credentials, Docker socket or network. The host coordinator alone creates, inspects, validates, starts and submits the evidence with the short-lived OIDC token.
- Server must derive identity from verified JWT claims; request-body fields such as `trustLevel`, `verifiedBy` and `verified=true` are never authoritative. Digest integrity alone is not authentication.
- This is a design document only. No handler, migration, secret, remote Supabase state, workflow registration on default branch, worker, writer or execution flag was changed. Existing local evidence remains `host_observed_unverified`.
- CI #1499 on branch head `24140717b81b7bc5e4bf193d2bae57ae450083f8` completed successfully (AUTONOMIQ branch checks). The design-only commit does not constitute a new code validation.


## Server-side sandbox inspection evidence verifier — 2026-12-29

- Added `supabase/functions/_shared/sandbox_attestation_verifier.ts` to validate a strict, versioned Docker inspection evidence envelope against an already server-verified GitHub OIDC identity: repository, ref, commit SHA, workflow ref, run ID and attempt, plus workflow_dispatch event.
- The verifier recomputes SHA-256 over canonicalized inspection JSON and recomputes the container ID hash. It checks pre-start created/not-running state, pinned image identity, non-root configured user, network none, read-only rootfs, dropped capabilities, no-new-privileges, PID/memory/CPU limits, restricted tmpfs, exact workspace destination, no unexpected mounts/devices/host namespaces/legacy binds, and no credential-like environment variables. It rejects extra self-asserted trust fields.
- Added `tests/sandbox-attestation-verifier.spec.ts` for valid evidence, identity mismatch, digest tampering, unsafe network and extra trust fields; wired type-check and tests into AUTONOMIQ CI.
- Important limitation: this verifies the submitted inspection object and binds it to a verified workflow identity; it does not independently query Docker. The host coordinator must be the only submitter, keep OIDC token outside the worker, and submit the inspection payload from the host-side create/inspect/start sequence. The current OIDC proposal ingestion handler does not yet accept or persist this evidence, so this is not end-to-end attestation and no `host_authenticated` status is granted.
- No migration, remote Supabase change, secret, deploy, worker activation or production write. CI is pending for code commits `53ae466`, `9743411`, `51ec02a`, and `71c6e9d`.


## Sandbox evidence verifier CI result — 2026-12-29

- CI #1504 (`52615257037`) for code SHA `71c6e9d143666dad4b4ada2a831e560d4227f20a` completed successfully: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke` all passed; optional real OIDC proof skipped.
- The `static-checks` job explicitly passed the server-side autonomy/OIDC/proposal-ingestion type-check and test step, along with disposable Docker sandbox and bounded read-only agent validation. CI #1503 also completed successfully for the preceding test-wiring commit.
- The standalone sandbox evidence verifier is therefore type-checked and its tests passed in CI. It remains intentionally not wired into the live OIDC proposal ingestion RPC or persisted in the attestation ledger. No claim of end-to-end host authentication is made.


## OIDC + sandbox evidence ingestion integration — 2026-12-29

- Updated `createOidcProposalIngestHandler` to require an exact three-field envelope (`token`, `record`, `sandboxEvidence`). After server-side GitHub JWT verification, it validates sandbox evidence against the verified repository/ref/commit/workflow/run ID/attempt/event claims using `verifySandboxInspectionEvidence`; invalid or missing evidence is rejected before the RPC.
- The atomic RPC call now carries the sandbox evidence and recomputed inspection digest alongside the verified OIDC identity and pending proposal review.
- Added local migration `202612290008_platform_sandbox_attestation_ingest.sql`: extends the private one-use runner attestation ledger with sandbox attestation ID, container hash, image ID, inspection digest and inspected timestamp; replaces the OIDC proposal ingestion RPC with a version that checks identity binding, evidence metadata and time window, consumes the OIDC identity, attaches evidence to that exact jti/run, then inserts the proposal in the same transaction. No remote migration was applied.
- Extended OIDC ingestion tests with a synthetic Docker inspection evidence fixture and assertions that the evidence/digest are sent to the atomic RPC. Missing, malformed, tampered, identity-mismatched or unsafe evidence is expected to fail closed.
- Security boundary remains explicit: server verifies the OIDC JWT and evidence digest/policy, but does not independently query Docker. Trust still depends on the trusted workflow host being the only submitter and keeping the token outside the worker. End-to-end real workflow proof is still blocked by default-branch workflow registration; no host_authenticated claim or execution permission.
- CI pending for code commits `d0da78b`, `b151bd2`, `e36ae88`, `ece84c5`. All feature flags remain disabled; no secrets, remote migrations, deployments, worker activation or production writes.


## CI correction — migration version collision and OIDC test fixtures — 2026-12-29

- CI #1509 exposed two real issues: two local migrations shared version `202612290008`, and two OIDC negative-path tests had not yet included the now-required sandbox evidence envelope. The sandbox evidence verifier's four standalone tests passed; the failures were the two outdated handler fixtures plus the migration collision.
- Renamed the new sandbox evidence migration to `202612290009_platform_sandbox_attestation_ingest.sql` to avoid collision with the existing `202612290008_user_preferences_delete_policy.sql`. Updated the two negative-path test requests to include valid synthetic sandbox evidence, so they exercise the intended replay/base-SHA rejection rather than fail early on missing evidence.
- CI #1510 still reported those two test failures because it ran before the fixture correction. A new run after commits `f112ec9` and `0de0103` is required. The isolated Postgres job also failed on the duplicate migration version in #1508/#1509; the renamed migration should resolve that, pending CI confirmation.
- No remote migration or production action. Feature flags and autonomous task queue remain disabled.


## OIDC sandbox persistence integration audit — 2026-12-29

- Re-audited the current handler and migrations. `proposal_ingest_handler.ts` already requires `sandboxEvidence`, verifies it against the server-verified GitHub OIDC identity, and passes `p_sandbox_attestation` plus `p_sandbox_inspection_sha256` to `ingest_platform_development_proposal_review_oidc`.
- The current committed migration `202612290007_platform_oidc_proposal_ingest.sql` does not declare those two RPC parameters and does not persist sandbox evidence. This is a real function/RPC schema mismatch; do not enable OIDC ingestion or apply migrations remotely.
- A draft migration was attempted but its generated SQL did not pass source inspection and was immediately deleted in the same feature branch. It must not be treated as an implemented migration. No remote database was touched.
- Next safe step: author a clean migration from a manually reviewed SQL source, add a static migration contract test covering exact function signature, parameter bindings, JSON identity claims, storage columns, grants and atomic rollback, then run local PostgreSQL migration tests and full CI. Only after that may this branch be considered internally consistent. No remote `supabase db push` without explicit authorization.
- Existing standalone TypeScript verifier and handler tests remain CI-tested; the database persistence path is not yet validated. All OIDC/policy/attestation flags and the autonomous task queue remain disabled; no execution is authorized.


## OIDC sandbox evidence persistence migration prepared — 2026-12-29

- Added `supabase/migrations/202612290009_platform_oidc_sandbox_evidence.sql` on the feature branch only. It adds `sandbox_attestation` and `sandbox_inspection_sha256` to `platform_development_proposal_reviews`, replaces the old OIDC ingestion RPC signature with the parameter set already sent by `proposal_ingest_handler.ts`, validates digest and identity-field equality, stores the evidence in the same transaction as the one-use runner attestation and proposal review, and retains service_role-only execution.
- Added `tests/platform-oidc-sandbox-evidence-migration-contract.spec.cjs` and wired it into static CI. It checks the Edge Function/RPC parameter contract, persistence columns, identity binding, privilege restrictions and transaction structure.
- CI also runs `supabase db reset --local` in its disposable Supabase job, which will apply the full migration chain to a local ephemeral database. This is the required SQL syntax/integration check; no remote Supabase database was touched.
- Status is pending CI. No production changes, remote migration, deployment, secret creation, paid service or autonomous worker activation. Execution remains disabled.


## SQL migration CI correction — 2026-12-29

- First disposable local Supabase migration attempt exposed a PostgreSQL function identity-signature mismatch in the new migration: the REVOKE/GRANT/COMMENT signature listed one extra jsonb argument. The function itself had 22 arguments; the permission statements incorrectly described 23.
- Corrected the permission/comment identity signature to exactly match the function declaration and Edge Function RPC arguments. No remote database was involved; the failure occurred during CI's ephemeral `supabase db reset --local`.
- Re-run is pending. Do not mark the migration validated until local database reset completes successfully.


## Migration version collision corrected — 2026-12-29

- The next ephemeral Supabase reset reached the migration but failed because `202612290009` was already used by `202612290009_bind_autonomy_policy_to_commit.sql`. This was a migration-version collision, not a SQL logic failure.
- Renamed the sandbox evidence migration to `202612290010_platform_oidc_sandbox_evidence.sql` and updated its static contract test. The SQL signature now matches the declared function and its GRANT/REVOKE identity arguments.
- CI must rerun the full local migration chain; until that passes, the migration is not validated. No remote migration was applied.


## OIDC sandbox persistence consolidated with existing migration — 2026-12-29

- CI exposed that two different migrations already used version `202612290009`. Inspection found an existing, more complete `202612290009_platform_sandbox_attestation_ingest.sql` which already implements the required RPC signature, binds evidence to the one-use runner attestation, validates attestation ID/container hash/image/digest/inspection time, and stores the evidence in `platform_autonomy_runner_attestations`.
- Removed the duplicate migration draft created in this block. Renamed the two colliding migration files to unique versions `202612290010_bind_autonomy_policy_to_commit.sql` and `202612290011_platform_sandbox_attestation_ingest.sql`, preserving their contents. Updated the static contract test to validate the existing implementation rather than duplicate it.
- The current Edge Function already passes `p_sandbox_attestation` and `p_sandbox_inspection_sha256`, matching the 22-argument RPC signature in the consolidated migration.
- CI must now verify the complete migration chain from scratch. Previous failures were caused by duplicate migration versions and an earlier signature draft; no remote Supabase database was touched.


## OIDC sandbox persistence migration CI passed — 2026-12-29

- CI #1537 (`52624382237`) completed successfully for code SHA `db9b16fdb656244e7775f52a7d6e45e3e5b69191`: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke` all passed.
- Crucially, `resend-postgres-isolated` completed `supabase db reset --local` successfully across the complete migration chain, including the renamed OIDC policy binding and sandbox attestation ingest migrations. The static migration contract test also passed.
- Optional real GitHub OIDC identity proof was skipped; this does not prove a live workflow_dispatch token-to-database end-to-end run. Evidence persistence schema and SQL migration are validated locally in disposable CI only.
- No remote Supabase migration, deployment, secret change, worker activation or production write occurred. Autonomous queue remains disabled.


## End-to-end OIDC/sandbox contract audit — 2026-12-30

- Rechecked the actual feature-branch HEAD and current CI. Branch HEAD remains `a2f9c906c8d48b8a9f0b45e830956e218ab5e5fa`; CI #1539 completed with `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke` successful. Optional real OIDC proof was skipped. Autonomous task queue remains `enabled=false`.
- Found three remaining integration gaps; do not describe the path as end-to-end:
  1. `.github/workflows/autonomiq-development-agent.yml` only requests and locally verifies a GitHub OIDC token. It does not create/inspect a Docker sandbox, build the evidence envelope, call `platform-proposal-ingest-oidc`, or persist an attestation.
  2. `scripts/development-agent/sandbox_prestart_gate.cjs` validates a real pre-start inspection and computes a raw JSON digest, but its result is not converted into the strict version-1 envelope expected by `verifySandboxInspectionEvidence` (`attestationId`, identity claims, raw `inspection`, canonical digest, timestamp).
  3. `.github/agent-runner/sandbox_host_observation.cjs` is a separate legacy validator with incompatible assumptions (`/repo` read-only checkout and 32 MiB tmpfs) and emits `host_observed_unverified` metadata rather than the version-1 evidence envelope. The active sandbox harness uses `/workspace` and 16 MiB tmpfs. Do not feed this legacy output to the server verifier.
- The verifier and SQL migration are individually type-/contract-tested, and the complete local migration chain passed in CI #1537. This does not establish trusted host provenance or a live OIDC-to-Supabase request.
- Next safe implementation: consolidate around one host coordinator that creates the container, captures the exact `docker inspect` object before start, validates it with the active pre-start gate, builds the exact version-1 evidence envelope and canonical digest, then binds it to the verified OIDC identity. Add a mocked integration test spanning host observation → evidence envelope → server verifier → RPC argument mapping. Only after that, perform a real workflow_dispatch identity proof and a controlled TEST-only Supabase ingestion test, both requiring the existing branch workflow registration constraint to be resolved without touching `main` unless explicitly authorized.
- No production/default-branch changes, remote migrations, deployments, secrets, payments, worker activation or task execution. Do not claim `host_authenticated`; current local observations are not cryptographically authenticated.


## Host sandbox evidence envelope implementation — 2026-12-30

- Added `scripts/development-agent/sandbox_evidence_envelope.cjs`. It consumes the raw one-item `docker inspect` object and expected container configuration, reuses `validateSandboxPreStart`, rejects unsafe/pre-start mismatches, and builds the exact version-1 envelope required by `verifySandboxInspectionEvidence`: version, attestation ID, repository/ref/commit/workflow/run/attempt, container ID hash, image ID, raw inspection object, canonical inspection SHA-256, and inspection timestamp.
- Canonical JSON hashing matches the server verifier's recursive key-sorted serialization. The envelope intentionally contains no `host_authenticated`, `trustLevel`, or other self-asserted trust claim. This is a host-side data-shape adapter, not a cryptographic host signature or independent Docker attestation.
- Added `tests/development-agent-sandbox-evidence-envelope.spec.cjs` for exact key set, identity propagation, canonical digest, created-state evidence, unsafe network rejection and invalid attestation ID rejection. Wired it into `.github/workflows/autonomiq-checks.yml` static checks.
- Not yet wired into the live workflow or Supabase ingestion call. The dedicated workflow still does not create/inspect the sandbox or submit the envelope. CI must pass before this adapter is considered verified. No remote writes, deployment, secrets or worker activation.


## Sandbox evidence envelope CI verification — 2026-12-30

- CI #1542 and #1544 passed all three required jobs (`static-checks`, `resend-postgres-isolated`, `deployed-test-smoke`) on the feature branch. The new host evidence envelope contract test is included in static checks and passed.
- CI #1543 had a transient 30-second timeout on the unauthenticated AUTONOMIQ-TEST Edge Function smoke request; the same smoke test passed in subsequent run #1544. No application code change was required for that transient failure.
- The evidence envelope adapter is now statically tested and the local migration chain remains green. It is still not wired to the live development-agent workflow; the real OIDC proof is skipped and no host cryptographic attestation is claimed. Queue remains disabled; no remote migration or production action.


## Trusted-host sandbox coordinator primitive — 2026-12-30

- Added `scripts/development-agent/sandbox_host_coordinator.cjs` as a reusable host-side primitive. It accepts a Docker `create` argument vector, invokes `docker create`, inspects the exact returned container ID, passes the actual inspection object through the fail-closed pre-start gate and builds the strict v1 evidence envelope.
- The coordinator explicitly does not start the container, submit evidence to Supabase, or perform agent task execution. It reports `started=false`, `submitted=false`, and `sideEffectsPerformed=false`. Caller identity must come from a trusted workflow/server-verified context; worker-supplied identity must never be accepted.
- Added `tests/development-agent-sandbox-host-coordinator.spec.cjs` with mocked Docker create/inspect responses. It verifies call order, exact envelope binding, and that no `start` or submission occurs. Wired this test into static CI.
- This is a tested orchestration primitive, not yet integrated into the live GitHub workflow. Real OIDC claims-to-host identity handoff and TEST-only RPC submission remain pending. No remote writes, secrets, deployments, production changes, or worker activation.


## Host sandbox coordinator CI passed — 2026-12-30

- CI #1547 (`52643229309`) and #1548 (`52643327752`) completed successfully with all three required jobs green: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`.
- Static CI executed and passed `development-agent-sandbox-host-coordinator.spec.cjs`, proving the mocked host coordinator performs Docker create → inspect → fail-closed validation → v1 envelope build, and does not start or submit the container/evidence.
- This validates the host coordinator primitive only. It is not yet wired to the live workflow, no real OIDC identity was requested in these runs (optional proof skipped), and no Supabase ingestion call was made. Queue remains disabled; no remote migration, deployment, secret or production change.


## OIDC-to-host trust boundary review — 2026-12-30

- Re-read the live identity workflow and server-side OIDC ingestion path. `.github/agent-runner/verify-live-oidc.ts` requests a short-lived GitHub token, validates it locally against GitHub discovery/JWKS and prints only sanitized identity claims. The token is not printed or persisted.
- `createOidcProposalIngestHandler` independently verifies the submitted OIDC token server-side and binds the sandbox envelope to repository, ref, commit SHA, workflow ref, run ID and attempt. `verifySandboxInspectionEvidence` recomputes the inspection digest and checks the Docker security profile.
- **Critical residual trust gap:** the server receives the raw `sandboxEvidence` JSON in the same request as the OIDC token. The current workflow does not invoke the host coordinator or submit this payload, and the server cannot independently query the runner's Docker daemon. OIDC proves which workflow obtained the token; it does not cryptographically prove that the accompanying Docker inspection was produced by a trusted host process. A worker/workflow process with access to the request could fabricate the inspection JSON unless a separate host-attestation mechanism and submission boundary are enforced.
- Therefore do not enable `PLATFORM_AGENT_OIDC_INGEST_ENABLED`, `PLATFORM_AUTONOMY_POLICY_ENABLED`, or `PLATFORM_AUTONOMY_OIDC_ATTESTATION_ENABLED`; do not add service-role or signing secrets to GitHub; do not wire a proposal submission or start worker execution. Existing host coordinator remains a mocked, fail-closed primitive only.
- Safe next design gate: choose a verifiable host provenance mechanism supported by the free-tier constraints (e.g. GitHub-hosted runner attestation/Artifact Attestations with a verifiable signed statement, or a separately isolated host service). Define exact subject/digest claims and verify them server-side before accepting the inspection. If no suitable no-cost mechanism is available, retain the feature disabled rather than weakening the trust model.
- Branch head at review: `5b21ec49d4dcb0ad8551833c8517071dd358a741`. CI #1550 passed all required jobs. Development task queue remains `enabled=false`. No code changes, remote writes, secrets, deployments, or production actions in this review.


## Sigstore / GitHub Artifact Attestations feasibility decision — 2026-12-30

- Investigated the no-cost host-provenance option. GitHub documents Artifact Attestations as available on public repositories across current plans, including GitHub Free; private/internal repos require Enterprise Cloud. `actions/attest@v4` creates a Sigstore-signed in-toto attestation using a short-lived OIDC certificate and stores it in the repository. Required workflow permissions include `id-token: write`, `attestations: write`, and `artifact-metadata: write` (the action README lists all three).
- This is a promising fit for AUTONOMIQ because the repository is public and it avoids a long-lived signing secret. Proposed subject: the exact sandbox evidence JSON file; subject digest must equal the SHA-256 digest independently recomputed by Supabase. Proposed custom predicate: evidence schema version, repository/ref/commit/workflow/run ID/attempt, container ID hash, image ID, inspection digest, and inspection timestamp. Server must verify the Sigstore bundle cryptographically, require the exact GitHub OIDC issuer and workflow certificate identity, then parse the in-toto statement and compare every predicate claim to the independently verified GitHub OIDC token and sandbox evidence.
- Important caveat: an attestation proves that the identified workflow signed/produced a statement for the subject digest; it does not independently inspect Docker. The security case therefore depends on pinning the trusted workflow and coordinator implementation to the exact reviewed commit, using a separate job boundary, and never allowing untrusted worker code to author the predicate. The server must reject unsigned/raw evidence and must not trust a workflow-supplied `verified=true` flag.
- Verification runtime is not yet approved: official Sigstore JavaScript client documentation says `sigstore` requires Node.js >=18.17.0; Supabase Edge Functions run on Deno. Deno npm compatibility and required TUF/Rekor/CT verification APIs have not yet been proven for the pinned version. Do not write a hand-rolled partial Sigstore verifier. Next step is an isolated compatibility spike with a pinned official Sigstore verifier and published test bundle, proving certificate identity, issuer, transparency proof, subject digest and custom predicate checks in the actual Edge Function runtime. If that cannot be done safely without paid infrastructure or long-lived secrets, keep ingestion disabled and evaluate a separate verifier service only if a free option exists.
- No workflow permissions changed, no attestations generated, no secrets created, no feature flags enabled, no migrations/deployments/remote writes. Task queue remains disabled.


## Sigstore verifier runtime compatibility research — 2026-12-30

- Updated the earlier assumption: Supabase officially supports npm packages and Node built-ins inside Edge Functions, and recommends function-local `deno.json` dependency pinning. Therefore `sigstore-js` is not categorically incompatible with Supabase Edge Functions merely because it targets Node.js. Sources reviewed: Supabase Functions dependency guide and Deno Node/npm compatibility guide.
- Current npm `sigstore` 5.0.3 requires Node `^22.22.2 || ^24.15.0 || >=26.0.0`; current Deno 2.8 documentation reports Node compatibility version v26.3.0 and broad npm/Node built-in support. However, that does not prove the deployed Supabase Edge Runtime uses the same Deno/Node compatibility level or that all transitive TUF, certificate, Rekor and transparency-log verification APIs work there.
- Supabase docs still describe the Edge Runtime as Deno-based; a legacy Supabase page mentions Deno 1.46, which is not sufficient evidence for the current hosted runtime. Do not infer the deployed runtime version from local Deno or CLI versions.
- Decision: proceed with a non-production compatibility spike pinned to `sigstore@5.0.3` in an isolated test harness. Required proof before any production import: (1) dependency graph bundles under the same Supabase Edge Runtime version used by hosted functions; (2) a known-good public GitHub Artifact Attestation bundle verifies; (3) wrong issuer, wrong certificate identity, wrong subject digest, expired/untrusted certificate, missing transparency proof and modified predicate all fail closed; (4) no runtime network dependency beyond explicitly allowlisted Sigstore trust material; (5) cold-start, memory and CPU are acceptable. A package import or invalid-bundle rejection alone is not acceptance.
- Keep verifier out of production Edge Function imports until the above proof passes. Do not deploy, change function secrets, enable ingestion flags, or submit attestations. No new dependency has been added to production code.


## Isolated Sigstore-on-Deno compatibility spike — 2026-12-30

- Added `tests/sigstore-deno-compat.spec.ts`, importing the pinned official `npm:sigstore@5.0.3` package directly in Deno 2 and checking that the public `verify` export loads and rejects a malformed bundle. Wired the isolated test into the existing static-checks job immediately after Deno setup.
- This is deliberately a narrow runtime compatibility smoke test. It does NOT prove that a valid GitHub Artifact Attestation bundle verifies, that Supabase's hosted Edge Runtime matches GitHub Actions' Deno runtime, or that custom in-toto predicate claims are enforced. No production Edge Function imports or dependency manifests were changed.
- CI must pass before treating even this limited Deno npm compatibility check as validated. Next gates remain: real positive/negative bundle fixtures, exact certificate issuer/identity and subject digest policy, TUF/Rekor/CT proof verification, and a deployment-equivalent Supabase Edge Runtime test. Do not deploy, add permissions/secrets, enable OIDC ingestion flags, or activate workers.


## Sigstore Deno compatibility spike CI result — 2026-12-30

- CI #1554 (`52647688404`) and #1555 (`52647833233`) both completed with all three required jobs successful: `static-checks`, `deployed-test-smoke`, and `resend-postgres-isolated`. The new `deno test tests/sigstore-deno-compat.spec.ts` step therefore passed in the GitHub Actions Deno 2 runtime for both commits.
- Historical note for CI #1554/#1555 only: the optional OIDC proof was skipped and those runs established import compatibility plus malformed-bundle rejection. This limited result is superseded by the successful real-bundle verification in isolated workflow run #18 (`52650890793`) below. Supabase Edge Runtime compatibility remains untested.
- No production function imports, dependency manifests, permissions, secrets, feature flags, remote migrations, deployments or worker activation. Development task queue remains disabled.


## Real GitHub Artifact Attestation fixture — 2026-12-30

- Added an isolated workflow `.github/workflows/autonomiq-sigstore-fixture.yml` and verifier harness `scripts/sigstore/verify-attestation.ts` on `feature/auth-recovery-test`. The workflow runs only on that feature branch and only for its own workflow/harness paths. Its single job has `contents: read`, `id-token: write`, `attestations: write`, and `artifact-metadata: write`; no repository write, Supabase, deployment, secret, billing or production permission was added.
- GitHub `actions/attest@v4` has successfully created real signed attestations for a disposable JSON fixture, using the public-good Sigstore instance and publishing transparency-log entries to Rekor. One recorded run created repository attestation ID `88663724` and Rekor log index `4639144213` (workflow run `52650289572`). This confirms generation/signing/upload, not verification acceptance.
- The Deno verification attempts have not passed yet. Failures so far are test-harness/runtime permission issues (malformed source formatting, restricted environment enumeration, TUF home/cache/temp-file access), not a reported cryptographic rejection of the valid bundle. The workflow now sanitizes the environment so GitHub credentials are not inherited by the verifier, and scopes write access to the disposable runner temp paths.
- At this update, branch HEAD before the documentation commit was `caf3cf680aa45fc2487325f51354714641a5b04a`; branch checks #1574 were in progress and the newest Sigstore fixture run #14 was queued. Re-audit both before treating the test as complete.
- Historical next-step note superseded by the PASS section below: valid-bundle verification and the listed negative cases passed in workflow run #18. The remaining next gate is Supabase Edge Runtime compatibility in AUTONOMIQ-TEST; do not integrate into production or enable ingestion/queue/workers before that gate passes.


## Sigstore real Artifact Attestation verification — PASS (2026-12-30)

- Isolated workflow run #18 (`52650890793`) completed successfully on `feature/auth-recovery-test`. A genuine GitHub Artifact Attestation was generated for a disposable JSON fixture, signed by the GitHub Actions OIDC identity through the public-good Sigstore instance, recorded in Rekor, and uploaded to the repository.
- Evidence: repository attestation [88665656](https://github.com/ikerato/Autonomiq/attestations/88665656), Rekor log index [4639234088](https://search.sigstore.dev?logIndex=4639234088), subject SHA-256 `9e6a1ad9639abcd5a63c13245728e0a56f600735b788ff9caf0e50ab93d36bd9`, Actions artifact ID `18199855656` (short retention, disposable fixture + bundle).
- The pinned `sigstore@5.0.3` verifier ran in Deno 2 and successfully validated the real DSSE bundle, certificate, trusted-root/TUF chain and Rekor inclusion proof. The verified signer identity was exactly `https://token.actions.githubusercontent.com` with SAN `https://github.com/ikerato/Autonomiq/.github/workflows/autonomiq-sigstore-fixture.yml@refs/heads/feature/auth-recovery-test`.
- Negative tests all passed: wrong issuer; wrong workflow identity; wrong repository identity; mismatched signed commit claim; modified in-toto predicate; tampered DSSE signature; tampered transparency inclusion proof; GitHub CLI rejection of wrong signer workflow, wrong repository, wrong source commit and modified subject digest. Positive GitHub CLI verification enforced repository, signer workflow, predicate type, OIDC issuer, source ref and source digest.
- Important API detail: the verifier must pass the DSSE payload as a Node `Buffer` to select the `verify(bundle, data, options)` overload. Passing a plain `Uint8Array` causes the library to interpret it as options and ignore the third argument; this was corrected and the issuer/identity negative tests now prove the policy is enforced.
- This closes the real-bundle GitHub Actions/Deno verification gate only. It does NOT prove Supabase Edge Runtime compatibility. Next separate gate: execute the same pinned verifier and fixture against the actual Supabase Edge Runtime in AUTONOMIQ-TEST without production access or deployment; check TUF cache/temp storage/network behavior and the same positive/negative policy suite. Do not wire into production or enable the task queue/worker until that gate passes.
- Branch HEAD at this update: `b8304f12e59c62f2601cd1f0cd3c0ee0c804c957`. AUTONOMIQ branch checks #1579 were still in progress; recheck before claiming branch-wide CI is green.


## Supabase Edge Runtime compatibility gate — update 2026-12-30

- The real GitHub Artifact Attestation/Deno gate remains PASS (workflow #18; genuine bundle, pinned `sigstore@5.0.3`, TUF/Fulcio/Rekor, exact signer policy and negative fixtures).
- A separate local-only Supabase Edge Runtime job was added to `.github/workflows/autonomiq-sigstore-fixture.yml`. It creates a fresh temporary Supabase project on the GitHub runner, does not link a remote project, does not use a Supabase access token/project ref, copies only the disposable verifier fixture, and starts the local Edge Function with explicit `--no-verify-jwt`. It is not a deployment to AUTONOMIQ-TEST or production.
- First Edge Runtime attempt (workflow #21, run `52652071246`, commit `110d885e58edcf7e528254ba7595b831d528e735`): local stack and function serving succeeded, but the POST verification step failed. The captured job log did not expose a response body or useful worker error, so the cause is not yet established. Do not interpret this as a Sigstore verification failure or a runtime incompatibility finding.
- A diagnostic rerun is in progress as workflow #23 (run `52652441341`, commit `944a5cb991a6bdd7e6bbe19a7ed63e0129700b8f`). It adds curl verbose/headers, response-body and worker-log capture. At this documentation update, the attestation job is PASS and the local Supabase stack startup step is still running; the Edge verification step has not yet run.
- Branch checks #1588 on the same HEAD have completed their required static, isolated PostgreSQL and deployed TEST smoke jobs successfully; the overall run was still marked in progress at the time of this note. Optional real OIDC proof was skipped. No production workflow or deployment was triggered; TEST deployment workflows were skipped.
- Next: inspect workflow #23 after completion, diagnose the first failed boundary, correct only the local test harness/function, and rerun. Keep the queue, OIDC proposal ingestion, proposal submission and workers disabled. Do not claim Supabase Edge Runtime compatibility until the real bundle plus the complete positive/negative policy suite passes inside that runtime.


### Diagnostic rerun result and next attempt — 2026-12-30

- Workflow #23 (run `52652441341`, commit `944a5cb991a6bdd7e6bbe19a7ed63e0129700b8f`) has now completed with the real-attestation job PASS and local Edge Runtime verification FAIL. Local Supabase stack startup and `functions serve` both completed; the POST verification step exited non-zero. Despite adding curl headers/stderr/body and worker-log capture, the GitHub job log exposed no corresponding command output, so the exact failing command/runtime error remains undetermined.
- Added a diagnostic hardening pass for workflow #24: explicit Node.js 24 setup before request assembly, phase markers, command/version/file-size checks, captured diagnostics log, and upload of disposable worker/HTTP logs even on failure. This does not change any remote Supabase configuration or deploy any function.
- Workflow #24 (run `52652996113`, commit `d2252adc33150391cdeefb92c301fcbced3fc702`) is queued at this update. Wait for its result before modifying verifier policy or drawing conclusions about Edge Runtime compatibility.
- AUTONOMIQ branch checks #1588 passed on commit `944a5cb991a6bdd7e6bbe19a7ed63e0129700b8f`; later documentation-only commits and the diagnostic workflow change are undergoing their own CI. TEST deployment workflows were skipped.


### Root cause found: diagnostic failures were a fixture-path error, not Sigstore — 2026-12-30

- Downloaded and inspected the diagnostics and attestation artifacts from workflow #24 (run 52652996113). The uploaded artifact ZIP contains autonomiq-sigstore-attestation.json and autonomiq-sigstore-fixture.json directly at the extraction root; GitHub's artifact upload strips the common dist/ directory.
- The local Edge Runtime workflow incorrectly looked for both files under $RUNNER_TEMP/autonomiq-sigstore-fixture/dist/. Its preflight test -s therefore exited before request assembly and before the POST. The Edge Function did not receive the bundle. This explains the earlier #21/#23 symptoms as the same harness path defect; they were NOT Sigstore verifier failures and did NOT test compatibility.
- Corrected the workflow to read the files directly from $RUNNER_TEMP/autonomiq-sigstore-fixture/. A new run is triggered by the workflow change. The local Supabase stack and function-serving steps have succeeded, but actual Edge Runtime verification remains NOT YET TESTED until the corrected run reaches the POST and passes the positive/negative suite.
- Also aligned the fixture verifier with the already-proven Deno implementation: pass the DSSE statement payload as a Node Buffer to verify(bundle, data, options), and separately check the artifact's subject SHA-256 against the bytes. The negative suite now has nine asserted outcomes, including explicit wrong commit and wrong predicate repository checks.


### CI and corrected local Edge Runtime run — 2026-12-30

- AUTONOMIQ branch checks #1596 (run 52653553272) completed SUCCESS on commit 762f7242a8a0ef3e835bfbf9e306797f27a33a24. Static checks, isolated PostgreSQL/integration tests and deployed TEST smoke passed; optional live OIDC proof was skipped.
- The first run after correcting artifact extraction paths is Sigstore workflow #28 (run 52653449007, commit 437c4e4219f752c36fa57ef36edf1e10835e7da0). Its genuine attestation generation and Deno verification job completed SUCCESS, including the negative checks. The local Edge Runtime job has started; at this update it is still in the local Supabase stack startup step. No Edge verification result yet.
- TEST deployment workflows triggered by these commits were skipped; no production deployment occurred.


### Supabase Edge Runtime: TUF initialization restriction identified — 2026-12-30

- Workflow #28 (run 52653449007) passed the real Artifact Attestation/Deno job, downloaded the bundle correctly, started Supabase Edge Runtime 1.82.0 (Deno 2.1.4), served the local function and sent the POST. The verifier then failed with `PermissionDenied: Deno.mkdirSync is blocklisted on the current context` inside `@sigstore/tuf@5.0.2` `initTufCache()`.
- Root cause is now specific: Supabase permits synchronous filesystem APIs during module initialization only; they are blocklisted inside request handlers. The Sigstore verifier lazily constructs its TUF client on the first `verify()` call, which happened inside the request handler and attempted to create the cache directory.
- Supabase documentation: https://supabase.com/docs/guides/functions/ephemeral-storage (sync filesystem APIs only during initial script evaluation). Sigstore source: https://github.com/sigstore/sigstore-js/blob/main/packages/tuf/src/client.ts (`TUFClient` initializes cache synchronously; it skips mkdir/copy when cache structure and root already exist).
- Fix committed in `tests/fixtures/sigstore-edge-runtime/index.ts`: import the exact transitive `npm:@sigstore/tuf@5.0.2` package and call `await initTUF({ cachePath: TUF_CACHE })` at module top-level, so cache directory/root are initialized during worker startup. The request handler then reuses that preinitialized cache; no filesystem sync setup should be needed inside the request. This is test-only and does not change deployed functions.
- Workflow #29 (run 52654214491, commit 393d87fbdff8009f4b846de0d2a2dea0f19f1983) is now running to validate this approach. Edge Runtime compatibility remains NOT PROVEN until the real bundle verifies and all nine negative outcomes pass inside the runtime.


### TUF warm-up lifecycle refinement — 2026-12-30

- Follow-up to the module-startup cache fix: the initial implementation awaited `initTUF()` at module top-level, which also waits for remote TUF metadata refresh before the function begins serving requests. To avoid delaying worker readiness on network I/O, the fixture now calls `initTUF({ cachePath: TUF_CACHE })` during module evaluation without awaiting it, then awaits the returned promise asynchronously at the start of the request handler.
- This preserves the critical boundary: the TUF client constructor synchronously creates/seeds the cache during module evaluation (the phase where Supabase permits sync filesystem APIs); network refresh remains asynchronous and is awaited before `verify()`. The change is test-only. New workflow run will validate this lifecycle.


### Supabase TUF cache: use native Deno seeding, not Node fs — 2026-12-30

- Workflow #29 (run 52654214491) confirmed that calling the official `initTUF()` at module evaluation is still insufficient: the TUF package seeds its embedded root through Node `fs.writeFileSync`, which reaches `Deno.openSync`; Supabase blocks that API in the Edge worker. The function therefore failed before becoming ready, and no verification request was processed.
- Revised the test-only strategy: import the embedded `seeds.json` from the exact pinned official package `npm:@sigstore/tuf@5.0.2/seeds.json`, then create the cache directory and write its root/targets using Supabase-supported native `Deno.mkdirSync` and `Deno.writeFileSync` during module evaluation. This avoids Node `fs` sync calls. When `sigstore@5.0.3` constructs its TUF client inside the request, the cache and root already exist, so `initTufCache`/`seedCache` should skip blocked mkdir/write operations; TUF metadata refresh and target reads remain asynchronous.
- This approach is still experimental until workflow #31 passes. It uses the official package's embedded root, not a user-provided or downloaded trust root. Do not patch around or disable Edge Runtime filesystem restrictions.


### Branch CI and TUF cache seeding validation — 2026-12-30

- AUTONOMIQ branch checks #1601 (run 52654871728) completed SUCCESS on commit 206f228d4dcf54dd194f4d1121b85570fc7897fb: static checks, isolated PostgreSQL/integration tests and deployed TEST smoke passed; optional live OIDC proof was skipped.
- Sigstore workflow #30 (run 52654616630) passed genuine attestation generation/Deno verification, but its local Edge job remains in the function-serving readiness step; this run uses the intermediate Node-based initTUF seeding attempt and is not the final native-Deno test.
- Workflow #31 (run 52654871626) is queued for the new native-Deno cache seeding approach. No Edge Runtime compatibility claim until #31 completes the real POST and nine negative cases.


### Intermediate TUF initialization attempt closed — 2026-12-30

- Workflow #30 (run 52654616630) has completed FAIL before serving the function. Its diagnostic log confirms the same restriction: `@sigstore/tuf@5.0.2` `seedCache()` calls Node `fs.writeFileSync`, which reaches blocked `Deno.openSync`. This rules out the `initTUF()` approach, whether awaited at module load or deferred as a promise.
- The current candidate is workflow #31: seed the pinned package's official embedded root and target files with native Deno filesystem APIs during module evaluation, avoiding the Node `fs` compatibility layer entirely. #31 remains pending at this update.


### Edge Runtime verifier architecture pivot — 2026-12-30

- Workflow #31 (run 52654871626) passed local Supabase stack startup and served the test function. The POST reached TUF initialization, but the manually seeded `root.json` failed TUF bootstrap with `root was signed by 0/3 keys`. This is not a successful Sigstore verification; the nine bundle-negative cases were not reached.
- To avoid relying on the blocked Node `fs` cache path or weakening Supabase restrictions, workflow #32 now tests the lower-level official Sigstore verifier packages directly: `@sigstore/verify@4.1.5`, `@sigstore/bundle@5.0.1`, and `@sigstore/protobuf-specs@0.5.2`. It loads the official `trusted_root.json` target from the pinned `@sigstore/tuf@5.0.2` package seed and constructs `TrustedRoot` → `toTrustMaterial` → `Verifier`, with exact issuer/SAN policy. This removes the runtime TUF cache/filesystem requirement while retaining official certificate, DSSE signature, Rekor inclusion and identity verification.
- Security qualification: this is a pinned trust-root snapshot, not live TUF refresh. Before production use, AUTONOMIQ must define a controlled trust-root update process (pin/version/provenance, validity monitoring, review and rollout) and fail closed on stale or invalid trust material. Do not silently accept user-supplied roots.
- Workflow #32 (run 52656201625, commit 2bd7ed791505e968baed5c43f167d411d91aeeb6) is in progress. Its Deno/GitHub Artifact Attestation stage has generated and verified the real bundle; the Edge Runtime stage is pending/running. No compatibility claim until the real bundle and all nine negative outcomes pass inside Supabase Edge Runtime.


### Branch CI #1605 and direct verifier run #32 — 2026-12-30

- AUTONOMIQ branch checks #1605 (run 52656201658) completed SUCCESS on commit 2bd7ed791505e968baed5c43f167d411d91aeeb6: static checks, isolated PostgreSQL/integration tests and deployed TEST smoke passed; optional live OIDC proof was skipped.
- Sigstore workflow #32 (run 52656201625) passed genuine Artifact Attestation generation, Deno verification and GitHub CLI identity/digest checks. Its local Edge Runtime job is still running through Supabase stack startup; the direct `@sigstore/verify` core has not yet been invoked at the time of this note.


### Direct verifier Edge Runtime result and policy correction — 2026-12-30

- Workflow #32 (run 52656201625) reached the local Supabase Edge Runtime, loaded the pinned official `trusted_root.json`, and successfully verified the genuine GitHub Artifact Attestation with `@sigstore/verify` (certificate chain, signer issuer/SAN, DSSE signature and transparency proof). The function then failed at the first negative test, `wrong_issuer`, because the fixture still passed the high-level `sigstore` option names (`certificateIssuer`/`certificateIdentityURI`) instead of the lower-level `Verifier` policy shape (`extensions.issuer`/`subjectAlternativeName`). This is a test-policy mapping error, not a failure of positive cryptographic verification.
- Corrected the negative fixtures to use the documented `Verifier` policy fields. The next run (#33, triggered by commit `923297f297b8291c24fff803cd7ef26bd1a7d94f`) must demonstrate rejection of all nine negative cases before the Edge Runtime gate is green.
- Positive Edge Runtime verification is now demonstrated once with a pinned trust-root snapshot. Production adoption remains gated on complete negative coverage and a controlled trusted-root refresh/provenance/validity process.


### Supabase Edge Runtime direct-verifier gate PASS — 2026-12-30

- Workflow #33 (run 52656811292, commit 923297f297b8291c24fff803cd7ef26bd1a7d94f) completed SUCCESS. The actual Supabase Edge Runtime 1.82.0 / Deno 2.1.4 accepted the genuine GitHub Artifact Attestation and verified the pinned official trusted-root material, Fulcio certificate chain, exact issuer, exact workflow SAN, DSSE signature and Rekor inclusion proof.
- All nine negative outcomes were independently rejected: wrong issuer, wrong workflow, wrong repository identity, modified predicate, modified signature, modified transparency proof, modified subject digest, wrong source commit, and wrong predicate repository. The function returned `verified: true` and `rejected.length === 9`.
- Report-label correction: this test uses a pinned trusted-root snapshot from `@sigstore/tuf@5.0.2/seeds.json`, not live TUF metadata refresh. The next workflow #34 (commit `e777015394b81b79c7002f7e59978d8aeb37df3c`) asserts this mode explicitly in the JSON result. It is a rerun/metadata-accuracy check, not a new cryptographic design.
- This closes the direct official verifier compatibility gate in the local Edge Runtime. It does NOT mean the complete sandbox evidence pipeline is finished: Docker host evidence is still `host_observed_unverified`, OIDC proposal ingestion is disabled, and no worker/queue executes. Production use requires a controlled trust-root snapshot update process with package pin/provenance, validity/expiry monitoring, review and rollout; stale or invalid roots must fail closed.
- No remote Supabase project link, token, deployment, migration, production write, or paid service was used.


### Follow-up report integrity reruns — 2026-12-30

- Clarification to the previous entry: the trust-root label-only rerun is workflow #34 (run 52657167579, commit e418fe336dd126bd05fb4ed827765ce12a7c7a0b); it is in progress. Workflow #35 (run 52657199108, commit e777015394b81b79c7002f7e59978d8aeb37df3c) adds an explicit CI assertion that the result reports `trustRootUpdateMode=pinned_snapshot_not_live_tuf` and nine rejected cases; it is queued.
- AUTONOMIQ branch checks #1608 (run 52656811306) completed SUCCESS on commit 923297f297b8291c24fff803cd7ef26bd1a7d94f. Required static, isolated PostgreSQL/integration and deployed TEST smoke jobs passed; optional OIDC identity proof was skipped.


## Sigstore verifier gate closure — 2026-12-30

- CI #33 (run 52656811292), #34 (52657167579) and #35 (52657199108) all completed SUCCESS. The actual local Supabase Edge Runtime accepted a real GitHub Artifact Attestation and rejected nine independent negative cases.
- CI #35 asserted the result metadata: `trustRootSource=@sigstore/tuf@5.0.2/seeds.json:trusted_root.json` and `trustRootUpdateMode=pinned_snapshot_not_live_tuf`. This is a pinned official trust-root snapshot, not live TUF refresh.
- Branch checks #1611 (run 52657199112) completed SUCCESS; optional OIDC proof was skipped. No remote Supabase project link, token, deployment, migration, production write or paid service was used.
- Next safe work: design controlled trust-root package provenance, expiry/validity monitoring, isolated refresh, review and rollout; then integrate the verifier with host-side Docker evidence and OIDC proposal policy. Keep ingestion, queue and workers disabled until end-to-end gates pass.


## Trust-root lifecycle policy

Use `docs/SIGSTORE_TRUST_ROOT_LIFECYCLE.md` as the operational policy for exact dependency pins, npm registry signature/provenance audit, TUF metadata expiry checks, controlled update/review, rollback and fail-closed behavior. CI #1 (run `52659011412`) completed successfully. A green audit is not permission to deploy or activate OIDC ingestion, queue, writer or workers.



## CI #39 — host Docker evidence signed by GitHub and verified in Edge — 2026-12-30

The host coordinator now produces a canonical envelope from a real Docker create/inspect pre-start check. GitHub Artifact Attestations signs that exact file, and the same bundle is verified inside a disposable local Supabase Edge Runtime. CI #39 (`52729486563`) passed; all nine negative cases were rejected. The container was not started and was removed. CI #1632 (`52729486529`) passed the three required branch checks.

This test uses the isolated Sigstore fixture workflow identity. It is not accepted by the OIDC proposal-ingest policy, which remains pinned to `autonomiq-development-agent.yml`. Next gate: move the real host-attestation path into that dedicated workflow and verify OIDC token plus Sigstore bundle in the same local-only run. Do not copy the workflow to `main`, dispatch it, call remote Supabase, or enable ingestion without the required owner authorization.


## Gate OIDC same-run — 2026-12-30

El workflow `.github/workflows/autonomiq-development-agent.yml` está preparado para probar en el mismo run el token OIDC, evidencia Docker pre-start y Artifact Attestation Sigstore dentro de Edge Runtime local. El token es efímero, se guarda solo en runner temp y se elimina; el bundle no incluye el token. CI #1644 pasó 3/3 jobs obligatorios y el test de contrato.

No declarar el gate como validado en vivo: el workflow dedicado no se ha podido despachar porque GitHub exige que `workflow_dispatch` esté registrado en la rama por defecto. No modificar `main` sin aprobación del propietario. No habilitar ingesta, queue, writer ni workers mientras no se complete la ejecución real y la posterior revisión de replay/owner policy.


## Hardening de token OIDC efímero — CI #1649 — 2026-12-30

Preparar primero Supabase Edge Runtime local; después solicitar un único token OIDC y usarlo inmediatamente para el mismo-run proof. El token queda en `RUNNER_TEMP` con modo 0600, nunca en artifacts, y se elimina con `if: always()`. Timeout del job: 25 minutos para el stack local. CI #1649 pasó 3/3 checks obligatorios, pero el workflow dedicado sigue sin dispatch real. No modificar `main` ni habilitar ingesta para sortear esta limitación.


## Fuente de verdad y estado de los gates criptográficos — CI #1650 — 2026-12-30

Al retomar trabajo, consultar refs actuales en GitHub; no confiar en SHA guardados en el roadmap. Estado auditado: feature `3c32729d61ceb65ccf8989b01468ca92fe012727`; main `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`; CI #1650 3/3 required success; optional OIDC job skipped.

No repetir como pendiente la compatibilidad Sigstore-Edge: ya pasó con bundle real en CI #33–#35 y #39, incluyendo nueve negativos. Lo pendiente es únicamente el workflow integrado OIDC + Docker host evidence + Sigstore + Edge en un mismo run. No se ha despachado por el requisito de GitHub de registrar `workflow_dispatch` en la rama por defecto. No publicar/cambiar `main` para desbloquearlo sin aprobación.

El ledger de replay (JTI y run ID/attempt únicos) existe en migración y RPC con pruebas, pero la ingesta está feature-gated y no debe activarse. Mantener queue, writer y workers apagados.


## Limpieza del Edge Runtime local — 2026-12-30

El workflow integrado debe detener el Supabase local mediante `supabase stop --no-backup` en un paso `if: always()`. El test de contrato exige este teardown. CI #1653 está en curso; no dar por validado el cambio hasta que todos los jobs obligatorios terminen correctamente.


## Resultado CI #1653 — 2026-12-30

CI #1653 terminó SUCCESS, 3/3 trabajos obligatorios. El contrato del workflow integrado, incluido `supabase stop --no-backup` en `if: always()`, pasó. La prueba OIDC opcional se omitió. No marcar el gate OIDC+Docker+Sigstore+Edge como validado en vivo: el workflow dedicado no se ha despachado.


## Activación segura del workflow integrado mediante reusable workflow — 2026-12-30

No se necesita publicar el workflow en `main`. El caller existente `autonomiq-checks.yml` invoca el reusable `autonomiq-development-agent.yml` solo cuando el commit de `feature/auth-recovery-test` contiene `[run-live-oidc-sigstore-edge]`. El token debe demostrar `workflow_ref` exacto del caller y `job_workflow_ref` + `job_workflow_sha` exactos del reusable workflow. El signer Sigstore debe ser el reusable workflow.

CI #1670 pasó 3/3 trabajos obligatorios y validó los contratos, tests de identidad reusable, evidencia Docker y Sigstore. La ejecución integrada real aún no se ha disparado. Al hacer el commit de activación, revisar el job reusable por separado; no habilitar ingesta, queue, writer ni workers aunque el proof sea verde.


## Diagnóstico y corrección de la primera ejecución OIDC real — 2026-12-30

En CI #1671 el job reusable inició Edge local y descargó la imagen Docker fijada, pero la comprobación estricta del endpoint OIDC rechazó su URL antes de pedir el token. Se amplió la validación para admitir HTTPS por puerto implícito o 443 explícito, conservando el host exacto y los controles anti-redirect/credenciales. Los mensajes de error solo deben exponer metadatos sanitizados.

También se evita imprimir claves locales efímeras: redirigir `supabase start` a un log temporal y enmascarar `sb_publishable_` y `sb_secret_` en el tail de errores. No es una credencial remota, pero no debe quedar en logs de Actions. Repetir el workflow solo tras pasar CI estático; no activar side effects remotos.


## Hito de attestation real y siguiente gate de rechazo negativo — 2026-12-30

CI #1678 completó una prueba real de extremo a extremo en entorno local efímero: GitHub OIDC → evidencia Docker pre-start → Artifact Attestation real → verificación del mismo token/evidencia/bundle dentro de Supabase Edge Runtime. Los 3 jobs obligatorios y el job integrado terminaron correctamente. El artefacto de auditoría se conservó; el token temporal se eliminó y Supabase local se detuvo. La evidencia se vinculó al commit probado y su digest canonicalizado coincide con el subject firmado.

No habilitar workers. Antes de avanzar, exigir que la misma prueba Edge rechace por separado mutaciones de evidencia/digest, repositorio, commit, workflow, run ID, subject digest, firma y transparencia. La prueba debe fallar si cualquiera de esos casos es aceptado.\n\n## Recuperación de continuidad — CI #1678–#1694 (2026-12-30)\n\nEl resultado integrado #1678 se verificó contra jobs, logs y artefacto. El contenedor Docker solo se creó e inspeccionó en pre-start; no se inició. La evidencia demuestra OIDC real, binding caller/callee, Artifact Attestation real y verificación del mismo bundle dentro de Supabase Edge Runtime local. No demuestra ejecución del worker, limpieza post-ejecución ni un workspace de solo lectura (el bind /workspace constaba RW).\n\n#1685 rechazó 7/8; rootHash era redundante. #1689 falló con el ensayo proof-only y se revirtió. HEAD #025366a corrige la mutación para cambiar hashes[0], un nodo de audit path. CI #1694 pasó los tres jobs obligatorios; el job integrado no se repitió. Siguiente paso: una sola ejecución integrada con [run-live-oidc-sigstore-edge], exigiendo positivo válido y 8/8 rechazos. Mantener TEST remoto, ingesta, queue, writer y workers apagados.\n\nLa rama está 2853 commits ahead y 5 behind de main. No hacer rebase/merge automático; main permanece intacta.\n

## CI #1694 — OIDC + Docker + Sigstore + Edge, prueba positiva y 8 negativas superadas (2026-12-30)

- Run `52777052269`, commit de código `025366aa27e50188145fdfe3570adb6613932e22`: 3/3 jobs obligatorios y el job reusable integrado SUCCESS.
- GitHub emitió un OIDC real. Se verificaron identidad del caller y reusable callee, SHA exacto, evidencia Docker pre-start, Artifact Attestation real y el mismo token/evidencia/bundle dentro del Supabase Edge Runtime local desechable.
- Resultado del Edge: `verified=true`, `oidcVerified=true`, `dockerEvidenceVerified=true`, `sigstoreVerified=true`, `negativeCasesPassed=8`. Rechazó las ocho manipulaciones: digest de evidencia, repository, commit, workflow, run identity, subject digest, firma y nodo de Merkle `inclusionProof.hashes[0]`.
- Artefacto ID `18252960071`, nombre `autonomiq-live-oidc-sandbox-proof-52777052269-1`, vence 2027-01-06 15:08:35 UTC. Evidencia canonical SHA-256 `0dd3a073ee99b0e59125ff73508428779b71d227a640c45774b1218954907aca`; coincide con el digest del subject firmado. Predicate y evidencia apuntan al commit `025366a...`, run `52777052269` y workflow reusable esperado.
- La inspección Docker confirmó red none, rootfs read-only, usuario 1000:1000, CapDrop ALL, no-new-privileges, 256 MiB, 1 CPU y 64 PIDs. **El contenedor permaneció created/not started y el bind mount /workspace fue RW**: prueba pre-start, no ejecución aislada de código. No afirmar que el agente ya ejecute tareas.
- El token OIDC se eliminó de RUNNER_TEMP y Supabase local se detuvo. `executionAllowed=false`, `sideEffectsPerformed=false`. Los workflows de deploy de email y webhook del mismo push quedaron skipped. No se llamó a Supabase remoto ni hubo despliegues.
- Fallos históricos conservados: #1685 rechazó 7/8 al mutar el campo redundante rootHash; #1689 falló con el ensayo proof-only y se revirtió. La corrección actual muta un nodo real del audit path y quedó validada en #1694.

**Siguiente bloque técnico:** diseñar y validar el ciclo de ejecución real del sandbox sin activar writer/queue/workers: checkout inmutable/read-only para el worker, scratch workspace aislado con permisos mínimos, start/exit/timeout observables desde host, limpieza comprobable y atestación del ciclo completo. Mantener la ingesta OIDC feature-gated y no aplicar migraciones/despliegues remotos.


## CI #1694 — live OIDC/Sigstore gate cerrado; sandbox execution pendiente (2026-12-30)

CI #1694 (`52777052269`, code SHA `025366aa27e50188145fdfe3570adb6613932e22`) terminó SUCCESS: 3/3 jobs obligatorios y job reusable integrado SUCCESS. El mismo Edge Runtime local verificó OIDC real, caller/callee, evidencia Docker pre-start y Artifact Attestation; aceptó el bundle original y rechazó las ocho mutaciones, incluida `inclusionProof.hashes[0]`. Artefacto `18252960071`; evidencia canonical SHA-256 `0dd3a073ee99b0e59125ff73508428779b71d227a640c45774b1218954907aca` coincide con el subject firmado. Token eliminado y Supabase local detenido; sin efectos remotos.

Límite explícito: Docker container quedó `created` sin iniciar y `/workspace` mount RW. No existe aún prueba de ejecución aislada del worker. El siguiente bloque es diseño y contrato offline de ciclo completo de ejecución sandbox: source inmutable/read-only, scratch separado, start/exit/timeout y cleanup comprobados, evidencia host-bound. No habilitar writer/queue/workers ni ingesta remota.

## Regla de ejecución: un único agente (2026-12-30)

Toda tarea futura se ejecuta secuencialmente por un único agente/worker. Nunca despachar agentes paralelos. Seleccionar una sola tarea, permitir como máximo una llamada concurrente y un workspace efímero. Los roles internos son fases del mismo agente. El dispatcher multi-agent no se usa.

No realizar llamadas de modelo mientras `EXECUTION_HARD_LOCKED=true` o la cuota gratuita no esté verificada y autorizada. Sin fallback pagado ni reintentos por agotamiento. El tope técnico previsto es 3 llamadas/run y 3/día, pero el consumo actual permitido es cero. El diff no se aplica al checkout fuente y ninguna promoción se hace sin aprobación humana. Ver `docs/SINGLE_AGENT_EXECUTION_POLICY.md`.


## Gate de lifecycle y cleanup (2026-12-30)

No repetir la construcción de snapshot/workspace/patch ni el validador read-only existente. El nuevo contrato host-side `sandbox_lifecycle_evidence.cjs` vincula commit, hash container, inspección pre-start, inspección post-run, outcome y cleanup. `isolated_validation_runner.cjs` verifica la ausencia real del contenedor con `docker inspect` después de `docker rm --force`, y verifica cidfile y temp-root. Falta de post-run evidence tras timeout/cancelación = ciclo incompleto y bloqueado.

Perfil actualizado a 33 pruebas; CI #1711 ya pasó runner contract, sandbox bounded validation y E2E de workspace. Esperar 3/3 jobs antes de cerrar. No habilitar agente/model calls, writer, queue ni workers.


## CI and interruption classification correction (2026-12-30)

Correction to the previous status note: CI #1713 (run ID `52780649480`, HEAD `695106b3...`) completed with all three required jobs SUCCESS: `static-checks`, `resend-postgres-isolated`, and `deployed-test-smoke`. The two optional OIDC jobs were skipped by design. That version's required CI gate is green.

A follow-up change added `classifySandboxExecution()` to the real runner path. Lifecycle tests now cover successful exit, non-zero exit, ETIMEDOUT + SIGTERM, SIGKILL, and host error without signal. The allowlisted profile remains at 33 tests; no duplicate test or sandbox rebuild was introduced. Test commit: `ff685c8a3c2b45b69731c2c3d12ce4a18695b14b`; its CI result is pending.

There is still no separate explicit stop command: on timeout/interruption cleanup uses `docker rm --force` and independently verifies absence; missing post-run inspection keeps the lifecycle blocked/incomplete. The added test validates classification only, not a real Docker daemon timeout. Model execution remains disabled.


## Timeout/cancellation gate — closed (2026-12-30)

The existing lifecycle test now exercises the host runner end-to-end with mocked Git/Docker for timeout and cancellation. Required order is start → `docker rm --force` → independent `docker inspect` confirming absence. Cidfile and workspace removal must be verified. Without post-run inspection, evidence remains incomplete and the runner blocks. The Node slim image has no Git, so the test mocks host Git commands rather than installing Git into the sandbox.

CI #1730 / `52783607214` passed 3/3 required jobs. The bounded 33-test Docker validation and workspace E2E passed. Keep model calls, writer, queue and workers disabled. Next: audit selector/queue consumption of the single-worker policy before any activation.


## Single-worker policy consumption gate — closed (2026-12-30)

Use the canonical `DEFAULT_SINGLE_WORKER_POLICY_INPUT` from `single_worker_execution_policy.cjs`. Bootstrap, read-only snapshot and task selector now share it. Snapshot and selector reject multi-worker settings; sandbox entrypoint checks one agent/one concurrent call/zero model calls; host runner independently validates the returned policy. Queue remains disabled and no task is selected.

CI #1740 / `52784892399` passed 3/3 required jobs, including 33-test bounded Docker validation and workspace E2E. Next: audit proposal workspace path/write boundaries and verify the proposal pipeline cannot bypass selector or mutate source checkout. Do not enable model calls or workers.


## Owner approval binding audit — closed without enabling promotion (2026-12-30)

The server handler loads a persisted review; browser-supplied proposal payloads are rejected. It verifies active platform-owner identity, pending task and allowed path, recalculates the canonical proposal SHA-256 including unified diff and base SHA, and signs the approval scope to the authenticated owner. The nonce is stored hashed and consumed atomically; replay, expiry, tampering and owner substitution are rejected by Deno/SQL tests.

Issuing/consuming approval still returns `executionAllowed=false`; it does not apply diffs, write source, commit, push or deploy. Do not treat approval consumption as promotion permission. CI #1743 passed 3/3 required jobs; later docs-only commits were skipped. Main unchanged.

Next: design a separate disabled promotion operation with exact consumed-approval/proposal hash binding and HEAD/task revalidation. Temporary branch only; push/merge/deploy require separate explicit authorization.


## Promotion preflight — verified but non-executable (2026-12-30)

The approval issuer and Node contract now agree on a five-minute lifetime. Successful nonce consumption returns a receipt bound to review ID, approval ID, proposal hash, diff hash, repository/branch/base SHA/path, authenticated owner and consumed timestamp.

`buildPromotionPreflight` verifies that receipt against the proposal/review, requires current HEAD to equal approved base SHA, requires a pending task and allowed path, and rechecks the single-worker policy. It only returns `preflight_passed_disabled`; promotionAllowed and executionAllowed remain false, with zero files/commits/push. Treat this as structural validation only. A future server endpoint must re-query the persisted nonce ledger and all authorization facts itself; never trust a client-supplied receipt.

CI #1755 / `52788002244` passed 3/3 required jobs. The real seeded task `DEVAGENT-001` is currently blocked by migration, so no real approval is eligible; synthetic tests use pending tasks. Do not unblock or enable endpoint without explicit authorization.

Next: server-side disabled promotion revalidation and explicit owner provisioning/task-unblock design. No writes or external actions.


## Server-side promotion preflight — read-only and disabled (2026-12-30)

The new `platform-promotion-preflight` Edge handler independently checks authenticated active owner, stored review integrity, proposal/diff hashes, pending task and allowed path, atomically consumed/unexpired approval ledger entry bound to owner and proposal, and current GitHub branch HEAD == approved base SHA. It returns only `preflight_passed_disabled`; it cannot write files, create commits, push, merge or deploy. It is disabled by default and was not deployed.

Deno tests cover disabled-by-default, valid read-only preflight, blocked task, unconsumed nonce, owner substitution, stale HEAD and extra input. CI #1761 passed 3/3 required jobs.

The real DEVAGENT-001 row is still blocked; the valid case uses a synthetic pending fixture. Do not provision owner, unblock task or enable endpoint without explicit authorization. Main unchanged; no model calls or external side effects.


## Persisted review hash and JSONB canonicalization — closed (2026-12-30)

Review-record SHA-256 is now calculated and verified with recursive canonical JSON (sorted object keys, array order preserved) in Node and Edge. This prevents a false integrity failure when PostgreSQL JSONB returns object keys in a different order. Owner approval and promotion preflight both verify the persisted record hash. Tests simulate recursive JSONB key reordering and retain tamper rejection.

CI #1770 / `52814073029` passed 3/3 required jobs, including Node and Deno tests and Edge type-check. No endpoint activation, owner provisioning, task unblock, model calls or external side effects. DEVAGENT-001 remains blocked.


## Promotion preflight: bounded input and additional rejection tests (2026-12-30)

The preflight handler now enforces a 4,000-byte request limit while streaming, cancels oversized bodies and rejects invalid UTF-8. It no longer buffers an unbounded chunked body before checking size. Added tests for expired approval, future consumed_at, mismatched approval ID, missing owner membership, GitHub API failure and oversized input. CI #1774 passed 3/3 required jobs.

Keep endpoint disabled and DEVAGENT-001 blocked. No model calls or external effects.


## Owner approval migration privilege contract (2026-12-30)

A required CI test now asserts RLS, least-privilege service_role grants, SECURITY DEFINER/search_path safety, function EXECUTE revocation for public/anon/authenticated, active-owner checks, atomic one-use/unexpired nonce consumption and task/path scope trigger. CI #1777 passed 3/3 required jobs. No remote migration or endpoint activation.


## OIDC ingestion: sandbox tampering, run replay and request-size tests (2026-12-30)

Added Deno rejection coverage for changed Docker network isolation, evidence bound to a different workflow run and oversized streamed envelopes. Added migration contract checks for JTI/run-attempt uniqueness and final Sigstore-bound RPC arguments, signer identity and old-signature retirement. CI #1781 passed 3/3 required jobs. The tests are synthetic/offline and do not prove live Supabase ingestion. Keep endpoints disabled and DEVAGENT-001 blocked.


## Bind preview provenance to the exact source snapshot (2026-12-30)

Review-record creation now requires `baseFile`, reruns the preview engine against the exact base blob and unified diff, and rejects a supplied preview that differs—even if its proposed Git blob SHA is internally valid. The dry-run pipeline passes the base snapshot. CI #1787 passed 3/3 required jobs, including the regression for forged preview content. Edge ingestion still does not independently fetch/reconstruct the base blob; owner review must show both diff and preview.


## Owner review packet before approval (2026-12-31)

Call the owner approval endpoint with `action: "inspect"` to obtain the persisted proposal, exact unified diff, preview content and proposal/record/diff/blob hashes. Render the diff and preview together before presenting a separate explicit approval action. Inspection is read-only and must not issue/consume a nonce. The handler validates the preview's Git blob SHA-1 and hunk count. CI #1795 passed 3/3 required jobs. The Owner Control Plane UI is not yet connected; do not imply a human has reviewed a packet merely because inspection succeeded.
