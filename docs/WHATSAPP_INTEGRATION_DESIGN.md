# AUTONOMIQ — Diseño de integración WhatsApp Business

**Estado:** adapter, handler→cifrado→RPC ledger, idempotencia y migración probados en CI local; conexión Meta y despliegue pendientes.  
**Rama de referencia:** `feature/auth-recovery-test`.  
**Restricciones:** presupuesto 0 €, no credenciales, no activación, no mensajes reales, no cambios en Supabase remoto.

## 1. Objetivo y límites

Integrar WhatsApp Business Platform Cloud API como canal de atención y seguimiento de solicitudes, citas y actualizaciones de servicio. El canal debe quedar integrado con Customers, Requests, AI Manager, Automations y Calendar, pero no puede convertirse en un canal de envíos indiscriminados.

El proveedor se encapsulará en un adapter independiente. La UI nunca llamará a Meta directamente ni recibirá tokens.

## 2. Arquitectura propuesta

1. **UI / AI Manager:** prepara un borrador de mensaje con propósito, destinatario vinculado al customer y plantilla/idioma. La IA no decide por sí sola si existe consentimiento ni puede saltarse las reglas del canal.
2. **Consent service:** verifica consentimiento vigente para el canal y finalidad exacta, número de teléfono válido y ausencia de baja/supresión.
3. **Outbox:** conserva borrador, aprobación, estado, intentos, idempotencia interna y trazabilidad. El destinatario se resuelve desde `customers.phone` en el servidor al reclamar el envío; no se acepta un número arbitrario del navegador.
4. **Edge Function autenticada:** verifica identidad y propiedad de empresa, aplica controles, reclama el mensaje de forma atómica y llama al adapter.
5. **Meta Cloud API adapter:** envía únicamente a través de Graph API. La versión de Graph API será una configuración explícita, no un número disperso en el código.
6. **Webhook:** recibe cambios de estado y mensajes entrantes; verifica la firma Meta sobre el cuerpo HTTP original, deduplica y procesa eventos de forma idempotente.
7. **Audit/Analytics:** registra transiciones y métricas agregadas sin almacenar cuerpos completos de mensajes ni secretos.

## 3. Modelo de datos propuesto (NO MIGRACIÓN)

### `customer_channel_consents`
Estado vigente por cliente, empresa, canal y finalidad:
- `id`, `company_id`, `customer_id`
- `channel`: inicialmente `whatsapp`
- `purpose`: separar `service_updates` y `marketing`; no inferir uno del otro
- `status`: `granted` / `revoked`
- `granted_at`, `revoked_at`, `source`, `evidence_reference`, `policy_version`
- `recorded_by`, `created_at`, `updated_at`

La evidencia debe ser mínima y verificable; evitar guardar capturas o conversaciones completas innecesarias.

### `customer_channel_consent_events`
Historial append-only de concesión, revocación y cambios de finalidad. Sin edición directa desde cliente; acceso restringido por empresa y funciones RPC. Permite demostrar cuándo y por qué se habilitó o revocó el canal.

### `whatsapp_outbox`
- Referencias a `company_id`, `customer_id` y opcionalmente `service_request_id` / `appointment_id`.
- `purpose`, `message_type`, `template_name`, `template_language`, `template_category`, parámetros validados.
- `status`: `draft`, `queued`, `sending`, `sent`, `failed`, `needs_review`, `suppressed`, `cancelled`.
- `created_by`, `approved_by`, `approved_at`, `attempt_count`, `next_attempt_at`, `provider_message_id`, `idempotency_key` único, `last_error_code`, timestamps.
- No persistir un campo de teléfono duplicado: resolver el número desde el registro Customer vinculado en la operación de claim.

### `whatsapp_webhook_events` (esquema creado; migración solo CI/local)
Ledger idempotente con payload cifrado:
- Referencia a `company_id` y a `whatsapp_business_numbers` mediante FK compuesta para impedir cruces entre empresas.
- Clave de evento, tipo, ID del mensaje, timestamp, digest SHA-256, algoritmo, versión de clave, nonce y ciphertext AES-256-GCM.
- No existe columna de contenido en texto plano. La clave de cifrado nunca se almacena en PostgreSQL.
- RPC `record_whatsapp_webhook_event` hace inserción atómica y reconoce duplicados idénticos; digest distinto para una clave existente se rechaza como conflicto.
- Tablas y RPC accesibles solo con `service_role`; RLS habilitado.
- Las actualizaciones de estado deben ser monotónicas/idempotentes para que un webhook repetido no revierta un estado más avanzado.

### `whatsapp_outbox_audit_events`
Registro append-only de borrador, aprobación, claim, envío aceptado, fallo, incertidumbre, entrega, lectura, supresión y baja. Metadatos de estado, actor y referencias; no contenido ni número completo.

## 4. Reglas de consentimiento y envío

- Comprobar consentimiento vigente para **empresa + cliente + WhatsApp + finalidad** justo antes de reclamar y volver a comprobarlo inmediatamente antes de llamar a Meta.
- Una baja revoca el consentimiento de la finalidad afectada y suprime los mensajes pendientes de esa finalidad. El mensaje entrante de baja debe tener prioridad sobre automatizaciones en cola.
- La autorización para mensajes de servicio no habilita mensajes comerciales/marketing.
- No enviar si el consentimiento no existe, está revocado, no es demostrable, o el número está ausente/invalidado.
- No permitir que el modelo genere o invente consentimiento, pruebas de consentimiento o plantillas aprobadas.
- Aplicar reglas de Meta según el tipo de mensaje. Las ventanas de conversación y restricciones de plantillas se modelarán explícitamente; no asumir que todos los tipos de mensaje comparten las mismas reglas.
- En la primera fase, los envíos requieren aprobación del propietario. Automatizaciones futuras solo podrán operar dentro de políticas explícitas y límites previamente autorizados.

## 5. Seguridad, fiabilidad y costes

- Feature flag `WHATSAPP_SEND_ENABLED`: solo el valor literal `true` permite llamadas externas; ausencia, `false` o valor inválido bloquean el envío. Por defecto no configurado.
- Interruptor global de emergencia y pausa por empresa/canal.
- Tokens y App Secret únicamente en secretos de Supabase; nunca en HTML, logs, tabla ni respuesta cliente.
- Verificación de webhook con HMAC-SHA256 del cuerpo raw y `X-Hub-Signature-256`; comparación en tiempo constante. El GET de verificación usa verify token independiente.
- RLS: propietarios solo ven sus datos de empresa; sin UPDATE/DELETE directo de outbox/audit/ledger desde navegador. RPCs SECURITY DEFINER con `search_path` fijo y permisos mínimos.
- Claim atómico con lease/fencing; idempotencia interna por mensaje; eventos del proveedor deduplicados.
- Reintentos acotados solo para fallos inequívocamente reintentables. Si la llamada externa tiene resultado incierto (timeout tras envío potencial), pasar a `needs_review`; no repetir automáticamente hasta conciliar con webhook/proveedor.
- Códigos de error internos allowlisted y acotados; no guardar cuerpos de error ni datos personales del proveedor.
- Límites por empresa, globales y por destinatario; cuotas y costes deben ser visibles. La integración no se activa hasta verificar la estructura de precios vigente y obtener autorización expresa.

## 6. Edge Functions previstas

- `autonomiq-whatsapp`: acciones autenticadas para crear borrador, listar estado y solicitar aprobación/envío. La identidad se valida con `auth.getUser()`; las operaciones de claim/finalización se realizan mediante RPC restringidas.
- `whatsapp-webhook`: `verify_jwt = false` solo porque Meta no aporta JWT de Supabase; la función valida challenge GET y HMAC POST antes de procesar. Sin firma válida no hay mutación.
- `_shared/whatsapp_cloud_api.ts`: adapter puro con `fetcher` inyectable, timeout, límites de respuesta, validación de IDs y clasificación de resultados `sent/rejected/uncertain`.

## 7. Plan de pruebas locales

1. Validación de consentimiento: ausente, concedido, revocado, finalidad distinta, baja simultánea con mensaje pendiente.
2. RLS y aislamiento entre empresas; navegador no puede aprobar, enviar ni cambiar estados.
3. Feature flag ausente/malformada: cero llamadas de red.
4. Webhook: challenge correcto/incorrecto, firma correcta/incorrecta, cuerpo alterado, lote, duplicados y eventos fuera de orden.
5. Outbox: doble claim concurrente, fencing de lease, idempotencia, límites y pausa de emergencia.
6. Adapter: fixtures para 2xx, 4xx, 429, 5xx, timeout, JSON inválido y respuesta sin ID; ninguna prueba realiza llamadas reales.
7. Privacidad: logs/respuestas sin tokens, número completo, contenido, payload o PII innecesaria.
8. CI local efímera con migraciones y pgTAP; no aplicar migraciones remotas.

## 8. Dependencias y decisiones pendientes

- Confirmar modelo exacto de consentimiento y textos/propósitos con revisión legal y de producto antes de recoger datos reales.
- Verificar la política y versión Graph API vigente justo antes de implementar.
- Definir si la primera versión soportará solo mensajes entrantes + respuestas de servicio o también plantillas salientes.
- Confirmar que el plan gratuito/uso inicial cubre el entorno de pruebas; no activar facturación.
- Cualquier alta de Meta App, vinculación de WABA/número, configuración de webhook remoto, secreto o envío real requiere autorización expresa.

## 9. Estado

El adapter de envío, el handler de recepción, el cifrado AES-256-GCM y las migraciones del ledger están implementados en la rama y validados en CI local. El endpoint `whatsapp-webhook` verifica el challenge GET, comprueba HMAC del cuerpo raw antes de parsear, acepta payloads de hasta 3 MB, valida hasta 1.000 eventos, admite BSUID cuando no hay teléfono, cifra todos los eventos y llama una sola vez a la RPC transaccional `record_whatsapp_webhook_event_batch`. Solo responde 200 si la entrega completa se ha insertado o todos sus eventos eran duplicados idénticos; cualquier fallo revierte la transacción completa.

CI run `51953469388`, commit `a060d3921c279401a9c8f7591aa4163ea0fbf241`: los tres jobs finalizaron `success`; 134 pruebas Deno correctas, type-check correcto y pgTAP del ledger correcto (24 aserciones), junto con pruebas PostgreSQL/migraciones en Supabase efímero.

**No está conectado a Meta real:** no hay Meta App, credenciales ni secretos configurados, callback registrado, Edge Function desplegada ni migraciones aplicadas a AUTONOMIQ-TEST remoto. No se han recibido ni enviado mensajes reales. Cualquier configuración real requiere autorización explícita.

## 10. Contrato de identidad de eventos (26-12-2026)

Se añadió `supabase/functions/_shared/whatsapp_webhook_events.ts` con normalización pura y sin escrituras. Produce descriptores minimizados, nunca devuelve el contenido del mensaje:

- Mensaje entrante: clave estable SHA-256 derivada de `entry.id` (WABA) + `messages[].id`.
- Cambio de estado: clave estable SHA-256 derivada de `entry.id` + `statuses[].id` + estado + timestamp del proveedor + destinatario.
- Cada descriptor incluye tipo normalizado, ID del mensaje del proveedor, timestamp y SHA-256 del elemento individual para detectar reutilización/conflictos.
- Las claves son independientes del empaquetado HTTP: el mismo elemento conserva su clave si Meta lo reintenta o lo agrupa de otra forma.
- Se limitan los lotes a 1.000 elementos; se rechazan identificadores, timestamps, estados o campos no soportados. El límite se amplió tras revisar la documentación Meta en §14.
- Esto es una **identidad derivada para deduplicación**, no un ID de entrega oficial emitido por Meta. Los cambios de estado deberán aplicarse de forma monotónica para impedir regresiones (por ejemplo, `read` no puede volver a `sent`).

Pruebas: `whatsapp_webhook_events_test.ts` cubre repetición, reempaquetado, WABA distinto, cambio de estado/timestamp/destinatario, contenido no devuelto, estructuras inválidas y límites. Añadido a `deno test` y `deno check` en workflow.

**Ledger y handler integrados en código (estado actualizado en §§12–13):** la migración `202612260003_whatsapp_encrypted_event_ledger.sql` crea la asociación WABA/número→empresa y el ledger de ciphertext AES-256-GCM. La RPC individual es reutilizada por la RPC batch transaccional añadida en `202612260004_whatsapp_atomic_event_batches.sql`. Ambas migraciones se aplicaron solo en Supabase efímero de CI; no se han aplicado remotamente. La entrega completa se guarda en una sola transacción. No hay conexión Meta real.


## 11. Cifrado de payload y requisitos pendientes de retención (26-12-2026)

Implementado helper aislado `_shared/whatsapp_event_encryption.ts`:
- AES-256-GCM; clave aleatoria de 256 bits en Base64 suministrada por entorno de Edge Function.
- Nonce aleatorio de 96 bits por cifrado y tag de autenticación de 128 bits.
- AAD incluye el identificador de versión de clave, para impedir intercambiar versiones sin detectar el error.
- Salida: algoritmo, versión, nonce y ciphertext. El texto y el teléfono del fixture no aparecen legibles.
- La función de descifrado requiere la misma versión y clave. La rotación futura debe conservar temporalmente las claves antiguas solo hasta expirar/borrar los registros cifrados con ellas.
- 7 pruebas específicas incluidas en CI; run `51946762739`: 125 pruebas Deno correctas, type-check correcto y los tres jobs CI success.

**Estado histórico de esta fase:** en el momento de crear el helper de cifrado aún no existían tabla, migración, RPC ni integración del webhook. Las secciones 12–13 documentan la evolución posterior: ledger creado, cifrado conectado y persistencia atómica probada en CI local. No se han configurado claves reales en secrets ni conexión Meta.

Antes de crear el ledger hacen falta dos decisiones/estructuras:
1. **Conservación acordada:** 90 días hasta revisión, no borrado automático. `list_whatsapp_event_retention_reviews` solo lista eventos cuyo plazo ha vencido y cuya decisión sigue pendiente. La futura UI/proceso debe distinguir conversaciones activas, listas de espera y solicitudes cerradas antes de proponer borrar. El borrado requerirá decisión autorizada y política legal documentada.
2. **Asociación multiempresa implementada en esquema:** `whatsapp_business_numbers` registra WABA + `phone_number_id` + `company_id`; la RPC rechaza cuentas no vinculadas o pausadas. Los registros de vinculación reales aún no existen.

La tabla `whatsapp_webhook_events` ya guarda el contenido cifrado y metadatos mínimos (clave idempotente, digest, tipo, timestamps y fecha de revisión). RLS está habilitado y la tabla/RPC quedan restringidas a `service_role`; ninguna clave se guarda en PostgreSQL. La RPC individual implementa inserción idempotente y conflicto por digest distinto; la RPC batch añade atomicidad de entrega completa. El plazo de 90 días abre una revisión, no una limpieza automática: no se borra ciphertext sin política y acción autorizada. Las migraciones siguen limitadas a CI/local.



## 12. Handler conectado al ledger cifrado (26-12-2026)

La Edge Function versionada `supabase/functions/whatsapp-webhook/index.ts` utiliza `service_role` solo en servidor y llama una sola vez a `record_whatsapp_webhook_event_batch` por entrega. El handler compartido:
- Lee raw body una sola vez, limita a 3 MB y valida HMAC antes de `JSON.parse`.
- Limita a 1.000 eventos normalizados por entrega completa (no por cada bloque `changes`) y rechaza el lote entero antes de persistir si excede el máximo.
- Acepta únicamente `Content-Type: application/json` (con parámetros opcionales como charset), no coincidencias parciales.
- Normaliza cada mensaje entrante y cada estado `sent/delivered/read/failed` como evento independiente; acepta BSUID cuando Meta omite el teléfono.
- Calcula SHA-256 sobre identidad estable para idempotencia y digest sobre JSON canónico para detectar una misma identidad con contenido diferente.
- Cifra todos los payloads individuales con AES-256-GCM y los envía juntos a la RPC transaccional.
- Devuelve 200 solo cuando todos los eventos soportados están insertados o ya existían idénticos; cualquier fallo de un elemento revierte la entrega completa. Cuenta no vinculada/error de almacenamiento devuelve 503; identidad reutilizada con digest distinto devuelve 409.
- No imprime PII, payload, tokens ni firmas. Los eventos sin contenido accionable de los campos no soportados se ignoran tras verificar firma y envelope.

CI `51948538683` en commit `43d84a3151bbcbf0a6897db3a74e98568112427b`: 3 jobs success, 130 pruebas Deno correctas (14 del webhook), type-check correcto y pgTAP del ledger correcto en Supabase efímero.

**No desplegado:** `verify_jwt = false` está únicamente en el archivo de configuración versionado, porque Meta autentica la llamada con HMAC y no con JWT de Supabase. No se han añadido secrets, creado Meta App/callback, desplegado la función ni aplicado migración remota. No se han recibido ni enviado mensajes reales.


## 13. Persistencia atómica de la entrega completa (26-12-2026)

Se añadió la migración `202612260004_whatsapp_atomic_event_batches.sql` con RPC `record_whatsapp_webhook_event_batch(jsonb)`:
- Recibe entre 1 y 1.000 eventos cifrados.
- Reutiliza la RPC individual existente para validar cuenta vinculada, claves, metadatos e idempotencia.
- Ejecuta todos los eventos dentro de una sola transacción PostgreSQL. Si un elemento posterior falla, hay conflicto o pertenece a una cuenta no vinculada/pausada, se revierte también cualquier inserción anterior de esa misma entrega.
- Devuelve los totales `stored` y `duplicates` solo al completar el lote.
- Solo `service_role` puede ejecutar la RPC batch; `authenticated`, `anon` y `public` no tienen permiso.
- La Edge Function cifra todos los eventos antes de llamar a la RPC una sola vez. No envía ACK 200 si los contadores no representan la totalidad del lote.

Validación CI `51953469388`, commit `a060d3921c279401a9c8f7591aa4163ea0fbf241`: 3 jobs success; 134 pruebas Deno correctas, type-check correcto y pgTAP de ledger correcto (24 aserciones), incluidas atomicidad/rollback, duplicados, conflictos, cuenta no vinculada, permisos y máximo 500. La ampliación posterior a 1.000 eventos y 3 MB está validada en CI `51954073631`. Las migraciones se aplicaron solo en Supabase efímero de CI.

**No desplegado:** sin secrets reales, Meta App, callback, deploy de Edge Function ni migraciones remotas. Sin mensajes reales.


## 14. Límites Meta y Business-Scoped User IDs (26-12-2026)

La documentación oficial actual de WhatsApp Business Platform indica:
- El payload del webhook puede alcanzar 3 MB.
- Una entrega fallida se reintenta con frecuencia decreciente hasta 7 días; los reintentos pueden generar duplicados.
- Los eventos pueden retrasarse o llegar fuera de orden. Para el estado de mensajes debe conservarse el estado más avanzado: una notificación tardía no debe hacer retroceder read a delivered o sent, ni failed a sent.
- Cuando un usuario adopta un username, Meta puede omitir los campos de teléfono y proporcionar user_id / from_user_id (BSUID). Para estados de grupo puede proporcionar recipient_participant_user_id.

AUTONOMIQ se adapta a payloads de hasta 3.000.000 bytes, máximo agregado de 1.000 eventos por entrega, y admite identificadores BSUID en mensajes y estados. El límite de 1.000 es una protección defensiva alineada con el contrato general de Webhooks de Meta; el máximo de tamaño de 3 MB procede de la documentación específica de WhatsApp.

CI 51954073631, commit 352c3303ce41620cac5b44e8136c5e9a26871af3: 3 jobs success, 137 pruebas Deno correctas, type-check correcto y migraciones/pgTAP correctos en Supabase efímero.

Fuente oficial: https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview

Pendiente: implementar la proyección del estado actual de cada mensaje con progresión monotónica y un proceso de conciliación/revisión de entregas. El ledger conserva los eventos cifrados y no los procesa todavía en una bandeja de clientes. No se ha desplegado ni conectado Meta real.


## 15. Proyección monotónica del estado de mensajes (26-12-2026)

La migración 202612260005_whatsapp_monotonic_message_status.sql añade whatsapp_outbound_message_status, una proyección reducida del estado actual:
- Clave: business_number_id + provider_message_id.
- Campos: empresa, estado, rango, timestamp del proveedor y timestamps internos.
- No incluye identidad del destinatario, número de teléfono, texto ni contenido de mensaje.
- RLS habilitado; tabla accesible únicamente por service_role.

La RPC batch actualizada mantiene la proyección y el ledger en una única transacción. Orden monotónico: sent=1, failed=2, delivered=3, read=4. Los eventos con rango menor se ignoran; los eventos del mismo rango solo avanzan el timestamp. Se acepta read sin exigir un evento delivered previo. No se requiere una fila outbound preexistente, por lo que un status adelantado se conserva.

La fuente de verdad/auditoría sigue siendo whatsapp_webhook_events, que almacena ciphertext AES-256-GCM. Esta nueva tabla solo sirve para consultar rápidamente el último estado conocido y no procesa todavía los mensajes entrantes como Customers/Requests.

CI 51960261816, commit e2b4144f24b03121cff160ee607f6fa52ef6b20a: tres jobs success, 137 pruebas Deno correctas, type-check correcto y pgTAP del ledger correcto (35 aserciones; All tests successful / Result: PASS) en Supabase local efímero.

Fuente del contrato de estados: https://www.postman.com/meta/whatsapp-business-platform/request/rgtfq23/message-status-update-notifications

Pendiente: diseñar la conciliación/reprocesamiento de eventos cifrados y la relación con Customers/Requests. No descifrar ni mostrar contenido hasta definir consentimiento, acceso por empresa, minimización de datos y retención. Sin despliegue ni configuración real de Meta.


## 16. Decodificación segura de mensajes entrantes (26-12-2026)

El módulo whatsapp_inbound_message.ts descifra un evento entrante AES-256-GCM y valida su correspondencia con los metadatos del ledger. Devuelve un descriptor mínimo, no el objeto original de Meta:
- WABA, phone_number_id, provider_message_id, provider_user_id (teléfono o BSUID), teléfono opcional, nombre de perfil opcional, timestamp y tipo de mensaje.
- Texto normalizado de hasta 10.000 caracteres o título de respuesta interactiva. El contenido vacío/excesivo y los tipos multimedia/ubicación/contactos quedan marcados para revisión humana.
- El nombre de perfil solo se asocia cuando wa_id o user_id coincide con la identidad del mensaje. Se cifra junto con el evento original y no se registra en logs.
- La función rechaza tipo de evento incorrecto, ID/timestamp que no coinciden, identidad inválida, metadata empresarial inválida o ciphertext/clave no válidos.

El receptor WhatsApp incorpora el nombre de perfil coincidente dentro del payload cifrado. Los campos personales y el texto permanecen cifrados en el ledger.

Esta fase NO crea Customers ni service_requests, no procesa el texto con Gemini, no expone mensajes en la interfaz y no envía respuestas. Es una capa previa de extracción segura para que el procesador futuro pueda deduplicar contactos y solicitudes con reglas explícitas.

CI final 51965878814, commit de test 7de8cb19d35d364c612edebf034fb59b0089206e (HEAD de código/workflow 4e583dd401706b02c76fa11cfe9b00c1db559761): tres jobs success; 144 pruebas Deno correctas, type-check correcto y pgTAP del ledger correcto en Supabase local efímero. Se descifra el fixture para comprobar nombre de perfil coincidente dentro del ciphertext y rechazo de nombres no coincidentes. El smoke TEST terminó success; pruebas autenticadas opcionales se omitieron.

**Siguiente decisión técnica:** diseñar el vínculo idempotente por empresa entre identidad del remitente (teléfono/BSUID), customer y request. Evitar fusionar clientes por nombres; el teléfono normalizado solo podrá vincular registros cuando la coincidencia sea inequívoca. BSUID sin teléfono necesita identidad independiente y posterior vinculación manual si el negocio reconoce al cliente. Definir consentimiento/base jurídica, revisión de mensajes multimedia y autorización de automatizaciones antes de persistir PII en Customers/Requests.

Sin migraciones remotas, secrets, Meta App, callback, deploy ni mensajes reales.


## 17. Vinculación idempotente con Customers y Requests (26-12-2026)

La migración `202612260006_whatsapp_inbound_processing.sql` añade un mapa de identidades de WhatsApp por empresa/número y un ledger de procesamiento por mensaje. Las dos tablas tienen RLS, no son accesibles directamente para usuarios autenticados y quedan reservadas a `service_role`.

La RPC `process_whatsapp_inbound_message`:
1. Verifica que el número empresarial esté activo y que el mensaje ya exista en el ledger cifrado con el mismo ID, timestamp y hash.
2. Usa la identidad del proveedor (teléfono o BSUID) para buscar el vínculo previo.
3. Si no existe vínculo, compara el teléfono normalizado solo dentro de la empresa correspondiente. Una coincidencia única reutiliza el cliente; cero coincidencias crea uno; varias coincidencias requieren revisión manual.
4. Si el mensaje contiene texto o una respuesta interactiva válida, crea una única solicitud de servicio. Multimedia y contenido no interpretable quedan en revisión, sin crear cliente ni solicitud.
5. Registra el resultado para que reintentos secuenciales o concurrentes no creen solicitudes duplicadas.

No se fusionan registros por nombre ni se actualizan automáticamente datos de clientes existentes. Para BSUID sin teléfono se crea un vínculo basado en esa identidad y no se inventa el número.

La idempotencia concurrente se verifica con dos sesiones PostgreSQL independientes y una pausa deliberada dentro de la primera transacción. La segunda sesión espera el bloqueo, detecta el registro ya creado y devuelve `duplicate=true`. Solo queda un vínculo y una solicitud.

CI `51968654273`, commit `de007643d7964c8c95bf0712bafa001a6bd615b3`: tres jobs success; 144 tests Deno; type-check; pgTAP y prueba de concurrencia local superados.

**No conectado aún:** no existe worker que invoque esta RPC al recibir el webhook, ni integración con Gemini/UI. La migración no se ha aplicado a Supabase remoto; no hay clientes/solicitudes reales creados, secretos, deploy ni mensajes enviados.

**Siguiente paso:** worker server-side con lectura de eventos cifrados pendientes, descifrado en memoria, llamada a RPC, reintentos seguros y cola de revisión. Después integrar análisis IA y UI sin exponer payloads originales ni claves.



## 18. Worker entrante, cola de reintentos y aprobación por empresa (26-12-2026)

La migración `202612260007_whatsapp_inbound_worker_queue.sql` añade estados de procesamiento al ledger cifrado. Un evento entrante puede estar pendiente, en proceso, procesado o en cuarentena. Cada claim crea un token de lease, dura cinco minutos y tiene un máximo de ocho intentos. Los fallos temporales usan backoff exponencial; payload inválido se pone en cuarentena.

El worker `whatsapp-inbound-worker`:
1. Solo acepta POST autenticado con el service-role bearer y exige `WHATSAPP_INBOUND_PROCESSING_ENABLED === "true"`.
2. Reclama un máximo de diez eventos con `FOR UPDATE SKIP LOCKED`.
3. Descifra en memoria con la clave/version configuradas y valida WABA, número, ID y timestamp.
4. Llama a `process_whatsapp_inbound_message`, que vuelve a validar el ledger, el número empresarial y la idempotencia.
5. Completa el lease solo tras el resultado durable. Si falla la confirmación, el siguiente intento no duplica el cliente ni la solicitud.

**Aprobación por empresa:** el número WhatsApp incorpora `inbound_processing_enabled`, desactivado por defecto. La cola y la RPC de procesamiento excluyen números no aprobados. La RPC `set_whatsapp_inbound_processing_enabled` solo permite al propietario autenticado de la empresa cambiar el estado; no se concede a `service_role`. Falta construir el control visual para que el propietario pueda revisar y gestionar esta autorización.

CI final `51984235710`, commit `d579de1e9bc9c97c13be175d58561e12ab829314`: 152 pruebas Deno sin fallos, type-check correcto, pgTAP de cola y permisos correcto, y pruebas reales con dos sesiones PostgreSQL para idempotencia de mensajes y claims exclusivos `SKIP LOCKED`.

**No activado:** interruptor global desactivado/no configurado; no hay scheduler, migración remota, secretos nuevos, deploy, número vinculado ni mensajes reales. El worker existe solo en la rama y se ha probado en CI local efímera.

**Siguiente paso:** pantalla de consentimiento y control por número, revisión manual de eventos y pausa de emergencia; luego añadir scheduler solo después de probar límites, supervisión y recuperación. Sin respuestas salientes automáticas en esta fase.


## 19. Panel de control WhatsApp para propietarios (26-12-2026)

Ajustes incluye una sección de WhatsApp Business. El cliente web no consulta las tablas privadas directamente: llama a `list_whatsapp_business_numbers_for_owner(p_company_id)`, que devuelve identificador de número Meta, estado del proveedor, permiso por número y contadores agregados de cola/revisión/procesados. La RPC filtra por `companies.owner_id = auth.uid()` y no devuelve contenido, números de clientes ni ciphertext.

El propietario puede activar o pausar el permiso de procesamiento entrante por número mediante `set_whatsapp_inbound_processing_enabled`, con confirmación explícita antes de autorizar. La pantalla explica que se podrán crear registros Customer/Request pero no enviar respuestas. Números pausados en Meta no pueden habilitarse desde este control. El interruptor por empresa no activa por sí solo el servicio global del worker.

Traducciones incluidas para EN/ES/FR/IT/DE. Si la migración no está instalada, la pantalla comunica que el control no está disponible; no muestra datos ficticios.

La primera CI detectó que la RPC de listado estaba definida antes de crear `processing_status`; se movió su definición al final de la migración 007. CI final `52013272089`, commit `0bd229c439c10f294ccfb6ebd4d675aa8dd41647`: tres jobs success, 152 tests Deno, Playwright, pgTAP y concurrencia correctos.

No hay migración remota, deploy, conexión Meta, token, número real, worker global ni scheduler activados. El siguiente paso es diseñar el flujo de conexión/verificación Meta y luego la bandeja de revisión manual, sin despliegues ni activaciones externas sin autorización.


## 20. Diseño de onboarding y credenciales Meta (26-12-2026)

### Objetivo
Permitir que cada propietario conecte su propia cuenta WhatsApp Business mediante el flujo oficial de autorización de Meta, sin pedirle que pegue tokens ni exponer credenciales en el navegador.

### Flujo propuesto
1. El propietario autenticado inicia la conexión desde Ajustes.
2. AUTONOMIQ crea un estado temporal, aleatorio, de un solo uso, ligado a usuario y empresa; se valida en el callback para impedir CSRF y asociación cruzada.
3. El propietario completa el onboarding alojado por Meta. El navegador solo recibe el código temporal y los identificadores de activos que Meta devuelve.
4. El navegador envía ese resultado al backend autenticado. El backend vuelve a comprobar usuario, rol propietario, empresa, estado y expiración.
5. El backend intercambia el código con Meta desde servidor, consulta los activos WABA/números autorizados y verifica que los permisos necesarios estén concedidos.
6. El backend registra el vínculo número↔empresa y cifra el token de acceso con una clave de servidor independiente de `WHATSAPP_EVENT_ENCRYPTION_KEY`. No se devuelve token al cliente ni se registra en logs.
7. El backend verifica/realiza la suscripción de la aplicación al WABA y solo entonces marca la conexión como verificada. El alta debe ser idempotente y disponer de un proceso de desconexión/revocación.

### Seguridad y límites
- No aceptar WABA/phone IDs como prueba de propiedad: contrastarlos con la respuesta de Meta bajo el token concedido.
- No aceptar tokens proporcionados directamente por el navegador ni guardarlos en localStorage/sessionStorage.
- Estado OAuth temporal, un solo uso, ligado a usuario+empresa y con caducidad breve.
- Cifrado en reposo con clave separada, versionada y rotatable; no reutilizar la clave de cifrado de payloads.
- Errores genéricos sin token, códigos OAuth, IDs sensibles ni respuesta bruta de Graph en logs.
- No habilitar procesamiento entrante automáticamente al conectar; el permiso por número seguirá en false hasta autorización separada del propietario.
- No habilitar envío saliente ni mensajes de prueba. Cualquier acción con posible coste queda desactivada hasta aprobación explícita.
- Desconectar debe detener el procesamiento, revocar o invalidar credenciales cuando Meta lo permita, y conservar únicamente el mínimo registro de auditoría.

### Dependencias externas por confirmar
Meta documenta permisos `whatsapp_business_management` y `whatsapp_business_messaging` para operaciones de gestión de WABA/números. La API ofrece `/{WABA_ID}/subscribed_apps` para consultar qué aplicaciones están suscritas a webhooks. Hay que validar el flujo exacto vigente de Embedded Signup, requisitos de revisión/roles de la aplicación, scopes y ciclo de vida del token antes de implementar el intercambio real.

### Estado
Solo diseño. No existe Meta App configurada, OAuth, token, secreto nuevo, llamada Graph, número conectado ni webhook remoto. No se ha desplegado ni activado nada. Próximo bloque técnico: implementar y probar un adapter de servidor para el intercambio/validación de códigos y respuestas de Meta con fetch simulado, sin credenciales reales ni red externa.


## 21. Adaptador de intercambio Meta Embedded Signup (27-12-2026)

Se implementa `whatsapp_meta_onboarding.ts` como adaptador aislado de servidor. Recibe el código temporal de Embedded Signup y los IDs WABA/número esperados; intercambia el código una sola vez en `/{version}/oauth/access_token` y consulta `/{WABA_ID}/phone_numbers?fields=id` con el token obtenido. Solo acepta el número si Meta lo devuelve dentro del WABA autorizado.

El adaptador no confía en los IDs que entrega el navegador como prueba de propiedad: los contrasta con Graph API usando el token del intercambio. Valida versión, app ID, secreto, código, IDs, formato de respuesta y límites. No reintenta el código de un solo uso. Errores de proveedor/red se convierten en estados genéricos y no se devuelve información de error de Meta.

El token queda disponible únicamente en el resultado interno de servidor para que un bloque posterior pueda cifrarlo y persistirlo; nunca debe serializarse al cliente ni registrarse en logs. En esta fase no hay persistencia, no se suscribe la app, no se registra el número, no se envían mensajes ni se ejecutan mutaciones de Graph API.

Ocho pruebas con `fetch` simulado; incluidas en CI junto con type-check. Run `52024356202`, commit `b18896d34a061d1aa286ae6291170d0e315a855d`: los tres jobs success; ocho pruebas Meta correctas; pgTAP local PASS y pruebas de concurrencia existentes PASS. Un fallo inicial de TypeScript por tipo `unknown` se corrigió y la CI final se ejecutó sobre el commit corregido.

Sin Meta App, credenciales reales, llamadas externas, secretos nuevos, migraciones remotas, deploy, conexión real ni mensajes. Siguiente paso: diseño de almacenamiento cifrado del token con clave independiente, acceso propietario y revocación/desconexión. La autorización entrante por número seguirá apagada por defecto.


## 22. Bóveda cifrada para credenciales de Meta

Se añade un cifrador AES-256-GCM específico para credenciales Meta, con clave/versión independientes de la bóveda de eventos. El AAD ata el ciphertext a la versión de clave, WABA ID y phone number ID. Cinco pruebas cubren cifrado/descifrado, nonce aleatorio, identidad de activos, clave incorrecta y manipulación.

La migración `202612270001_whatsapp_meta_credential_vault.sql` crea `whatsapp_meta_credentials`, tabla privada con ciphertext, nonce y metadatos de cifrado únicamente. RLS habilitado, acceso revocado a public/anon/authenticated y gestión solo desde service_role. Una FK compuesta mantiene alineados empresa, WABA, número y credencial.

La RPC `connect_whatsapp_business_number_with_credential` crea/actualiza el vínculo y almacena el sobre cifrado en una sola transacción, sin aceptar tokens en claro. Impide que el mismo número se vincule a otra empresa y deja `inbound_processing_enabled=false` al conectar. La RPC `disconnect_whatsapp_business_number` solo permite al propietario pausar el número, apagar procesamiento y borrar el secreto local. No revoca credenciales en Meta; esa operación aún no está implementada.

PgTAP: 18 comprobaciones de acceso, aislamiento, vinculación, aprobación por defecto y desconexión. CI final `52025385332`, commit `d85f1db66ae575d38399e1b688a053f2355692d4`: 165 pruebas Deno, type-check y los tres jobs success; pgTAP PASS y concurrencia WhatsApp/Stripe PASS.

**No activado:** no existe clave de cifrado real ni token; el endpoint de alta todavía no invoca la bóveda; no hay Meta App, conexión real, deploy ni migración remota. Próximo paso: callback de Embedded Signup autenticado, con estado temporal de un solo uso, verificación de propiedad y pruebas de CSRF/replay/expiración/aislamiento multiempresa.


## 15. Suscripción explícita de una WABA a los webhooks (27-12-2026)

- Revisión de fuentes Meta: la colección oficial de Embedded Signup en Meta Postman documenta `POST /{WABA_ID}/subscribed_apps` como paso 2 del alta; la referencia Graph API del edge documenta `GET` para consultar apps suscritas, pero su sección de operaciones indica que no permite crear/actualizar/eliminar desde esa referencia. Hay una diferencia documental que debe tratarse con cautela.
- Se añade `_shared/whatsapp_meta_waba_subscription.ts`: adapter de servidor que, únicamente cuando se invoque expresamente, hace POST al edge WABA y después GET de lectura para comprobar que `appId` de AUTONOMIQ aparece en `data`. Solo declara éxito si ambas respuestas son válidas y el ID de la app está visible. Timeout 10 s, sin reintentos, sin exponer errores brutos ni token.
- El adapter no se llama automáticamente desde `complete` del Embedded Signup. La suscripción modifica la configuración de entrega de webhooks de la WABA y queda reservada a una futura acción separada, iniciada y confirmada por el propietario. Antes de conectarla hay que comprobar en Meta App Dashboard que el producto Webhooks para WhatsApp está configurado y que la app recibe el objeto/campos necesarios.
- Se añaden seis pruebas Deno simuladas: POST+GET read-after-write, validación previa, rechazo del proveedor, respuesta malformada/no exitosa, ausencia de la app en GET y fallos de red/lectura. Se incorpora test y type-check explícitos al workflow CI.
- No se ha llamado a Meta, no se ha conectado token real, no se ha ejecutado POST de suscripción, no se ha configurado Meta App Dashboard, no se ha desplegado endpoint ni se ha aplicado migración remota. El helper todavía no está conectado a una Edge Function ni a la bóveda de credenciales. Coste 0 €.
- CI de este bloque: run `52041443183`, commit de código `806887230f6cdb7a66bb70bc7ad2f1517a11f489`; al registrar esta sección, los tres jobs aún no han terminado. El resultado final debe añadirse tras consultar GitHub Actions.
- Fuente oficial: colección Meta Postman, Embedded Signup → Step 2 → Subscribe App to WhatsApp Business Account: https://www.postman.com/meta/whatsapp-business-platform/request/0yubu4i/subscribe-app-to-whatsapp-business-account ; Graph API WABA subscribed_apps: https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/subscribed_apps .


## 16. Endpoint separado y bloqueado para suscripción WABA (27-12-2026)

- Se añade whatsapp-meta-waba-subscription, endpoint independiente de Embedded Signup. Exige JWT Supabase, origen permitido, action=subscribe, confirmación literal confirm_subscription=true, empresa y número identificados; comprueba que el usuario autenticado es propietario de la empresa y que el número pertenece a esa empresa y está activo.
- El endpoint consulta la credencial cifrada solo con service_role, verifica que WABA y phone_number_id coinciden, rechaza credenciales caducadas, descifra AES-256-GCM únicamente en servidor y ejecuta el adapter POST+GET. El token nunca se devuelve ni se escribe en la auditoría.
- Kill switch: WHATSAPP_META_WABA_SUBSCRIPTION_ENABLED debe ser exactamente true; cualquier otro valor, incluido ausente, bloquea la operación antes de leer credenciales o llamar a Meta. No se ha configurado ni activado esta variable.
- Se añade 202612270003_whatsapp_meta_subscription_audit.sql: tabla de auditoría con RLS y privilegios restringidos a service_role. Registra solicitud y resultado con empresa, número, propietario, WABA y estado genérico; no almacena tokens ni payloads del proveedor.
- La Edge Function requiere verify_jwt=true. Siete pruebas simuladas cubren kill switch, confirmación, autenticación/propiedad, número pausado, credencial ausente/caducada, éxito POST+GET y rechazo genérico del proveedor. El workflow incluye type-check y Deno tests de handler/endpoint.
- CI del commit inicial detectó un error de tipo en el reloj inyectado del test (la implementación estaba correctamente tipada); corregido en 208109e. Para CI 52043702002, Deno tests y type-check de endpoints han pasado, y el smoke de AUTONOMIQ-TEST ha pasado. Browser tests y Supabase PostgreSQL aislado siguen ejecutándose; no declarar CI integral hasta su conclusión.
- El endpoint es código no desplegado. No se han añadido secretos, no se ha habilitado el kill switch, no se ha contactado Meta, no se ha ejecutado POST, no se ha aplicado migración remota, no se ha desplegado función ni se ha modificado producción. Coste 0 €.


### 16.1. Endurecimiento de lectura del cuerpo y verificación (27-12-2026)

- Se limita el cuerpo de la petición a 4 KiB durante la lectura del stream, no después de cargarlo completo; se rechazan longitudes declaradas o reales superiores antes de cualquier consulta a Meta. Se añade prueba específica de cuerpo sobredimensionado sin auditoría ni llamadas externas.
- CI run 52043831843 sobre commit de código 85d50da: Deno tests PASS, type-check PASS, browser validation PASS y smoke de AUTONOMIQ-TEST PASS. El job PostgreSQL aislado sigue en el paso de arranque de Supabase local; la migración de auditoría todavía no tiene validación SQL confirmada en ese run.
- Run 52043702002, anterior al endurecimiento de tamaño del cuerpo, completó los tres jobs con success, incluida la suite PostgreSQL aislada. No sustituye la validación del HEAD actual.
