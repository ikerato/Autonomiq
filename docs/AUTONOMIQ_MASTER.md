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
- Comparación comprobada con `main`: la rama feature está por delante y 0 commits por detrás. Recalcular el número exacto antes de cualquier PR/merge.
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

**Terminar la i18n de mensajes dinámicos que siguen escritos directamente en JavaScript.** Usar el inventario registrado en la actualización del 20-12-2026; convertir solo los textos propios de interfaz (no contenido escrito por clientes ni datos de servicio) a claves traducidas en los cinco idiomas y añadir pruebas de navegador.

Después, verificar si la migración 202612200003_user_interface_preferences.sql está aplicada en AUTONOMIQ-TEST y probar lectura/escritura real con una cuenta de prueba, sin tocar producción. La prueba automatizada actual solo usa mock. A continuación, revisar la discrepancia detectada en los tests de despliegue (autonom-a-ai frente a autonomiq-ai) antes de validar Gemini en TEST. Solo cuando la rama esté completamente verificada, plantear revisión de PR/merge (con autorización) y pasar a Resend.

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



## 11. Actualización de continuidad — auditoría i18n y preferencias (2026-12-20)

### Resultado del inventario y correcciones
- Inspección realizada sobre index.html, tests/ai-manager.spec.cjs, la migración 202612200003_user_interface_preferences.sql y el workflow CI.
- Se identificaron y etiquetaron textos estáticos visibles que carecían de traducción: títulos de autenticación y perfil de empresa, notificaciones y estados de carga, nueva solicitud, filtros de servicios, etiquetas/acciones de perfil de cliente, textos de carga de tablas y placeholders de campos.
- Se añadieron traducciones EN/ES/FR/IT/DE para esas claves y soporte para traducir aria-label mediante data-i18n-aria-label.
- Se corrigió una clave usada por tr() que faltaba en los diccionarios: languageSaved.
- El inventario también detectó textos dinámicos hardcoded en JavaScript aún pendientes de traducir: mensajes de autenticación/creación de empresa; estados de guardado/errores de solicitudes, respuestas y citas; errores/estados vacíos de notificaciones, citas y perfil de clientes; acciones View profile/Delete y el prefijo Company:. Mantener este punto abierto; no confundirlo con contenido del cliente o nombres de servicios que son datos y pueden conservar su idioma original.

### Código y pruebas
- index.html: etiquetas data-i18n y data-i18n-placeholder para los textos estáticos, traducciones para los cinco idiomas y aplicación de data-i18n-aria-label.
- tests/i18n.spec.cjs: prueba de cobertura uniforme de claves y referencias tr(), auditoría del HTML estático/atributos y flujo de cierre de sesión e inicio de sesión de nuevo.
- La prueba de re-login selecciona español, guarda la preferencia en el mock, cierra sesión, elimina autonomiq-interface-language de localStorage, inicia sesión otra vez y verifica que se recupera español desde el registro simulado de cuenta.
- .github/workflows/autonomiq-checks.yml: incorpora tests/i18n.spec.cjs a la ejecución Playwright.
- Migración revisada: clave primaria user_id referenciada a auth.users, check de idiomas en/es/fr/it/de, RLS activado, políticas select/insert/update limitadas a auth.uid() y grants solo para authenticated.
- Se añadió comprobación estática del contrato de RLS en tests/i18n.spec.cjs (commit b387a538...); Run #85, commit b387a538..., superó static-checks y Playwright: 7 tests pasaron, incluida esta comprobación de migración.

### CI y límites de evidencia
- Run #81: falló al introducir la auditoría; reveló la clave ausente languageSaved y dos estados de carga sin data-i18n.
- Run #82: volvió a fallar porque todavía faltaba languageSaved y un elemento de marca AUTONOMIQ se detectaba como texto traducible.
- Run #83: resolvió la clave ausente; falló solo por el falso positivo de la marca.
- Run #84 (commit 65531d50...): static-checks success; los 6 tests Playwright ejecutados quedaron superados. deployed-test-smoke skipped.
- Run #85 (commit b387a538...): static-checks success; 7 tests Playwright passed, incluida la prueba estática del contrato RLS de user_preferences. deployed-test-smoke skipped.
- Run #86 (commit 29b48949...): static-checks success tras actualizar el documento maestro; deployed-test-smoke skipped.
- La persistencia está probada en mock, no en Supabase remoto. No se ha confirmado que la migración esté aplicada en AUTONOMIQ-TEST ni se ha probado RLS real. No se ha tocado producción.

### Hallazgo lateral para la siguiente validación Gemini
- Los archivos tests/deployed-edge-function-integration.spec.cjs y tests/deployed-edge-function-smoke.spec.cjs aún apuntan a autonom-a-ai, mientras que el nombre de la función en el repositorio y las llamadas corregidas del frontend son autonomiq-ai. No se ha modificado en este bloque; corregirlo antes de intentar la prueba real de la Edge Function.

### Rama, commits y seguridad
- Rama: feature/complete-interface-i18n.
- Commits de este bloque: eedd042... (traducción de textos estáticos), 3a6ce9d... (tests i18n), dd27cf7... (workflow), 0582651... (estados de carga AI Manager), 9c2125f... (clave languageSaved), 65531d5... (diagnósticos y exclusión de marca), b387a53... (contrato RLS en test).
- Comparación comprobada con main: rama feature ahead, 0 behind; el recuento exacto varía con cada commit.
- Sin merge, sin despliegue, sin llamadas a producción ni cambios en el backend remoto.

### Próximas acciones
1. Traducir los mensajes dinámicos pendientes y ampliar pruebas de navegador.
2. Esperar CI del commit b387a538... y registrar resultado.
3. Verificar aplicación de la migración y persistencia real en AUTONOMIQ-TEST, con cuenta de prueba y sin revelar secretos.
4. Corregir el slug de la Edge Function en los tests de despliegue antes de validar Gemini en TEST.
