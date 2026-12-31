# Owner Control Plane — checklist de habilitación en AUTONOMIQ-TEST

**Estado: PREPARADO, NO AUTORIZADO PARA EJECUCIÓN.**  
Fecha: 2026-12-31  
Rama: `feature/auth-recovery-test`  
Último código validado: `90cafbe4428691d8e691665e9ab7305092da9da4` (CI #1863, 3/3 jobs obligatorios).  
Producción/`main`: sin cambios.

Este checklist es una guía de preparación. No implica que se hayan aplicado migraciones, provisionado un propietario, creado/rotado secretos ni desplegado la función o la página.

## 1. Estado actual verificado en la rama

- `owner-control.html` contiene las vistas read-only de propuestas, CI, configuración del plan de tareas, auditoría, controles del agente y roadmap.
- La página incluye `noindex,nofollow` y no está enlazada desde `index.html`.
- Todos los botones permanecen deshabilitados hasta que `platform-owner-approval` confirma en servidor la membresía activa `platform_owner`.
- Cada acción vuelve a validar sesión y membresía en servidor.
- La página contiene únicamente la URL Supabase de AUTONOMIQ-TEST y una clave publicable. No contiene service-role key ni signing key.
- Los read models devuelven `executionAllowed:false` y `sideEffectsPerformed:false`.
- `DEVAGENT-001` continúa bloqueada; la cola, writer, workers y llamadas de modelo continúan desactivados.
- CI #1863 validó el contrato de owner gate, la UI y los jobs obligatorios. Esto no valida un despliegue remoto.

## 2. Prerrequisitos remotos

Antes de cualquier despliegue, y solo con autorización expresa:

1. Confirmar que el project ref `agizfwkfguahrkjxedrc` sigue siendo AUTONOMIQ-TEST y no producción.
2. Consultar el estado remoto de migraciones de forma read-only y comparar con el historial local. No asumir que una migración está aplicada.
3. Revisar como mínimo las migraciones que definen las fuentes usadas por el endpoint:
   - `202612290001_platform_owner_identity_and_approval_nonces.sql`
   - `202612290003_platform_development_proposal_reviews.sql`
   - `202612290005_platform_autonomy_policy_ledger.sql`
4. Revisar dependencias y orden antes de aplicar nada. No ejecutar `db push`, `migration repair` ni SQL remoto como parte de una comprobación.
5. Confirmar que la tabla `platform_memberships` tiene RLS y que el endpoint usa service role solo en servidor.

## 3. Identidad de propietario

- Debe existir una identidad Supabase real del propietario.
- Debe existir exactamente la membresía prevista con `role='platform_owner'` y `status='active'`.
- No insertar ni modificar la membresía hasta que el propietario autorice expresamente la provisión.
- No usar una cuenta de cliente ni un tenant owner como identidad de plataforma.
- Verificar 401 sin sesión y 403 con una cuenta autenticada que no sea platform owner.

## 4. Variables y secretos de Edge Function

La función exige estas variables:

| Variable | Requisito |
|---|---|
| `APP_ALLOWED_ORIGINS` | Lista exacta de orígenes permitidos; incluir solo el origen de la consola de TEST |
| `PLATFORM_OWNER_APPROVAL_ENABLED` | Debe permanecer ausente/false hasta autorización |
| `SUPABASE_URL` | URL del proyecto AUTONOMIQ-TEST |
| `SUPABASE_ANON_KEY` | Clave publicable del mismo proyecto |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo en secretos de Edge Function; nunca en navegador |
| `PLATFORM_APPROVAL_SIGNING_KEY` | Secreto aleatorio de al menos 32 bytes; nunca en navegador ni logs |

No imprimir, copiar a chats, commitear ni incluir secretos en artefactos. No crear ni rotar secretos sin autorización. No habilitar el flag durante esta fase de preparación.

## 5. Despliegue TEST — pasos que requieren autorización

1. Aplicar únicamente las migraciones aprobadas y verificadas para AUTONOMIQ-TEST.
2. Provisionar la membresía `platform_owner` de forma controlada.
3. Configurar los secretos de Edge Function sin mostrarlos.
4. Desplegar únicamente `platform-owner-approval` en AUTONOMIQ-TEST.
5. Publicar `owner-control.html` en el host de preview/test, manteniendo noindex y sin añadir enlace a la navegación de clientes.
6. Habilitar `PLATFORM_OWNER_APPROVAL_ENABLED=true` solo cuando el propietario autorice y los controles anteriores estén comprobados.
7. No desplegar a `main`, producción ni otro proyecto.

## 6. Pruebas de aceptación

- Sin sesión: 401 y todos los controles UI deshabilitados.
- Sesión de usuario no propietario: 403 y ningún dato privado.
- Propietario activo: la comprobación inicial server-side habilita la UI.
- Todas las acciones `list`, `inspect`, `ci`, `tasks`, `audit`, `agent` y `roadmap` requieren owner auth.
- `ci` y fuentes GitHub: repo/rama fijados, límite de respuesta, timeout y digest/frescura.
- `tasks`: distinguir configuración del repositorio de elegibilidad real en DB.
- `audit`: no exponer nonces, hash del nonce, UUID de propietario ni payloads privados; las consultas de nonces deben filtrar por el propietario autenticado.
- `agent`: las políticas de autonomía deben filtrarse por `owner_user_id` del propietario autenticado.
- `agent`: cruzar roadmap, task config, task DB y policy ledger; cualquier drift debe fallar cerrado.
- `roadmap`: fases, dependencias, gates y fuente visibles; sin edición ni ejecución.
- Respuestas `executionAllowed:false` y `sideEffectsPerformed:false` en todos los read models.
- CORS limitado a los orígenes de TEST.
- Ninguna llamada Gemini, ningún email/WhatsApp, ningún pago, ninguna escritura, ningún merge y ningún despliegue a producción.

## 7. Condiciones de parada

Detener la habilitación si falta una migración, hay discrepancia de project ref, el owner no se puede verificar, los flags no están claros, hay drift entre GitHub y DB, aparecen secretos en el navegador/logs, o una prueba no devuelve el resultado esperado.

**Autorizaciones pendientes:** migraciones remotas, provisión de platform owner, configuración de secretos, activación del flag y despliegue de Edge Function/página en AUTONOMIQ-TEST. Ninguna de estas acciones se ha realizado.
