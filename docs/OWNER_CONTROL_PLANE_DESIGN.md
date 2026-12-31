# Owner Control Plane — arquitectura funcional y de seguridad

Fecha: 2026-12-29  
Estado: diseño v1; documentación solamente.  
Repositorio: `ikerato/Autonomiq`  
Rama de trabajo: `feature/auth-recovery-test`

## 1. Propósito y alcance

Owner Control Plane (OCP) es la consola privada desde la que el propietario supervisa los dos planos de autonomía de AUTONOMIQ:

1. **SaaS para clientes:** automatiza captación, solicitudes, análisis, propuestas comerciales, seguimiento, citas, pagos y métricas de cada empresa cliente.
2. **Operación interna AUTONOMIQ:** el bot/agente interno ayuda a desarrollar, probar, mantener y operar el propio producto; en fases posteriores podrá asistir en soporte, captación, ventas y análisis del negocio AUTONOMIQ.

No son dos productos separados. Son dos dominios operativos coordinados, con identidades, datos, permisos y límites independientes. OCP ofrece la vista de conjunto, sin convertir al agente en administrador de sí mismo.

La consola no debe ser un CRM de clientes ni un dashboard decorativo: es la superficie de observabilidad, aprobación y control de la autonomía.

## 2. Estado actual verificado (no confundir diseño con implementación)

En la rama consultada existen:

- SaaS: tablas de empresas/clientes/solicitudes/citas y RLS tenant-scoped.
- Motor de automatizaciones: `automation_rules`, `automation_runs`, `automation_action_approvals`, `automation_audit_events`, `automation_control_state`, `automation_company_controls` y `automation_follow_up_tasks`.
- Motor: pausa global inicializada en estado pausado; ausencia de control por empresa también bloquea; worker limitado a acciones internas `internal.create_follow_up_task`.
- Bot interno: cola versionada, bootstrap de solo lectura, sandbox harness, contrato de propuestas/diffs y benchmark offline. No existe aún un runner escritor, proveedor conectado ni aplicación automática de propuestas.
- Cola interna: `.github/autonomiq-development-tasks.json` mantiene `enabled: false`; `DEVAGENT-001` está `blocked`.
- CI: run `52415783702` finalizó 3/3 jobs en success. El smoke TEST pasó, pero pruebas autenticadas de Resend, Gemini y preferencias fueron omitidas; no afirmar que esas integraciones se han revalidado.
- No hay Owner Control Plane implementado ni conectado a agentes.

Este documento especifica el diseño futuro. No crea roles, tablas, endpoints, UI, secretos ni permisos.

## 3. Principios no negociables

1. **Fail closed:** si identidad, permiso, estado de pausa, integridad o fuente de datos no se pueden verificar, no se permite la acción.
2. **Read-only primero:** primera versión operativa solo lectura; después aprobaciones; finalmente controles limitados y explícitos.
3. **Separación de dominios:** datos de clientes nunca se mezclan con datos internos de AUTONOMIQ. La consola no debe usar una empresa cliente como identidad del propietario de la plataforma.
4. **Separación de identidades:** rol de propietario de plataforma distinto de `companies.owner_id`. Ser dueño de una empresa cliente no concede acceso a OCP.
5. **Servidor como autoridad:** ninguna clave service-role, token GitHub, token de proveedor o secreto llega al navegador.
6. **Agentes sin autoelevación:** el agente no puede crear/modificar sus permisos, activar su cola, cambiar el kill switch, autorizar sus propios cambios ni promover sus diffs.
7. **Aprobación vinculada al contenido:** una aprobación debe referirse a una acción/diff concreto, con hash, alcance, expiración y usuario aprobador. Cualquier cambio invalida la aprobación.
8. **Auditoría mínima y redactada:** registrar actor, acción, objetivo, resultado, correlación, timestamp y hash; no prompts privados, payloads de clientes, tokens ni contenido innecesario.
9. **Coste cero por defecto:** no añadir proveedor, plan de pago, facturación, runner persistente ni servicio externo sin autorización. Límites y cuotas se validan en servidor.
10. **Parada independiente:** pausa de SaaS y pausa del bot interno son controles separados. Una pausa no debe reactivar ni alterar la otra.

## 4. Identidad, autorización y sesión

### 4.1 Roles lógicos propuestos

- `platform_owner`: propietario AUTONOMIQ; acceso a la consola y decisiones sensibles.
- `platform_operator`: futuro rol delegado, permisos explícitos por capacidad y sin autorización económica/producción por defecto.
- `agent`: identidad de servicio no interactiva, permisos mínimos para leer la tarea asignada y emitir artefactos/propuestas.
- `customer_owner`: propietario de una empresa cliente; acceso únicamente al panel SaaS de su tenant.
- `customer_member`: futuro usuario de una empresa, con permisos tenant-scoped.

Estos son roles de diseño, no roles existentes. No se debe inferir `platform_owner` de un email, de `companies.owner_id`, de un parámetro del navegador ni de un campo editable por el usuario.

### 4.2 Resolución de identidad

Antes de implementar autenticación OCP, identificar el mecanismo de identidad administrativa disponible y verificable. Opciones a evaluar en un bloque separado:

- allowlist de UUIDs de usuarios autenticados mantenida exclusivamente por un proceso administrativo;
- tabla privada de membresía de plataforma con escrituras no disponibles para usuarios normales;
- claims firmados/gestionados por backend, nunca editables por el cliente.

No elegir ni activar una opción sin comprobar el modelo Auth actual, la recuperación de cuenta, RLS y tests negativos. Evitar autorizar solo por dominio de correo.

### 4.3 Sesión

- Requerir sesión autenticada, comprobación server-side de rol y revalidación en cada endpoint.
- MFA/reauth para aprobaciones de riesgo alto cuando el proveedor Auth lo permita sin coste adicional.
- Sesiones caducables y revocables; cerrar sesión no debe dejar endpoints privilegiados disponibles.
- No almacenar tokens administrativos en localStorage ni incluirlos en HTML/configuración pública.

## 5. Arquitectura lógica

```text
Owner browser (private OCP)
        |
        | Supabase Auth session; no privileged keys
        v
OCP server boundary (Edge Functions / trusted API)
        |
        +-- Authorization & policy gate
        +-- Read models / aggregation
        +-- Approval service
        +-- Emergency control service
        +-- Redacted audit writer
        |
        +---- SaaS domain (tenant-scoped Supabase data)
        |       +-- customers / requests / appointments
        |       +-- automation rules / runs / approvals / audit
        |       +-- billing and integration status (metadata only)
        |
        +---- Internal AUTONOMIQ domain
                +-- GitHub workflow/commit metadata (read-only connector)
                +-- development task queue and task status
                +-- agent proposals / test evidence / artifacts
                +-- internal agent pause/kill state (not implemented)
```

El navegador solo consume DTOs diseñados para la consola. No consulta tablas internas privilegiadas directamente ni recibe secretos. Los endpoints administrativos deben validar la identidad y el permiso antes de consultar cualquier dato.

No crear un endpoint genérico que acepte nombres de tablas, SQL, nombres de funciones, comandos o rutas suministrados por el navegador.

## 6. Módulos y contenido de la consola

### 6.1 Overview

- Salud general del SaaS y de sus integraciones.
- Estado separado de automatizaciones de clientes y agente interno.
- Último CI, último commit de la rama autorizada y antigüedad de los datos.
- Alertas accionables: CI fallido, cola bloqueada, ejecución agotada, integración desconectada, aprobación pendiente.
- Mostrar siempre `last_updated_at`, fuente y estado de frescura; nunca presentar datos no disponibles como cero.

### 6.2 AI Agents

- Nombre/ID del agente, dominio (SaaS o interno), estado (disabled/paused/ready/running/blocked/error).
- Tarea reclamada, SHA base, perfil de validación, inicio/fin, duración y resultado.
- Proveedor/modelo solo como metadata; nunca mostrar credenciales.
- Cuota estimada/consumida solo si la fuente es verificable.
- El estado `running` debe proceder de heartbeat/lease real, no de una etiqueta UI.

### 6.3 Development

- Repositorio y rama allowlisted, SHA observado, commits recientes.
- Ejecuciones GitHub Actions, jobs, steps fallidos y enlaces a logs.
- Tareas de cola con criterios de aceptación y dependencias.
- Propuestas como artefactos no confiables: rutas, diff, hash, tests, riesgos y resultado del validador.
- Comparación entre SHA propuesto y SHA revisado.
- No ofrecer botón de merge, deploy o promoción automática en la primera versión.

### 6.4 Business Operations

- Métricas agregadas del negocio AUTONOMIQ: leads, oportunidades, clientes, conversión, MRR/ingresos y soporte, cuando existan datos fiables.
- Separar claramente métricas internas de AUTONOMIQ y métricas agregadas de tenants.
- No exponer conversaciones, contactos ni datos personales de clientes en la vista global. Drill-down solo con motivo, permiso y registro de auditoría.

### 6.5 Automations

- Vista global de reglas, runs, estado, intentos, leases, errores y aprobaciones.
- Filtros por empresa/estado/fecha; vista agregada por defecto.
- Separar pausa global del motor SaaS, pausa por empresa y pausa por regla.
- La pausa global actual `automation_control_state` pertenece al motor SaaS; no representa ni controla el agente interno.
- No mostrar botón de reanudación si el control no está disponible o el estado no puede verificarse.

### 6.6 Integrations

- Estado de conexión y última verificación de Resend, Stripe, WhatsApp, Google Calendar, Supabase y proveedor IA.
- Mostrar scopes, modo (test/live), salud y fecha de última verificación.
- No mostrar secretos, tokens, cabeceras, payloads completos ni datos bancarios.
- Una integración no se considera funcional por tener un registro de configuración: debe existir prueba real autorizada y fechada.

### 6.7 Security & Audit

- Roles y permisos efectivos, aprobaciones pendientes/expiradas, historial de decisiones, intentos denegados y cambios de controles.
- Audit log append-only, con metadata allowlisted y redactada.
- Filtros por actor, dominio, acción, objetivo, resultado y correlación.
- Las consultas de auditoría no deben permitir modificar ni borrar eventos.

### 6.8 Emergency Controls

- Pausa del agente interno.
- Pausa del motor de automatizaciones SaaS.
- Pausa por empresa/tenant.
- Revocación de una ejecución o lease cuando sea seguro.
- Bloqueo de nuevas aprobaciones y acciones externas.
- Estado de emergencia visible, persistente y confirmado por servidor.

El botón de emergencia no debe ser un simple cambio visual. Cada kill switch tendrá una autoridad server-side, persistencia, auditoría, prueba de propagación y comportamiento fail-closed. La parada del agente no debe depender del proveedor IA ni de GitHub Actions; el despachador debe comprobarla antes de reclamar una tarea y antes de exportar/promover un artefacto.

## 7. Modelo de datos objetivo (no migrar aún)

Separar el dominio interno de plataforma del dominio de tenants. Nombres orientativos, sujetos a revisión:

- `platform_memberships`: UUID de usuario, rol, estado, otorgado/revocado por y timestamps.
- `platform_agent_registry`: identidad del agente, dominio, versión, capacidades permitidas y estado.
- `platform_agent_runs`: agente, tarea, SHA, estado, lease, tiempos, métricas y resultado.
- `platform_development_tasks`: ID estable, prioridad, estado, allowlist, criterios, dependencias y aprobación.
- `platform_change_proposals`: hash de diff, rutas, SHA base, validación, estado y artefacto.
- `platform_approvals`: actor, hash/target aprobado, scope, expiración, decisión y motivo.
- `platform_control_state`: kill switches separados por dominio/capacidad.
- `platform_audit_events`: eventos append-only y metadata redactada.
- `platform_metric_snapshots`: agregados con fuente y timestamp; no sustituir datos ausentes por cero.

No duplicar tablas existentes sin necesidad. El OCP debe leer las tablas de automatización ya creadas mediante vistas/funciones controladas. Las tablas nuevas solo se justificarán para estado operativo interno que no exista hoy. No añadir tablas de secretos.

## 8. Matriz de acciones y aprobaciones

| Acción | Primera versión | Fase posterior |
|---|---|---|
| Ver estado y métricas agregadas | Permitido | Permitido |
| Consultar CI/commits | Solo lectura | Solo lectura |
| Ver propuesta/diff | Solo lectura | Solo lectura |
| Ejecutar tests offline allowlisted | No desde UI | Con política y runner aislado |
| Crear tarea interna | No | Aprobación/allowlist |
| Reclamar/ejecutar tarea del agente | No | Gate independiente y opt-in |
| Aplicar diff/commit a rama feature | No | Aprobación específica y promoción separada |
| Enviar email/WhatsApp externo | No | Consentimiento y aprobación explícita |
| Crear cargo, activar billing o contratar | Nunca automático | Autorización explícita del propietario |
| Deploy, merge, migración remota, producción | No | Autorización explícita y revisión separada |
| Cambiar roles, secretos o kill switches | No desde agente | Solo propietario por flujo seguro |

La aprobación debe ser de un solo uso, expirar, estar ligada a hash y scope, y quedar invalidada si cambia el objetivo, el diff, el SHA base o el riesgo.

## 9. Diseño del kill switch y parada segura

Mantener controles independientes:

- `saas_automation_paused`: bloquea nuevas reservas/claims y finalizaciones de automatizaciones de clientes.
- `internal_agent_paused`: bloquea nuevas tareas internas y cualquier promoción.
- `external_actions_paused`: bloquea comunicaciones y efectos externos.
- `production_actions_paused`: siempre true por defecto y no modificable por agentes.

Al activar una pausa:
1. Persistir el control en servidor.
2. Escribir evento de auditoría.
3. Impedir nuevas reservas/claims.
4. Antes de finalizar, volver a comprobar el control y la aprobación.
5. Invalidar o dejar expirar leases según la semántica del worker; no marcar como completado un trabajo cancelado.
6. Confirmar al usuario el estado leído de nuevo desde servidor.

La reanudación exige autorización separada y nunca se produce automáticamente al reiniciar un proceso.

## 10. API/read models propuestos

Endpoints/funciones lógicas, no implementados:

- `GET /owner/overview`
- `GET /owner/agents`
- `GET /owner/development`
- `GET /owner/automations`
- `GET /owner/integrations`
- `GET /owner/audit`
- `GET /owner/approvals`
- `POST /owner/controls/pause`
- `POST /owner/approvals/{id}/decide`

Cada endpoint debe:
- exigir Auth válida y rol platform owner/operator;
- validar el scope de acción server-side;
- devolver DTO mínimo, paginado y con límites;
- incluir timestamp y fuente;
- aplicar rate limit;
- registrar denegaciones relevantes sin datos sensibles;
- rechazar campos desconocidos y parámetros no allowlisted.

Los endpoints de lectura y escritura deben estar separados. Las escrituras nunca deben aceptar un nombre de función/RPC arbitrario.

## 11. Secuencia de implementación

**Fase 0 — diseño (este documento):** mapa de módulos, identidades, datos, riesgos y gates. Sin código runtime.

**Fase 1 — inventario read-only:** identificar tablas y endpoints existentes; confirmar Auth/RLS; crear tests de contrato para DTOs y aislamiento. No crear credenciales nuevas.

**Fase 2 — consola read-only:** ruta/superficie privada separada del panel cliente, Overview, Development/CI, Agents y Automations. Datos con fuente/frescura; no botones de ejecución.

**Fase 3 — controles:** roles de plataforma, audit append-only, pausas separadas y aprobaciones hash-bound. Probar acceso no autorizado y fallos de backend.

**Fase 4 — conexión con el bot:** mostrar tareas, propuestas y evidencias del agente. El agente continúa disabled; la consola solo supervisa.

**Fase 5 — acciones limitadas:** habilitar únicamente tareas de bajo riesgo, offline y con aprobación, después de completar pruebas del sandbox y dos ciclos sintéticos revisados.

**Fase 6 — operaciones de negocio AUTONOMIQ:** integrar métricas comerciales, soporte y captación, con consentimiento y autorización económica.

No saltar fases ni activar el bot para hacer que la consola parezca funcional.

## 12. Criterios de aceptación antes de declarar OCP operativo

- [ ] Usuario cliente no puede abrir ni consultar OCP.
- [ ] Usuario autenticado sin rol de plataforma recibe 403 en todos los endpoints.
- [ ] No existe escalada mediante metadata editable, email, query params o RPC invocable.
- [ ] Service-role y tokens externos nunca aparecen en cliente, logs o respuestas.
- [ ] RLS/cross-tenant tests prueban aislamiento entre empresas.
- [ ] La consola distingue dato cero, dato ausente, dato obsoleto y error de proveedor.
- [ ] Toda métrica muestra fuente y última actualización.
- [ ] Las pausas de SaaS y agente interno son independientes y fail-closed.
- [ ] La parada impide claims nuevos y finalizaciones posteriores al gate.
- [ ] Las aprobaciones están vinculadas a hash/scope y expiran.
- [ ] Auditoría append-only y redactada.
- [ ] No hay botones sin acción real verificada ni estados simulados como reales.
- [ ] Tests de teclado, responsive, i18n ES/EN y errores de red.
- [ ] Sin costes, secretos nuevos, deploy, migraciones remotas ni cambios en producción sin autorización.

## 13. Próximo bloque técnico

El siguiente paso seguro es la **Fase 1: inventario read-only y contrato de datos**. Antes de dibujar una UI o añadir migraciones, revisar las políticas completas de las tablas existentes, confirmar qué puede consultar el propietario de plataforma sin romper el aislamiento tenant y definir DTOs agregados. A continuación crear tests de contrato y aislamiento en `tests/`.

La primera consola que se implemente debe ser útil aunque el agente siga apagado: mostrar estado real de CI, cola, runs, automatizaciones y alertas, con etiquetas claras de "no conectado", "sin datos" o "última verificación". El bot no debe autoactivarse desde la consola.

## Registro de cambios

- 2026-12-29: primera especificación funcional y de seguridad de Owner Control Plane. Solo documentación; no se ha creado código de ejecución, UI, migraciones, roles, secretos ni integraciones nuevas.


## 14. Inventario read-only de permisos y fuentes existentes — 2026-12-29

### Hallazgos confirmados en migraciones de la rama

- `companies`: RLS activado. El usuario autenticado solo ve/actualiza su propia empresa mediante `owner_id = auth.uid()`; puede crear una empresa únicamente con su propio UID.
- `customers`, `service_requests` y `appointments`: RLS activado y políticas tenant-scoped mediante relación con `companies.owner_id`. Un usuario de una empresa no puede consultar registros de otra empresa con las políticas revisadas.
- `automation_rules`: el propietario de la empresa puede leer y gestionar reglas mediante políticas/RPC; la gestión directa de tabla está restringida en la migración posterior y se expone `save_automation_rule` con validación server-side.
- `automation_runs`, `automation_action_approvals` y `automation_audit_events`: usuarios autenticados solo tienen SELECT filtrado por empresa propia. Las escrituras de worker/ejecución se reservan a service_role.
- `automation_control_state` y `automation_company_controls`: RLS activado; no se concede acceso directo a authenticated. El estado se consulta mediante RPC `get_automation_control_status(company_id)`, que solo responde si el UID es propietario de esa empresa. La pausa por empresa usa `set_automation_company_pause` con la misma comprobación. Esto no constituye autorización de plataforma.
- `automation_follow_up_tasks`: lectura tenant-scoped; las escrituras quedan en service_role/RPC controlada.
- El motor de automatizaciones actual es seguro por defecto: control global inicializado pausado, ausencia de control por empresa equivale a pausa y las RPC del worker son service_role-only.

### Consecuencia para Owner Control Plane

- Las políticas existentes sirven al panel de cada empresa, no a una consola de plataforma. No reutilizar `companies.owner_id` ni el RPC de pausa por empresa para dar privilegios globales.
- No existe en las migraciones revisadas una membresía/rol `platform_owner` ni un endpoint administrativo OCP. No se debe construir la consola privilegiada directamente en el navegador ni consultar tablas con service_role desde cliente.
- La primera versión OCP requiere definir y probar un mecanismo de identidad administrativa separado y una frontera server-side que devuelva agregados/DTO mínimos. Mientras eso no exista, la consola puede mostrar únicamente datos públicos/no sensibles de CI obtenidos por una fuente de solo lectura ya autorizada, o permanecer en diseño.
- Los datos de negocio agregados no deben ser expuestos globalmente hasta implementar agregación server-side y tests cross-tenant. El acceso a detalle de un tenant requerirá permiso y evento de auditoría con motivo.

### Inventario aún pendiente

- Revisar RLS/grants de todas las tablas de billing/Stripe, Resend, WhatsApp y Google Calendar antes de incluir indicadores de integración/ingresos.
- Confirmar qué endpoints/Edge Functions existentes pueden devolver estado sin revelar configuración o PII.
- Definir mecanismo concreto de membresía de plataforma y recuperación/revocación antes de cualquier migración.
- Crear tests negativos de usuario cliente, usuario autenticado sin rol y acceso cruzado entre tenants.

### Decisión de seguridad

No se crea ahora ninguna tabla de roles ni endpoint admin: faltan la decisión de identidad y el inventario completo de integraciones. No se añade service_role al frontend, no se relajan políticas RLS y no se cambian permisos existentes.


## Estado de implementación — 2026-12-29

El Owner Control Plane continúa siendo un diseño, no una consola web desplegada. El bot interno ya dispone de observación GitHub read-only, planificación pausada, revisión de propuestas, política owner-bound, atestación OIDC server-side gated, ledger anti-replay, workspace temporal y validación Docker read-only. Se ha añadido un contrato offline para propuestas Gemini; no hay generación IA activa ni ejecución autónoma.

La consola web privada sigue siendo necesaria para mostrar Overview, Development/CI, Agents, Automations, propuestas y evidencias, auditoría, aprobaciones y controles de pausa. Antes de construir su superficie privilegiada hay que cerrar el mecanismo de identidad/membresía de plataforma y los DTOs read-only server-side. No exponer service_role ni conceder privilegios globales al navegador. Mantener el panel cliente separado de Owner Control Plane.


CI #1346 also validated the offline Gemini proposal request contract and its secret-content rejection. This does not change the OCP status: the private web console is not implemented, no privileged browser surface exists, and the platform identity/read-model gates remain prerequisites.


## OIDC ingestion status — 2026-12-29

The OIDC-bound proposal ingestion endpoint and atomic database RPC are implemented in the feature branch and validated in CI #1361. The endpoint remains disabled. No real GitHub workflow identity has been exercised because the dedicated \`autonomiq-development-agent.yml\` workflow is not present and no \`id-token: write\` permission has been granted. Owner Control Plane remains a design, not a deployed web console. The console should expose only persisted read models and owner-approved actions; do not surface service-role credentials or enable execution from browser state.


## End-to-end roadmap and implementation status — 2026-12-29

The full delivery sequence, task dependencies, acceptance criteria and approval gates are now maintained in .github/autonomiq-development-roadmap.json; the operational run/resume procedure is in docs/DEVELOPMENT_AGENT_EXECUTION_PLAYBOOK.md. The agent must recover context from these sources and repository/CI evidence rather than asking the owner to restate it.

The OCP remains design-only. The roadmap adds OCP-01 (private read-only web console) and OCP-02 (hash-bound approvals, audit and emergency controls). The first console must be separate from the customer dashboard, use platform identity and server-side read models, and never expose service-role keys or provider tokens. No privileged UI or endpoint is created by the roadmap itself.

The new manual OIDC workflow is only an identity proof; it does not ingest proposals or execute tasks. Its job has contents: read and id-token: write; no write, deploy or secret permissions. It is not yet live-tested because it has not been dispatched. No merge to main was performed.


CI #1368 (commit 48a256d7262a8ed9cf11b3bfc82ea0fd97a2d105) passed 3/3 jobs. The workflow contract and Deno type-check passed. This does not represent a live OIDC token run; the manual workflow has not been dispatched.


## Incremento de implementación — índice privado de propuestas (2026-12-31)

Implementado en la rama de trabajo, sin despliegue: la Edge Function existente `platform-owner-approval` acepta `{ action: "list" }`. Revalida sesión y membresía activa `platform_owner` en servidor y devuelve hasta 50 registros pendientes con metadata mínima. No incluye diff/preview ni payload completo; esos datos solo se obtienen mediante la acción `inspect` para un review ID concreto. La consulta está limitada a `ikerato/Autonomiq`, `feature/auth-recovery-test` y estado `awaiting_owner_review`.

La nueva acción es de solo lectura y no emite ni consume aprobaciones, no cambia el estado de tareas y no ejecuta efectos secundarios. Se añadió un contrato estático CI. La consola web sigue sin estar implementada; tampoco se ha desplegado la función ni activado el flag. La validación CI del nuevo commit está pendiente.


## Consola privada de supervisión — implementación inicial (2026-12-31)

Añadida la página `owner-control.html` en la rama de trabajo. Utiliza la sesión Supabase existente y la clave publishable; la autorización real se delega a la Edge Function, que comprueba la membresía activa de platform owner. La página permite consultar propuestas pendientes e inspeccionar el diff. Presenta cinco idiomas (es/en/fr/it/de), utiliza `textContent` para contenido no confiable y no contiene botones ni llamadas para emitir o consumir aprobaciones.

El contrato estático de la UI se ejecuta en CI. La consola aún no está desplegada ni integrada en el menú del dashboard. El endpoint permanece desactivado por feature flag y no se han realizado despliegues ni escrituras.


## Estado actualizado de implementación — 2026-12-31 (CI #1805)

Las secciones históricas anteriores describen el estado de diseño de fechas previas y quedan superadas por los incrementos de esta fecha. En la rama `feature/auth-recovery-test` ya existen:
- Endpoint de listado de propuestas y acción de inspección, ambos detrás del feature flag y con autorización server-side de membresía activa `platform_owner`.
- Página separada `owner-control.html` de solo lectura, con cinco idiomas, que reutiliza la sesión Supabase y no contiene secretos privilegiados ni acciones de aprobación/consumo.
- Validación CI #1805: 3/3 jobs obligatorios correctos; pruebas del contrato de UI, endpoint y navegador pasaron.

La interfaz se ha ampliado en el commit `073ed23b210eaf690f8a7627a4b50e52cf873be5` para mostrar el paquete de revisión completo: resumen, diff, contenido de preview y hashes de propuesta/registro/diff/blobs. El test contractual se ha ampliado en `15f6163dc1022791d75bef7853e2f7f940e04163`. CI #1808 (run `52865794969`) está pendiente/en ejecución para validar estos cambios; no se consideran verificados hasta que termine correctamente.

Sigue pendiente: read models autenticados para estado CI, agente/tareas, auditoría y roadmap; metadatos de fuente/actualización; navegación autenticada desde Settings. No desplegar ni enlazar la consola públicamente. Mantener `PLATFORM_OWNER_APPROVAL_ENABLED` desactivado, cola/IA/escrituras automáticas desactivadas y `DEVAGENT-001` bloqueada. No ejecutar migraciones remotas ni tocar producción.


## Estado verificado posterior — 2026-12-31 (CI #1808)

Esta actualización sustituye las afirmaciones históricas de la sección 2 que indicaban que OCP no estaba implementado. En la rama `feature/auth-recovery-test` existe una consola privada de solo lectura (`owner-control.html`) que reutiliza la sesión Supabase y consulta los endpoints owner-only `list` e `inspect`. El paquete inspeccionable muestra alcance, diff, preview y hashes de integridad; el contenido se representa mediante `textContent`. No hay controles de emisión/consumo de aprobación ni promoción en esta UI.

CI #1808 (`52865794969`, código `073ed23b210eaf690f8a7627a4b50e52cf873be5`) terminó SUCCESS con los tres jobs obligatorios: `static-checks`, `resend-postgres-isolated` y `deployed-test-smoke`. El job estático validó contratos de lista, UI y navegador; PostgreSQL aislado y smoke TEST también pasaron. Las pruebas autenticadas de Resend, Gemini y preferencias fueron omitidas en el smoke, y los jobs opcionales OIDC/Sigstore fueron omitidos; no deben interpretarse como revalidaciones.

Límites actuales: la página permanece sin despliegue/enlace de producción; read models de CI/agente/tareas/auditoría/roadmap aún pendientes. Esos modelos deben ser autenticados server-side, de solo lectura, con fuente y frescura explícitas y sin secretos ni payloads sensibles. `DEVAGENT-001` sigue bloqueada; flags, ingesta, cola, writer, workers y llamadas de modelo siguen desactivados. No hubo cambios en `main` (`2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`), despliegue ni migración remota.


## Read model de CI — implementación validada (CI #1820, 2026-12-31)

La acción `ci` del endpoint owner-only consulta la API pública de GitHub Actions, fijada a `ikerato/Autonomiq` y `feature/auth-recovery-test`. La consulta se hace después de autenticar la sesión y comprobar membresía activa `platform_owner`. No acepta repositorio ni rama desde el cliente, no requiere token GitHub, limita la respuesta a cinco ejecuciones y 64 KiB, aplica timeout de ocho segundos y valida los campos antes de devolverlos. El modelo incluye fuente, URL de origen, instante de consulta y umbral de frescura.

La UI muestra las ejecuciones y el commit SHA, usando `textContent` y enlaces HTTPS de GitHub. No hay acciones de ejecución. Tests Deno y contrato UI pasaron en CI #1820 (`52866527237`, código `d22022a20759cb326472cad25ef4f9bec95d2793`); los tres jobs obligatorios terminaron SUCCESS. Los jobs opcionales OIDC/Sigstore fueron omitidos.

Read models pendientes: estado del agente, tareas, auditoría y roadmap. Deben derivarse de fuentes existentes y autorizadas, con fuente/frescura y límites explícitos. La UI/Edge Function no se han desplegado; `DEVAGENT-001` continúa bloqueada y no se ha habilitado ejecución, llamadas de modelo ni efectos externos.


## Read model de plan de tareas — validado en CI #1834 (2026-12-31)

La acción `tasks` obtiene `.github/autonomiq-development-tasks.json` de la rama `feature/auth-recovery-test` mediante URL fija de raw GitHub. La lectura está detrás de autenticación y membresía activa `platform_owner`; se limita a 16 KiB y ocho segundos, valida estrictamente IDs, estados, rutas permitidas y dependencias, y devuelve SHA-256, fuente, timestamp y umbral de frescura. No acepta ruta, repositorio ni rama del cliente.

El modelo representa **configuración declarada del repositorio**, no elegibilidad runtime en Supabase. Se identifica con `scope=repository_task_plan_configuration_only`. La configuración actual declara `enabled=false`, `maxTasksPerRun=1` y `DEVAGENT-001` como `blocked`. La elegibilidad efectiva de cualquier propuesta continúa dependiendo de la tabla privada `platform_development_tasks` y del control server-side de aprobación.

La UI etiqueta explícitamente esta diferencia. Tests Deno y contrato UI pasaron en CI #1834 (`52867645240`, HEAD de código `12835265f78b188ad3e12ebca477cb010ed9eec7`); los tres jobs obligatorios finalizaron SUCCESS. No hubo activación, despliegue, migración remota, cambio de estado ni ejecución.


## Read model de auditoría — validado en CI #1842 (2026-12-31)

La acción `audit` consulta dos tablas privadas desde el servidor después de autenticar al propietario: `platform_development_proposal_reviews` y `platform_approval_nonces`. Cada consulta está limitada a 25 filas; el resultado combina como máximo 50 eventos. Se exponen metadatos de revisión y aprobación, con fecha, tipo, estado, alcance y hash de propuesta. No se exponen `record_payload`, diffs, previews, nonce, hash del nonce ni UUID del propietario. Las fechas, IDs, SHA, estados y rutas se validan; errores o filas malformadas producen respuesta 503 fail-closed.

Cada fuente incluye tabla, timestamp de consulta y `staleAfterSeconds=300`. La UI es solo lectura y usa `textContent`. Tests Deno y contrato UI pasaron en CI #1842 (`52868168121`, código `ca19f6c77de03229277a7802312f63bc5e22591d`), con 3/3 jobs obligatorios SUCCESS. No hubo escritura de auditoría, aprobación, despliegue ni migración remota.

Pendiente: read model de estado runtime del agente y vista de roadmap. La fuente de estado debe diferenciar workflow GitHub, configuración de cola, task status en DB y ejecución real; no inferir que el agente está activo a partir de CI.


## Read model de controles del agente — validado en CI #1850 (2026-12-31)

La acción `agent` cruza cuatro fuentes: task-plan JSON y roadmap JSON de la rama fijada, tabla privada `platform_development_tasks` y ledger privado `platform_autonomy_policies`. Requiere owner auth server-side. Los JSON se leen con timeout/límites de bytes y digest SHA-256; las tablas se consultan con service role y límites de filas. No se exponen IDs de políticas ni UUID de propietario.

Se contrastan los flags de cola, ejecución, llamadas de modelo, escrituras y despliegues con el invariante de un agente/una llamada concurrente y el estado de tarea DB. Cualquier divergencia produce `configuration_drift_fail_closed` y ejecución false. El estado coherente produce `disabled_by_policy`; el modelo no afirma que exista un proceso worker activo, solo expone controles declarados y filas de tarea. La vista usa `textContent` y no ofrece acciones de activación.

Tests Deno de cruce de fuentes y fail-closed, contrato de UI, validación de navegador, PostgreSQL aislado y smoke TEST pasaron en CI #1850 (`52868853581`, código `ad8620a974cd9f1af8b02bcb2c459b462c6c48a3`), 3/3 jobs obligatorios SUCCESS. No hubo despliegue ni migración remota.


## Read model de roadmap — validado en CI #1858 (2026-12-31)

La acción `roadmap` lee el JSON del roadmap desde la rama fijada, con timeout y límite de bytes, y valida repo/rama/entorno, campos de control, SHA y estado/dependencias de fases. Devuelve solo una proyección acotada: metadatos de proyecto, fases con estado/dependencias/gates/notas, siguiente paso seguro y controles seleccionados. Incluye digest SHA-256, fuente, timestamp y frescura. No expone el historial completo de CI ni permite editar el JSON.

La UI muestra la vista con `textContent`; no existen acciones de edición ni ejecución. Tests Deno, contrato UI, validación de navegador, PostgreSQL aislado y smoke TEST pasaron en CI #1858 (`52869476365`, código `5160293f9633523a9a8779bfc2284ee4dab059a8`), 3/3 jobs obligatorios SUCCESS. Todos los read models previstos (CI, task plan, audit, agent controls y roadmap) están implementados en la rama y cubiertos por CI.

Pendiente antes de uso real: revisar autenticación/navegación privada y decidir owner provisioning, migraciones remotas y despliegue. La consola no está desplegada; no hay ejecución habilitada.


## Gate de propietario en la UI — validado en CI #1863 (2026-12-31)

La página incluye `noindex,nofollow` y no se enlaza desde `index.html`. Al cargar, obtiene la sesión local únicamente como requisito preliminar; mantiene todos los controles deshabilitados y consulta `action=list` en servidor. Solo después de que el endpoint confirme una membresía activa `platform_owner` habilita los botones. El servidor vuelve a validar sesión/membresía en cada acción; el booleano de UI no es una frontera de seguridad. Ante 401/403/503, los controles se deshabilitan. No hay claves service-role ni signing key en el navegador.

Contrato de UI y navegador pasaron en CI #1863 (`52870681981`, código `90cafbe4428691d8e691665e9ab7305092da9da4`), 3/3 jobs obligatorios SUCCESS. La página no está desplegada ni enlazada; el test de navegación asegura que no aparece en la interfaz cliente.

Pendiente: autorización para provisionar identidad `platform_owner`, aplicar migraciones remotas y desplegar en AUTONOMIQ-TEST. No se debe realizar ninguno de esos pasos automáticamente.


## Habilitación en AUTONOMIQ-TEST — checklist preparado

La guía `docs/OWNER_CONTROL_PLANE_TEST_DEPLOYMENT_CHECKLIST.md` documenta los prerequisitos y pruebas para una futura habilitación TEST. No se ha ejecutado ninguna acción remota. Pendiente autorización: verificar estado remoto de migraciones, provisionar membresía `platform_owner`, configurar secretos server-side, habilitar flag y desplegar Edge Function/página en AUTONOMIQ-TEST. Producción y `main` quedan fuera de alcance.


## Aislamiento multi-owner de ledgers — validado en CI #1867

Las consultas de `platform_approval_nonces` y `platform_autonomy_policies` se filtran por `owner_user_id` igual al usuario autenticado, además de los filtros de estado y límites existentes. El endpoint no devuelve el UUID de propietario ni IDs de política. Los tests Deno verifican que ambos filtros se aplican. Las revisiones de propuestas y la cola son recursos de plataforma, no ledgers privados por usuario.

CI #1867 (`52871328858`, código `094eb2e26032832e0dd9013627c6c3f8d360cd61`) pasó 3/3 jobs obligatorios. No hubo operaciones remotas.
