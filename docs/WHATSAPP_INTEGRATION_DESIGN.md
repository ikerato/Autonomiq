# AUTONOMIQ — Diseño de integración WhatsApp Business

**Estado:** diseño técnico + handler de recepción aislado implementado y validado en CI; persistencia, deduplicación y despliegue no implementados.  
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

### `whatsapp_webhook_events`
Ledger mínimo para deduplicar eventos entrantes y actualizaciones de estado:
- ID del proveedor único, tipo de evento, hash del cuerpo, estado de procesamiento y timestamps.
- No almacenar payload completo por defecto; extraer solo los campos estrictamente necesarios.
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

Se ha creado el adapter Cloud API y se han validado sus pruebas mock; también existe un handler compartido aislado para el challenge GET, verificación HMAC POST y validación del envelope, con 9 pruebas. El POST válido responde 503 deliberadamente hasta disponer de almacenamiento durable y deduplicación. No existe aún una Edge Function pública desplegada, migración, secreto, Meta App ni callback configurado. No se ha enviado ningún mensaje ni se ha conectado a Meta. Siguiente paso: diseñar ledger persistente/idempotente y reglas de ACK/reintentos antes de crear o desplegar el endpoint.


## 10. Contrato de identidad de eventos (26-12-2026)

Se añadió `supabase/functions/_shared/whatsapp_webhook_events.ts` con normalización pura y sin escrituras. Produce descriptores minimizados, nunca devuelve el contenido del mensaje:

- Mensaje entrante: clave estable SHA-256 derivada de `entry.id` (WABA) + `messages[].id`.
- Cambio de estado: clave estable SHA-256 derivada de `entry.id` + `statuses[].id` + estado + timestamp del proveedor + destinatario.
- Cada descriptor incluye tipo normalizado, ID del mensaje del proveedor, timestamp y SHA-256 del elemento individual para detectar reutilización/conflictos.
- Las claves son independientes del empaquetado HTTP: el mismo elemento conserva su clave si Meta lo reintenta o lo agrupa de otra forma.
- Se limitan los lotes a 500 elementos; se rechazan identificadores, timestamps, estados o campos no soportados.
- Esto es una **identidad derivada para deduplicación**, no un ID de entrega oficial emitido por Meta. Los cambios de estado deberán aplicarse de forma monotónica para impedir regresiones (por ejemplo, `read` no puede volver a `sent`).

Pruebas: `whatsapp_webhook_events_test.ts` cubre repetición, reempaquetado, WABA distinto, cambio de estado/timestamp/destinatario, contenido no devuelto, estructuras inválidas y límites. Añadido a `deno test` y `deno check` en workflow.

**Bloqueo de privacidad antes del ledger persistente:** los mensajes entrantes contienen texto y datos personales que AUTONOMIQ necesitará para atender la solicitud. No se debe confirmar el webhook guardando solo el hash, porque eso perdería el contenido útil. La siguiente migración debe guardar cada elemento por separado con cifrado autenticado (AES-GCM), nonce único, versión de clave y permisos solo `service_role`; la clave nunca estará en PostgreSQL. Antes de persistir mensajes reales hay que fijar un plazo de conservación y borrado verificable. Hasta entonces el handler mantiene HTTP 503 para eventos válidos y no se almacena contenido. No se ha creado ni aplicado migración y no hay conexión Meta real.


## 11. Cifrado de payload y requisitos pendientes de retención (26-12-2026)

Implementado helper aislado `_shared/whatsapp_event_encryption.ts`:
- AES-256-GCM; clave aleatoria de 256 bits en Base64 suministrada por entorno de Edge Function.
- Nonce aleatorio de 96 bits por cifrado y tag de autenticación de 128 bits.
- AAD incluye el identificador de versión de clave, para impedir intercambiar versiones sin detectar el error.
- Salida: algoritmo, versión, nonce y ciphertext. El texto y el teléfono del fixture no aparecen legibles.
- La función de descifrado requiere la misma versión y clave. La rotación futura debe conservar temporalmente las claves antiguas solo hasta expirar/borrar los registros cifrados con ellas.
- 7 pruebas específicas incluidas en CI; run `51946762739`: 125 pruebas Deno correctas, type-check correcto y los tres jobs CI success.

**Aún no es almacenamiento operativo:** no hay tabla, migración, RPC, clave en secrets, integración con el webhook ni proceso de borrado. El POST auténtico sigue devolviendo 503; no se guarda ningún evento.

Antes de crear el ledger hacen falta dos decisiones/estructuras:
1. Política de conservación: fijar un plazo para el contenido cifrado y borrado verificable. No se establece un plazo por defecto sin decisión de producto/privacidad.
2. Asociación multiempresa: registrar de forma segura qué WABA y `phone_number_id` pertenecen a cada `company_id`. La auditoría del esquema actual no encontró una tabla de integración WhatsApp existente; un evento sin asociación fiable no debe asignarse ni guardarse como si perteneciera a una empresa.

La futura tabla debe guardar el contenido completo cifrado y, por separado, metadatos mínimos (clave idempotente, digest, tipo, timestamps, estado, intentos, lease y fecha de expiración). RLS habilitado, acceso de tabla y RPC exclusivamente `service_role`; ninguna clave en PostgreSQL. La RPC debe hacer inserción idempotente y detectar mismo event key con digest distinto como conflicto. La limpieza debe borrar ciphertext/nonce y metadatos vencidos sin depender de un cron de pago; se probará en Supabase local. No crear ni aplicar migración remota ni configurar secrets/callback sin autorización.

