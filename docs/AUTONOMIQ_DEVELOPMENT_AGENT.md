# AUTONOMIQ Development Agent — diseño de ejecución autónoma

Última revisión: 2026-12-28  
Repositorio: `ikerato/Autonomiq`  
Rama de desarrollo autorizada: `feature/auth-recovery-test`

## 1. Objetivo

Permitir que un agente de ingeniería recoja y ejecute trabajo de desarrollo de AUTONOMIQ sin que el propietario tenga que enviar un mensaje entre tareas. El objetivo operativo es encadenar ejecuciones cloud acotadas durante el día y la noche. No prometer un proceso permanente 24/7: la disponibilidad depende del proveedor de runners, límites de cuota, modelo y scheduling.

## 2. Estado comprobado

- `.github/workflows/autonomiq-checks.yml` es CI de validación, con `permissions: contents: read`. Debe permanecer separado del agente y conservar permisos de solo lectura.
- `.github/workflows/stripe-webhook-recovery.yml` es un worker operativo de recuperación Stripe para AUTONOMIQ-TEST; no reutilizarlo para desarrollo.
- No se ha encontrado un workflow específico que recoja una cola de tareas y genere cambios de código.
- No se ha verificado un proveedor/modelo de programación con cuota gratuita ni una credencial API autorizada.
- La tarea ChatGPT «AUTONOMIQ Desarrollo Autónomo» está programada cada cuatro horas, según confirmación visual del propietario. Es un disparador periódico de conversación/tarea, no un runner de código persistente.
- GitHub Actions `schedule` solo se dispara desde la rama por defecto y puede retrasarse bajo carga; por ello no se debe añadir un cron en la rama feature y afirmar que ya está activo.
- Ningún workflow nuevo se activa en este diseño.

## 3. Arquitectura propuesta

1. **Cola versionada**: tareas pequeñas declaradas como datos, con ID estable, prioridad, rutas permitidas, criterios de aceptación, pruebas y dependencias.
2. **Despachador**: reclama como máximo una tarea por ejecución; serialización por concurrency group; marca estados `pending/running/blocked/done`.
3. **Runner aislado**: checkout exacto de `feature/auth-recovery-test`, sin credenciales de producción ni service-role secrets de Supabase.
4. **Agente/modelo**: recibe solo la tarea reclamada y el contexto estrictamente necesario. El proveedor y su credencial deben verificarse y autorizarse antes de ejecutar.
5. **Validación**: type-check, tests unitarios/contratos y CI aplicable; ningún resultado se considera completado si no pasa.
6. **Commit**: solo tras validación; branch allowlist obligatoria, commit aislado y sin merge. Si falla, conservar logs sanitizados y marcar bloqueado.
7. **Continuación**: al terminar una tarea, el despachador puede solicitar otra ejecución acotada; no mantener un job infinito.
8. **Observabilidad**: resumen de tarea, SHA, pruebas, duración, consumo y errores; no registrar prompts sensibles, tokens ni datos de clientes.

## 4. Contrato de seguridad obligatorio

- Repositorio exacto: `ikerato/Autonomiq`.
- Rama permitida: `feature/auth-recovery-test`; rechazar cualquier otra referencia.
- Permisos mínimos: lectura por defecto; permiso de escritura aislado solo al ejecutor y solo si se valida el diseño.
- Sin acceso a secrets de producción, credenciales de servicio, datos personales ni entornos externos.
- No ejecutar workflows de deploy ni scripts de migración remota.
- No merge, release, deploy, migraciones remotas, cambios de producción ni cambios en ramas protegidas.
- No crear, imprimir, copiar ni rotar secretos.
- No activar servicios de pago, gastar dinero ni enviar comunicaciones externas.
- No llamadas reales a Meta, Google, Stripe o Resend.
- No cambiar kill switches ni la pausa global del motor de automatizaciones.
- No modificar permisos del propio workflow, branch protection o settings del repositorio.
- Limitar tiempo por ejecución, número de tareas por ciclo, concurrencia, tamaño de diff y cuota de modelo.
- Requerir tests y diff review; ante incertidumbre, fallo o tarea fuera de alcance, detenerse y documentar el bloqueo.
- Botón de parada: variable/dispatch gate fail-closed, apagado por defecto.

## 5. Restricción de activación desde GitHub

El evento `schedule` de GitHub Actions se ejecuta desde la rama por defecto, no desde `feature/auth-recovery-test`. No cambiar la rama por defecto ni hacer merge para habilitarlo sin autorización expresa. Antes de activar un agente con escritura se necesita decidir un punto de entrada autorizado y verificar los límites de uso del runner y del modelo.

## 6. Fases de implementación

### Fase A — contrato y cola (sin credenciales)
- Definir formato de tareas y estados.
- Validar allowlist de rama/rutas y límites.
- Crear tests del parser/selector de tareas.
- Mantener la ejecución deshabilitada.

### Fase B — runner de solo lectura
- Workflow manual en rama autorizada solo para validar entorno y permisos.
- Checkout y tests; sin llamadas al modelo y sin escritura Git.
- Confirmar duración y cuotas.

### Fase C — agente con cambios aislados
- Solo después de validar proveedor gratuito y credencial autorizada.
- Un único issue/tarea por ejecución, diff limitado y commit en rama feature.
- No merge ni deploy.

### Fase D — encadenamiento controlado
- Scheduling o dispatch desde un punto de entrada autorizado.
- Cada ejecución termina y cede el control; otra ejecución reclama la siguiente tarea.
- Límites de ciclos, cuotas, alertas y parada de emergencia.

## 7. Criterios de aceptación para declarar autonomía

- Dos o más ejecuciones consecutivas completan tareas distintas sin intervención del propietario.
- Cada tarea produce commit verificable en la rama autorizada o bloqueo documentado.
- CI relevante pasa en ambos commits.
- No hay cambios en producción, secretos ni efectos externos.
- Se puede pausar el sistema y demostrar que no reclama nuevas tareas.
- Coste medido y dentro de 0 € mientras se mantenga la restricción inicial.
- La documentación registra los resultados reales; no basta con que el workflow aparezca activo.

## 8. Próximo bloque técnico

Implementar un esquema de cola versionada y un selector puro de tareas con tests, sin workflow de ejecución, sin proveedor IA y sin credenciales. Después diseñar el runner de solo lectura. El siguiente paso no debe conceder permisos de escritura al CI existente.

## 9. Implementación inicial de cola y selector (28-12-2026)

- Se añadió `scripts/development-agent/task_queue.cjs`: validador puro de cola y selector determinista de una sola tarea pendiente.
- Contrato fail-closed: rama exacta `feature/auth-recovery-test`, cola deshabilitada por defecto, máximo una tarea por ejecución, IDs únicos, dependencias conocidas, perfiles de validación allowlisted y rutas permitidas restringidas a documentación/tests/scripts del agente y al propio archivo de cola. Se rechazan rutas traversal y workflows.
- Se añadió `.github/autonomiq-development-tasks.json` como cola inicial con `enabled: false`; la primera tarea permanece `blocked` hasta validar proveedor/entrypoint. No puede ejecutarse.
- Se añadió `tests/development-agent-task-queue.spec.cjs` y se incorporó al job static-checks del workflow CI existente, que conserva `contents: read`.
- CI run `52334594428`: static-checks completado success; smoke AUTONOMIQ-TEST success; job PostgreSQL aislado seguía ejecutándose al registrar el resultado. No declarar aún CI 3/3.
- No hay agente IA, runner ni ejecución programada de esta cola. No se han añadido secretos, permisos de escritura, workflow de desarrollo, deploy ni gasto.

### Endurecimiento del grafo de dependencias (28-12-2026)

- El validador ahora detecta dependencias desconocidas y ciclos (incluidas autorreferencias), para que la cola no acepte planes imposibles de ejecutar.
- Tests añadidos para ciclos y dependencias a sí misma. CI run `52335285977` estaba en curso al registrar este cambio; static checks y PostgreSQL aislado pendientes de finalización. No declarar aún la validación.
- La cola permanece `enabled: false`; la tarea inicial sigue bloqueada. No se ejecuta código de agente ni hay runner activo.

### Resultado final de CI para la cola (28-12-2026)

- CI run `52335285977` completado **3/3 success**: static-checks, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- El contrato del selector y las pruebas de dependencias cíclicas/autorreferencias han pasado CI. La cola continúa deshabilitada y no hay ejecución del agente.

## 10. Bootstrap de runner en solo lectura (28-12-2026)

- Se añadió `scripts/development-agent/runner_bootstrap.cjs`, que solo inspecciona el contexto GitHub (repositorio/rama), la cola y la variable opt-in `AUTONOMIQ_DEV_AGENT_ENABLED`; genera un informe JSON sanitizado.
- El bootstrap no selecciona tareas, no ejecuta comandos de usuario, no modifica archivos, no crea commits y declara siempre `executionAllowed: false`. Si repositorio/rama no coinciden o la cola no pasa validación, bloquea el estado.
- La cola permanece `enabled: false`; la primera tarea sigue `blocked`. El informe es únicamente diagnóstico, no es un runner de agente ni ejecución 24/7.
- Se añadió `tests/development-agent-runner-bootstrap.spec.cjs` y se incorporó al job static-checks del CI existente, conservando `contents: read`.
- El test cubre contexto correcto, repositorio/rama no permitidos, cola malformada y apagado de la cola. CI disparado por los cambios; resultado pendiente de consultar.
- No se ha creado workflow nuevo ni añadido secretos/permisos; sin modelo IA, sin escrituras automáticas, sin deploy, sin migraciones remotas y sin gasto.

### Validación CI del bootstrap (28-12-2026)

- En CI run `52346738195`, static-checks y smoke pasaron; PostgreSQL aislado seguía ejecutando pruebas de concurrencia Stripe. Pendiente el resultado final del tercer job.
- Se corrigió una expectativa de test obsoleta identificada en una ejecución intermedia; el static-checks del commit actual terminó success.
- No se ejecutan tareas ni hay capacidades de escritura.

### Resultado final del CI de bootstrap (28-12-2026)

- CI run `52346738195` completado **3/3 success**: static-checks, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- El test del bootstrap diagnóstico pasó. No existe aún agente generador ni runner ejecutor; no se han concedido permisos de escritura ni configurado credenciales.
