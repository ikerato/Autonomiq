# AUTONOMIQ — Documento maestro de continuidad

> Documento canónico del proyecto. Actualizar al cerrar cada bloque importante de trabajo.
> Última actualización: 2026-12-20 (UTC/fecha del repositorio).
> Repositorio: https://github.com/ikerato/Autonomiq
> Rama de trabajo actual: `feature/complete-interface-i18n`
> Entorno de pruebas: `AUTONOMIQ-TEST` (separado de producción).

## 1. Misión y objetivo de producto

AUTONOMIQ será un SaaS B2B de IA para pequeñas empresas de servicios. No debe quedarse en un CRM: debe ayudar a captar clientes, recibir y clasificar solicitudes, preparar respuestas y ofertas revisables, hacer seguimientos, gestionar citas, facilitar ventas y suscripciones y analizar resultados, con la mínima intervención humana razonable.

El objetivo de autonomía cubre dos planos:
- **Autonomía del producto para sus empresas clientes:** captación, atención, clasificación, ofertas, seguimiento, citas, pagos/suscripciones e informes.
- **Autonomía comercial y operativa de AUTONOMIQ como negocio:** generación de oportunidades, marketing, landing pages, campañas, ventas, soporte, cobros y métricas.

La automatización no elimina controles: gastos, contratación, inversión, publicación de campañas con coste, acciones económicas sensibles y comunicaciones que requieran aprobación deben quedar sujetas a autorización explícita. Respetar consentimiento, privacidad, seguridad y normativa aplicable.

## 2. Alcance funcional

### MVP
- Dashboard.
- Customers.
- Requests.
- Clasificación y análisis mediante IA.
- Respuestas comerciales preparadas para revisión humana.
- Seguimiento de solicitudes pendientes.
- Oportunidades e indicadores.
- Estadísticas.
- Interfaz español/inglés como mínimo; la rama actual amplía a francés, italiano y alemán.

### Módulos previstos
Dashboard, Customers, Requests, AI Manager, Automations, Calendar, Analytics y Settings.

### Flujo objetivo
Captación → solicitud → registro → análisis IA → respuesta/oferta revisable → seguimiento → cita → venta/pago → estadísticas.

### Motor de automatizaciones
Debe contemplar condiciones, permisos, registros de auditoría, reintentos, idempotencia/prevención de duplicados, límites, gestión de errores y pausa de emergencia.

## 3. Arquitectura e integraciones

| Componente | Responsabilidad | Estado general |
|---|---|---|
| HTML/CSS/JavaScript | Interfaz web actual | En desarrollo |
| GitHub | Código, ramas, commits y CI | Conectado |
| Supabase | PostgreSQL, Auth, RLS y Edge Functions | Conectado; validar cada migración/entorno |
| Gemini | Clasificación, análisis y borradores comerciales | Edge Function implementada parcialmente; validación real pendiente |
| Resend | Correo transaccional y seguimientos | Pendiente; siguiente integración tras cerrar la rama |
| Stripe | Pagos y suscripciones | Pendiente |
| WhatsApp Business | Mensajería con consentimiento | Pendiente |
| Google Calendar | Disponibilidad y citas | Pendiente |
| Landing pages/formularios | Captación | Pendiente de construir |
| Publicidad/marketing | Adquisición y optimización | Pendiente; no activar gasto sin autorización |

Modelo IA actual declarado en Edge Function: `gemini-3.5-flash-lite`. Confirmar disponibilidad/compatibilidad y probar con una solicitud de prueba antes de considerarlo operativo.

## 4. Reglas operativas no negociables

1. Presupuesto inicial: 0 €.
2. No contratar, pagar, invertir ni activar servicios de pago sin autorización explícita.
3. No tocar producción durante pruebas sin permiso.
4. Mantener `AUTONOMIQ-TEST` separado de producción.
5. No exponer claves, tokens ni datos privados. Las claves secretas deben permanecer en secretos/variables de entorno del servidor, nunca en el frontend ni en commits.
6. Respetar consentimiento y privacidad en correo, WhatsApp y campañas.
7. No afirmar que una integración funciona hasta probarla en el entorno adecuado y registrar la evidencia.
8. Antes de repetir SQL, pruebas o cambios, comprobar historial, archivos, rama y entorno.
9. No fusionar ni desplegar a producción sin autorización y revisión explícita.
10. Al terminar cada bloque importante, actualizar este documento con código, pruebas, errores, decisiones y siguiente paso.

## 5. Orden de trabajo acordado

1. Terminar y verificar `feature/complete-interface-i18n`.
2. Integrar Resend.
3. Integrar Stripe.
4. Integrar WhatsApp Business.
5. Integrar Google Calendar.
6. Construir el motor de automatizaciones.
7. Construir captación comercial.
8. Desarrollar autonomía empresarial y operativa.
9. Ejecutar pruebas integrales.
10. Preparar lanzamiento.

No adelantar integraciones si el bloque anterior no está cerrado.

## 6. Estado técnico verificado — 2026-12-20

### Repositorio y rama
- Repositorio: `ikerato/Autonomiq`.
- Rama activa de trabajo: `feature/complete-interface-i18n`.
- Último commit de código conocido: `6fd172a3b635260f2267081e46cd23acb10111d2` — `fix(ai): call the deployed autonomiq-ai function`.
- Comparación comprobada con `main` antes de este último commit: 97 commits por delante, 0 por detrás. Volver a comparar antes de cualquier PR/merge.
- No se ha fusionado la rama ni se ha autorizado un despliegue a producción.

### Interfaz e internacionalización
- Selector de idioma presente para inglés, español, francés, italiano y alemán.
- Traducciones distribuidas en `interfaceTranslations`, `extendedInterfaceTranslations` y `finalViewTranslations` dentro de `index.html`.
- Preferencia de idioma vinculada al usuario mediante tabla `user_preferences`, con fallback local y migración de la preferencia del navegador al iniciar sesión.
- Guardado/carga de preferencia implementado en frontend.
- La auditoría completa de cobertura de traducciones de toda la interfaz todavía está pendiente; las pruebas cubren navegación principal y AI Manager, no garantizan por sí solas que cada texto está traducido.

### Supabase y migraciones presentes en la rama
- `supabase/migrations/202612200001_add_service_request_review_fields.sql`: añade `reviewed_at` y `reviewed_by` a solicitudes e índice parcial.
- `supabase/migrations/202612200002_test_environment_baseline.sql`: esquema base de AUTONOMIQ-TEST (companies, customers, service_requests, appointments) y RLS con aislamiento por empresa. El comentario de la migración indica expresamente que solo debe aplicarse al proyecto AUTONOMIQ-TEST.
- `supabase/migrations/202612200003_user_interface_preferences.sql`: tabla `user_preferences`, idiomas permitidos en/es/fr/it/de, RLS por usuario y grants para usuarios autenticados.
- No asumir que todas estas migraciones están aplicadas en el proyecto remoto solo porque existan en Git. Confirmar estado de cada una en AUTONOMIQ-TEST antes de validar comportamiento real. No aplicarlas a producción sin autorización.

### Gemini / Edge Function
- Edge Function presente en `supabase/functions/autonomiq-ai/index.ts`.
- Usa sesión autenticada del usuario, consulta la solicitud con RLS, limita texto, solicita JSON estructurado a Gemini y guarda categoría, prioridad, resumen, borrador de respuesta y fecha de análisis.
- En la auditoría se detectó que `index.html` invocaba el nombre incorrecto `autonom-a-ai` en tres lugares. Corregidos los tres para invocar `autonomiq-ai` en commit `6fd172a3b635260f2267081e46cd23acb10111d2`.
- Esta corrección ya pasó CI estática y pruebas de navegador simuladas, pero todavía no demuestra que la Edge Function esté desplegada/configurada ni que Gemini responda realmente en AUTONOMIQ-TEST.
- La función exige variables de entorno de Supabase y `GEMINI_API_KEY`; comprobarlas en el entorno TEST sin mostrar ni copiar secretos. También revisar `APP_ALLOWED_ORIGINS` y que la función desplegada se llame exactamente `autonomiq-ai`.

### Pruebas y CI
- Workflow: `AUTONOMIQ branch checks`.
- Run #75: superado tras corregir el test de AI Manager (mock de Supabase con `gte()`/`lt()`) y devolver el selector a inglés antes de seleccionar una opción por etiqueta.
- Run #76, commit `6fd172a...`: job `static-checks` completado con éxito. Pasos completados: tests de seguridad de Edge Function con Deno, estructura HTML, sintaxis JavaScript, comprobación de puntos de integración AI Manager, instalación Playwright/Chromium, servidor local y pruebas de navegador/AI Manager; captura de pantalla subida.
- En run #76, job `deployed-test-smoke` quedó **skipped**. Por tanto, no hubo prueba de despliegue ni prueba contra el backend real.
- `tests/ai-manager.spec.cjs` usa un mock de Supabase y simula respuestas de la función IA. Sus resultados verifican comportamiento de interfaz/flujo bajo simulación, no la integración real con Gemini.
- El test incorpora checks de idioma persistido en mock, cinco idiomas, estados/seguimiento, reintentos y casos de error simulados.

## 7. Historial reciente de cambios relevantes

| Commit | Cambio |
|---|---|
| `89ef5cee96df24fae93ec8fa47de5753e216b6d3` | Crea `docs/AUTONOMIQ_MASTER.md`, documento canónico de continuidad del proyecto. Este commit documental no tiene una ejecución CI asociada visible; el último CI de código sigue siendo el run #76, superado. |

| Commit | Cambio |
|---|---|
| `91a108207ceec0ff8a731408a4eca3da7d938ab7` | Corrige prueba de navegador: mock Supabase con `gte`/`lt` y selector vuelve a inglés antes de seleccionar Plumbing. |
| `6fd172a3b635260f2267081e46cd23acb10111d2` | Corrige tres invocaciones frontend para usar el nombre real `autonomiq-ai`. |

No repetir las correcciones anteriores salvo que una nueva evidencia demuestre una regresión.

## 8. Pendientes y riesgos conocidos

1. Completar auditoría de traducciones: localizar textos visibles sin `data-i18n`, placeholders y mensajes dinámicos no traducidos; comprobar cobertura en los cinco idiomas.
2. Confirmar comportamiento de idioma al iniciar sesión, cerrar sesión, cambiar de usuario y usar otro dispositivo; verificar la migración `user_preferences` en AUTONOMIQ-TEST.
3. Confirmar estado de aplicación de las migraciones 001/002/003 en AUTONOMIQ-TEST; no repetir la baseline ni los datos QA ya creados.
4. Validar integración real de `autonomiq-ai` desde la app contra AUTONOMIQ-TEST: despliegue, variables de entorno, autenticación, permisos/RLS, solicitud de prueba y persistencia de resultados. No exponer secretos.
5. Revisar la posible discrepancia del identificador de modelo Gemini `gemini-3.5-flash-lite` antes de una prueba real; no darlo por disponible sin confirmación.
6. Revisar el estado final de la rama y comparar con `main`; no hacer merge ni desplegar automáticamente.
7. La prueba `deployed-test-smoke` omitida necesita una estrategia segura para TEST, sin apuntar a producción.
8. README es todavía una descripción mínima y no refleja la arquitectura/hoja de ruta completa; este documento maestro pasa a ser la referencia de continuidad.

## 9. Siguiente paso exacto

**Continuar en `feature/complete-interface-i18n` con una auditoría de cobertura i18n en `index.html` y de persistencia de `user_preferences`.** Inspeccionar primero el código y los tests existentes para evitar repetir cobertura. Corregir únicamente huecos confirmados, añadir pruebas cuando proceda y volver a ejecutar CI.

Después, validar la migración y la Edge Function contra `AUTONOMIQ-TEST` de forma controlada. Solo cuando la rama esté completamente verificada, plantear revisión de PR/merge (con autorización) y pasar a Resend.

## 10. Plantilla obligatoria para futuras actualizaciones

Al cerrar cada bloque importante, añadir una entrada al historial con:
- Fecha y bloque completado.
- Rama y commit resultante.
- Archivos/código modificados.
- Pruebas ejecutadas y resultado exacto (incluyendo pruebas omitidas).
- Errores encontrados, corregidos y pendientes.
- Decisiones/limitaciones de seguridad.
- Siguiente paso concreto.

Mantener este documento conciso pero suficiente para que otro chat pueda reanudar el trabajo sin reconstruirlo de memoria.
