# AUTONOMIQ — Diseño del motor de automatizaciones

Estado: diseño técnico; todavía no hay motor ejecutable, workers ni migraciones de automatización. No desplegar ni activar procesos externos sin autorización.

## 1. Auditoría del estado actual

- `index.html` contiene `automationsView`, pero solo presenta dos paneles de consulta: solicitudes pendientes de seguimiento (>48 h) y solicitudes esperando respuesta del cliente.
- Los paneles se cargan al entrar en la vista y mediante botones de actualización manual.
- No se encontraron Edge Functions, tablas/migraciones, colas, scheduler ni pruebas de backend específicas para un motor de automatizaciones.
- Por tanto, no afirmar que actualmente existan reglas ejecutables, ejecución programada o envío automático de mensajes.
- El motor debe integrarse con los módulos existentes (Requests, Customers, AI Manager, Calendar, Resend y WhatsApp) mediante adaptadores explícitos, no mediante lógica acoplada a la interfaz.

## 2. Objetivo y límites del primer lanzamiento

Construir un motor multiempresa, auditable y fail-closed que evalúe eventos y reglas, programe trabajos, ejecute solo acciones permitidas y permita pausar todo o una automatización concreta.

El MVP técnico debe empezar con acciones internas y no externas:
1. Detectar solicitudes sin seguimiento tras un umbral configurable.
2. Crear una tarea/recordatorio interno para el propietario.
3. Registrar el resultado y evitar duplicados.
4. Permitir revisar, aprobar, descartar o posponer una acción sugerida.

No enviar correo, WhatsApp, SMS, invitaciones de calendario, pagos ni campañas automáticamente en el primer corte. La ejecución externa será una fase posterior con consentimiento, permisos, límites, configuración de proveedor y autorización de activación.

## 3. Arquitectura lógica

```
Business event / scheduled tick
          |
          v
Event intake + schema validation
          |
          v
Rule matcher (company + enabled + conditions)
          |
          v
Permission & consent policy
          |
          v
Idempotency reservation
          |
          v
Automation run / action queue
          |
          v
Worker lease + bounded execution
          |
          +---- internal action adapter (MVP)
          |
          +---- approval queue (external actions later)
          |
          v
Audit ledger + metrics + retry/dead-letter
```

Componentes:
- **Event intake:** acepta eventos tipados y validados; no acepta nombres arbitrarios de tablas, SQL ni funciones enviadas por el cliente.
- **Rule matcher:** carga reglas activas de la empresa y evalúa un DSL limitado.
- **Policy gate:** comprueba propietario/rol, estado de pausa, consentimiento, permisos por canal, horario, cuotas y clasificación de riesgo.
- **Queue/ledger:** registra la ejecución y reserva idempotencia en una transacción.
- **Worker:** reclama trabajos con lease temporal, ejecuta una acción permitida y confirma resultado.
- **Audit:** conserva quién/qué/por qué/cuándo, resultado y referencia de correlación; nunca tokens, claves, cuerpos sensibles ni datos completos innecesarios.
- **Control plane:** pausa global, por empresa y por regla; límites por empresa; estado de cola y reintentos.

## 4. Modelo de datos propuesto (no migrado)

### `automation_rules`
- `id`, `company_id`, `name`, `description`
- `trigger_type`, `trigger_config` (JSON validado por esquema versionado)
- `conditions` (DSL allowlisted y acotado)
- `action_type`, `action_config` (configuración no secreta)
- `status`: draft / active / paused / archived
- `requires_approval`, `created_by`, `updated_by`, timestamps
- `version` para congelar la versión usada por cada ejecución

### `automation_runs`
- `id`, `company_id`, `rule_id`, `rule_version`
- `trigger_event_id`, `idempotency_key` unique dentro de la empresa
- `status`: queued / running / awaiting_approval / succeeded / skipped / retryable_error / permanent_error / cancelled
- `attempt_count`, `next_attempt_at`, `started_at`, `finished_at`
- `lease_token`, `lease_expires_at`
- `error_code` allowlisted, `correlation_id`, timestamps

### `automation_action_approvals`
- `id`, `company_id`, `run_id`, `action_summary`
- `status`: pending / approved / rejected / expired
- `requested_by`, `decided_by`, `decision_at`, `expires_at`
- La aprobación queda ligada a la versión exacta de la acción; cualquier cambio invalida la aprobación.

### `automation_audit_events`
- `id`, `company_id`, `rule_id`, `run_id`
- `actor_type`, `actor_id`, `event_type`, `result_code`
- `metadata_redacted`, `correlation_id`, `created_at`
- Solo datos mínimos, sin secretos ni payloads personales completos.

### `automation_control_state`
- Estado de pausa global (solo administradores de plataforma).
- Estado de pausa por empresa.
- Contadores/ventanas de cuota y versión de política.
- Los estados de control no se pueden modificar desde el navegador sin autorización y comprobación de rol.

## 5. Seguridad multiempresa y permisos

- RLS por `company_id`; el usuario solo ve reglas, ejecuciones, aprobaciones y auditoría de empresas que posee o administra según roles explícitos.
- Las escrituras de worker usan funciones SQL/RPC acotadas o service role solo en Edge Functions; nunca exponer service role al cliente.
- Las tablas de auditoría son append-only para roles de aplicación. Correcciones se registran como nuevos eventos, no se reescribe el historial.
- La regla no puede elegir una empresa, propietario, endpoint, SQL, Edge Function o nombre de herramienta arbitrario.
- Validar que el objeto afectado pertenece a la misma empresa antes de evaluar y antes de ejecutar.
- Verificar consentimiento por contacto/canal justo antes del envío futuro, no solo al crear la regla.
- Las acciones económicas (cobrar, cambiar precios, emitir reembolsos, contratar, gastar en anuncios) quedan prohibidas para ejecución autónoma.
- Acciones externas de comunicación deben requerir aprobación explícita por defecto, salvo política futura específica y autorización expresa del propietario.

## 6. Condiciones: DSL restringido

No ejecutar JavaScript ni expresiones arbitrarias desde reglas. Usar operadores permitidos y tipados, por ejemplo:
- `eq`, `neq`, `gt`, `gte`, `lt`, `lte`
- `is_empty`, `is_not_empty`
- `and`, `or`, `not`
- Campos allowlisted como `request.status`, `request.created_at`, `request.last_contact_at`, `request.priority`, `customer.consent.email`.

Límites:
- Profundidad máxima 5.
- Máximo 30 nodos por condición.
- Sin consultas externas, loops, regex no acotadas ni acceso a campos secretos.
- Validar tipo, operador y campo antes de guardar y de ejecutar.

## 7. Idempotencia, concurrencia y reintentos

- Clave idempotente determinista: empresa + regla + evento/objeto + versión de regla + ventana de ocurrencia.
- Restricción UNIQUE en base de datos; reserva y creación del run en una única transacción.
- Lease por run con token aleatorio y expiración; solo el worker que posee el token puede confirmar o liberar.
- Si el worker cae, el lease vence y otro worker puede reclamar el run.
- Reintentos solo para errores transitorios allowlisted (timeout, 429, 5xx); nunca para falta de consentimiento, permisos, validación o rechazo definitivo.
- Backoff exponencial con jitter y límite bajo de intentos; sugerencia inicial: 3 intentos y ventanas 1 min / 5 min / 20 min, ajustables por proveedor.
- Tras agotar intentos: dead-letter/permanent_error y alerta interna. No reintentar indefinidamente.
- Antes de repetir una acción externa con resultado ambiguo, reconciliar con el proveedor usando idempotency key o identificador remoto; nunca asumir que el primer intento no tuvo efecto.
- Respetar Retry-After del proveedor cuando exista y aplicar rate limits por empresa y canal.

## 8. Límites y protección contra abuso

Valores iniciales propuestos para pruebas (no producción):
- 1 worker concurrente por empresa y 5 globales.
- Máximo 100 runs nuevos por empresa/hora.
- Máximo 10 reintentos por empresa/hora.
- Tamaño máximo de evento 16 KiB; payload de acción validado y mínimo.
- Ventana de ejecución configurable; zona horaria IANA de la empresa.
- Presupuesto monetario de acciones externas = 0 por defecto.
- Cuotas de email/WhatsApp respetan los límites reales del proveedor y consentimiento; nunca saltarse cuotas.

Los límites deben estar en servidor/DB y no depender de controles visuales.

## 9. Pausa de emergencia y controles

Tres niveles independientes:
1. **Global kill switch:** impide reclamar y ejecutar cualquier run. Solo rol operador de plataforma.
2. **Pausa de empresa:** bloquea todas las ejecuciones de una empresa.
3. **Pausa de regla:** bloquea una regla concreta.

La pausa:
- Se comprueba al recibir el evento, al reclamar el run y justo antes de ejecutar la acción.
- No borra runs ni historial.
- Cancela los trabajos queued cuando corresponda; los running se detienen de forma segura si todavía no realizaron el efecto.
- Si el efecto externo ya se inició, marca el resultado como incierto y exige reconciliación.
- El estado y actor de cada pausa quedan auditados.

## 10. Clasificación de riesgo y aprobación

- **Nivel 0 — interno reversible:** crear recordatorio/tarea interna. Puede ejecutarse tras habilitar el motor.
- **Nivel 1 — preparar borrador:** redactar email/WhatsApp/oferta sin enviar. Puede generarse automáticamente, siempre revisable.
- **Nivel 2 — comunicación externa:** email/WhatsApp/invitación. Requiere consentimiento y aprobación explícita en el MVP.
- **Nivel 3 — económico/irreversible:** cobros, reembolsos, precios, suscripciones, compras, anuncios o eliminación permanente. Nunca autónomo; autorización expresa separada y confirmación de acción.

Las aprobaciones caducan, son de un solo uso y están vinculadas al contenido exacto, destinatario y canal. Cualquier cambio exige nueva aprobación.

## 11. Observabilidad y privacidad

- Métricas: runs queued/running/succeeded/skipped/error, edad de cola, intentos, expiraciones de lease, duplicados evitados, aprobaciones pendientes.
- Trazabilidad con `correlation_id` desde evento hasta acción.
- Códigos de error normalizados; no almacenar respuestas completas de proveedores.
- Retención de auditoría configurable y documentada; aplicar minimización y borrado conforme a la política de datos.
- Alertas ante crecimiento de cola, fallos repetidos, reintentos anómalos o pausa activada.
- Logs sin emails/teléfonos completos, tokens, cuerpos de mensajes ni datos financieros sensibles.

## 12. Secuencia de implementación

1. **Contrato y modelo:** validar eventos, DSL, riesgo y permisos; acordar estados y límites.
2. **Migraciones/RLS:** tablas, índices únicos, RPCs transaccionales y pgTAP multi-tenant.
3. **Motor sin efectos externos:** intake, matcher, queue, leases, idempotencia, kill switches y audit.
4. **Primer worker interno:** recordatorios de seguimiento, sin email ni WhatsApp.
5. **UI:** reglas draft/active/paused, resumen de runs, aprobaciones y pausa de emergencia.
6. **Pruebas adversariales:** cross-tenant, replay, concurrencia, crash, lease expiry, duplicate event, rate limit, paused mid-flight, consent revoked, ambiguous provider result.
7. **Integraciones externas:** solo después de autorización, consentimiento, límites y pruebas separadas por proveedor.

Cada fase debe actualizar `docs/AUTONOMIQ_MASTER.md`. No migrar remoto ni desplegar sin autorización.

## 13. Criterios de aceptación antes de activar

- [ ] RLS y pruebas cross-tenant en todas las tablas.
- [ ] Idempotencia probada con eventos duplicados concurrentes.
- [ ] Worker recupera runs tras crash sin duplicar efectos.
- [ ] Kill switch global/empresa/regla probado en cada punto de ejecución.
- [ ] Reintentos acotados, errores permanentes y dead-letter probados.
- [ ] Consentimiento revocado impide el envío justo antes de la acción.
- [ ] Acciones externas quedan en aprobación por defecto.
- [ ] Logs no contienen secretos ni payloads personales completos.
- [ ] Pruebas aisladas AUTONOMIQ-TEST completas.
- [ ] Aprobación expresa antes de desplegar o habilitar cualquier automatización externa.

Coste inicial previsto: 0 €. Diseñar sobre Supabase existente y tareas internas; no añadir servicios de pago.

## 14. Fase 1 implementada — fundación de datos (28-12-2026)

- Migración local/CI `supabase/migrations/202612280001_automation_engine_foundation.sql` crea seis tablas: reglas, ejecuciones, aprobaciones, auditoría, kill switch global y pausa por empresa.
- RLS activado en las seis tablas. Las reglas son gestionables por el propietario; runs, aprobaciones y auditoría son visibles en lectura solo dentro de la empresa; escrituras de ejecución/auditoría y controles quedan en service_role.
- El kill switch global se inserta en estado pausado; la ausencia de control por empresa también bloquea. No hay forma de encolar una ejecución desde un cliente autenticado.
- RPC `reserve_automation_run` solo ejecutable por service_role: valida regla activa, versión, empresa, tipo de acción allowlisted y ambos controles; inserta la ejecución y evento de auditoría en una transacción. La clave idempotente es única por empresa + regla y repetición devuelve el run original.
- La auditoría conserva referencias y usa FK restrictivas para evitar que borrar reglas/runs elimine el historial. No se almacenan payloads completos ni secretos.
- Acción ejecutable permitida por ahora: `internal.create_follow_up_task`; no se implementan todavía workers, scheduler, ejecución de tareas, correo, WhatsApp ni integraciones externas.
- Prueba pgTAP `supabase/tests/automation_engine_foundation.test.sql` añadida (25 assertions): estructura/RLS, privilegios, default fail-closed, reserva con flags, duplicados, auditoría y aislamiento del propietario. Validada en CI run `52272317937`: los 3 jobs terminaron success; la suite PostgreSQL completa terminó PASS con 298 tests globales, incluida esta suite.
- Sin cambios en Supabase remoto, sin deploy, sin datos reales y coste 0 €.


### Correcciones encontradas durante la validación

- Primera pasada de migración detectó que las FK compuestas de aprobaciones/auditoría necesitaban clave única `(id,company_id)` en runs; añadida antes de volver a probar.
- Primera pasada pgTAP detectó que el test intentaba consultar directamente la tabla de controles de empresa sin permiso SELECT; se cambió por una comprobación de privilegios, manteniendo el control server-only.
- Reejecución completa en CI: migraciones aplicadas a Supabase local efímero; 298 tests PostgreSQL PASS, tests de concurrencia Stripe y WhatsApp PASS, static checks PASS y smoke AUTONOMIQ-TEST PASS. No se conectó a producción ni se aplicó migración remota.

## 15. Worker SQL y tareas internas — primera implementación (28-12-2026)

- Migración `supabase/migrations/202612280002_automation_worker_execution.sql` añade contexto de evento limitado a 8 KiB, clave compuesta de solicitud/empresa y `automation_follow_up_tasks` con RLS tenant-scoped.
- RPC `claim_automation_run`: reclama como máximo un trabajo por llamada usando `FOR UPDATE SKIP LOCKED`; lease configurable 15–300 segundos (60 por defecto), token aleatorio de fencing, contador de intentos y recuperación de leases vencidos. Máximo 3 intentos; trabajos agotados pasan a `permanent_error`.
- RPC `complete_automation_run`: exige run en estado running, lease vigente/token correcto, controles global/empresa activos y regla activa. Obtiene `service_request_id` del contexto reservado (no del navegador), verifica que pertenece a la misma empresa y crea una única tarea interna por `source_run_id` en la misma transacción que marca el run succeeded y registra auditoría.
- RPC `fail_automation_run`: token vigente, códigos de error acotados, reintentos transitorios a 1 y 5 minutos y máximo 3 intentos. No reintenta errores permanentes.
- Las RPC quedan solo para `service_role`; los propietarios solo pueden leer tareas de su empresa. No pueden insertar tareas ni ejecutar/claim runs directamente.
- Prueba pgTAP `supabase/tests/automation_worker_execution.test.sql` (26 assertions) validada en run `52275232914`; la suite PostgreSQL completa terminó `Files=13, Tests=324, Result: PASS`.
- `scripts/test-automation-worker-concurrency.sh` ejecutó dos sesiones PostgreSQL reales: la sesión A mantiene el primer run bloqueado y la sesión B, usando `SKIP LOCKED`, reclama el segundo run con lease distinto. Resultado: PASS en run `52275232914`.
- En el mismo run, `deployed-test-smoke` y `static-checks` terminaron success; resultado final del workflow: **3/3 jobs success** (run `52275232914`).
- Alcance actual: primitivas SQL del worker, todavía no hay Edge Function/cron/scheduler que las invoque; no se ejecuta en segundo plano. No se envían correos/WhatsApp ni se realizan efectos externos.
- Sin migraciones remotas, deploy, secretos ni gasto.
- Resultado de la primera validación PostgreSQL del worker: CI run `52274875606` aplicó ambas migraciones y pasó pgTAP `Files=13, Tests=324, Result: PASS`, incluidas las suites de fundación (25) y worker (26). Static checks y smoke AUTONOMIQ-TEST también pasaron. El job quedó en failure después, exclusivamente porque el nuevo script de concurrencia intentó crear el FIFO en un directorio temporal que se había eliminado durante el cleanup inicial.
- Corregido el setup del directorio FIFO. Nuevo CI run `52275232914` en curso para volver a validar la concurrencia real; no declarar el bloque completo hasta que termine.
- Script `scripts/test-automation-worker-concurrency.sh` y paso CI añadidos: dos sesiones PostgreSQL mantienen un lock real; la segunda debe saltar la primera fila bloqueada y reclamar un run distinto.

## 16. Edge Function de worker — endpoint protegido (28-12-2026)

- Añadidos `supabase/functions/_shared/automation_worker.ts`, tests y entrypoint `supabase/functions/automation-worker/index.ts`.
- Endpoint exclusivamente POST, sin CORS/browser flow, sin body; exige secreto dedicado `AUTOMATION_WORKER_SECRET` de al menos 32 caracteres y flag `AUTOMATION_WORKER_ENABLED === "true"`. Comparación del bearer en tiempo constante. `verify_jwt=false` en Supabase gateway porque la autenticación del endpoint es el secreto interno dedicado; no se utiliza la service-role key como bearer.
- El secreto y flag no se han configurado. Si falta cualquiera, el endpoint queda inoperativo. La función no se ha desplegado y no hay scheduler/cron conectado.
- Una invocación reclama como máximo un run (lease 60 s), valida la forma de la respuesta y el action config, y solo llama a `complete_automation_run` para crear una tarea interna. Errores de validación son permanentes; fallos transitorios se reintentan con el límite SQL existente. No hay email, WhatsApp, pagos, invitaciones ni llamadas a proveedores.
- El claim y la finalización revalidan `internal.create_follow_up_task` allowlisted. El handler no acepta IDs, empresa, contexto ni acciones del request HTTP.
- Tests del handler: 10 Deno tests; CI total Deno 277 passed, 0 failed. CI run `52276412905`: 3/3 jobs success; PostgreSQL 324 tests PASS; concurrencia real de workers PASS; smoke AUTONOMIQ-TEST PASS; static checks PASS.
- No se ha añadido ningún secreto, no se ha activado el worker, no se ha desplegado la función ni aplicado migración remota. Coste 0 €.

## 17. Bandeja de tareas automáticas en Automations (28-12-2026)

- UI lista tareas pendientes de `automation_follow_up_tasks` filtrando empresa y estado, ordenadas por vencimiento y creación. Muestra título, descripción y fecha límite; permite refrescar y completar.
- La tabla no concede UPDATE a authenticated. La finalización usa RPC SECURITY DEFINER `complete_automation_follow_up_task(uuid)`, con `search_path` fijo, autenticación, verificación de propiedad de `companies.owner_id`, transición única pending→completed y evento `automation.task_completed` en auditoría.
- Repetición y usuario de otra empresa devuelven false sin alterar la tarea. No se expone el RPC a anon. La UI no invoca funciones de comunicación ni servicios externos.
- Traducciones añadidas para los cinco idiomas y tests Playwright/pgTAP añadidos. CI run `52278908589`: 3/3 jobs success; Playwright 16 passed; PostgreSQL `Files=14, Tests=332, Result: PASS`; smoke AUTONOMIQ-TEST success. La primera ejecución falló por el tipo de argumento de pgTAP `has_function`; se corrigió a `ARRAY['uuid']` y la reejecución pasó.
- No deploy ni migración remota. El worker permanece bloqueado por secreto y feature flag ausentes.

## 18. Controles de pausa por empresa (28-12-2026)

- Panel Automations muestra la pausa global y la pausa de la empresa. El estado se obtiene mediante RPC owner-only; el propietario puede pausar/reanudar únicamente su empresa mediante RPC auditada.
- El propietario no puede cambiar la pausa global. Si el global stop está activo, la UI impide reanudar la empresa. La base de datos continúa fail-closed ante ausencia de controles; el worker HTTP además requiere secreto y flag exacto.
- Migración `202612280004_automation_company_pause_controls.sql` y pgTAP validados; Playwright verifica el contrato UI. CI run `52280277444`: 3/3 success, 17 Playwright tests passed, PostgreSQL 343 tests PASS y smoke AUTONOMIQ-TEST success. El RPC rechaza reanudar una empresa mientras la pausa global esté activa.
- Sin deploy ni migraciones remotas; no se activa ejecución automática.

## 19. Historial de tareas internas (28-12-2026)

- La UI lista hasta 50 tareas internas con estado pending/completed/cancelled, fecha de creación, vencimiento y descripción. El contador refleja solo pendientes. No se muestran acciones de completar para tareas terminales.
- El acceso sigue filtrado por empresa y protegido por RLS; finalización por RPC owner-only. Tests UI actualizados. CI run `52280971332`: 3/3 success, 17 Playwright tests passed y PostgreSQL 343 tests PASS.

## 20. Editor seguro de reglas (28-12-2026)

- `automation_rules` queda de solo lectura para authenticated a nivel de tabla; la escritura se realiza por `save_automation_rule`, SECURITY DEFINER con `search_path` fijo y comprobación del propietario de `companies`.
- Trigger allowlist: `request.created`, `request.updated`. Condiciones admitidas: arrays opcionales `status_in` y `priority_in`, con enums cerrados y cardinalidad limitada. Acción única: `internal.create_follow_up_task`, con título/descripción acotados. Cualquier key desconocida o acción de proveedor se rechaza.
- Crea/edita/activa/pausa/archiva desde la UI; cada cambio queda auditado y cada edición incrementa rule_version. RLS restringe listado a la empresa propietaria.
- La activación solo almacena estado; no hay todavía despachador de eventos que evalúe condiciones y reserve runs. El worker permanece bloqueado por flag/secreto y pausa global. Ningún efecto externo está permitido.
- Migración y pgTAP/Playwright validados. CI run `52283910775`: 3/3 jobs success; Playwright 19 passed; PostgreSQL `Files=16, Tests=356, Result: PASS`; concurrencia real del worker y smoke AUTONOMIQ-TEST PASS. Las primeras incidencias de test de aislamiento RLS y traducción dinámica se corrigieron antes de la reejecución satisfactoria. Sin migración remota ni deploy.
