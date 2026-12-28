# Google Calendar — lista de preparación para AUTONOMIQ-TEST

Estado: preparación documental solamente. No crear proyectos, credenciales, secretos, consentimientos OAuth ni llamadas a Google sin autorización expresa.

## 1. Configuración de Google Cloud (solo cuando se autorice)

1. Usar un proyecto separado para pruebas; no reutilizar credenciales de producción.
2. Habilitar únicamente **Google Calendar API**.
3. Configurar Google Auth Platform / OAuth consent screen con audiencia **External** y estado **Testing** durante desarrollo.
4. Añadir solo cuentas Google de prueba expresamente autorizadas como test users.
5. Crear un OAuth Client ID de tipo **Web application**.
6. Registrar como Authorized redirect URI la URL exacta del callback de Supabase:
   `https://<SUPABASE_PROJECT_HOST>/functions/v1/google-calendar-oauth/callback`
   Debe coincidir carácter por carácter con `GOOGLE_CALENDAR_REDIRECT_URI`. No usar comodines ni URLs enviadas desde el navegador.
7. No publicar la app ni solicitar verificación de producción en esta fase.

El scope implementado es `https://www.googleapis.com/auth/calendar.events.owned`: permite consultar, crear, modificar y borrar eventos en calendarios que pertenecen al usuario. No concede acceso general a todos los calendarios compartidos. Confirmar la clasificación exacta del scope en la página Data Access de Google Cloud antes de cualquier prueba de consentimiento. Los scopes que acceden a datos de calendario pueden requerir verificación para distribuir una app públicamente.

## 2. Variables de entorno

Configurar exclusivamente en Supabase Edge Function Secrets, nunca en Git, HTML, GitHub Actions logs ni navegador.

| Variable | Uso |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | OAuth Web Client ID |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | OAuth client secret |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Callback exacto de la sección 1 |
| `GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY` | Clave AES-256 de cifrado de credenciales |
| `GOOGLE_CALENDAR_CREDENTIAL_ENCRYPTION_KEY_VERSION` | Versión no secreta de la clave |
| `APP_ALLOWED_ORIGINS` | Lista separada por comas de orígenes HTTPS exactos permitidos |
| `APP_OAUTH_RETURN_URL` | URL HTTPS exacta de retorno al preview; su origen debe figurar en APP_ALLOWED_ORIGINS |

Supabase proporciona `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` a las Edge Functions en el entorno habitual. No copiar ni imprimir la service-role key.

La clave AES debe ser aleatoria, de 32 bytes, codificada en el formato que espera el helper de cifrado; nunca reutilizar el OAuth client secret como clave AES. Guardar la versión para permitir rotación. No enviar secretos por chat ni incorporarlos a archivos del repositorio.

## 3. Interruptores de seguridad (mantener apagados)

Los siguientes flags deben permanecer ausentes o distintos de `true` hasta que exista autorización expresa, despliegue revisado y prueba controlada:

- `GOOGLE_CALENDAR_OAUTH_ENABLED`
- `GOOGLE_CALENDAR_STATUS_ENABLED`
- `GOOGLE_CALENDAR_DISCONNECT_ENABLED`
- `GOOGLE_CALENDAR_SYNC_ENABLED`
- `GOOGLE_CALENDAR_SYNC_RECOVERY_ENABLED`

También permanecen apagados en frontend:
- `GOOGLE_CALENDAR_UI_ENABLED`
- `GOOGLE_CALENDAR_STATUS_UI_ENABLED`
- `GOOGLE_CALENDAR_SYNC_UI_ENABLED`
- `GOOGLE_CALENDAR_SYNC_RECOVERY_UI_ENABLED`

No activar todos a la vez. Orden futuro de validación: OAuth start/callback con cuenta de prueba → status → sync de una cita de prueba → desconexión y revocación → recuperación. Cada paso necesita pruebas, observación de logs sin secretos y aprobación antes de activar el siguiente.

## 4. Limitación importante del modo Testing de Google

Google indica que los proyectos External en estado **Testing** limitan el acceso a un máximo de 100 test users y que las autorizaciones expiran a los siete días; los refresh tokens emitidos con acceso offline también expiran a los siete días. Por tanto:

- Testing sirve para validar la integración, no para demostrar sincronización persistente de largo plazo.
- El usuario deberá volver a autorizar después de la expiración.
- El código ya contempla `invalid_grant` y marca la conexión como `reauthorization_required`; hay que comprobar ese flujo en una prueba real controlada.
- No mover a Production ni solicitar verificación pública sin aprobación y sin revisar requisitos, privacidad, dominio y política de Google.

Google también puede invalidar refresh tokens por revocación del usuario, inactividad prolongada, límites de tokens u otras políticas. AUTONOMIQ debe mantener el flujo de reconexión.

## 5. Comprobaciones previas a cualquier conexión real

- [ ] Confirmar que el proyecto Supabase mostrado es AUTONOMIQ-TEST y que el host coincide con el callback registrado.
- [ ] Confirmar que el preview de AUTONOMIQ es HTTPS y que el origen exacto está en `APP_ALLOWED_ORIGINS`.
- [ ] Confirmar que `APP_OAUTH_RETURN_URL` apunta al preview correcto y su origen está permitido.
- [ ] Confirmar coincidencia exacta del redirect URI en Google Cloud y Supabase.
- [ ] Confirmar que la API Calendar está habilitada y que solo hay cuentas de prueba autorizadas.
- [ ] Confirmar que los secretos se guardan en Supabase y no se muestran en terminal, logs o navegador.
- [ ] Confirmar que todos los flags siguen apagados antes de preparar el despliegue.
- [ ] Revisar backup/rollback y el impacto de migraciones remotas; no aplicarlas sin autorización.
- [ ] Obtener autorización expresa antes de desplegar, añadir secretos, activar flags o iniciar OAuth.

## Referencias oficiales

- [OAuth 2.0 para aplicaciones web de servidor](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Uso de OAuth 2.0 y expiración de refresh tokens](https://developers.google.com/identity/protocols/oauth2)
- [Estado de publicación y audiencia de OAuth](https://support.google.com/cloud/answer/15549945)
- [Verificación de scopes sensibles](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)
- [Scopes OAuth de Google Calendar](https://developers.google.com/identity/protocols/oauth2/scopes)

Coste: 0 €. No se ha creado ni activado ningún recurso de Google Cloud.
