# AUTONOMIQ — Diseño de integración con Google Calendar

Fecha: 27-12-2026  
Repositorio: `ikerato/Autonomiq`  
Rama: `feature/auth-recovery-test`  
Estado: diseño técnico; sin OAuth real, secretos, despliegues ni llamadas a Google.

## 1. Auditoría del estado existente

- `index.html` ya contiene el módulo Calendar: creación de citas, asociación opcional con clientes, fecha/hora, descripción, listado y cambios de estado.
- La tabla `public.appointments` existe en `202612200002_test_environment_baseline.sql`, con `company_id`, `customer_id`, `title`, `description`, `appointment_date` y estado `scheduled/completed/cancelled`.
- La tabla tiene RLS y políticas para que cada propietario gestione solo citas de su empresa.
- No se encontraron migraciones, Edge Functions, pruebas ni credenciales específicas de Google Calendar. No hay integración Google existente que deba repetirse.
- La UI actual trabaja únicamente con Supabase; todavía no sincroniza ni consulta Google Calendar.

## 2. Alcance por fases

### Fase A — conexión segura
- OAuth 2.0 de aplicación web, gestionado en servidor; el navegador nunca recibe client secret ni refresh token.
- Inicio de autorización autenticado, con `state` aleatorio de un solo uso, vinculado a propietario y empresa, expiración breve y protección CSRF.
- PKCE S256 cuando sea compatible con el flujo de autorización usado.
- Solicitar acceso offline para obtener refresh token; guardar solo el refresh token cifrado en una bóveda server-only. Access tokens solo en memoria durante las peticiones.
- Validar el redirect URI exacto y el scope concedido. No aceptar URLs de redirección suministradas libremente por el navegador.
- Desconexión con confirmación; revocación del token en Google y borrado local del secreto, con manejo explícito de fallos.

### Fase B — sincronización unidireccional
- Primera versión: AUTONOMIQ → Google Calendar. No importar, sobrescribir ni borrar eventos de Google.
- Vincular cada cita local con un evento remoto mediante tabla de mapping por empresa/cita/calendario.
- Idempotencia: ID de evento determinista derivado del UUID local, junto con restricción única local y recuperación de resultados ambiguos.
- Crear/actualizar solo tras una acción autorizada del propietario o una política de sincronización explícitamente activada.
- No añadir asistentes ni enviar invitaciones/correos por defecto. Cualquier invitación externa exige confirmación separada.
- Los cambios de estado local no deben borrar eventos remotos automáticamente; cancelación remota será una acción separada y confirmada.

### Fase C — disponibilidad
- Consultar disponibilidad solo en calendarios autorizados y dentro del rango necesario.
- Comprobar conflictos locales y remotos antes de sugerir horas. La consulta de disponibilidad no reserva por sí misma.
- Evitar sincronización bidireccional hasta disponer de reglas de conflicto, ETags, tombstones, cursores incrementales y pruebas de reconciliación.

## 3. Modelo de datos propuesto

- `google_calendar_oauth_states`: hash del state, company_id, owner_id, expiración, consumed_at; sin guardar state en claro.
- `google_calendar_credentials`: company_id, owner_id, calendar_id seleccionado, cifrado AES-256-GCM del refresh token, nonce, key_version, scopes concedidos, timestamps y estado de conexión. RLS activado y sin permisos de navegador; solo service_role.
- `google_calendar_event_links`: company_id, appointment_id, calendar_id, google_event_id, etag, last_synced_at, sync_status y error_code genérico. FK compuesta para aislamiento tenant y unique(company_id, appointment_id, calendar_id).
- RPCs transaccionales y SECURITY DEFINER solo si se necesitan para consumir state o persistir credenciales; search_path fijo, permisos mínimos y tests multiempresa.

## 4. Controles de seguridad y operación

- Kill switch de servidor apagado por defecto y UI deshabilitada hasta completar despliegue autorizado en AUTONOMIQ-TEST.
- No incluir access/refresh tokens, authorization codes, client secrets ni cuerpos OAuth en logs, respuestas o auditoría.
- Cifrado con clave propia de Google Calendar, separada de Meta y de los eventos WhatsApp; AAD vinculado a empresa y cuenta/calendario.
- Limitar tamaño de cuerpos, validar JWT, origen permitido, propietario, empresa, IDs, fechas, zona horaria IANA y scopes.
- Manejar expiración, revocación, `invalid_grant`, 401/403/429/5xx, timeout y resultados ambiguos sin duplicar eventos.
- Auditoría sin secretos, límites de frecuencia, reintentos acotados, backoff y pausa de emergencia.
- Pruebas simuladas de OAuth state replay/expiry/CSRF, tenant isolation, cifrado, refresh token ausente, revocación, eventos idempotentes, ETag y errores del proveedor.

## 5. Restricciones de producto y coste

- Mantener presupuesto 0 €. No activar facturación de Google Cloud ni contratar servicios.
- No crear OAuth client, consent screen, proyecto Cloud ni añadir secretos sin autorización expresa del propietario.
- No hacer llamadas reales a Google ni sincronizar calendarios en esta fase.
- La documentación oficial de Google requiere `access_type=offline` para recibir refresh tokens y permitir acceso cuando el usuario no está presente. Solicitar el mínimo scope necesario y revisar la pantalla de consentimiento antes de una conexión real.
- En la inserción de eventos, Google documenta `sendUpdates`; el valor `none` puede afectar la sincronización con calendarios externos. Por eso AUTONOMIQ no debe añadir asistentes ni asumir que suprimir notificaciones es inocuo.
- Respetar cuotas por proyecto/usuario; monitorizar límites y no habilitar facturación para resolverlos automáticamente.

## 6. Fuentes oficiales

- OAuth 2.0 Web Server Applications: https://developers.google.com/identity/protocols/oauth2/web-server
- Events: insert y parámetro sendUpdates: https://developers.google.com/workspace/calendar/api/v3/reference/events/insert
- Cuotas de Calendar API: https://developers.google.com/workspace/calendar/api/guides/quotas
- Crear eventos e IDs para evitar duplicados: https://developers.google.com/workspace/calendar/api/guides/create-events

## 7. Siguiente paso técnico

Implementar primero el helper puro de OAuth (validación de configuración, generación de URL, state/PKCE y parser de respuesta) y sus tests Deno simulados. Después diseñar migraciones de state y bóveda cifrada. Mantener el kill switch apagado; no configurar secretos, no desplegar y no iniciar OAuth real.

## 8. Primera capa de bóveda y estado OAuth (27-12-2026)

- Añadida migración local/CI `202612270004_google_calendar_oauth_vault.sql`.
- `google_calendar_oauth_states` almacena hash SHA-256 del state, propietario/empresa, expiración y verifier PKCE cifrado; consumo atómico one-time mediante RPC `consume_google_calendar_oauth_state`, disponible solo para service_role.
- `google_calendar_credentials` almacena refresh token AES-256-GCM, nonce, versión de clave, calendario y scopes; RLS activado, sin permisos para anon/authenticated y acceso de lectura/escritura solo desde servidor.
- RPC `store_google_calendar_credential` valida relación propietario/empresa y envelope antes de persistir; `disconnect_google_calendar` permite al propietario eliminar su bóveda y estados pendientes.
- Añadido helper `google_calendar_credential_encryption.ts`: clave dedicada, AAD autenticado ligado a tenant, propietario, versión y propósito (`refresh_token` o `pkce_verifier`). No reutiliza la clave de Meta.
- Tests Deno cubren round-trip, tenant/owner binding, purpose/version binding y configuración inválida. Test pgTAP comprueba RLS, permisos y acceso a RPC.
- CI ampliado para type-check y tests de cifrado; la suite PostgreSQL aislada aplica la migración local y ejecuta el test pgTAP.
- CI run `52089618799` completó los tres jobs en success: type-check/Deno, smoke AUTONOMIQ-TEST y PostgreSQL aislado. La migración se aplicó solo en la base efímera y el test pgTAP quedó incluido.\n- Todavía no existen endpoints OAuth, no se ha configurado clave/secret, no se ha iniciado OAuth ni llamado a Google. No desplegado ni migrado remotamente; kill switch no creado/activado. Coste 0 €.

## 9. Endpoint OAuth inicial (preparado, aún no activable)

- Añadida Edge Function `google-calendar-oauth` con `verify_jwt=false` para permitir el callback GET de Google. El inicio POST valida manualmente JWT, origen permitido, propietario/empresa y cuerpo limitado a 4 KiB.
- Kill switch `GOOGLE_CALENDAR_OAUTH_ENABLED` debe ser exactamente `true`; permanece sin configurar y por tanto cerrado. Callback consume state de un solo uso, comprueba expiración, descifra verifier PKCE, intercambia el code server-side, cifra refresh token y lo guarda mediante RPC service_role.
- La redirección de vuelta usa exclusivamente `APP_OAUTH_RETURN_URL` configurada en servidor; no reenvía authorization code ni state. Respuestas sin secretos y sin diagnósticos del proveedor.
- El inicio elimina estados pendientes previos de esa empresa; índice único parcial impide más de un estado pendiente por empresa, evitando carreras/repetición simultánea.
- Tests Deno iniciales verifican flag apagado, JWT obligatorio y callback cerrado con redirección fija. El CI run `52090059325` ya tiene static-checks y smoke en success; PostgreSQL aislado continúa ejecutándose al registrar esta nota.
- No se ha configurado OAuth client, secretos ni claves; no se ha iniciado OAuth ni llamado a Google. La función no está desplegada y no se ha aplicado ninguna migración remota. Coste 0 €.

### Revisión de aislamiento posterior al primer CI

- La tabla de estados OAuth ahora también tiene FK compuesta `(company_id, owner_id)` hacia `companies`; no basta con validar el propietario solo en el handler.
- La desconexión SQL se corrigió para recibir `p_company_id` y eliminar únicamente credenciales/estados de esa empresa del propietario autenticado. Evita desconectar por accidente todas las empresas del mismo propietario.
- Se mantiene índice único parcial de un estado pendiente por empresa para evitar callbacks paralelos/repeticiones de inicio.
- Estos cambios adicionales están en CI run `52090349915`, actualmente queued; no declarar validación hasta finalizar.

- CI de aislamiento actualizado run `52090349915` finalizó 3/3 success. Static-checks (incluye type-check y Deno tests del handler), smoke AUTONOMIQ-TEST y PostgreSQL aislado (migraciones locales, Stripe/WhatsApp concurrency, Stripe recovery y Resend PostgreSQL/Auth/RLS) PASS.
- La migración con FK compuesta owner/company y desconexión limitada a una empresa se aplicó correctamente en Supabase local efímero. No hubo migración remota.
- Antes de habilitar OAuth quedan pendientes tests de callback exitoso/replay/expiración/errores de proveedor, limitación de frecuencia, UI/consentimiento, política de revocación Google al desconectar y configuración OAuth con autorización expresa. La feature flag sigue sin configurar y la Edge Function no está desplegada.

### Pruebas ampliadas de callback (27-12-2026)

- Se añaden tests simulados de callback correcto: state válido consumido antes de intercambiar code, verifier PKCE recuperado server-side, token response validada, refresh token cifrado antes de llamar a la RPC de persistencia y redirección sin secretos.
- Se añade test de replay: si la RPC de consumo no devuelve state (ya consumido/invalidado), no se llama a Google ni se guarda credencial.
- CI run `52090649246` finalizó 3/3 success: static-checks (incluye type-check y tests de callback), smoke AUTONOMIQ-TEST y PostgreSQL aislado (migraciones, Stripe/WhatsApp concurrency, Stripe recovery y Resend PostgreSQL/Auth/RLS).
- La desconexión actual elimina localmente credenciales y estados de una sola empresa; todavía no revoca el grant en Google. Debe implementarse y probarse revocación remota antes de presentar la desconexión como revocación completa.
- Antes de activar siguen pendientes expiración y errores de proveedor del callback, limitador explícito de frecuencia, UI/consentimiento, revocación Google, configuración OAuth autorizada y despliegue autorizado. Feature flag OFF; no OAuth real ni llamadas a Google.

### Limitación de frecuencia del inicio OAuth

- Se añade tabla server-only `google_calendar_oauth_start_limits` y RPC `reserve_google_calendar_oauth_start`, con máximo de 5 inicios por empresa en ventana de 15 minutos. La RPC comprueba que el propietario coincide con la empresa, actualiza el contador de forma atómica y solo service_role puede ejecutarla.
- El handler consulta el limitador antes de generar state/PKCE; ante exceso responde HTTP 429 y no inserta state ni inicia comunicación externa.
- pgTAP comprueba RLS y privilegios mínimos; Deno test comprueba el rechazo 429 antes de crear state. CI run pendiente tras los últimos commits.

- CI final del limitador run `52091137246`: 3/3 success. El primer intento `52091018166` detectó TS7053 únicamente en el test de entorno; se corrigió tipando el mapa como `Record<string,string>`. El run corregido pasó static-checks/Deno, smoke AUTONOMIQ-TEST y PostgreSQL aislado. La migración con limitador se aplicó solo en base efímera y todas las suites finalizaron en success.
- Resultado: el inicio OAuth queda protegido por máximo 5 intentos por empresa cada 15 minutos, además del state one-time y único pendiente. El límite es server-side y cerrado a roles browser.

### Pruebas adicionales y preparación de revocación (27-12-2026)

- Se amplían tests del callback: state ausente/expirado se rechaza antes de consumir o contactar con Google; una denegación del usuario/proveedor consume el state one-time y no intenta intercambiar code.
- Se añade helper independiente `google_calendar_token_revocation.ts`: revocación server-side por HTTPS, timeout de 10 s, sin reintentos, sin devolver ni registrar token; distingue revocación correcta, token ya inválido y errores de proveedor/red. Solo permite borrar la credencial local cuando Google confirma revocación o `invalid_token`.
- Tests cubren POST HTTPS, token solo en body, éxito, token inválido y fallos del proveedor/red. El workflow CI incluye type-check y Deno tests del helper.
- CI del callback run `52091564818`: 3/3 success. CI actual de revocación run `52091698273`: static-checks y smoke success; PostgreSQL aislado sigue ejecutándose al registrar esta nota. Pendiente resultado final del job aislado.
- El helper aún no está conectado a una Edge Function de desconexión; la desconexión SQL actual solo elimina credenciales locales y no debe presentarse como revocación Google. No se ha llamado a Google ni desplegado nada.

- CI de revocación run `52091698273` finalizó 3/3 success: static-checks (incluye type-check y Deno tests del helper/callback), smoke AUTONOMIQ-TEST y PostgreSQL aislado. La base efímera aplicó todas las migraciones locales; Stripe concurrency, WhatsApp inbound concurrency, Stripe recovery y Resend PostgreSQL/Auth/RLS terminaron en success.
- Este CI valida el helper y los tests, no una desconexión completa: falta integrarlo en una Edge Function autenticada y añadir tests de propietario/empresa, fallo de revocación y borrado local condicionado al resultado remoto.

### Desconexión con revocación previa y controles de Settings

- Se crea Edge Function `google-calendar-disconnect`, separada del endpoint OAuth y con `verify_jwt=true`. Comprueba sesión Supabase, origen permitido y pertenencia owner/company antes de consultar la bóveda server-only.
- La función descifra el refresh token únicamente en servidor, solicita revocación a Google y solo después llama a RPC service_role-only `delete_google_calendar_credential_after_revocation`. La RPC exige company, owner y credential ID exactos, y elimina estados pendientes solo si elimina la credencial coincidente.
- Si Google falla/no responde, se conserva la credencial local. Si hay reemplazo concurrente, la RPC no elimina la nueva credencial y el endpoint responde 409. Si revocación remota se completa pero falla la limpieza local, devuelve 503 para reconciliación; no afirma desconexión completa.
- La migración `202612270005_google_calendar_disconnect_after_revocation.sql` elimina el antiguo RPC browser-callable de borrado local, que habría permitido saltarse la revocación.
- Tests Deno añadidos: autenticación, tenant isolation, error de proveedor/red sin borrado, orden revocar→borrar, protección ante reemplazo concurrente, error de limpieza y operación idempotente sin credencial.
- Settings incorpora tarjeta Google Calendar con controles de conexión/desconexión y textos en EN/ES/FR/IT/DE. UI gate `GOOGLE_CALENDAR_UI_ENABLED=false`, ambos botones disabled; no puede iniciar OAuth ni desconectar todavía.
- CI run `52092495800` pendiente en el momento de actualizar este documento: smoke TEST success; static-checks y PostgreSQL aislado siguen ejecutándose. No declarar validado hasta completar los tres trabajos.
- No OAuth client, secretos, llamadas a Google, deploy ni migración remota. Coste 0 €.

### Renovación OAuth y sincronización unidireccional de citas (27-12-2026)

- Se implementa `google_calendar_token_refresh.ts`: refresh token se envía por POST HTTPS al token endpoint de Google, con timeout 10 s, no-store, sin retry ni logs; access token solo vive en memoria de la invocación. `invalid_grant` se clasifica separadamente para exigir reautorización. No se persiste access token.
- Se implementa `google_calendar_events.ts`: ID determinista por appointment UUID, dentro del alfabeto base32hex admitido por Google. Actualización idempotente vía PATCH; si no existe, INSERT con ID determinista; si hay conflicto 409, PATCH del evento existente. Cancelación elimina el evento; 404/410 se consideran ya ausente. No se incluyen asistentes ni datos de contacto.
- No se envían invitaciones ni se añade attendees. La duración se guarda en `appointments.duration_minutes`, rango 5–1440 y valor inicial 30 minutos, editable al crear una cita. Sincronización solo por acción manual; no se activa sync automático en segundo plano.
- Migración `202612270006_google_calendar_event_sync.sql`: duración de cita, ledger privado `google_calendar_event_sync`, RPC service_role-only para registrar estado y RPC para marcar reautorización requerida. No hay acceso browser a ledger ni tokens.
- Edge Function `google-calendar-sync`: JWT, CORS allowlist, validación owner/company/appointment, bóveda server-only, descifrado AES-GCM, renovación access token y sincronización. Flag `GOOGLE_CALENDAR_SYNC_ENABLED` exacto `true`; ausente/off bloquea antes de leer credenciales. `verify_jwt=true`.
- UI Calendar añade duración y botón de sincronización manual; `GOOGLE_CALENDAR_SYNC_UI_ENABLED=false`, botón disabled. Settings connect/disconnect siguen disabled por `GOOGLE_CALENDAR_UI_ENABLED=false`.
- Tests Deno para refresh, event ID, create/update, conflicto concurrente, cancelación, auth/tenant, invalid_grant y ledger. pgTAP para RLS/privilegios del ledger. Workflow incluye type-check, tests Deno y migraciones/test PostgreSQL local.
- Google docs consultadas: refresh token OAuth (POST token endpoint); Events PATCH/insert/delete y event IDs base32hex. PATCH tiene coste de cuota superior a PUT; se limita a sync manual para evitar llamadas innecesarias. No attendees, no sync bidireccional.
- CI anterior de desconexión `52092627209`: 3/3 success. CI de renovación/sync run `52130635605`: static-checks y smoke success; PostgreSQL aislado sigue ejecutándose al registrar esta nota. CI actual con UI/duración run `52130762214`: smoke success, static-checks y PostgreSQL aislado siguen ejecutándose. No declarar el bloque actual validado hasta completar el último run 3/3.
- No OAuth client, secretos nuevos, llamadas a Google, deploy ni migraciones remotas. Coste 0 €.

### Ajustes de validación y compatibilidad del entorno actual

- CI run `52131004856` finalizó 3/3 success: static-checks (incluye type-check, tests Deno y Playwright/i18n), smoke AUTONOMIQ-TEST y PostgreSQL aislado (migraciones locales y suites SQL).
- El test de conflicto concurrente se corrigió para simular PATCH 404 solo en el primer intento, POST 409 y PATCH exitoso posterior. La primera auditoría UI detectó que el botón se genera dinámicamente (no existe ID estático); el contrato ahora valida el código generador. La auditoría i18n detectó las etiquetas de duración sin marcar; se añadieron claves traducidas en los cinco idiomas.
- Se corrigió el handler para no responder como reautorización requerida si fallan las RPC que marcan el estado de credencial o registran el ledger.
- Compatibilidad importante: la migración `202612270006` solo se ha aplicado en CI local. Mientras `GOOGLE_CALENDAR_SYNC_UI_ENABLED=false`, el formulario no envía `duration_minutes`, la consulta no selecciona esa columna y el selector queda deshabilitado. Así el preview actual no depende de una migración remota pendiente.
- CI tras los últimos cambios de compatibilidad run `52131284896`: smoke AUTONOMIQ-TEST success; static-checks y PostgreSQL aislado siguen ejecutándose al actualizar esta nota. Pendiente completar 3/3.

- CI final del bloque Google Calendar sync run `52131284896` (commit `7c0dce232deefb86ee72acfd91e36c74c951d332`) terminó 3/3 success: `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`. En static pasan type-check de OAuth/disconnect/refresh/sync endpoints, tests Deno, contratos de UI y Playwright/i18n. En PostgreSQL efímero pasan migraciones locales, Stripe/WhatsApp concurrency, Stripe recovery, Resend PostgreSQL/Auth/RLS y pgTAP del ledger Google Calendar.
- La compatibilidad con el backend remoto sin migrar está protegida: flags UI/API OFF, el selector de duración deshabilitado y el frontend no selecciona ni inserta la columna nueva. La migración 006 solo se aplicó en Supabase local efímero del CI.
- Pendiente antes de habilitar: rate limiting específico de sincronización, prueba de OAuth real con credenciales TEST autorizadas, revisar consentimiento/copy, aplicar migración solo con autorización y desplegar endpoints solo con autorización. No hay llamadas Google ni despliegues.

### Límite de frecuencia para sincronización manual

- Se añade migración `202612270007_google_calendar_sync_rate_limit.sql` con tabla server-only `google_calendar_sync_limits` y RPC `reserve_google_calendar_sync`. Máximo 30 sincronizaciones por empresa en ventana móvil de 1 minuto; el upsert es atómico y comprueba owner/company/appointment. No se expone el contador a roles browser.
- El handler reserva cuota después de validar sesión y cita, pero antes de consultar la bóveda de credenciales. Si excede límite responde 429; si falla la RPC responde 503 y no llama a Google.
- Tests Deno verifican que el rechazo de cuota ocurre antes de leer la bóveda. pgTAP comprueba RLS y privilegios mínimos del limitador.
- CI run `52131895120` terminó 3/3 success: static-checks (incluye type-check, tests Deno y Playwright/i18n), smoke AUTONOMIQ-TEST y PostgreSQL aislado (migración 007, 13 checks pgTAP del ledger/limitador y suites de Stripe/WhatsApp/Resend).
- Primer intento del test del limitador detectó un mock de test que llamaba con argumentos a una factoría sin argumentos; corregido en `83a78e4`. La prueba de cuota, los type-checks y CI completo pasan en run `52131895120`.
- El rate limit reduce el riesgo de cuota, pero no sustituye un límite de gasto/cuota configurado en Google Cloud. No hay OAuth real ni llamadas a Google. Flag de sync OFF.

### Endpoint de consulta del estado de conexión (27-12-2026)

- Se añade `google-calendar-status`, endpoint POST autenticado con JWT y CORS allowlist. Comprueba sesión y propiedad de empresa antes de consultar la bóveda mediante service_role.
- Solo devuelve `not_connected`, `connected` o `reauthorization_required`, y en los estados conectados únicamente el timestamp. Nunca devuelve calendar ID, scopes, tokens, ciphertext ni metadatos de cifrado.
- Feature gate independiente `GOOGLE_CALENDAR_STATUS_ENABLED` debe ser exactamente `true`; permanece sin configurar, por lo que el endpoint responde 403 antes de acceder a auth/storage. `verify_jwt=true`.
- Settings añade estado accesible y botón de refresco, traducciones EN/ES/FR/IT/DE. La UI usa `GOOGLE_CALENDAR_STATUS_UI_ENABLED=false`, por lo que no invoca el endpoint aún. OAuth connect/disconnect/sync siguen deshabilitados.
- Tests cubren gate OFF, falta de JWT, tenant isolation, connected, not_connected, reauthorization_required, salida sin secretos, estado malformado y errores DB.
- CI inicial run `52137676733` detectó TS7053 solo en el tipo de un objeto de entorno del test; corregido tipando el fixture como `Record<string,string>`. CI de corrección run `52137781599`: smoke AUTONOMIQ-TEST success; static-checks y PostgreSQL aislado seguían en ejecución al registrar este apunte. No declarar aún validado hasta completar 3/3.
- No se ha aplicado ninguna migración remota, desplegado el endpoint, configurado el gate ni conectado Google. Coste 0 €.

### Flujo de conexión/desconexión en Settings

- Se conectan los controles de Settings con los endpoints existentes: OAuth start `google-calendar-oauth` y revocación/desconexión `google-calendar-disconnect`.
- El frontend valida que la URL OAuth sea exactamente `https://accounts.google.com/o/oauth2/v2/auth`, que use response_type=code y que incluya state y PKCE challenge antes de redirigir.
- La desconexión requiere confirmación explícita del usuario. Si Google no confirma revocación, la UI informa que el acceso podría seguir activo; no afirma desconexión.
- Los botones solo se habilitarían cuando ambos gates UI estén activados y el endpoint de estado devuelva el estado correspondiente. Actualmente `GOOGLE_CALENDAR_UI_ENABLED=false` y `GOOGLE_CALENDAR_STATUS_UI_ENABLED=false`; botones disabled.
- CI run `52138135523` para el wiring de Settings completado 3/3 success: static-checks (type-check, Deno, contratos UI, Playwright/i18n), smoke AUTONOMIQ-TEST y PostgreSQL aislado. La prueba de UI verifica gates, validación de URL, confirmación de desconexión y traducciones.
- No OAuth client, secretos, llamadas a Google, migraciones remotas ni despliegues. Coste 0 €.

### Retorno OAuth en la interfaz (27-12-2026)

- Settings procesa el parámetro `google_calendar` de retorno (`connected` o `error`) exactamente una vez, elimina el parámetro de la URL con `history.replaceState` y conserva los demás parámetros/hash.
- Un retorno `connected` nunca se presenta como conexión verificada por sí solo: consulta el endpoint de estado y solo confirma éxito si la bóveda responde `connected`. Si el gate de estado sigue apagado, muestra explícitamente que no se puede verificar; no afirma que la cuenta esté conectada.
- Un retorno `error`, valor desconocido o parámetros duplicados muestran mensaje genérico sin filtrar código OAuth ni state. Mensajes traducidos EN/ES/FR/IT/DE.
- El retorno OAuth y el callback server-side se mantienen separados de la sesión del navegador: `google-calendar-oauth` tiene `verify_jwt=false` para permitir GET del proveedor; el handler exige JWT para POST de inicio y el callback exige state aleatorio one-time con hash, expiry y consumo atómico antes del intercambio.

### Verificación CI del retorno OAuth (27-12-2026)

- El código de retorno y su contrato UI se validaron en CI: run `52139534952` (commit `22b307b`) terminó 3/3 success; run `52139540186` (commit `26364dc`) terminó 3/3 success incluyendo el test actualizado de contrato UI. Los jobs son `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`.
- Static checks incluyen Playwright/i18n, contrato Settings, `deno check` y suites Deno OAuth start/callback, state one-time, provider denial, expiry/replay, credential encryption, token revocation, disconnect, token refresh, events, sync y status. PostgreSQL efímero valida migraciones locales y pgTAP; no se ejecutó migración remota.
- Revisión SQL: RLS activa en state/credential vault/limiter; anon y authenticated sin lectura de vault; consume-state, delete-after-revocation y rate-limit RPC solo service_role. El callback es público a nivel gateway solo para recibir Google GET, pero el handler restringe POST de inicio a JWT y el callback a state hash, expiración y consumo atómico.
- Sin credenciales OAuth, sin cuenta Google vinculada, sin llamadas a Google, sin deploys y sin migraciones remotas. Gates permanecen OFF. Coste 0 €.

### Kill switch server-side para desconexión

- Se detectó que el endpoint de desconexión tenía JWT, validación de owner/tenant y revocación previa al borrado, pero no un kill switch propio. Se añade `GOOGLE_CALENDAR_DISCONNECT_ENABLED`, que debe ser exactamente `true`; ausente, false o valor distinto bloquea con 403 antes de crear clientes o leer la bóveda.
- Los tests Deno cubren los tres estados cerrados y conservan los escenarios de owner, cross-tenant, rechazo/timeout Google, credencial reemplazada y borrado condicional. El frontend ya mantiene los botones deshabilitados.
- No se configura la variable ni se habilita el endpoint. Coste 0 €.

### Estado de CI del kill switch de desconexión

- El primer CI run `52140113911` detectó dos errores de tipado en el test nuevo (fixture sin argumento obligatorio y tipo de retorno del env mock). El handler pasó su type-check; se corrigió el fixture del test en commit `f5a48e6`.
- CI de corrección run `52140206687`: smoke AUTONOMIQ-TEST success; static-checks y PostgreSQL aislado seguían en ejecución al registrar esta actualización. No declarar el bloque validado hasta completar los tres jobs.

### CI final del kill switch de desconexión (27-12-2026)

- Run `52140206687` (commit de test `f5a48e6`) completado 3/3 success: `static-checks`, `deployed-test-smoke`, `resend-postgres-isolated`.
- El test Deno verifica que el endpoint de desconexión bloquea por defecto si `GOOGLE_CALENDAR_DISCONNECT_ENABLED` falta, es `false` o usa valor distinto de `true`; ningún cliente ni bóveda se consulta. Los casos existentes de revocación y borrado condicional también pasan.
- PostgreSQL aislado aplicó migraciones únicamente a su instancia efímera y completó pruebas de concurrencia Stripe/WhatsApp y suites Resend. No hubo migraciones remotas.

### Cobertura adicional de seguridad en el endpoint sync

- Nuevos tests cubren kill switch ausente/false/malformado, método HTTP, CORS/origen, límite de 4 KiB y JSON malformado. Se mantienen los tests de tenant, rate limit, refresh, reauthorization y ledger.
- Los tests se incorporan a la suite Deno ya referenciada por el workflow; falta que CI ejecute el commit.

### Resultado de validación CI del endpoint sync

- Run `52141162998` terminó 3/3 success. Static checks (Deno, pruebas de Google Calendar, Playwright/i18n), smoke AUTONOMIQ-TEST y PostgreSQL aislado completados correctamente.
- Deploy workflows omitidos. No se conectó Google ni se llamó a sus APIs; no se desplegó ni migró remotamente. Gates OFF, coste 0 €.

### Exclusión mutua por cita en sincronización

- Las operaciones simultáneas sobre una misma cita se serializan mediante un lease de base de datos de 2 minutos. La adquisición es atómica; la liberación requiere el token de esa ejecución; un lease abandonado expira automáticamente.
- El endpoint toma el lease después de la cuota y antes de consultar la bóveda, manteniendo la exclusión durante refresh y Calendar API. Una operación solapada recibe 409 y puede reintentarse más tarde.
- Se añaden tests Deno y pgTAP para orden, bloqueo, liberación y permisos; CI pendiente.

### Resultado CI del lease de sincronización

- Run `52142247815` completado 3/3 success. Static checks (Deno, pruebas de sincronización/lease y Playwright/i18n), smoke AUTONOMIQ-TEST y PostgreSQL aislado completados.
- El PostgreSQL efímero aplicó la migración `202612270008_google_calendar_sync_lease.sql` y pasó las pruebas de base de datos. No hubo migración remota, deploy ni llamadas a Google. Gates OFF, coste 0 €.

### Reconciliación de cambios locales durante una sincronización

- La función vuelve a consultar la cita después de adquirir el lease y antes de acceder a la bóveda, evitando iniciar con una instantánea antigua mientras esperaba el bloqueo.
- Tras la operación remota realiza read-after-write local. Si cambió título, descripción, fecha/hora, duración o estado, escribe `stale` en el ledger sin actualizar `last_synced_at` y devuelve 409; el propietario puede reintentar para enviar la versión actual.
- La migración `202612270009_google_calendar_stale_sync_status.sql` añade el estado `stale`. Tests Deno y pgTAP incluidos; pendiente CI.

### Resultado CI de reconciliación de cambios concurrentes

- Run `52143159075` completado 3/3 success. Static checks (Deno y pruebas stale sync), smoke AUTONOMIQ-TEST y PostgreSQL aislado completados.
- La migración `202612270009_google_calendar_stale_sync_status.sql` se aplicó únicamente en la base efímera; pgTAP y suites de concurrencia/Resend/Stripe/WhatsApp pasaron. Sin migración remota, deploy ni llamadas Google. Gates OFF, coste 0 €.

### Recuperación de resultados remotos inciertos

- El ledger incorpora `reconciliation_required` para timeout/excepción de proveedor, respuesta de red ambigua o fallo al confirmar el resultado local después de una llamada remota. Los estados no exitosos conservan `last_synced_at` como dato histórico, sin presentarlo como sincronización actual.
- RPC `list_google_calendar_sync_recovery` (service_role-only) devuelve como máximo 100 citas pendientes por owner/company, sin Google event ID, calendar ID ni tokens. La Edge Function `google-calendar-sync-recovery` exige JWT, CORS, owner/company y gate propio apagado por defecto.
- La cola es de consulta y revisión; no dispara reintentos ni llamadas a Google. La recuperación posterior se hace mediante acción manual existente, que usa event IDs deterministas y operaciones idempotentes.
- Deno y pgTAP añadidos; pendiente CI. Sin OAuth real, llamadas Google, deploy ni migración remota.

### Resultado CI de recuperación

- Run `52144363241` completado 3/3 success. Static checks (Deno y pruebas del handler sync/recovery), smoke AUTONOMIQ-TEST y PostgreSQL aislado completados.
- La migración `202612270010_google_calendar_sync_recovery.sql` se aplicó únicamente en PostgreSQL efímero; pgTAP y suites Stripe/WhatsApp/Resend pasaron. Sin migración remota, deploy ni llamadas a Google. Feature gates OFF.

### Interfaz de revisión de sincronizaciones pendientes

- Calendar muestra una lista de estados `stale`, `error`, `reauthorization_required` y `reconciliation_required`, con fecha y último éxito confirmado, sin exponer IDs internos de Google.
- La cola y su botón de refresco están detrás del gate UI `GOOGLE_CALENDAR_SYNC_RECOVERY_UI_ENABLED=false`. El reintento requiere confirmación del propietario y usa la sincronización manual existente; permanece deshabilitado hasta que el gate de sincronización también se habilite. No hay retry automático.
- Traducciones EN/ES/FR/IT/DE y contrato CI añadidos. Pendiente resultado CI; sin llamadas Google ni despliegue.

### Resultado CI de la interfaz de recuperación

- Run `52145285908` completado 3/3 success. Static checks (contrato UI recovery, sintaxis HTML/JS, Deno y browser validation), smoke AUTONOMIQ-TEST y PostgreSQL aislado completados.
- El contrato UI confirma traducciones en cinco idiomas, gates apagados, reintento solo manual y ausencia de reintentos automáticos. Sin deploy, migración remota ni llamadas Google.

### Exclusión mutua de sincronización y desconexión

- La bóveda incorpora estado `disconnecting` con persistencia del estado anterior. La RPC service_role-only `begin_google_calendar_disconnect` marca la conexión solo cuando no hay leases activos de sincronización de citas para esa empresa. Los endpoints sync solo continúan si la conexión está `connected`.
- La desconexión adquiere el bloqueo antes de descifrar/revocar. Rechazo definitivo de Google restaura el estado previo; resultado de red ambiguo conserva el bloqueo y permite repetir la revocación. El borrado local solo se permite tras revocación confirmada y estado `disconnecting`.
- UI Settings muestra desconexión en curso y evita iniciar conexión/desconexión concurrente. Tests Deno, pgTAP y contrato UI pasan.
- CI run `52146787797`: 3/3 success. Migración aplicada solo en PostgreSQL local efímero. Sin migración remota, deploy ni llamadas Google.

### Semántica de sincronización y aviso al propietario

- La sincronización es estrictamente unidireccional AUTONOMIQ → Google. AUTONOMIQ es fuente de verdad para título, descripción, inicio y fin. El siguiente sync sobrescribe cambios externos en esos campos; si un evento se borró en Google, se recrea con ID determinista; si la cita local se cancela, se elimina el evento remoto. No se importan cambios Google→AUTONOMIQ ni se añaden invitados/invitaciones.
- Settings presenta esta advertencia antes de permitir conexión, en EN/ES/FR/IT/DE. La prueba de contrato verifica la divulgación y Deno verifica los campos canónicos enviados en PATCH.
- CI run `52147374760` completado 3/3 success, incluyendo static/browser checks, smoke AUTONOMIQ-TEST y PostgreSQL aislado. Sin llamadas Google ni despliegue.

### Exclusión mutua entre sincronización, desconexión y callback OAuth

- La adquisición de lease de sync bloquea primero la fila de credenciales y exige estado `connected`; el inicio de desconexión actualiza/bloquea esa misma fila y comprueba leases activos. Ambos caminos quedan serializados en PostgreSQL, evitando que un sync se cuele después de iniciar disconnect.
- El upsert de credenciales OAuth rechaza reemplazar una fila `disconnecting`. Si el callback tardío pierde la carrera, el RPC devuelve NULL y el handler no presenta la cuenta como conectada. El estado OAuth sigue siendo one-time.
- Migraciones `202612270012_google_calendar_sync_disconnect_serialization.sql` y `202612270013_google_calendar_oauth_disconnect_guard.sql`; pruebas pgTAP 37 (sync/disconnect) y 18 (OAuth vault), más Deno callback.
- CI run `52148729367` completado 3/3 success, incluyendo migraciones locales, tests PostgreSQL y smoke AUTONOMIQ-TEST. Sin migración remota, deploy ni llamadas Google.

### Renovación de tokens: errores temporales frente a revocación

- `invalid_grant` indica refresh token revocado/caducado y requiere reautorización; no se intenta repetir automáticamente.
- Errores HTTP 408, 425, 429 y 5xx del token endpoint se clasifican como `provider_unavailable` para preservar la conexión y permitir un reintento manual posterior. Rechazos 4xx no transitorios (p.ej. `invalid_client`) permanecen como `provider_rejected`.
- Tests Deno cubren 408/425/429/500/502/503/504 y 401. CI run `52149945912` completado 3/3 success, incluyendo tests Deno, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- No se han habilitado reintentos automáticos ni llamadas Google.

### Validación final de callback y renovación

- El callback OAuth valida que el origen de `APP_OAUTH_RETURN_URL` pertenezca a `APP_ALLOWED_ORIGINS`. Una URL externa no genera redirect y falla antes de consultar estado ni contactar Google.
- Renovación: 408/425/429/5xx son temporales; `invalid_grant` requiere reconexión; otros rechazos 4xx son permanentes hasta corregir configuración. Sin reintentos automáticos.
- Tests OAuth y token refresh pasan. CI runs `52149945912` y `52150639995` completados 3/3 success, incluyendo static/browser, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- OAuth y sincronización permanecen desactivados hasta autorización explícita.

### Cuotas, leases e idempotencia: auditoría de implementación

- El lease por cita se adquiere antes de consumir cuota por empresa. Una solicitud duplicada sobre una cita ya sincronizándose devuelve conflicto sin gastar cuota.
- El handler conserva `appointment_id` y `lease_token` antes de esperar la RPC de adquisición. Si la respuesta de red es ambigua, intenta liberar solo el lease que lleve ese token. Si el lease no se adquirió, no se intenta liberar otro proceso.
- Se corrigió una omisión en `leaseAppointmentId` que impedía liberar la lease exacta en el bloque `finally`; ahora se prueba que la liberación usa el ID correcto y ocurre también si la cuota se agota.
- Las respuestas HTTP 408/425/429/5xx de Calendar API son temporales; no hay retry automático, el usuario puede reintentar tras recuperarse el proveedor.
- Tests Deno de orden, cuota, duplicados, limpieza y clasificación temporal. CI `52152909275`: 3/3 jobs success, incluyendo migraciones PostgreSQL locales, tests de concurrencia, browser y smoke AUTONOMIQ-TEST.
- Sigue sin habilitarse Google OAuth/sync real; sin deploy ni migraciones remotas.

### Eliminación local, eventos huérfanos y semántica de desconexión

- Migración `202612270014_google_calendar_prevent_orphan_events.sql` añade un trigger BEFORE DELETE en `appointments`. Si existe ledger Google con estado distinto de `deleted`, bloquea la eliminación definitiva para evitar perder la referencia a un evento que aún puede existir remotamente. Tras cancelar y sincronizar (Google confirma DELETE o 404/410), el ledger pasa a `deleted` y la cita puede borrarse. Citas sin sincronización Google no se bloquean.
- pgTAP `google_calendar_delete_guard.test.sql`: 4 comprobaciones (función, trigger, hard-delete bloqueado mientras evento está sincronizado, hard-delete permitido después de confirmar borrado remoto).
- La interfaz actual ofrece sincronización manual por cita. Marcar como cancelada es solo un cambio local; el propietario debe pulsar «Sync with Google Calendar» para borrar el evento remoto. No se envían invitaciones ni se añaden asistentes.
- Desconectar Google revoca refresh token y elimina la credencial local, pero deja intactos los eventos ya creados en el calendario del usuario. Esta decisión evita borrar datos externos de forma implícita; si se vuelve a conectar, el ID determinista por cita permite reconciliar el mismo evento.
- Las migraciones 006 y 010 fueron saneadas para retirar fragmentos duplicados e incompletos detectados por CI. La validación del ID de evento usa longitud 5..1024 más alfabeto base32hex, sin cuantificadores regex POSIX mayores de 255.
- CI `52190855048` completado 3/3 success: static/browser, smoke AUTONOMIQ-TEST y PostgreSQL aislado con todas las migraciones locales y pgTAP (incluido el nuevo guard). Sin deploy ni migraciones remotas.

### Auditoría de UX y consentimiento de desconexión

- La pantalla Settings utiliza `google-calendar-oauth` (start/callback), `google-calendar-status`, `google-calendar-disconnect`, `google-calendar-sync` y `google-calendar-sync-recovery`. La interfaz valida el host/path Google OAuth, elimina el parámetro de resultado del callback de la URL y solo comunica conexión verificada tras leer el estado server-side.
- Las puertas frontend para conexión, status, sync y recovery permanecen en `false`; no habilitar botones hasta desplegar y verificar cada endpoint y obtener autorización expresa. Las puertas server-side también permanecen apagadas/no configuradas.
- El status solo devuelve estado y `connected_at`; no expone refresh token, ciphertext, scopes ni metadatos de la bóveda.
- Textos de desconexión revisados en los cinco idiomas: revocar acceso y borrar credencial local no elimina eventos ya creados en Google ni citas locales. La sincronización es unidireccional; AUTONOMIQ es fuente de verdad para los campos administrados, cambios Google no se importan y no se añaden invitados/invitaciones.
- Test de i18n/UI añadido para las cinco lenguas y para confirmar que los botones siguen bloqueados por defecto.
- Sin OAuth real, secretos, deploy, migraciones remotas ni llamadas a Google.
