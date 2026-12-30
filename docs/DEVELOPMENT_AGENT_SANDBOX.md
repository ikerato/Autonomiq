# AUTONOMIQ Development Agent — política de sandbox

Última revisión: 2026-12-29
Estado: sandbox de validación read-only implementada; el runner comprueba también la configuración real con `docker inspect` desde el host. CI #1282 terminó con 3/3 jobs success, incluida la inspección real del contenedor; no existe todavía un runner escritor ni ejecución de tareas de IA.

## Objetivo y límites

Aislar cualquier futuro agente de desarrollo para que trabaje únicamente sobre un checkout efímero de `feature/auth-recovery-test`, sin acceso a producción, secretos, credenciales Git, datos de clientes ni servicios externos. La sandbox read-only ya se ejecuta en CI para validar contratos; todavía no permite modificar archivos ni ejecutar tareas reales del agente.

## Separación obligatoria de jobs

- El CI de validación existente conserva `permissions: contents: read`.
- Cualquier futuro job del agente debe ser independiente de `deployed-test-smoke`, de jobs con secretos y de workflows de deploy.
- No pasar secretos, variables de entorno sensibles, tokens de GitHub, credenciales Supabase, claves Gemini, Resend, Stripe, Meta o Google al job/contendor del agente.
- Los pasos `actions/checkout` del workflow de comprobaciones deben usar `persist-credentials: false`; el checkout no debe dejar un token de GitHub en `.git/config`.
- No montar `$HOME`, `~/.ssh`, `~/.config`, el socket Docker, el directorio del host ni rutas que contengan credenciales.
- No usar un PAT ni un token de escritura para crear commits. La promoción de un diff debe ser un paso separado, revisable y expresamente autorizado.

## Perfil mínimo del contenedor futuro

El diseño objetivo para una ejecución Linux efímera:

- Imagen base mínima, mantenida y fijada por digest; no usar etiquetas flotantes.
- Usuario no root y UID/GID explícitos.
- `--network none` durante análisis y edición; cualquier acceso posterior a modelo requiere un canal separado, con proveedor y dominio autorizados, presupuesto/cupo verificados y aprobación expresa.
- Sistema de archivos raíz de solo lectura; `tmpfs` limitado para temporales.
- Único bind mount escribible: checkout efímero dedicado a la tarea. No montar el checkout principal ni el workspace del host.
- `--cap-drop ALL`, `no-new-privileges`, seccomp por defecto, sin modo privileged, sin dispositivos del host y sin socket Docker.
- Límites explícitos de CPU, memoria, procesos, espacio temporal y duración.
- El checkout contiene únicamente la rama/commit de trabajo y archivos necesarios; no contiene secrets ni datos reales.
- No ejecutar comandos arbitrarios proporcionados por el modelo. Las pruebas permitidas se seleccionan desde perfiles versionados y allowlisted fuera de la respuesta del modelo.
- El contenedor se destruye al terminar; solo se exporta un diff como artefacto no confiable, nunca se aplica automáticamente.

Distinción de implementación: el runner actual `scripts/development-agent/isolated_validation_runner.cjs` crea un contenedor efímero con imagen fijada por digest, red `none`, raíz read-only, usuario no-root, `cap-drop ALL`, `no-new-privileges`, límites de CPU/memoria/PIDs, `/tmp` limitado y checkout montado como `readonly`. El perfil `node-contract-only` ejecuta únicamente tests allowlisted. El bind mount escribible descrito arriba pertenece a una futura fase de writer y NO existe en el runner actual. Esta validación ocurre en GitHub Actions; no implica un servicio persistente ni un despliegue en Supabase/producción.

## Flujo futuro de una tarea

1. Un despachador confiable valida repositorio, rama, ID, estado, allowlist y aprobación.
2. Crea un checkout temporal a partir de un SHA fijado; comprueba que no hay symlinks peligrosos ni archivos sensibles.
3. Ejecuta el agente en contenedor aislado sin red, sin credenciales y con límites del sistema.
4. Recoge únicamente diff, lista de archivos, logs sanitizados y métricas. Rechaza binarios, archivos grandes, rutas fuera de allowlist, cambios de workflow/permisos, secrets, migraciones remotas y archivos de producción.
5. Ejecuta una lista cerrada de pruebas fuera del contenedor, en un job sin credenciales de escritura.
6. Revisión humana del diff y de los resultados.
7. Solo un paso de promoción separado y autorizado puede transferir el diff a la rama feature. Sin merge, deploy o producción.

## TOCTOU, symlinks y límites del preflight

`preflightAllowedRepoPath` es una comprobación de solo lectura, no una garantía de escritura segura. Un atacante podría sustituir un componente entre el preflight y la apertura (TOCTOU). El futuro writer no debe usar `realpath` seguido de una apertura ordinaria como único control. Debe operar dentro del mount aislado, rechazar symlinks, usar primitivas seguras de apertura relativa al descriptor del directorio con comportamiento no-follow cuando estén disponibles y repetir validaciones justo antes de exportar. El límite del contenedor es la defensa principal; el preflight es defensa adicional.

## Kill switch y fallo seguro

- Cualquier variable/permiso de activación ausente, inválido o distinto del valor explícito debe detener la ejecución.
- Una tarea, proveedor, ruta, comando, tamaño, duración o diff fuera de política provoca rechazo y no reintento automático.
- El runner nunca puede modificar la cola, su propio workflow, permisos, secretos, branch protection o kill switch.
- No hay reintentos que puedan duplicar efectos; la ejecución debe ser idempotente y de una tarea por ciclo.
- Registrar solo identificadores, SHA, estado, hashes de artefactos, métricas y logs redactados.

## Pruebas exigidas antes de activar escritura

- Verificar dentro del contenedor UID no root, red no disponible, raíz de solo lectura, límites activos y ausencia de credenciales/variables secretas.
- Intentar escribir fuera del único mount autorizado y confirmar denegación.
- Intentar leer rutas de credenciales comunes y confirmar que no están montadas.
- Probar symlinks a archivos/directorios externos, traversal, hardlinks cuando aplique, rutas Unicode/normalización, nombres reservados y sustitución concurrente (TOCTOU).
- Confirmar que no se puede acceder al socket Docker, metadatos cloud ni servicios internos.
- Comprobar limpieza del contenedor y del checkout temporal tras éxito, error, timeout y cancelación.
- Ejecutar al menos dos tareas sintéticas consecutivas y revisar cada diff y CI antes de considerar autonomía.

## Estado actual

- Cola `enabled: false`; `DEVAGENT-001` `blocked`.
- Bootstrap solo lectura: `executionAllowed: false`, `selectedTask: null`, `sideEffectsPerformed: false`.
- Existe sandbox contenedorizada **read-only** en GitHub Actions. Verifica checkout efímero ligado al SHA, imagen fijada por digest, red deshabilitada, rootfs y mount de checkout read-only, usuario no-root, capacidades eliminadas, no-new-privileges, límites de recursos, ausencia de socket Docker/credenciales y limpieza del contenedor.
- El perfil `node-contract-only` ejecuta 30 pruebas del agente desde una allowlist. No ejecuta comandos propuestos por un modelo.
- No existe writer: no hay mount escribible, aplicación de diff, commit ni push. La atestación Docker inspeccionada y verificable server-side todavía no está implementada.
- No se han añadido secretos, permisos de escritura, llamadas de modelo, despliegues, migraciones remotas ni cambios en producción.


## Estado de las pruebas de ciclo de vida — 2026-12-29

El harness `scripts/development-agent/sandbox_harness.cjs` añade ahora pruebas automatizadas de cleanup:

- Usa `--cidfile` para conservar el ID exacto del contenedor que debe eliminarse.
- Simula interrupción con un contenedor persistente y comprueba que `docker rm --force` lo elimina.
- Simula fallo con un proceso que sale intencionadamente con código 23 y comprueba que el contenedor detenido también se elimina.
- Verifica después con `docker inspect` que ambos IDs ya no existen.
- El contenedor principal conserva `--rm` y el `finally` intenta limpiar cualquier contenedor registrado antes de borrar el fixture temporal.

El harness de ciclo de vida y el perfil read-only se validaron en CI #1272, con 3/3 jobs globales success (static-checks, resend-postgres-isolated y deployed-test-smoke). La cancelación abrupta de todo el runner depende además del aislamiento efímero del runner/daemon; no se afirma que `finally` pueda ejecutarse tras una terminación forzada del host.


## Exportación de checkout efímero

El harness exporta `HEAD` mediante `git archive` a un directorio temporal nuevo. La copia no incluye `.git`, tokens ni configuración Git; se rechazan enlaces simbólicos y hardlinks antes de considerarla limpia. La operación no modifica el checkout fuente. Este test valida la exportación, no autoriza la tarea: el futuro despachador debe verificar el repositorio, la rama exacta `feature/auth-recovery-test` y el SHA de la tarea contra una fuente confiable antes de crear cualquier checkout.


### Normalización de hardlinks en exportación Git

`git archive` puede producir hardlinks internos para blobs idénticos. La copia temporal rechaza primero cualquier symlink, independiza los archivos regulares con `nlink > 1` y después exige `nlink=1` en el árbol completo. Esto solo modifica el checkout efímero exportado; el checkout de CI queda intacto.


## Validación de diffs como artefactos no confiables

El validador de propuestas acepta únicamente rutas de la allowlist y bloquea rutas de credenciales, configuración CI, producción, dependencias y componentes críticos del agente. Los encabezados `---`/`+++` deben coincidir exactamente con la ruta declarada. Se rechazan cambios binarios, altas/bajas, renombrados, copias y cambios de modo. La comprobación de patrones de secretos es defensa adicional, no detector exhaustivo. Un diff aceptado sigue siendo no confiable y requiere revisión humana; nunca se aplica automáticamente.


### Parser estricto de diff un archivo

El parser de propuestas acepta solo una pareja adyacente de cabeceras `--- a/<ruta>` y `+++ b/<misma-ruta>`. Rechaza diffs binarios, metadatos extendidos, cambios de modo, altas/bajas, rename/copy, rutas absolutas/traversal/backslash y cualquier segunda pareja de cabeceras que intente cambiar otro archivo. Las fixtures de pruebas deben contener saltos de línea reales. Incluso un diff validado es un artefacto no confiable sujeto a revisión humana y no se aplica automáticamente.


### Esquema cerrado de propuestas

El contrato superior solo permite `summary`, `actions`, `files`, `tests`, `risk`, `externalEffects` y `requiresApproval`. Las acciones solo admiten `type` y `path`; los artefactos solo `path` y `diff`. Se rechazan objetos con prototipos no estándar, claves extra, rutas no ASCII/canónicas, segmentos reservados sin distinguir mayúsculas y rutas duplicadas. Esta validación no convierte el contenido del diff en confiable ni permite aplicarlo.


### Rutas consultables frente a rutas modificables

Las acciones de inspección/lectura/prueba usan la allowlist de lectura. Las propuestas de diff y sus archivos se limitan a `docs/` y `tests/`. No se aceptan cambios propuestos sobre el código del agente, bootstrap, cola, harness, workflows, configuración, Supabase ni runtime de negocio. La futura ampliación de esta frontera exige revisión de seguridad independiente y aprobación humana.


## Atestación de contenedor desde el host

El runner ya no elimina automáticamente el contenedor antes de inspeccionarlo. Lee el ID generado por Docker en `--cidfile`, ejecuta `docker inspect` desde el host y rechaza el resultado si no coincide con la política exacta: imagen por ID/digest, usuario, comando, variables de entorno (configuración heredada de la imagen pinned más las variables autorizadas), red `none`, rootfs read-only, capabilities eliminadas, no-new-privileges, límites CPU/memoria/PIDs, tmpfs, único mount del checkout en read-only, ausencia de credenciales/dispositivos/namespaces host y estado/código de salida. Calcula un SHA-256 del objeto inspeccionado y produce un resumen `hostAttestation` fuera del worker. El contenedor se elimina en `finally` tras la inspección.

La atestación es evidencia local obtenida del daemon Docker; el hash no es una firma ni una identidad remota. No es verificable por sí sola desde Supabase y no habilita ejecución. La siguiente capa pendiente es una identidad OIDC/claims del workflow GitHub Actions validada server-side, con repo/ref/SHA/event/run ligados a la política. `executionAllowed` permanece false.


Validación final: CI #1282, commit `12249c33a918635a4c7d0d5b5d970fb109b1d21d`, completó `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated` con éxito. El resultado de la sandbox se aceptó únicamente tras la inspección del host y el contenedor se eliminó después. No se concedió permiso de escritura.


## Server-side runner identity gate

The policy handler now supports a separately gated `attest` action. It accepts only an OIDC token, verifies GitHub RS256 identity and immutable repo/workflow claims, checks the active signed owner policy and membership, and atomically consumes `jti` plus `(run_id, run_attempt)` in a private replay ledger. CI #1310 validates the handler and the local database migration (23 pgTAP checks). The route is disabled unless both policy and OIDC attestation gates are explicitly true. No real token, `id-token: write`, remote migration, deployment, writer, or task execution is enabled.


## Primer workspace escribible aislado (sin ejecución de código)

`workspace_patch_runner.cjs` crea un export temporal del commit fijado sin `.git`, valida una propuesta de un único archivo contra el blob base y la allowlist, escribe solo en el workspace mediante `O_NOFOLLOW` y verifica el árbol completo para confirmar que no cambió ningún otro archivo ni el checkout original. La carpeta se limpia mediante una función con prefijo/ruta restringidos. CI #1316 valida el contrato con un repositorio sintético.

Esto no es todavía un contenedor writer: el proceso host aplica un diff previamente validado y no ejecuta comandos ni código generado por IA. La carpeta temporal todavía no se entrega al runner Docker para pruebas; el siguiente bloque es montarla read-only en el contenedor de validación, ejecutar el perfil allowlisted y limpiar al terminar. No hay generación Gemini, cola activa, commits ni push.


## Validación Docker del workspace temporal

`workspace_patch_cycle.cjs` ya conecta el parche temporal con el validador read-only existente: exporta el workspace, crea un repositorio Git sintético local sin remotos para fijar el snapshot, ejecuta el perfil allowlisted en el contenedor Docker read-only y verifica la configuración real con `docker inspect` desde el host. Ambos directorios temporales se eliminan en `finally`; si falla la limpieza, el ciclo se marca como bloqueado. CI #1322 pasó el E2E real (31/31 tests) y confirmó que el checkout original conserva el mismo SHA y contenido.

El contenedor nunca recibe permisos de escritura ni red. La escritura determinista sucede en un directorio temporal del host; no se ejecuta código de IA. No hay Gemini, llamadas de modelo, push, commit real ni ejecución autónoma.


## Propuesta Gemini: contrato offline

`gemini_proposal_adapter.cjs` prepara el contexto de una tarea y un único archivo, y valida la respuesta estructurada Gemini como propuesta no confiable. Solo admite un diff de un archivo dentro de la allowlist y lo aplica en memoria contra el blob base exacto. No invoca el proveedor, no lee credenciales ni escribe en disco. La integración con el proveedor sigue desactivada hasta resolver identidad del runner y política de presupuesto.


## Gemini request contract — CI #1346

The adapter builds a bounded Gemini REST request offline but explicitly marks model calls disabled. It does not read an API key or perform network requests. Secret-like source snapshots and generated outputs are rejected. CI #1346 passed all 3 jobs; no real Gemini request was made.


## OIDC-bound proposal ingestion — CI #1361

The new \`platform-proposal-ingest-oidc\` Edge Function validates a GitHub Actions JWT, the active owner-bound policy, and the exact proposal base SHA. It calls one service-role-only SQL RPC that consumes the one-run identity and inserts the pending review in a single transaction. Tests use synthetic JWTs and mocked JWKS; no real GitHub token was issued. The endpoint remains gated off, no workflow has \`id-token: write\`, and no remote migration or deployment occurred.


## Manual OIDC identity workflow — 2026-12-29

A manual-only GitHub Actions workflow now requests a short-lived OIDC token and verifies it using the existing RS256 verifier. Its only elevated permission is job-scoped id-token: write; repository contents remain read-only, checkout credentials are not persisted, and the token is neither printed nor stored. The token is not passed into Docker or any worker. The workflow does not invoke Supabase, run a proposal writer, or grant execution. It has not yet been run against a live token.


CI #1368 (commit 48a256d7262a8ed9cf11b3bfc82ea0fd97a2d105) passed 3/3 jobs. The workflow contract and Deno type-check passed. This does not represent a live OIDC token run; the manual workflow has not been dispatched.


## Sigstore-bound host evidence — 2026-12-30

El servidor ya no debe aceptar únicamente el envelope de docker inspect: el handler OIDC exige también un GitHub Artifact Attestation cuyo subject sea el hash del JSON canónico exacto de ese envelope. El nuevo verificador usa Sigstore oficial, verifica issuer/SAN y contrasta repository, ref, commit, workflow, run ID y attempt con el token OIDC validado. La RPC almacena el subject digest y la identidad firmante; la migración local `202612300001_require_sigstore_sandbox_attestation.sql` revoca la firma RPC anterior.

Validación: CI #38 pasó en Supabase Edge Runtime local con un bundle real y fixture JSON canónica; CI #1626 pasó 3/3 jobs obligatorios, incluida migración local y handler. CI #1628 incorpora una prueba fail-closed adicional.

Pendiente crítico: todavía hay que generar la evidencia firmada a partir del docker inspect real producido por el coordinator del host y conectarla al workflow OIDC dedicado. La fixture actual demuestra criptografía y binding de bytes, no el E2E host→firma→ingesta. Las flags de ingesta siguen apagadas y no se ha desplegado ni migrado Supabase remoto.

## Reconciliación de ejecución y agente único — 2026-12-30

La implementación contiene dos ciclos distintos que no deben confundirse:

1. **Validación allowlisted existente:** `isolated_validation_runner.cjs` crea un checkout efímero ligado al SHA, monta `/repo` read-only, inspecciona el contenedor antes de arrancar, ejecuta el perfil de 31 pruebas allowlisted, inspecciona el estado/código de salida después y limpia el contenedor/checkout. Esto valida pruebas deterministas; no ejecuta código generado por un modelo.
2. **Prueba integrada OIDC/Sigstore #1694:** el reusable workflow creó e inspeccionó evidencia Docker real, firmó el JSON exacto y verificó token/evidencia/bundle en Edge local con 8/8 negativos rechazados. Ese contenedor permaneció `created` sin iniciar y el mount `/workspace` figuró RW. Por tanto, el proof criptográfico es pre-start y no prueba ejecución del worker.

La arquitectura acordada es un solo agente de desarrollo con roles secuenciales, una tarea por ejecución, una llamada de modelo concurrente y ningún dispatcher multi-agent operativo. `single_worker_execution_policy.cjs` se conecta ahora al bootstrap read-only; el informe expone `agentCount=1`, `maxConcurrentModelCalls=1` y `modelCallsAllowed=false`. `EXECUTION_HARD_LOCKED=true` sigue bloqueando cualquier llamada. Cuota gratuita no verificada, consumo actual permitido cero, sin fallback de pago ni reintentos por cuota. Ver `docs/SINGLE_AGENT_EXECUTION_POLICY.md`.

Siguiente gate: probar por separado un único worker sintético sin modelo, con source snapshot read-only y scratch temporal de escritura limitada; el host debe observar start/exit/timeout, verificar cleanup y atestar el hash del diff. No activar queue, writer real, scheduler, ingesta remota ni proveedores.
