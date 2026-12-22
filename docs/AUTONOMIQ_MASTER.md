# AUTONOMIQ — Documento maestro de continuidad

> Documento canónico del proyecto. Actualizar al cerrar cada bloque importante de trabajo.
> Última actualización: 2026-12-22 (UTC/fecha del repositorio).
> Repositorio: https://github.com/ikerato/Autonomiq
> Rama de trabajo actual: `feature/auth-recovery-test`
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
| Gemini | Clasificación, análisis y borradores comerciales | Integración básica validada de extremo a extremo en AUTONOMIQ-TEST; robustez pendiente |
| Resend | Correo transaccional y seguimientos | Pendiente; siguiente integración tras cerrar la rama |
| Stripe | Pagos y suscripciones | Pendiente |
| WhatsApp Business | Mensajería con consentimiento | Pendiente |
| Google Calendar | Disponibilidad y citas | Pendiente |
| Landing pages/formularios | Captación | Pendiente de construir |
| Publicidad/marketing | Adquisición y optimización | Pendiente; no activar gasto sin autorización |

Modelo IA actual declarado en Edge Function: `gemini-3.5-flash-lite`. La integración básica fue probada con una solicitud temporal en AUTONOMIQ-TEST; no considerarla lista para producción hasta completar robustez, cuotas, seguridad y pruebas con distintos escenarios.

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

## 6. Estado técnico verificado — auditoría i18n y pruebas remotas (2026-12-20)

### Repositorio y rama
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/complete-interface-i18n`.
- Último commit de código comprobado: `fe7182ad06803bc361c4ddce86713e8fa7fcc551` — traduce los estados dinámicos de solicitudes y citas.
- Comparación comprobada con `main` en esta auditoría: ahead of main, 0 behind; recalcular el recuento exacto antes de PR/merge.
- Sin merge y sin despliegue a producción.

### Internacionalización — estado del código
- Idiomas soportados: EN, ES, FR, IT y DE.
- Se han traducido mensajes dinámicos de autenticación/registro, creación y edición de empresa/cliente, solicitudes, respuestas, citas, recordatorios, notificaciones, análisis IA, errores, estados vacíos, botones de actualización y etiquetas de contacto.
- Se han traducido los prefijos de notificaciones (seguimientos atrasados, espera de respuesta del cliente y próximas citas), los estados de solicitud/cita y el fallback de cliente no asignado.
- Los textos de clientes, descripciones, títulos de citas y nombres de servicios siguen siendo datos de usuario y no se fuerzan a otro idioma.
- La auditoría distingue textos propios de interfaz de datos de negocio. No traducir contenido escrito por clientes automáticamente sin una decisión de producto explícita.
- Las traducciones se guardan en `interfaceTranslations`, `extendedInterfaceTranslations` y `finalViewTranslations`. La función `translateStatus()` resuelve estados controlados de solicitudes y citas.

### Pruebas automatizadas actuales
- `tests/i18n.spec.cjs` comprueba:
  1. Uniformidad de las claves declaradas entre los cinco idiomas.
  2. Cobertura de todas las claves usadas por `tr()`.
  3. Cobertura explícita de mensajes dinámicos.
  4. Ausencia de literales sin traducir en llamadas directas a `message()`, `alert()` y `confirm()`.
  5. Textos HTML iniciales, placeholders y `aria-label`.
  6. Consistencia del slug desplegado `autonom-a-ai` en frontend y tests.
  7. Recuperación del idioma al cerrar sesión y volver a iniciar sesión (mock frontend).
- `tests/ai-manager.spec.cjs` actualizado para reflejar el texto español real del botón «Actualizar análisis».
- La suite estática y Playwright del run #113 pasó: seguridad Deno, estructura HTML, sintaxis JS, puntos de integración AI Manager y suite de navegador.
- La prueba de persistencia frontend con mock no sustituye la prueba real en Supabase.

### Supabase — migración y persistencia real
- Migración local existente: `supabase/migrations/202612200003_user_interface_preferences.sql`.
- La migración define tabla por usuario, idiomas permitidos EN/ES/FR/IT/DE, RLS activado, políticas select/insert/update limitadas a `auth.uid()` y grants solo para `authenticated`.
- Prueba live añadida: `tests/deployed-user-preferences.spec.cjs`. Inicia sesión con la cuenta de AUTONOMIQ-TEST, lee la preferencia, guarda español, cierra sesión, vuelve a iniciar sesión, verifica recuperación y restaura la preferencia previa.
- El usuario ejecutó manualmente `supabase/migrations/202612200003_user_interface_preferences.sql` en el SQL Editor de AUTONOMIQ-TEST y Supabase devolvió `Success`.
- Run #116, intento 2: `tests/deployed-user-preferences.spec.cjs` pasó en vivo (1 passed, 5.1 s), verificando guardar idioma español, cerrar sesión, volver a iniciar sesión y recuperar el valor persistido. La prueba restaura el valor previo o elimina la fila de prueba.
- Esta validación confirma la tabla y la persistencia en AUTONOMIQ-TEST. No implica cambios en producción.

### Edge Function y Gemini
- Código fuente de la función: `supabase/functions/autonomiq-ai/index.ts` (nombre de carpeta/código).
- El Dashboard de AUTONOMIQ-TEST muestra el nombre visible `autonomiq-ai`, pero el usuario ha copiado la URL real `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonom-a-ai`; el slug desplegado es `autonom-a-ai`.
- Causa identificada del HTTP 404 anterior: frontend y tests llamaban al slug distinto `autonomiq-ai`.
- En el bloque actual se han corregido las tres invocaciones frontend, el test smoke, el test autenticado Gemini y las aserciones i18n para usar `autonom-a-ai`.
- Run #121: `deployed-test-smoke=success` y `static-checks=success`. El smoke live completó CORS preflight y POST sin sesión (401 esperado); la prueba de persistencia live de idioma también pasó. La primera ejecución omitió Gemini; posteriormente se reejecutó el job con Free Tier confirmado y Gemini pasó (1 passed, 7.5 s).
- El modelo declarado en código es `gemini-3.5-flash-lite`. Google lo documenta como GA y adecuado para clasificación/extracción: https://docs.cloud.google.com/gemini/platform/models/guides/gemini-3-5-flash-lite. Esto confirma la validez/disponibilidad del modelo en la plataforma, pero no garantiza que el proyecto concreto tenga cuota Free Tier para ese modelo.
- No se ha realizado ninguna llamada de generación a Gemini. El test de generación queda bloqueado salvo que exista una confirmación explícita de entorno sin facturación mediante `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. No activar facturación ni usar opciones de pago.

### Runs históricos de la auditoría inicial (IDs y conclusiones verificadas)
| Run | Commit | static-checks | deployed-test-smoke |
|---|---|---|---|
| #81 | `dd27cf7e1111cc38a351e3e022844248f94b1172` | failure | skipped |
| #82 | `05826519843b9ee929cea07d92f1e63be14f61cc` | failure | skipped |
| #83 | `9c2125fd5a19a9563ba8c44f37c2709c62ec3022` | failure | skipped |
| #84 | `65531d50ec07ec3c0bbdd75254f8b4f0cf1adb48` | success | skipped |
| #85 | `b387a5384a382abccf5c5ccb320c032194c2777e` | success | skipped |
| #86 | `29b48949d35bcf5d67cb480eb0b95b79e99b5949` | success | skipped |
| #87 | `91b86ee12be275b5ff1493102eb72376978ed856` | success | skipped |
| #88 | `efa12dcb573c8c734cb724f59b1176cda5b2b942` | success | skipped |
| #89 | `08222142e068414d2a1529997171db10bde231c1` | success | skipped |

Runs #81–#83 fallaron durante la incorporación inicial de la auditoría; #84–#89 superaron las comprobaciones estáticas correspondientes. En todos estos runs el smoke remoto fue omitido, por lo que ninguno probó Supabase o Gemini en vivo.

### Runs de validación remota y estado actual
- Runs #90–#110: iteraciones de corrección de pruebas; concluyeron en failure en al menos uno de sus jobs. No presentarlos como CI completamente superado.
- Run #111 (commit `ceee0393dc957aef32e8a24ced7bdf42192388a4`): `static-checks=success`; `deployed-test-smoke=failure`.
- Run #112 (commit `ddcb72266c6e3ccd1fb70b5565ed81550bbdf273`): `static-checks=success`; `deployed-test-smoke=failure`.
- Run #113 (commit `fe7182ad06803bc361c4ddce86713e8fa7fcc551`): `static-checks=success`; `deployed-test-smoke=failure`.
- En los runs #111–#113, el smoke falló porque se llamaba al slug equivocado (`autonomiq-ai`) y la prueba de preferencias falló por `PGRST205`. El paso de Gemini apareció `skipped`.
- Esta conclusión quedó superada por el run #121: la migración de preferencias pasó, el endpoint real `autonom-a-ai` pasó CORS/401 y la integración Gemini autenticada completó correctamente.

### Seguridad y costes
- No se ha habilitado facturación ni contratado servicios.
- Sí se realizó una llamada de generación Gemini desde el test automatizado autenticado en AUTONOMIQ-TEST, bajo nivel gratuito confirmado; no se habilitó billing.
- El usuario aplicó manualmente la migración de preferencias en AUTONOMIQ-TEST. No se ha desplegado Edge Function desde esta sesión.
- No se ha tocado producción, no se ha hecho merge y no se ha modificado la rama main.


## 7. Historial reciente de cambios relevantes

| Commit | Cambio |
|---|---|
| `89ef5cee96df24fae93ec8fa47de5753e216b6d3` | Crea `docs/AUTONOMIQ_MASTER.md`, documento canónico de continuidad del proyecto. Este commit documental no tiene una ejecución CI asociada visible; el último CI de código sigue siendo el run #76, superado. |

| Commit | Cambio |
|---|---|
| `91a108207ceec0ff8a731408a4eca3da7d938ab7` | Corrige prueba de navegador: mock Supabase con `gte`/`lt` y selector vuelve a inglés antes de seleccionar Plumbing. |
| `6fd172a3b635260f2267081e46cd23acb10111d2` | Corrección histórica de invocaciones frontend; posteriormente el endpoint desplegado se confirmó como `autonom-a-ai`. |

No repetir las correcciones anteriores salvo que una nueva evidencia demuestre una regresión.

## 8. Pendientes y riesgos conocidos

1. Completar pruebas de robustez de la Edge Function Gemini: entradas inválidas, salida estructurada inesperada, errores 429/5xx, persistencia y limpieza de datos temporales.
2. Revisar la configuración CORS de AUTONOMIQ-TEST y asegurar que la lista de orígenes permitidos es la esperada para el entorno de pruebas.
3. Ejecutar una revisión final de i18n y UI en los cinco idiomas y confirmar que no quedan errores de navegación ni textos dinámicos propios sin traducir.
4. Mantener el test Gemini limitado al nivel gratuito. No activar Cloud Billing, añadir tarjeta ni permitir costes.
5. Tras cerrar el bloque 1 y verificar el estado de la rama, iniciar Resend en TEST con claves de prueba/entorno seguro y sin contratar planes de pago.
6. Recalcular el ahead/behind antes de cualquier PR/merge. No fusionar ni desplegar sin autorización.

## 9. Siguiente paso exacto

**Cerrar robustez de Gemini y auditoría final de feature/complete-interface-i18n.** Run #121 confirma que la Edge Function autonom-a-ai, persistencia de idioma e integración Gemini funcionan en AUTONOMIQ-TEST. La llamada Gemini se realizó en Free Tier, sin billing. Antes de Resend, ampliar pruebas de entradas/salidas inválidas y errores del proveedor, revisar CORS y ejecutar la suite completa de UI/i18n en los cinco idiomas. No desplegar ni tocar producción.

## 10. Plantilla obligatoria para futuras actualizaciones

Al cerrar cada bloque importante, añadir una entrada al historial con:
- Fecha y bloque completado.
- Rama y commit resultante.
- Archivos/código modificados.
- Pruebas ejecutadas y resultado exacto (incluyendo pruebas omitidas).
- Errores encontrados, corregidos y pendientes.
- Decisiones/limitaciones de seguridad.
- Siguiente paso concreto.

Mantener este documento conciso pero suficiente para que otro chat pueda reanudar el trabajo sin reconstruirlo de memoria.## 11. Actualización de continuidad — auditoría dinámica, validación TEST y bloqueos (2026-12-20)### Cambios del bloque- `index.html`: mensajes dinámicos de autenticación, empresa, clientes, solicitudes, respuestas, citas, notificaciones, seguimientos, AI Manager, fallos de análisis, refresco y estados vacíos traducidos en EN/ES/FR/IT/DE.
- Se añadió `translateStatus()` para mostrar estados de solicitudes/citas en el idioma de la interfaz.
- `tests/i18n.spec.cjs`: amplía cobertura de claves dinámicas, detecta llamadas directas a message/alert/confirm con literales sin traducir y verifica el slug de la Edge Function.
- `tests/ai-manager.spec.cjs`: ajusta el texto esperado del botón en español.
- `tests/deployed-edge-function-smoke.spec.cjs`: usa el slug correcto y comprueba el endpoint de TEST.
- `tests/deployed-edge-function-integration.spec.cjs`: invoca el slug real `autonom-a-ai` y bloquea generación salvo confirmación explícita de Free Tier sin billing.
- `tests/deployed-user-preferences.spec.cjs`: nueva prueba de persistencia real de idioma tras re-login, con restauración del valor previo.
- `.github/workflows/autonomiq-checks.yml`: activa smoke y persistencia TEST en esta rama; ejecuta la prueba Gemini solo bajo variable explícita de confirmación de gratuidad.

### Resultado de validación
- Run #113: `static-checks=success`, `deployed-test-smoke=failure`.
- Smoke CORS y POST sin sesión: HTTP 404 en el endpoint configurado para `autonomiq-ai`.
- Persistencia live: PostgREST `PGRST205`, tabla `public.user_preferences` ausente del schema cache.
- Gemini: en el run #121 el test inicialmente se omitió; después se reejecutó el job con confirmación explícita de Free Tier y la integración real pasó.
- El test de persistencia con mock frontend sigue pasando en CI; la persistencia real queda pendiente hasta aplicar/recargar la migración en AUTONOMIQ-TEST.

### Estado de la rama
- Rama: `feature/complete-interface-i18n`.
- Último commit de código verificado: `fe7182ad06803bc361c4ddce86713e8fa7fcc551`.
- En la comparación comprobada, ahead of main, 0 behind; recalcular el recuento exacto antes de PR/merge.
- Sin merge, sin despliegue a producción, sin facturación ni generación Gemini.

### Siguiente intervención imprescindible
El acceso de esta sesión permite modificar y probar el repositorio, pero no dispone de una conexión administrativa a Supabase para aplicar migraciones o desplegar Edge Functions. Para desbloquearlo, debe ejecutarse la migración en el SQL Editor del proyecto AUTONOMIQ-TEST y confirmarse el project URL correcto. No copiar aquí claves secretas ni usar el proyecto de producción.


## 12. Corrección del slug Edge Function y validación posterior (2026-12-20)

- El usuario confirmó desde Supabase Dashboard la URL exacta de AUTONOMIQ-TEST: `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonom-a-ai`.
- El nombre visible de la función en la lista es `autonomiq-ai`, pero el slug de la URL es `autonom-a-ai`. Para invocaciones HTTP/Supabase Functions prevalece el slug de la URL copiada.
- Archivos actualizados en `feature/complete-interface-i18n`: `index.html`, `tests/deployed-edge-function-smoke.spec.cjs`, `tests/deployed-edge-function-integration.spec.cjs` y `tests/i18n.spec.cjs`.
- La carpeta del código fuente sigue llamándose `supabase/functions/autonomiq-ai/`; no se ha renombrado ni redeplegado la función.
- No se desplegó la Edge Function ni se tocó producción. En ese momento no se había llamado a Gemini; posteriormente se ejecutó una llamada de prueba en Free Tier, documentada en la sección 13. No se activó facturación.
- Validación CI #121 (commit de ejecución `14da4ebaf2c0e5a462d03d36155b71de2bda2736`): `static-checks=success`, `deployed-test-smoke=success`; CORS y 401 live correctos y persistencia de idioma live correcta. Gemini se omitió intencionadamente. No se desplegó la función ni se tocó producción.


### Evidencia final del bloque — GitHub Actions run #121
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50684545175
- `deployed-test-smoke`: success; CORS preflight y POST no autenticado completados con los resultados esperados.
- `tests/deployed-user-preferences.spec.cjs`: success en AUTONOMIQ-TEST.
- `static-checks`: success; incluye Deno security tests, estructura HTML, sintaxis JS, integración AI Manager y pruebas de navegador.
- Gemini integration test: inicialmente skipped; después se reejecutó con Free Tier confirmado y pasó. La petición real se documenta en la sección 13.
- Revisión documental (2026-12-20): `gemini-3.5-flash-lite` consta como GA y orientado a clasificación/extracción, pero esa ficha de modelo no determina la elegibilidad de un proyecto individual para Free Tier. Google AI Studio muestra el nivel de facturación y límites específicos del proyecto; algunos proyectos pueden figurar como `Restricted` / `Free tier unavailable`. No habilitar billing ni prepagos.
- Estado de seguridad: sin despliegue, sin cambios de producción, sin facturación y sin merge.


### Revisión de Gemini Free Tier — 2026-12-20
- Código inspeccionado: `supabase/functions/autonomiq-ai/index.ts`, modelo configurado `gemini-3.5-flash-lite`, petición a `generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent`.
- Modelo: documentado por Google como GA y apto para clasificación/extracción; fuente: https://docs.cloud.google.com/gemini/platform/models/guides/gemini-3-5-flash-lite.
- Distinción importante: modelo GA ≠ Free Tier garantizado. La elegibilidad y cuotas dependen del proyecto/cuenta y deben verificarse en AI Studio para el modelo concreto.
- La documentación de Google AI Studio explica que la facturación de Gemini API puede ser de pago por uso y que el Free Tier tiene límites propios: https://docs.cloud.google.com/billing/docs/in-product-billing-setup.
- No se ha consultado ni modificado el proyecto privado de AI Studio del usuario; no se ha hecho ninguna petición Gemini. Se necesita comprobar visualmente Billing tier/Status y los límites Free Tier de `gemini-3.5-flash-lite`.
- Política de coste: no activar Cloud Billing, no comprar prepagos, no cambiar de nivel ni ejecutar una llamada de generación hasta que la elegibilidad gratuita esté confirmada.


### Evidencia visual de cuota Gemini Free Tier — 2026-12-20
- El panel de AI Studio muestra explícitamente `Nivel gratuito` para `Default Gemini Project`.
- En la tabla de límites de los últimos 28 días, `Gemini 3.5 Flash Lite` (modelo configurado en la Edge Function) aparece con uso `4/15 RPM`, `9.59K/250K TPM` y `58/500 RPD`. Hay cuota aparente disponible en ese modelo en el momento de la captura.
- `Gemini 4 Hydrogen` aparece con `3/5 RPM`, `859/250K TPM` y `22/20 RPD`; su límite diario está superado. La alerta global de frecuencia puede estar asociada a este modelo/uso del proyecto, no demuestra que Flash Lite esté agotado.
- El panel de uso total muestra 216 solicitudes y errores 429/503/504. No se puede atribuir cada error a un modelo únicamente con estas capturas.
- Decisión: se mantiene prohibido activar facturación. El modelo objetivo Flash Lite tiene margen de cuota visible, pero todavía no se ha enviado una petición desde AUTONOMIQ-TEST. La prueba de integración existente crea una solicitud temporal en TEST, invoca la Edge Function, verifica el análisis guardado y elimina la solicitud; requiere habilitar explícitamente la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- El conector GitHub disponible en esta sesión no expone una acción para crear/actualizar variables de repositorio ni para despachar manualmente workflows. No se ha modificado la variable ni se ha ejecutado generación de IA. Próximo paso: el usuario puede añadir la variable de confirmación en Settings → Secrets and variables → Actions → Variables, sin configurar Billing ni añadir tarjeta; después se podrá lanzar el test autenticado de Gemini.


### Validación real de Gemini completada — 2026-12-20
- El usuario confirmó la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` tras comprobar en AI Studio que `Default Gemini Project` estaba en `Nivel gratuito` y que `Gemini 3.5 Flash Lite` mostraba margen de cuota (4/15 RPM, 9.59K/250K TPM, 58/500 RPD en la captura).
- Se reejecutó únicamente el job `deployed-test-smoke` del run #121 (job de reintento ID `156400279657`).
- Resultado: smoke Edge Function 2 passed; persistencia de preferencias 1 passed; integración autenticada Gemini + base de datos 1 passed (7.5 s). El job y el workflow estático finalizaron en success.
- La integración real ejecutó una petición Gemini a través de la Edge Function `autonom-a-ai` en AUTONOMIQ-TEST y verificó el análisis y persistencia de resultado. No se habilitó billing ni se tocó producción.
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50684545175
- Nota: el panel mostraba cuota diaria de Gemini 4 Hydrogen superada (22/20), pero el modelo de AUTONOMIQ, Gemini 3.5 Flash Lite, tenía cuota visible disponible. La prueba de Flash Lite pasó.
- Estado de Gemini: integración funcional validada de extremo a extremo en TEST para una solicitud de prueba. Aún quedan pruebas de robustez, errores/cuotas y validación de comportamiento con distintos tipos de solicitudes antes de considerarla lista para producción.


## 13. Estado consolidado tras validación Gemini — 2026-12-20

- Repositorio: `ikerato/Autonomiq`; rama: `feature/complete-interface-i18n`.
- Comparación actual con `main`: 146 commits ahead, 0 behind. No merge ni PR ejecutados.
- Run #121: https://github.com/ikerato/Autonomiq/actions/runs/50684545175.
- Estado actual consultado directamente en GitHub Actions: `deployed-test-smoke=success` y `static-checks=success`; todos los pasos de ambos jobs concluyeron en success.
- Smoke remoto: CORS correcto y POST sin sesión devuelve 401.
- Preferencias: test live de guardar/cerrar sesión/volver a iniciar sesión y recuperar idioma pasó.
- Gemini: el job reejecutado autenticó la cuenta de AUTONOMIQ-TEST, creó una solicitud temporal, invocó `autonom-a-ai`, recibió análisis, verificó `ai_summary`, `ai_reply`, prioridad e idioma guardados y eliminó la solicitud temporal. Resultado 1 passed (7.5 s).
- AI Studio mostró `Nivel gratuito` en `Default Gemini Project`; para Gemini 3.5 Flash Lite la captura mostraba 4/15 RPM, 9.59K/250K TPM y 58/500 RPD. El límite diario excedido (22/20) correspondía a Gemini 4 Hydrogen, no al modelo de AUTONOMIQ.
- No se activó billing ni se añadió tarjeta. Sí hubo una llamada real de generación Gemini en Free Tier desde TEST. No se tocó producción ni se desplegó la Edge Function.
- El código fuente está en `supabase/functions/autonomiq-ai/`; el slug remoto confirmado por URL y usado por frontend/tests es `autonom-a-ai`.
- Próximo bloque: pruebas adicionales de robustez Gemini y auditoría final de interfaz/i18n; después Resend, según el orden acordado.


> **Nota de continuidad:** las secciones 11 y 12 conservan parte de la auditoría histórica de los runs #113 y #121 inicial. Para el estado vigente de Gemini, CORS, persistencia y seguridad, prevalece la sección 13 y los resultados de la reejecución del job #121.


## 14. Endurecimiento adicional de Gemini — 2026-12-20

- Se amplió `tests/deployed-edge-function-integration.spec.cjs` para comprobar, con sesión autenticada y antes de la llamada válida a Gemini, dos rutas negativas que no deben consumir cuota del proveedor:
  - Body sin `request_id` → espera HTTP 400.
  - UUID válido pero inexistente/no accesible → espera HTTP 404.
- La prueba válida de Gemini permanece como una sola solicitud de generación en AUTONOMIQ-TEST; los dos nuevos casos deben fallar antes de invocar Gemini.
- Commit de código: `757cb1efe86f5072588cae0c25b1d1a393926f87`.
- No se ha podido obtener un run de GitHub Actions asociado a este commit mediante la conexión disponible; por tanto, estos dos nuevos checks quedan **pendientes de ejecución**, no se marcan como superados.
- El run #121 anterior sí sigue acreditando el flujo feliz de Gemini, CORS y persistencia de idioma.
- Estado de rama comparado con `main`: 149 commits ahead, 0 behind. Sin merge ni producción.
- Próximo paso: ejecutar manualmente `AUTONOMIQ branch checks` con `workflow_dispatch` en la rama `feature/complete-interface-i18n` y comprobar que pasan los nuevos casos, además del resto de la suite. No desplegar la Edge Function.


## 15. CI de endurecimiento Gemini completado — 2026-12-20

- El usuario abrió Actions y compartió la captura del workflow. Se verificó directamente en GitHub el run #129, commit `81cf2d86aef0cfaae3925d3e81032144657caa3a`.
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50685767770
- Resultado global: `success`.
- `static-checks`: success. Incluye 8 tests de seguridad de Edge Function (8 passed), validación de sintaxis/HTML, y 10 tests de navegador (10 passed).
- `deployed-test-smoke`: success:
  - Smoke Edge Function/CORS/autenticación: 2 passed.
  - Persistencia real de preferencias tras cerrar sesión y volver a iniciar: 1 passed.
  - Integración autenticada Gemini + Supabase: 1 passed (8.9 s), con `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- El test de integración ejecutado en el commit #129 contiene las dos comprobaciones negativas añadidas: body sin `request_id` espera HTTP 400; UUID inexistente/no accesible espera HTTP 404. Ambas se ejecutan antes de la llamada válida de generación Gemini, que también pasó.
- Esto acredita en AUTONOMIQ-TEST los casos negativos y el flujo positivo básico en la misma prueba. No se desplegó la Edge Function ni se modificó producción.
- Comparación actual de rama: `feature/complete-interface-i18n` está 150 commits ahead y 0 behind respecto a `main`. No se ha hecho merge.
- Advertencias no bloqueantes en logs: deprecación de Node.js 20 en acciones de GitHub y aviso de `url.parse()`/módulo `punycode`; no causaron fallos. Conviene actualizar las actions en una tarea de mantenimiento posterior, sin mezclarlo con la prioridad actual.
- Siguiente paso: revisión final de interfaz/i18n en los cinco idiomas y cierre del bloque 1. Después iniciar Resend en entorno TEST, manteniendo el presupuesto de 0 € y sin activar servicios de pago.


## 16. Auditoría final de cambio de idioma — 2026-12-20

- Auditoría estática adicional de `index.html`: 149.903 caracteres; 155 atributos con claves i18n (134 claves únicas); selector de idioma presente con opciones `en`, `es`, `fr`, `it`, `de`; 7 vistas funcionales más Dashboard; script de módulo único con etiquetas equilibradas; sin backticks desparejados.
- La suite previa #129 ya validó paridad de claves entre cinco diccionarios, traducción de claves dinámicas, textos estáticos etiquetados, atributos placeholder/aria-label y persistencia real de idioma.
- Se añadió cobertura de navegador en `tests/i18n.spec.cjs` para cambiar el selector de idioma y verificar `html[lang]`, el nombre de Dashboard y Requests en los cinco idiomas. Después se restaura español y se conserva la comprobación de persistencia tras logout/login.
- Commit: `74b47ddffc5877908c076f9b4ea439ea3d9475dd`.
- Estado de CI de este commit: aún no aparece ningún workflow run ni status asociado en GitHub. Por tanto, la nueva prueba de navegador queda pendiente de ejecución; no se declara superada todavía.
- Comparación actual: rama `feature/complete-interface-i18n` 152 commits ahead, 0 behind respecto a `main`. Sin merge.
- Próxima intervención: ejecutar `AUTONOMIQ branch checks` mediante `workflow_dispatch` en la rama `feature/complete-interface-i18n`. Después revisar el resultado y cerrar el bloque 1. No desplegar ni tocar producción.


## 17. Corrección de prueba de cambio de idioma — 2026-12-20

- El run #131 falló únicamente en una expectativa del test de navegador: para alemán esperaba `Dashboard`, pero la traducción real de la interfaz es `Übersicht`. El propio test confirmó que `html[lang]` era correcto y el fallo ocurrió al comparar el texto esperado.
- `deployed-test-smoke` pasó en ese run; `static-checks` registró 9 tests aprobados y 1 fallido.
- Corrección aplicada en `tests/i18n.spec.cjs`: la expectativa alemana de Dashboard ahora es `Übersicht`. No se cambió la interfaz ni los diccionarios; la traducción existente es la correcta.
- Commit correctivo: `4742470a61e2b1f5eafd279edd69e95d3f93688e`.
- El workflow asociado al commit correctivo aún no aparece en la consulta de GitHub Actions; pendiente confirmar ejecución automática y resultado.
- No se tocó Supabase, Gemini, producción ni facturación.


## 18. Diagnóstico de CI #134 y corrección de aserción — 2026-12-20

- Run #134 (commit `0666b0e`, workflow run ID `50686646704`): `deployed-test-smoke` pasó completo, incluyendo smoke de Edge Function, persistencia real de preferencias en AUTONOMIQ-TEST y prueba autenticada Gemini/base de datos (el job reportó éxito).
- `static-checks`: sintaxis, HTML, seguridad de Edge Function y comprobaciones de integración AI Manager pasaron; falló un único test del navegador (9/10).
- Causa: el mock de Supabase registra una escritura de preferencia por cada cambio del selector. El test recorría cinco idiomas y después volvía a seleccionar español, por lo que había seis escrituras legítimas, pero la aserción antigua esperaba solo una.
- Corrección: se sustituyó el conteo incorrecto por la comprobación de la secuencia exacta de idiomas guardados: `en, es, fr, it, de, es`. No se cambió código de producto ni configuración remota.
- Commit correctivo: `7d1a65f6170bae3d04f9c8a5cc77e10c9a620914`. La ejecución CI asociada queda pendiente de resultado; no declarar cerrado hasta verla verde.
- Estado de seguridad: no se modificó producción, no se desplegó, no se activó facturación ni se alteraron credenciales.


## 19. Resultado CI #135 — idiomas validados; Gemini E2E pendiente — 2026-12-20

- Commit probado: `7d1a65f6170bae3d04f9c8a5cc77e10c9a620914`.
- Run #135 (workflow run ID `50686876138`):
  - `static-checks`: SUCCESS.
  - `deployed-test-smoke`: FAILURE por el paso de integración autenticada Gemini; no por el smoke HTTP ni por persistencia.
- La suite de navegador que incluye `tests/i18n.spec.cjs` pasó en `static-checks`; por tanto, el test de cambio real entre EN/ES/FR/IT/DE y la secuencia de persistencia simulada quedó verde tras corregir la expectativa de escrituras. La suite estática y Playwright del job terminó con éxito.
- Dentro de `deployed-test-smoke`:
  - Smoke de Edge Function: 2/2 passed.
  - Persistencia real de preferencias en AUTONOMIQ-TEST: 1/1 passed.
  - Prueba autenticada `tests/deployed-edge-function-integration.spec.cjs`: falló al invocar la función con una sesión autenticada; Supabase JS devolvió `FunctionsHttpError` (HTTP no-2xx). El log visible no incluye el cuerpo/estado exacto de respuesta, así que no se atribuye todavía a Gemini, credenciales, permisos ni esquema sin más evidencia.
- Se detecta una discrepancia documental que requiere reconciliación: el archivo de prueba invoca el slug desplegado `autonom-a-ai`; la carpeta fuente local se llama `autonomiq-ai`, mientras el Dashboard presenta el nombre visible `autonomiq-ai` y la URL copiada previamente termina en `autonom-a-ai`. Mantener como endpoint comprobado el slug que supera smoke y no renombrar/desplegar sin confirmar el identificador real.
- Estado del bloque 1: traducciones y pruebas de interfaz multidioma verificadas en CI; persistencia real de idioma en AUTONOMIQ-TEST verificada. El bloque global aún no se cierra porque la integración E2E autenticada Gemini falló en #135 y debe diagnosticarse.
- Siguiente paso: recuperar el artifact/error-context de la prueba fallida o consultar logs de la Edge Function AUTONOMIQ-TEST para obtener el status/body de respuesta. Después corregir la causa en TEST y repetir únicamente la prueba necesaria.
- No se tocó producción, no se desplegó, no se modificó Supabase en esta ejecución ni se activó facturación.


## 20. Diagnóstico ampliado de Gemini E2E — 2026-12-20

- Revisión directa de logs del run `50686876138` (commit `7d1a65f`):
  - `static-checks`: SUCCESS; Playwright/browser validation completa.
  - Smoke HTTP Edge Function: 2/2 SUCCESS.
  - Preferencias reales AUTONOMIQ-TEST: 1/1 SUCCESS.
  - Integración autenticada Gemini: FAILURE en la llamada con una solicitud temporal real; Supabase JS informa `FunctionsHttpError` (respuesta HTTP no-2xx).
- Los controles negativos autenticados anteriores a la generación (request_id ausente → 400; ID inaccesible → 404) pasaron. Esto acredita que el endpoint es alcanzable y que la sesión autenticada llega a la función. El error ocurre más adelante, durante el análisis o guardado.
- El log de GitHub no expone el cuerpo HTTP de la respuesta de la función. No se puede atribuir aún el fallo a API key, cuota/modelo Gemini, permisos o columnas de base de datos.
- Código fuente comprobado: `supabase/functions/autonomiq-ai/index.ts`, modelo configurado `gemini-3.5-flash-lite`; la función puede devolver 503 si falta `GEMINI_API_KEY`, 429/502 ante error de proveedor, 502 por respuesta vacía/JSON no válido, o 500 si falla la escritura. La respuesta incluye `provider_status` para fallos HTTP de Gemini.
- El test invoca el slug `autonom-a-ai`; coincide con la URL desplegada que se vio en el Dashboard, aunque el nombre visible de la función/carpeta fuente es `autonomiq-ai`. No cambiar el slug sin verificar el endpoint real.
- Siguiente paso requerido: revisar los logs de la Edge Function en Supabase AUTONOMIQ-TEST alrededor de la hora del run y capturar el mensaje/status del error. No cambiar secrets, no desplegar ni activar billing hasta conocer el diagnóstico.
- Nota de coste: el test Gemini estaba habilitado por la variable explícita `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` y sí envió una petición al proveedor. No se observó ninguna activación de facturación por esta acción; no repetir llamadas de generación hasta revisar logs/cuotas.


## 21. Nueva validación E2E Gemini superada — run #138 (2026-12-21)

- Run #138: “Document precise Gemini E2E failure diagnosis and next log check”, commit visible 88c67a4, rama feature/complete-interface-i18n.
- Resultado observado en GitHub Actions: static-checks=success y deployed-test-smoke=success. En el job remoto aparecen completados los pasos de smoke de Edge Function, persistencia real de preferencias y test autenticado Gemini/base de datos.
- El usuario abrió el paso Run authenticated Gemini and database integration test; Playwright ejecutó tests/deployed-edge-function-integration.spec.cjs y mostró 1 passed (8.7s), no skipped.
- Código de la prueba revisado directamente en la rama: inicia sesión con la cuenta AUTONOMIQ-TEST; comprueba que request_id ausente devuelve 400 y que un UUID inexistente devuelve 404 antes de llamar al proveedor; consulta la empresa y cliente de TEST existentes; crea una solicitud temporal de fontanería; invoca la Edge Function; exige success=true, resumen, respuesta comercial, prioridad e idioma válidos; comprueba que resumen y respuesta se guardaron en service_requests; y elimina la solicitud temporal en finally.
- Código de supabase/functions/autonomiq-ai/index.ts revisado: usa gemini-3.5-flash-lite, llama al endpoint generateContent de Gemini y persiste ai_category, ai_priority, ai_summary, ai_reply y ai_processed_at. Combinado con el test E2E aprobado, esto confirma una generación real y persistencia en AUTONOMIQ-TEST para el caso probado.
- Los logs aportados por el usuario muestran una llamada con HTTP 404 para el caso de UUID inexistente y otra con HTTP 200 para la solicitud válida. El 404 es el resultado esperado del control negativo, no evidencia de que la función esté ausente.
- La variable de seguridad del test exige AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true; como el test no se omitió y terminó 1 passed, el gate de ejecución estaba satisfecho. No se activó billing ni se tocó producción.- Discrepancia de nomenclatura pendiente: el Dashboard muestra el nombre visible autonomiq-ai, mientras la URL desplegada y las invocaciones verificadas usan el slug autonom-a-ai; la carpeta fuente es supabase/functions/autonomiq-ai/. No renombrar ni redeplegar sin revisar el identificador real.
- Esta evidencia actualiza las conclusiones históricas de las secciones 19–20: la integración autenticada Gemini falló en el run #135, pero el run #138 ya demuestra que el flujo positivo y los controles negativos pasan en AUTONOMIQ-TEST.- Alcance: un único caso de solicitud. Aún faltan pruebas de robustez (variaciones de idioma/servicio, respuestas inesperadas, errores 429/5xx, límites y reintentos), revisión final de interfaz/i18n y cierre formal del bloque 1. No declarar producción lista.
- Siguiente paso: auditar el resultado global del run #138 y cerrar los pendientes de robustez/i18n sin repetir la llamada Gemini ya aprobada. Después, preparar Resend únicamente en TEST, sin contratar planes ni activar gasto.
## 22. Robustez Gemini y nueva validación CI — run #144 (2026-12-21)
### Cambios en la rama feature/complete-interface-i18n
- Se añadió `supabase/functions/_shared/gemini.ts` para validar la respuesta completa de Gemini antes de guardar nada: objeto JSON válido, idioma permitido (ES/EN/FR/IT/DE), prioridad permitida, categoría/resumen/respuesta no vacíos y tipos correctos. Los campos se limitan a 100/200/1500 caracteres.- `supabase/functions/_shared/gemini_test.ts` añade cuatro grupos de pruebas unitarias: respuesta válida y límites; payload vacío/malformado; campos ausentes, tipos incorrectos y enums no permitidos; mapeo de errores 429 y otros errores del proveedor.
- `supabase/functions/autonomiq-ai/index.ts` usa el validador estricto, aplica timeout de 20 segundos a la llamada HTTP y responde con error 502 ante fallo de red/timeout; mantiene 429 específico para rate limit y 502 para otros errores del proveedor. No guarda respuestas incompletas o con esquema incorrecto.- `tests/edge-function-contract.spec.cjs` verifica el contrato actualizado.
- `.github/workflows/autonomiq-checks.yml` ejecuta los tests Deno nuevos y comprueba tipos del código de la Edge Function mediante `deno check`.
- Para evitar llamadas Gemini automáticas en cada push (consumo de cuota), la prueba E2E con generación real queda limitada a `workflow_dispatch` manual y a la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. Los smoke y la persistencia live continúan en CI. Los cambios exclusivamente documentales (`docs/**`) no disparan el workflow.

### Evidencia real del run #144
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696451681 — commit que disparó el run: `fb6cebc17f44c3cfa2bae0c41e13777ff5b6d9d7`.
- `static-checks`: success. Tests Deno: **12 passed, 0 failed** (8 de seguridad + 4 de Gemini). Validación de estructura HTML, sintaxis JS y puntos AI Manager: success. Suite Playwright de navegador/contratos/i18n: **10 passed**.
- `deployed-test-smoke`: success. Smoke CORS y 401: success; persistencia real de preferencias en AUTONOMIQ-TEST: success; integración autenticada Gemini/base de datos: **1 passed (7.0 s)** con `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- La prueba E2E creó una solicitud temporal en AUTONOMIQ-TEST, comprobó la respuesta de Gemini y persistencia de los campos IA, y limpió la solicitud al finalizar. No se llamó a producción.
- Esta es una repetición controlada del caso E2E ya validado en run #138; sí implica una nueva llamada Gemini de prueba en nivel gratuito confirmado. No se activó billing ni se añadió método de pago.

### Interpretación y límites
- La validación estricta evita convertir valores ausentes o enums desconocidos en defaults silenciosos, que antes podían ocultar respuestas defectuosas.
- Los tests unitarios cubren el parser y el mapeo de errores, pero no simulan todavía el transporte real para verificar el timeout, los errores de red, ni las respuestas HTTP 429/5xx en una Edge Function desplegada. Tampoco se ha probado una batería de solicitudes en los cinco idiomas.
- La prueba E2E real actual usa una solicitud de fontanería en inglés; confirma el camino positivo, no la calidad multilingüe ni todas las clases de servicio.
- Run #145 (workflow actualizado con `deno check`): `static-checks=success` y `deployed-test-smoke=success`. `deno check supabase/functions/autonomiq-ai/index.ts` terminó correctamente; Deno unit tests: 12 passed; suite Playwright: 10 passed; integración Gemini E2E en TEST: 1 passed (8.0 s).
- No se ha desplegado el código fuente modificado en Supabase. El test remoto del run #144 ejercitó la versión ya desplegada en AUTONOMIQ-TEST, mientras los tests estáticos probaron el código nuevo del repositorio. Por tanto, no afirmar que el nuevo validador/timeout esté ya activo en Supabase hasta desplegarlo en TEST con autorización y volver a ejecutar E2E.- No se ha tocado producción, no se ha hecho merge, no se ha activado facturación.

### Siguiente paso
- Confirmar `deno check` en CI. Después, revisar el cambio pendiente de desplegar solo a AUTONOMIQ-TEST: solicitar autorización explícita antes del despliegue. Tras desplegar en TEST, repetir la prueba E2E controlada y cerrar la validación del bloque 1. No iniciar Resend hasta cerrar ese bloque.


### Confirmación adicional — run #145
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696563745.
- Los dos jobs finalizaron `success`. El nuevo paso `deno check supabase/functions/autonomiq-ai/index.ts` pasó sin errores. Los tests Deno sumaron 12/12; los tests de navegador/contrato/i18n sumaron 10/10; smoke CORS/401 y persistencia de preferencias pasaron; Gemini E2E en AUTONOMIQ-TEST pasó 1/1 (8.0 s).
- Se ajustó el workflow para que la generación Gemini remota solo se ejecute bajo lanzamiento manual (`workflow_dispatch`) y confirmación de Free Tier. Así se evita consumir cuota en cada push. Los cambios únicamente documentales ya no disparan CI.
- Estado de despliegue: el código nuevo de validación estricta y timeout sigue solo en GitHub; la Edge Function desplegada en AUTONOMIQ-TEST no se ha actualizado. Es imprescindible autorización expresa antes de desplegar a TEST.


### Run #147 — verificación tras ajustar CI
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696666615.
- `static-checks` y `deployed-test-smoke`: ambos `success`. Smoke live de la Edge Function y persistencia de preferencias: correctos. Tests unitarios Deno, `deno check`, validación HTML/JS y Playwright: correctos.
- La generación Gemini remota quedó omitida en este run por el gate de ejecución manual, para no consumir cuota de forma automática.
- El usuario autorizó actualizar exclusivamente AUTONOMIQ-TEST. No hay herramienta de despliegue Supabase disponible en esta sesión; por tanto, el despliegue aún no se ha ejecutado. Se requiere acción en Supabase Dashboard o habilitar un mecanismo de deploy seguro. Producción permanece intacta.


## 23. Despliegue del endpoint canónico autonomiq-ai — 2026-12-21

- El usuario inició sesión con Supabase CLI en su Mac y verificó acceso a los proyectos. La carpeta local quedó vinculada al proyecto de pruebas mediante la referencia `agizfwkfguahrkjxedrc`; `supabase/config.toml` apunta al mismo proyecto.
- Se comprobó que `supabase/functions/autonomiq-ai/index.ts` y los módulos compartidos `_shared/security.ts` y `_shared/gemini.ts` estaban presentes.
- Despliegue confirmado por la salida de Supabase CLI: `Deployed Functions on project agizfwkfguahrkjxedrc: autonomiq-ai`. Se desplegó exclusivamente en AUTONOMIQ-TEST; no se tocó el proyecto principal ni producción.
- Se actualizaron las referencias del frontend y de los tests para usar el slug canónico `autonomiq-ai`; las referencias históricas antiguas se conservan solo en los registros de auditoría.
- El usuario creó/actualizó el secreto de GitHub Actions `AUTONOMIQ_TEST_FUNCTION_URL` con el endpoint canónico. No se registra el valor del secreto en este documento.
- Run #153, commit de código `4e2095068328e738258f97eded8e7403914f630a`: `static-checks=success` y `deployed-test-smoke=success`. Se completaron la validación CORS/401 del endpoint canónico y la prueba real de persistencia de preferencias de idioma en AUTONOMIQ-TEST.
- La integración autenticada Gemini + base de datos se omitió en el run #153 porque requiere una confirmación separada de que la cuenta/modelo tiene cuota gratuita suficiente y que no se activará facturación. No se debe activar la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` ni ejecutar esa generación hasta contar con esa confirmación.
- Siguiente paso para cerrar i18n: completar revisión visual/funcional de los cinco idiomas y, por separado, validar la generación Gemini solo con cuota gratuita confirmada. No hacer merge ni desplegar a producción.
- La CLI mostró la etiqueta `production` como entorno de funciones dentro del proyecto seleccionado; el identificador de destino verificado fue AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. No equivale al proyecto principal `autonomiq` (`avnedfegdiswigsnoyie`).
- Estado: endpoint canónico desplegado en TEST; smoke live y preferencias live superados. Sin merge, sin cambios en `main`, sin producción ni facturación.


## 24. Prueba real Gemini en AUTONOMIQ-TEST — 2026-12-21

- El usuario confirmó expresamente una única prueba real bajo estas restricciones: solo cuota gratuita, no activar facturación ni métodos de pago, crear y analizar una solicitud temporal, verificar persistencia, eliminar solo el registro temporal y no tocar otros datos ni producción.
- Google AI Studio mostraba el proyecto `AUTONOMIQ` con una Gemini API Key y nivel de facturación `Nivel gratuito`; la interfaz ofrecía `Configurar la facturación`. Supabase AUTONOMIQ-TEST mostraba el secreto `GEMINI_API_KEY` configurado. No se inspeccionó ni expuso el valor de la clave.
- En GitHub Actions se verificó la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- Para evitar modificar `main` o desplegar a producción, se ajustó el workflow en `feature/complete-interface-i18n` para permitir el test Gemini solo con esa variable y un push cuyo mensaje contuviera la marca explícita `[run-gemini-test]` (además de workflow_dispatch).
- Ejecución #154, run ID `50702542855`, commit `18f22d9ae3a426d471c02ac47626ab02afd3a357`, rama `feature/complete-interface-i18n`: `static-checks=success`; `deployed-test-smoke=success`. Dentro del job live: smoke endpoint 2/2 passed; preferencias 1/1 passed; integración Gemini 1/1 passed (7.9 s).
- El test autenticado comprobó rechazo de request sin ID (400) y de ID inexistente (404), creó una solicitud temporal asociada a la empresa y cliente preexistentes de AUTONOMIQ-TEST, invocó `autonomiq-ai`, recibió `success=true`, validó ID, resumen y respuesta IA no vacíos, prioridad válida e idioma detectado dentro de es/en/fr/it/de. Después consultó `service_requests` y verificó `ai_processed_at`, `ai_summary` y `ai_reply` guardados coincidiendo con la respuesta.
- En el bloque `finally`, el test ejecutó un DELETE limitado exactamente al `requestId` que acababa de insertar y no recibió error. **Limitación de evidencia:** el test actual no hace una consulta posterior para comprobar que la fila ya no existe; por tanto, se confirma que el DELETE se ejecutó sin error, pero la ausencia final de la fila no quedó verificada independientemente. No repetir la llamada Gemini solo para subsanar esa comprobación; mejorar el test para que las próximas ejecuciones verifiquen explícitamente la ausencia tras el borrado.
- La configuración visible de Google AI Studio indicaba nivel gratuito y no se solicitó habilitar facturación. El workflow no contiene un paso de activación de facturación. No obstante, la ejecución no ofrece evidencia de facturación/consumo del panel de Google; no afirmar que se verificó el contador de cuota o la facturación real. Mantener sin facturación y revisar el panel de uso antes de nuevas llamadas.
- No se ejecutó despliegue. No se modificó `main`, el proyecto Supabase principal ni datos ajenos a la solicitud temporal.
- Pendiente: añadir comprobación post-DELETE en el test, registrar resultado de revisión visual completa de i18n y completar la validación final de interfaz antes de pasar a Resend.
- Mejora posterior: commit `1c2a403b3ed5bfd5816c8aa94cae24b53a8c8b4e` modifica `tests/deployed-edge-function-integration.spec.cjs` para consultar `service_requests` después del DELETE, usando exactamente el mismo `requestId`, y exigir que `maybeSingle()` devuelva `null`. Esto permitirá verificar de forma explícita la ausencia de la fila en próximas ejecuciones. La modificación aún está pendiente de validación CI; no se ha repetido la llamada Gemini ni se ha borrado ningún otro registro.

## 25. CI tras añadir verificación post-DELETE — 2026-12-21

- Commit de test: `1c2a403b3ed5bfd5816c8aa94cae24b53a8c8b4e` (`tests/deployed-edge-function-integration.spec.cjs`): añade una consulta `maybeSingle()` por el mismo `requestId` tras el DELETE y exige que el resultado sea `null`.
- CI run #155, run ID `50702843295`: `static-checks=success` y `deployed-test-smoke=success`. Las pruebas Deno, type-check, sintaxis, AI Manager/browser validation y smoke/persistencia live terminaron correctamente.
- La prueba autenticada Gemini aparece como `skipped` en este run porque el commit no incluía la marca explícita `[run-gemini-test]`. Por tanto, la nueva aserción post-DELETE estática/sintácticamente validada, pero **todavía no se ha ejecutado en una prueba live**. No se repitió Gemini ni se realizó otra escritura en la base de datos.
- Enlace CI: https://github.com/ikerato/Autonomiq/actions/runs/50702843295


## 26. Revisión visual AI Manager — 2026-12-21

- Se inspeccionaron visualmente las capturas reales de Playwright del run CI #155 para escritorio y móvil (viewport móvil de 390 px).
- Escritorio: panel AI Manager legible, métricas en cuatro columnas, bloques de prioridad/seguimiento/solicitudes y acciones visibles; no se aprecia desbordamiento horizontal.
- Móvil: contenido apilado y legible, tarjetas en una columna; navegación superior horizontalmente desplazable, mostrando solo parte de las opciones en el ancho inicial. El CSS configura `overflow-x: auto`, por lo que este recorte corresponde al patrón de navegación desplazable y no a un desbordamiento de la página.
- Alcance de esta inspección: únicamente AI Manager en inglés, en las dos capturas disponibles. No demuestra todavía la revisión visual de los otros módulos ni de los cinco idiomas. Las pruebas automatizadas de traducción siguen siendo la evidencia para los idiomas; falta una inspección visual más amplia.
- Resultado: AI Manager no presenta un defecto visual bloqueante en las capturas revisadas. Mantener como pendiente la revisión visual del resto de módulos antes de cerrar `feature/complete-interface-i18n` y pasar a Resend.


## 27. Revisión visual ampliada de interfaz — 2026-12-21

- Se corrigió la prueba de capturas para fijar explícitamente el viewport de escritorio a 1440 × 1000 antes de capturar los módulos. El viewport móvil se fija a 390 × 844.
- Capturas inspeccionadas: Dashboard, Customers, Requests, AI Manager, Automations, Calendar, Analytics y Settings, tanto escritorio como móvil, en inglés.
- Revisión visual de escritorio: los ocho módulos se muestran dentro del layout principal; no se aprecia recorte lateral ni desbordamiento horizontal. La jerarquía de navegación y tarjetas es consistente. Customers muestra el estado vacío previsto en el entorno de prueba.
- Revisión visual móvil: los módulos se apilan en una columna y mantienen los controles dentro del ancho de página. La navegación superior es desplazable horizontalmente y muestra una parte de las opciones a la vez; es el comportamiento actual del diseño.
- La prueba Playwright comprueba que el ancho de documento en móvil no supera 391 px en cada uno de los ocho módulos. CI run #158 confirmó 10 pruebas Playwright aprobadas, incluidas las capturas y validaciones existentes.
- CI run #158, ID `50703689904`, commit `8b78cc9331f9995ff229f44cacf6e88b8f2f4114`: `static-checks=success` y `deployed-test-smoke=success`. La prueba Gemini autenticada se omitió deliberadamente; no hubo nueva llamada a Gemini ni nuevas escrituras de integración.
- Se corrigió la ruta de subida del artifact para incluir todas las capturas PNG. Artifact ID: `17397452839`.
- Alcance y límites: esta inspección visual cubre los ocho módulos en inglés, no una revisión visual de cada módulo en los cinco idiomas. Las comprobaciones automatizadas de traducciones y del AI Manager en cinco idiomas siguen siendo evidencia funcional, pero falta recorrer visualmente la interfaz completa en ES/FR/IT/DE y revisar posibles textos residuales.
- Resultado: revisión visual base desktop/móvil completada sin defectos bloqueantes detectados en estas capturas. `feature/complete-interface-i18n` todavía no se considera cerrada: queda la pasada de idioma por los ocho módulos, más la comprobación final de consistencia de textos dinámicos, antes de iniciar Resend.
- No se modificó `main`, no se desplegó producción ni se activó ningún servicio de pago.



## 28. CI: recorrido de los ocho módulos en cinco idiomas — 2026-12-21

- Commit `dbc4fab445c5a3b81ac728e726b60994f2e75378` amplía `tests/ai-manager.spec.cjs` para recorrer Dashboard, Customers, Requests, AI Manager, Automations, Calendar, Analytics y Settings en EN, ES, FR, IT y DE.
- En cada recorrido se comprueba que el módulo y su encabezado estén visibles, que el atributo `html lang` coincida con el idioma elegido, y que los nodos `data-i18n` no estén vacíos ni expongan la clave de traducción.
- CI run #159, ID `50703982789`: `static-checks=success` y `deployed-test-smoke=success`. Playwright: 10 pruebas aprobadas (6.0 s). Persistencia de preferencias en AUTONOMIQ-TEST correcta. Prueba Gemini autenticada omitida deliberadamente.
- Alcance: quedan cubiertos los recorridos DOM de los ocho módulos en los cinco idiomas. Esto no equivale a una inspección visual mediante capturas para cada combinación idioma/módulo, ni garantiza por sí solo la calidad lingüística de cada traducción. La paridad de claves y las pruebas específicas de AI Manager complementan esta cobertura.
- Resultado: la validación automatizada de recorrido multilingüe pasa. No se detectaron nodos traducidos vacíos ni claves visibles en los módulos recorridos. Antes de declarar la feature cerrada, queda una revisión final dirigida de textos estáticos/dinámicos y atributos accesibles para identificar posibles cadenas en inglés residuales, además de confirmar estado limpio de rama y pruebas.
- No se ejecutó Gemini E2E, no se tocó producción, no se modificó `main` y no se activó ningún servicio de pago.



## 29. Cierre de internacionalización y preparación Resend — 2026-12-21

### Cierre de `feature/complete-interface-i18n`
- CI run #159 (`50703982789`) terminó con éxito: `static-checks=success`, `deployed-test-smoke=success`, 10 pruebas Playwright aprobadas.
- La suite i18n comprueba paridad de claves de traducción y claves usadas por `tr()` en EN/ES/FR/IT/DE; audita textos estáticos y atributos de usuario (`placeholder`, `aria-label`); y comprueba mensajes dinámicos definidos por clave.
- La suite AI Manager recorre los ocho módulos en los cinco idiomas y comprueba visibilidad, encabezados, atributo `lang`, ausencia de nodos traducidos vacíos y ausencia de claves expuestas. También se conserva la revisión visual de los ocho módulos a 1440 × 1000 y 390 × 844 en inglés.
- Preferencias de idioma recuperadas tras cerrar sesión y volver a entrar en AUTONOMIQ-TEST.
- Límites: no se ha hecho revisión humana profesional de cada traducción ni captura visual de las 40 combinaciones módulo/idioma. Los datos escritos por clientes/usuarios no se traducen, correctamente, como contenido de negocio.
- No se ejecutó Gemini E2E en run #159; se omitió para evitar consumo adicional. No se modificó producción.
- Comparación consultada: `feature/complete-interface-i18n` está 190 commits por delante y 0 por detrás de `main` en la base de comparación actual. Esto requiere revisar el conjunto de cambios y no equivale a aprobación para merge. No se creó PR ni se fusionó nada.
- Resultado: internacionalización validada por CI para el alcance automatizado. La rama se conserva sin merge ni despliegue.

### Inicio de Resend
- Se creó `feature/resend-integration` desde `feature/complete-interface-i18n`; `main` permanece intacta.
- Resend publica un plan Free de 0 USD/mes con 3.000 emails/mes y un límite de 100 al día. No se ha creado cuenta, añadido tarjeta, configurado dominio, generado API key ni enviado correo.
- La API de Resend acepta `Idempotency-Key`; la documentación indica que una repetición con la misma clave durante 24 horas devuelve la respuesta original para evitar duplicados.
- Diseño obligatorio para AUTONOMIQ: credencial solo en secreto de Edge Function; mensajes transaccionales vinculados a una solicitud; borrador revisable; aprobación explícita por usuario autorizado antes de enviar; destinatario tomado del registro de cliente y nunca arbitrario desde el navegador; límite de envíos, logs, errores y reintentos controlados; no campañas ni marketing sin consentimiento y autorización separados.
- La primera implementación se desarrollará y probará en código y AUTONOMIQ-TEST sin credenciales reales ni envíos externos. La activación de Resend, verificación de dominio, incorporación de secretos y cualquier envío real quedan pendientes de autorización expresa.


## 30. Resend — CI de base y auditoría del esquema — 2026-12-21

- Rama activa comprobada: `feature/resend-integration`. La cabecera de este documento se actualiza para reflejarla; `main` y producción permanecen intactas.
- CI run #160, ID `50704358519`, commit `3949b151c12ced5404990fab36a250d0ec29badf`: `static-checks=success` y `deployed-test-smoke=success`.
- En `static-checks`: tests unitarios Deno (incluidos los seis casos de Resend), `deno check`, validaciones HTML/JavaScript, AI Manager y Playwright terminaron correctamente. La suite de navegador completó 10 pruebas.
- En `deployed-test-smoke`: smoke de Edge Function y persistencia live de preferencias en AUTONOMIQ-TEST pasaron. Gemini E2E se omitió deliberadamente.
- Auditoría del esquema actual: `companies.owner_id` identifica al propietario; `customers` contiene `company_id` y `email`; `service_requests` relaciona cliente y empresa mediante FK compuesta. RLS actual limita clientes y solicitudes a propietarios de empresa. No existe aún tabla de borradores/outbox de correo ni función Edge Function de envío.
- Adaptador `supabase/functions/_shared/resend.ts` y sus pruebas están presentes, pero el adaptador todavía no está conectado a una Edge Function ni a una cola persistente. No hay envío real ni credencial Resend configurada.
- Siguiente trabajo: diseñar una migración aditiva para borradores/outbox y auditoría, con aprobación explícita, destinatario derivado del cliente en base de datos, control atómico de duplicados y permisos de propietario. Después implementar la Edge Function y pruebas mock. Aplicar/desplegar solo en AUTONOMIQ-TEST y no realizar envíos externos sin autorización expresa.
- No se ha modificado Supabase en esta fase, no se ha aplicado ninguna migración nueva, no se ha tocado producción, no se ha hecho merge y no se ha activado facturación.


## 31. Resend — outbox y Edge Function inicial — 2026-12-21

- Migración nueva `supabase/migrations/202612210001_email_outbox.sql`: tabla `email_outbox` con relación tenant-scoped a empresa/solicitud/cliente, contenido de borrador, estado, autor, aprobador, marca temporal, ID del proveedor, error y contador de intentos. El destinatario no se almacena en la outbox: se resuelve desde el email del cliente vinculado.
- La migración activa RLS, permite al propietario consultar sus borradores y crear únicamente borradores propios ligados a una solicitud y cliente de su empresa. No concede UPDATE/DELETE directo a usuarios autenticados.
- Añade RPCs `approve_and_claim_email` y `finalize_email_send`, con comprobación de `auth.uid()` y propiedad de empresa. La primera reclama atómicamente un borrador y registra aprobación explícita; la segunda finaliza el estado. Se rechaza reclamar si el cliente no tiene email válido.
- Nueva Edge Function `supabase/functions/autonomiq-email/index.ts`: requiere sesión Supabase; permite crear borradores ligados a solicitudes visibles por RLS; la acción `send` requiere ID del borrador y pasa por la RPC de aprobación/claim. El destinatario se deriva de la base de datos. El secreto y remitente se leen solo del entorno servidor (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). No hay valores reales configurados ni envíos efectuados.
- Workflow actualizado para ejecutar `deno check` sobre `autonomiq-ai` y `autonomiq-email`.
- Commits de implementación: `eba0dcaf` (outbox), `0b824367` (RPCs), `c2727364` (validación email previo al claim), `0ce62760` (Edge Function), `c99d7b50` (type-check CI).
- CI de estos commits está en curso/cola en el momento de esta anotación; no declarar validada la nueva función hasta comprobar el run correspondiente.
- **No aplicar todavía la migración ni desplegar la función.** Falta validar SQL/RPC con pruebas en AUTONOMIQ-TEST, ampliar tests de función (incluyendo auth, draft, aprobación, errores de proveedor y no duplicación), revisar la política de reintentos y probar el flujo con Resend mock. No crear cuenta ni enviar correo real sin autorización.
- No se ha tocado producción, no se ha hecho merge y no se ha activado facturación.


## 32. CI del endpoint Resend — resultado — 2026-12-21

- CI run #161? GitHub run ID `50705275763`, commit `c99d7b50c66988629876642136777cfe364133ce`: conclusión global `success`.
- `static-checks=success`: pruebas Deno (incluido adaptador Resend), `deno check` de `autonomiq-ai` y `autonomiq-email`, checks HTML/JS y 10 pruebas Playwright completadas correctamente.
- `deployed-test-smoke=success`: smoke de Edge Function y persistencia de preferencias en AUTONOMIQ-TEST completados correctamente. Gemini E2E omitido deliberadamente.
- Esta CI valida los tests y tipos de código, pero no aplica la migración `email_outbox`, no prueba las RPCs contra la base de datos real y no ejecuta envíos externos. Estas verificaciones siguen pendientes antes de desplegar/activar el endpoint.


## 33. Auditoría previa de migración y reintentos Resend — 2026-12-21

- Revisados `202612210001_email_outbox.sql`, `autonomiq-email/index.ts`, `_shared/security.ts`, `_shared/resend_test.ts`, workflow y esquema base `202612200002_test_environment_baseline.sql`.
- Confirmado en el esquema base: `customers(id, company_id)` tiene clave única compuesta y `service_requests_customer_company_fkey` relaciona solicitud/cliente/empresa. La relación PostgREST usada por el endpoint coincide con ese nombre.
- Confirmado que la migración Resend no está aplicada por ninguna acción de este bloque; no se ha ejecutado SQL ni desplegado `autonomiq-email`.
- Hallazgo funcional: `approve_and_claim_email` solo reclama filas en estado `draft`; cualquier fallo se finaliza como `failed`. Por tanto, aunque `attempt_count` permite hasta 3, no existe RPC/flujo que permita reintentar un envío fallido. El segundo y tercer intento no son alcanzables.
- Hallazgo de pruebas: CI valida tipos y pruebas del adaptador Resend, pero todavía no prueba las RPCs ni el comportamiento de `autonomiq-email` con sesión, RLS, fallos y reintentos contra AUTONOMIQ-TEST.
- Antes de aplicar la migración se diseñará un reintento explícito y seguro que mantenga aprobación humana, respete la ventana de idempotencia del proveedor y evite duplicados ante respuestas de red ambiguas. No se implementarán reintentos automáticos a ciegas.
- No hay cuenta/clave Resend configurada ni se han enviado correos. Producción y facturación siguen intactas.


## 34. Resend — clasificación segura de resultados inciertos — 2026-12-21

- El adaptador `_shared/resend.ts` distingue ahora `rejected` (fallo local de validación, configuración ausente o rechazo HTTP 4xx/429) de `uncertain` (error de red/timeout, respuesta ilegible, respuesta 5xx o respuesta 2xx sin ID válido).
- La migración aún no aplicada amplía los estados de outbox con `needs_review`. La RPC `finalize_email_send` acepta `p_outcome` y registra los resultados inciertos como revisión necesaria, en lugar de presentarlos como fallo confirmado.
- La Edge Function transmite esa clasificación a la RPC. No hay reenvío automático: una entrega incierta debe investigarse y resolverse manualmente antes de cualquier nuevo intento.
- Se han ampliado las pruebas unitarias del adaptador para comprobar 4xx/429 como rechazo definitivo y red/5xx/respuestas malformadas como resultado incierto.
- Commits de este bloque: `faecb2c9` (clasificación en adaptador), `7c417ef7` (tests), `ed41ab59` (estado/RPC de migración), `94805d32` (Edge Function).
- Pendiente de CI: ejecutar y revisar tests Deno y `deno check`. Pendiente de revisión SQL: validar la firma nueva de RPC y la restricción de estados antes de aplicar en AUTONOMIQ-TEST.
- No se ha aplicado la migración, no se ha desplegado la función, no se ha configurado Resend ni se han enviado correos. Producción y facturación siguen intactas.


## 35. Resend: endurecimiento de la finalización de envíos (21-12-2026)

- En la revisión previa a aplicar la migración se detectó que un usuario autenticado podía invocar directamente `finalize_email_send` y falsificar el estado `sent` sin una aceptación real de Resend.
- Se ha cerrado esa vía: la RPC de finalización ahora requiere `service_role`; se revoca su ejecución a `public`, `anon` y `authenticated`.
- La Edge Function obtiene primero el usuario mediante `auth.getUser()`, conserva la aprobación/claim con el JWT del usuario y utiliza el cliente de servicio exclusivamente para finalizar el resultado en servidor, pasando el ID del usuario ya verificado. La RPC vuelve a comprobar que ese actor es propietario de la empresa y quien aprobó el borrador.
- Se evita reclamar/consumir el borrador si faltan `RESEND_API_KEY`, `RESEND_FROM_EMAIL` o `SUPABASE_SERVICE_ROLE_KEY`.- Commits: `cbf802dc90710058a310961cbb6f3c67cb563197` (RPC restringida), `d273a95d1710cc441e30b2fb517857029878aa2c` (Edge Function), `bf412ce8015da04d3c4f8b6ea204096666dc5e4a` (firma exacta del REVOKE).
- CI run #173, ID `50706183169`, commit `bf412ce8015da04d3c4f8b6ea204096666dc5e4a`: `static-checks=success` y `deployed-test-smoke=success`; Deno tests, `deno check`, navegador y smoke live AUTONOMIQ-TEST pasaron. Gemini E2E se omitió deliberadamente. El smoke live no prueba la nueva migración/RPC ni despliega `autonomiq-email`.
- Revisión adicional: la firma de la RPC de finalización y su `REVOKE` coinciden (`uuid, uuid, text, text, text`); la Edge Function la invoca con cliente service-role y actor procedente de la sesión verificada. La migración sigue sin aplicarse, la función no está desplegada y no se ha enviado correo.

## 36. Resend — permisos explícitos de outbox y guardia CI (21-12-2026)
- Se añadieron permisos explícitos de mínimo privilegio a `email_outbox`: se revocan permisos de `public`, `anon` y `authenticated`; luego se concede a `authenticated` únicamente SELECT e INSERT y a `service_role` acceso completo. RLS sigue limitando lectura/creación al propietario de la empresa y a borradores.
- Se añadió al workflow una comprobación contractual que verifica los GRANT/REVOKE de la migración y comprueba que la Edge Function finaliza envíos mediante el cliente administrativo de servidor, no con el cliente autenticado.- Commit migración: `9cf3f8cea43657231a541de2d108164f5247d4b6`. Commit CI: `a671fd28f1555c3c7a055706e38382b99568c815`.
- CI run #175, ID `50706604838`: el guard de privilegios, tests Deno, `deno check`, validaciones HTML/JS y smoke live de AUTONOMIQ-TEST han pasado en la última consulta; `static-checks` seguía ejecutando Playwright. Gemini E2E se omitió deliberadamente.
- La migración no está aplicada, `autonomiq-email` no está desplegada y no se ha enviado correo. Próximo paso: esperar resultado final del CI y, después, ejecutar validación real de migración/RPC exclusivamente en AUTONOMIQ-TEST. Producción y facturación siguen intactas.

## 37. Resend — CI #176 y siguiente validación (21-12-2026)
- CI run #176, ID `50706808838`, commit `83ad855f010f2bb9d1e25c0422cdfc4d0d0bae95`: `static-checks=success` y `deployed-test-smoke=success`.
- Superados: tests unitarios de seguridad Edge Functions, guardia CI del contrato de permisos de outbox, `deno check`, validaciones HTML/JS, Playwright/browser validation y smoke tests live de AUTONOMIQ-TEST (incluida persistencia de idioma).- Gemini E2E se omitió deliberadamente; no hubo envío de correos.
- El commit #176 corrigió el delimitador dollar-quote de `finalize_email_send` en la migración.
- Alcance: CI confirma sintaxis/tipos, tests unitarios y checks de contrato; todavía no valida la ejecución real de la migración/RPC en PostgreSQL ni el flujo autenticado de `autonomiq-email`.
- Siguiente paso: inspección local de rama/configuración y estado remoto, vincular explícitamente Supabase CLI a `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST), revisar dry-run y aplicar migración solo tras confirmar destino. No desplegar ni enviar correo todavía. Producción `avnedfegdiswigsnoyie` queda fuera de alcance.


## 38. AUTONOMIQ-TEST — recuperación de contraseña en rama aislada (2026-12-21)

- Se verificó el repositorio `ikerato/Autonomiq`, la rama base `feature/resend-integration` (219 commits por delante de `main`, 0 por detrás) y el proyecto Supabase de pruebas `agizfwkfguahrkjxedrc`. No se modificó `main`.
- La cuenta de prueba existe y está confirmada en Supabase Auth. La causa inmediata del enlace fallido era la URL de retorno `http://localhost:3000`, que no tiene servidor disponible en el ordenador del usuario; además, la configuración mostrada no contenía Redirect URLs.
- Se creó la rama aislada `feature/auth-recovery-test` desde `feature/resend-integration`. No se ha fusionado ni desplegado.
- `index.html`: añadido botón de solicitud de recuperación mediante `resetPasswordForEmail`, con retorno calculado desde la ruta actual (compatible con GitHub Pages bajo `/Autonomiq/`); formulario de nueva contraseña; validación de coincidencia y longitud mínima de 8 caracteres; actualización con `updateUser`; cierre de sesión después de actualizar; manejo del evento `PASSWORD_RECOVERY`. Se añadieron traducciones EN/ES/FR/IT/DE.
- `tests/auth-recovery.spec.cjs`: nuevas pruebas de navegador con Supabase simulado para comprobar URL de retorno, evento de recuperación, validación de contraseñas y actualización.
- `tests/i18n.spec.cjs`: se añadieron las nuevas claves a la comprobación de cobertura de traducciones.
- `.github/workflows/autonomiq-checks.yml`: se añadió la rama aislada al disparador de comprobaciones estáticas y el nuevo test Playwright. El job de smoke live no se ejecuta en esta rama.
- Commits del bloque: `83ede4f2` (flujo UI), `2cf62b8d` (cobertura i18n), `73607d6b` (tests), `e02111cf` (workflow), `595d3ed6` (ruta de test), `bfa871f7` (texto de estado), `7a458b51` (assert de traducción).
- Pendiente: confirmar CI verde; verificar el origen de GitHub Pages antes de cualquier publicación; añadir en Supabase TEST la URL de retorno exacta `https://ikerato.github.io/Autonomiq/` a Redirect URLs; solicitar un nuevo correo y validar el flujo en AUTONOMIQ-TEST. No cambiar Site URL todavía: el flujo usa `redirectTo` explícito. No desplegar, fusionar ni tocar producción.
- No se ha cambiado ninguna configuración de Supabase, no se ha enviado correo desde Resend, no se ha aplicado migración Resend ni se ha activado facturación.


### Resultado CI recuperación de contraseña (2026-12-21, actualización)

- GitHub Actions run `50782094304` (run #180), commit `7a458b51af2fc25df11a694ec96c742f79ad49e8`: job `static-checks` completado con resultado `success`.
- Pasos completados correctamente: pruebas de seguridad Edge Functions, contrato de privilegios de migración Resend, comprobación de tipos Deno, estructura HTML, sintaxis JavaScript, integración AI Manager, instalación Playwright/Chromium, servidor local de pruebas y validación de navegador.
- El job `deployed-test-smoke` quedó `skipped` deliberadamente; no se ha probado Supabase TEST en vivo ni se ha desplegado GitHub Pages.
- El cambio de recuperación queda validado por las comprobaciones automatizadas de CI, pero el acceso real del usuario sigue pendiente. La aplicación publicada no contiene todavía estos cambios hasta que se autorice y realice un despliegue.
- Próximo paso: verificar la configuración de Pages y publicar/validar el cambio únicamente en el entorno acordado; añadir `https://ikerato.github.io/Autonomiq/` a Redirect URLs de AUTONOMIQ-TEST; enviar nuevo enlace de recuperación y comprobar que el usuario puede establecer contraseña e iniciar sesión. Mantener `Site URL` sin cambios por ahora y no tocar producción.


## 39. Vista previa aislada de recuperación de contraseña (21-12-2026)

- Se creó el repositorio público independiente `ikerato/Autonomiq-preview` para preparar una vista previa sin alterar el repositorio principal.
- Se confirmó que el repositorio estaba vacío y que la integración GitHub disponía de permisos de escritura tras la autorización del usuario.
- Se copiaron desde `feature/auth-recovery-test` los archivos `index.html`, `tests/auth-recovery.spec.cjs`, `tests/i18n.spec.cjs`, `tests/ai-manager.spec.cjs`, `tests/request-validation.spec.cjs` y `tests/edge-function-contract.spec.cjs`.
- Se añadió `README.md` con límites de seguridad: vista previa estática; no despliegue de migraciones ni Edge Functions; no secretos; frontend dirigido a AUTONOMIQ-TEST; no usar datos reales.
- No se copiaron workflows del repositorio principal ni configuración CLI de Supabase. No se desplegó nada a Supabase.
- Commits iniciales del repositorio preview: `84fbaae` (index), `6ad72a3` (auth recovery test), `ac6a727` (i18n test), `7f97587` (AI Manager test), `0b071c8` (request validation), `7a4ce5a` (edge contract test), `3412134` (README).
- Estado de validación: creación y escritura de archivos confirmadas por GitHub; todavía no se ha habilitado GitHub Pages ni verificado la web publicada en navegador.
- Siguiente paso: habilitar Pages únicamente en `Autonomiq-preview`, usando `main` y `/(root)`; después comprobar que la URL de preview carga y revisar que el frontend apunta exclusivamente al proyecto AUTONOMIQ-TEST.


### Actualización: vista previa publicada y acceso comprobado (21-12-2026)

- El usuario confirmó que GitHub Actions `pages build and deployment` del repositorio `ikerato/Autonomiq-preview`, commit `3412134`, terminó con `Success` en los jobs `build`, `report-build-status` y `deploy`. GitHub mostró un aviso de obsolescencia de Node.js 20 que no bloqueó el despliegue.
- Se confirmó visualmente que `https://ikerato.github.io/Autonomiq-preview/` carga la pantalla de acceso y muestra el botón `Forgot your password?`.
- El usuario confirmó que pudo iniciar sesión y que ve el Dashboard/servicios y el contenido de la aplicación. Esto valida el acceso normal en la vista previa; no valida todavía el flujo de recuperación de contraseña.
- La vista previa se preparó apuntando al proyecto AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. El usuario confirmó haber añadido la URL `https://ikerato.github.io/Autonomiq-preview/` a Redirect URLs en Authentication → URL Configuration del proyecto TEST. No se modificó Site URL.
- No se ha solicitado un correo de recuperación, no se ha cambiado contraseña y no se ha validado el evento `PASSWORD_RECOVERY` contra Supabase real. El usuario ya accedió con su contraseña actual; no debe pulsar `Forgot your password?` salvo que quiera probar expresamente ese flujo.
- No se ha modificado ni desplegado `main` del repositorio principal, no se han aplicado migraciones ni desplegado Edge Functions, no se ha tocado producción ni se han activado servicios de pago.
- Siguiente paso: mantener la sesión de vista previa y realizar una comprobación funcional segura de módulos con datos exclusivamente de TEST. La recuperación de contraseña queda como prueba pendiente separada; Resend sigue sin envío real validado.


### Actualización: revisión visual de módulos e idioma (21-12-2026)

- El usuario confirma que en la vista previa publicada puede ver el contenido de los módulos de AUTONOMIQ y que desde Settings puede cambiar el idioma.
- Esto confirma disponibilidad visual/navegación percibida por el usuario y el control de idioma en la vista previa. No equivale todavía a validar operaciones CRUD, persistencia, permisos RLS, automatizaciones, llamadas reales a IA ni integraciones externas.
- No se solicitaron correos de recuperación ni se cambió la contraseña.
- Siguiente paso: ejecutar pruebas funcionales controladas exclusivamente con datos de AUTONOMIQ-TEST, módulo por módulo, empezando por Customers y Requests; registrar resultados observados sin afirmar funcionamiento de operaciones no probadas.


### Actualización: revisión visual de módulos y selector de idioma (21-12-2026)

- El usuario confirma que en la vista previa `https://ikerato.github.io/Autonomiq-preview/` puede ver el contenido de los módulos y que desde Settings puede cambiar el idioma.
- Esto confirma visualización y disponibilidad del selector de idioma en la vista previa. No equivale todavía a una prueba exhaustiva de operaciones CRUD, persistencia, permisos RLS, automatizaciones, llamadas IA ni integraciones externas.
- Mantener como entorno de prueba AUTONOMIQ-TEST; evitar datos reales y operaciones que envíen comunicaciones o impliquen pagos.
- Próxima validación recomendada: comprobar que al cambiar ES/EN se traducen también los textos de Dashboard, Customers, Requests, AI Manager y Settings, y que la preferencia se mantiene tras recargar; después probar una operación inocua de lectura/creación con datos QA existentes, sin duplicar registros ni enviar comunicaciones.


### Actualización: i18n comprobado manualmente en vista previa (21-12-2026)

- El usuario confirma que al cambiar el idioma a inglés desde Settings se traducen los módulos principales y que, tras recargar la página, la aplicación conserva el inglés.
- Se considera validado manualmente el cambio de idioma y su persistencia en la vista previa `Autonomiq-preview`, con el alcance visual observado por el usuario.
- Esto no sustituye pruebas automatizadas exhaustivas de todas las cadenas ni valida operaciones backend.
- Siguiente bloque: inspeccionar el código y los tests existentes de Customers/Requests para seleccionar una prueba funcional inocua sobre datos QA en AUTONOMIQ-TEST, evitando duplicados, envíos externos o cambios en producción.


### Revisión de código previa a pruebas Customers/Requests (21-12-2026)

- Inspeccionados `index.html`, `tests/request-validation.spec.cjs`, `tests/edge-function-contract.spec.cjs` y la lógica de perfiles/listado.
- Customers: el módulo carga clientes filtrando por `currentCompany.id`; permite abrir perfil, consultar solicitudes/citas y editar nombre/email/teléfono. La eliminación comprueba antes si existen solicitudes y pide confirmación.
- Requests: el formulario `leadForm` no crea una solicitud aislada: primero inserta un registro en `customers`, después inserta en `service_requests` y, tras guardar, invoca `supabase.functions.invoke('autonomiq-ai')` para analizarla.
- Riesgo identificado: si se crea el cliente y falla la inserción de la solicitud, puede quedar un cliente sin solicitud. Además, una prueba de alta dispara una llamada real a la Edge Function de IA y puede consumir cuota de Gemini. No se debe usar el formulario para una prueba inocua sin tener presente ese efecto.
- El test Playwright existente `tests/request-validation.spec.cjs` solo valida atributos HTML y longitud de descripción; no prueba persistencia Supabase ni RLS. El contrato de Edge Function es una prueba estática, no una prueba funcional de IA.
- No se han creado, editado ni eliminado registros; no se ha invocado Gemini; no se ha enviado ninguna comunicación ni tocado producción.
- Siguiente paso seguro: iniciar con lectura de Customers/Requests y apertura del perfil de un registro QA ya existente. Para probar escritura, reutilizar un registro QA identificable y reversible o pedir autorización específica antes de crear una solicitud que active Gemini.


### Validación manual de idioma del contenido de solicitudes (21-12-2026)

- En la vista previa de AUTONOMIQ-TEST, el usuario confirmó que puede abrir el perfil de un cliente desde Customers.
- El usuario confirmó que, con la interfaz configurada en español, el texto original de una solicitud escrita en inglés permanece en inglés.
- El usuario también confirmó que esa solicitud muestra el resumen de IA y la respuesta sugerida en inglés mientras la interfaz continúa en español.
- Resultado observado: la separación entre idioma de interfaz y contenido de una solicitud se comporta correctamente en el caso comprobado. La IA produjo/mostró el contenido en el idioma del cliente en ese ejemplo.
- Alcance: comprobación manual de un caso existente en la vista previa; no demuestra todavía comportamiento para todos los idiomas, solicitudes nuevas, detección de idiomas mixtos ni todos los componentes de la aplicación.
- No se crearon ni editaron registros, no se invocó IA durante esta comprobación, no se enviaron comunicaciones, no se aplicaron cambios en Supabase y no se tocó producción.
- Siguiente paso: continuar la prueba de lectura de Requests (listado y apertura de detalle) con registros QA existentes, sin crear, editar ni eliminar datos. Después, revisar cobertura automatizada de i18n/contenido antes de cerrar por completo el bloque de internacionalización.


### Revisión de apertura del detalle de Requests (21-12-2026)

- El usuario comprobó que hacer clic en el cliente o servicio de una fila de Requests no abre ninguna vista. Se inspeccionó index.html en la rama feature/auth-recovery-test.
- Hallazgo confirmado en código: la tabla #leads construida por loadLeads() crea filas y celdas de texto, pero no asigna un evento de clic ni una acción de apertura de detalle a la fila o a las celdas. Por tanto, no existe actualmente una navegación implementada desde el listado al detalle de una solicitud.
- La columna de estado sí contiene un selector que actualiza el estado en Supabase al cambiarlo; los botones de análisis ejecutan la Edge Function autonomiq-ai. No deben usarse como sustituto de la apertura de detalle durante las pruebas de lectura.
- El usuario no modificó solicitudes ni invocó IA durante esta comprobación.
- Mejora pendiente: diseñar e implementar una vista/panel de detalle de solicitud que muestre, como mínimo, descripción original, cliente, servicio, estado, prioridad, resumen IA y respuesta sugerida. Debe conservar el aislamiento por company_id, escapar el contenido mostrado y no disparar análisis ni comunicaciones al abrir.
- Siguiente paso: revisar el resto de la lógica de Requests y los tests existentes para diseñar la implementación mínima y sus pruebas, antes de modificar código. Mantener el cambio en feature/auth-recovery-test y la preview TEST; no fusionar ni desplegar a producción.


### Implementación inicial de detalle de Requests (21-12-2026)

- En la rama aislada `feature/auth-recovery-test` se implementó un panel de lectura de detalle para cada solicitud del listado Requests, con botón `View details` / traducciones en ES, EN, FR, IT y DE.
- El panel recupera la solicitud mediante consulta a `service_requests` filtrada por `id` y `company_id`; después recupera el contacto relacionado desde `customers`, también filtrado por `id` y `company_id`.
- Campos mostrados: descripción original, cliente, email, teléfono, servicio, estado, prioridad, resumen IA y respuesta sugerida.
- El contenido de la base de datos se asigna con `textContent`; no se interpreta como HTML. Abrir/cerrar el panel no invoca Gemini, no actualiza estados, no edita respuestas ni envía comunicaciones.
- Archivos modificados: `index.html` (panel, consultas de lectura, acción de apertura y traducciones) y `tests/ai-manager.spec.cjs` (mock de consultas de detalle y prueba de apertura, datos del cliente, ausencia de invocaciones IA/actualizaciones adicionales y renderizado literal de contenido HTML-like).
- Commits de implementación y test: `29d08b345c651f81d97b8c420bbc4009d000b096`, `d39fe71d4025d3d859173b345cc3367fb1bc49ad`, `bb677c2c5fc23654f9979be9e95a929df332f673`, `e2af2d733d0de5dbf28880b19e48e6e9d9a38770`.
- CI asociado al último commit: run #184, ID `50786835047`; al registrar esta nota el job `static-checks` estaba en cola y `deployed-test-smoke` estaba omitido deliberadamente por la condición de la rama. Resultado de pruebas aún pendiente; no declarar validado hasta consultar el resultado final.
- No se ha publicado el cambio en `Autonomiq-preview`, no se ha fusionado la rama, no se han aplicado migraciones ni desplegado funciones, no se han modificado datos reales de Supabase y no se ha tocado producción.
- Próximo paso: revisar el resultado final de CI #184. Si pasa, decidir si copiar la versión validada a la preview aislada para que el usuario compruebe visualmente la ficha con datos QA; mantener la rama sin fusionar y producción intacta.


### Resultado de primera prueba de navegador y corrección del mock (21-12-2026)

- CI #184 (`50786835047`) ejecutó las comprobaciones estáticas correctamente, pero falló en el test Playwright de AI Manager/detalle: la descripción no llegaba al panel porque el mock de `maybeSingle` usaba una arrow function y no conservaba el contexto de la consulta (`this.filters`).
- Resultado: 11 pruebas pasaron y 1 falló. El fallo se localizó en el mock de prueba, no se ha demostrado un fallo de la consulta real ni se ha probado aún contra Supabase.
- Corrección aplicada en `tests/ai-manager.spec.cjs`: `maybeSingle` ahora es una función normal para conservar `this` de la consulta.
- Commit de corrección: `22094db4a91db07623066f4b1fc90e1b467b0528`.
- CI #185 (`50786993381`) está ejecutándose; comprobaciones estáticas y contratos previos completados correctamente, instalación de Chromium en curso en la última consulta. Playwright aún no ha emitido resultado.
- No se ha actualizado la vista previa ni se han realizado operaciones en Supabase/producción.
- Siguiente paso: esperar resultado de CI #185. Si pasa, publicar solo en el repo separado `Autonomiq-preview` para prueba visual del usuario; si falla, corregir según logs y repetir.


### Validación Playwright y publicación en preview TEST (21-12-2026)

- CI #185 (`50786993381`) finalizó con éxito: todas las etapas de `static-checks`, incluida la ejecución Playwright de navegador y el test integrado de AI Manager, terminaron en `success`. `deployed-test-smoke` quedó omitido por la condición configurada para esta rama.
- La corrección del mock de `maybeSingle` permitió recuperar los datos de solicitud y cliente durante la prueba. El test también verifica que el contenido HTML-like se presenta como texto literal, sin crear elementos HTML, y que abrir el detalle no incrementa invocaciones IA ni actualizaciones adicionales.
- Se publicó el `index.html` probado desde `feature/auth-recovery-test` en el repositorio separado `ikerato/Autonomiq-preview`, rama `main`. Commit preview: `6b7c8a536ed3d7a31150826770dba53df4655585`.
- Se comprobó que tanto el código origen como el preview apuntan al proyecto Supabase AUTONOMIQ-TEST (`agizfwkfguahrkjxedrc`), no a producción.
- La publicación de código en el repositorio preview está confirmada; el último registro consultado de Pages aún mostraba el despliegue anterior, por lo que queda pendiente confirmar que GitHub Pages haya terminado de publicar el commit nuevo y que el usuario compruebe visualmente la ficha.
- No se ha fusionado la rama feature, no se ha modificado el repositorio principal `main`, no se han aplicado migraciones ni desplegado Edge Functions, no se han enviado comunicaciones ni se ha tocado producción.
- Siguiente paso: comprobar la publicación efectiva de Pages y pedir al usuario que entre en la preview, abra Requests y pulse `Ver detalles` en una solicitud QA.


### Ajuste visual del panel de detalle de Requests (21-12-2026)

- Tras la comprobación visual del usuario, se confirmó que la ficha abría y recuperaba los datos, pero la presentación del elemento `dl` conservaba el margen/indentación predeterminados del navegador y no organizaba bien etiquetas y valores.
- Se mejoró el CSS de `#requestDetailPanel` y `#requestDetailFields`: cuadrícula de dos columnas en escritorio, etiquetas diferenciadas, valores alineados, separadores discretos, ajuste de texto largo y disposición vertical en móvil.
- Commit de código en `feature/auth-recovery-test`: `1b6be588f602f6a382a70b5c80d08fb225e6f06c`.
- Publicado el mismo `index.html` en `ikerato/Autonomiq-preview` rama `main`, commit `082a776eea229b29a5825cf9029c80436afc8dc6`. La actualización de Pages está pendiente de aparecer como nuevo run/propagarse.
- Es un cambio exclusivamente visual; no altera consultas, permisos, datos ni llamadas IA. No se modificó Supabase ni producción.
- Pendiente: comprobar visualmente la nueva distribución en preview. No marcar el diseño como validado hasta recibir confirmación del usuario.


### Corrección adicional de breakpoint responsive del detalle (21-12-2026)

- La captura posterior del usuario mostró que la ficha seguía en disposición vertical. Al revisar el CSS se confirmó que la regla responsive de una columna se activaba en viewports de hasta 600 px; el navegador/zoom del usuario estaba entrando en ese breakpoint.
- Se redujo el breakpoint específico del panel de detalle a 480 px para mantener las dos columnas en pantallas más amplias y conservar la disposición vertical en móviles estrechos.
- Commit código rama feature: `283c9639434608a415641598b260a585c621efb1`.
- Publicado en preview independiente `ikerato/Autonomiq-preview` rama `main`, commit `8d24040007dc3ca41d1d215e55aeb39a6cbd3b70`.
- Pendiente de nueva comprobación visual por el usuario. La regla anterior no resolvió el caso mostrado; no declarar validado el aspecto hasta recibir nueva captura/confirmación.


### Confirmación visual del detalle de Requests (21-12-2026)

- El usuario confirma que, tras reducir el breakpoint responsive específico a 480 px y actualizar la preview, la presentación del panel de detalle ahora está mejor.
- Se considera resuelto el problema visual inicial a nivel de comprobación del usuario, aunque no se afirma una validación exhaustiva en todos los tamaños de pantalla.
- La ficha de detalle sigue siendo de solo lectura: no invoca Gemini, no cambia estados ni envía comunicaciones al abrirse.
- Siguiente paso: continuar la verificación funcional de Requests desde la preview TEST, sin repetir las comprobaciones ya realizadas y evitando acciones que cambien datos o consuman cuota IA.


### Cobertura automatizada de búsqueda y filtros de Requests (21-12-2026)

- Se revisó `loadLeads()`: búsqueda por nombre de cliente, servicio, resumen IA y respuesta sugerida; filtros por estado, prioridad y servicio. Las cuatro operaciones son de lectura y filtran los registros en memoria tras recuperar solicitudes de la empresa actual.
- Se añadió cobertura Playwright en `tests/ai-manager.spec.cjs` para búsqueda por cliente y filtros de estado, prioridad y servicio. La prueba verifica además que estas interacciones no invocan la Edge Function de IA ni generan escrituras adicionales.
- Commit de test: `696864dbd50ddf87f0f5406ee91338daed7755aa`.
- No se modificó el código de producto ni se interactuó con datos reales de Supabase; la prueba usa el mock local del cliente Supabase.
- No apareció una ejecución nueva de GitHub Actions asociada al commit en la consulta de runs/commit. Por tanto, la nueva cobertura está añadida pero todavía no validada por CI; no afirmar que pasó hasta obtener un run exitoso.
- Las acciones de cambio de estado, edición de respuesta y recordatorio de espera modifican `service_requests`; Analyze again invoca `autonomiq-ai`. No se probaron en la instancia real.
- Siguiente paso: obtener ejecución de CI para la nueva prueba. Si pasa, publicar el test/código de producto validado en preview solo si hubo cambios de producto; después realizar comprobación manual de filtros con los registros QA existentes, sin pulsar acciones de escritura o IA.


### CI #186: búsqueda y filtros de Requests superados (21-12-2026)
- Ejecución GitHub Actions `50788159647`, commit `696864dbd50ddf87f0f5406ee91338daed7755aa`: `static-checks` completado con `success`.
- Pasaron tests de seguridad Edge Functions, contrato de privilegios Resend, tipado, estructura HTML, sintaxis JS, puntos de integración AI Manager, instalación Chromium, servidor local y validación Playwright de navegador.
- La nueva prueba cubre búsqueda por cliente y filtros de estado, prioridad y servicio; verifica que no se producen invocaciones IA ni escrituras adicionales.- `deployed-test-smoke` quedó `skipped` intencionadamente en esta rama; no se ejecutó prueba contra Supabase desplegado.
- No se modificaron datos de Supabase ni el frontend de producto en este bloque; solo se añadieron tests y documentación.
- Siguiente paso: revisar las acciones de Requests que escriben datos (cambio de estado, edición de respuesta y Waiting for customer) mediante pruebas Playwright con mocks, sin modificar registros reales. `Analyze again` seguirá excluido de las pruebas manuales porque invoca Gemini y puede consumir cuota.
### Confirmación manual de búsqueda y filtros de Requests (21-12-2026)

- El usuario confirma que ha probado en la vista previa la búsqueda y los filtros de Requests y que funcionan correctamente.
- Con esta confirmación queda cerrada la comprobación manual de la búsqueda y los filtros por estado, prioridad y servicio, junto con la cobertura automatizada ya superada en CI #186.- Alcance: confirmación manual del usuario en la preview conectada a AUTONOMIQ-TEST. No implica que se hayan probado las acciones que escriben en Supabase ni el análisis IA.
- No se han cambiado estados, editado respuestas, activado recordatorios, ejecutado `Analyze again`, enviado comunicaciones ni tocado producción durante esta comprobación.
- Siguiente paso: revisar las acciones de Requests que escriben datos (cambio de estado, edición de respuesta y Waiting for customer) mediante pruebas Playwright con mocks, sin modificar registros reales. `Analyze again` seguirá excluido de las pruebas manuales porque invoca Gemini y puede consumir cuota.

### Cobertura automatizada de acciones de escritura en Requests (21-12-2026)

- Se amplió `tests/ai-manager.spec.cjs` para probar con un mock local de Supabase tres acciones de Requests: cambio de estado, edición de `ai_reply` mediante el diálogo del navegador y activación de `waiting_for_customer`.- Las aserciones verifican el contenido de cada actualización, el identificador de solicitud, el filtro `company_id` y la actualización del estado en memoria. También verifican que estas acciones no invocan la Edge Function de Gemini.
- Commit: `287b635f0c5f0bd86dfb5958f0e806373ff5e72a`.
- CI run #189, ID `50788960814`: `success`. Job `static-checks` completado, incluidas instalación de Chromium y ejecución de validación Playwright/navegador; `deployed-test-smoke` quedó `skipped` deliberadamente porque esta rama no ejecuta pruebas live. Las nuevas pruebas simuladas quedan superadas.
- No se modificó `index.html`, no se modificaron datos de AUTONOMIQ-TEST ni producción, no se envió ninguna comunicación y no se invocó Gemini.- Siguiente paso: consultar el resultado de CI #189. Si falla, corregir según el log y repetir; si pasa, registrar el resultado y cerrar esta comprobación simulada antes de preparar la validación segura de Resend en AUTONOMIQ-TEST.


- Cierre de bloque: CI #189 finalizó correctamente. Las tres acciones de escritura de Requests quedan cubiertas por pruebas Playwright con mocks, sin escrituras reales ni llamadas a Gemini.


### Inicio de revisión de seguridad de Resend (21-12-2026)

- Confirmado CI #189: run `50788960814`, conclusión `success`; `static-checks` y la ejecución Playwright de navegador completadas correctamente. `deployed-test-smoke` quedó `skipped`; no se ha probado contra Supabase desplegado.
- Revisados `supabase/migrations/202612210001_email_outbox.sql`, `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/resend.ts`, sus tests y el baseline TEST.
- La migración referencia correctamente la clave única compuesta `customers(id, company_id)` y la FK compuesta de `service_requests` existente en el baseline TEST. La tabla `email_outbox` activa RLS, permite a usuarios autenticados solo SELECT/INSERT con política de propietario y reserva las transiciones de estado a RPCs; `finalize_email_send` está concedida solo a `service_role`.
- La Edge Function autentica la sesión con `auth.getUser()`; el destinatario se obtiene del cliente vinculado, no del body; el claim es atómico y usa clave de idempotencia; los errores del proveedor no filtran el cuerpo de respuesta. Los tests unitarios del helper Resend cubren configuración ausente, payload inválido, idempotencia, rate limit, errores de red y respuestas malformadas.
- Pendientes de resolver antes de cualquier envío real: (1) no se ha comprobado una señal explícita de consentimiento/preferencia o base de contacto para el cliente; el claim debe impedir envíos cuando no exista autorización aplicable, según el uso transaccional/comercial previsto; (2) no se ha comprobado configuración de `APP_ALLOWED_ORIGINS` para la preview; el valor por defecto solo permite localhost; (3) la ruta de envío aún no se ha probado ni debe activarse hasta validar migración/RPC y la configuración TEST; (4) falta verificar la integración de interfaz y el flujo de aprobación explícita por el usuario antes del envío.
- No se aplicó la migración, no se desplegó `autonomiq-email`, no se configuraron secretos, no se envió ningún correo y no se tocó producción.
- Siguiente paso: completar revisión de consentimiento, aprobación y CORS; añadir tests de contrato para los casos negativos y comprobar que la UI solo crea borradores/requiere aprobación explícita. Después preparar una aplicación manual de la migración únicamente en AUTONOMIQ-TEST y una prueba de borrador sin envío. No pedir ni copiar claves secretas en el chat.


### Refuerzo preventivo de Resend: CORS, aprobación y alcance de comunicación (21-12-2026)

- En `supabase/functions/_shared/security.ts` se añadió `parseRequiredAllowedOrigins`, que no hereda el fallback localhost. La Edge Function `autonomiq-email` ahora exige la lista explícita `APP_ALLOWED_ORIGINS` para conceder CORS; el origen de GitHub Pages es `https://ikerato.github.io` (sin ruta).
- Se cambió la acción de entrega de `send` a `approve_and_send` para hacer explícito que la llamada autoriza el envío. El endpoint sigue exigiendo sesión autenticada y el RPC registra `approved_by/approved_at`. La interfaz todavía no está conectada a esta acción; antes de habilitar envíos deberá mostrar destinatario, asunto y contenido y pedir confirmación explícita.
- Se limitó el alcance de la outbox mediante `purpose = 'service_request_reply'`, fijado por el servidor y restringido también en la RPC SQL. La integración no admite campañas ni marketing. Esto reduce el alcance a respuestas a solicitudes entrantes; no constituye por sí solo una determinación jurídica de la base legal, que deberá revisarse antes de activar envíos.
- Añadido test Deno para configuración CORS de email sin fallback y origen exacto. Actualizado el contrato de CI para exigir el scope de respuesta a solicitud, el origen CORS explícito y la acción `approve_and_send`.
- Archivos modificados: `supabase/functions/_shared/security.ts`, `supabase/functions/_shared/security_test.ts`, `supabase/functions/autonomiq-email/index.ts`, `supabase/migrations/202612210001_email_outbox.sql`, `.github/workflows/autonomiq-checks.yml`.
- Commits: `675d195ce17e91431e6feca9531c0611a4c96bb1`, `5dab1a9b29b9312ce15fc0609b236416794b4c9e`, `d5bbcf64302a46ec418781c9cb6d1a6c7cc02e00`, `f67ed95eac56d61b1f326c178c47608161587a4b`, `645ddf19e2e1a17be48f0da4dfe61ffc1ef4eba3`, `df450c9cc6e81cf410877e7319b24fc2bcc81cd9`.
- CI #194, run `50789530302`, commit `645ddf19e2e1a17be48f0da4dfe61ffc1ef4eba3`: en cola en la última consulta. Los runs #190–#193 se dispararon por commits intermedios; usar el run #194 para verificar el conjunto final.
- No se aplicó migración, no se desplegó Edge Function, no se configuró ningún secreto, no se creó borrador real ni se envió correo. Producción no fue tocada.
- Siguiente paso: comprobar CI #194. Si pasa, hacer una revisión SQL adicional (incluida la seguridad del RPC y sus privilegios), preparar instrucciones de aplicación manual exclusivamente en AUTONOMIQ-TEST y comprobar la creación de borradores sin llamar al proveedor. No habilitar envío real todavía.


- Incidencia CI #194: el test CORS falló porque la aserción esperaba por error una URL con ruta, mientras que el navegador envía el origen únicamente como esquema + host. Los logs identificaron el error exacto (`preview origin mismatch`); 19 tests pasaron y 1 falló.
- Corrección aplicada en `supabase/functions/_shared/security_test.ts`: ahora la aserción compara con el origen real `https://ikerato.github.io`. Commit `e0e1d37e9227af52ce5ceb022f6844f8dba54f9f`.
- CI #196, run `50789629299`, corresponde al commit corregido y estaba en ejecución en la última consulta. No declarar el bloque validado hasta su conclusión.


### CI #196 y segunda revisión SQL de Resend (21-12-2026)

- CI #196, run `50789629299`, commit `e0e1d37e9227af52ce5ceb022f6844f8dba54f9f`: `success`. Pasaron tests Deno de seguridad/Resend/Gemini, contrato SQL de privilegios y alcance, type-check de Edge Function, comprobaciones HTML/JS y Playwright de navegador. `deployed-test-smoke` quedó `skipped`; no se ejecutó contra Supabase desplegado.
- Revisión SQL adicional: `approve_and_claim_email(uuid)` es `SECURITY DEFINER`, exige `auth.uid()`, cambia atómicamente solo filas `draft`, comprueba que la empresa pertenece al usuario autenticado, valida email vinculado y limita a tres intentos. El destinatario se obtiene de `customers`, no de parámetros del navegador.
- `finalize_email_send` exige actor, outcome permitido y provider ID para `sent`; actualiza solo registros `sending` cuyo aprobador/propietario coincide con el actor. Su ejecución se revoca a `public/anon/authenticated` y se concede a `service_role`.
- La política de inserción de borradores exige empresa propietaria, solicitud y cliente enlazados, creador autenticado y estado inicial `draft`; los usuarios autenticados no tienen permiso directo de UPDATE/DELETE en la outbox. RLS está habilitada.
- Riesgo residual/decisión: la aprobación queda registrada en el momento de llamar a `approve_and_send`; por tanto, la interfaz futura debe mostrar destinatario, asunto y cuerpo exactos y pedir confirmación antes de invocar esa acción. No existe aún esa interfaz ni se ha activado el endpoint en Supabase.
- El alcance se limita a respuesta a una solicitud iniciada por el cliente (`service_request_reply`); no se permitirá marketing/campañas en esta integración. La empresa debe mantener el contenido estrictamente relacionado con la solicitud y respetar las preferencias/oposiciones del contacto. No se ha añadido una tabla/flag genérico de consentimiento porque no debe confundirse la respuesta solicitada con consentimiento de marketing.
- No se ha aplicado migración, desplegado Edge Function, configurado secretos, creado borrador en Supabase, contactado Resend ni enviado correo. Producción sigue intacta.
- Siguiente paso seguro: preparar una guía para que el usuario aplique manualmente la migración solo en AUTONOMIQ-TEST; después desplegar únicamente en TEST y probar `action=draft` con un registro QA existente. No ejecutar `approve_and_send`, no configurar Resend ni enviar correo sin autorización explícita posterior.

### Aplicación y verificación de migración Resend en AUTONOMIQ-TEST (21-12-2026)

- El usuario ejecutó manualmente el contenido completo de `supabase/migrations/202612210001_email_outbox.sql` desde el SQL Editor del proyecto AUTONOMIQ-TEST.
- Supabase devolvió `Success. No rows returned`.
- Verificación posterior de catálogo mediante `to_regclass('public.email_outbox')`, `to_regprocedure('public.approve_and_claim_email(uuid)')` y `to_regprocedure('public.finalize_email_send(uuid,uuid,text,text,text)')`: los tres objetos aparecen presentes con las firmas esperadas.
- Esta es una verificación real de existencia de tabla y funciones en AUTONOMIQ-TEST; no prueba todavía RLS mediante sesiones de usuario, comportamiento de las RPC, ni el envío de correo.
- No se desplegó `autonomiq-email`, no se configuraron secretos ni `APP_ALLOWED_ORIGINS`, no se creó ningún borrador real, no se llamó a Resend, no se envió correo y no se tocó producción.
- Rama documental: `feature/auth-recovery-test`. No se ha hecho merge ni despliegue.
- Siguiente paso: verificar permisos efectivos/RLS y desplegar la Edge Function únicamente en AUTONOMIQ-TEST cuando el procedimiento y las credenciales de TEST estén preparados; después probar solo `action=draft` con un registro QA. Mantener bloqueado `approve_and_send` y cualquier envío real hasta disponer de una pantalla de revisión y autorización explícita.

### Verificación de permisos y políticas RLS de Resend en AUTONOMIQ-TEST (21-12-2026)

- Consulta de `information_schema.role_table_grants` y `information_schema.routine_privileges`: `authenticated` dispone únicamente de SELECT/INSERT en `email_outbox` y EXECUTE en `approve_and_claim_email`; no dispone de UPDATE/DELETE ni EXECUTE en `finalize_email_send`. `service_role` dispone de EXECUTE en `finalize_email_send` y privilegios de tabla necesarios para la función de servidor.
- Consulta de `pg_proc`: ambas RPC tienen `SECURITY DEFINER=true` y `search_path=public`.
- Consulta de `pg_policies`: existen exactamente las políticas esperadas para `authenticated`: INSERT con comprobación de borrador no aprobado, creador autenticado y relación de propiedad empresa/solicitud/cliente; SELECT limitado a empresas cuyo `owner_id=auth.uid()`.
- Estas verificaciones de catálogo confirman la configuración declarada de grants, funciones y RLS en AUTONOMIQ-TEST. No sustituyen todavía una prueba de comportamiento con sesiones reales de distintos usuarios.
- No se ha desplegado la Edge Function, configurado Resend ni secretos, creado borradores reales ni enviado correos. Producción no se ha tocado.
- Siguiente paso: revisar el código y los requisitos de despliegue de `autonomiq-email` en la rama `feature/auth-recovery-test`; preparar despliegue únicamente en AUTONOMIQ-TEST y probar la acción `draft`, sin habilitar `approve_and_send`.

### Configuración CORS de autonomiq-email en AUTONOMIQ-TEST (21-12-2026)

- El usuario confirma que ha añadido el secreto personalizado `APP_ALLOWED_ORIGINS` con valor `https://ikerato.github.io` en Edge Functions → Secrets del proyecto AUTONOMIQ-TEST.
- Pendiente de comprobación visual de que el nombre aparece guardado; no se ha compartido ni solicitado ningún valor sensible.
- No se han añadido `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`.
- La función sigue con el despliegue existente (aprox. 10 horas de antigüedad según la pantalla Overview); no se ha pulsado Deploy updates.
- No se ha invocado la función ni enviado correo.
- Antes de desplegar: confirmar APP_ALLOWED_ORIGINS visible, revisar configuración de verificación JWT (actualmente ON en pantalla) y compatibilidad del código con secretos legacy disponibles. El código de la rama usa SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY, ambos visibles como secretos predeterminados deprecated en Supabase; no asumir que es seguro migrar sin validar.


### Despliegue inicial de autonomiq-email en AUTONOMIQ-TEST (21-12-2026)

- El usuario confirmó que pulsó **Deploy updates** desde Edge Functions → `autonomiq-email` en el proyecto cuyo nombre es `AUTONOMIQ-TEST` y cuyo Project ID verificado en Project Settings → General es `agizfwkfguahrkjxedrc`.
- Antes del despliegue se compararon los tres archivos del editor de Supabase con la rama `feature/auth-recovery-test` del repositorio `ikerato/Autonomiq`: `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/security.ts` y `supabase/functions/_shared/resend.ts`. Se comprobó que el contenido mostrado por el usuario coincidía con GitHub; `security.ts` se completó con `parseRequiredAllowedOrigins` para coincidir con la versión de la rama.
- Tras pulsar Deploy updates, la pantalla Overview mostró el despliegue reciente (aprox. 4 minutos), **0 invocaciones desde el último despliegue y 0 errores**. La pantalla Logs no mostró resultados.
- Interpretación: el Dashboard indica que el despliegue se realizó y no reporta errores de invocación; como no hubo invocaciones, la ejecución funcional de la nueva versión sigue sin probarse. No afirmar todavía que la función funciona de extremo a extremo.
- No se añadieron `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; no se ejecutó Test, no se invocó la función, no se creó borrador, no se llamó a Resend ni se envió correo. No se modificó producción.
- Riesgo/precaución: la cabecera de Supabase mostró la etiqueta `PRODUCTION` junto a la rama `main`, aunque el Project ID coincide con AUTONOMIQ-TEST. El ID del proyecto es la referencia de entorno confirmada; no confundir esa etiqueta de rama con el entorno de producción real.
- Siguiente paso: verificar la configuración efectiva de la función y preparar una prueba autenticada exclusivamente de `action=draft` con un registro QA, sin ejecutar `approve_and_send`. Antes de ello, confirmar que la UI no puede activar envíos y mantener las claves de Resend ausentes. No ejecutar pruebas que puedan enviar correos.


### Revisión de secretos de autonomiq-email tras el despliegue (21-12-2026)

- Captura de Supabase → Edge Functions → Secrets en AUTONOMIQ-TEST: en Custom secrets aparecen `GEMINI_API_KEY` y `APP_ALLOWED_ORIGINS`; no aparecen `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`.
- No se añadieron ni modificaron secretos. Por tanto, el proveedor Resend sigue sin estar configurado y no se han habilitado envíos reales.
- La captura no muestra completa la sección Default secrets; no se ha inspeccionado ni modificado su contenido en esta revisión.
- JWT legacy permanece activado en Settings de `autonomiq-email`; no se cambió la configuración.
- Próximo paso seguro: localizar en AUTONOMIQ-TEST una solicitud QA vinculada a un cliente con email válido y preparar una invocación autenticada de `action=draft` solamente. No ejecutar `approve_and_send`, no configurar claves de Resend y no enviar mensajes.

### Diagnóstico de fallo al crear borrador Resend (21-12-2026)

- En AUTONOMIQ-TEST, la invocación autenticada de `autonomiq-email` con `action=draft` llegó a la función, pero respondió HTTP 500. El log de Edge Function mostró PostgreSQL `42501` (`insufficient_privilege`) al insertar en `email_outbox`.
- Consultas de solo lectura confirmaron que la solicitud QA existe, que cliente y solicitud comparten `company_id`, que el cliente tiene email, que el propietario de la empresa existe y que su UID coincide con el usuario `ikeracero5@gmail.com` en AUTONOMIQ-TEST.
- Se revisaron los grants de lectura en `companies`, `customers` y `service_requests`, así como las políticas RLS de esas tablas y `email_outbox`. No se ha desactivado RLS ni cambiado ningún permiso. La causa exacta sigue sin identificarse porque el log original solo registraba el código SQL.
- Se añadió en la rama `feature/auth-recovery-test` un diagnóstico interno más detallado para el error de inserción (código, mensaje, detalles y hint de PostgreSQL). Estos datos se escriben solo en los logs de la Edge Function; la respuesta HTTP al cliente sigue siendo genérica y no expone detalles de la base de datos.
- Commit de instrumentación: `7f7a5c08c4e4f0080902def72ad25be54880b260`.
- Estado: cambio preparado en GitHub; todavía no está desplegado en AUTONOMIQ-TEST ni probado. No repetir la petición hasta sincronizar/desplegar esta versión en TEST.
- No se modificaron tablas, políticas, grants, datos, secretos ni producción. No se configuró Resend, no se ejecutó `approve_and_send` y no se envió ningún correo.
- Siguiente paso: actualizar únicamente el archivo `index.ts` de `autonomiq-email` en Supabase AUTONOMIQ-TEST con la versión de esta rama, desplegar TEST y repetir una sola vez `action=draft`; inspeccionar el mensaje SQL detallado en los logs para aplicar una corrección mínima.


### Corrección de esquema y prueba funcional de borrador Resend en AUTONOMIQ-TEST (2026-12-22)

- Diagnóstico confirmado: la tabla preexistente `public.email_outbox` no contenía la columna `purpose`, aunque la migración `202612210001_email_outbox.sql` la declara dentro de `CREATE TABLE IF NOT EXISTS`. Al existir ya la tabla, esa instrucción no añadió la columna.
- Corrección aplicada manualmente por el usuario en el SQL Editor de AUTONOMIQ-TEST: `ALTER TABLE public.email_outbox ADD COLUMN purpose text NOT NULL DEFAULT 'service_request_reply' CHECK (purpose = 'service_request_reply')`, seguido de la notificación de recarga del schema de PostgREST.
- Verificación de solo lectura posterior: `information_schema.columns` devuelve `purpose | text | NO | 'service_request_reply'::text`. La columna existe, es NOT NULL y tiene el default esperado.
- Prueba funcional posterior de `autonomiq-email` en AUTONOMIQ-TEST, acción `draft`, usando la solicitud QA existente `82c4f118-980a-460e-9683-fdd94b2813bd`: respuesta `success: true`; borrador creado con ID `f11ba943-91c4-4f2e-b639-a90a9251ef10`, estado `draft`, fecha `2026-12-22T11:11:39.828363+00:00`.
- Resultado: queda validada la creación autenticada de borradores contra la base de datos TEST tras corregir la columna ausente. La prueba no ejecutó `approve_and_send`, no llamó al proveedor Resend y no envió ningún correo.
- No se añadieron `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; Resend no está configurado para envío externo. No se modificaron políticas RLS ni grants en esta corrección. No se tocó producción, no se hizo merge y no se desplegó a producción.
- Rama documental: `feature/auth-recovery-test`. Esta actualización registra la evidencia comunicada por el usuario; no implica que CI se haya ejecutado de nuevo.
- Pendiente antes de habilitar envíos: integrar una UI de revisión que muestre destinatario, asunto y contenido exactos y requiera confirmación explícita; completar revisión de consentimiento/base jurídica y preferencias del contacto; validar CORS y comportamiento de las RPC con sesiones reales; añadir/ejecutar pruebas específicas de aprobación, límites, errores, reintentos e idempotencia. Mantener bloqueado `approve_and_send` hasta superar esos controles y recibir autorización expresa.
- Siguiente paso seguro: revisar la integración de borradores en la interfaz y diseñar el flujo de revisión/aprobación sin habilitar todavía el envío real. No configurar secretos de Resend ni enviar correos.


### Integración inicial de borradores de correo en Requests (2026-12-22)

- En la rama `feature/auth-recovery-test` se añadió en el detalle de Requests una sección para preparar un correo: destinatario del cliente (solo lectura), asunto editable y contenido editable basado inicialmente en `ai_reply`.
- El botón ejecuta exclusivamente `supabase.functions.invoke('autonomiq-email', { body: { action: 'draft', request_id, subject, text } })`. No se añadió ninguna llamada a `approve_and_send` ni una acción de envío.
- Antes de crear un borrador, la interfaz consulta `email_outbox` por `service_request_id`, `company_id` y estado `draft`; si encuentra uno, carga asunto y texto y deshabilita la creación de otro. Se añade una protección de estado para evitar doble clic durante la petición.
- Se añadieron las claves de interfaz para inglés, español, francés, italiano y alemán.
- Archivos modificados:
  - `index.html`: sección de preparación, consulta de borrador existente, guardado de borrador y traducciones.
  - `tests/ai-manager.spec.cjs`: mock de `supabase.functions.invoke` y prueba de que el botón envía la acción `draft` con los campos esperados y no habilita una segunda pulsación tras éxito.
- Commits: `2e50469` (interfaz) y `2d45756` (prueba).
- CI asociado al commit `2d457561881a3fe1784fd298b67aa2812045a15d`, run `51043964116`: las comprobaciones de type-check de Edge Function, estructura HTML, sintaxis JS y puntos de integración AI Manager aparecen completadas con éxito. La instalación de Chromium seguía en curso en la última consulta; la ejecución Playwright aún no había comenzado y el run no tenía conclusión final. Por tanto, las pruebas de navegador NO están confirmadas como superadas.
- El smoke test desplegado quedó omitido (skipped); no se ha realizado validación desplegada adicional.
- No se ha desplegado el frontend, no se ha fusionado la rama, no se han añadido secretos de Resend, no se ha enviado correo y no se ha tocado producción.
- Limitación pendiente: el control de borrador existente depende de que la política SELECT RLS permita al usuario consultar la fila. Si la consulta falla, la UI informa de error pero permite continuar; la protección de duplicados no es una garantía transaccional ante concurrencia entre pestañas/dispositivos. Debe validarse con sesiones reales y reforzarse con idempotencia/constraint si procede tras inspeccionar el esquema.
- Siguiente paso: obtener conclusión final del CI y revisar/corregir cualquier fallo Playwright. Después validar en entorno local/TEST la consulta de borrador existente y el flujo visual, manteniendo el envío real bloqueado. No configurar `RESEND_API_KEY` ni `RESEND_FROM_EMAIL` hasta que exista una aprobación explícita segura y el usuario lo autorice.


### Resultado final CI de integración de borradores (2026-12-22)

- El workflow GitHub Actions run `51043964116` terminó con `status=completed`, `conclusion=success` (actualizado a las 11:22:49 UTC).
- Job `static-checks`: completado con éxito, sin pasos fallidos.
- Chromium se instaló correctamente; el servidor local de pruebas arrancó correctamente; `Run browser validation and AI Manager tests` terminó con éxito; la carga de captura AI Manager también terminó con éxito.
- Job `deployed-test-smoke`: `skipped` intencionadamente. Este CI valida el entorno local de pruebas y contratos estáticos; no demuestra el comportamiento de la interfaz desplegada contra Supabase TEST.
- Resultado: integración frontend de preparación/guardado de borradores supera el CI asociado. No se ha desplegado el frontend, no se ha fusionado la rama ni se ha tocado producción.
- Se mantiene bloqueado el envío real: no hay secretos Resend configurados, no se ejecutó `approve_and_send` y no se envió ningún correo.
- Siguiente paso seguro: revisar el estado final del código y los controles de error/duplicados de la consulta de borrador; después preparar una validación controlada en AUTONOMIQ-TEST solo si no requiere activar envío externo. Antes de cualquier envío, completar una interfaz explícita de revisión/consentimiento y obtener autorización del usuario.


### Endurecimiento de duplicados en borradores de correo (2026-12-22)

- Revisión del flujo en `index.html` detectó que un error al consultar `email_outbox` dejaba habilitado el botón de creación. También podía existir ambigüedad si el servidor guardaba un borrador pero la respuesta se perdía.
- Corrección en commit `8e245b65d112ab860f07142520ee1458de4d33ce`: el flujo falla de forma cerrada cuando no puede verificar el estado de borradores; ante error/resultado incierto de guardado, no permite reintentar desde el mismo estado y pide volver a abrir la solicitud para consultar si el borrador llegó a crearse. Se añadieron traducciones para los cinco idiomas.
- Prueba añadida en `tests/ai-manager.spec.cjs`, commit `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a`: simula un error de consulta a `email_outbox` y comprueba que el botón queda deshabilitado y se muestra el aviso correspondiente.
- CI disparado por el primer commit: run `51045016337`, asociado al SHA `8e245b65d112ab860f07142520ee1458de4d33ce`; estaba `in_progress` en la última consulta. El segundo commit de prueba puede requerir un run adicional; comprobar que el resultado cubre el SHA `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a` antes de considerar validada la prueba nueva.
- Limitación pendiente: la consulta previa y el bloqueo de UI reducen duplicados, pero no garantizan idempotencia transaccional entre sesiones/dispositivos concurrentes. Debe inspeccionarse el contrato SQL y, si hace falta, incorporar una restricción/operación idempotente en servidor con migración y pruebas específicas.
- No se ha desplegado el frontend, no se ha modificado Supabase, no se han configurado secretos Resend, no se ha ejecutado `approve_and_send` y no se ha enviado correo. Producción permanece intacta.
- Siguiente paso: comprobar CI de ambos commits y validar el flujo en entorno local/TEST sin habilitar envíos externos. Después estudiar protección de concurrencia en base de datos antes de habilitar creación multiusuario.


### CI final de endurecimiento de borradores (2026-12-22)

- Run `51045016337` para el commit `8e245b65d112ab860f07142520ee1458de4d33ce`: completado con `success`.
- Run `51045060957` para el commit `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a` (incluye la prueba de fallo de lookup): completado con `success`.
- En el run del segundo commit, job `static-checks` terminó con éxito, sin pasos fallidos; sintaxis JS y `Run browser validation and AI Manager tests` aparecen en éxito.
- `deployed-test-smoke` quedó `skipped`; no se ha probado la interfaz desplegada contra Supabase TEST.
- Resultado: el comportamiento fail-closed ante error de consulta de borrador y la prueba automática correspondiente pasan CI local simulado.
- No se ha desplegado frontend, no se ha modificado Supabase, no se han configurado secretos Resend, no se ha ejecutado `approve_and_send` ni se ha enviado correo. Producción intacta.
- Próximo paso técnico: estudiar la protección de concurrencia/idempotencia en la capa SQL/Edge Function para evitar duplicados entre sesiones, y preparar una validación controlada de lectura/creación de borrador en TEST sin habilitar envío externo.


### Protección transaccional de borradores de correo — implementación en rama (2026-12-22)

- Auditoría de 202612210001_email_outbox.sql y supabase/functions/autonomiq-email/index.ts: la acción draft insertaba directamente en email_outbox; no había constraint ni operación SQL que evitara duplicados concurrentes. La consulta previa del frontend no garantizaba exclusión entre pestañas/sesiones.
- Nueva migración supabase/migrations/202612220001_atomic_email_drafts.sql: añade la RPC create_or_get_service_request_email_draft. La función requiere sesión autenticada, comprueba que la solicitud pertenece a una empresa cuyo propietario es auth.uid(), valida contenido y email asociado, y usa pg_advisory_xact_lock por ID de solicitud para serializar las peticiones concurrentes. Devuelve el borrador draft existente o crea uno; no sobrescribe el contenido de un borrador existente. Devuelve además created para distinguir creación de reutilización.
- supabase/functions/autonomiq-email/index.ts: la acción draft usa la RPC en lugar de insertar directamente. No cambia la acción approve_and_send.
- index.html: si una llamada concurrente devuelve un borrador existente, vuelve a cargar el detalle y muestra el borrador real en lugar de afirmar que los cambios locales se guardaron.
- .github/workflows/autonomiq-checks.yml: añade comprobaciones estáticas del bloqueo advisory, verificación del propietario, alcance del borrador, permiso de ejecución y uso de la RPC desde Edge Function.- Commits del bloque: cda3b53 (migración inicial), d613fc7 (Edge Function), 5874f2e (resultado created/reused), a5d7e73 (UI ante reutilización), 6975dc5 (contrato CI) y 562049b (ajuste de aserción CI).
- CI inicial run 51045746271 falló en el contrato estático porque esperaba el literal purpose en el Edge Function tras mover la inserción a SQL; no fue un fallo de ejecución SQL ni de Deno. Se corrigió la aserción para comprobar el alcance en la migración.
- CI de seguimiento run 51045963359: pendiente en la última comprobación. Job deployed-test-smoke omitido intencionadamente; comprobar el resultado final de static-checks antes de considerar validado el cambio.
- No se ha aplicado la nueva migración en Supabase, no se ha desplegado la Edge Function ni el frontend, no se han configurado secretos Resend, no se ha ejecutado approve_and_send, no se ha enviado correo, no se ha hecho merge y no se ha tocado producción.
- Siguiente paso: confirmar CI. Si pasa, revisar la migración final y preparar su aplicación manual solo en AUTONOMIQ-TEST; después desplegar la Edge Function únicamente en TEST y ejecutar una prueba autenticada de concurrencia/reutilización sin envío externo. La migración no debe aplicarse a producción.

### Actualización de validación — borradores atómicos (2026-12-22)

- Corregida la aserción de CI que buscaba la llamada RPC en una sola línea, aunque el código usa una llamada multilínea. Commit: d2e36942e08d2a249d10cbb2fc4806d80df0f8e0.- CI run 51046408757, commit d2e36942e08d2a249d10cbb2fc4806d80df0f8e0: completed/success. Job static-checks SUCCESS, incluyendo tests de seguridad Edge Functions, contrato de migración/privilegios, type-check Deno, estructura HTML, sintaxis JS, integración AI Manager y validación Playwright. Job deployed-test-smoke SKIPPED intencionadamente.
- Esto valida los contratos estáticos y tests automatizados locales; no valida todavía la migración en PostgreSQL real ni concurrencia real en Supabase.
- La migración 202612220001_atomic_email_drafts.sql y la nueva versión de autonomiq-email siguen sin desplegarse en AUTONOMIQ-TEST. No se ha tocado producción, no se ha enviado correo ni configurado Resend.
- Próximo paso: revisión final de compatibilidad de la RPC con esquema/grants actuales y preparar la ejecución manual de la migración solo en AUTONOMIQ-TEST. Después desplegar Edge Function solo en TEST y probar creación/reutilización autenticada, incluyendo llamadas concurrentes. Mantener el envío real desactivado.

### Revisión de seguridad de migración de borradores atómicos (2026-12-22)

- Revisados en GitHub, rama feature/auth-recovery-test, los archivos 202612220001_atomic_email_drafts.sql, 202612210001_email_outbox.sql y supabase/functions/autonomiq-email/index.ts.
- La RPC nueva exige auth.uid(), obtiene company_id/customer_id desde service_requests y customers, y limita la solicitud a una company cuyo owner_id coincide con el usuario autenticado. No acepta company_id ni customer_id aportados por el cliente.- El advisory transaction lock por request_id serializa la búsqueda/inserción dentro de una transacción. La RPC reutiliza el draft activo sin sobrescribirlo; si no existe, inserta uno nuevo. La Edge Function invoca la RPC con el cliente Supabase autenticado.
- Los privilegios de la función revocan PUBLIC y anon y conceden EXECUTE a authenticated. SECURITY DEFINER con search_path fijo a public. No se observa una vía directa para elegir otra empresa mediante parámetros.
- La validación de email en SQL es deliberadamente básica (presencia de @); la Edge Function también comprueba una cadena con @. No equivale a verificar entregabilidad, pero el destinatario se resuelve desde customers y no se acepta desde el body.
- Mejora menor identificada: al insertar, nullif(p_text_body, '')/nullif(p_html_body, '') no recorta espacios antes de guardar. La validación sí rechaza contenido totalmente vacío. No bloquea el despliegue, pero podría normalizarse con btrim en un ajuste posterior.
- La revisión de código no sustituye una ejecución contra PostgreSQL real. Aún no se ha aplicado esta migración en AUTONOMIQ-TEST ni probado concurrencia real. CI #209 (run 51046408757) sí pasó todos los checks estáticos/Playwright; deployed-test-smoke fue skipped.- Decisión: la migración es coherente para pasar a una validación controlada en AUTONOMIQ-TEST. Aplicarla únicamente allí, después comprobar existencia/definición/grants de la RPC. Luego desplegar la Edge Function de la misma rama en TEST y probar creación/reutilización y concurrencia sin configurar Resend ni ejecutar approve_and_send.
- Sin cambios en producción, secretos, envíos ni datos de negocio durante esta revisión.


### Aplicación de RPC atómica en AUTONOMIQ-TEST (2026-12-22)
- El usuario aplicó en SQL Editor de AUTONOMIQ-TEST la definición de public.create_or_get_service_request_email_draft desde la migración 202612220001_atomic_email_drafts.sql. Resultado comunicado: Success.
- Verificación de catálogo/privilegios ejecutada en el mismo proyecto: SECURITY DEFINER=true; function_config=["search_path=public"]; authenticated_can_execute=true; anon_can_execute=false; service_role_can_execute=false.
- Resultado: función y permisos coinciden con el diseño esperado. Esto no valida todavía su comportamiento funcional con sesión autenticada ni concurrencia real.
- Próximo paso: sincronizar y desplegar en AUTONOMIQ-TEST la versión de supabase/functions/autonomiq-email/index.ts de feature/auth-recovery-test, que invoca esta RPC. Mantener RESEND_API_KEY y RESEND_FROM_EMAIL ausentes; probar únicamente action=draft y reutilización/concurrencia. No ejecutar approve_and_send ni tocar producción.


### Sincronización de frontend de pruebas para borradores de email (2026-12-22)

- El usuario autorizó actualizar el repositorio `ikerato/Autonomiq-preview` para incorporar la UI de borradores y continuar la validación en TEST.
- Auditoría previa: `index.html` de `ikerato/Autonomiq`, rama `feature/auth-recovery-test`, contenía `emailDraftSection`, `saveEmailDraft` y traducciones/estados de borrador. El `index.html` de `ikerato/Autonomiq-preview`, rama `main`, no contenía esos elementos.
- Ambos archivos apuntaban al mismo proyecto Supabase TEST (`agizfwkfguahrkjxedrc`); no se detectó diferencia de URL/clave pública de Supabase que requiriera preservar configuración distinta.
- Se actualizó únicamente `index.html` en `ikerato/Autonomiq-preview`, rama `main`, copiando el contenido exacto del archivo de `feature/auth-recovery-test`.
- Commit creado en preview: `6230ae06966c238f19ff7a5fb195a297253fcfa4`. El nuevo blob coincide con el blob fuente `ffd8b2746b66c25c66791e9d1373104ddfd9c2a7`.
- No se modificó producción ni se hizo merge en el repositorio principal. No se configuraron secretos Resend ni se envió ningún correo.
- Estado de validación: cambio confirmado en GitHub; la propagación de GitHub Pages y la presencia funcional de la sección en el navegador aún no se han verificado.
- Siguiente paso: recargar la página de AUTONOMIQ Preview con recarga forzada; abrir de nuevo la solicitud QA `AUTONOMIQ QA Follow-up`; comprobar que aparece la sección de borrador. Después probar guardar/recuperar con sesión autenticada, únicamente acción `draft`. No usar `approve_and_send`.


### Ajuste de claridad del estado de borrador (2026-12-22)

- Tras revisar la captura de AUTONOMIQ Preview, se confirmó que la UI recupera el borrador y rellena los campos de asunto/contenido; el mensaje anterior decía erróneamente “Review it below”, aunque no existe una segunda vista previa.
- Actualizadas las traducciones de `emailDraftExists` en EN/ES/FR/IT/DE para indicar que el borrador existente ya está cargado en los campos superiores.
- Añadida una aserción Playwright en `tests/ai-manager.spec.cjs` para comprobar el nuevo texto en inglés.
- Commits: UI `a21bb84ffe627027b016b30fb2033b0f5e11aed5`; test `f304b034ddf53253064c37b8b9e6f3c1ccfc72d4`.
- No se ha observado un workflow CI asociado al commit de test mediante la consulta de runs por evento push/pull_request; por tanto, este cambio aún no se considera validado por CI.
- Los tests actuales usan un mock de Supabase para el flujo UI. No prueban la RPC PostgreSQL real ni concurrencia simultánea en AUTONOMIQ-TEST. La UI visible confirma la lectura del draft existente, pero no acredita todavía la reutilización atómica de la RPC ni la ausencia de duplicados concurrentes.
- Siguiente paso: actualizar AUTONOMIQ Preview con la corrección de texto solo después de validar el commit mediante CI; revisar/añadir una prueba de integración segura para la RPC en TEST con sesión autenticada, sin Resend ni envío.


### Corrección de prueba de borrador guardado — CI pendiente (2026-12-22)

- Auditoría del CI run `51050335616` (commit `f304b034ddf53253064c37b8b9e6f3c1ccfc72d4`): el único fallo estaba en `tests/ai-manager.spec.cjs`. La prueba guardaba correctamente el borrador y recibía el mensaje `Draft saved for review.`, pero inmediatamente esperaba el mensaje reservado para cuando se vuelve a abrir una solicitud con un borrador existente. No era un fallo de la aplicación ni de la Edge Function.
- Run anterior `51050327280` para el commit `a21bb84ffe627027b016b30fb2033b0f5e11aed5`: completed/success.
- Corregido `tests/ai-manager.spec.cjs` en commit `18034d237e152479581c710df4692fef6cde8d26`: ahora comprueba primero el mensaje de guardado, cierra y vuelve a abrir la solicitud, verifica que se recuperan asunto/contenido y comprueba entonces el mensaje de borrador existente y el bloqueo del botón.
- El workflow asociado al nuevo commit todavía no aparecía en la consulta inmediata de GitHub Actions; CI queda pendiente de confirmación. No considerar validada la corrección hasta que el run termine con success.
- No se modificó `index.html`, Supabase, Edge Functions, preview ni producción. No se configuraron secretos Resend ni se envió correo.
- Siguiente paso: confirmar CI del commit `18034d2`. Si pasa, realizar la validación controlada de creación/reutilización atómica del borrador con sesión autenticada en AUTONOMIQ-TEST, sin envío externo.


### Mock de borradores persistente en Playwright — CI pendiente (2026-12-22)

- CI run `51053357838` del commit `18034d237e152479581c710df4692fef6cde8d26`: failure únicamente en `tests/ai-manager.spec.cjs` (11 tests passed, 1 failed). El test reabrió la solicitud y esperaba recuperar el borrador, pero el mock de `email_outbox` siempre devolvía `null`; el mock de `functions.invoke` tampoco persistía el borrador creado. El fallo era una inconsistencia del mock, no evidencia de fallo de la aplicación real.
- Corregido `tests/ai-manager.spec.cjs` en commit `51b0b9cb160c697fdda21e34ade943938cdbbf9e`: el mock conserva el borrador creado, devuelve `created` correctamente y lo devuelve al consultar `email_outbox`, permitiendo probar el ciclo guardar/cerrar/reabrir.
- CI del commit `51b0b9c` pendiente de resultado. No se ha tocado `index.html`, Supabase, Edge Functions, preview ni producción. No se ha enviado correo ni activado Resend.
- Siguiente paso: verificar el CI del nuevo commit; si pasa, continuar con la validación controlada de la RPC atómica en AUTONOMIQ-TEST.


### Resultado CI del mock persistente — superado (2026-12-22)

- CI run `51053751697` para el commit `51b0b9cb160c697fdda21e34ade943938cdbbf9e`: completed/success. La corrección del mock persistente queda validada por CI.
- Revisada la migración `202612220001_atomic_email_drafts.sql` y la Edge Function `autonomiq-email/index.ts`: el flujo `draft` llama a `create_or_get_service_request_email_draft`; la RPC exige `auth.uid()`, valida propiedad/relaciones, serializa por request mediante advisory transaction lock y devuelve borrador existente sin sobrescribirlo.
- No hay conector Supabase disponible en esta sesión. El CI no ejecuta la RPC contra la base TEST y el smoke deploy está omitido. Por tanto, todavía no se afirma que la RPC haya superado una prueba funcional autenticada o de concurrencia real.
- Próxima validación: usar la interfaz ya autenticada de AUTONOMIQ-TEST con una solicitud QA nueva (no reutilizar la que ya tiene borrador) para crear un draft y comprobar después, desde SQL Editor de TEST, que solo existe un draft activo para esa solicitud y que una segunda invocación autenticada devuelve el mismo ID con `created=false`. No llamar a `approve_and_send`; no configurar secretos Resend ni enviar correo.


### Reemplazo controlado de borradores de correo — implementación en rama (2026-12-22)

- El usuario observó que la UI recuperaba el borrador anterior y no permitía sustituirlo sin borrar texto manualmente. Se decidió conservar el borrador activo y permitir editar/reemplazar su contenido mediante una acción explícita con confirmación.
- Nueva migración `supabase/migrations/202612220002_replace_email_drafts.sql`: sustituye la firma anterior de la RPC por una versión con parámetro `p_replace_existing boolean`. Mantiene autenticación, comprobación de propiedad de empresa/solicitud, validación de contenido y bloqueo advisory por solicitud. Si hay un draft activo, solo lo actualiza cuando el usuario solicita reemplazo; la actualización está limitada a filas `status='draft'` y `purpose='service_request_reply'`. No borra filas ni toca mensajes enviados/procesados.
- `supabase/functions/autonomiq-email/index.ts`: admite `replace_existing=true` y pasa el flag a la RPC. El flujo sigue siendo exclusivamente de borrador; no ejecuta `approve_and_send`.
- `index.html`: añade botón traducido “Replace draft / Reemplazar borrador” visible cuando existe un borrador. Los campos recuperados siguen siendo editables. El botón exige confirmación antes de sobrescribir el texto anterior. La creación inicial y el manejo fail-closed ante errores de consulta se mantienen.
- `tests/ai-manager.spec.cjs`: el mock conserva el borrador y prueba reemplazo, confirmación, payload `replace_existing=true`, persistencia de asunto/contenido y recuperación tras reabrir.
- `.github/workflows/autonomiq-checks.yml`: amplía el contrato estático para verificar las salvaguardas de la migración de reemplazo.
- Commits del bloque: migración `33389c73b367fab940f04c2297b8b5e662856a09`; Edge Function `43d5c7fc99ab4fcee65ee8d065443ba0637e663d`; UI `8ba5d017425db50504398e71dcec2706bd230835`; test `559be25e79cc35db4453f633f58cb6b85993edea`; CI contract `0ffad9739cb7828d68f086f5ce34712d5f083940`.
- Estado de validación: código preparado en `feature/auth-recovery-test`; el CI del commit final aún debe consultarse. No se ha aplicado la nueva migración ni desplegado la Edge Function/frontend en AUTONOMIQ-TEST. No se ha actualizado AUTONOMIQ Preview.
- Seguridad/operaciones: no se ha configurado Resend, no se ha enviado correo, no se ha ejecutado `approve_and_send` y no se ha tocado producción.
- Siguiente paso: comprobar CI del commit `0ffad97`; corregir cualquier fallo. Si pasa, preparar instrucciones para aplicar la migración únicamente en AUTONOMIQ-TEST, desplegar Edge Function solo en TEST y probar reemplazo autenticado sin envío. La actualización de Preview requerirá autorización expresa posterior.


### Ajuste de prueba Playwright del reemplazo de borradores (2026-12-22)

- El primer CI del bloque, run `51055706948` (commit `0ffad9739cb7828d68f086f5ce34712d5f083940`), superó seguridad Edge, contrato SQL, type-check, HTML y sintaxis JS, pero falló en la prueba de navegador.
- Causa identificada en logs: la prueba esperaba el contenido sustituido en la primera reapertura, antes de ejecutar la acción de reemplazo. Era un orden incorrecto de aserciones del test; no evidencia de fallo de la UI.
- Corregido `tests/ai-manager.spec.cjs` en commit `5ba9778757a0a5ad887a044afb8df61ba76ba2d2`: primero verifica que la reapertura recupera el borrador original, después acepta la confirmación y reemplaza, y finalmente vuelve a abrir para verificar la persistencia del contenido nuevo.
- CI de este último commit pendiente de ejecución/resultado. No se ha aplicado migración ni desplegado nada en Supabase/Preview. No Resend, no correos, no producción.
- Siguiente paso: comprobar el nuevo CI y corregir cualquier fallo antes de pedir intervención del usuario.


- Resultado posterior: CI run `51055931176` (run #219), asociado al commit de código `5ba9778757a0a5ad887a044afb8df61ba76ba2d2`, terminó `completed/success`. Quedan superadas las comprobaciones automáticas, incluida la prueba Playwright corregida.
- El documento maestro se actualiza en este commit para reflejar el resultado. La migración `202612220002_replace_email_drafts.sql` y la Edge Function modificada siguen pendientes de aplicar/desplegar en AUTONOMIQ-TEST; CI no equivale a validación funcional contra Supabase.


### Aplicación de migración de reemplazo de borradores en AUTONOMIQ-TEST (2026-12-22)

- El usuario ejecutó la migración `supabase/migrations/202612220002_replace_email_drafts.sql` en SQL Editor y comunicó resultado `Success`.
- La migración reemplaza la firma previa de `public.create_or_get_service_request_email_draft` por la firma con `p_replace_existing boolean`; conserva autenticación, comprobación de propiedad, validación de contenido y bloqueo advisory por solicitud.
- El resultado `Success` confirma que Supabase aceptó la ejecución SQL. Aún no se ha verificado por consulta de catálogo la firma/grants desplegados ni el comportamiento de reemplazo con sesión autenticada.
- La Edge Function `supabase/functions/autonomiq-email/index.ts` de `feature/auth-recovery-test` ya invoca la RPC con `p_replace_existing`; su despliegue en AUTONOMIQ-TEST sigue pendiente.
- No se han configurado secretos Resend, no se ha llamado a `approve_and_send`, no se ha enviado correo, no se ha actualizado Preview ni se ha tocado producción.
- Siguiente paso: desplegar en AUTONOMIQ-TEST únicamente la Edge Function `autonomiq-email` desde la rama `feature/auth-recovery-test`; mantener Resend sin configurar. Después validar la acción `draft` y el reemplazo autenticado sin envío externo.


### Despliegue de Edge Function de borradores en AUTONOMIQ-TEST (2026-12-22)

- El usuario confirmó que en Supabase Dashboard, proyecto AUTONOMIQ-TEST, la función `autonomiq-email` mostraba el código con `p_replace_existing` y que al pulsar **Deploy updates** el panel devolvió `Successfully`.
- Esto confirma que el Dashboard aceptó el despliegue de la versión editada en el proyecto TEST. La versión fuente correspondiente está en `feature/auth-recovery-test`, archivo `supabase/functions/autonomiq-email/index.ts` (blob SHA `351f233b224b421d5f384d0b15a7752ee1c16501`).
- Los archivos compartidos `_shared/security.ts` y `_shared/resend.ts` ya estaban presentes en la lista de archivos del editor y no se modificaron durante esta operación.
- Aún no se ha realizado una prueba funcional posterior al despliegue de la acción `draft` ni del reemplazo autenticado. El mensaje `Successfully` no demuestra por sí solo el comportamiento de la RPC ni la ejecución end-to-end.
- No se han configurado secretos Resend, no se ha ejecutado `approve_and_send`, no se ha enviado correo, no se ha actualizado Preview ni se ha tocado producción.
- Siguiente paso: verificar la firma y los permisos de la RPC en AUTONOMIQ-TEST y ejecutar una prueba autenticada controlada de creación/reemplazo de borrador, sin envío externo.


### Actualización autorizada de AUTONOMIQ Preview — UI de reemplazo de borrador (2026-12-22)

- El usuario autorizó expresamente actualizar AUTONOMIQ Preview para poder probar el reemplazo de borradores.
- Comparación previa: `ikerato/Autonomiq/index.html` en `feature/auth-recovery-test` contenía la UI “Replace draft” y el payload `replace_existing`; `ikerato/Autonomiq-preview/index.html` en `main` no contenía esos elementos.
- Se actualizó únicamente `index.html` de `ikerato/Autonomiq-preview`, rama `main`, copiando exactamente el archivo fuente verificado.
- Commit de Preview: `1dcba0e7166a9e4fff03846119b61a8028fdef15`. El blob resultante coincide con el blob fuente `dabd68e187c5f579095c376a53c6f602a5f545fc`.
- El commit está confirmado en GitHub; la propagación de GitHub Pages y el funcionamiento visible del botón aún deben verificarse en el navegador.
- No se modificó el repositorio principal ni se hizo merge. No se tocó producción, no se configuró Resend ni se envió correo.
- Siguiente paso: recargar AUTONOMIQ Preview forzando caché, reabrir la solicitud QA y confirmar que aparece “Replace draft”. Después probar reemplazo autenticado solo mediante acción `draft`, sin envío externo.


### Verificación funcional del reemplazo y recuperación de borrador en AUTONOMIQ-TEST (2026-12-22)

- Tras el despliegue de `autonomiq-email` en AUTONOMIQ-TEST y la actualización autorizada de AUTONOMIQ Preview, el usuario ejecutó desde la UI autenticada la acción de reemplazo del borrador QA.
- La interfaz devolvió el mensaje exacto `Draft replaced and saved for review.`.
- El usuario cerró y volvió a abrir los detalles de la solicitud `AUTONOMIQ QA Follow-up`. La captura posterior muestra recuperados el asunto `Prueba de reemplazo AUTONOMIQ` y el contenido `Hola, este es el nuevo borrador de prueba de AUTONOMIQ. Estamos comprobando que el reemplazo funciona correctamente.`, junto con el estado visual de borrador existente.
- Evidencia: reemplazo aceptado por la Edge Function y persistencia/recuperación del nuevo asunto y contenido tras reabrir la solicitud en Preview. Esto valida el flujo funcional de reemplazo desde la interfaz en AUTONOMIQ-TEST.
- Limitación: no se ha hecho una consulta SQL independiente para inspeccionar la fila ni una prueba de concurrencia; no afirmar esos aspectos como verificados.
- Seguridad: no se ha enviado correo, no se ha ejecutado `approve_and_send`, no se han configurado secretos Resend y no se ha tocado producción.
- Siguiente paso: verificar por SQL la firma y grants de la RPC desplegada y, si coinciden, cerrar el bloque de borradores y continuar con la siguiente tarea prioritaria de Resend sin habilitar envío externo.


### Verificación de firma y permisos RPC — AUTONOMIQ-TEST (2026-12-22)

- El usuario ejecutó en SQL Editor de AUTONOMIQ-TEST una consulta de solo lectura sobre `public.create_or_get_service_request_email_draft`.
- Resultado confirmado:
  - Argumentos: `p_request_id uuid, p_subject text, p_text_body text, p_html_body text, p_replace_existing boolean`.
  - `security_definer = true`.
  - `function_settings = ["search_path=public"]`.
  - `authenticated_can_execute = true`.
  - `anon_can_execute = false`.
  - `service_role_can_execute = false`.
- La firma coincide con la Edge Function desplegada y los permisos observados corresponden al diseño previsto para invocación autenticada.
- Junto con la prueba de reemplazo y recuperación desde Preview, queda verificado el flujo de borradores autenticados en AUTONOMIQ-TEST.
- No se ha configurado Resend, no se ha enviado correo, no se ha habilitado ningún servicio de pago y no se ha tocado producción.
- Siguiente bloque según el orden del proyecto: continuar la integración de Resend de forma segura, empezando por auditoría de la ruta de envío y sus requisitos; mantener envío real desactivado hasta autorización explícita.


### Hardening adicional de permisos de borradores Resend (2026-12-22)

- Auditoría del flujo: el frontend consulta `email_outbox` para recuperar borradores y utiliza la Edge Function/RPC atómica para crear o reemplazar; no se encontró inserción directa del frontend en `email_outbox`.
- Hallazgo: la migración inicial concedía `INSERT` a `authenticated` y la política RLS permitía a un propietario insertar drafts directamente. Aunque estaba acotado por empresa/propietario, esto permitía saltarse la RPC y su serialización por solicitud.
- Corrección preparada en la rama `feature/auth-recovery-test`: nueva migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`, que revoca únicamente `INSERT` a `authenticated`. Se mantiene el permiso de lectura y la RPC `SECURITY DEFINER` sigue siendo la vía de creación/reemplazo.
- CI actualizado en `.github/workflows/autonomiq-checks.yml` para comprobar que la migración mantiene esa restricción.
- Commits: migración `010077946d8714a63f6a9e1239facfdf7973511f`; contrato CI `396bcb82dc10afe9e05990499c499240317c4d18`.
- El frontend no requiere cambios para esta restricción según la búsqueda estática realizada.
- Estado: código preparado en GitHub; la migración todavía NO se ha aplicado en AUTONOMIQ-TEST y CI del commit del workflow aún no ha devuelto ejecución visible. No se debe considerar validado hasta completar ambas comprobaciones.
- Seguridad: no se han configurado secretos Resend, no se ha enviado correo, no se ha actualizado producción y no se ha tocado el proyecto de producción.
- Siguiente paso: esperar/consultar CI; si pasa, aplicar la migración únicamente en AUTONOMIQ-TEST y verificar con SQL que authenticated ya no tiene INSERT y conserva SELECT.

## 36. Reanudación y CI de endurecimiento Resend — 2026-12-22

- Reanudación realizada desde el documento canónico en `feature/auth-recovery-test`, no desde la rama histórica `feature/complete-interface-i18n`.
- Se comprobó que la migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql` existe y contiene únicamente `REVOKE INSERT ON public.email_outbox FROM authenticated`; mantiene la creación/reemplazo a través de la RPC atómica `SECURITY DEFINER`. No se ha aplicado todavía en AUTONOMIQ-TEST.
- CI del commit `396bcb82dc10afe9e05990499c499240317c4d18`: run ID `51063771708`; job `static-checks=success`, incluidos tests Deno, contrato de privilegios Resend, `deno check`, estructura HTML, sintaxis JS y Playwright. El job `deployed-test-smoke` quedó `skipped`, por estar excluida esta rama de su condición.
- Corrección aplicada en `.github/workflows/autonomiq-checks.yml`, commit `32ad30931a51934ad56f23ee4eb8412312d1803c`: se añade `feature/auth-recovery-test` a la condición de `deployed-test-smoke`, para que los siguientes pushes en esta rama ejecuten las comprobaciones live no destructivas de AUTONOMIQ-TEST.
- En la primera consulta posterior al commit correctivo aún no aparecía un run asociado; su CI queda pendiente de consultar. No declarar superada la validación live hasta comprobar `deployed-test-smoke`.
- No se ha aplicado la migración de hardening, no se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha ejecutado la acción de envío, no se ha enviado correo, no se ha habilitado facturación y no se ha tocado producción.
- Siguiente paso: comprobar el CI del commit `32ad30931a51934ad56f23ee4eb8412312d1803c`. Si pasa el smoke TEST, aplicar en AUTONOMIQ-TEST únicamente `202612220003_restrict_email_outbox_insert.sql` y verificar por SQL que `authenticated` conserva `SELECT` y pierde `INSERT`. Después continuar con pruebas negativas de permisos y flujo Resend sin envío externo.

## 37. Resultado del smoke live tras incluir auth-recovery-test — 2026-12-22

- CI run ID `51064499073`, commit de workflow `32ad30931a51934ad56f23ee4eb8412312d1803c`.
- `static-checks=success`: contrato SQL de Resend, tests Deno, `deno check`, validación HTML/JS y Playwright completados correctamente.
- `deployed-test-smoke=failure`: la prueba de preflight CORS esperaba `Access-Control-Allow-Origin: http://localhost:8005`, pero la Edge Function de AUTONOMIQ-TEST no devolvió ese origen permitido. La segunda prueba del smoke (POST sin sesión) pasó con el 401 esperado.
- La prueba live de persistencia de preferencias se ejecutó y pasó (1 passed). Gemini E2E quedó `skipped` por su gate explícito; no se hizo una nueva llamada Gemini.- Diagnóstico aún abierto: `autonomiq-ai` construye CORS a partir de `APP_ALLOWED_ORIGINS`; el test fija `http://localhost:8005`. No se ha comprobado el valor actual de esa variable en Supabase TEST, así que no asumir que la función esté rota ni modificar la allowlist a ciegas.
- Siguiente paso: revisar en Supabase Dashboard, proyecto AUTONOMIQ-TEST, Edge Functions → Secrets, el valor de `APP_ALLOWED_ORIGINS` (solo los orígenes, sin copiar claves). Compararlo con el origen real de Preview `https://ikerato.github.io`. Después ajustar el test al origen realmente permitido o, si falta el origen necesario, corregir la variable únicamente en TEST y volver a ejecutar CI.
- No se ha aplicado `202612220003_restrict_email_outbox_insert.sql`; no se ha configurado Resend, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.

## 38. Cierre del smoke CORS y permisos de email_outbox — 2026-12-22
- Se aplicó en AUTONOMIQ-TEST la migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`. El usuario confirmó el resultado de la consulta de permisos: `authenticated` conserva `SELECT=true` y tiene `INSERT=false`.
- En Supabase TEST, el usuario actualizó `APP_ALLOWED_ORIGINS` a `https://ikerato.github.io,http://localhost:8005`, para incluir el origen de Preview y el origen local esperado por el smoke.
- Se reejecutó el job fallido del run de GitHub Actions `51064499073`. Consulta posterior del run asociado al commit `32ad30931a51934ad56f23ee4eb8412312d1803c`: `deployed-test-smoke=success` y `static-checks=success`. El fallo CORS observado anteriormente queda superado en esta ejecución.
- El estado del flujo de borradores Resend ya tenía validación funcional previa: creación/reemplazo y recuperación del borrador desde Preview; firma/grants de RPC comprobados; ahora también queda confirmada la restricción de INSERT directo sobre `email_outbox`.
- No se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha invocado `approve_and_send`, no se ha enviado ningún correo y no se ha tocado producción. El envío real permanece desactivado y requiere autorización explícita.
- No se ha desplegado ninguna actualización nueva de Edge Functions en este bloque. Antes de plantear un despliegue, comparar el código desplegado con los archivos versionados y revisar la configuración de TEST.- Siguiente paso: auditar el contrato y las pruebas de la ruta `approve_and_send` y sus RPC de claim/finalización, verificar que los fallos, idempotencia y reintentos están cubiertos sin enviar correo externo. Después, preparar la validación controlada en TEST; no configurar credenciales ni activar envíos sin autorización.

## 39. Auditoría de cobertura del flujo de envío Resend — 2026-12-22

- Revisión estática de `tests/resend_test.ts`: cubre ausencia de API key sin llamada de red, contenido inválido, claves de idempotencia inválidas, cabecera `Idempotency-Key`, rate limit 429, rechazo 4xx, fallo 5xx/resultado incierto, error de red y respuesta de proveedor malformada. Estas pruebas forman parte de `static-checks`, cuyo último run consultado terminó en success.
- Revisión de `supabase/functions/autonomiq-email/index.ts` y migración inicial: la ruta de envío exige sesión autenticada, deriva destinatario desde el cliente asociado, reclama atómicamente un draft mediante RPC, usa una clave de idempotencia estable por email y finaliza el estado mediante RPC reservada a service_role. Los resultados inciertos se marcan `needs_review` en lugar de reintentarse a ciegas.
- Hallazgo de producto importante: en `index.html` de `feature/auth-recovery-test` solo se han encontrado acciones de guardar y reemplazar borradores. No aparece una acción frontend `approve_and_send` ni un flujo de aprobación/envío. Por tanto, el envío desde la interfaz no está completo; no confundir la existencia de la ruta backend con una experiencia de envío funcional.- Pendiente técnico para el siguiente bloque: diseñar y probar el flujo explícito de aprobación/envío en UI, con confirmación clara del destinatario y contenido, control de doble clic, estados `sending/sent/failed/needs_review`, y tratamiento seguro de resultados inciertos. Revisar también el mecanismo de recuperación manual de `needs_review`: actualmente el claim solo acepta filas en estado `draft`, por lo que no se debe prometer reintento automático de esos casos.
- No se ha llamado a Resend ni se ha enviado correo. No se han añadido credenciales ni se ha tocado producción. No se ha desplegado ninguna función durante esta auditoría.
- Próximo paso: inspeccionar el HTML/CSS/i18n existente del panel de borradores y diseñar el flujo de aprobación/envío sin habilitar el proveedor; añadir tests de contrato/Playwright y mantener la operación real bloqueada hasta autorización expresa.

## 40. Revalidación CORS y revisión de integración frontend Resend — 2026-12-22
- Reejecución del job fallido del run GitHub Actions `51064499073` solicitada correctamente mediante la acción de re-run de jobs fallidos.
- Resultado consultado después de la reejecución: `deployed-test-smoke=success` y `static-checks=success`. El smoke incluye CORS live y persistencia de preferencias en AUTONOMIQ-TEST; ambas comprobaciones finalizaron correctamente. La prueba autenticada Gemini/DB sigue `skipped` por su gate y no se considera validada.
- El usuario confirmó que `APP_ALLOWED_ORIGINS` en AUTONOMIQ-TEST quedó configurada como `https://ikerato.github.io,http://localhost:8005`. No se modificó producción.
- El usuario confirmó la consulta de privilegios de `public.email_outbox`: `authenticated` conserva `SELECT=true` y tiene `INSERT=false`. La migración `202612220003_restrict_email_outbox_insert.sql` queda aplicada en TEST.
- Revisión actual de `index.html`: la sección de correo solo expone guardar y reemplazar borradores. La interfaz consulta y carga el borrador existente, pero no conserva actualmente su ID para una acción de aprobación/envío ni presenta botón de envío.
- Revisión actual de `supabase/functions/autonomiq-email/index.ts`: el backend sí implementa `action: "approve_and_send"`, exige `email_id`, credenciales de Resend y service role, reclama atómicamente el borrador mediante `approve_and_claim_email`, deriva el destinatario desde el cliente vinculado y finaliza el resultado mediante `finalize_email_send`. El flujo real no se ha invocado.- No se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha enviado correo real, no se ha activado facturación y no se ha tocado producción.
- Siguiente paso: inspeccionar las migraciones/RPC y la cobertura de pruebas de `approve_and_claim_email` y `finalize_email_send`; después implementar en frontend un paso explícito de aprobación con confirmación de destinatario y contenido, bloqueo de doble clic y estados de envío/resultado incierto. Mantener el proveedor desactivado y probar con mocks/contratos; cualquier envío externo seguirá bloqueado hasta autorización explícita.

## 41. Auditoría de RPC y resultados Resend — 2026-12-22

- Inspeccionadas las funciones SQL de `supabase/migrations/202612210001_email_outbox.sql`: `approve_and_claim_email(uuid)` reclama atómicamente solo filas `draft`, valida propiedad de empresa y email vinculado, registra `approved_by/approved_at`, incrementa `attempt_count` (máximo 3) y devuelve el destinatario desde `customers`.- `finalize_email_send` acepta únicamente outcomes `rejected`, `uncertain` o `sent`; convierte `uncertain` en `needs_review`, y solo la Edge Function con service role puede invocarla. El backend usa una clave de idempotencia estable `autonomiq-email-<email_id>`.
- `supabase/functions/_shared/resend_test.ts` cubre ausencia de credenciales, contenido inválido, clave de idempotencia, header de idempotencia, 429/4xx, 5xx, error de red y respuesta malformada. No se ha encontrado cobertura de integración del flujo UI `approve_and_send` porque todavía no existe ese control en frontend.
- Riesgo/limitación confirmada: aunque `attempt_count` tiene límite 3, la RPC solo reclama filas en estado `draft`; tras `failed` o `needs_review` no existe un mecanismo de reintento. No añadir reintentos automáticos ni presentar `needs_review` como seguro para reintentar: primero se necesita un procedimiento explícito de conciliación/revisión para evitar duplicados.
- No se ha configurado Resend ni se ha invocado `approve_and_send`; no se ha enviado correo real ni se ha tocado producción.
- Siguiente paso: implementar primero el control frontend de aprobación con confirmación visible del destinatario y del contenido, confirmación adicional antes de llamar a la Edge Function, bloqueo de doble clic y mensajes diferenciados para `sent`, rechazo y resultado incierto. Añadir tests de interfaz con la llamada a `functions.invoke` interceptada/mockeada, y mantener la configuración del proveedor ausente para impedir envíos externos durante las pruebas. Diseñar por separado la conciliación de `needs_review` antes de habilitar reintentos.

## 42. Interfaz de aprobación Resend y bloqueo de envío externo — 2026-12-22

- En `index.html` se añadió el control `approveAndSendEmail`, visible solo cuando se recupera un borrador con ID. La confirmación previa muestra destinatario, asunto y contenido completo. La llamada usa exclusivamente `action: "approve_and_send"` y el ID del borrador; el navegador no envía destinatarios arbitrarios.
- Se añadió bloqueo de doble clic/segundo envío y estado de resultado no confirmado. Si la respuesta se pierde o no confirma `status: "sent"`, la interfaz bloquea el botón y advierte que no se debe reintentar hasta revisar el estado, evitando duplicados.
- En `supabase/functions/autonomiq-email/index.ts` se añadió la bandera obligatoria `RESEND_SEND_ENABLED === "true"` antes de reclamar el borrador o contactar con Resend. Si falta o no es exactamente `true`, la función responde 503 y no reclama el borrador ni llama al proveedor. Esto mantiene el envío externo desactivado por defecto.
- Se añadieron traducciones para el nuevo botón, confirmación y estados en inglés, español, francés, italiano y alemán.
- En `tests/ai-manager.spec.cjs` se añadió cobertura del flujo de aprobación mediante un mock en memoria; no realiza peticiones a Resend ni envíos externos. En `.github/workflows/autonomiq-checks.yml` se añadió un contrato estático que exige la bandera de activación y la llamada frontend de aprobación con el ID del borrador.
- Commits de implementación en `feature/auth-recovery-test`: `6592cec9b02668b5c2df75b76770053612e9de5a` (UI), `0f04d045d34a1402fd76552b2207a8185862620d` (gate backend), `33e839a5c9c19fe0e3b0f0ce2a6b7934683a2837` (test UI), `b3d1ad30101ccdbba99dd62ce3ac95827f1dfc14` (confirmación de contenido completo), `4458a888d497f3a140acf60557d44f70c19f3d16` (contrato CI).
- Verificación de lectura posterior: el botón y la función están presentes, la confirmación incluye el contenido completo, el mock de prueba registra la acción y el workflow exige el gate. No se ha ejecutado todavía un run de CI asociado a estos commits; la consulta de runs para el último commit no devolvió ejecuciones. No se afirma que los tests hayan pasado.
- No se ha configurado ni habilitado `RESEND_SEND_ENABLED`, no se han añadido credenciales `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, no se ha invocado el flujo real, no se ha enviado correo y no se ha tocado producción.
- Próximo paso: conseguir y revisar la ejecución de GitHub Actions de esta rama. Si los tests pasan, revisar cualquier fallo antes de modificar. Después añadir pruebas backend de la bandera desactivada y planear conciliación de `needs_review`; mantener envío externo bloqueado hasta autorización explícita.

## 43. CI de aprobación Resend — run #227 superado (2026-12-22)

- Rama: `feature/auth-recovery-test`.
- Commit validado: `4458a888d497f3a140acf60557d44f70c19f3d16`.
- GitHub Actions run #227, ID `51066968315`: conclusión global `success`, duración observada 1 min 33 s.
- Job `static-checks=success`: completó tests de seguridad Deno, contrato de privilegios de migración Resend, `deno check`, validaciones HTML/JavaScript, puntos de integración AI Manager y pruebas de navegador/Playwright.
- Job `deployed-test-smoke=success`: completó smoke live de Edge Function en AUTONOMIQ-TEST y comprobación live de persistencia de preferencias.
- El paso `Run authenticated Gemini and database integration test` quedó `skipped` por su gate. Este run no valida una nueva ejecución autenticada de Gemini/DB.
- Los dos jobs finalizaron en verde. GitHub muestra advertencias deprecadas sobre acciones que solicitan Node.js 20 y se ejecutan con Node.js 24; no afectaron a la conclusión del run, pero conviene actualizar las acciones en un bloque de mantenimiento.
- Con este resultado queda validado el contrato CI del flujo de aprobación Resend y las pruebas mock de interfaz incluidas en `static-checks`. No demuestra un envío real a Resend ni la entrega de correo.
- Seguridad/costes: `RESEND_SEND_ENABLED` no se ha habilitado; no se han configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; no se ha invocado el envío real, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.
- Pendiente: añadir prueba backend explícita de bandera de envío desactivada y diseñar conciliación segura de `needs_review` antes de considerar reintentos. Mantener el proveedor desactivado.
- Siguiente paso: continuar el hardening de Resend sin credenciales ni envío externo; después revisar el cierre del bloque Resend antes de pasar a Stripe, manteniendo las reglas de autorización y presupuesto 0 €.

## 44. Hardening del orden del gate Resend — 2026-12-22

- Revisión de `supabase/functions/_shared/resend_test.ts`: ya existía una prueba unitaria de `isResendSendEnabled` que exige el valor literal `"true"`; comprueba que `undefined`, vacío, `"false"`, mayúsculas y espacios mantienen el envío desactivado. No se duplicó esa prueba.
- Hallazgo de cobertura: el test unitario acredita la lógica booleana del helper, pero por sí solo no garantiza que la Edge Function compruebe el gate antes de reclamar el borrador o contactar con el proveedor.
- Cambio en `.github/workflows/autonomiq-checks.yml`, commit `c3470489bda59136533d6d2d33bfbafcccbdd213`: el contrato estático ahora verifica el orden de ejecución del gate, la lectura de credenciales, la RPC `approve_and_claim_email` y la llamada `sendResendEmail`. Exige que el gate aparezca antes de los otros tres pasos.
- Verificación de escritura: commit confirmado en `feature/auth-recovery-test`. En la primera consulta de GitHub Actions todavía no aparecía un run asociado; CI pendiente. No afirmar que la nueva aserción haya pasado hasta consultar el run.
- Revisión SQL: `approve_and_claim_email` solo reclama filas en estado `draft`; `finalize_email_send` transforma outcomes inciertos en `needs_review` y solo actualiza filas que estén en `sending`. No existe una ruta de reintento para `needs_review`, lo cual es deliberado para evitar duplicados cuando el proveedor pudo haber aceptado el mensaje.
- Decisión de seguridad: no implementar reintentos ni una transición manual a `draft` sin una conciliación fiable del estado del proveedor. El procedimiento futuro deberá permitir registrar una entrega confirmada o una no-entrega confirmada con evidencia, manteniendo el historial y evitando reenvíos ciegos.
- No se han añadido credenciales, no se ha habilitado `RESEND_SEND_ENABLED`, no se ha llamado a Resend, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.
- Siguiente paso: verificar el CI del commit `c3470489bda59136533d6d2d33bfbafcccbdd213`. Si pasa, cerrar esta prueba de orden del gate y definir el procedimiento de conciliación de `needs_review` antes de dar Resend por terminado.

## 45. CI del hardening del gate Resend — run #232 superado (2026-12-22)

- Commit probado: `c3470489bda59136533d6d2d33bfbafcccbdd213`.
- GitHub Actions run #232, ID `51067828971`: ambos jobs completados con conclusión `success`.
- `static-checks=success`: tests unitarios Deno de seguridad, Gemini y Resend; contrato SQL/privilegios; comprobación de tipos de la Edge Function; estructura HTML y sintaxis JS; integración AI Manager; validación Playwright de navegador y pruebas AI Manager; artefacto de captura.
- `deployed-test-smoke=success`: smoke live de Edge Function y persistencia de preferencias en AUTONOMIQ-TEST.
- `Run authenticated Gemini and database integration test=skipped`: continúa sin validar el E2E autenticado Gemini/DB.
- La nueva aserción estática que exige que el gate Resend se ejecute antes de leer credenciales, reclamar el borrador y llamar al proveedor ha pasado dentro de `static-checks`.
- No se habilitó Resend, no se configuraron credenciales, no se envió correo real, no se activó facturación ni se tocó producción.
- Estado: hardening del orden del gate validado en CI. Sigue pendiente diseñar y probar una conciliación segura de `needs_review` antes de habilitar envíos o reintentos.
- Siguiente paso: inspeccionar el flujo de estados y los mecanismos de auditoría para definir una conciliación sin reenvíos ciegos; mantener el proveedor desactivado.


## 46. Validación autenticada Gemini y corrección de URL TEST — 2026-12-22

- Rama: `feature/auth-recovery-test`. Commit de código/workflow: `2b38a664e5091f445290e9ef258386781e2612bd` (`[run-gemini-test] Document explicit Free Tier integration-test trigger`).
- El primer intento del run #233 falló en `Verify live AUTONOMIQ-TEST preference persistence` con `Invalid path specified in request URL`; por la secuencia del job, la prueba Gemini quedó omitida.
- El usuario actualizó el secreto GitHub `AUTONOMIQ_TEST_SUPABASE_URL` con la URL base confirmada del proyecto AUTONOMIQ-TEST: `https://agizfwkfguahrkjxedrc.supabase.co`. No se expusieron claves ni contraseñas.
- Se reejecutaron únicamente los jobs fallidos del run #233 (run ID `51072316375`), intento 2. Resultado final consultado en GitHub: `static-checks=success` y `deployed-test-smoke=success`.
- En el job live del intento 2: smoke de Edge Function = success; persistencia de preferencias con login/re-login = success; prueba autenticada Gemini y base de datos = success. La prueba Gemini ya no quedó omitida y completó correctamente en AUTONOMIQ-TEST.
- Conclusión: queda validada la integración básica autenticada Gemini/DB en TEST, bajo la variable explícita `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. No equivale a validación de robustez completa ni autorización para producción.
- Los controles estáticos también finalizaron en success. No se modificó `main`, no hubo merge ni despliegue a producción.
- Resend sigue sin credenciales `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, con `RESEND_SEND_ENABLED` desactivado; no se invocó el envío ni se mandó correo. No se habilitó facturación ni se activó ningún servicio de pago.
- Siguiente paso: completar la revisión final de robustez/i18n de la rama y el procedimiento de conciliación `needs_review` de Resend. Mantener el proveedor desactivado; no pasar a Stripe hasta cerrar Resend y obtener autorización para cualquier acción externa.


## 47. Diseño de conciliación segura de Resend — 2026-12-22

- Rama revisada: `feature/auth-recovery-test`. No se modificó código ni se activó envío.
- Revisión de `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/resend.ts`, sus pruebas y la migración `202612210001_email_outbox.sql`.
- Estado actual: resultados de red/5xx/respuesta ilegible se marcan `needs_review`; el borrador deja de ser reclamable por `approve_and_claim_email`, que solo acepta `draft`. Esto evita un reenvío ciego, pero aún no existe flujo de conciliación.
- El sistema genera una clave estable `autonomiq-email-<email_id>` y la envía como `Idempotency-Key`. La documentación oficial de Resend indica que la retención de claves es de 24 horas; repetir la misma petición y clave dentro de la ventana devuelve el resultado original, mientras que no se debe confiar en esa garantía después de expirar. La API ofrece consulta por ID de email, pero no se identificó un endpoint de búsqueda por clave de idempotencia.
- Decisión de diseño: no reabrir `needs_review` como `draft` ni reenviar a ciegas. Dentro de la ventana documentada podría diseñarse una recuperación controlada con el payload original inmutable y la misma clave, previa comprobación de elegibilidad. Fuera de ventana, resolver mediante evidencia verificable (ID/evento del proveedor) o mantener bloqueo y escalar a revisión humana.
- Pendiente antes de implementar: comprobar la política exacta de retención/consulta de eventos y el contrato de webhooks de Resend; definir persistencia de eventos con verificación de firma, deduplicación, asociación inequívoca al outbox y RPC de conciliación service-role-only. Añadir pruebas de ventana expirada, eventos duplicados/fuera de orden, identidad de tenant y ausencia de reenvío.
- No se configuró `RESEND_API_KEY`, `RESEND_FROM_EMAIL` ni `RESEND_SEND_ENABLED`; no se llamó a Resend ni se envió correo. Sin cambios en `main` ni producción.
- Siguiente paso: diseñar y probar el contrato de eventos/webhook y la RPC de conciliación en tests locales/mocks antes de aplicar migraciones o desplegar a AUTONOMIQ-TEST.


## 48. Contrato de webhook y pruebas de conciliación — 2026-12-22

- Investigación documental oficial de Resend:  - Las solicitudes de webhook incluyen los headers `svix-id`, `svix-timestamp` y `svix-signature`; la firma debe verificarse contra el cuerpo HTTP crudo, antes de parsearlo. Referencia: https://resend.com/changelog/managing-webhooks-via-api
  - Resend documenta eventos `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`; los eventos incluyen `data.email_id`. Referencias: https://resend.com/migrate/postmark y https://resend.com/changelog/webhook-event-visibility
  - La clave de idempotencia se conserva 24 horas y requiere misma clave y mismo payload para devolver el resultado original. Referencia: https://resend.com/changelog/idempotency-keys
- Implicaciones de diseño:
  1. Endpoint de webhook separado del endpoint autenticado de usuario; solo POST, tamaño máximo, secreto `RESEND_WEBHOOK_SECRET`, validación de firma sobre bytes originales y tolerancia temporal/replay conforme a Svix.
  2. Persistir eventos verificados en una tabla de auditoría con unicidad por `svix-id`; duplicados deben responder 2xx sin volver a aplicar efectos. No almacenar secretos ni cuerpos completos innecesarios.
  3. Validar estrictamente tipo, `data.email_id`, destinatario y timestamp. Aplicar transiciones de estado monotónicas y no permitir que eventos tardíos reviertan un estado más avanzado.  4. Para asociar un evento futuro a un borrador de AUTONOMIQ de forma inequívoca, incluir un tag de correlación estable derivado del UUID del outbox en el payload de envío y validar ese tag en el webhook. No correlacionar únicamente por destinatario/asunto/fecha.
  5. Los eventos `email.sent`/consulta por ID pueden aportar evidencia de aceptación; `email.delivered` aporta evidencia de entrega al servidor receptor. `bounced`/ `complained` deben registrarse como resultados separados, sin reintentar automáticamente.
  6. Los registros `needs_review` antiguos sin ID/tag verificable no se deben autoasociar ni reenviar; permanecen bloqueados para revisión.
  7. La recuperación idempotente solo puede considerarse dentro de las 24 horas documentadas, con payload inmutable y misma clave. Fuera de ventana, no reintentar automáticamente.
- Plan de pruebas sin proveedor real:
  - firma válida/inválida/ausente, cuerpo alterado, timestamp fuera de ventana;
  - evento repetido (mismo `svix-id`), IDs de proveedor desconocidos y tag ausente/malformado;  - eventos duplicados y fuera de orden (`sent`, `delivered`, `bounced`, `complained`);
  - aislamiento entre compañías, RPC no invocable por authenticated/anon y límites de tamaño;
  - `needs_review` antiguo no se autoasocia ni se reenvía; reintento solo en caso explícitamente elegible, dentro de ventana, con payload/key idénticos.
- Estado: diseño y plan documentados; no se ha creado endpoint, migración ni código de webhook. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha creado webhook en Resend ni se han realizado llamadas reales. Envío continúa desactivado.
- Siguiente paso: implementar primero pruebas unitarias puras para validación/correlación y diseñar la migración de auditoría/RPCs; revisar permisos y tests estáticos antes de cualquier aplicación en AUTONOMIQ-TEST.


## 49. Validador de eventos Resend y primera CI — 2026-12-22

- Rama confirmada: `feature/auth-recovery-test`; HEAD actual de código: `67c7c4bd5667f6b101ed0e7ef5ef163b554be6c5`.
- Archivos añadidos:
  - `supabase/functions/_shared/resend_webhook.ts`: parser puro para los cinco eventos de correo acordados; valida tipo, fecha, `data.email_id`, destinatario único y tag de correlación `autonomiq_outbox_id`. La función deja explícito que la verificación criptográfica Svix debe ocurrir antes de invocarla.
  - `supabase/functions/_shared/resend_webhook_test.ts`: pruebas para evento válido, tipo no permitido, envoltorio/fecha inválidos, ID ausente, múltiples destinatarios, tag ausente/malformado y destinatario inválido.
- Workflow `.github/workflows/autonomiq-checks.yml` actualizado para incluir `resend_webhook_test.ts` en la ejecución Deno.
- Commits:
  - `538ff62c5d5edb7a67315676cce58c70efdbbac5` — parser.
  - `91fd31733370dd59a7f09563119819e7a09e9dd7` — pruebas.
  - `67c7c4bd5667f6b101ed0e7ef5ef163b554be6c5` — workflow.
- CI #235, run ID `51074122306`: `static-checks=success`, incluyendo pruebas Deno (nuevas incluidas), contrato de privilegios, deno check, validación HTML/JS y Playwright navegador. `deployed-test-smoke=failure` únicamente en el paso de persistencia de preferencias; el smoke de Edge Function fue success y Gemini/DB quedó skipped por dependencia del job. No se debe declarar el workflow completo verde.
- No se ha añadido todavía verificación Svix, endpoint webhook, migración de eventos, correlación en el payload de envío ni RPC de conciliación. El parser es una primera capa y no debe usarse como endpoint público sin firma verificada.
- No se configuraron secretos, no se creó webhook en Resend ni se enviaron correos. Envío sigue desactivado; sin cambios en producción ni en `main`.
- Pendiente inmediato: investigar el fallo del test de persistencia de preferencias del run #235 sin repetir ni modificar pruebas exitosas innecesariamente; después diseñar la verificación Svix y ampliar pruebas de transiciones/deduplicación antes de migrar.


## 50. Diagnóstico del fallo de persistencia en CI #235 — 2026-12-22

- Se descargaron los logs del job fallido `deployed-test-smoke` (job ID `157702017917`) del run #235 (`51074122306`).
- Resultado exacto: `tests/deployed-user-preferences.spec.cjs:50` esperaba `saved.interface_language === "es"`, pero la consulta inmediatamente posterior al `upsert` devolvió `"en"`. El login inicial y la consulta previa no fallaron; el smoke de Edge Function pasó. La integración autenticada Gemini/DB se omitió por la dependencia fallida.
- Revisados el test y la migración `202612200003_user_interface_preferences.sql`: la tabla tiene RLS habilitado, políticas SELECT/INSERT/UPDATE limitadas a `auth.uid() = user_id`, y grants SELECT/INSERT/UPDATE a authenticated. El test usa el mismo user_id autenticado y hace upsert con `onConflict: user_id`.
- Diagnóstico acotado: el fallo está en la persistencia efectiva del upsert (o en la configuración/esquema/políticas desplegadas en AUTONOMIQ-TEST), no en el inicio de sesión ni en la lectura inicial. Los logs no muestran error PostgREST explícito; no se debe atribuir todavía a una política concreta sin inspección de solo lectura del entorno.
- Precaución: el test muta la preferencia de la cuenta TEST y restaura el valor previo en `finally`; no se ha repetido porque no conviene volver a mutar una cuenta real hasta aislar la causa. No se han ejecutado SQL de escritura ni cambios en Supabase.
- No se modificó código ni se desplegó nada en este bloque. Producción y `main` siguen intactas; Resend continúa desactivado.
- Siguiente paso: inspección estrictamente de solo lectura en AUTONOMIQ-TEST de definición de tabla, triggers, políticas efectivas, grants y migraciones aplicadas; después preparar un test aislado con usuario/registro desechable y limpieza controlada, sin tocar la preferencia habitual de la cuenta.


## 51. Inspección parcial de privilegios de user_preferences — 2026-12-22

- El usuario compartió el resultado de `information_schema.role_table_grants` para `public.user_preferences` en AUTONOMIQ-TEST.
- Confirmado: `authenticated` dispone de SELECT, INSERT y UPDATE, por lo que la ausencia de esos grants no explica por sí sola el fallo de upsert.
- Hallazgo de hardening: aparecen privilegios adicionales TRUNCATE, REFERENCES y TRIGGER concedidos a `anon` y/o `authenticated`. No son necesarios para la función de preferencias. Antes de revocarlos se debe revisar el conjunto completo de grants efectivos y el modelo de permisos esperado; no ejecutar cambios todavía.
- Pendiente de evidencia: salida de consulta de políticas RLS (incluyendo `polcmd`, `USING` y `WITH CHECK`) y salida de triggers de la tabla. Sin esas salidas no se puede atribuir el fallo a una política o trigger.
- No se ejecutó SQL de escritura ni se modificó Supabase. Producción intacta.
- Siguiente paso: obtener las salidas de políticas y triggers; después proponer una migración mínima de privilegios y/o corrección RLS sustentada en evidencia, validarla en CI y aplicar solo en AUTONOMIQ-TEST con autorización.

- Ampliación de sección 51: el usuario compartió las políticas RLS efectivas de AUTONOMIQ-TEST. Se confirman SELECT (r) con `USING user_id = auth.uid()`, INSERT (a) con `WITH CHECK user_id = auth.uid()`, y UPDATE (w) con ambas expresiones. No se observa una anomalía en esas tres políticas; aún falta consultar triggers.

- Resultado de triggers recibido el 2026-12-22: consulta a `information_schema.triggers` para `public.user_preferences` devolvió `Success. No rows returned`. No hay triggers visibles en esa tabla; por tanto, un trigger de tabla no explica el valor revertido.
- Con los grants y políticas RLS ya revisados, todavía no se ha identificado la causa del upsert que devuelve `interface_language = 'en'`. No se ha modificado la base de datos ni repetido el test que muta la cuenta.

- Ampliación del diagnóstico: el usuario compartió columnas efectivas de `public.user_preferences`: `user_id uuid NOT NULL`, `interface_language text NOT NULL DEFAULT 'en'::text`, `updated_at timestamptz NOT NULL DEFAULT now()`. Coinciden con la estructura principal definida por la migración. Aún falta confirmar constraints e índices desplegados; no se ha identificado la causa del upsert.

- Índices/constraints: el usuario compartió el resultado visible de `pg_indexes`; existe `user_preferences_pkey`, índice UNIQUE B-tree sobre `user_id`, compatible con `ON CONFLICT (user_id)`. La captura muestra únicamente el resultado de índices (1 fila), no el resultado de `pg_constraint`; las constraints siguen pendientes de confirmar.

- Cierre de inspección de constraints (2026-12-22): el usuario compartió `pg_constraint`. Se confirma CHECK de `interface_language` limitado a `en/es/fr/it/de`, PRIMARY KEY sobre `user_id` y FOREIGN KEY a `auth.users(id) ON DELETE CASCADE`. Junto con las columnas, grants básicos, políticas RLS, ausencia de triggers e índice UNIQUE, la estructura observada coincide con el diseño esperado.
- Conclusión: no hay anomalía estructural evidente en `user_preferences` que explique el fallo CI #235. La causa sigue sin identificarse; no se deben revocar privilegios adicionales ni modificar políticas/migraciones por conjetura. No se repitió el test live porque altera temporalmente la preferencia de la cuenta AUTONOMIQ-TEST.
- Próximo paso técnico: inspeccionar el contrato real de la respuesta PostgREST del `upsert` en el test (capturar status/error y representación devuelta con `.select()`), y revisar que el test está usando el mismo proyecto, clave publishable y usuario esperado. Diseñar la instrumentación para que siempre restaure la preferencia previa en `finally`; ejecutar solo en AUTONOMIQ-TEST y con autorización del usuario.

## 52. Instrumentación del upsert de preferencias y protección de ejecución live — 2026-12-22

- En `tests/deployed-user-preferences.spec.cjs`, el upsert de prueba ahora solicita la representación devuelta por PostgREST mediante `.select("user_id, interface_language, updated_at").single()` y valida explícitamente que la fila devuelta corresponde al usuario autenticado y contiene `interface_language: "es"`. La lectura independiente posterior también valida usuario e idioma, separando el resultado del upsert de la lectura subsiguiente.
- Commit del test: `2ebd80b322004510748fce0dfee155510e05a818`.
- En `.github/workflows/autonomiq-checks.yml`, la prueba live de persistencia queda protegida por un disparador explícito: ejecución manual (`workflow_dispatch)) o push cuyo mensaje contenga `[run-preferences-test]`. Esto evita que cada push de desarrollo modifique temporalmente la preferencia de la cuenta AUTONOMIQ-TEST.
- Commit del workflow: `98ecff437647f3715cf153f0adffa754ab552950`.
- CI #238, run ID `51076109421`, iniciado para el commit del workflow; estado observado al registrar: queued. No se ha ejecutado la prueba live de preferencias en este cambio, porque el mensaje de commit no contiene el marcador y no se solicitó ejecutar manualmente.
- No se ha modificado la base de datos, no se ha repetido el test que muta la preferencia, no se han usado secretos fuera de GitHub Actions y producción/main permanecen intactas.
- Próximo paso: esperar/consultar CI #238; si los controles estáticos pasan, revisar el diff y, cuando el usuario autorice expresamente, lanzar el test live con `[run-preferences-test]` o workflow_dispatch. Confirmar que el bloque `finally` restaura y verifica la preferencia original.

- Resultado CI #238: run `51076109421` completado con conclusión `success`. `static-checks=success` (incluye tests Deno, type-check, validaciones HTML/JS y Playwright AI Manager); `deployed-test-smoke=success` (smoke Edge Function AUTONOMIQ-TEST).
- Confirmado en pasos del job: `Verify live AUTONOMIQ-TEST preference persistence=skipped`, tal como se pretendía al exigir disparador explícito; la prueba de Gemini/DB también quedó skipped. Por tanto, este CI valida los cambios estáticos y smoke, pero NO resuelve aún el fallo live de persistencia.
- Próximo paso: revisión explícita del usuario antes de disparar la prueba live con `[run-preferences-test]`. El test restaura la preferencia anterior en `finally`, pero no se ejecutará hasta autorización expresa.

- Ejecución autorizada CI #239, run ID `51076499034`, commit `fe6b77ca4d287c200f16b7e3e3b7e043b5af5b58`: el paso live `Verify live AUTONOMIQ-TEST preference persistence` terminó en SUCCESS; log confirma `1 passed (3.9s)`. Smoke Edge Function también terminó success (2 tests passed).
- La prueba instrumentada recibió y validó la fila del upsert con `interface_language: "es"`, realizó lectura inmediata y recuperación tras cerrar sesión/iniciar sesión de nuevo; el test completó el bloque `finally` de restauración sin fallar. No se puede afirmar por ello que se haya demostrado cada escritura de restauración (el bloque actual no comprueba su resultado).
- El job `deployed-test-smoke` está completado success. En la última consulta, `static-checks` seguía in_progress, por lo que la conclusión global de CI #239 aún está pendiente. No declarar CI completo verde hasta verificarlo.
- El fallo previo de CI #235 no se ha reproducido. Como la prueba actual pasó sin cambios de esquema/RLS, la causa original permanece sin demostrar; posible intermitencia o diferencia de respuesta PostgREST, no atribuir a una causa concreta.
- Próximo paso: verificar conclusión final de CI #239 y mejorar el `finally` para comprobar explícitamente la restauración de la preferencia previa, sin volver a mutar la cuenta innecesariamente.

- Cierre final CI #239: consulta posterior confirma workflow `completed`, conclusión global `success`; ambos jobs `static-checks` y `deployed-test-smoke` terminaron success. Run: https://github.com/ikerato/Autonomiq/actions/runs/51076499034.

## 53. Verificación explícita de limpieza del test de preferencias — 2026-12-22

- Se modificó `tests/deployed-user-preferences.spec.cjs` para que el bloque `finally` compruebe el resultado de restaurar la preferencia anterior y realice una lectura posterior que verifique el valor original. Si no existía fila antes del test, comprueba el borrado y la ausencia posterior de la fila temporal.
- Los errores de la prueba principal y los errores de limpieza se conservan conjuntamente mediante `AggregateError`, evitando ocultar el fallo original cuando también falla la restauración. También se comprueba el cierre de sesión.
- Commit del test: `41f2ec2ecd6f1ac429bfe1bd3aa9bd1cd05c95d8`.
- No se ha ejecutado de nuevo el test live ni se ha vuelto a modificar la cuenta AUTONOMIQ-TEST. La nueva verificación de restauración queda pendiente de una ejecución live expresamente autorizada; los controles estáticos/CI determinarán primero que el cambio es válido.
- No se han cambiado migraciones, políticas, secretos, configuración Supabase, envío Resend ni producción. No hay despliegue a producción.
- Siguiente paso: comprobar CI del commit y revisar los resultados. Solo después, solicitar autorización antes de volver a ejecutar el test live que modifica temporalmente la preferencia de la cuenta TEST.
- Resultado CI #240, run ID `51078882025`, commit `41f2ec2ecd6f1ac429bfe1bd3aa9bd1cd05c95d8`: workflow completado con conclusión global SUCCESS. `static-checks=success` y `deployed-test-smoke=success`. Los pasos estáticos de tests Deno de seguridad, contrato de privilegios Resend, deno check, validación HTML/JavaScript, integración AI Manager y Playwright navegador terminaron correctamente.
- La ejecución live de persistencia no se lanzó en este CI; por tanto, el nuevo código de verificación del cleanup estático pasa, pero su comportamiento contra AUTONOMIQ-TEST aún no está validado en vivo. No se repitió la mutación de la preferencia.
- Próximo paso: solicitar autorización explícita antes de ejecutar una vez el test live de preferencias para verificar restauración real. Después, cerrar el diagnóstico y retomar la hoja de ruta de robustez/i18n y Resend.

- Resultado de la ejecución live autorizada CI #241, run ID `51079322152`, commit `e932cc06747ca35158e7158bb19bfe6913a9ee8a`: en AUTONOMIQ-TEST, `Verify live AUTONOMIQ-TEST preference persistence` terminó SUCCESS; logs confirman `1 passed (5.3s)`. El smoke de Edge Function también terminó SUCCESS con `2 passed (1.1s)`.
- La versión mejorada del test ejecutó el cleanup y comprobó mediante lectura posterior que la preferencia anterior quedó restaurada (o que se eliminó la fila temporal si no existía antes). La comprobación live de restauración queda validada.- La prueba autenticada Gemini/DB quedó skipped deliberadamente en este run. En el momento de registrar, `deployed-test-smoke=success` y `static-checks` seguía in_progress; no declarar aún el CI global completado.
- No se ha tocado producción, main, ni se ha activado Resend o cualquier servicio de pago. No se envió correo real.
- Próximo paso: verificar la conclusión final del job static-checks y del CI #241.

- Cierre final CI #241: workflow `51079322152` completado con conclusión global SUCCESS; `static-checks=success` y `deployed-test-smoke=success`. La prueba live de restauración y todos los controles estáticos están verdes.
- La incidencia de cleanup queda cerrada para AUTONOMIQ-TEST. No es necesario volver a ejecutar esta prueba salvo cambios futuros en el flujo de preferencias.
- Siguiente bloque de producto según hoja de ruta: revisión de robustez/i18n pendiente y continuar integración Resend en modo desactivado; no configurar credenciales ni habilitar envíos sin autorización específica.
## 54. Auditoría de cobertura i18n tras CI #241 — 2026-12-22

- Se revisó el workflow activo: `.github/workflows/autonomiq-checks.yml` ejecuta explícitamente `tests/i18n.spec.cjs` junto con AI Manager, validación de solicitudes, contrato de Edge Function y recuperación de cuenta.
- Logs de `static-checks` en CI #241 (`51079322152`) confirman que Playwright ejecutó 12 tests y terminó `12 passed (8.8s)`; el job completo terminó SUCCESS.
- La suite i18n comprueba: políticas/migración de preferencias por usuario y cinco idiomas soportados (en/es/fr/it/de); presencia de todas las claves de diccionario en los cinco idiomas; claves dinámicas; ausencia de literales ingleses en llamadas message/alert/confirm; slug correcto de la Edge Function; textos estáticos y atributos placeholder/aria-label etiquetados; y recuperación de idioma tras cerrar/iniciar sesión con mock de Supabase.
- Resultado: cobertura automatizada de i18n y su flujo principal está verde en CI. Esto no demuestra por sí solo revisión lingüística humana de la calidad de cada traducción ni cobertura de cada pantalla/estado dinámico en navegador real; mantener esos puntos como revisión funcional pendiente si se detectan textos no traducidos.- No se modificó código de producto ni datos de Supabase en esta auditoría. El test live de preferencias ya quedó validado y restauró el valor anterior.
- Próximo bloque técnico: continuar con la implementación del webhook de Resend (parser puro ya existe, pero falta endpoint público con verificación Svix, deduplicación, persistencia de eventos y transiciones monotónicas). Mantener envío desactivado; no configurar secretos ni activar proveedor sin autorización.

## 55. Correlación de correo saliente con eventos Resend — 2026-12-22

- Se actualizó `supabase/functions/_shared/resend.ts` para exigir un `outboxId` válido y enviar a Resend el tag `autonomiq_outbox_id` con el UUID de `email_outbox`. Se mantiene la cabecera de idempotencia existente.
- `supabase/functions/autonomiq-email/index.ts` pasa el ID devuelto por la RPC de claim (`claimed.email_id`) al helper de envío.
- `supabase/functions/_shared/resend_test.ts` verifica el tag y que un ID de correlación ausente se rechaza antes de cualquier llamada de red.
- Commits: helper `54c760332d93a75f91e3c0d905e1898abcc7d334`; tests `cc921dc16a371ff4b4ab4f4c163a719057aaed7e`; integración `526c85f49cb2532ae80eb529052ac647729ac477`.
- Aún no se ha creado ni desplegado el endpoint webhook ni la migración de eventos. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend y no se ha enviado correo real. El gate `RESEND_SEND_ENABLED` permanece sin activar.
- Próximo paso: comprobar CI de los commits y, si pasa, implementar la recepción pública con verificación Svix sobre el cuerpo crudo, límite de tamaño, deduplicación persistente y RPC de transición monotónica validando UUID/tag, provider email ID y destinatario. Aplicar migración solo en AUTONOMIQ-TEST tras revisión/permiso; no producción.

## 56. Verificación criptográfica de webhooks Svix — 2026-12-22

- Se añadió `supabase/functions/_shared/resend_webhook_signature.ts`, que usa la biblioteca oficial `npm:svix@2.11.2` para verificar firma y timestamp mediante `Webhook.verify(rawBody, headers)`. Se exige secreto y los tres headers `svix-id`, `svix-timestamp`, `svix-signature`; el helper falla cerrado y limita el cuerpo a 256 KB. El SDK aplica su tolerancia temporal predeterminada de cinco minutos.
- Se añadió `resend_webhook_signature_test.ts`: firma válida, modificación del cuerpo, firma inválida, secreto ausente, timestamps antiguos/futuros, headers ausentes y payload excesivo.
- Workflow actualizado para ejecutar los nuevos tests Deno.
- Commits: helper `42661d0c7fdc8343679c102e1819efab8a3b5569`; tests `515671fb72568ebc4020c658d41b8a3b172f0577`; CI `1e4b159cac75fad6c8508d5af6c6ae9260352f30`.
- CI #? run ID `51080684689`: `static-checks=success` y `deployed-test-smoke=success`. Static checks ejecutó los tests Deno de firma, validación de tipos, contratos y Playwright; todos los pasos completados correctamente.
- CI #242 run ID `51080091434` también terminó SUCCESS: correlación de outbox en envío, tests y smoke TEST. Dos runs anteriores de commits intermedios fallaron porque aún no incluían el campo requerido `outboxId`; el commit posterior integrador corrigió el contrato y pasó CI.
- Referencias oficiales consultadas: documentación Svix sobre verificación con librería oficial, cuerpo raw y tolerancia de timestamp (https://docs.svix.com/receiving/verifying-payloads/how); paquete oficial fijado a versión 2.11.2 (https://www.npmjs.com/package/svix).
- No se ha creado el endpoint público, migración de eventos, ni persistencia/deduplicación. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend, no se ha desplegado función ni enviado correo. No se ha activado `RESEND_SEND_ENABLED`.
- Próximo paso: diseñar y probar migración/RPC service-role-only para guardar `svix-id` idempotente y reconciliar eventos con `email_outbox` usando `outboxId`, provider ID y recipient; luego crear endpoint público que verifique firma antes de parsear y persista evento atómicamente. No ejecutar migración ni desplegar sin autorización expresa.

## 57. Ledger privado de eventos webhook Resend — 2026-12-22

- Se añadió migración pendiente `supabase/migrations/202612220004_resend_webhook_events.sql` (commit `423167e51de204a32ac585e82b337dc0e88497cf`). No se ha aplicado en Supabase.
- La migración añade `email_outbox.delivery_status` separado del estado de envío y una tabla `resend_webhook_events` con `svix_id` como clave primaria para deduplicación, tipo, provider email ID, outbox UUID, fecha del evento y estado de procesamiento.
- Las RPC service-role-only registran eventos, comprueban outbox UUID + provider ID + destinatario actual, y reconcilian eventos que lleguen mientras el envío siga en estado `sending`. Estados monotónicos: delivered no retrocede a delayed/sent; bounced no se degrada a delivered; complained prevalece. El destinatario se mantiene temporalmente solo para eventos pendientes y se borra al procesar/ignorar; no se guarda el payload original.
- Tabla sin acceso para public/anon/authenticated, RLS activado, ejecución de RPC restringida a service_role. El SQL aún requiere revisión de diseño y ejecución de tests contra PostgreSQL real antes de aplicarlo.
- Se añadió `tests/resend-webhook-migration-contract.spec.cjs` (commit `91bad82beaba0a2bdd65861f2211896b8e50f2b6`) y se incorporó al workflow (commit `e7f60f879d66c23fb097a51473057646e9335374`). Primer CI del contrato falló por una aserción de test con nombre de variable incorrecto (`provider_message_id` frente a `stored_provider_id`), no por ejecución SQL. La aserción se corrigió en commit `fa13f30de99d0e661dcfb7e04dd9f7d3b878b780`; su CI está pendiente de aparecer/terminar.
- CI de la migración base (#? run `51081342096`) terminó SUCCESS en static-checks y deployed-test-smoke, pero el smoke no aplica ni ejecuta migraciones nuevas.
- Aún no existe endpoint Edge Function público, no se ha aplicado la migración, no se han configurado secretos/webhook en Resend ni activado envíos. No hay despliegue ni cambios en producción.
- Próximo paso: confirmar CI corregido; realizar revisión SQL de transacciones/privilegios/retención y agregar pruebas de transición/deduplicación. Después implementar endpoint que lea cuerpo raw, verifique Svix antes de parsear, llame la RPC de registro y, tras finalizar un envío, ejecute reconciliación de eventos pendientes. Aplicación de migración solo en AUTONOMIQ-TEST con autorización expresa.

## 58. Endpoint de recepción de webhooks Resend — 2026-12-22

- Se añadió `supabase/functions/resend-webhook/index.ts` (commit `752b35294689d0f1730368e8180f7a8509be9683`). Solo acepta POST JSON, lee el cuerpo mediante stream con límite de 256 KB, verifica Svix sobre el cuerpo raw antes de parsear, valida el evento y usa exclusivamente la service-role key en servidor para llamar a las RPC. No devuelve detalles internos.
- Se configuró `[functions.resend-webhook] verify_jwt = false` en `supabase/config.toml` (commit `8bafedcb10b111041b95e050c9ba6a3186c0ec12`), porque Resend autentica con firma Svix y no con JWT de Supabase. La firma se verifica obligatoriamente dentro de la función.
- Tras guardar un evento, el endpoint llama a `reconcile_pending_resend_events`, incluso si es un duplicado idéntico, para permitir recuperar eventos que llegaron antes de que el envío terminara. Tras finalizar un envío como `sent`, `autonomiq-email` llama también a esa RPC (commit `61fc35b00934797adb41d6feb8bcb163538a7716`). Un fallo de conciliación no provoca reenvío del correo.
- Se endureció la migración `202612220004_resend_webhook_events.sql` para guardar SHA-256 del cuerpo y rechazar un mismo `svix-id` reutilizado con un payload diferente (commit `37da9583dc1d491cd593e0c4c73af64832ce4a19`; versión SQL reconstruida y corregida en `5daaced1de50c2045842e192b52607f9eaa5b4a5`). El hash no permite reconstruir el cuerpo; no se almacena el payload raw. El parser exige ahora UUID válido en el tag outbox para evitar llamadas SQL inválidas (commit `e5a08682f6414371dc1d647f5222522d3e5ff9f3`).
- Tests de contrato añadidos para migración y endpoint, y workflow ampliado para ejecutarlos y hacer `deno check` de la nueva función. Commits de tests/workflow: `49d716e909771940d159206f74641273c2a8000f`, `fc63a456f25c591b8d35cbac1d9b58b1bb1ea6dd`, `8cfc3744d0c6f269f1d0c0f65b5697145913cfa1`, `bb5bebb00f9cc482b326d5f78f6f53b0170b2df5`, `43a7a7b36c41e59a3441b7100f8aa6ff70248558`.
- CI de iteraciones intermedias detectó errores reales en los tests de contrato (assert no importado y aserción incorrecta); se corrigieron. CI run `51084491675` terminó SUCCESS: `static-checks=success` y `deployed-test-smoke=success`. Pasaron ambos contratos de webhook, tests Deno de firma/parser, contratos de privilegios, `deno check` de las Edge Functions, validación HTML/JS y Playwright/AI Manager. El smoke TEST también pasó, pero no aplica la nueva migración ni despliega el webhook.
- No se ha aplicado la migración en Supabase, no se ha desplegado la función, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha creado endpoint en el panel de Resend ni activado `RESEND_SEND_ENABLED`. No se ha enviado correo real ni tocado producción.
- Pendiente antes de activar: CI completo verde; revisión/ejecución de migración en AUTONOMIQ-TEST solo con autorización expresa; pruebas de integración reales de webhook con evento firmado y registros de prueba; configurar el secreto y registrar endpoint en Resend únicamente con autorización. Después, verificar eventos entregados/retrasados/rebotados/quejas y retención/limpieza de eventos pendientes.


## 59. Aplicación y verificación de la migración del ledger Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario ejecutó en SQL Editor de Supabase la migración `supabase/migrations/202612220004_resend_webhook_events.sql` con el proyecto AUTONOMIQ-TEST seleccionado. Supabase devolvió `Success. No rows returned`; el resultado se confirmó después mediante consultas de solo lectura.
- Estructura: `public.resend_webhook_events` existe y `public.email_outbox.delivery_status` existe.
- Seguridad: RLS está activado en `resend_webhook_events`.
- RPC: `record_resend_webhook_event` y `reconcile_pending_resend_events` existen; `service_role` puede ejecutarlas y `authenticated` no puede ejecutarlas. No se consultaron en este bloque los privilegios de ejecución de `anon`/PUBLIC, por lo que no se amplía la conclusión más allá de los roles comprobados.
- Grants de tablas observados en `information_schema.role_table_grants`: `authenticated` conserva únicamente `SELECT` sobre `email_outbox`; `service_role` conserva los privilegios operativos completos sobre `email_outbox` y `resend_webhook_events`; para `resend_webhook_events` no aparecen grants de `anon` ni `authenticated`. El propietario `postgres` mantiene los privilegios propios de administración.
- Conclusión: la migración está aplicada en AUTONOMIQ-TEST y las estructuras, RLS y permisos consultados coinciden con el diseño esperado. Esto no demuestra todavía la recepción end-to-end de un webhook firmado ni la conciliación real de eventos.
- No se ha desplegado `resend-webhook` durante este bloque, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado un endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED` ni se ha enviado correo. No se ha tocado producción, no se ha activado facturación y no se ha hecho merge.
- Siguiente paso: auditar el estado real de la Edge Function `resend-webhook` en la rama y comparar con lo desplegado en AUTONOMIQ-TEST; después preparar un despliegue exclusivo en TEST y una prueba de webhook firmado con datos controlados. Mantener el envío saliente desactivado y no configurar secretos ni registrar el endpoint sin autorización expresa.

## 60. Preparación del despliegue controlado de resend-webhook — 2026-12-22

- Rama: `feature/auth-recovery-test`. Se creó `.github/workflows/deploy-resend-webhook-test.yml` para desplegar exclusivamente la Edge Function `resend-webhook` en AUTONOMIQ-TEST (project ref fijo `agizfwkfguahrkjxedrc`). Commit inicial del workflow: `032bbf03e4e3ef7dd7a9dc07f2c00ecf0d9ff598`.
- Se detectó una limitación de GitHub: `workflow_dispatch` no permite lanzar manualmente el workflow mientras el archivo no exista en la rama predeterminada. No se modificará `main` para resolverlo.
- Para mantener el despliegue disponible solo desde la rama de trabajo y conservar una aprobación explícita, el workflow se cambió a disparador `push` exclusivo de `feature/auth-recovery-test`, y el job solo se ejecuta cuando el mensaje del commit contiene exactamente el marcador `[deploy-resend-webhook-test]`. Commit de este hardening: `da015360725537e945ab4a8f3029f847ec55cb89`. Lectura posterior confirmó el contenido actualizado.
- Antes de desplegar, el workflow comprueba la rama, la configuración `verify_jwt = false`, la presencia del endpoint, helpers y migración. Después usa Supabase CLI y el secreto GitHub `SUPABASE_ACCESS_TOKEN`; despliega únicamente `resend-webhook` en el project ref TEST fijado. No aplica migraciones, no cambia secretos de Supabase y no configura Resend.
- Estado: workflow preparado y verificado por lectura; no se ha disparado ni probado una ejecución de despliegue. La existencia del workflow no demuestra que el secreto `SUPABASE_ACCESS_TOKEN` esté presente o sea válido.
- Seguridad: no se ha desplegado la función, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED`, no se ha enviado correo, no se ha tocado producción ni se ha modificado `main`.
- El usuario confirmó que el secreto GitHub Actions `SUPABASE_ACCESS_TOKEN` existe y autorizó expresamente desplegar únicamente `resend-webhook` en AUTONOMIQ-TEST. No se ha leído ni expuesto el valor del secreto.
- Este commit incluye el marcador de activación `[deploy-resend-webhook-test]`; por el diseño del workflow, al publicarse en la rama autorizada inicia el despliegue de una sola Edge Function al proyecto TEST. No aplica migraciones ni configura secretos.

## 61. Despliegue de resend-webhook en AUTONOMIQ-TEST — 2026-12-22

- El usuario confirmó la existencia del secreto GitHub Actions `SUPABASE_ACCESS_TOKEN` y autorizó expresamente desplegar únicamente la Edge Function `resend-webhook` en AUTONOMIQ-TEST. El valor del secreto no se leyó ni se expuso.
- Primer intento, run GitHub Actions `51089760103`: falló en el paso de despliegue porque Supabase CLI exigía confirmación no interactiva (`--yes`). Los controles previos de rama, configuración y archivos sí pasaron. El log confirmó que no se modificó el proyecto en ese intento.
- Se corrigió el workflow `.github/workflows/deploy-resend-webhook-test.yml` para añadir `--yes` a la orden de despliegue. Commit: `b462789b66042b123a177420f0613a0d165b1f8f`. La lectura posterior confirmó la orden actualizada.
- Segundo intento, run `51089916602`: conclusión global `success`. El log confirma: `Confirmed by --yes: Deploy 1 Function`; se cargaron `index.ts`, `_shared/resend_webhook_signature.ts` y `_shared/resend_webhook.ts`; Supabase confirmó `Deployed Functions ...: resend-webhook` para el proyecto `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST).
- Resultado: la Edge Function `resend-webhook` está desplegada en AUTONOMIQ-TEST. El despliegue no aplicó migraciones ni desplegó otras funciones. La migración de eventos ya constaba aplicada y verificada en la sección 59.
- No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado el endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED`, no se ha configurado `RESEND_API_KEY`/`RESEND_FROM_EMAIL` ni se ha enviado correo. Por tanto, el endpoint aún no está listo para aceptar webhooks firmados de Resend y no se ha validado recepción end-to-end. Producción y `main` permanecen intactas.
- Pendiente inmediato: comprobar el estado de CI general del commit de despliegue; después preparar, con autorización específica, la configuración del secreto de firma y una prueba controlada de webhook firmado. Mantener el envío saliente desactivado.

## 62. Prueba real de envío Resend en AUTONOMIQ-TEST — 2026-12-22

- Se confirmó la recepción en la interfaz de AUTONOMIQ-TEST del borrador de prueba con destinatario `autonomiq.contact@gmail.com`, asunto `Prueba tecnica AUTONOMIQ` y cuerpo exacto `Este es un único correo de prueba para verificar la integración de Resend con AUTONOMIQ-TEST.`.
- El usuario habilitó temporalmente el secreto `RESEND_SEND_ENABLED=true` en los Secrets de Supabase TEST para ejecutar la prueba única previamente autorizada. La Edge Function `autonomiq-email` estaba desplegada en TEST con el bloqueo temporal de un solo mensaje: comprueba destinatario vinculado, asunto, texto exacto y ausencia de HTML, y vuelve a comprobar los campos reclamados justo antes de llamar a Resend.
- AUTONOMIQ mostró `Correo enviado correctamente`. Después, el usuario aportó captura de Gmail donde aparece el mensaje recibido en la bandeja de entrada, remitente `AUTONOMIQ Test <onboarding@resend.dev>`, asunto correcto y cuerpo coincidente. Esto acredita un envío y recepción reales para este único caso de prueba.
- Alcance: valida el flujo básico de envío de un correo desde AUTONOMIQ-TEST a la cuenta de prueba. No valida campañas, envío a clientes, entregabilidad con dominio propio, reputación del remitente, respuestas entrantes ni operación de producción.
- Seguridad pendiente de cierre: tras la prueba se indicó eliminar `RESEND_SEND_ENABLED` de Supabase TEST para volver a bloquear el envío. A la hora de esta actualización, el usuario aún no ha confirmado su eliminación. No enviar más correos ni volver a pulsar aprobación. Antes de continuar con otras pruebas de envío, comprobar que el secreto está ausente.
- No se ha tocado producción, no se ha habilitado facturación ni se ha contratado un dominio. No se ha hecho merge.
- Siguiente paso: confirmar eliminación de `RESEND_SEND_ENABLED`; después mejorar el diseño visual de la tarjeta de correo y su confirmación, sin modificar la lógica de autorización, idempotencia ni el bloqueo del envío. Mantener el gate desactivado durante el rediseño.

## 63. Cierre del gate de envío tras la prueba Resend — 2026-12-22

- El usuario confirma que ha eliminado el secreto `RESEND_SEND_ENABLED` de Supabase AUTONOMIQ-TEST después de recibir el correo de prueba.
- Se registra como confirmación del usuario; no se ha consultado directamente el panel de Secrets desde esta sesión. El gate debe considerarse desactivado según esa confirmación.
- No realizar más envíos ni activar de nuevo el secreto durante el rediseño de la interfaz. Cualquier futura prueba de envío requerirá autorización específica y comprobación de destinatario/alcance.
- Siguiente paso: rediseñar la tarjeta de preparación de correo y el diálogo de confirmación, conservando el gate fail-closed, la validación del destinatario, la idempotencia y el estado de no reintentar ante resultado incierto. Mantener el trabajo en `feature/auth-recovery-test` y validar por CI; no publicar ni tocar producción sin autorización.

## 64. Rediseño de interfaz de correo y confirmación de envío — 2026-12-22

- Rama de trabajo verificada: `feature/auth-recovery-test`. Se inspeccionó el `index.html` vigente (SHA inicial `92eaed1c68b68296b55710afb67c6e7196e50e76`) y se conservaron el flujo de borrador, la carga de borradores existentes, el botón de aprobación condicionado a un borrador activo y la llamada `approve_and_send` con el ID persistido.
- Se mejoró la tarjeta de preparación de correo: jerarquía visual, icono, campos agrupados, espaciado, estados y acciones diferenciadas. Guardar/reemplazar quedan como acciones secundarias y aprobar/enviar como acción principal, manteniéndose inicialmente oculto y deshabilitado hasta que se cargue un borrador.
- Se sustituyó el `window.confirm` nativo por un diálogo HTML accesible y estilizado que muestra destinatario, asunto y contenido mediante `textContent`, con botones Cancelar y Enviar. Escape/cierre cancela por defecto. El diálogo aplica el idioma de interfaz seleccionado al abrirse y dispone de textos EN/ES/FR/IT/DE.
- La lógica de envío backend, el gate `RESEND_SEND_ENABLED`, la comprobación de destinatario/campos, la idempotencia y el tratamiento fail-closed de resultado incierto no se modificaron. No se envió ningún correo durante este rediseño. No se cambió ninguna Edge Function, migración, secreto ni proyecto Supabase.
- Commits: interfaz `71fac4de87dd4d7bbdb0f9d4c6fb62674a39106c`; corrección para aplicar idioma al abrir diálogo `d3816639346194785df6dd247b5083e035c4e160`; test de contrato `4d887a4318e8783c5a4afedf471fcb31557ce3fc`; incorporación del test al CI `ae0908ffa8f9f92aa55cf66a33e6051f4bca93f5`.
- Se añadió `tests/email-composer-ui-contract.spec.cjs` para comprobar tarjeta, destinatario de solo lectura, botón de envío oculto/deshabilitado por defecto, diálogo accesible, campos de resumen, confirmación no nativa, traducciones en cinco idiomas y conservación de la llamada al ID de borrador y del fail-closed. El workflow `.github/workflows/autonomiq-checks.yml` ejecuta el nuevo contrato.
- CI de AUTONOMIQ branch checks para commit `ae0908ffa8f9f92aa55cf66a33e6051f4bca93f5`: run `51103509868` terminó `failure` por un test antiguo que esperaba el diálogo nativo. Se corrigió el test en el commit `2534ab6139dbf4d9b83b85c956e316eda9244dcd`, y una segunda ejecución `51103970070` detectó una expectativa de email mock incorrecta. Corregida en `470952a600d7ee0a32bd9d025a2b82d2dcb3a3e5`; CI run `51104265036` terminó `success` el 2026-12-22. `static-checks` y `deployed-test-smoke` pasaron; los tests live de persistencia de preferencias y Gemini/database estaban `skipped`, no se consideran validados en esta ejecución.
- El rediseño está en el repositorio principal, rama de feature. No se ha actualizado `Autonomiq-preview/main` ni GitHub Pages; no se ha hecho merge, no se ha tocado `main` ni producción.
- Siguiente paso: comprobar resultado CI y corregir cualquier fallo. Solo después, solicitar/confirmar autorización antes de publicar la interfaz en el repositorio de preview. Mantener `RESEND_SEND_ENABLED` ausente y no realizar más envíos.

## 65. Publicación del rediseño de correo en AUTONOMIQ Preview — 2026-12-22

- El usuario autorizó expresamente actualizar únicamente `index.html` en `ikerato/Autonomiq-preview`, rama `main`, usando la versión verificada de `ikerato/Autonomiq`, rama `feature/auth-recovery-test`.
- Antes de publicar se comparó la configuración de Supabase de ambos archivos: ambos apuntaban al proyecto AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. No se cambió la URL ni la clave publicable.
- Se actualizó únicamente `index.html` en `Autonomiq-preview/main`. Commit: `2d0cebc0208417cfc26e135474d122d32ce547a1` (`Publish verified email composer redesign from TEST branch`).
- Verificación posterior mediante lectura independiente de ambos repositorios: el contenido completo de `Autonomiq-preview/main/index.html` coincide exactamente con `Autonomiq/feature/auth-recovery-test/index.html`; ambos devuelven el blob SHA `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`.
- Comprobaciones estáticas del contenido publicado: diálogo HTML personalizado presente; claves de traducción de confirmación presentes; confirmación nativa anterior eliminada del flujo de envío; URL de Supabase sigue apuntando a AUTONOMIQ-TEST.
- Alcance: solo se modificó `index.html` en el repositorio de Preview. No se modificó `main` del repositorio principal, no hubo merge, no se desplegó ninguna Edge Function, no se tocaron secretos ni ajustes de Supabase, no se enviaron correos y no se tocó producción.
- No se ejecutó una prueba visual en navegador ni una suite CI independiente en el repositorio Preview; la verificación realizada fue por commit, lectura del archivo y comparación exacta de contenido. La publicación del repositorio está confirmada; la propagación efectiva de GitHub Pages debe comprobarse aparte.
- Estado de seguridad: mantener `RESEND_SEND_ENABLED` ausente según la confirmación del usuario registrada en la sección 63. No habilitarlo ni realizar envíos sin autorización específica.
- Siguiente paso: comprobar que GitHub Pages ha propagado el commit publicado y revisar visualmente la tarjeta y el diálogo en Preview, sin activar el envío. Después continuar con la validación pendiente de `resend-webhook` (configuración de firma y prueba controlada con autorización expresa), antes de avanzar a Stripe.


## 66. Verificación visual de la tarjeta de correo en AUTONOMIQ Preview — 2026-12-22

- El usuario abrió la solicitud de prueba desde Gestor de IA y aportó una captura de la sección «Preparar correo para el cliente» en AUTONOMIQ Preview.
- Evidencia visual confirmada en la captura: tarjeta y jerarquía visual cargadas; destinatario, asunto y contenido visibles; aviso «Guarda un borrador para revisarlo. No se enviará nada.»; botón «Guardar borrador» presente.
- Esta comprobación confirma que GitHub Pages está sirviendo la interfaz actualizada al menos en la vista de preparación de correo observada por el usuario. No se ha comprobado visualmente el diálogo de confirmación previo al envío.
- No se pulsó «Guardar borrador», «Aprobar y enviar» ni se marcó ninguna solicitud como revisada. No se modificaron datos ni se envió correo en esta comprobación.
- El código mantiene el botón de aprobación oculto hasta que exista un borrador activo; el diálogo personalizado está presente en index.html, pero su apertura visual queda pendiente de una prueba controlada. Mantener el gate RESEND_SEND_ENABLED ausente y no realizar envíos.
- Siguiente paso: continuar la validación técnica de resend-webhook sin registrar endpoint en Resend ni activar secretos de envío. Cualquier prueba que requiera configurar RESEND_WEBHOOK_SECRET o enviar un evento de prueba se delimitará y pedirá autorización específica antes de modificar configuración externa.


## 67. Auditoría técnica de resend-webhook tras la verificación visual — 2026-12-22

- Rama verificada: feature/auth-recovery-test. HEAD leído desde GitHub: `08523248d0faba0c56ac609ac0bcbfc70e177ac5` (actualización documental de la sección 66). No se modificó código de aplicación en este bloque.
- Se releyeron `supabase/functions/resend-webhook/index.ts`, `supabase/functions/_shared/resend_webhook_signature.ts`, `supabase/functions/_shared/resend_webhook.ts`, `supabase/config.toml`, la migración `202612220004_resend_webhook_events.sql`, los contratos de endpoint/migración y el workflow de despliegue TEST.
- Revisión de código: endpoint solo POST y JSON; límite de cuerpo de 256 KB; verifica firma Svix sobre el cuerpo raw antes de parsear JSON; rechaza secreto/firma ausente o inválida; valida tipos de evento y correlación; persiste ID Svix y hash SHA-256; trata duplicados de forma idempotente y conflictos de mismo ID con cuerpo distinto como 409; reconcilia eventos tempranos; usa service role solo en servidor. Configuración de Supabase mantiene `verify_jwt = false` para el callback firmado por proveedor.
- Revisión de migración: ledger con `svix_id` único, RLS habilitado, acceso revocado a `public`/`anon`/`authenticated`, permisos concedidos a `service_role`, funciones privilegiadas con `search_path` fijado, correlación con outbox/cliente y limpieza del email temporal después de procesar. La migración figura como aplicada y verificada en la sección 59; no se volvió a ejecutar ni modificar.
- Despliegue TEST: el workflow run `51089916602` terminó `success`; sus pasos confirmaron despliegue de una única función `resend-webhook` al proyecto `agizfwkfguahrkjxedrc`. No se desplegó ninguna función adicional en este bloque.
- CI del código funcional `470952a600d7ee0a32bd9d025a2b82d2dcb3a3e5`: run `51104265036` terminó `success`. Pasaron contratos de migración y endpoint, tests unitarios Deno de seguridad/webhook/firma, verificación de privilegios, `deno check` de Edge Functions, validación de HTML/JS y pruebas Playwright de navegador/AI Manager; también pasó el smoke test live de Edge Functions en AUTONOMIQ-TEST. Persistencia de preferencias y Gemini/database E2E quedaron `skipped`, no se consideran validados.
- El workflow de despliegue de webhook aparece `skipped` para el commit `470952a6` porque ese commit no llevaba el marcador de despliegue; esto no revierte el despliegue previo confirmado por el run `51089916602`.
- Límites de esta auditoría: no se pudo inspeccionar directamente el valor/estado de `RESEND_WEBHOOK_SECRET` desde GitHub ni desde Supabase en esta sesión; el registro previo indica que todavía no estaba configurado. No se registró endpoint en Resend, no se envió evento, no se activó `RESEND_SEND_ENABLED`, no se tocaron secretos, no se hicieron llamadas de escritura a Supabase ni se tocó producción.
- Conclusión: el código, los contratos y el despliegue de `resend-webhook` en TEST están verificados por revisión y CI; falta la configuración de firma y una prueba real de recepción firmada para cerrar el circuito Resend.
- Siguiente paso: cuando el usuario autorice esa fase, configurar `RESEND_WEBHOOK_SECRET` en Supabase AUTONOMIQ-TEST y registrar el endpoint en Resend, manteniendo el envío saliente desactivado. Después ejecutar una prueba de webhook controlada (evento de prueba o reenvío) y comprobar persistencia/estado en TEST. No hacerlo sin autorización específica porque implica modificar secretos y configuración externa.


## 68. Autorización para configurar firma de Resend y limitación de acceso — 2026-12-22

- El usuario autorizó expresamente configurar `RESEND_WEBHOOK_SECRET` y registrar el webhook en Resend/Supabase AUTONOMIQ-TEST, con los envíos salientes desactivados y sin tocar producción.
- Antes de actuar se inspeccionaron las herramientas conectadas disponibles. En esta sesión no hay acciones operativas de Supabase ni Resend conectadas. La conexión de Supabase aparece como disponible pero no instalada/conectada en ChatGPT; además, la API de GitHub disponible permite leer y editar contenido del repositorio, pero excluye los endpoints de secretos de Actions. No se puede escribir un secreto de Edge Function ni registrar un endpoint en la cuenta Resend de forma segura desde las herramientas actuales.
- No se intentó simular la configuración mediante código, commits, variables del repositorio ni peticiones no autorizadas. No se generó, mostró ni almacenó ningún secreto. No se modificó Supabase, Resend, GitHub Secrets ni producción.
- Endpoint de destino confirmado por el código desplegado: `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`. La función requiere `RESEND_WEBHOOK_SECRET` con el valor de firma Svix que entrega Resend al crear el webhook. Eventos aceptados por el parser/contrato: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`.
- Estado: autorización concedida, ejecución bloqueada por falta de conexión operativa segura a Supabase/Resend. Los envíos salientes continúan desactivados (`RESEND_SEND_ENABLED` no se habilita).
- Siguiente paso: conectar Supabase en ChatGPT o abrir el panel de Supabase AUTONOMIQ-TEST y Resend para completar la configuración guiada. No pegar claves ni secretos en el chat. Una vez conectado el acceso adecuado, volver a verificar proyecto y entorno antes de escribir el secreto y registrar el endpoint.


## 69. Recepción de eventos Resend confirmada en AUTONOMIQ-TEST — 2026-12-22

- El usuario aportó captura del panel de Resend del webhook existente `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`, con estado `Enabled` y creado aproximadamente una hora antes de la comprobación.
- El detalle del webhook muestra `email.sent` y `email.delivered`, además de otros tres eventos ocultos tras el indicador `+3`. El número total coincide con los cinco tipos admitidos por el contrato de la Edge Function, aunque la captura no permite verificar individualmente los tres nombres ocultos.
- El historial visible contiene un evento `email.delivered` y otro `email.sent`, ambos con estado `Success`, HTTP `200 - OK` y una respuesta `{"received":true,"outcome":"applied"}`. Esto confirma recepción y aplicación satisfactoria de esos dos eventos en el endpoint de AUTONOMIQ-TEST.
- La captura incluye datos de un correo de prueba de AUTONOMIQ (`AUTONOMIQ Test <onboarding@resend.dev>`; asunto `Prueba tecnica AUTONOMIQ`). No se repitió el envío ni se pulsó Replay durante esta comprobación.
- El Signing Secret aparece enmascarado en el panel; no se copió, reveló ni modificó. La respuesta 200/applied es evidencia funcional de que la firma del evento inspeccionado fue aceptada por la función.
- El intento de crear un webhook adicional mostró el límite de endpoints del plan. Se canceló el formulario y se localizó el webhook existente; no se contrató ni actualizó ningún plan y no se creó un segundo endpoint.
- No se cambió código, migraciones, secretos, configuración de Supabase ni configuración del webhook durante esta comprobación. No se activó `RESEND_SEND_ENABLED` ni se tocó producción.
- Estado: recepción de eventos Resend en AUTONOMIQ-TEST confirmada para `email.sent` y `email.delivered`. Pendiente inspeccionar de forma segura los tres eventos restantes, verificar la persistencia/estado resultante en TEST y comprobar el gate de envío saliente permanece desactivado antes de cualquier prueba futura de envío.
- Siguiente paso: auditar en TEST los registros de eventos/outbox asociados a los IDs ya procesados, sin reejecutar ni enviar correos. Mantener el webhook existente, no crear otro endpoint y no exponer el Signing Secret.

## 70. Estado de entrega de Resend verificado en email_outbox — 2026-12-22

- En Supabase Table Editor, proyecto AUTONOMIQ-TEST (agizfwkfguahrkjxedrc), se inspeccionó la tabla resend_webhook_events: dos filas para el mismo outbox_id, con eventos email.sent y email.delivered, y el mismo provider_email_id.
- En email_outbox, el registro correspondiente (asunto Prueba tecnica AUTONOMIQ) muestra status=sent, delivery_status=delivered, attempt_count=1, last_error=NULL; provider_message_id coincide con el identificador de proveedor registrado en los eventos. updated_at es posterior a la creación/recepción de los eventos.
- Un segundo registro (asunto Prueba de reemplazo AUTONOMIQ) permanece status=draft, delivery_status=unknown, attempt_count=0, sin provider_message_id, coherente con un borrador no enviado.
- Resultado: recepción, persistencia y actualización del estado de entrega quedan verificadas para el correo de prueba en AUTONOMIQ-TEST. No se modificaron filas ni se repitieron envíos.
- Límites de esta comprobación: solo se observaron los eventos email.sent y email.delivered; no se probaron rebotes, quejas ni retrasos. No se comprobó aquí el valor de RESEND_SEND_ENABLED ni se habilitó el envío saliente. Producción no fue tocada.
- Siguiente paso: auditar el gate de envío saliente y las pruebas/contratos de Resend antes de considerar cerrada la integración; mantener los envíos desactivados hasta autorización explícita.

## 71. Auditoría estática del gate de envío saliente Resend — 2026-12-22

- Rama inspeccionada: feature/auth-recovery-test. Se leyeron autonomiq-email/index.ts, _shared/resend.ts y _shared/resend_test.ts.
- autonomiq-email comprueba isResendSendEnabled(RESEND_SEND_ENABLED) antes de leer la clave del proveedor, reclamar el borrador o llamar a Resend. Si el gate no está habilitado devuelve HTTP 503 con Email sending is disabled.
- _shared/resend.ts habilita únicamente con el valor literal exacto true. undefined, cadena vacía, false, mayúsculas y espacios antes/después fallan de forma cerrada.
- Las pruebas Deno existentes cubren esos valores, ausencia de API key sin llamada de red, contenido incompleto sin llamada de red, validación de idempotencia/correlación y tratamiento de errores del proveedor. En este bloque se inspeccionó el código de pruebas, pero no se ejecutó Deno localmente ni se obtuvo una nueva ejecución CI.
- La función contiene además un bloqueo temporal de un único mensaje de prueba, que compara destinatario, asunto y texto guardados en la base de datos antes del envío. No se modificó ni se eliminó ese bloqueo.
- Límite importante: esta auditoría del código no permite conocer el valor real de RESEND_SEND_ENABLED en los secretos del proyecto AUTONOMIQ-TEST ni demostrar por sí sola qué versión está desplegada ahora. No se leyó ni modificó ningún secreto, no se invocó la función, no se envió correo y no se tocó producción.
- Estado: protección fail-closed confirmada en el código fuente; configuración efectiva del entorno y versión desplegada pendientes de verificación segura.
- Siguiente paso: verificar desde Supabase AUTONOMIQ-TEST el estado de despliegue y la configuración de la variable sin revelar su valor. Mantener el gate desactivado; no habilitar envíos reales.

## 72. Comprobación manual de secretos Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario confirma desde Supabase > Edge Functions > Secrets que `RESEND_WEBHOOK_SECRET` aparece en la lista. Su valor no se mostró ni se copió al chat.
- El usuario confirma que `RESEND_SEND_ENABLED` no aparece en la lista de secretos.
- Según el código inspeccionado en la sección 71, el gate solo se considera habilitado cuando la variable vale exactamente `true`; si está ausente, el envío saliente queda bloqueado con respuesta 503 antes de llamar a Resend.
- Esta comprobación confirma ausencia de la variable en la lista visible, pero no verifica por sí sola la versión desplegada de `autonomiq-email`. No se creó la variable, no se cambió ningún secreto, no se ejecutó la función y no se envió ningún correo.
- El webhook de Resend figura previamente como Enabled y el usuario mostró eventos `email.sent` y `email.delivered` con HTTP 200 y resultado `applied` en el ledger de TEST (secciones anteriores). No se repitió el replay.
- Siguiente paso: mantener `RESEND_SEND_ENABLED` ausente y verificar en Edge Functions el despliegue actual de `autonomiq-email`/`resend-webhook`; no activar envíos salientes.


## 73. Verificación visual de despliegues Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario aportó captura de Supabase > Edge Functions > `autonomiq-email` > Overview. La pantalla muestra la URL `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonomiq-email`, último despliegue aproximado de una hora, 2 invocaciones desde el despliegue, tasas 4XX/5XX de 0 % y mensaje de ausencia de errores en las últimas 24 horas.
- El usuario aportó captura equivalente de `resend-webhook` > Overview. La pantalla muestra la URL `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`, último despliegue aproximado de dos horas, 2 invocaciones desde el despliegue, tasas 4XX/5XX de 0 % y mensaje de ausencia de errores en las últimas 24 horas.
- Ambas URLs corresponden al proyecto AUTONOMIQ-TEST (`agizfwkfguahrkjxedrc`). Las capturas confirman que las dos funciones están desplegadas y que el panel no registra errores en el intervalo mostrado; no demuestran por sí solas el contenido/versionado exacto del despliegue ni habilitación de envío saliente.
- Correlacionando con las secciones 69–72, `resend-webhook` ya tiene recepción y aplicación verificadas para `email.sent` y `email.delivered`, con estado `delivered` reflejado en `email_outbox`.
- No se pulsó Test, no se invocaron funciones manualmente, no se modificaron secretos ni configuración, no se enviaron correos y no se tocó producción. `RESEND_SEND_ENABLED` permanece ausente según la comprobación manual anterior; no habilitarlo.
- Siguiente paso: mantener los envíos salientes bloqueados. La verificación de Overview de ambas funciones queda registrada; no repetir capturas salvo que cambie el despliegue o aparezca un error. Antes de avanzar a Stripe, decidir si se cierra Resend con los eventos ya probados o si se autorizan pruebas controladas adicionales de eventos no cubiertos (delayed, bounced, complained), siempre solo en TEST.


## 74. Verificación de suscripción de eventos del webhook Resend — 2026-12-22

- El usuario aportó captura del detalle del webhook existente en Resend, con estado `Enabled`, endpoint de AUTONOMIQ-TEST y el desplegable `+3` abierto.
- Quedan identificados los cinco eventos suscritos: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`. Coinciden con los cinco tipos admitidos por el código revisado de `resend-webhook`.
- La recepción y aplicación real siguen demostradas únicamente para `email.sent` y `email.delivered` (HTTP 200, `outcome: applied`, y estado `delivered` persistido en `email_outbox`, secciones 69–70). La captura de suscripciones no demuestra procesamiento real de `email.delivery_delayed`, `email.bounced` ni `email.complained`.
- No se modificó el webhook, no se pulsó Replay, no se expuso el Signing Secret, no se enviaron correos y no se tocó producción.
- Conclusión: configuración de suscripción del webhook verificada para los cinco eventos; circuito de recepción/persistencia probado parcialmente para `sent` y `delivered`. Mantener `RESEND_SEND_ENABLED` ausente y el envío saliente bloqueado.
- Siguiente paso: considerar cerrada la configuración básica de Resend, dejando explícitamente pendiente la prueba controlada de los tres eventos no ejercitados. Antes de avanzar a Stripe, comprobar si el usuario quiere realizar esas pruebas adicionales en TEST; no generarlas mediante envíos reales ni cambiar el gate de envío sin autorización específica.


## 75. Inicio del bloque Stripe — auditoría de estado en repositorio (2026-12-22)

- El usuario autorizó iniciar el bloque Stripe con presupuesto 0 €, únicamente en AUTONOMIQ-TEST; no se autoriza activar pagos reales, contratar servicios, introducir tarjetas ni tocar producción.
- Rama comprobada: `feature/auth-recovery-test`; HEAD antes de esta actualización: `488fa0ac6bd05eeec81982debd13c1026b06ab46`.
- Se inspeccionó el árbol completo del repositorio en esa rama buscando rutas relacionadas con Stripe, pagos, billing, suscripciones, checkout e invoices. No hay funciones, migraciones, workflows ni tests Stripe existentes.
- Se revisó `index.html`: no contiene referencias a Stripe, pagos, suscripciones o checkout. `supabase/config.toml` tampoco contiene configuración Stripe.
- Se revisó `supabase/migrations/202612200002_test_environment_baseline.sql`: el esquema base incluye `companies`, `customers`, `service_requests` y `appointments`, con RLS por propietario/empresa; no define clientes Stripe, suscripciones, productos, precios, facturas ni eventos de webhook.
- No existe `package.json` en la raíz (la consulta devolvió 404); no se asume una dependencia Stripe ya instalada.
- Resultado: Stripe no está integrado todavía en el código de esta rama. No se hicieron cambios de aplicación, no se crearon secretos ni recursos Stripe, no se aplicaron migraciones, no se ejecutaron cobros ni se tocó Supabase/producción.
- Decisión técnica inicial: diseñar una integración de suscripciones con Stripe en modo test, usando Edge Functions y webhooks firmados; el navegador nunca recibirá la secret key. Persistencia multi-tenant vinculada a `companies`, RLS para lectura de estado y cambios de suscripción únicamente desde eventos verificados del proveedor. No crear ni activar recursos de Stripe ni desplegar hasta revisar contratos, seguridad e idempotencia.
- Siguiente paso: auditar el modelo de empresa/autenticación y los patrones actuales de Edge Functions/migraciones para definir el esquema mínimo y los contratos de checkout/webhook en TEST, sin pedir todavía claves ni modificar servicios externos.


## 76. Auditoría de autenticación, tenancy y patrones Edge Functions para Stripe — 2026-12-22

- Revisados `index.html`, `supabase/functions/_shared/security.ts`, `autonomiq-ai/index.ts`, `autonomiq-email/index.ts`, `resend-webhook/index.ts`, `supabase/config.toml` y migraciones baseline/webhook.
- Autenticación actual: cliente Supabase en navegador; Edge Functions de usuario (`autonomiq-ai`, `autonomiq-email`) exigen `Authorization` y validan sesión mediante `supabase.auth.getUser()`. El webhook de proveedor (`resend-webhook`) no usa JWT de usuario y verifica firma Svix antes de procesar; `verify_jwt=false` solo para ese endpoint.
- Tenancy: `companies.owner_id` referencia `auth.users`; RLS limita lectura/actualización de empresa al propietario y el acceso a customers/requests/appointments se valida mediante `companies.owner_id = auth.uid()`. El frontend obtiene la empresa visible con `select('id,name').limit(1).maybeSingle()` y conserva `currentCompany.id`; el alta de empresa asigna `owner_id` desde el usuario autenticado. La interfaz actual parece operar con una empresa seleccionada implícita, aunque la tabla no impone unicidad de empresa por propietario.
- Patrones seguros reutilizables: credenciales de servidor leídas desde `Deno.env`; cliente Supabase de usuario para operaciones bajo RLS; cliente service-role solo dentro de funciones servidor y para RPC privilegiadas; webhook Resend con firma, límite de cuerpo, ledger idempotente y reconciliación.
- `supabase/config.toml` actualmente solo desactiva `verify_jwt` para `resend-webhook`; no hay configuración Stripe.
- Implicación para Stripe: el modelo debe vincular un `stripe_customer_id` y una suscripción a `company_id`, nunca confiar en `company_id`, precio, importe ni estado enviado por el navegador. Checkout debe exigir sesión válida y verificar propiedad de empresa; el webhook Stripe debe verificar firma sobre el cuerpo raw, registrar `event.id` único y aplicar transiciones idempotentes. La clave secreta y el webhook secret permanecen solo en Edge Function secrets. La lectura del estado por el dashboard debe estar protegida por RLS.
- Riesgo de diseño pendiente: no se ha decidido formalmente si se permitirá más de una empresa por usuario ni los estados comerciales/trial. No añadir restricciones de unicidad ni reglas de negocio hasta cerrar esos supuestos. Recomendación inicial para MVP: una suscripción por empresa, con Stripe Customer persistente por empresa y catálogo/precios definidos exclusivamente en servidor.
- No se modificó código de aplicación, no se creó migración, no se añadieron dependencias ni secretos, no se llamó a Stripe ni se cambió Supabase. Sin despliegues ni operaciones económicas.
- Siguiente paso: fijar el alcance de producto mínimo para Stripe (suscripción mensual/anual y qué estado de suscripción permite acceso) antes de diseñar las tablas y contratos. Mantener TEST y modo de prueba; no usar datos de tarjeta reales.


## 77. Decisión de modalidades comerciales Stripe — 2026-12-22

- El usuario acepta ofrecer dos modalidades de suscripción para AUTONOMIQ: mensual y anual.
- No se han definido importes, moneda comercial final, duración del periodo de prueba ni reglas de acceso por estado. No crear Products/Prices ni configurar trials en Stripe hasta contar con decisiones explícitas y autorización para operar el panel en modo test.
- Diseño técnico deberá parametrizar dos Price IDs distintos en secretos/configuración de TEST; el navegador no podrá elegir importes ni enviar IDs arbitrarios. El backend mapeará un selector cerrado (`monthly`/`annual`) a Price IDs configurados en servidor.
- Se mantiene presupuesto 0 €, Stripe exclusivamente en modo test, sin pagos reales, sin contratar planes y sin tocar producción.
- Siguiente paso: diseñar y revisar el esquema de persistencia multi-tenant, la función autenticada de creación de Checkout y el webhook firmado/idempotente; definir por separado qué estados permiten acceso antes de aplicar cambios.


## 78. Diseño técnico propuesto de Stripe para AUTONOMIQ-TEST — 2026-12-22

### Modelo de datos propuesto (aún no aplicado)
- `company_billing`: una fila por empresa (`company_id` PK/FK), `stripe_customer_id` único nullable, `stripe_subscription_id` único nullable, `stripe_price_id`, `plan_interval` (`monthly`/`annual`), `subscription_status` con CHECK cerrado, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `created_at`, `updated_at`. No almacenar datos de tarjeta ni información bancaria.
- `stripe_webhook_events`: ledger de eventos con `stripe_event_id` UNIQUE, `event_type`, `payload_sha256`, `processed_at`, `processing_status`/error técnico acotado y timestamps. Evitar guardar el payload completo si no es necesario; minimizar datos personales.
- RLS: propietario de `companies` puede leer su propia fila de billing mediante relación `company_id`; ningún cliente puede insertar/modificar billing ni eventos directamente. Escrituras exclusivamente mediante Edge Functions/RPC servidor con privilegios mínimos. Revocar grants públicos/anon/authenticated para ledger; no exponer secretos.

### Contratos Edge Function propuestos
- `stripe-create-checkout`: POST autenticado. Valida JWT con `auth.getUser()`, acepta solo `plan_interval` cerrado (`monthly` o `annual`), obtiene empresa desde DB bajo RLS y verifica `owner_id`; recupera/crea Stripe Customer de forma idempotente y usa Price ID configurado en servidor. No aceptar importe, moneda, `customer_id`, `company_id`, URL arbitraria ni Price ID desde navegador. Devuelve únicamente URL de Checkout validada y referencia no sensible.
- `stripe-webhook`: POST público con `verify_jwt=false` solo porque Stripe autentica mediante firma. Lee raw body con límite estricto, verifica `Stripe-Signature` usando endpoint secret antes de parsear; inserta `event.id` en ledger con unicidad; procesa transiciones idempotentes y detecta mismo ID con hash distinto. Nunca confiar en metadata sin contrastar Customer/Subscription/empresa persistidos. Responder 2xx solo tras persistencia/gestión fiable; errores transitorios 5xx para reintento.
- Eventos mínimos a manejar: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Validar relación customer/subscription y Price ID esperado en cada evento.
- Secretos previstos solo en Supabase TEST: `STRIPE_SECRET_KEY` (clave `sk_test_`), `STRIPE_WEBHOOK_SECRET` (`whsec_`), `STRIPE_PRICE_MONTHLY_ID`, `STRIPE_PRICE_ANNUAL_ID`, más URL/redirects fijos permitidos. Nunca ponerlos en HTML, repositorio, logs o respuestas.

### Seguridad y límites operativos
- Stripe en test mode; cero pagos reales, cero upgrades de plan, cero servicios de pago. No usar tarjetas reales. No desplegar ni crear productos/precios/webhooks hasta autorización específica del usuario.
- Checkout y Customer creation con idempotency keys derivadas de empresa y operación; una suscripción por empresa en MVP. Bloquear checkout duplicado si ya hay suscripción activa o sesión pendiente válida.
- Validar allowlist de URLs de éxito/cancelación; CORS restringido a orígenes de la app; rate limit/anti-abuso en backend; logs sin PII ni secretos.
- Mantener separación TEST/producción y comprobar `project_ref` antes de cualquier operación futura. No aplicar migraciones fuera de TEST.

### Decisión funcional que falta
- El usuario aceptó modalidades mensual y anual, pero no se han definido precio, moneda, trial ni política de acceso por estado. Propuesta pendiente de aprobación: `active` y `trialing` permiten acceso; `past_due` dispone de periodo de gracia configurable; `unpaid`, `canceled` e `incomplete_expired` no permiten acceso; `incomplete`/`incomplete` checkout permanecen pendientes. No implementar entitlement hasta aprobación.

### Estado de ejecución
- Diseño documentado únicamente; no se crearon archivos ni migraciones, no se instalaron dependencias, no se crearon recursos Stripe, no se añadieron secrets, no se desplegó ninguna función y no se cambió Supabase.
- Siguiente paso: confirmar política de acceso y si se desea trial antes de implementar migración, funciones y tests locales/CI.


## 79. Política comercial y de acceso recomendada para Stripe — 2026-12-22

- El usuario delega la elección de la política de prueba y acceso buscando maximizar conversión sostenible y rentabilidad; no ha autorizado fijar importes ni activar cobros.
- Recomendación de producto para validar en MVP: prueba gratuita de 14 días sin tarjeta al registrarse (reduce fricción inicial y permite demostrar valor); al terminar, solicitar elección de plan mensual/anual y método de pago para continuar. No iniciar cobro automático sin consentimiento claro.
- Estados y acceso: `trialing` y `active` permiten acceso; `past_due` conserva acceso durante una gracia de 7 días desde el primer impago para recuperación; al superar la gracia sin pago, restringir funciones de pago y permitir acceso limitado a facturación/exportación/soporte; `unpaid` bloquea funciones de pago; `incomplete`/`incomplete_expired` no conceden acceso de suscripción; `canceled` conserva acceso hasta `current_period_end` si la cancelación es al final del periodo ya pagado, y se restringe inmediatamente solo cuando el proveedor confirme cancelación efectiva sin periodo vigente. No tratar el estado `cancel_at_period_end=true` como cancelado antes de la fecha fin.
- Trial: una prueba por empresa en MVP, con control servidor para evitar reinicios abusivos; la política de elegibilidad debe ser transparente. No solicitar tarjeta durante el trial inicial; al convertir, Checkout recoge el método de pago.
- Retención y recuperación: enviar avisos previos al fin del trial y durante la gracia por canales consentidos; reintentos de cobro los gestiona Stripe según configuración revisada; no duplicar cobros desde AUTONOMIQ. Cancelación sencilla y confirmación clara.
- Monetización: no fijar precios sin entrevistas/validación de disposición a pagar, coste variable por uso (IA/correo/WhatsApp), segmento objetivo y comparación competitiva actual. Evaluar margen bruto por plan y limitar/medir consumo para evitar que clientes intensivos generen pérdidas. El precio anual podrá ofrecer incentivo moderado frente a 12 mensualidades, pero el descuento debe calcularse después de conocer costes y precio objetivo.
- Esta es una recomendación estratégica inicial, no una garantía de que sea la mejor política del mercado ni de rentabilidad. Debe validarse con métricas de activación, conversión trial→paid, churn, recuperación de impagos, ARPA y margen bruto.
- Se mantiene Stripe TEST, presupuesto 0 €, sin productos/precios creados, sin secretos, sin despliegues ni cobros; producción intacta. La implementación debe seguir pendiente hasta traducir esta política en reglas testeables y confirmar requisitos legales/fiscales aplicables.
- Siguiente paso: implementar primero el esquema de billing y los tests de política de acceso en la rama de trabajo, sin conectar Stripe ni crear recursos externos; revisar resultados antes de añadir Checkout/webhook.


## 80. Primera base de facturación Stripe — esquema y política testeable (2026-12-22)

### Rama, commits y archivos
- Repositorio: `ikerato/Autonomiq`; rama: `feature/auth-recovery-test`.
- Último commit de este bloque: `426ae5599769b1b3bb15d43b799d3b965bdb417c`.
- `supabase/migrations/202612220005_company_billing.sql`: nueva tabla `company_billing`, una fila por empresa, IDs Stripe únicos y nullable, modalidad mensual/anual, estado controlado, fechas del trial, inicio de impago, periodo vigente y cancelación al final del periodo.
- La migración activa RLS, permite al propietario de la empresa únicamente SELECT de su fila y revoca escrituras de `public`, `anon` y `authenticated`; `service_role` conserva privilegios de servidor.
- `supabase/functions/_shared/billing.ts`: helper puro de política de acceso, sin llamadas a Stripe ni Supabase. Devuelve acceso completo, gracia, limitado o ninguno a partir de estado y fechas confiables.
- `supabase/functions/_shared/billing_test.ts`: pruebas Deno para trial de 14 días (fecha de fin suministrada), acceso activo, gracia de 7 días, cancelación al final del periodo y cierre seguro para estados sin acceso.
- `tests/company-billing-migration-contract.spec.cjs`: contrato estático de estructura, RLS y privilegios de la migración.
- `.github/workflows/autonomiq-checks.yml`: incorpora el contrato SQL, la suite Deno de billing y el type-check del helper a CI.

### Política reflejada en el helper
- `trialing`: acceso completo solo si existe `trial_ends_at` y el trial no ha expirado; si falta la fecha, falla cerrado.
- `active`: acceso completo.
- `past_due`: gracia de 7 días desde `past_due_since`; sin fecha fiable o tras la gracia, acceso limitado.
- `canceled`: conserva acceso únicamente si `cancel_at_period_end=true` y el periodo actual sigue vigente.
- `not_started`, `unpaid`, `incomplete`, `incomplete_expired` y `paused`: sin acceso de suscripción.
- La prueba de 14 días no se calcula ni se inicia todavía en el alta de empresa: el helper consume fechas persistidas confiables. La elegibilidad de una sola prueba por empresa aún requiere un mecanismo servidor y debe diseñarse antes de activar trial real.

### Validación y límites
- Se verificó por lectura el contenido de los archivos creados y el diff del último commit. No se ha ejecutado aún la suite Deno/Node en un runner ni se ha confirmado el resultado de GitHub Actions; CI queda pendiente de resultado.
- No se ha conectado este helper al frontend ni a una Edge Function; por tanto, todavía no aplica restricciones de acceso en la aplicación.
- La migración está únicamente en el repositorio. No se ha aplicado en AUTONOMIQ-TEST ni en producción.
- No se añadieron dependencias, claves, secrets, productos/precios, webhooks ni recursos Stripe. No se llamó a Stripe, no se realizaron pagos y no se desplegó ninguna función.
- Riesgo pendiente: la política de trial único por empresa no queda garantizada solo por esta tabla, porque eliminar una empresa elimina su fila; diseñar control antifraude/retención de elegibilidad sin guardar datos innecesarios. Revisar también el comportamiento ante cambios de estado fuera de orden antes del webhook.

### Siguiente paso
- Obtener el resultado CI de `426ae5599769b1b3bb15d43b799d3b965bdb417c`; corregir cualquier fallo antes de avanzar.
- Después revisar la idempotencia y elegibilidad del trial y diseñar el ledger `stripe_webhook_events` y la función autenticada de Checkout, manteniendo todo sin conexión externa y sin desplegar. La migración solo se aplicará en AUTONOMIQ-TEST tras revisión y autorización explícita.



## 81. Stripe — trial persistente, ledger de webhooks y CI verificado (2026-12-22)

### Cambios en repositorio
- Rama de trabajo: `feature/auth-recovery-test`. Commit de código/CI del bloque: `fe1aa4195ea31f2b81b8a16cf6ff12fbbd9cef54`.
- `supabase/migrations/202612220006_stripe_trial_and_webhook_ledger.sql`: añade `company_trial_claims`, independiente de la fila de empresa y con clave única por `owner_id`; eliminar/recrear una empresa no borra el derecho ya consumido. La política resultante es una prueba por cuenta propietaria. La fila se elimina al borrar la cuenta Auth.
- La misma migración añade `stripe_webhook_events`, con ID de evento único, tipo, objeto, hash SHA-256, fecha del evento, estado, contador de intentos y marcas de procesamiento. No persiste el payload completo.
- RPCs privilegiadas disponibles solo para `service_role`: reclamar trial, registrar evento/detectar reutilización de ID con contenido distinto, reclamar procesamiento con bloqueo de fila y lease de 5 minutos, y finalizar mediante token de intento para impedir que un worker antiguo finalice el intento más reciente.
- `tests/stripe-trial-webhook-migration-contract.spec.cjs`: verifica contrato de tablas, persistencia de elegibilidad, hash, bloqueo, lease, fencing token y privilegios.
- `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato estático en CI.

### Validación CI
- GitHub Actions run ID `51117562884`, commit `fe1aa4195ea31f2b81b8a16cf6ff12fbbd9cef54`: `static-checks=success` y `deployed-test-smoke=success`.
- El contrato Stripe nuevo pasó. También pasaron contratos Resend/billing, tests de seguridad Deno, type-check, validaciones HTML/JS, AI Manager y Playwright/browser validation.
- Smoke live de AUTONOMIQ-TEST pasó. La prueba live de preferencias y la integración Gemini fueron omitidas deliberadamente en este run.
- CI valida tests y contratos estáticos; no demuestra que la migración se haya aplicado ni que las RPCs se hayan ejecutado en PostgreSQL.

### Riesgos y decisiones pendientes
- La protección implementada es por cuenta propietaria, no por identidad de empresa. Es más restrictiva que “una vez por empresa” si un propietario gestiona varias empresas; revisar este supuesto antes de activar trial real y comunicar la política con transparencia.
- El ledger hace idempotente la recepción del mismo evento y evita workers concurrentes para ese evento. **Todavía no resuelve el orden entre eventos distintos de una misma suscripción**. No usar `event.created` como única garantía de orden.
- Siguiente diseño: serializar reconciliación por suscripción y, al recibir un evento válido, consultar el estado canónico actual de la suscripción desde Stripe antes de actualizar `company_billing`. Aplicar cambios bajo bloqueo transaccional y validar que Customer/Subscription/Price pertenecen a la empresa esperada. No desplegar ni llamar a Stripe hasta revisar implementación.
- No se ha aplicado ninguna migración en AUTONOMIQ-TEST ni producción. No se han creado productos, precios, webhooks ni claves Stripe; no se ha desplegado función ni realizado pagos. No se ha tocado producción.
- La actualización de este documento registra solo los resultados verificados en GitHub. Próximo paso: implementar y probar reconciliación ordenada por suscripción; después diseñar Checkout autenticado. La aplicación de migraciones en TEST requiere autorización específica previa.



## 82. Stripe — reconciliación serializada por suscripción (2026-12-22)

### Diseño y archivos
- Rama: `feature/auth-recovery-test`.
- `supabase/migrations/202612220007_stripe_subscription_reconciliation.sql`: incorpora una cola durable por `stripe_subscription_id`, con generación solicitada, generación reconciliada, generación reclamada y lease.
- Cada webhook Stripe verificado para una suscripción conocida debe incrementar la generación. El worker reclama la generación pendiente, consulta el objeto Subscription actual directamente en Stripe y pasa esa instantánea canónica a la RPC de aplicación.
- Si llega otro webhook durante la consulta externa, incrementa la generación. La RPC rechaza la instantánea del worker antiguo porque su token ya no coincide; un worker posterior vuelve a consultar Stripe. Si el webhook llega después de aplicar, crea una nueva generación y provoca otra reconciliación. Así no se usa `event.created` como orden definitivo.
- La aplicación exige coincidencia de `stripe_subscription_id` y `stripe_customer_id` con el registro de billing y valida estado, modalidad y ventanas temporales. Las RPCs quedan reservadas a `service_role`; RLS y grants bloquean acceso directo desde clientes.
- `tests/stripe-subscription-reconciliation-contract.spec.cjs`: contrato estático para cola, generaciones, lease, fencing token, mapeo Customer/Subscription y permisos.
- `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato en CI.

### Commits y validación
- Migración inicial: `26a53681206ea53ccf4c689a6dd0133f488e8825`.
- Test contractual: `10f71b22439cb0af991ec647293fffef47ae0fe6`.
- Workflow: `434f39c84aa55c3ff3502c9fddf607d0081005f6`.
- Endurecimiento de validación de estado y token de reclamación: `3a0550a36a2da3943328e5d06daf9bb4430dba54`; test adicional: `8653aaf6f76b5dc7764d6dcec12463638d08b0c0`.
- En GitHub Actions run #289 (ID `51118292750`), el nuevo contrato de reconciliación falló por una expresión regular demasiado escapada en el propio test; los contratos Stripe previos sí pasaron. El smoke de AUTONOMIQ-TEST terminó correctamente; preferencias y Gemini se omitieron. Se corrigió el regex en commit `ee93366fad41bdf0fb9922c4b5bcf829ddbe06fc` y el run #290 (ID `51118481000`) quedó en cola para revalidar. No declarar el bloque CI superado hasta ver el resultado del #290.
- No se ha ejecutado SQL contra PostgreSQL. El test es contractual/estático, no una prueba de concurrencia real en base de datos.

### Límites y siguiente paso
- Aún no existe Edge Function `stripe-webhook` que verifique firma, registre el evento, encole la reconciliación y gestione reintentos; tampoco se ha conectado la cola a Stripe API. Esta migración define el mecanismo de persistencia y fencing, no una integración completa.
- No se ha llamado a Stripe, no se han creado Products/Prices/Webhooks, no se han añadido secrets, no se ha aplicado migración en AUTONOMIQ-TEST ni producción y no se ha desplegado nada.
- Siguiente paso: revisar el resultado final del run #289; después diseñar la Edge Function webhook y su contrato de eventos, y Checkout autenticado. Mantener sin llamadas externas hasta disponer de autorización específica.



## 83. Stripe — Edge Function webhook y validación de firma (2026-12-22)

### Rama, commits y archivos
- Rama verificada: `feature/auth-recovery-test`; HEAD al cerrar este bloque: `5a5010957a627327e307be7aa8310c552ad7dd77`.
- `supabase/functions/_shared/stripe_webhook.ts`: verificación HMAC SHA-256 de Stripe sobre el cuerpo HTTP exacto, ventana anti-replay de 300 segundos, comparación de firma en tiempo constante y parser limitado a `customer.subscription.created/updated/deleted`.
- `supabase/functions/_shared/stripe_webhook_test.ts`: pruebas de firma válida, cuerpo modificado, secreto ausente, timestamp fuera de ventana y eventos válidos/no admitidos.
- `supabase/functions/stripe-webhook/index.ts`: endpoint POST, límite de 256 KB, verificación previa a JSON.parse, ledger idempotente, claim de evento, cola serializada, recuperación de la suscripción canónica desde Stripe API, validación de customer/price/status, aplicación mediante RPC con fencing y finalización del ledger.
- `supabase/config.toml`: `verify_jwt = false` solo para `stripe-webhook`, porque el proveedor autentica mediante firma Stripe verificada en la función.
- `tests/stripe-webhook-endpoint-contract.spec.cjs`: contrato estático de seguridad y flujo.
- `.github/workflows/autonomiq-checks.yml`: añade contrato de endpoint, test Deno de firma/parser y `deno check` de la nueva función.
- Commits del bloque: `05edccc00bd2f136d05bba19c16dfe41a0c2ace7` (helper), `2975b0fa7ab4e1bea183c127ba1804e37d7cdcd7` (tests), `851354b3a63abdf6ebdff9f23e97dddd9193386c` (endpoint), `434ec59b7b67c042db30cb6f159839d507a6ae50` (config), `161e97cb0ca6c85116e7121ce6da3a0afc58cc7e` (contract), `496a9555c834215668e2d24bf5a467ef9c842002` (workflow), `24dfb7b82c0a806bd4f68b0dd2d4df27a0821057` (type-check workflow), `5a5010957a627327e307be7aa8310c552ad7dd77` (fix TypeScript ArrayBuffer para Web Crypto).

### Validación observada y corrección aplicada
- GitHub Actions run #296 (ID `51119262209`, commit `496a9555c834215668e2d24bf5a467ef9c842002`): los contratos estáticos y el smoke de AUTONOMIQ-TEST pasaron; el test Deno falló por incompatibilidad de tipos `Uint8Array<ArrayBufferLike>` al importar la clave Web Crypto.
- Se corrigió el helper para copiar los bytes de la clave a un `ArrayBuffer` antes de `crypto.subtle.importKey`, commit `5a5010957a627327e307be7aa8310c552ad7dd77`.
- GitHub Actions run #298 (ID `51119400202`), sobre ese commit, terminó con `static-checks=success` y `deployed-test-smoke=success`. Se verificaron instalación de Chromium, servidor local y ejecución de Playwright; todos los pasos del job estático finalizaron correctamente.
- El smoke live de AUTONOMIQ-TEST pasó. Los tests live de preferencias y Gemini se omitieron por sus condiciones de ejecución, no se consideran validados por este run.

### Límites de alcance y riesgos conocidos
- La función aún no está desplegada ni configurada con secretos. No se ha llamado a Stripe ni se ha creado un endpoint en el Dashboard de Stripe.
- Las migraciones `202612220005`, `202612220006` y `202612220007` no se han aplicado en AUTONOMIQ-TEST ni producción.
- El handler solo trata eventos de ciclo de vida de suscripciones; otros eventos Stripe se reconocen como no admitidos y se responden como ignorados. No cubre todavía eventos de facturas ni conciliación de pagos.
- La asociación se valida contra `company_billing` y exige que el Price recuperado coincida con el Price ya registrado. Cambios de precio requieren un flujo explícito posterior.
- El handler usa Stripe API para recuperar el objeto Subscription actual; no usa el snapshot histórico del evento como autoridad. Si otro evento incrementa la generación mientras se consulta Stripe, la RPC rechaza la generación obsoleta y se responde con reintento.
- Los tests actuales prueban helper/parser y contratos estáticos; todavía no prueban una transacción PostgreSQL real ni concurrencia integrada, ni mocks completos del ciclo HTTP del handler.
- Siguiente paso: verificar el CI del commit `5a5010957a627327e307be7aa8310c552ad7dd77`; corregir cualquier fallo; ampliar tests del handler con fetch/RPC simulados. Después revisar y pedir autorización separada para aplicar migraciones en AUTONOMIQ-TEST. No desplegar ni crear secretos sin permiso.


### Revalidación posterior al fix (actualización 2026-12-22)
- GitHub Actions run #298 (ID `51119400202`), commit `5a5010957a627327e307be7aa8310c552ad7dd77`: `static-checks=success` y `deployed-test-smoke=success`.
- Todos los pasos del job estático, incluidos Chromium, servidor local y Playwright, finalizaron correctamente. El smoke de AUTONOMIQ-TEST también terminó correctamente.
- Las pruebas live de preferencias y Gemini se omitieron por sus condiciones de ejecución; no se consideran validadas por este run.


### Endurecimiento adicional de la llamada a Stripe API (2026-12-22)
- En `supabase/functions/stripe-webhook/index.ts`, la consulta canónica de suscripción ahora usa `AbortSignal.timeout(10_000)` y `redirect: "error"`: limita esperas externas y rechaza redirecciones inesperadas. Commit `c0cd9385a597f8710dd897ee65368af0cd40ad9b`.
- `tests/stripe-webhook-endpoint-contract.spec.cjs` exige ambas protecciones. Commit `b5725920382c8b47f50e43f8cbf35282aaa76a90`.
- CI del cambio de timeout (run #299, ID `51119858980`) estaba en curso al registrar esta nota; el contrato actualizado se incorporó en el commit posterior y requiere que CI recoja ese HEAD.
- No se hicieron llamadas a Stripe durante estas pruebas, ni se cambió configuración externa.


## 84. Stripe — handler inyectable y pruebas con dobles (2026-12-22)

### Cambios
- `supabase/functions/_shared/stripe_webhook_handler.ts`: extrae la lógica HTTP a `createStripeWebhookHandler(deps)`, con inyección de lectura de entorno, cliente Supabase y fetch de Stripe. Permite ejecutar el flujo completo sin red ni credenciales reales.
- `supabase/functions/stripe-webhook/index.ts`: queda como adaptador de producción que conecta `serve`, Supabase y fetch reales con el handler inyectable.
- `supabase/functions/_shared/stripe_webhook_handler_test.ts`: cinco pruebas con cliente/RPC y Stripe simulados: firma inválida antes de inicializar cliente privilegiado, duplicado ya procesado sin llamada a Stripe, reconciliación correcta, fallo de Stripe con respuesta reintentable y generación obsoleta con respuesta reintentable.
- `tests/stripe-webhook-endpoint-contract.spec.cjs`: actualizado para validar la lógica en el handler extraído y que la Edge Function lo expone mediante `serve`.
- `.github/workflows/autonomiq-checks.yml`: ejecuta los tests simulados nuevos y hace type-check del handler.

### Commits de implementación
- `5d8f76d13b827219b3c50f6e4a065f5d439352c7`: extracción del handler.
- `cdcb58d6b67da035d56a44cb9578c9ab71e98ce7`: adaptador Edge Function.
- `933e50b0451175550a7716d645f7c0752fdacac1`: ajuste inicial de tipos del cliente.
- `f7f88585b39e8f8afd922ae83e244ec891080014`: tests simulados.
- `8041f0614cd731d70265b76e47eab04a30bb801c`: CI ejecuta pruebas y type-check del handler.
- `1b29b167f4098cf34385c7046c3f7de9376b41fd`: contrato estático actualizado para el handler inyectable.
- `efb3f596f715c21c162d8368127c85ac17815e03`: firma de tests usa timestamp actual para respetar la ventana anti-replay.
- `f4fa6684cdb478b687c6168ec42e841e6e043fd6`: tipo RPC corregido para aceptar el builder thenable de Supabase.

### Resultados y correcciones observadas
- CI #304 y #305 fallaron en el contrato porque corrían sobre commits anteriores a la actualización del test; el smoke de AUTONOMIQ-TEST fue correcto.
- CI #306 pasó el contrato y el smoke, pero detectó que las firmas simuladas usaban un timestamp fijo ya fuera de la ventana de 300 segundos. Se corrigieron para usar el reloj actual.
- CI #307 pasó los tests unitarios/simulados y el contrato, y el smoke de TEST pasó; falló el type-check porque el builder RPC de Supabase es `PromiseLike`, no `Promise`. Se corrigió el tipo del adaptador a `PromiseLike` en el commit `f4fa6684cdb478b687c6168ec42e841e6e043fd6`.
- La validación CI del HEAD actual `f4fa6684cdb478b687c6168ec42e841e6e043fd6` está pendiente; no declarar el bloque validado hasta comprobar todos los jobs.

### Límites
- Estas pruebas son simulaciones locales en CI; no sustituyen pruebas PostgreSQL reales ni concurrencia integrada.
- No se ha desplegado `stripe-webhook`, no se han aplicado migraciones, no se han creado secretos ni endpoints en Stripe, y no se han efectuado llamadas reales a Stripe.
- Siguiente paso: confirmar CI del HEAD actual, resolver fallos si aparecen y ampliar escenarios de seguridad/reintentos. Después preparar una revisión de las tres migraciones Stripe y solicitar autorización expresa antes de aplicarlas en AUTONOMIQ-TEST.


### Resultado final de CI y revisión SQL (2026-12-22)
- GitHub Actions run #308 (ID `51120621804`), commit `f4fa6684cdb478b687c6168ec42e841e6e043fd6`: ambos jobs terminaron con éxito: `static-checks=success` y `deployed-test-smoke=success`. Incluye los cinco tests simulados del handler, contrato estático y type-check de Edge Functions. Los diagnósticos live de preferencias/Gemini siguieron omitidos por sus condiciones.
- Revisión estática de las migraciones `202612220006` y `202612220007`, contrastadas con `202612220005_company_billing.sql` y con los nombres/argumentos RPC usados por el handler: las firmas RPC coinciden; RLS está habilitado y acceso directo a tablas/RPC restringido a `service_role`; la cola comprueba customer/subscription y generación/lease antes de aplicar el snapshot. La tabla de conciliación depende de `company_billing`, creada en la migración 005.
- Esta revisión no equivale a ejecutar PostgreSQL: todavía no se han aplicado migraciones ni probado constraints, locks, grants efectivos o carreras en una base real.
- No se ha detectado una discrepancia estática de firma RPC en este pase. Antes de aplicar las migraciones, falta una prueba SQL real en AUTONOMIQ-TEST y revisar cómo se inicializarán de forma segura las filas `company_billing` y cómo el flujo de checkout asignará `stripe_subscription_id`; el webhook depende de ese mapeo previo y responde con reintento si aún no existe.
- Siguiente paso: preparar un plan de validación aislado en AUTONOMIQ-TEST (backup/rollback, orden 005→006→007, prueba de permisos y RPC, duplicados y concurrencia). Solicitar autorización expresa antes de ejecutar cualquier migración o cambio en Supabase.


## 85. Preparación de validación PostgreSQL Stripe en AUTONOMIQ-TEST (2026-12-22)

### Revisión previa
- Confirmada rama `feature/auth-recovery-test`, HEAD antes de esta anotación: `75a308f594aebf683916348eacc9dc797a4838e3`.
- Revisadas las migraciones `202612220005_company_billing.sql`, `202612220006_stripe_trial_and_webhook_ledger.sql` y `202612220007_stripe_subscription_reconciliation.sql`, junto con el contrato estático de reconciliación.
- La migración 007 depende de `company_billing` de la 005. El webhook busca primero una fila con `stripe_subscription_id` y necesita `stripe_customer_id` y `stripe_price_id`; sin este mapeo devuelve un error reintentable. No se debe intentar una reconciliación real antes de provisionar ese mapeo de prueba.
- No se encontró discrepancia estática entre las firmas RPC de las migraciones y los argumentos enviados por el handler.

### Protocolo propuesto — aún no ejecutado
1. Confirmar en Supabase Dashboard que el proyecto seleccionado es AUTONOMIQ-TEST (ref `agizfwkfguahrkjxedrc`) y no producción. Exportar/guardar el estado previo y confirmar una vía de recuperación antes de cambios de esquema.
2. Comprobar el historial de migraciones para evitar re-aplicar 005, 006 o 007 si ya constan aplicadas. No ejecutar archivos a ciegas ni editar el historial manualmente.
3. Aplicar en TEST, solo tras autorización expresa, las migraciones pendientes en orden 005 → 006 → 007, una por una, verificando el resultado tras cada una.
4. Verificar catálogos: tablas presentes, RLS activo, grants de tablas y ejecución de RPC solo para `service_role`; comprobar que `anon` y `authenticated` no pueden leer/escribir ledger, claims o cola ni ejecutar RPC internas.
5. Preparar fixtures sintéticos y aislados: usuario de prueba, empresa de prueba y fila `company_billing` con IDs Stripe ficticios coherentes. No usar clientes, usuarios, IDs ni datos de producción.
6. Validar `claim_company_trial`: ventana válida, ventana inválida, primera reclamación, segunda reclamación del mismo owner y persistencia de la reclamación al borrar/recrear la empresa de fixture (sin borrar el usuario de prueba).
7. Validar ledger: primer registro, mismo event ID + mismo hash, mismo event ID + hash distinto, claim exclusivo concurrente, recuperación tras lease vencido, incremento de intento y rechazo de finalización con token antiguo.
8. Validar cola: enqueue inicial, incremento de generación, claim único, lease vigente, nuevo enqueue mientras hay worker activo, rechazo del snapshot antiguo, aceptación del snapshot vigente, rechazo de customer/subscription no coincidentes y reintento tras lease vencido.
9. Verificar que todas las operaciones de fixture quedan aisladas y limpiar únicamente los datos sintéticos creados para la prueba. Guardar evidencia de resultados y errores sin incluir secretos.

### Criterios de aceptación
- Sin acceso de cliente a datos internos; las RPC privilegiadas solo ejecutables por `service_role`.
- Una sola reclamación de prueba por owner, incluso tras recrear la empresa.
- Un evento procesado no se procesa de nuevo; mismo ID con contenido diferente se rechaza.
- Un solo worker puede finalizar el intento vigente; tokens antiguos no pueden sobrescribirlo.
- Solo la generación vigente y el mapeo exacto de empresa/customer/subscription pueden actualizar `company_billing`.
- Cualquier error de fixture o prueba deja TEST recuperable y no afecta a producción.

### Límites y autorización
- Este protocolo es una preparación documental, no una prueba SQL ejecutada. No hay conexión SQL activa disponible en este entorno para consultar o modificar AUTONOMIQ-TEST.
- No se han aplicado migraciones, creado fixtures, modificado secretos, configurado Stripe ni desplegado funciones.
- No ejecutar cambios de esquema ni fixtures en Supabase hasta recibir autorización expresa del usuario y confirmar de nuevo el proyecto TEST seleccionado.

### Siguiente paso
- Obtener acceso acotado y autorizado para ejecutar la validación en AUTONOMIQ-TEST (preferiblemente SQL Editor del proyecto TEST o credencial temporal de mínimo privilegio). Antes de la ejecución, confirmar el historial real de migraciones y acordar el plan de recuperación. Mantener producción intacta.


## 86. Auditoría de esquema Resend en AUTONOMIQ-TEST (2026-12-22)

### Entorno y evidencia consultada
- Repositorio: `ikerato/Autonomiq`; rama verificada: `feature/auth-recovery-test`; HEAD antes de esta anotación: `8f02022e5314698ae72b8cfa04c584b8d4526e78`.
- Proyecto Supabase comprobado por el usuario: AUTONOMIQ-TEST, ref `agizfwkfguahrkjxedrc`. No se modificó producción.
- El historial `supabase_migrations.schema_migrations` contiene `202612210001` y las tres migraciones base de diciembre 20; no contiene `202612220001`–`202612220007`.
- El usuario confirmó que existen `email_outbox` y `resend_webhook_events`, con las columnas esperadas; `email_outbox.delivery_status` también existe.

### Comparación de Resend con GitHub
- Se revisaron en la rama las migraciones `202612210001_email_outbox.sql` y `202612220001`–`202612220004`.
- En TEST existen las restricciones e índices principales definidos por esas migraciones. RLS está habilitado en ambas tablas; las políticas visibles de `email_outbox` son las dos políticas de propietario. No aparecen políticas para `resend_webhook_events`.
- Permisos observados: `authenticated` tiene SELECT pero no INSERT/UPDATE/DELETE en `email_outbox`; `service_role` conserva permisos de escritura.
- Las seis funciones examinadas existen con firmas y permisos coherentes con el diseño esperado. Las definiciones completas de `create_or_get_service_request_email_draft`, `record_resend_webhook_event` y `reconcile_pending_resend_events` se compararon con los SQL de la rama y coinciden con las versiones esperadas (incluido `p_replace_existing` en la función de borradores).
- `apply_resend_delivery_state` no concede EXECUTE directo a authenticated ni service_role; es invocada internamente desde funciones SECURITY DEFINER autorizadas. No se detecta discrepancia en los permisos observados.

### Conclusión y límites
- Evidencia suficiente para concluir que los cambios de Resend de `202612220001`–`202612220004` están presentes en el esquema TEST, aunque esas versiones no figuren en el historial de migraciones. No se conoce el procedimiento por el que se aplicaron; no inferir que se ejecutaron mediante Supabase CLI.
- La migración base `202612210001` sí aparece en el historial.
- No se ha modificado manualmente el historial, ni se han vuelto a ejecutar migraciones. No se ha enviado correo ni activado `RESEND_SEND_ENABLED`.
- RLS está habilitado, pero no forzado para el propietario de las tablas (`relforcerowsecurity=false`); esto no constituye por sí solo un fallo. La revisión de SECURITY DEFINER/grants debe mantenerse al evaluar futuras funciones.
- Esta auditoría no sustituye pruebas de ejecución transaccional, concurrencia ni pruebas end-to-end del proveedor. Tampoco confirma entrega real de correo.

### Siguiente paso
- Preparar una reconciliación documental/operativa del historial de migraciones para TEST sin insertar filas artificiales ni reejecutar SQL a ciegas. Primero determinar el procedimiento soportado por Supabase para registrar/reconciliar migraciones ya aplicadas y conservar evidencia/recuperación. Las migraciones Stripe `202612220005`–`007` siguen pendientes y no deben aplicarse sin autorización expresa.


## 87. Reconciliación del historial de migraciones Resend en AUTONOMIQ-TEST (2026-12-22)

### Rama y estado del repositorio
- Repositorio: `ikerato/Autonomiq`.
- Rama local y remota verificadas por el usuario: `feature/auth-recovery-test`, siguiendo `origin/feature/auth-recovery-test`.
- HEAD antes de esta actualización: `ffd80a095f542bb7adcbadfa08eff42469c0bc91` (`docs: record Resend TEST schema audit`).
- `git status --short --branch`: sin cambios versionados ni modificados; permanece el directorio no seguido `supabase/.temp/`. Se dejó intacto.
- Documento maestro leído antes de actualizar; la sección 86 recogía la auditoría de esquema y dejaba pendiente reconciliar el historial.

### Acción realizada y evidencia
- Proyecto confirmado por Supabase CLI: AUTONOMIQ-TEST, ref `agizfwkfguahrkjxedrc`. La CLI muestra además la etiqueta `production`; el ref comprobado corresponde al proyecto TEST acordado.
- Supabase CLI: `3.7.0`.
- Se ejecutó `supabase migration repair <version> --status applied --remote=agizfwkfguahrkjxedrc` individualmente para las versiones `202612220001`, `202612220002`, `202612220003` y `202612220004`. En cada ejecución la CLI solicitó confirmación y el usuario confirmó el destino AUTONOMIQ-TEST.
- Cada operación devolvió `Repaired migration history: [<version>] => applied` y `Finished supabase migration repair.`
- Verificación posterior con `supabase migration list --remote=agizfwkfguahrkjxedrc`: las versiones `202612220001`–`202612220004` aparecen coincidentes en Local y Remote.
- Las versiones `202612220005`, `202612220006` y `202612220007` siguen presentes localmente y vacías en Remote. No se modificaron.

### Alcance, límites y seguridad
- La acción reconcilió únicamente el historial remoto de migraciones; no volvió a ejecutar el SQL de esquema.
- No se aplicaron migraciones Stripe, no se configuró Stripe, no se activó `RESEND_SEND_ENABLED`, no se enviaron correos y no se tocaron producción.
- La lista de migraciones verifica la correspondencia del historial, no la funcionalidad end-to-end de Resend. Siguen pendientes pruebas transaccionales, concurrencia, integración real con proveedor y entrega de correo.
- No se ejecutaron pruebas automatizadas ni cambios de código en este bloque.
- No se modificó ni eliminó `supabase/.temp/`.

### Resultado y siguiente paso
- Reconciliación del historial de Resend en AUTONOMIQ-TEST completada y verificada: 4/4 versiones esperadas.
- Siguiente paso: continuar la validación funcional de Resend en TEST sin habilitar envío externo hasta autorización explícita. Mantener Stripe 005–007 sin aplicar y respetar el orden de trabajo acordado.

## 88. Pruebas de contrato de Resend ejecutadas localmente (2026-12-22)

### Rama y estado del repositorio
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo: `3fb757db97b74ec298ab6e97767c46e44858181a` (`docs: record Resend migration history reconciliation in TEST`).
- El usuario verificó localmente que la rama sigue `origin/feature/auth-recovery-test` y que no hay cambios versionados pendientes. Permanece `?? supabase/.temp/`; se dejó intacto.

### Pruebas ejecutadas
Desde `/Users/ikerborjabad/Autonomiq`, con Node.js instalado, el usuario ejecutó individualmente:
- `node tests/resend-webhook-endpoint-contract.spec.cjs` — PASS (`Resend webhook endpoint contract passed`).
- `node tests/resend-webhook-migration-contract.spec.cjs` — PASS (`Resend webhook migration contract passed`).
- `node tests/email-composer-ui-contract.spec.cjs` — PASS (`Email composer UI contract: passed`).

Resultado: 3/3 pruebas de contrato estáticas superadas. No se reportaron errores.

### Alcance y límites
- Estas pruebas validan los contratos estáticos del endpoint, la migración del webhook y la interfaz de composición de borradores.
- No son pruebas end-to-end del proveedor, no demuestran entrega real, no validan concurrencia/transacciones PostgreSQL y no acreditan el envío de correo.
- No se enviaron correos, no se habilitó `RESEND_SEND_ENABLED`, no se modificaron secretos ni se tocó producción.
- No se modificó código de aplicación en este bloque; la actualización es documental.

### Siguiente paso
- Continuar con validación funcional aislada de Resend en AUTONOMIQ-TEST, revisando primero los tests y controles disponibles para no duplicar trabajo. Mantener el envío externo deshabilitado hasta autorización explícita. No aplicar migraciones Stripe ni adelantar su integración.


## 89. Pruebas unitarias Deno de Resend superadas (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo a esta actualización: `dd7bd2fe4ede5ede0ead2840954beb34a494ba54` (`docs: record passing Resend contract tests`).
- Se leyó la versión vigente del documento maestro antes de añadir esta entrada; no se modificó código de aplicación.

### Entorno local y pruebas ejecutadas
- El usuario instaló Deno en macOS Apple Silicon y verificó: `deno 2.9.10 (long term support, release, aarch64-apple-darwin)`.
- Desde `/Users/ikerborjabad/Autonomiq`, ejecutó:
  `deno test supabase/functions/_shared/resend_test.ts supabase/functions/_shared/resend_webhook_test.ts supabase/functions/_shared/resend_webhook_signature_test.ts`.
- Deno comprobó los tres archivos y ejecutó:
  - `resend_test.ts`: 9/9 PASS.
  - `resend_webhook_test.ts`: 5/5 PASS.
  - `resend_webhook_signature_test.ts`: 5/5 PASS.
- Resultado total reportado por Deno: `ok | 19 passed | 0 failed` (151 ms).

### Alcance y límites
- Las pruebas unitarias cubren la compuerta de envío deshabilitada por defecto, ausencia de API key, validación de contenido y claves de idempotencia, solicitud autenticada con cabecera estable, errores/rate limits del proveedor, fallos de red/respuestas malformadas, eventos webhook y correlación, y verificación de firma Svix sobre el cuerpo exacto, tolerancia temporal y límites de payload.
- Son pruebas unitarias con red/proveedor simulados; no demuestran entrega real, funcionamiento end-to-end con la cuenta Resend, concurrencia/transacciones PostgreSQL ni despliegue correcto.
- No se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se cambiaron secretos, no se aplicaron migraciones y no se tocó producción.
- No se dispone aún de una comprobación nueva del estado local de Git después de las pruebas; el HEAD remoto anterior sí está verificado.

### Resultado y siguiente paso
- Validación unitaria Deno de Resend completada: 19/19 PASS.
- Siguiente paso: revisar y ejecutar, si existen y son seguras, las pruebas de integración/contrato restantes y validar el flujo en AUTONOMIQ-TEST sin habilitar envío externo. Mantener el presupuesto en 0 €, el entorno TEST separado y producción intacta.


## 90. Pruebas unitarias Deno de seguridad, Gemini, billing y Stripe webhook (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo: `1bd988c34f6243653aa34992d9c9d26d4d048ef2` (`docs: record passing Resend Deno unit tests`).
- Documento maestro leído antes de añadir esta sección. No se modificó código de aplicación.

### Pruebas ejecutadas por el usuario
Desde `/Users/ikerborjabad/Autonomiq`, con Deno 2.9.10:
```bash
deno test \
  supabase/functions/_shared/security_test.ts \
  supabase/functions/_shared/gemini_test.ts \
  supabase/functions/_shared/billing_test.ts \
  supabase/functions/_shared/stripe_webhook_test.ts \
  supabase/functions/_shared/stripe_webhook_handler_test.ts
```
Resultados:
- `security_test.ts`: 9/9 PASS.
- `gemini_test.ts`: 4/4 PASS.
- `billing_test.ts`: 5/5 PASS.
- `stripe_webhook_test.ts`: 3/3 PASS.
- `stripe_webhook_handler_test.ts`: 5/5 PASS.
- Total informado por Deno: `ok | 26 passed | 0 failed` (122 ms).

### Resultado acumulado y límites
- En las secciones 89 y 90 constan 45 pruebas unitarias Deno superadas: 19 de Resend y 26 de seguridad/Gemini/billing/Stripe webhook.
- Las pruebas son unitarias y usan dependencias simuladas; no demuestran integraciones reales con proveedores, pagos reales, entrega de correo, despliegue ni comportamiento end-to-end.
- No se activó envío Resend, no se realizaron pagos, no se cambiaron secretos, no se aplicaron migraciones y no se tocó producción.
- La ejecución local de estas pruebas no equivale a una ejecución completa del workflow de GitHub Actions.

### Siguiente paso
- Ejecutar localmente el `deno check` del workflow sobre las Edge Functions indicadas y resolver solo errores reproducibles. Después revisar los contratos estáticos y pruebas de navegador, sin desplegar ni activar servicios externos.


## 91. Comprobación de tipos Deno de Edge Functions completada (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo: `dcea2fbfd812cb997d97eaa5d2f3b90adf5630bc` (`docs: record passing security and integration unit tests`).
- Documento maestro leído antes de actualizarlo.

### Comando ejecutado por el usuario
Desde el repositorio local:
```bash
deno check \
  supabase/functions/_shared/billing.ts \
  supabase/functions/_shared/stripe_webhook.ts \
  supabase/functions/_shared/stripe_webhook_handler.ts \
  supabase/functions/autonomiq-ai/index.ts \
  supabase/functions/autonomiq-email/index.ts \
  supabase/functions/resend-webhook/index.ts \
  supabase/functions/stripe-webhook/index.ts
```
- Deno mostró `Check` para los siete archivos y volvió al prompt sin errores visibles.
- Resultado reportado: comprobación de tipos completada sin errores en los siete módulos.
- No se ejecutó aquí una compilación/deploy ni una invocación live de Edge Functions.

### Resultado acumulado
- Tests unitarios Deno registrados en secciones 89–90: 45 PASS, 0 FAIL.
- `deno check`: 7/7 módulos comprobados sin errores visibles.
- Pruebas de contrato Node de Resend registradas en sección 88: 3/3 PASS.
- Estas pruebas estáticas/unitarias no demuestran entrega real, persistencia transaccional/concurrencia en PostgreSQL ni end-to-end con el proveedor.

### Alcance y seguridad
- No se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se modificaron secretos, no se aplicaron migraciones, no se ejecutó deploy y no se tocó producción.
- El workflow `.github/workflows/autonomiq-checks.yml` contiene además contratos Node, controles estáticos de privilegios/alcance de correo, comprobación HTML/JavaScript, AI Manager, Playwright y un smoke remoto limitado a AUTONOMIQ-TEST; los checks remotos y la ejecución completa del workflow no quedan acreditados por el comando local anterior.
- El workflow de push ignora cambios bajo `docs/**`; un commit de documentación no dispara esas comprobaciones automáticamente.

### Siguiente paso
- Ejecutar en local los contratos Node y las validaciones HTML/JavaScript/Playwright disponibles, evitando reinstalaciones/repeticiones innecesarias. Después, revisar el estado real de AUTONOMIQ-TEST para validar creación y aprobación de borradores sin permitir envío externo. Mantener servicios de pago y producción intactos.


## 92. Contratos de migraciones de billing y Stripe superados (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo verificado: `a1a446c89e348a7a8edbabebb1813bf20ec93ec5`.
- El documento maestro fue leído antes de esta actualización.

### Pruebas ejecutadas localmente por el usuario
```bash
node tests/company-billing-migration-contract.spec.cjs
node tests/stripe-trial-webhook-migration-contract.spec.cjs
node tests/stripe-subscription-reconciliation-contract.spec.cjs
node tests/stripe-webhook-endpoint-contract.spec.cjs
```
Resultado reportado:
- Company billing migration contract: PASS.
- Stripe trial-claim and webhook-ledger migration contract: PASS.
- Stripe subscription reconciliation migration contract: PASS.
- Stripe webhook endpoint contract: PASS.
- Total de este bloque: 4/4 PASS, 0 FAIL.

### Alcance
- Son pruebas de contrato locales sobre archivos del repositorio. No prueban cobros, suscripciones reales, recepción de webhooks en producción ni estado remoto de PostgreSQL.
- No se han ejecutado pagos, cambiado configuración/secretos, activado billing, desplegado funciones ni tocado producción.

### Siguiente paso
- Ejecutar la validación local de estructura HTML, sintaxis JavaScript inline e integración AI Manager, y después Playwright. No repetir contratos ya superados salvo que cambien los archivos cubiertos.


## 93. Validación de estructura HTML y sintaxis JavaScript (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo comprobado: `5c07d12adf1de287d6b51a5eb6c5c34b4b38681f`.
- Documento maestro leído antes de actualizarlo.

### Comprobación local reportada
El usuario sincronizó el commit `5c07d12` y ejecutó el validador Python de estructura de `index.html`, seguido de `node --check /tmp/autonomiq-inline.js`.
Salida reportada:
```
HTML parsed; 131 IDs checked; 1 inline script(s) extracted.
```
- El analizador no informó IDs duplicados ni discrepancia entre aperturas/cierres de scripts.
- `node --check` terminó y devolvió el prompt sin errores visibles.
- Resultado: estructura HTML parseada correctamente; sintaxis del JavaScript inline aparentemente válida. No se ha inspeccionado un log de proceso independiente, por lo que se registra la salida exacta observada.

### Alcance y límites
- No se ha validado visualmente el renderizado ni comportamiento en navegador.
- No se ha probado aún Playwright ni el smoke remoto de AUTONOMIQ-TEST.
- No se modificó código de producto, no se desplegó, no se enviaron correos, no se activó billing y no se tocó producción.

### Siguiente paso
- Ejecutar en local la validación de integración del AI Manager y, a continuación, Playwright. La suite Playwright contiene pruebas de interfaz, solicitudes, contrato de Edge Functions, i18n y recuperación de autenticación; puede revelar fallos que no detecta el análisis estático.


## 94. Suite Playwright local superada (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama de trabajo: `feature/auth-recovery-test`.
- Documento maestro recuperado de la rama antes de actualizarlo; blob previo: `e634a9233f4f18fd1f3668157127e701f833b6f8`.
- Último commit de referencia previamente sincronizado por el usuario: `9b3ea4b3733a152dd51b42aef593244ddce42713` (`docs: record HTML and inline JavaScript checks`). No se ha recibido una nueva salida local de `git status` ni `git log` tras esta ejecución.

### Preparación del entorno local
- Node.js/npm ya estaban instalados. El usuario instaló Playwright localmente con `npm install --no-save @playwright/test`; no se añadió como dependencia declarada del proyecto.
- Playwright verificado: `1.66.1`.
- Chromium, Chrome Headless Shell y FFmpeg descargados mediante `npx playwright install chromium`; `npx playwright install --list` confirmó sus rutas locales.
- La primera ejecución de Playwright falló en cuatro pruebas por `ERR_CONNECTION_REFUSED` al no estar escuchando el servidor HTTP local en `127.0.0.1:4173`. No se atribuyó ese fallo al código de la aplicación.
- Se inició el servidor local con `python3 -m http.server 4173 --bind 127.0.0.1` en una segunda Terminal y se repitió la suite.

### Pruebas ejecutadas y resultado
Comando ejecutado desde `/Users/ikerborjabad/Autonomiq`:
```bash
npx playwright test \
  tests/ai-manager.spec.cjs \
  tests/request-validation.spec.cjs \
  tests/edge-function-contract.spec.cjs \
  tests/i18n.spec.cjs \
  tests/auth-recovery.spec.cjs
```
- Resultado final reportado por Playwright: `12 passed (8.8s)`, 0 fallidas.
- AI Manager: PASS.
- Contrato de seguridad de Edge Function: PASS.
- Migración de preferencias/RLS y locales soportados: PASS.
- Validación de descripción significativa de nuevas solicitudes: PASS.
- Cobertura de claves y mensajes dinámicos en los cinco idiomas: PASS.
- Ausencia de literales sin traducir en llamadas de mensajes/alertas: PASS.
- Consistencia del slug de Edge Function: PASS.
- Etiquetado de textos y atributos traducibles: PASS.
- Recuperación de preferencia de idioma tras cerrar e iniciar sesión (mock frontend): PASS.
- Solicitud de restablecimiento de contraseña y URL de redirección: PASS.
- Evento PASSWORD_RECOVERY y actualización segura de contraseña (mock frontend): PASS.

### Alcance, límites y seguridad
- La primera ejecución con 4 fallos queda clasificada como intento inválido por servidor local no iniciado; la repetición con el servidor activo es la evidencia válida: 12/12 PASS.
- Las pruebas de recuperación de contraseña y persistencia de idioma utilizan mocks del frontend; no sustituyen pruebas live con Auth/Supabase. La prueba del contrato de Edge Function tampoco acredita por sí sola el estado remoto del servicio.
- No se ejecutó despliegue, no se enviaron correos, no se activó `RESEND_SEND_ENABLED`, no se hicieron pagos ni se habilitó billing, no se modificaron secretos y no se tocó producción.
- La instalación local de Playwright fue no persistente (`--no-save`). No se ha comprobado todavía el estado de Git local después de la instalación ni si `node_modules` está ignorado; revisar antes de cualquier commit.

### Resultado y siguiente paso
- Suite Playwright local: 12/12 PASS.
- Siguiente paso: comprobar en el Mac `git status --short --branch` y `git log -1 --oneline`, confirmar que la rama sigue `feature/auth-recovery-test` y que no hay cambios inesperados; mantener intacto `supabase/.temp/`. Después revisar la ejecución CI correspondiente y decidir qué pruebas TEST remotas faltan, sin activar servicios externos ni tocar producción.


## 95. Exclusión de artefactos locales de desarrollo (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama remota comprobada antes de este cambio: `feature/auth-recovery-test`.
- HEAD previo: `efed6320e1b97e141cc81fbe05f6862b3db24119`.
- El usuario ejecutó `git check-ignore -v artifacts node_modules supabase/.temp test-results`; no hubo salida, lo que confirmó que ninguna de esas rutas estaba ignorada.
- El listado local de la raíz no mostró un archivo `.gitignore`.
- Se comprobó el HEAD remoto y que `.gitignore` no existía en la rama antes de crearlo.

### Cambio aplicado
- Se creó `.gitignore` en `feature/auth-recovery-test`.
- Commit: `ac40eb8de906d599d20efadaae6e8d79239fd66c` (`chore: ignore local test artifacts`).
- Reglas añadidas:
  - `/node_modules/`
  - `/artifacts/`
  - `/test-results/`
  - `/supabase/.temp/`
- La regla de Supabase solo excluye el estado temporal local del CLI; no se borró ni modificó ningún archivo o carpeta local. No se añadieron dependencias ni artefactos al repositorio.

### Verificación y límites
- Se volvió a leer el archivo `.gitignore` desde GitHub y su contenido coincide con las cuatro reglas anteriores.
- HEAD remoto verificado tras el commit: `ac40eb8de906d599d20efadaae6e8d79239fd66c`.
- Todavía falta que el usuario haga pull y compruebe localmente `git status` y `git check-ignore -v`; no afirmar que las carpetas ya están ignoradas en su Mac hasta recibir esa salida.
- No se ejecutaron pruebas, workflows, despliegues ni operaciones contra Supabase. No se tocaron producción, secretos, correo ni billing.

### Siguiente paso
- Sincronizar este commit en el Mac con `git pull --ff-only origin feature/auth-recovery-test`; después verificar que las cuatro rutas aparecen como ignoradas y que `git status --short --branch` no muestra esos directorios. Mantener intactos sus contenidos.


## 96. Sincronización local y verificación de reglas .gitignore (2026-12-22)

### Verificación reportada por el usuario
- Ejecutó `git pull --ff-only origin feature/auth-recovery-test`.
- Resultado: fast-forward desde `efed632` hasta `ffcc2fa`, incorporando `.gitignore` y la actualización de este documento.
- `git status --short --branch` mostró únicamente:
  `## feature/auth-recovery-test...origin/feature/auth-recovery-test`
  Por tanto, el árbol de trabajo local está limpio y la rama local está sincronizada con `origin`.
- `git check-ignore -v artifacts node_modules supabase/.temp test-results` confirmó:
  - `.gitignore:5:/artifacts/`
  - `.gitignore:2:/node_modules/`
  - `.gitignore:9:/supabase/.temp/`
  - `.gitignore:6:/test-results/`
- Las cuatro carpetas siguen existiendo localmente; solo se excluyen del seguimiento de Git. No se borró ni alteró su contenido.

### Estado y siguiente paso
- Commit remoto de referencia: `ffcc2fa4c13236188b69dc935ae76f892530e236`.
- Bloque de higiene del repositorio cerrado. No se ejecutaron pruebas, workflows, despliegues ni operaciones contra Supabase.
- Retomar la validación técnica pendiente de Resend/AUTONOMIQ-TEST sin habilitar envío externo, cambiar secretos, activar billing ni tocar producción.


## 97. Validación unitaria y contratos locales de Resend; migraciones Stripe identificadas (2026-12-22)

### Rama, sincronización y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama sincronizada localmente por el usuario: `feature/auth-recovery-test`.
- Pull reportado: fast-forward desde `ffcc2fa` hasta `d87f9dd`; el pull incorporó únicamente la actualización previa del documento maestro.
- La lista de migraciones remotas se ejecutó con Supabase CLI 3.7.0 contra el ref `agizfwkfguahrkjxedrc`, identificado como AUTONOMIQ-TEST.
- No se recibió `git status` ni `git log` después de estas pruebas; el HEAD local exacto y la limpieza del árbol no se vuelven a afirmar en esta entrada.

### Pruebas ejecutadas por el usuario
- Tests Deno:
  - `supabase/functions/_shared/resend_test.ts`: 9/9 PASS.
  - `supabase/functions/_shared/resend_webhook_test.ts`: 5/5 PASS.
  - `supabase/functions/_shared/resend_webhook_signature_test.ts`: 5/5 PASS.
  - Total: `19 passed | 0 failed`.
- Contratos Node:
  - `node tests/resend-webhook-migration-contract.spec.cjs`: PASS.
  - `node tests/resend-webhook-endpoint-contract.spec.cjs`: PASS.
- Resultado de este bloque: 19/19 tests Deno y 2/2 contratos Node superados.

### Auditoría de historial de migraciones
- `supabase migration list --remote=agizfwkfguahrkjxedrc` mostró coincidencia local/remota para:
  - `202612200001` a `202612200003`.
  - `202612210001`.
  - `202612220001` a `202612220004`.
- Las versiones `202612220005`, `202612220006` y `202612220007` existen localmente en el repositorio, pero aparecen sin versión remota registrada.
- Se leyeron los tres SQL desde la rama:
  - `202612220005_company_billing.sql`: tabla de estado de facturación por empresa, RLS de lectura para el propietario y escrituras reservadas a service_role.
  - `202612220006_stripe_trial_and_webhook_ledger.sql`: registro de elegibilidad de prueba única por propietario, ledger de eventos Stripe y RPCs restringidos a service_role.
  - `202612220007_stripe_subscription_reconciliation.sql`: cola/generaciones de reconciliación de suscripciones, RLS y RPCs restringidos a service_role.
- Estas tres migraciones pertenecen al bloque Stripe, no a Resend. Se mantienen pendientes y no deben aplicarse durante el cierre de Resend.

### Seguridad, alcance y límites
- No se ejecutó `migration repair`, no se aplicó SQL, no se desplegaron funciones, no se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se modificaron secretos ni se tocó producción.
- Los tests Deno usan dependencias simuladas y los contratos Node inspeccionan estructura/código; no prueban envío real, entrega, transacciones/concurrencia PostgreSQL ni integración end-to-end con Resend.
- La salida del CLI mostró el encabezado `Target: project AUTONOMIQ-TEST (agizfwkfguahrkjxedrc) · production`. El project ref coincide con el de TEST registrado, pero la etiqueta `production` del CLI no se interpreta aquí como validación del entorno; no se realizó ninguna escritura.
- Persisten pendientes las pruebas de flujo funcional en TEST y de integración real con Resend sin habilitar envío externo.

### Decisión y siguiente paso
- Mantener las migraciones Stripe 005–007 sin aplicar y continuar exclusivamente con validación funcional segura de Resend en AUTONOMIQ-TEST.
- Antes de cualquier operación de escritura en Supabase, confirmar de forma inequívoca el project ref y el entorno en el Dashboard.
- Mantener correo saliente deshabilitado y no realizar envíos externos hasta autorización explícita.


## 98. Auditoría visual de Edge Functions Resend en AUTONOMIQ-TEST (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota comprobada antes de editar: `feature/auth-recovery-test`.
- HEAD previo: `c8d50420b7ae8b1f2a230508ae437a650d8d81b1`.
- Documento maestro leído desde esa rama; blob previo: `ab7d7a07b6282f78b9ba9b1216c5b9b6b056b6c2`.
- El usuario confirmó en su Mac el fast-forward local desde `d87f9dd` hasta `c8d5042`; `git status --short --branch` mostró únicamente `## feature/auth-recovery-test...origin/feature/auth-recovery-test`, sin cambios pendientes.

### Evidencia observada en Supabase Dashboard
- El proyecto mostrado en el Dashboard es `AUTONOMIQ-TEST`; las URL visibles de ambas funciones contienen el project ref `agizfwkfguahrkjxedrc`.
- La lista de Edge Functions muestra `autonomiq-email` y `resend-webhook` desplegadas.
- `autonomiq-email`:
  - URL observada: `/functions/v1/autonomiq-email`.
  - Overview: último despliegue indicado como hace 3 horas; el panel indicó 2 invocaciones desde el último despliegue y ningún error.
  - Logs (filtro Last 24 hours): aparecen varias peticiones POST y OPTIONS con HTTP 200, además de mensajes de arranque y apagado. Esto confirma respuestas HTTP satisfactorias en las peticiones visibles, pero no demuestra que se haya enviado o entregado correo.
  - Settings: `Verify JWT with legacy secret` aparece ON. Se conserva así; coincide con el requisito de autenticación de usuario del flujo de la función.
- `resend-webhook`:
  - URL observada: `/functions/v1/resend-webhook`.
  - Overview: último despliegue indicado como hace 4 horas; el panel indicó 2 invocaciones desde el último despliegue y ningún error.
  - Logs (Last 24 hours): aparecen dos peticiones POST con HTTP 200, más arranque y apagado. No se ve en la captura el contenido del evento ni evidencia de correlación/persistencia; por tanto, no se afirma que un evento auténtico de Resend haya sido procesado.
  - Settings: `Verify JWT with legacy secret` aparece OFF. Se conserva así para que la función pueda validar la firma Svix/Resend mediante su lógica propia.
- En la cabecera del Dashboard se observa la rama `main` con etiqueta `PRODUCTION` dentro del proyecto llamado `AUTONOMIQ-TEST`. La captura no permite determinar por sí sola el significado operativo de esa etiqueta. No se cambió de rama ni se realizó ninguna escritura en Supabase; la semántica de la etiqueta queda como punto de cautela antes de futuras operaciones remotas.

### Decisiones, límites y seguridad
- No se pulsó Test ni Deploy, no se cambiaron Settings ni secretos, no se ejecutó SQL ni se aplicaron/repararon migraciones.
- `RESEND_SEND_ENABLED` permanece sin activar según el estado previamente registrado; no se enviaron correos ni se confirmó entrega.
- No se modificó producción, no se activó billing y no se incurrió en gasto.
- Las respuestas HTTP 200 no sustituyen pruebas de lógica interna, validación de firma, persistencia del evento, correlación con destinatarios ni entrega de correo.
- Mantener `autonomiq-email` con JWT ON y `resend-webhook` con JWT OFF; no cambiar estas opciones sin una revisión específica del código y del entorno.

### Resultado y siguiente paso
- Auditoría visual de presencia, logs y configuración JWT de ambas funciones completada; integración Resend todavía no está cerrada.
- Siguiente paso: inspeccionar el flujo de creación/recuperación/aprobación de borradores y sus RPCs en AUTONOMIQ-TEST mediante pruebas seguras y de solo lectura cuando sea posible. Antes de cualquier operación de escritura, aclarar el significado de la etiqueta `PRODUCTION` en la rama `main` del proyecto AUTONOMIQ-TEST. No habilitar envío externo ni tocar producción.


## 99. Verificación funcional de Resend: envío y webhook entregado en AUTONOMIQ-TEST (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada antes de editar: `feature/auth-recovery-test`.
- HEAD previo: `5d5d5c2265263e902afe1afdcfbf80796351a062`.
- Documento maestro leído desde la rama antes de actualizarlo; blob previo: `a5507479b9772c76285a549cc8339174040609fd`.

### Evidencia SQL de solo lectura aportada desde AUTONOMIQ-TEST
- En `public.email_outbox` existen dos registros: un `draft` y un `sent`.
- El registro `sent` tiene `purpose=service_request_reply`, `delivery_status=delivered`, `attempt_count=1`, aprobación registrada, `provider_message_id` presente y sin `last_error`.
- En `public.resend_webhook_events`, el mismo `outbox_id` tiene dos eventos:
  - `email.sent`, con `processing_status=applied`.
  - `email.delivered`, con `processing_status=applied`.
- Para ambos eventos, `provider_email_id` coincide con `email_outbox.provider_message_id` y `outbox_id` coincide con el ID del registro de salida.
- Los timestamps reportados sitúan la creación del borrador antes de su aprobación; los eventos del proveedor fueron recibidos y aplicados después del envío.

### Conclusión verificada y alcance
- La evidencia confirma una ejecución real de envío desde AUTONOMIQ-TEST y la recepción/procesamiento de los eventos `email.sent` y `email.delivered` de Resend, correlacionados con el mismo registro de salida y el mismo identificador de proveedor.
- `delivered` es el estado comunicado por el proveedor y aplicado por el webhook; no constituye una comprobación independiente de que el destinatario haya leído el mensaje.
- No se consultaron ni copiaron direcciones de correo, asunto, cuerpo, identificadores personales ni secretos.
- La evidencia de esta entrada procede de consultas SQL de solo lectura ejecutadas por el usuario y de sus resultados compartidos en la conversación; no se ejecutó SQL desde esta sesión.
- No se cambió código, configuración ni secretos en este bloque. No se activó billing ni se tocó producción. Este registro confirma el envío que ya aparece en la base de datos; no se inició un envío adicional durante la auditoría.

### Estado y siguiente paso
- Se cierra la comprobación de trazabilidad de un envío Resend en AUTONOMIQ-TEST: registro de salida, aprobación, identificador del proveedor y ambos eventos del webhook correlacionan correctamente.
- Sigue pendiente revisar el contrato de UI del compositor y cerrar las pruebas funcionales restantes del flujo de borradores sin generar otro envío externo. Mantener `RESEND_SEND_ENABLED` sin cambios y no enviar más correos sin autorización explícita.


## 100. Contratos locales del compositor de correo y endpoint Resend superados (2026-12-22)

### Rama y estado
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD antes de esta actualización: `cac59598a737b4f160efd3283bef440d3277f293`.
- Documento maestro leído antes de editar; blob: `9e25310105ddb33e386e9ee80f34285cbea4a4c9`.
- El usuario sincronizó previamente el commit de la sección 99 mediante `git pull --ff-only`; su salida mostró fast-forward y rama limpia.

### Pruebas ejecutadas localmente por el usuario
- `node tests/email-composer-ui-contract.spec.cjs`: PASS (`Email composer UI contract: passed`).
- `node tests/resend-webhook-endpoint-contract.spec.cjs`: PASS (`Resend webhook endpoint contract passed`).

### Alcance y límites
- Queda verificado que los contratos estáticos actuales del compositor y del endpoint webhook pasan en el entorno local del usuario.
- Estas dos pruebas no sustituyen una prueba de navegador con backend real ni verifican por sí solas el estado remoto desplegado.
- Las pruebas Deno de Resend (19/19), los contratos de migraciones/webhook y la trazabilidad SQL de los eventos `email.sent` y `email.delivered` constan en entradas anteriores.
- En este bloque no se modificó código de aplicación, no se ejecutó SQL, no se enviaron correos, no se modificaron secretos ni se desplegó ninguna función. Producción y billing permanecieron intactos.

### Estado y siguiente paso
- Contratos locales del compositor y endpoint webhook superados.
- Mantener `RESEND_SEND_ENABLED` y la configuración actual sin cambios; no realizar más envíos sin autorización explícita.
- Pendiente para cerrar el bloque Resend: completar las comprobaciones seguras restantes del flujo de borradores y confirmar los límites del entorno AUTONOMIQ-TEST antes de cualquier prueba de escritura. Después continuar según el orden acordado del proyecto.


## 101. Revisión estática del flujo de borradores Resend y plan de pruebas seguras (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD antes de esta actualización: `24973b39ebbd715b90a8d4467a1fbdd17befbfad`.
- El usuario sincronizó ese commit mediante `git pull --ff-only origin feature/auth-recovery-test`; la salida mostró fast-forward `cac5959..24973b3` y `git status --short --branch` sin cambios locales.

### Código inspeccionado (lectura estática, sin modificaciones)
- `index.html`, blob `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`:
  - `openRequestDetails()` consulta `email_outbox` filtrando por solicitud, empresa y estado `draft`; si encuentra uno, carga asunto y texto en el compositor y habilita el control de aprobación/envío asociado al ID del borrador.
  - Si falla la consulta del borrador, bloquea guardar y reemplazar (fail-closed).
  - `submitEmailDraft()` invoca `autonomiq-email` con acción `draft`; distingue creación/recuperación y reemplazo, y bloquea reintentos cuando el resultado no puede confirmarse.
  - El envío permanece en una acción separada `approve_and_send`, con confirmación explícita de interfaz.
- `supabase/migrations/202612220001_atomic_email_drafts.sql`, blob `6de8a6b18827cd3737e27d614cc809c85cd8ef91`: RPC owner-scoped con `auth.uid()`, validación de solicitud/empresa/cliente, límites de contenido y bloqueo transaccional por solicitud; devuelve el borrador existente sin sobrescribirlo.
- `supabase/migrations/202612220002_replace_email_drafts.sql`, blob `f332a9ca5557103172aeb60be5ed61ff6a7fad41`: permite reemplazo explícito solo mientras el registro siga en estado `draft`, bajo el mismo bloqueo.
- `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`, blob `d5cf3ad59099f8e2d98c45b01b4927a3de5fec0c`: revoca INSERT directo a `authenticated`; la creación debe pasar por la RPC.

### Resultado, límites y seguridad
- La inspección confirma que el código contempla recuperación del borrador, creación idempotente por solicitud y reemplazo explícito; es una conclusión estática, no una prueba de ejecución real.
- No se encontró mediante la búsqueda de código una prueba específica dedicada a la secuencia funcional de crear, recuperar y reemplazar borradores. La búsqueda no sustituye una exploración exhaustiva de todos los archivos del repositorio.
- En este bloque no se ejecutaron pruebas, no se modificó código de aplicación, no se ejecutó SQL, no se realizaron escrituras en Supabase, no se enviaron correos, no se activó `RESEND_SEND_ENABLED`, no se cambiaron secretos ni se desplegó. Producción y billing permanecieron intactos.
- Sigue sin aclararse la etiqueta `PRODUCTION` observada anteriormente en el selector de rama `main` dentro del proyecto identificado como AUTONOMIQ-TEST; no hacer escrituras remotas hasta confirmar inequívocamente el entorno.

### Siguiente paso exacto
- Diseñar y añadir pruebas automatizadas aisladas para el flujo de borradores: creación, segunda llamada que recupera el mismo ID sin duplicar, reemplazo explícito, rechazo de reemplazo tras dejar de ser `draft`, aislamiento por propietario y concurrencia/idempotencia.
- Separar contratos/unit tests locales de cualquier prueba PostgreSQL/Auth live. Para pruebas live, exigir confirmación inequívoca del proyecto TEST y datos de prueba aislados; no invocar `approve_and_send` ni contactar con Resend.
- No activar envío externo ni tocar producción. Mantener el orden acordado: cerrar Resend antes de avanzar a Stripe.


## 102. Contrato automatizado del flujo de borradores Resend y CI superado (2026-12-22)

### Rama, commits y archivos
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD de código antes de esta actualización: `2f7a22a7be401e5602af2d84c8910f77d8f878aa`.
- Archivos añadidos/modificados:
  - Nuevo `tests/email-draft-flow-contract.spec.cjs`: contrato estático del flujo de borradores.
  - `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato dentro de `static-checks`.
- No se modificaron `index.html`, Edge Functions ni migraciones SQL.

### Cobertura de la nueva prueba
- Comprueba que la autenticación del endpoint ocurre antes de procesar acciones.
- Comprueba que la acción `draft` está separada de `approve_and_send` y no llama al proveedor ni a la RPC de claim.
- Comprueba la llamada a la RPC atómica con el parámetro explícito `p_replace_existing`.
- Comprueba estáticamente el bloqueo transaccional por solicitud, el scope del propietario/empresa/cliente, la recuperación del borrador existente sin crear otro, y el reemplazo solo mientras el estado siga siendo `draft`.
- Comprueba que el cliente autenticado no puede insertar directamente en `email_outbox`.
- Comprueba la consulta de borrador de la UI limitada a solicitud/empresa/estado, y el cierre seguro cuando falla la consulta.
- Límite: es un contrato estático de código/SQL. No ejecuta PostgreSQL, no demuestra concurrencia real ni sustituye una prueba Auth/RLS en vivo.

### CI y pruebas
- Run #51144832775, commit `2f7a22a7be401e5602af2d84c8910f77d8f878aa`: **success**.
  - `Verify Resend email draft flow contract`: success.
  - `Run browser validation and AI Manager tests`: success.
  - `deployed-test-smoke`: success.
- El smoke remoto de AUTONOMIQ-TEST terminó correctamente; las pruebas de persistencia de preferencias y Gemini quedaron `skipped` por no formar parte de este evento.
- En la primera iteración, el nuevo contrato falló por una aserción de autenticación ubicada en el bloque equivocado; se corrigió para comprobar la autenticación previa al despacho de acciones. La ejecución final del contrato y del workflow completo pasó.
- Despliegues `Deploy AUTONOMIQ email to TEST` y `Deploy Resend webhook to AUTONOMIQ-TEST`: `skipped`; no se desplegó código.

### Seguridad y límites
- No se ejecutó SQL ni se escribieron datos en Supabase.
- No se envió correo, no se invocó la acción `approve_and_send`, no se activó `RESEND_SEND_ENABLED`, no se cambiaron secretos ni se habilitó billing.
- No se tocó producción.
- La etiqueta `PRODUCTION` observada en el selector de rama `main` dentro del proyecto AUTONOMIQ-TEST continúa sin aclararse; no hacer pruebas live de escritura hasta confirmar el entorno inequívocamente.

### Siguiente paso exacto
- Sincronizar el commit documental de esta sección en el Mac.
- Después, planificar una prueba transaccional real de creación/recuperación/reemplazo con usuario y datos de prueba aislados en AUTONOMIQ-TEST, pero solo cuando se aclare la etiqueta de entorno. La prueba no debe llamar a `approve_and_send` ni contactar con Resend.
- No cerrar Resend como integración completamente validada todavía: falta la prueba de escritura/lectura de borradores con PostgreSQL/Auth reales y la verificación de permisos RLS en sesión autenticada.



## 103. Auditoría del harness de pruebas Resend y separación de pruebas live TEST (2026-12-22)

### Rama, commits y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD actual antes de esta actualización: `83c7cf2a962d1f7a02cf4226b2c8ec2f6bcd21dc` (commit documental de la sección 102; su padre es el commit de código `2f7a22a7be401e5602af2d84c8910f77d8f878aa`).
- Documento maestro leído antes de editar; blob actual: `3b727eaead774867ebb3bb1babe4effe2411e097`.
- La rama se localizó mediante la búsqueda de ramas de GitHub y se contrastó el HEAD consultando los commits recientes de esa rama.

### Inventario verificado de pruebas
- El repositorio no contiene `package.json` en la raíz; el workflow instala Playwright y Supabase JS de forma explícita con `npm install --no-save`.
- En `tests/` ya existen, entre otras, las pruebas `email-draft-flow-contract.spec.cjs`, `email-composer-ui-contract.spec.cjs`, `resend-webhook-endpoint-contract.spec.cjs` y `resend-webhook-migration-contract.spec.cjs`. No crear duplicados de estos contratos.
- El contrato `email-draft-flow-contract.spec.cjs` cubre estáticamente la separación draft/envío, autenticación, RPC, bloqueo, scope de propietario y reemplazo permitido solo en estado draft. No ejecuta PostgreSQL ni demuestra RLS/concurrencia en vivo.
- Existe `tests/deployed-user-preferences.spec.cjs`: prueba live autenticada que modifica temporalmente la preferencia del usuario y restaura el valor previo (o elimina la fila si no existía). El workflow la ejecuta solo con `workflow_dispatch` o un push cuyo mensaje incluya `[run-preferences-test]`.
- Existe `tests/deployed-edge-function-integration.spec.cjs`: prueba live que crea una solicitud temporal, invoca `autonomiq-ai` y elimina/verifica la eliminación de esa solicitud. Requiere credenciales TEST y la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`; el workflow además exige la variable de repositorio correspondiente y un disparador explícito `[run-gemini-test]` o `workflow_dispatch`.
- Existe `tests/deployed-edge-function-smoke.spec.cjs`: prueba remota de solo lectura funcional (preflight CORS y rechazo sin sesión) que el workflow ejecuta en el job de smoke.
- La auditoría confirma que ya hay harness y gates para preferencias/Gemini; no se deben volver a crear ni lanzar automáticamente pruebas que escriben datos. El flujo live de borradores Resend aún no tiene una prueba dedicada de create/recover/replace con PostgreSQL/Auth reales identificada en el inventario.

### Entorno y seguridad
- Los workflows de despliegue auditados en el bloque anterior apuntan al project ref `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST). La etiqueta `PRODUCTION` asociada a la única rama `main` describe la rama principal/producción de ese proyecto Supabase; no demuestra que sea el entorno comercial de producción de AUTONOMIQ. La separación relevante se verifica por el project ref del proyecto TEST.
- En este bloque solo se leyó GitHub. No se ejecutó ningún test, no se invocó Supabase, no se modificaron datos, no se enviaron correos, no se desplegó, no se modificaron secretos ni se activó billing. Producción comercial permanece intacta.
- No se ha probado todavía el flujo live de borradores Resend con PostgreSQL/Auth/RLS. Tampoco se ha confirmado mediante ejecución local un harness de PostgreSQL aislado.

### Decisión y siguiente paso
- No repetir contratos existentes ni disparar los workflows de preferencias/Gemini: ambos pueden escribir datos.
- Siguiente paso técnico: inspeccionar configuración Supabase y migraciones para determinar si se puede levantar una base local aislada y probar allí la RPC de borradores con dos usuarios, recuperación idempotente, reemplazo condicionado al estado draft y aislamiento RLS. Si el entorno local no existe o requiere cambios de herramientas, preparar primero un plan seguro; no usar la base remota como sustituto.
- Mantener Resend sin nuevos envíos y no invocar `approve_and_send`. Cerrar Resend solo tras validar el ciclo de borradores y permisos con PostgreSQL/Auth reales en entorno aislado.
- Tras cerrar Resend, continuar con la integración Stripe en modo de pruebas y sin activar billing ni realizar cargos. La captación comercial, landing pages y publicidad automatizada se desarrollarán después de asegurar el flujo del producto y sus controles de consentimiento, presupuesto y revisión humana.


## 104. Viabilidad de pruebas PostgreSQL locales para borradores Resend (2026-12-22)

### Configuración y migraciones inspeccionadas
- `supabase/config.toml` (blob `6b83d665eca4388cd0888db66a456dc2165bcbf0`) declara `project_id = "agizfwkfguahrkjxedrc"`, el identificador de AUTONOMIQ-TEST. La configuración no contiene credenciales ni una URL remota.
- Existe `supabase/migrations/202612200002_test_environment_baseline.sql`, que crea el esquema mínimo de empresas, clientes, solicitudes y citas, con relaciones y RLS por propietario.
- Existe `supabase/migrations/202612210001_email_outbox.sql` y las migraciones posteriores `202612220001` a `202612220004` para borradores atómicos, reemplazo condicionado, restricción de INSERT y eventos webhook.
- No existe actualmente el directorio `supabase/tests/`; tampoco hay un paquete de pruebas SQL pgTAP en el repositorio.
- Las migraciones de Stripe `202612220005` a `202612220007` están presentes, pero indican expresamente que requieren revisión/autorización para aplicarse a AUTONOMIQ-TEST. CI no las aplica automáticamente.

### Conclusión técnica
- El repositorio sí contiene una migración baseline suficiente para plantear un entorno local Supabase aislado y aplicar la cadena de migraciones desde cero, sin conectarse al proyecto remoto.
- Es viable añadir pruebas SQL pgTAP para dos usuarios autenticados que validen creación y recuperación del mismo borrador, reemplazo explícito, rechazo de acceso cruzado y restricción de escritura directa.
- No se ha comprobado disponibilidad de Docker en el Mac ni se ha ejecutado `supabase start`, `supabase db reset` o `supabase test db`. Por tanto, la viabilidad está respaldada por la configuración/migraciones, pero el entorno local aún no está probado.

### Seguridad y siguiente paso
- Solo se inspeccionaron archivos de GitHub. No se conectó al proyecto Supabase remoto, no se aplicaron migraciones, no se escribieron datos, no se enviaron correos, no se desplegó y no se tocó producción ni billing.
- Siguiente bloque: añadir un conjunto pequeño de pruebas pgTAP y un job de CI que arranque Supabase local efímero, aplique las migraciones y ejecute las pruebas; el job no debe recibir secretos ni URL remota. No incluir migraciones ni acciones de Stripe en el job.
- Si el arranque local/CI no puede completarse de forma reproducible, detenerse y corregir el harness antes de considerar cualquier prueba remota. No utilizar AUTONOMIQ-TEST remoto para sustituir este entorno local.


## 105. Primera prueba PostgreSQL aislada para Resend y corrección de reemplazo (2026-12-22)

### Cambios realizados en GitHub
- Rama: `feature/auth-recovery-test`.
- Commits de implementación:
  - `5b7091f7060fec2d94375df8cd750d1dc7529465`: nueva migración `supabase/migrations/202612220008_resend_draft_replace_requires_existing.sql`.
  - `e69d9325c65d4762c08a006fed8a0d830c211f67`: nueva prueba SQL `supabase/tests/resend_email_drafts.test.sql`.
  - `75de813b85f3914253709d2aed3953513ba35689`: job `resend-postgres-isolated` en `.github/workflows/autonomiq-checks.yml`.
- La migración corrige un caso detectado en el código existente: si se pedía reemplazar un borrador que ya no estaba en estado `draft`, la RPC podía continuar por la rama de creación e insertar un nuevo borrador. Ahora `p_replace_existing=true` sin borrador editable genera una excepción y no crea uno nuevo.
- La prueba pgTAP cubre 10 aserciones: creación, recuperación sin duplicar, no sobrescritura al recuperar, reemplazo explícito, persistencia, aislamiento entre dos propietarios, bloqueo de INSERT directo, rechazo de reemplazo tras salir de draft y ausencia de fila duplicada.
- El job de CI inicia un Supabase local efímero, aplica migraciones localmente y ejecuta `supabase test db`. No recibe URL remota, claves, tokens ni secretos. No despliega ni accede a AUTONOMIQ-TEST remoto.

### Estado de verificación
- GitHub confirma los tres archivos en la rama y el job nuevo aparece en el workflow.
- Workflow run #316, ID `51147264726`, commit `75de813b85f3914253709d2aed3953513ba35689`: en curso en la última consulta.
- En la ejecución, el smoke remoto de solo lectura de AUTONOMIQ-TEST terminó `success`; las pruebas remotas de preferencias y Gemini quedaron `skipped`.
- Los contratos estáticos de Resend, Stripe y seguridad, el type-check de Edge Functions y las comprobaciones de HTML/JavaScript terminaron `success` hasta el último estado observado.
- El job local `resend-postgres-isolated` estaba ejecutando `supabase start`; todavía no se ha confirmado el resultado de reset de migraciones ni pgTAP. No declarar estas pruebas superadas hasta que finalice CI.

### Límites de seguridad
- No se conectó ni escribió en Supabase remoto. No se envió correo, no se invocó `approve_and_send`, no se desplegó, no se activó billing y no se tocó producción.
- La corrección está añadida como migración nueva; no se reescribieron migraciones históricas.
- Resend sigue pendiente de validación completa: el nuevo test local debe pasar y aún falta validar la operación real de lectura/creación de borradores y permisos con el backend de TEST, sin envío.

### Siguiente paso
- Consultar el resultado del workflow #316. Si falla el arranque, las migraciones o pgTAP, corregir el harness local y volver a ejecutar CI antes de continuar. Si pasa, documentar el resultado y evaluar una validación autenticada de TEST limitada a borradores, manteniendo desactivado el envío.

## 106. Corrección del orden de migraciones para base local limpia (2026-12-22)

### Diagnóstico y cambio
- Rama: `feature/auth-recovery-test`.
- El workflow #316 (`51147264726`) terminó `failure` en el job `resend-postgres-isolated`. El log mostró que la migración `202612200001_add_service_request_review_fields.sql` intentaba alterar `public.service_requests` antes de que la baseline `202612200002_test_environment_baseline.sql` creara la tabla.
- Se corrigió la migración inicial para comprobar `to_regclass('public.service_requests')` y añadir columnas/índice solo cuando la tabla ya existe. En una instalación limpia, la baseline posterior crea esos campos e índice; en una base existente, la migración conserva su función de añadirlos. No se reordenaron ni reescribieron migraciones históricas.
- Archivo modificado: `supabase/migrations/202612200001_add_service_request_review_fields.sql`.
- Commit: `7077adf72eb5f61fd984372cefd10c639a1c1f1f`.
- Se volvió a leer el archivo desde GitHub y se verificó el contenido guardado (blob `3e4993b596dc67beeda31094a54884465cf6054b`).

### Verificación y límites
- El commit generó ejecuciones de los workflows de despliegue de email/webhook, ambas observadas como `skipped`; no se observó todavía una nueva ejecución de `AUTONOMIQ branch checks` para este commit en la consulta realizada. Por tanto, la corrección está guardada pero aún no está validada por una reconstrucción local PostgreSQL/pgTAP.
- El fallo anterior del job local sigue siendo un fallo real del run #316; no se marca como superado.
- No se conectó a Supabase remoto, no se aplicaron migraciones remotas, no se escribieron datos, no se enviaron correos, no se desplegó, no se activó billing y no se tocó producción.

### Siguiente paso
- Confirmar que GitHub Actions inicia `AUTONOMIQ branch checks` para el commit `7077adf`. Si no se inicia automáticamente, inspeccionar la configuración/estado del workflow y ejecutar solo el CI de rama por un mecanismo seguro. Después revisar logs de `supabase db reset --local` y `supabase test db`; corregir cualquier siguiente fallo antes de considerar Resend validado.

## 107. CI completo y pruebas PostgreSQL aisladas de Resend superadas (2026-12-22)

### Rama, commits y ejecuciones
- Repositorio: `ikerato/Autonomiq`; rama: `feature/auth-recovery-test`.
- Commit de código validado: `7077adf72eb5f61fd984372cefd10c639a1c1f1f`.
- Workflow #317, run ID `51147946389`: **success**.
- Job `resend-postgres-isolated`: **success**. Se inició Supabase local efímero, se aplicaron desde cero todas las migraciones locales (incluidas las migraciones de Stripe presentes en la rama, sin aplicarlas al proyecto remoto) y se ejecutó `supabase test db`.
- Log de pgTAP: `supabase/tests/resend_email_drafts.test.sql .. ok`; `Files=1, Tests=10`; `Result: PASS`.
- Job `static-checks`: **success**, incluidas pruebas de seguridad Edge Function, contratos de Resend y Stripe, privilegios de migración, type-check, HTML/JavaScript y validación de navegador/AI Manager.
- Job `deployed-test-smoke`: **success**; comprobación remota de solo lectura. Las pruebas live de preferencias y Gemini quedaron **skipped** por no tener disparador explícito.
- Workflow de despliegue de email asociado al mismo commit, run ID `51147946454`: **skipped**. No se desplegó código.

### Interpretación y límites
- La corrección de orden de migraciones de la sección 106 queda validada en una reconstrucción limpia de Supabase local.
- Las diez aserciones PostgreSQL/Auth/RLS de borradores Resend pasan en entorno local aislado: creación, recuperación sin duplicados, no sobrescritura, reemplazo explícito, persistencia, aislamiento de propietario, restricción de INSERT directo y rechazo del reemplazo cuando ya no existe un borrador editable.
- Esto valida migraciones y RPC en PostgreSQL local; **no** demuestra todavía el flujo autenticado de borradores contra AUTONOMIQ-TEST ni el envío real mediante Resend. No se invocó `approve_and_send` ni se enviaron correos.
- No se ejecutaron escrituras remotas, no se aplicaron migraciones a Supabase remoto, no se activó billing y no se tocó producción.

### Siguiente paso exacto
- Revisar la configuración/estado del proyecto AUTONOMIQ-TEST y preparar una validación autenticada remota, estrictamente limitada a crear/recuperar/reemplazar borradores de prueba y verificar RLS, sin enviar correo. Antes de cualquier escritura remota, confirmar que el proyecto y los datos de prueba son inequívocamente TEST y que la prueba limpia sus datos. Mantener el envío desactivado. No avanzar a Stripe hasta completar esa validación de Resend.

## 108. Validación autenticada de borradores Resend en AUTONOMIQ-TEST (2026-12-22)

### Cambios de prueba y CI
- Rama: `feature/auth-recovery-test`.
- Commit de prueba: `a3eb2acc3b2ce944ca564771ad95a87d42790a4d` — añade `tests/deployed-resend-drafts.spec.cjs`.
- Commit de workflow: `3fd035edda355041769092eab65e3c842190e657` — añade comprobación de sintaxis y un paso live condicionado exclusivamente al marcador `[run-resend-drafts-test]`.
- El test fija el hostname a `agizfwkfguahrkjxedrc.supabase.co` (AUTONOMIQ-TEST), requiere las credenciales dedicadas de TEST y reutiliza una empresa existente sin modificarla. Crea un cliente y una solicitud temporales con correo `.invalid`, ejecuta únicamente la acción `draft`, y limpia/verify la eliminación de la solicitud, borrador en cascada y cliente.
- Cobertura live: creación del borrador; recuperación del mismo ID sin sobrescribir; reemplazo explícito conservando ID; lectura RLS del propietario; rechazo de INSERT directo; una única fila por solicitud.
- El test no llama a `approve_and_send`, no invoca el proveedor Resend y no realiza envíos.

### Resultado live comprobado
- Workflow #318, run ID `51148744383`, commit `3fd035edda355041769092eab65e3c842190e657`: **success** (todos los jobs).
- Job `deployed-test-smoke`: **success**. Smoke remoto: 2 passed. Prueba autenticada de borradores Resend: **1 passed (15.7 s)**.
- Job `static-checks`: **success**. Incluye contratos, seguridad, type-check y pruebas de navegador/AI Manager.
- Job `resend-postgres-isolated`: **success**. Supabase local, reset completo de migraciones y pgTAP: `Files=1, Tests=10`, `Result: PASS`.
- Resultado global del run #318: **success**; los tres jobs (`static-checks`, `deployed-test-smoke`, `resend-postgres-isolated`) finalizaron correctamente.
- La prueba live usó los secretos de TEST presentes en GitHub Actions y verificó su limpieza mediante el propio test.
- Job `static-checks`: **success**, incluyendo contratos, seguridad, type-check y pruebas de navegador/AI Manager.
- Job `resend-postgres-isolated`: **success**. Supabase local efímero arrancó, `supabase db reset --local` aplicó desde cero todas las migraciones y `supabase test db` pasó: `Files=1, Tests=10`, `Result: PASS`.
- Workflows `Deploy AUTONOMIQ email to TEST` y `Deploy Resend webhook to AUTONOMIQ-TEST` asociados al commit: **skipped**. No se desplegó ninguna función.

### Seguridad y alcance
- El test solo escribe registros temporales en AUTONOMIQ-TEST bajo la sesión del usuario de pruebas. La empresa existente no se modifica; el cliente, solicitud y borrador temporales se eliminan y se verifica su ausencia.
- No se envió correo, no se invocó `approve_and_send`, no se habilitó Resend delivery, no se cambiaron secretos, no se aplicaron migraciones remotas, no se activó billing y no se tocó producción.
- La prueba confirma el flujo de borradores en la Edge Function desplegada de TEST y los permisos RLS de lectura/creación. No confirma el envío real de correo, webhooks de entrega ni recepción en buzón.

### Siguiente paso exacto
- Esperar y verificar el resultado final del job `resend-postgres-isolated` del run #318. Si pasa, Resend quedará validado para el ciclo de borradores sin envío. Después revisar los pendientes de integración de entrega/webhook y el control explícito de activación; no realizar ningún envío real sin autorización expresa. Solo entonces pasar al bloque Stripe en modo test, sin cargos ni billing.

## 109. Auditoría inicial de Stripe tras validar Resend (2026-12-22)

### Estado de código verificado
- Rama: `feature/auth-recovery-test`; repositorio `ikerato/Autonomiq`.
- Migraciones presentes: `202612220005_company_billing.sql`, `202612220006_stripe_trial_and_webhook_ledger.sql` y `202612220007_stripe_subscription_reconciliation.sql`.
- Edge Function presente: `supabase/functions/stripe-webhook/index.ts`, con verificación de firma sobre el cuerpo HTTP sin modificar, tolerancia temporal de 5 minutos, ledger idempotente, cola de reconciliación por generación/lease y consulta de la suscripción canónica a Stripe antes de aplicar su estado.
- Política de acceso de facturación en `supabase/functions/_shared/billing.ts`: trial con fecha de expiración, acceso activo, gracia de 7 días para `past_due`, cancelación al final del periodo y cierre seguro para estados no pagados/incompletos.
- Tests existentes: contratos de migraciones de billing/trial/ledger/reconciliación/webhook y tests Deno de firma, handler y reglas de acceso. Run #318 pasó todos los tests existentes y aplicó las migraciones 005–007 en la base local efímera.

### Carencias detectadas (Stripe aún no es integración completa)
- La inspección de `index.html` (blob `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`) no encontró referencias a Stripe, suscripciones, checkout ni billing; no hay interfaz de facturación conectada.
- El inventario de `supabase/functions` contiene solo `stripe-webhook` como función Stripe. No existe todavía una función de creación de Checkout Session, Customer Portal, alta de cliente o inicio de suscripción.
- No se encontró un workflow de despliegue de Stripe; el workflow actual de rama solo aplica migraciones a Supabase local efímero. Las migraciones 005–007 indican que no deben aplicarse al proyecto remoto sin revisión/autorización.
- En la auditoría inicial aún no había pruebas pgTAP específicas de Stripe; se añadieron y ejecutaron después en el bloque documentado en la sección 110. Los contratos estáticos y tests Deno siguen siendo complementarios a esas pruebas SQL.
- No se ha comprobado ni configurado una cuenta Stripe, claves de test, Price IDs ni webhook secret. No inventar valores ni activar billing.

### Seguridad y límites
- No se llamó a Stripe, no se crearon clientes/productos/suscripciones, no se procesaron pagos, no se modificaron secretos y no se aplicaron migraciones al Supabase remoto.
- No se ha desplegado `stripe-webhook`; el código presente no equivale a una integración activa.
- Mantener modo test únicamente cuando se disponga de credenciales/Price IDs de prueba y autorización para configurarlos. No introducir datos de tarjeta ni ejecutar cargos reales.

### Siguiente paso exacto
- Las pruebas pgTAP locales de Stripe ya están añadidas y pasan (sección 110). Siguiente bloque: diseñar Checkout Session y Customer Portal server-side, con precios/configuración exclusivamente de test y controles de autorización.
- Antes de enlazar una cuenta Stripe o añadir secretos/Price IDs, pedir al usuario solo los datos/permisos imprescindibles. No crear productos ni precios en una cuenta, no activar billing ni ejecutar cargos. Sin despliegue a producción.

## 110. Pruebas PostgreSQL aisladas para Stripe (2026-12-22)

### Cambios
- Rama: `feature/auth-recovery-test`.
- Archivo nuevo: `supabase/tests/stripe_billing.test.sql`.
- Cubre 32 aserciones pgTAP: trial claim una sola vez por propietario; ledger de eventos idempotente y detección de reutilización de ID con payload distinto; claim concurrente, reintento y finalización; generación de reconciliación, lease, fencing de snapshot obsoleto, aplicación de snapshot canónico y bloqueo de mapeo de customer incorrecto; privilegios de tablas/RPC y RLS de lectura por propietario.
- Fixtures de dos propietarios y dos empresas con IDs fijos dentro de transacción; el test termina en `ROLLBACK`. No necesita claves Stripe ni hace llamadas externas.
- Commits de implementación/corrección: `405628008ff1e00f1cb054033a0fa2cfd63f0e90`, `d6c4dbb12c0cd33e0615da0369239c3c4942cd40`, `7b7f9b2c4105568f4997e2ae46aa448e9263b3bb`. Las primeras ejecuciones detectaron y permitieron corregir el número de aserciones y la propiedad del fixture de trial; no se ocultaron los fallos intermedios.

### Resultado verificado
- Workflow #322, run ID `51149496271`, commit `7b7f9b2c4105568f4997e2ae46aa448e9263b3bb`: **success**.
- `resend-postgres-isolated`: **success**. Supabase local efímero, reset de todas las migraciones y pgTAP: `supabase/tests/resend_email_drafts.test.sql .. ok`; `supabase/tests/stripe_billing.test.sql ....... ok`; `Files=2, Tests=42`; `Result: PASS`.
- `static-checks`: **success**, incluidos contratos Stripe/Resend, tests Deno de firma/handler/billing, type-check y pruebas de navegador.
- `deployed-test-smoke`: **success**; smoke remoto de solo lectura. Las pruebas live de preferencias/Gemini no se activaron.
- Workflows de despliegue email/webhook: **skipped**. No se desplegó ninguna función.

### Límites
- La validación Stripe realizada hasta ahora es local/aislada: prueba SQL, lógica de webhook con dependencias simuladas y política de acceso. No demuestra conexión con una cuenta Stripe ni recepción real de webhooks.
- No se conectó con Stripe, no se crearon productos/precios/clientes/suscripciones, no se procesaron pagos, no se modificaron secretos ni se aplicaron migraciones al Supabase remoto.

### Siguiente paso exacto
- Diseñar la capa server-side de Checkout Session y Customer Portal en modo test, definiendo de forma explícita los límites de empresa/usuario, catálogo/Price IDs, URL de retorno, idempotencia, autorización y validación de webhook. No activar ni desplegar hasta disponer de configuración de test confirmada y permisos necesarios. No crear cargos ni activar billing.

## 111. Corrección del vínculo entre cliente y suscripción Stripe (2026-12-22)

### Diagnóstico
- El webhook anterior solo buscaba `company_billing` por `stripe_subscription_id`. En el alta inicial desde Checkout, la empresa ya puede tener `stripe_customer_id`, pero el ID de suscripción todavía no está asociado; el primer evento `customer.subscription.created` habría quedado sin mapeo y sería reintentado sin poder reconciliar.
- Se confirmó leyendo `supabase/functions/_shared/stripe_webhook_handler.ts`, el parser `stripe_webhook.ts` y la migración de reconciliación.

### Cambios
- Nueva migración `supabase/migrations/202612220009_stripe_subscription_customer_binding.sql`: RPC `bind_stripe_subscription_to_customer(text,text)`, solo ejecutable por `service_role`. Vincula un `sub_...` únicamente con el registro `company_billing` que ya contiene el `cus_...`; permite repetición idempotente del mismo vínculo y no permite sustituir una suscripción ya asociada.
- `stripe_webhook.ts`: el parser exige un customer ID válido y admite customer expandido o string.
- `stripe_webhook_handler.ts`: tras verificar firma y registrar/claimar el evento, llama al RPC de vínculo con el customer ID del evento firmado; después consulta el registro de billing y recupera la suscripción canónica de Stripe, comprobando customer y price antes de aplicar el snapshot.
- Tests Deno de parser/handler ampliados; contrato estático de webhook ampliado; `supabase/tests/stripe_billing.test.sql` ampliado de 32 a 38 aserciones para vínculo inicial, idempotencia, customer no mapeado, intento de rebind e IDs malformados.
- Commits del bloque: `5ce176320db9bd854e340253769e17901861e00f`, `e9e6a8418dcca573aad56b0c4a33bd3321fd0bfc`, `6747e72ee2db7cfb9e089859cd84bfb9bb371110`, `167aa9d44a5faa1e42eab8e7f17aab4b9727675a`, `09d4e0f9a34c0616a2667517e599ef2cdf52c4fe`, `64e7dc5a32e0cd29a8b69812e28324c2a0a7c511`, `87acf5ea525d097072c21087792f0e73e35bc917`.

### Verificación observada hasta ahora
- Workflow #329, run ID `51150202117`, commit `87acf5ea525d097072c21087792f0e73e35bc917`: **failure** en pgTAP porque los fixtures usaban IDs Stripe con guiones bajos después del prefijo, incompatibles con `sub_[A-Za-z0-9]+` / `cus_[A-Za-z0-9]+`; el test se detuvo antes de ejecutar aserciones. No fue un fallo de la migración ni de la función.
- Commit `b698820e5f4f13f96a7160702620563c80066a67`: sustituye los fixtures por IDs Stripe de formato válido.
- Workflow #330, run ID `51150617641`, commit `b698820e5f4f13f96a7160702620563c80066a67`: **failure** en pgTAP por una cita dollar-quote mal formada en una aserción `throws_ok`; el log muestra que el parser SQL se detuvo en esa consulta antes de ejecutar las 38 aserciones. El resto de los jobs (`static-checks` y smoke remoto de solo lectura) terminó correctamente.
- Corrección: commit `02e28ffc591aebb20955b2fe3698785bbb06b12c` cambia esa consulta a delimitador `$q$...$q# AUTONOMIQ — Documento maestro de continuidad

> Documento canónico del proyecto. Actualizar al cerrar cada bloque importante de trabajo.
> Última actualización: 2026-12-22 (UTC/fecha del repositorio).
> Repositorio: https://github.com/ikerato/Autonomiq
> Rama de trabajo actual: `feature/auth-recovery-test`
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
| Gemini | Clasificación, análisis y borradores comerciales | Integración básica validada de extremo a extremo en AUTONOMIQ-TEST; robustez pendiente |
| Resend | Correo transaccional y seguimientos | Pendiente; siguiente integración tras cerrar la rama |
| Stripe | Pagos y suscripciones | Pendiente |
| WhatsApp Business | Mensajería con consentimiento | Pendiente |
| Google Calendar | Disponibilidad y citas | Pendiente |
| Landing pages/formularios | Captación | Pendiente de construir |
| Publicidad/marketing | Adquisición y optimización | Pendiente; no activar gasto sin autorización |

Modelo IA actual declarado en Edge Function: `gemini-3.5-flash-lite`. La integración básica fue probada con una solicitud temporal en AUTONOMIQ-TEST; no considerarla lista para producción hasta completar robustez, cuotas, seguridad y pruebas con distintos escenarios.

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

## 6. Estado técnico verificado — auditoría i18n y pruebas remotas (2026-12-20)

### Repositorio y rama
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/complete-interface-i18n`.
- Último commit de código comprobado: `fe7182ad06803bc361c4ddce86713e8fa7fcc551` — traduce los estados dinámicos de solicitudes y citas.
- Comparación comprobada con `main` en esta auditoría: ahead of main, 0 behind; recalcular el recuento exacto antes de PR/merge.
- Sin merge y sin despliegue a producción.

### Internacionalización — estado del código
- Idiomas soportados: EN, ES, FR, IT y DE.
- Se han traducido mensajes dinámicos de autenticación/registro, creación y edición de empresa/cliente, solicitudes, respuestas, citas, recordatorios, notificaciones, análisis IA, errores, estados vacíos, botones de actualización y etiquetas de contacto.
- Se han traducido los prefijos de notificaciones (seguimientos atrasados, espera de respuesta del cliente y próximas citas), los estados de solicitud/cita y el fallback de cliente no asignado.
- Los textos de clientes, descripciones, títulos de citas y nombres de servicios siguen siendo datos de usuario y no se fuerzan a otro idioma.
- La auditoría distingue textos propios de interfaz de datos de negocio. No traducir contenido escrito por clientes automáticamente sin una decisión de producto explícita.
- Las traducciones se guardan en `interfaceTranslations`, `extendedInterfaceTranslations` y `finalViewTranslations`. La función `translateStatus()` resuelve estados controlados de solicitudes y citas.

### Pruebas automatizadas actuales
- `tests/i18n.spec.cjs` comprueba:
  1. Uniformidad de las claves declaradas entre los cinco idiomas.
  2. Cobertura de todas las claves usadas por `tr()`.
  3. Cobertura explícita de mensajes dinámicos.
  4. Ausencia de literales sin traducir en llamadas directas a `message()`, `alert()` y `confirm()`.
  5. Textos HTML iniciales, placeholders y `aria-label`.
  6. Consistencia del slug desplegado `autonom-a-ai` en frontend y tests.
  7. Recuperación del idioma al cerrar sesión y volver a iniciar sesión (mock frontend).
- `tests/ai-manager.spec.cjs` actualizado para reflejar el texto español real del botón «Actualizar análisis».
- La suite estática y Playwright del run #113 pasó: seguridad Deno, estructura HTML, sintaxis JS, puntos de integración AI Manager y suite de navegador.
- La prueba de persistencia frontend con mock no sustituye la prueba real en Supabase.

### Supabase — migración y persistencia real
- Migración local existente: `supabase/migrations/202612200003_user_interface_preferences.sql`.
- La migración define tabla por usuario, idiomas permitidos EN/ES/FR/IT/DE, RLS activado, políticas select/insert/update limitadas a `auth.uid()` y grants solo para `authenticated`.
- Prueba live añadida: `tests/deployed-user-preferences.spec.cjs`. Inicia sesión con la cuenta de AUTONOMIQ-TEST, lee la preferencia, guarda español, cierra sesión, vuelve a iniciar sesión, verifica recuperación y restaura la preferencia previa.
- El usuario ejecutó manualmente `supabase/migrations/202612200003_user_interface_preferences.sql` en el SQL Editor de AUTONOMIQ-TEST y Supabase devolvió `Success`.
- Run #116, intento 2: `tests/deployed-user-preferences.spec.cjs` pasó en vivo (1 passed, 5.1 s), verificando guardar idioma español, cerrar sesión, volver a iniciar sesión y recuperar el valor persistido. La prueba restaura el valor previo o elimina la fila de prueba.
- Esta validación confirma la tabla y la persistencia en AUTONOMIQ-TEST. No implica cambios en producción.

### Edge Function y Gemini
- Código fuente de la función: `supabase/functions/autonomiq-ai/index.ts` (nombre de carpeta/código).
- El Dashboard de AUTONOMIQ-TEST muestra el nombre visible `autonomiq-ai`, pero el usuario ha copiado la URL real `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonom-a-ai`; el slug desplegado es `autonom-a-ai`.
- Causa identificada del HTTP 404 anterior: frontend y tests llamaban al slug distinto `autonomiq-ai`.
- En el bloque actual se han corregido las tres invocaciones frontend, el test smoke, el test autenticado Gemini y las aserciones i18n para usar `autonom-a-ai`.
- Run #121: `deployed-test-smoke=success` y `static-checks=success`. El smoke live completó CORS preflight y POST sin sesión (401 esperado); la prueba de persistencia live de idioma también pasó. La primera ejecución omitió Gemini; posteriormente se reejecutó el job con Free Tier confirmado y Gemini pasó (1 passed, 7.5 s).
- El modelo declarado en código es `gemini-3.5-flash-lite`. Google lo documenta como GA y adecuado para clasificación/extracción: https://docs.cloud.google.com/gemini/platform/models/guides/gemini-3-5-flash-lite. Esto confirma la validez/disponibilidad del modelo en la plataforma, pero no garantiza que el proyecto concreto tenga cuota Free Tier para ese modelo.
- No se ha realizado ninguna llamada de generación a Gemini. El test de generación queda bloqueado salvo que exista una confirmación explícita de entorno sin facturación mediante `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. No activar facturación ni usar opciones de pago.

### Runs históricos de la auditoría inicial (IDs y conclusiones verificadas)
| Run | Commit | static-checks | deployed-test-smoke |
|---|---|---|---|
| #81 | `dd27cf7e1111cc38a351e3e022844248f94b1172` | failure | skipped |
| #82 | `05826519843b9ee929cea07d92f1e63be14f61cc` | failure | skipped |
| #83 | `9c2125fd5a19a9563ba8c44f37c2709c62ec3022` | failure | skipped |
| #84 | `65531d50ec07ec3c0bbdd75254f8b4f0cf1adb48` | success | skipped |
| #85 | `b387a5384a382abccf5c5ccb320c032194c2777e` | success | skipped |
| #86 | `29b48949d35bcf5d67cb480eb0b95b79e99b5949` | success | skipped |
| #87 | `91b86ee12be275b5ff1493102eb72376978ed856` | success | skipped |
| #88 | `efa12dcb573c8c734cb724f59b1176cda5b2b942` | success | skipped |
| #89 | `08222142e068414d2a1529997171db10bde231c1` | success | skipped |

Runs #81–#83 fallaron durante la incorporación inicial de la auditoría; #84–#89 superaron las comprobaciones estáticas correspondientes. En todos estos runs el smoke remoto fue omitido, por lo que ninguno probó Supabase o Gemini en vivo.

### Runs de validación remota y estado actual
- Runs #90–#110: iteraciones de corrección de pruebas; concluyeron en failure en al menos uno de sus jobs. No presentarlos como CI completamente superado.
- Run #111 (commit `ceee0393dc957aef32e8a24ced7bdf42192388a4`): `static-checks=success`; `deployed-test-smoke=failure`.
- Run #112 (commit `ddcb72266c6e3ccd1fb70b5565ed81550bbdf273`): `static-checks=success`; `deployed-test-smoke=failure`.
- Run #113 (commit `fe7182ad06803bc361c4ddce86713e8fa7fcc551`): `static-checks=success`; `deployed-test-smoke=failure`.
- En los runs #111–#113, el smoke falló porque se llamaba al slug equivocado (`autonomiq-ai`) y la prueba de preferencias falló por `PGRST205`. El paso de Gemini apareció `skipped`.
- Esta conclusión quedó superada por el run #121: la migración de preferencias pasó, el endpoint real `autonom-a-ai` pasó CORS/401 y la integración Gemini autenticada completó correctamente.

### Seguridad y costes
- No se ha habilitado facturación ni contratado servicios.
- Sí se realizó una llamada de generación Gemini desde el test automatizado autenticado en AUTONOMIQ-TEST, bajo nivel gratuito confirmado; no se habilitó billing.
- El usuario aplicó manualmente la migración de preferencias en AUTONOMIQ-TEST. No se ha desplegado Edge Function desde esta sesión.
- No se ha tocado producción, no se ha hecho merge y no se ha modificado la rama main.


## 7. Historial reciente de cambios relevantes

| Commit | Cambio |
|---|---|
| `89ef5cee96df24fae93ec8fa47de5753e216b6d3` | Crea `docs/AUTONOMIQ_MASTER.md`, documento canónico de continuidad del proyecto. Este commit documental no tiene una ejecución CI asociada visible; el último CI de código sigue siendo el run #76, superado. |

| Commit | Cambio |
|---|---|
| `91a108207ceec0ff8a731408a4eca3da7d938ab7` | Corrige prueba de navegador: mock Supabase con `gte`/`lt` y selector vuelve a inglés antes de seleccionar Plumbing. |
| `6fd172a3b635260f2267081e46cd23acb10111d2` | Corrección histórica de invocaciones frontend; posteriormente el endpoint desplegado se confirmó como `autonom-a-ai`. |

No repetir las correcciones anteriores salvo que una nueva evidencia demuestre una regresión.

## 8. Pendientes y riesgos conocidos

1. Completar pruebas de robustez de la Edge Function Gemini: entradas inválidas, salida estructurada inesperada, errores 429/5xx, persistencia y limpieza de datos temporales.
2. Revisar la configuración CORS de AUTONOMIQ-TEST y asegurar que la lista de orígenes permitidos es la esperada para el entorno de pruebas.
3. Ejecutar una revisión final de i18n y UI en los cinco idiomas y confirmar que no quedan errores de navegación ni textos dinámicos propios sin traducir.
4. Mantener el test Gemini limitado al nivel gratuito. No activar Cloud Billing, añadir tarjeta ni permitir costes.
5. Tras cerrar el bloque 1 y verificar el estado de la rama, iniciar Resend en TEST con claves de prueba/entorno seguro y sin contratar planes de pago.
6. Recalcular el ahead/behind antes de cualquier PR/merge. No fusionar ni desplegar sin autorización.

## 9. Siguiente paso exacto

**Cerrar robustez de Gemini y auditoría final de feature/complete-interface-i18n.** Run #121 confirma que la Edge Function autonom-a-ai, persistencia de idioma e integración Gemini funcionan en AUTONOMIQ-TEST. La llamada Gemini se realizó en Free Tier, sin billing. Antes de Resend, ampliar pruebas de entradas/salidas inválidas y errores del proveedor, revisar CORS y ejecutar la suite completa de UI/i18n en los cinco idiomas. No desplegar ni tocar producción.

## 10. Plantilla obligatoria para futuras actualizaciones

Al cerrar cada bloque importante, añadir una entrada al historial con:
- Fecha y bloque completado.
- Rama y commit resultante.
- Archivos/código modificados.
- Pruebas ejecutadas y resultado exacto (incluyendo pruebas omitidas).
- Errores encontrados, corregidos y pendientes.
- Decisiones/limitaciones de seguridad.
- Siguiente paso concreto.

Mantener este documento conciso pero suficiente para que otro chat pueda reanudar el trabajo sin reconstruirlo de memoria.## 11. Actualización de continuidad — auditoría dinámica, validación TEST y bloqueos (2026-12-20)### Cambios del bloque- `index.html`: mensajes dinámicos de autenticación, empresa, clientes, solicitudes, respuestas, citas, notificaciones, seguimientos, AI Manager, fallos de análisis, refresco y estados vacíos traducidos en EN/ES/FR/IT/DE.
- Se añadió `translateStatus()` para mostrar estados de solicitudes/citas en el idioma de la interfaz.
- `tests/i18n.spec.cjs`: amplía cobertura de claves dinámicas, detecta llamadas directas a message/alert/confirm con literales sin traducir y verifica el slug de la Edge Function.
- `tests/ai-manager.spec.cjs`: ajusta el texto esperado del botón en español.
- `tests/deployed-edge-function-smoke.spec.cjs`: usa el slug correcto y comprueba el endpoint de TEST.
- `tests/deployed-edge-function-integration.spec.cjs`: invoca el slug real `autonom-a-ai` y bloquea generación salvo confirmación explícita de Free Tier sin billing.
- `tests/deployed-user-preferences.spec.cjs`: nueva prueba de persistencia real de idioma tras re-login, con restauración del valor previo.
- `.github/workflows/autonomiq-checks.yml`: activa smoke y persistencia TEST en esta rama; ejecuta la prueba Gemini solo bajo variable explícita de confirmación de gratuidad.

### Resultado de validación
- Run #113: `static-checks=success`, `deployed-test-smoke=failure`.
- Smoke CORS y POST sin sesión: HTTP 404 en el endpoint configurado para `autonomiq-ai`.
- Persistencia live: PostgREST `PGRST205`, tabla `public.user_preferences` ausente del schema cache.
- Gemini: en el run #121 el test inicialmente se omitió; después se reejecutó el job con confirmación explícita de Free Tier y la integración real pasó.
- El test de persistencia con mock frontend sigue pasando en CI; la persistencia real queda pendiente hasta aplicar/recargar la migración en AUTONOMIQ-TEST.

### Estado de la rama
- Rama: `feature/complete-interface-i18n`.
- Último commit de código verificado: `fe7182ad06803bc361c4ddce86713e8fa7fcc551`.
- En la comparación comprobada, ahead of main, 0 behind; recalcular el recuento exacto antes de PR/merge.
- Sin merge, sin despliegue a producción, sin facturación ni generación Gemini.

### Siguiente intervención imprescindible
El acceso de esta sesión permite modificar y probar el repositorio, pero no dispone de una conexión administrativa a Supabase para aplicar migraciones o desplegar Edge Functions. Para desbloquearlo, debe ejecutarse la migración en el SQL Editor del proyecto AUTONOMIQ-TEST y confirmarse el project URL correcto. No copiar aquí claves secretas ni usar el proyecto de producción.


## 12. Corrección del slug Edge Function y validación posterior (2026-12-20)

- El usuario confirmó desde Supabase Dashboard la URL exacta de AUTONOMIQ-TEST: `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonom-a-ai`.
- El nombre visible de la función en la lista es `autonomiq-ai`, pero el slug de la URL es `autonom-a-ai`. Para invocaciones HTTP/Supabase Functions prevalece el slug de la URL copiada.
- Archivos actualizados en `feature/complete-interface-i18n`: `index.html`, `tests/deployed-edge-function-smoke.spec.cjs`, `tests/deployed-edge-function-integration.spec.cjs` y `tests/i18n.spec.cjs`.
- La carpeta del código fuente sigue llamándose `supabase/functions/autonomiq-ai/`; no se ha renombrado ni redeplegado la función.
- No se desplegó la Edge Function ni se tocó producción. En ese momento no se había llamado a Gemini; posteriormente se ejecutó una llamada de prueba en Free Tier, documentada en la sección 13. No se activó facturación.
- Validación CI #121 (commit de ejecución `14da4ebaf2c0e5a462d03d36155b71de2bda2736`): `static-checks=success`, `deployed-test-smoke=success`; CORS y 401 live correctos y persistencia de idioma live correcta. Gemini se omitió intencionadamente. No se desplegó la función ni se tocó producción.


### Evidencia final del bloque — GitHub Actions run #121
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50684545175
- `deployed-test-smoke`: success; CORS preflight y POST no autenticado completados con los resultados esperados.
- `tests/deployed-user-preferences.spec.cjs`: success en AUTONOMIQ-TEST.
- `static-checks`: success; incluye Deno security tests, estructura HTML, sintaxis JS, integración AI Manager y pruebas de navegador.
- Gemini integration test: inicialmente skipped; después se reejecutó con Free Tier confirmado y pasó. La petición real se documenta en la sección 13.
- Revisión documental (2026-12-20): `gemini-3.5-flash-lite` consta como GA y orientado a clasificación/extracción, pero esa ficha de modelo no determina la elegibilidad de un proyecto individual para Free Tier. Google AI Studio muestra el nivel de facturación y límites específicos del proyecto; algunos proyectos pueden figurar como `Restricted` / `Free tier unavailable`. No habilitar billing ni prepagos.
- Estado de seguridad: sin despliegue, sin cambios de producción, sin facturación y sin merge.


### Revisión de Gemini Free Tier — 2026-12-20
- Código inspeccionado: `supabase/functions/autonomiq-ai/index.ts`, modelo configurado `gemini-3.5-flash-lite`, petición a `generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent`.
- Modelo: documentado por Google como GA y apto para clasificación/extracción; fuente: https://docs.cloud.google.com/gemini/platform/models/guides/gemini-3-5-flash-lite.
- Distinción importante: modelo GA ≠ Free Tier garantizado. La elegibilidad y cuotas dependen del proyecto/cuenta y deben verificarse en AI Studio para el modelo concreto.
- La documentación de Google AI Studio explica que la facturación de Gemini API puede ser de pago por uso y que el Free Tier tiene límites propios: https://docs.cloud.google.com/billing/docs/in-product-billing-setup.
- No se ha consultado ni modificado el proyecto privado de AI Studio del usuario; no se ha hecho ninguna petición Gemini. Se necesita comprobar visualmente Billing tier/Status y los límites Free Tier de `gemini-3.5-flash-lite`.
- Política de coste: no activar Cloud Billing, no comprar prepagos, no cambiar de nivel ni ejecutar una llamada de generación hasta que la elegibilidad gratuita esté confirmada.


### Evidencia visual de cuota Gemini Free Tier — 2026-12-20
- El panel de AI Studio muestra explícitamente `Nivel gratuito` para `Default Gemini Project`.
- En la tabla de límites de los últimos 28 días, `Gemini 3.5 Flash Lite` (modelo configurado en la Edge Function) aparece con uso `4/15 RPM`, `9.59K/250K TPM` y `58/500 RPD`. Hay cuota aparente disponible en ese modelo en el momento de la captura.
- `Gemini 4 Hydrogen` aparece con `3/5 RPM`, `859/250K TPM` y `22/20 RPD`; su límite diario está superado. La alerta global de frecuencia puede estar asociada a este modelo/uso del proyecto, no demuestra que Flash Lite esté agotado.
- El panel de uso total muestra 216 solicitudes y errores 429/503/504. No se puede atribuir cada error a un modelo únicamente con estas capturas.
- Decisión: se mantiene prohibido activar facturación. El modelo objetivo Flash Lite tiene margen de cuota visible, pero todavía no se ha enviado una petición desde AUTONOMIQ-TEST. La prueba de integración existente crea una solicitud temporal en TEST, invoca la Edge Function, verifica el análisis guardado y elimina la solicitud; requiere habilitar explícitamente la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- El conector GitHub disponible en esta sesión no expone una acción para crear/actualizar variables de repositorio ni para despachar manualmente workflows. No se ha modificado la variable ni se ha ejecutado generación de IA. Próximo paso: el usuario puede añadir la variable de confirmación en Settings → Secrets and variables → Actions → Variables, sin configurar Billing ni añadir tarjeta; después se podrá lanzar el test autenticado de Gemini.


### Validación real de Gemini completada — 2026-12-20
- El usuario confirmó la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` tras comprobar en AI Studio que `Default Gemini Project` estaba en `Nivel gratuito` y que `Gemini 3.5 Flash Lite` mostraba margen de cuota (4/15 RPM, 9.59K/250K TPM, 58/500 RPD en la captura).
- Se reejecutó únicamente el job `deployed-test-smoke` del run #121 (job de reintento ID `156400279657`).
- Resultado: smoke Edge Function 2 passed; persistencia de preferencias 1 passed; integración autenticada Gemini + base de datos 1 passed (7.5 s). El job y el workflow estático finalizaron en success.
- La integración real ejecutó una petición Gemini a través de la Edge Function `autonom-a-ai` en AUTONOMIQ-TEST y verificó el análisis y persistencia de resultado. No se habilitó billing ni se tocó producción.
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50684545175
- Nota: el panel mostraba cuota diaria de Gemini 4 Hydrogen superada (22/20), pero el modelo de AUTONOMIQ, Gemini 3.5 Flash Lite, tenía cuota visible disponible. La prueba de Flash Lite pasó.
- Estado de Gemini: integración funcional validada de extremo a extremo en TEST para una solicitud de prueba. Aún quedan pruebas de robustez, errores/cuotas y validación de comportamiento con distintos tipos de solicitudes antes de considerarla lista para producción.


## 13. Estado consolidado tras validación Gemini — 2026-12-20

- Repositorio: `ikerato/Autonomiq`; rama: `feature/complete-interface-i18n`.
- Comparación actual con `main`: 146 commits ahead, 0 behind. No merge ni PR ejecutados.
- Run #121: https://github.com/ikerato/Autonomiq/actions/runs/50684545175.
- Estado actual consultado directamente en GitHub Actions: `deployed-test-smoke=success` y `static-checks=success`; todos los pasos de ambos jobs concluyeron en success.
- Smoke remoto: CORS correcto y POST sin sesión devuelve 401.
- Preferencias: test live de guardar/cerrar sesión/volver a iniciar sesión y recuperar idioma pasó.
- Gemini: el job reejecutado autenticó la cuenta de AUTONOMIQ-TEST, creó una solicitud temporal, invocó `autonom-a-ai`, recibió análisis, verificó `ai_summary`, `ai_reply`, prioridad e idioma guardados y eliminó la solicitud temporal. Resultado 1 passed (7.5 s).
- AI Studio mostró `Nivel gratuito` en `Default Gemini Project`; para Gemini 3.5 Flash Lite la captura mostraba 4/15 RPM, 9.59K/250K TPM y 58/500 RPD. El límite diario excedido (22/20) correspondía a Gemini 4 Hydrogen, no al modelo de AUTONOMIQ.
- No se activó billing ni se añadió tarjeta. Sí hubo una llamada real de generación Gemini en Free Tier desde TEST. No se tocó producción ni se desplegó la Edge Function.
- El código fuente está en `supabase/functions/autonomiq-ai/`; el slug remoto confirmado por URL y usado por frontend/tests es `autonom-a-ai`.
- Próximo bloque: pruebas adicionales de robustez Gemini y auditoría final de interfaz/i18n; después Resend, según el orden acordado.


> **Nota de continuidad:** las secciones 11 y 12 conservan parte de la auditoría histórica de los runs #113 y #121 inicial. Para el estado vigente de Gemini, CORS, persistencia y seguridad, prevalece la sección 13 y los resultados de la reejecución del job #121.


## 14. Endurecimiento adicional de Gemini — 2026-12-20

- Se amplió `tests/deployed-edge-function-integration.spec.cjs` para comprobar, con sesión autenticada y antes de la llamada válida a Gemini, dos rutas negativas que no deben consumir cuota del proveedor:
  - Body sin `request_id` → espera HTTP 400.
  - UUID válido pero inexistente/no accesible → espera HTTP 404.
- La prueba válida de Gemini permanece como una sola solicitud de generación en AUTONOMIQ-TEST; los dos nuevos casos deben fallar antes de invocar Gemini.
- Commit de código: `757cb1efe86f5072588cae0c25b1d1a393926f87`.
- No se ha podido obtener un run de GitHub Actions asociado a este commit mediante la conexión disponible; por tanto, estos dos nuevos checks quedan **pendientes de ejecución**, no se marcan como superados.
- El run #121 anterior sí sigue acreditando el flujo feliz de Gemini, CORS y persistencia de idioma.
- Estado de rama comparado con `main`: 149 commits ahead, 0 behind. Sin merge ni producción.
- Próximo paso: ejecutar manualmente `AUTONOMIQ branch checks` con `workflow_dispatch` en la rama `feature/complete-interface-i18n` y comprobar que pasan los nuevos casos, además del resto de la suite. No desplegar la Edge Function.


## 15. CI de endurecimiento Gemini completado — 2026-12-20

- El usuario abrió Actions y compartió la captura del workflow. Se verificó directamente en GitHub el run #129, commit `81cf2d86aef0cfaae3925d3e81032144657caa3a`.
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50685767770
- Resultado global: `success`.
- `static-checks`: success. Incluye 8 tests de seguridad de Edge Function (8 passed), validación de sintaxis/HTML, y 10 tests de navegador (10 passed).
- `deployed-test-smoke`: success:
  - Smoke Edge Function/CORS/autenticación: 2 passed.
  - Persistencia real de preferencias tras cerrar sesión y volver a iniciar: 1 passed.
  - Integración autenticada Gemini + Supabase: 1 passed (8.9 s), con `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- El test de integración ejecutado en el commit #129 contiene las dos comprobaciones negativas añadidas: body sin `request_id` espera HTTP 400; UUID inexistente/no accesible espera HTTP 404. Ambas se ejecutan antes de la llamada válida de generación Gemini, que también pasó.
- Esto acredita en AUTONOMIQ-TEST los casos negativos y el flujo positivo básico en la misma prueba. No se desplegó la Edge Function ni se modificó producción.
- Comparación actual de rama: `feature/complete-interface-i18n` está 150 commits ahead y 0 behind respecto a `main`. No se ha hecho merge.
- Advertencias no bloqueantes en logs: deprecación de Node.js 20 en acciones de GitHub y aviso de `url.parse()`/módulo `punycode`; no causaron fallos. Conviene actualizar las actions en una tarea de mantenimiento posterior, sin mezclarlo con la prioridad actual.
- Siguiente paso: revisión final de interfaz/i18n en los cinco idiomas y cierre del bloque 1. Después iniciar Resend en entorno TEST, manteniendo el presupuesto de 0 € y sin activar servicios de pago.


## 16. Auditoría final de cambio de idioma — 2026-12-20

- Auditoría estática adicional de `index.html`: 149.903 caracteres; 155 atributos con claves i18n (134 claves únicas); selector de idioma presente con opciones `en`, `es`, `fr`, `it`, `de`; 7 vistas funcionales más Dashboard; script de módulo único con etiquetas equilibradas; sin backticks desparejados.
- La suite previa #129 ya validó paridad de claves entre cinco diccionarios, traducción de claves dinámicas, textos estáticos etiquetados, atributos placeholder/aria-label y persistencia real de idioma.
- Se añadió cobertura de navegador en `tests/i18n.spec.cjs` para cambiar el selector de idioma y verificar `html[lang]`, el nombre de Dashboard y Requests en los cinco idiomas. Después se restaura español y se conserva la comprobación de persistencia tras logout/login.
- Commit: `74b47ddffc5877908c076f9b4ea439ea3d9475dd`.
- Estado de CI de este commit: aún no aparece ningún workflow run ni status asociado en GitHub. Por tanto, la nueva prueba de navegador queda pendiente de ejecución; no se declara superada todavía.
- Comparación actual: rama `feature/complete-interface-i18n` 152 commits ahead, 0 behind respecto a `main`. Sin merge.
- Próxima intervención: ejecutar `AUTONOMIQ branch checks` mediante `workflow_dispatch` en la rama `feature/complete-interface-i18n`. Después revisar el resultado y cerrar el bloque 1. No desplegar ni tocar producción.


## 17. Corrección de prueba de cambio de idioma — 2026-12-20

- El run #131 falló únicamente en una expectativa del test de navegador: para alemán esperaba `Dashboard`, pero la traducción real de la interfaz es `Übersicht`. El propio test confirmó que `html[lang]` era correcto y el fallo ocurrió al comparar el texto esperado.
- `deployed-test-smoke` pasó en ese run; `static-checks` registró 9 tests aprobados y 1 fallido.
- Corrección aplicada en `tests/i18n.spec.cjs`: la expectativa alemana de Dashboard ahora es `Übersicht`. No se cambió la interfaz ni los diccionarios; la traducción existente es la correcta.
- Commit correctivo: `4742470a61e2b1f5eafd279edd69e95d3f93688e`.
- El workflow asociado al commit correctivo aún no aparece en la consulta de GitHub Actions; pendiente confirmar ejecución automática y resultado.
- No se tocó Supabase, Gemini, producción ni facturación.


## 18. Diagnóstico de CI #134 y corrección de aserción — 2026-12-20

- Run #134 (commit `0666b0e`, workflow run ID `50686646704`): `deployed-test-smoke` pasó completo, incluyendo smoke de Edge Function, persistencia real de preferencias en AUTONOMIQ-TEST y prueba autenticada Gemini/base de datos (el job reportó éxito).
- `static-checks`: sintaxis, HTML, seguridad de Edge Function y comprobaciones de integración AI Manager pasaron; falló un único test del navegador (9/10).
- Causa: el mock de Supabase registra una escritura de preferencia por cada cambio del selector. El test recorría cinco idiomas y después volvía a seleccionar español, por lo que había seis escrituras legítimas, pero la aserción antigua esperaba solo una.
- Corrección: se sustituyó el conteo incorrecto por la comprobación de la secuencia exacta de idiomas guardados: `en, es, fr, it, de, es`. No se cambió código de producto ni configuración remota.
- Commit correctivo: `7d1a65f6170bae3d04f9c8a5cc77e10c9a620914`. La ejecución CI asociada queda pendiente de resultado; no declarar cerrado hasta verla verde.
- Estado de seguridad: no se modificó producción, no se desplegó, no se activó facturación ni se alteraron credenciales.


## 19. Resultado CI #135 — idiomas validados; Gemini E2E pendiente — 2026-12-20

- Commit probado: `7d1a65f6170bae3d04f9c8a5cc77e10c9a620914`.
- Run #135 (workflow run ID `50686876138`):
  - `static-checks`: SUCCESS.
  - `deployed-test-smoke`: FAILURE por el paso de integración autenticada Gemini; no por el smoke HTTP ni por persistencia.
- La suite de navegador que incluye `tests/i18n.spec.cjs` pasó en `static-checks`; por tanto, el test de cambio real entre EN/ES/FR/IT/DE y la secuencia de persistencia simulada quedó verde tras corregir la expectativa de escrituras. La suite estática y Playwright del job terminó con éxito.
- Dentro de `deployed-test-smoke`:
  - Smoke de Edge Function: 2/2 passed.
  - Persistencia real de preferencias en AUTONOMIQ-TEST: 1/1 passed.
  - Prueba autenticada `tests/deployed-edge-function-integration.spec.cjs`: falló al invocar la función con una sesión autenticada; Supabase JS devolvió `FunctionsHttpError` (HTTP no-2xx). El log visible no incluye el cuerpo/estado exacto de respuesta, así que no se atribuye todavía a Gemini, credenciales, permisos ni esquema sin más evidencia.
- Se detecta una discrepancia documental que requiere reconciliación: el archivo de prueba invoca el slug desplegado `autonom-a-ai`; la carpeta fuente local se llama `autonomiq-ai`, mientras el Dashboard presenta el nombre visible `autonomiq-ai` y la URL copiada previamente termina en `autonom-a-ai`. Mantener como endpoint comprobado el slug que supera smoke y no renombrar/desplegar sin confirmar el identificador real.
- Estado del bloque 1: traducciones y pruebas de interfaz multidioma verificadas en CI; persistencia real de idioma en AUTONOMIQ-TEST verificada. El bloque global aún no se cierra porque la integración E2E autenticada Gemini falló en #135 y debe diagnosticarse.
- Siguiente paso: recuperar el artifact/error-context de la prueba fallida o consultar logs de la Edge Function AUTONOMIQ-TEST para obtener el status/body de respuesta. Después corregir la causa en TEST y repetir únicamente la prueba necesaria.
- No se tocó producción, no se desplegó, no se modificó Supabase en esta ejecución ni se activó facturación.


## 20. Diagnóstico ampliado de Gemini E2E — 2026-12-20

- Revisión directa de logs del run `50686876138` (commit `7d1a65f`):
  - `static-checks`: SUCCESS; Playwright/browser validation completa.
  - Smoke HTTP Edge Function: 2/2 SUCCESS.
  - Preferencias reales AUTONOMIQ-TEST: 1/1 SUCCESS.
  - Integración autenticada Gemini: FAILURE en la llamada con una solicitud temporal real; Supabase JS informa `FunctionsHttpError` (respuesta HTTP no-2xx).
- Los controles negativos autenticados anteriores a la generación (request_id ausente → 400; ID inaccesible → 404) pasaron. Esto acredita que el endpoint es alcanzable y que la sesión autenticada llega a la función. El error ocurre más adelante, durante el análisis o guardado.
- El log de GitHub no expone el cuerpo HTTP de la respuesta de la función. No se puede atribuir aún el fallo a API key, cuota/modelo Gemini, permisos o columnas de base de datos.
- Código fuente comprobado: `supabase/functions/autonomiq-ai/index.ts`, modelo configurado `gemini-3.5-flash-lite`; la función puede devolver 503 si falta `GEMINI_API_KEY`, 429/502 ante error de proveedor, 502 por respuesta vacía/JSON no válido, o 500 si falla la escritura. La respuesta incluye `provider_status` para fallos HTTP de Gemini.
- El test invoca el slug `autonom-a-ai`; coincide con la URL desplegada que se vio en el Dashboard, aunque el nombre visible de la función/carpeta fuente es `autonomiq-ai`. No cambiar el slug sin verificar el endpoint real.
- Siguiente paso requerido: revisar los logs de la Edge Function en Supabase AUTONOMIQ-TEST alrededor de la hora del run y capturar el mensaje/status del error. No cambiar secrets, no desplegar ni activar billing hasta conocer el diagnóstico.
- Nota de coste: el test Gemini estaba habilitado por la variable explícita `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` y sí envió una petición al proveedor. No se observó ninguna activación de facturación por esta acción; no repetir llamadas de generación hasta revisar logs/cuotas.


## 21. Nueva validación E2E Gemini superada — run #138 (2026-12-21)

- Run #138: “Document precise Gemini E2E failure diagnosis and next log check”, commit visible 88c67a4, rama feature/complete-interface-i18n.
- Resultado observado en GitHub Actions: static-checks=success y deployed-test-smoke=success. En el job remoto aparecen completados los pasos de smoke de Edge Function, persistencia real de preferencias y test autenticado Gemini/base de datos.
- El usuario abrió el paso Run authenticated Gemini and database integration test; Playwright ejecutó tests/deployed-edge-function-integration.spec.cjs y mostró 1 passed (8.7s), no skipped.
- Código de la prueba revisado directamente en la rama: inicia sesión con la cuenta AUTONOMIQ-TEST; comprueba que request_id ausente devuelve 400 y que un UUID inexistente devuelve 404 antes de llamar al proveedor; consulta la empresa y cliente de TEST existentes; crea una solicitud temporal de fontanería; invoca la Edge Function; exige success=true, resumen, respuesta comercial, prioridad e idioma válidos; comprueba que resumen y respuesta se guardaron en service_requests; y elimina la solicitud temporal en finally.
- Código de supabase/functions/autonomiq-ai/index.ts revisado: usa gemini-3.5-flash-lite, llama al endpoint generateContent de Gemini y persiste ai_category, ai_priority, ai_summary, ai_reply y ai_processed_at. Combinado con el test E2E aprobado, esto confirma una generación real y persistencia en AUTONOMIQ-TEST para el caso probado.
- Los logs aportados por el usuario muestran una llamada con HTTP 404 para el caso de UUID inexistente y otra con HTTP 200 para la solicitud válida. El 404 es el resultado esperado del control negativo, no evidencia de que la función esté ausente.
- La variable de seguridad del test exige AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true; como el test no se omitió y terminó 1 passed, el gate de ejecución estaba satisfecho. No se activó billing ni se tocó producción.- Discrepancia de nomenclatura pendiente: el Dashboard muestra el nombre visible autonomiq-ai, mientras la URL desplegada y las invocaciones verificadas usan el slug autonom-a-ai; la carpeta fuente es supabase/functions/autonomiq-ai/. No renombrar ni redeplegar sin revisar el identificador real.
- Esta evidencia actualiza las conclusiones históricas de las secciones 19–20: la integración autenticada Gemini falló en el run #135, pero el run #138 ya demuestra que el flujo positivo y los controles negativos pasan en AUTONOMIQ-TEST.- Alcance: un único caso de solicitud. Aún faltan pruebas de robustez (variaciones de idioma/servicio, respuestas inesperadas, errores 429/5xx, límites y reintentos), revisión final de interfaz/i18n y cierre formal del bloque 1. No declarar producción lista.
- Siguiente paso: auditar el resultado global del run #138 y cerrar los pendientes de robustez/i18n sin repetir la llamada Gemini ya aprobada. Después, preparar Resend únicamente en TEST, sin contratar planes ni activar gasto.
## 22. Robustez Gemini y nueva validación CI — run #144 (2026-12-21)
### Cambios en la rama feature/complete-interface-i18n
- Se añadió `supabase/functions/_shared/gemini.ts` para validar la respuesta completa de Gemini antes de guardar nada: objeto JSON válido, idioma permitido (ES/EN/FR/IT/DE), prioridad permitida, categoría/resumen/respuesta no vacíos y tipos correctos. Los campos se limitan a 100/200/1500 caracteres.- `supabase/functions/_shared/gemini_test.ts` añade cuatro grupos de pruebas unitarias: respuesta válida y límites; payload vacío/malformado; campos ausentes, tipos incorrectos y enums no permitidos; mapeo de errores 429 y otros errores del proveedor.
- `supabase/functions/autonomiq-ai/index.ts` usa el validador estricto, aplica timeout de 20 segundos a la llamada HTTP y responde con error 502 ante fallo de red/timeout; mantiene 429 específico para rate limit y 502 para otros errores del proveedor. No guarda respuestas incompletas o con esquema incorrecto.- `tests/edge-function-contract.spec.cjs` verifica el contrato actualizado.
- `.github/workflows/autonomiq-checks.yml` ejecuta los tests Deno nuevos y comprueba tipos del código de la Edge Function mediante `deno check`.
- Para evitar llamadas Gemini automáticas en cada push (consumo de cuota), la prueba E2E con generación real queda limitada a `workflow_dispatch` manual y a la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. Los smoke y la persistencia live continúan en CI. Los cambios exclusivamente documentales (`docs/**`) no disparan el workflow.

### Evidencia real del run #144
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696451681 — commit que disparó el run: `fb6cebc17f44c3cfa2bae0c41e13777ff5b6d9d7`.
- `static-checks`: success. Tests Deno: **12 passed, 0 failed** (8 de seguridad + 4 de Gemini). Validación de estructura HTML, sintaxis JS y puntos AI Manager: success. Suite Playwright de navegador/contratos/i18n: **10 passed**.
- `deployed-test-smoke`: success. Smoke CORS y 401: success; persistencia real de preferencias en AUTONOMIQ-TEST: success; integración autenticada Gemini/base de datos: **1 passed (7.0 s)** con `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- La prueba E2E creó una solicitud temporal en AUTONOMIQ-TEST, comprobó la respuesta de Gemini y persistencia de los campos IA, y limpió la solicitud al finalizar. No se llamó a producción.
- Esta es una repetición controlada del caso E2E ya validado en run #138; sí implica una nueva llamada Gemini de prueba en nivel gratuito confirmado. No se activó billing ni se añadió método de pago.

### Interpretación y límites
- La validación estricta evita convertir valores ausentes o enums desconocidos en defaults silenciosos, que antes podían ocultar respuestas defectuosas.
- Los tests unitarios cubren el parser y el mapeo de errores, pero no simulan todavía el transporte real para verificar el timeout, los errores de red, ni las respuestas HTTP 429/5xx en una Edge Function desplegada. Tampoco se ha probado una batería de solicitudes en los cinco idiomas.
- La prueba E2E real actual usa una solicitud de fontanería en inglés; confirma el camino positivo, no la calidad multilingüe ni todas las clases de servicio.
- Run #145 (workflow actualizado con `deno check`): `static-checks=success` y `deployed-test-smoke=success`. `deno check supabase/functions/autonomiq-ai/index.ts` terminó correctamente; Deno unit tests: 12 passed; suite Playwright: 10 passed; integración Gemini E2E en TEST: 1 passed (8.0 s).
- No se ha desplegado el código fuente modificado en Supabase. El test remoto del run #144 ejercitó la versión ya desplegada en AUTONOMIQ-TEST, mientras los tests estáticos probaron el código nuevo del repositorio. Por tanto, no afirmar que el nuevo validador/timeout esté ya activo en Supabase hasta desplegarlo en TEST con autorización y volver a ejecutar E2E.- No se ha tocado producción, no se ha hecho merge, no se ha activado facturación.

### Siguiente paso
- Confirmar `deno check` en CI. Después, revisar el cambio pendiente de desplegar solo a AUTONOMIQ-TEST: solicitar autorización explícita antes del despliegue. Tras desplegar en TEST, repetir la prueba E2E controlada y cerrar la validación del bloque 1. No iniciar Resend hasta cerrar ese bloque.


### Confirmación adicional — run #145
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696563745.
- Los dos jobs finalizaron `success`. El nuevo paso `deno check supabase/functions/autonomiq-ai/index.ts` pasó sin errores. Los tests Deno sumaron 12/12; los tests de navegador/contrato/i18n sumaron 10/10; smoke CORS/401 y persistencia de preferencias pasaron; Gemini E2E en AUTONOMIQ-TEST pasó 1/1 (8.0 s).
- Se ajustó el workflow para que la generación Gemini remota solo se ejecute bajo lanzamiento manual (`workflow_dispatch`) y confirmación de Free Tier. Así se evita consumir cuota en cada push. Los cambios únicamente documentales ya no disparan CI.
- Estado de despliegue: el código nuevo de validación estricta y timeout sigue solo en GitHub; la Edge Function desplegada en AUTONOMIQ-TEST no se ha actualizado. Es imprescindible autorización expresa antes de desplegar a TEST.


### Run #147 — verificación tras ajustar CI
- Run: https://github.com/ikerato/Autonomiq/actions/runs/50696666615.
- `static-checks` y `deployed-test-smoke`: ambos `success`. Smoke live de la Edge Function y persistencia de preferencias: correctos. Tests unitarios Deno, `deno check`, validación HTML/JS y Playwright: correctos.
- La generación Gemini remota quedó omitida en este run por el gate de ejecución manual, para no consumir cuota de forma automática.
- El usuario autorizó actualizar exclusivamente AUTONOMIQ-TEST. No hay herramienta de despliegue Supabase disponible en esta sesión; por tanto, el despliegue aún no se ha ejecutado. Se requiere acción en Supabase Dashboard o habilitar un mecanismo de deploy seguro. Producción permanece intacta.


## 23. Despliegue del endpoint canónico autonomiq-ai — 2026-12-21

- El usuario inició sesión con Supabase CLI en su Mac y verificó acceso a los proyectos. La carpeta local quedó vinculada al proyecto de pruebas mediante la referencia `agizfwkfguahrkjxedrc`; `supabase/config.toml` apunta al mismo proyecto.
- Se comprobó que `supabase/functions/autonomiq-ai/index.ts` y los módulos compartidos `_shared/security.ts` y `_shared/gemini.ts` estaban presentes.
- Despliegue confirmado por la salida de Supabase CLI: `Deployed Functions on project agizfwkfguahrkjxedrc: autonomiq-ai`. Se desplegó exclusivamente en AUTONOMIQ-TEST; no se tocó el proyecto principal ni producción.
- Se actualizaron las referencias del frontend y de los tests para usar el slug canónico `autonomiq-ai`; las referencias históricas antiguas se conservan solo en los registros de auditoría.
- El usuario creó/actualizó el secreto de GitHub Actions `AUTONOMIQ_TEST_FUNCTION_URL` con el endpoint canónico. No se registra el valor del secreto en este documento.
- Run #153, commit de código `4e2095068328e738258f97eded8e7403914f630a`: `static-checks=success` y `deployed-test-smoke=success`. Se completaron la validación CORS/401 del endpoint canónico y la prueba real de persistencia de preferencias de idioma en AUTONOMIQ-TEST.
- La integración autenticada Gemini + base de datos se omitió en el run #153 porque requiere una confirmación separada de que la cuenta/modelo tiene cuota gratuita suficiente y que no se activará facturación. No se debe activar la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true` ni ejecutar esa generación hasta contar con esa confirmación.
- Siguiente paso para cerrar i18n: completar revisión visual/funcional de los cinco idiomas y, por separado, validar la generación Gemini solo con cuota gratuita confirmada. No hacer merge ni desplegar a producción.
- La CLI mostró la etiqueta `production` como entorno de funciones dentro del proyecto seleccionado; el identificador de destino verificado fue AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. No equivale al proyecto principal `autonomiq` (`avnedfegdiswigsnoyie`).
- Estado: endpoint canónico desplegado en TEST; smoke live y preferencias live superados. Sin merge, sin cambios en `main`, sin producción ni facturación.


## 24. Prueba real Gemini en AUTONOMIQ-TEST — 2026-12-21

- El usuario confirmó expresamente una única prueba real bajo estas restricciones: solo cuota gratuita, no activar facturación ni métodos de pago, crear y analizar una solicitud temporal, verificar persistencia, eliminar solo el registro temporal y no tocar otros datos ni producción.
- Google AI Studio mostraba el proyecto `AUTONOMIQ` con una Gemini API Key y nivel de facturación `Nivel gratuito`; la interfaz ofrecía `Configurar la facturación`. Supabase AUTONOMIQ-TEST mostraba el secreto `GEMINI_API_KEY` configurado. No se inspeccionó ni expuso el valor de la clave.
- En GitHub Actions se verificó la variable de repositorio `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`.
- Para evitar modificar `main` o desplegar a producción, se ajustó el workflow en `feature/complete-interface-i18n` para permitir el test Gemini solo con esa variable y un push cuyo mensaje contuviera la marca explícita `[run-gemini-test]` (además de workflow_dispatch).
- Ejecución #154, run ID `50702542855`, commit `18f22d9ae3a426d471c02ac47626ab02afd3a357`, rama `feature/complete-interface-i18n`: `static-checks=success`; `deployed-test-smoke=success`. Dentro del job live: smoke endpoint 2/2 passed; preferencias 1/1 passed; integración Gemini 1/1 passed (7.9 s).
- El test autenticado comprobó rechazo de request sin ID (400) y de ID inexistente (404), creó una solicitud temporal asociada a la empresa y cliente preexistentes de AUTONOMIQ-TEST, invocó `autonomiq-ai`, recibió `success=true`, validó ID, resumen y respuesta IA no vacíos, prioridad válida e idioma detectado dentro de es/en/fr/it/de. Después consultó `service_requests` y verificó `ai_processed_at`, `ai_summary` y `ai_reply` guardados coincidiendo con la respuesta.
- En el bloque `finally`, el test ejecutó un DELETE limitado exactamente al `requestId` que acababa de insertar y no recibió error. **Limitación de evidencia:** el test actual no hace una consulta posterior para comprobar que la fila ya no existe; por tanto, se confirma que el DELETE se ejecutó sin error, pero la ausencia final de la fila no quedó verificada independientemente. No repetir la llamada Gemini solo para subsanar esa comprobación; mejorar el test para que las próximas ejecuciones verifiquen explícitamente la ausencia tras el borrado.
- La configuración visible de Google AI Studio indicaba nivel gratuito y no se solicitó habilitar facturación. El workflow no contiene un paso de activación de facturación. No obstante, la ejecución no ofrece evidencia de facturación/consumo del panel de Google; no afirmar que se verificó el contador de cuota o la facturación real. Mantener sin facturación y revisar el panel de uso antes de nuevas llamadas.
- No se ejecutó despliegue. No se modificó `main`, el proyecto Supabase principal ni datos ajenos a la solicitud temporal.
- Pendiente: añadir comprobación post-DELETE en el test, registrar resultado de revisión visual completa de i18n y completar la validación final de interfaz antes de pasar a Resend.
- Mejora posterior: commit `1c2a403b3ed5bfd5816c8aa94cae24b53a8c8b4e` modifica `tests/deployed-edge-function-integration.spec.cjs` para consultar `service_requests` después del DELETE, usando exactamente el mismo `requestId`, y exigir que `maybeSingle()` devuelva `null`. Esto permitirá verificar de forma explícita la ausencia de la fila en próximas ejecuciones. La modificación aún está pendiente de validación CI; no se ha repetido la llamada Gemini ni se ha borrado ningún otro registro.

## 25. CI tras añadir verificación post-DELETE — 2026-12-21

- Commit de test: `1c2a403b3ed5bfd5816c8aa94cae24b53a8c8b4e` (`tests/deployed-edge-function-integration.spec.cjs`): añade una consulta `maybeSingle()` por el mismo `requestId` tras el DELETE y exige que el resultado sea `null`.
- CI run #155, run ID `50702843295`: `static-checks=success` y `deployed-test-smoke=success`. Las pruebas Deno, type-check, sintaxis, AI Manager/browser validation y smoke/persistencia live terminaron correctamente.
- La prueba autenticada Gemini aparece como `skipped` en este run porque el commit no incluía la marca explícita `[run-gemini-test]`. Por tanto, la nueva aserción post-DELETE estática/sintácticamente validada, pero **todavía no se ha ejecutado en una prueba live**. No se repitió Gemini ni se realizó otra escritura en la base de datos.
- Enlace CI: https://github.com/ikerato/Autonomiq/actions/runs/50702843295


## 26. Revisión visual AI Manager — 2026-12-21

- Se inspeccionaron visualmente las capturas reales de Playwright del run CI #155 para escritorio y móvil (viewport móvil de 390 px).
- Escritorio: panel AI Manager legible, métricas en cuatro columnas, bloques de prioridad/seguimiento/solicitudes y acciones visibles; no se aprecia desbordamiento horizontal.
- Móvil: contenido apilado y legible, tarjetas en una columna; navegación superior horizontalmente desplazable, mostrando solo parte de las opciones en el ancho inicial. El CSS configura `overflow-x: auto`, por lo que este recorte corresponde al patrón de navegación desplazable y no a un desbordamiento de la página.
- Alcance de esta inspección: únicamente AI Manager en inglés, en las dos capturas disponibles. No demuestra todavía la revisión visual de los otros módulos ni de los cinco idiomas. Las pruebas automatizadas de traducción siguen siendo la evidencia para los idiomas; falta una inspección visual más amplia.
- Resultado: AI Manager no presenta un defecto visual bloqueante en las capturas revisadas. Mantener como pendiente la revisión visual del resto de módulos antes de cerrar `feature/complete-interface-i18n` y pasar a Resend.


## 27. Revisión visual ampliada de interfaz — 2026-12-21

- Se corrigió la prueba de capturas para fijar explícitamente el viewport de escritorio a 1440 × 1000 antes de capturar los módulos. El viewport móvil se fija a 390 × 844.
- Capturas inspeccionadas: Dashboard, Customers, Requests, AI Manager, Automations, Calendar, Analytics y Settings, tanto escritorio como móvil, en inglés.
- Revisión visual de escritorio: los ocho módulos se muestran dentro del layout principal; no se aprecia recorte lateral ni desbordamiento horizontal. La jerarquía de navegación y tarjetas es consistente. Customers muestra el estado vacío previsto en el entorno de prueba.
- Revisión visual móvil: los módulos se apilan en una columna y mantienen los controles dentro del ancho de página. La navegación superior es desplazable horizontalmente y muestra una parte de las opciones a la vez; es el comportamiento actual del diseño.
- La prueba Playwright comprueba que el ancho de documento en móvil no supera 391 px en cada uno de los ocho módulos. CI run #158 confirmó 10 pruebas Playwright aprobadas, incluidas las capturas y validaciones existentes.
- CI run #158, ID `50703689904`, commit `8b78cc9331f9995ff229f44cacf6e88b8f2f4114`: `static-checks=success` y `deployed-test-smoke=success`. La prueba Gemini autenticada se omitió deliberadamente; no hubo nueva llamada a Gemini ni nuevas escrituras de integración.
- Se corrigió la ruta de subida del artifact para incluir todas las capturas PNG. Artifact ID: `17397452839`.
- Alcance y límites: esta inspección visual cubre los ocho módulos en inglés, no una revisión visual de cada módulo en los cinco idiomas. Las comprobaciones automatizadas de traducciones y del AI Manager en cinco idiomas siguen siendo evidencia funcional, pero falta recorrer visualmente la interfaz completa en ES/FR/IT/DE y revisar posibles textos residuales.
- Resultado: revisión visual base desktop/móvil completada sin defectos bloqueantes detectados en estas capturas. `feature/complete-interface-i18n` todavía no se considera cerrada: queda la pasada de idioma por los ocho módulos, más la comprobación final de consistencia de textos dinámicos, antes de iniciar Resend.
- No se modificó `main`, no se desplegó producción ni se activó ningún servicio de pago.



## 28. CI: recorrido de los ocho módulos en cinco idiomas — 2026-12-21

- Commit `dbc4fab445c5a3b81ac728e726b60994f2e75378` amplía `tests/ai-manager.spec.cjs` para recorrer Dashboard, Customers, Requests, AI Manager, Automations, Calendar, Analytics y Settings en EN, ES, FR, IT y DE.
- En cada recorrido se comprueba que el módulo y su encabezado estén visibles, que el atributo `html lang` coincida con el idioma elegido, y que los nodos `data-i18n` no estén vacíos ni expongan la clave de traducción.
- CI run #159, ID `50703982789`: `static-checks=success` y `deployed-test-smoke=success`. Playwright: 10 pruebas aprobadas (6.0 s). Persistencia de preferencias en AUTONOMIQ-TEST correcta. Prueba Gemini autenticada omitida deliberadamente.
- Alcance: quedan cubiertos los recorridos DOM de los ocho módulos en los cinco idiomas. Esto no equivale a una inspección visual mediante capturas para cada combinación idioma/módulo, ni garantiza por sí solo la calidad lingüística de cada traducción. La paridad de claves y las pruebas específicas de AI Manager complementan esta cobertura.
- Resultado: la validación automatizada de recorrido multilingüe pasa. No se detectaron nodos traducidos vacíos ni claves visibles en los módulos recorridos. Antes de declarar la feature cerrada, queda una revisión final dirigida de textos estáticos/dinámicos y atributos accesibles para identificar posibles cadenas en inglés residuales, además de confirmar estado limpio de rama y pruebas.
- No se ejecutó Gemini E2E, no se tocó producción, no se modificó `main` y no se activó ningún servicio de pago.



## 29. Cierre de internacionalización y preparación Resend — 2026-12-21

### Cierre de `feature/complete-interface-i18n`
- CI run #159 (`50703982789`) terminó con éxito: `static-checks=success`, `deployed-test-smoke=success`, 10 pruebas Playwright aprobadas.
- La suite i18n comprueba paridad de claves de traducción y claves usadas por `tr()` en EN/ES/FR/IT/DE; audita textos estáticos y atributos de usuario (`placeholder`, `aria-label`); y comprueba mensajes dinámicos definidos por clave.
- La suite AI Manager recorre los ocho módulos en los cinco idiomas y comprueba visibilidad, encabezados, atributo `lang`, ausencia de nodos traducidos vacíos y ausencia de claves expuestas. También se conserva la revisión visual de los ocho módulos a 1440 × 1000 y 390 × 844 en inglés.
- Preferencias de idioma recuperadas tras cerrar sesión y volver a entrar en AUTONOMIQ-TEST.
- Límites: no se ha hecho revisión humana profesional de cada traducción ni captura visual de las 40 combinaciones módulo/idioma. Los datos escritos por clientes/usuarios no se traducen, correctamente, como contenido de negocio.
- No se ejecutó Gemini E2E en run #159; se omitió para evitar consumo adicional. No se modificó producción.
- Comparación consultada: `feature/complete-interface-i18n` está 190 commits por delante y 0 por detrás de `main` en la base de comparación actual. Esto requiere revisar el conjunto de cambios y no equivale a aprobación para merge. No se creó PR ni se fusionó nada.
- Resultado: internacionalización validada por CI para el alcance automatizado. La rama se conserva sin merge ni despliegue.

### Inicio de Resend
- Se creó `feature/resend-integration` desde `feature/complete-interface-i18n`; `main` permanece intacta.
- Resend publica un plan Free de 0 USD/mes con 3.000 emails/mes y un límite de 100 al día. No se ha creado cuenta, añadido tarjeta, configurado dominio, generado API key ni enviado correo.
- La API de Resend acepta `Idempotency-Key`; la documentación indica que una repetición con la misma clave durante 24 horas devuelve la respuesta original para evitar duplicados.
- Diseño obligatorio para AUTONOMIQ: credencial solo en secreto de Edge Function; mensajes transaccionales vinculados a una solicitud; borrador revisable; aprobación explícita por usuario autorizado antes de enviar; destinatario tomado del registro de cliente y nunca arbitrario desde el navegador; límite de envíos, logs, errores y reintentos controlados; no campañas ni marketing sin consentimiento y autorización separados.
- La primera implementación se desarrollará y probará en código y AUTONOMIQ-TEST sin credenciales reales ni envíos externos. La activación de Resend, verificación de dominio, incorporación de secretos y cualquier envío real quedan pendientes de autorización expresa.


## 30. Resend — CI de base y auditoría del esquema — 2026-12-21

- Rama activa comprobada: `feature/resend-integration`. La cabecera de este documento se actualiza para reflejarla; `main` y producción permanecen intactas.
- CI run #160, ID `50704358519`, commit `3949b151c12ced5404990fab36a250d0ec29badf`: `static-checks=success` y `deployed-test-smoke=success`.
- En `static-checks`: tests unitarios Deno (incluidos los seis casos de Resend), `deno check`, validaciones HTML/JavaScript, AI Manager y Playwright terminaron correctamente. La suite de navegador completó 10 pruebas.
- En `deployed-test-smoke`: smoke de Edge Function y persistencia live de preferencias en AUTONOMIQ-TEST pasaron. Gemini E2E se omitió deliberadamente.
- Auditoría del esquema actual: `companies.owner_id` identifica al propietario; `customers` contiene `company_id` y `email`; `service_requests` relaciona cliente y empresa mediante FK compuesta. RLS actual limita clientes y solicitudes a propietarios de empresa. No existe aún tabla de borradores/outbox de correo ni función Edge Function de envío.
- Adaptador `supabase/functions/_shared/resend.ts` y sus pruebas están presentes, pero el adaptador todavía no está conectado a una Edge Function ni a una cola persistente. No hay envío real ni credencial Resend configurada.
- Siguiente trabajo: diseñar una migración aditiva para borradores/outbox y auditoría, con aprobación explícita, destinatario derivado del cliente en base de datos, control atómico de duplicados y permisos de propietario. Después implementar la Edge Function y pruebas mock. Aplicar/desplegar solo en AUTONOMIQ-TEST y no realizar envíos externos sin autorización expresa.
- No se ha modificado Supabase en esta fase, no se ha aplicado ninguna migración nueva, no se ha tocado producción, no se ha hecho merge y no se ha activado facturación.


## 31. Resend — outbox y Edge Function inicial — 2026-12-21

- Migración nueva `supabase/migrations/202612210001_email_outbox.sql`: tabla `email_outbox` con relación tenant-scoped a empresa/solicitud/cliente, contenido de borrador, estado, autor, aprobador, marca temporal, ID del proveedor, error y contador de intentos. El destinatario no se almacena en la outbox: se resuelve desde el email del cliente vinculado.
- La migración activa RLS, permite al propietario consultar sus borradores y crear únicamente borradores propios ligados a una solicitud y cliente de su empresa. No concede UPDATE/DELETE directo a usuarios autenticados.
- Añade RPCs `approve_and_claim_email` y `finalize_email_send`, con comprobación de `auth.uid()` y propiedad de empresa. La primera reclama atómicamente un borrador y registra aprobación explícita; la segunda finaliza el estado. Se rechaza reclamar si el cliente no tiene email válido.
- Nueva Edge Function `supabase/functions/autonomiq-email/index.ts`: requiere sesión Supabase; permite crear borradores ligados a solicitudes visibles por RLS; la acción `send` requiere ID del borrador y pasa por la RPC de aprobación/claim. El destinatario se deriva de la base de datos. El secreto y remitente se leen solo del entorno servidor (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`). No hay valores reales configurados ni envíos efectuados.
- Workflow actualizado para ejecutar `deno check` sobre `autonomiq-ai` y `autonomiq-email`.
- Commits de implementación: `eba0dcaf` (outbox), `0b824367` (RPCs), `c2727364` (validación email previo al claim), `0ce62760` (Edge Function), `c99d7b50` (type-check CI).
- CI de estos commits está en curso/cola en el momento de esta anotación; no declarar validada la nueva función hasta comprobar el run correspondiente.
- **No aplicar todavía la migración ni desplegar la función.** Falta validar SQL/RPC con pruebas en AUTONOMIQ-TEST, ampliar tests de función (incluyendo auth, draft, aprobación, errores de proveedor y no duplicación), revisar la política de reintentos y probar el flujo con Resend mock. No crear cuenta ni enviar correo real sin autorización.
- No se ha tocado producción, no se ha hecho merge y no se ha activado facturación.


## 32. CI del endpoint Resend — resultado — 2026-12-21

- CI run #161? GitHub run ID `50705275763`, commit `c99d7b50c66988629876642136777cfe364133ce`: conclusión global `success`.
- `static-checks=success`: pruebas Deno (incluido adaptador Resend), `deno check` de `autonomiq-ai` y `autonomiq-email`, checks HTML/JS y 10 pruebas Playwright completadas correctamente.
- `deployed-test-smoke=success`: smoke de Edge Function y persistencia de preferencias en AUTONOMIQ-TEST completados correctamente. Gemini E2E omitido deliberadamente.
- Esta CI valida los tests y tipos de código, pero no aplica la migración `email_outbox`, no prueba las RPCs contra la base de datos real y no ejecuta envíos externos. Estas verificaciones siguen pendientes antes de desplegar/activar el endpoint.


## 33. Auditoría previa de migración y reintentos Resend — 2026-12-21

- Revisados `202612210001_email_outbox.sql`, `autonomiq-email/index.ts`, `_shared/security.ts`, `_shared/resend_test.ts`, workflow y esquema base `202612200002_test_environment_baseline.sql`.
- Confirmado en el esquema base: `customers(id, company_id)` tiene clave única compuesta y `service_requests_customer_company_fkey` relaciona solicitud/cliente/empresa. La relación PostgREST usada por el endpoint coincide con ese nombre.
- Confirmado que la migración Resend no está aplicada por ninguna acción de este bloque; no se ha ejecutado SQL ni desplegado `autonomiq-email`.
- Hallazgo funcional: `approve_and_claim_email` solo reclama filas en estado `draft`; cualquier fallo se finaliza como `failed`. Por tanto, aunque `attempt_count` permite hasta 3, no existe RPC/flujo que permita reintentar un envío fallido. El segundo y tercer intento no son alcanzables.
- Hallazgo de pruebas: CI valida tipos y pruebas del adaptador Resend, pero todavía no prueba las RPCs ni el comportamiento de `autonomiq-email` con sesión, RLS, fallos y reintentos contra AUTONOMIQ-TEST.
- Antes de aplicar la migración se diseñará un reintento explícito y seguro que mantenga aprobación humana, respete la ventana de idempotencia del proveedor y evite duplicados ante respuestas de red ambiguas. No se implementarán reintentos automáticos a ciegas.
- No hay cuenta/clave Resend configurada ni se han enviado correos. Producción y facturación siguen intactas.


## 34. Resend — clasificación segura de resultados inciertos — 2026-12-21

- El adaptador `_shared/resend.ts` distingue ahora `rejected` (fallo local de validación, configuración ausente o rechazo HTTP 4xx/429) de `uncertain` (error de red/timeout, respuesta ilegible, respuesta 5xx o respuesta 2xx sin ID válido).
- La migración aún no aplicada amplía los estados de outbox con `needs_review`. La RPC `finalize_email_send` acepta `p_outcome` y registra los resultados inciertos como revisión necesaria, en lugar de presentarlos como fallo confirmado.
- La Edge Function transmite esa clasificación a la RPC. No hay reenvío automático: una entrega incierta debe investigarse y resolverse manualmente antes de cualquier nuevo intento.
- Se han ampliado las pruebas unitarias del adaptador para comprobar 4xx/429 como rechazo definitivo y red/5xx/respuestas malformadas como resultado incierto.
- Commits de este bloque: `faecb2c9` (clasificación en adaptador), `7c417ef7` (tests), `ed41ab59` (estado/RPC de migración), `94805d32` (Edge Function).
- Pendiente de CI: ejecutar y revisar tests Deno y `deno check`. Pendiente de revisión SQL: validar la firma nueva de RPC y la restricción de estados antes de aplicar en AUTONOMIQ-TEST.
- No se ha aplicado la migración, no se ha desplegado la función, no se ha configurado Resend ni se han enviado correos. Producción y facturación siguen intactas.


## 35. Resend: endurecimiento de la finalización de envíos (21-12-2026)

- En la revisión previa a aplicar la migración se detectó que un usuario autenticado podía invocar directamente `finalize_email_send` y falsificar el estado `sent` sin una aceptación real de Resend.
- Se ha cerrado esa vía: la RPC de finalización ahora requiere `service_role`; se revoca su ejecución a `public`, `anon` y `authenticated`.
- La Edge Function obtiene primero el usuario mediante `auth.getUser()`, conserva la aprobación/claim con el JWT del usuario y utiliza el cliente de servicio exclusivamente para finalizar el resultado en servidor, pasando el ID del usuario ya verificado. La RPC vuelve a comprobar que ese actor es propietario de la empresa y quien aprobó el borrador.
- Se evita reclamar/consumir el borrador si faltan `RESEND_API_KEY`, `RESEND_FROM_EMAIL` o `SUPABASE_SERVICE_ROLE_KEY`.- Commits: `cbf802dc90710058a310961cbb6f3c67cb563197` (RPC restringida), `d273a95d1710cc441e30b2fb517857029878aa2c` (Edge Function), `bf412ce8015da04d3c4f8b6ea204096666dc5e4a` (firma exacta del REVOKE).
- CI run #173, ID `50706183169`, commit `bf412ce8015da04d3c4f8b6ea204096666dc5e4a`: `static-checks=success` y `deployed-test-smoke=success`; Deno tests, `deno check`, navegador y smoke live AUTONOMIQ-TEST pasaron. Gemini E2E se omitió deliberadamente. El smoke live no prueba la nueva migración/RPC ni despliega `autonomiq-email`.
- Revisión adicional: la firma de la RPC de finalización y su `REVOKE` coinciden (`uuid, uuid, text, text, text`); la Edge Function la invoca con cliente service-role y actor procedente de la sesión verificada. La migración sigue sin aplicarse, la función no está desplegada y no se ha enviado correo.

## 36. Resend — permisos explícitos de outbox y guardia CI (21-12-2026)
- Se añadieron permisos explícitos de mínimo privilegio a `email_outbox`: se revocan permisos de `public`, `anon` y `authenticated`; luego se concede a `authenticated` únicamente SELECT e INSERT y a `service_role` acceso completo. RLS sigue limitando lectura/creación al propietario de la empresa y a borradores.
- Se añadió al workflow una comprobación contractual que verifica los GRANT/REVOKE de la migración y comprueba que la Edge Function finaliza envíos mediante el cliente administrativo de servidor, no con el cliente autenticado.- Commit migración: `9cf3f8cea43657231a541de2d108164f5247d4b6`. Commit CI: `a671fd28f1555c3c7a055706e38382b99568c815`.
- CI run #175, ID `50706604838`: el guard de privilegios, tests Deno, `deno check`, validaciones HTML/JS y smoke live de AUTONOMIQ-TEST han pasado en la última consulta; `static-checks` seguía ejecutando Playwright. Gemini E2E se omitió deliberadamente.
- La migración no está aplicada, `autonomiq-email` no está desplegada y no se ha enviado correo. Próximo paso: esperar resultado final del CI y, después, ejecutar validación real de migración/RPC exclusivamente en AUTONOMIQ-TEST. Producción y facturación siguen intactas.

## 37. Resend — CI #176 y siguiente validación (21-12-2026)
- CI run #176, ID `50706808838`, commit `83ad855f010f2bb9d1e25c0422cdfc4d0d0bae95`: `static-checks=success` y `deployed-test-smoke=success`.
- Superados: tests unitarios de seguridad Edge Functions, guardia CI del contrato de permisos de outbox, `deno check`, validaciones HTML/JS, Playwright/browser validation y smoke tests live de AUTONOMIQ-TEST (incluida persistencia de idioma).- Gemini E2E se omitió deliberadamente; no hubo envío de correos.
- El commit #176 corrigió el delimitador dollar-quote de `finalize_email_send` en la migración.
- Alcance: CI confirma sintaxis/tipos, tests unitarios y checks de contrato; todavía no valida la ejecución real de la migración/RPC en PostgreSQL ni el flujo autenticado de `autonomiq-email`.
- Siguiente paso: inspección local de rama/configuración y estado remoto, vincular explícitamente Supabase CLI a `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST), revisar dry-run y aplicar migración solo tras confirmar destino. No desplegar ni enviar correo todavía. Producción `avnedfegdiswigsnoyie` queda fuera de alcance.


## 38. AUTONOMIQ-TEST — recuperación de contraseña en rama aislada (2026-12-21)

- Se verificó el repositorio `ikerato/Autonomiq`, la rama base `feature/resend-integration` (219 commits por delante de `main`, 0 por detrás) y el proyecto Supabase de pruebas `agizfwkfguahrkjxedrc`. No se modificó `main`.
- La cuenta de prueba existe y está confirmada en Supabase Auth. La causa inmediata del enlace fallido era la URL de retorno `http://localhost:3000`, que no tiene servidor disponible en el ordenador del usuario; además, la configuración mostrada no contenía Redirect URLs.
- Se creó la rama aislada `feature/auth-recovery-test` desde `feature/resend-integration`. No se ha fusionado ni desplegado.
- `index.html`: añadido botón de solicitud de recuperación mediante `resetPasswordForEmail`, con retorno calculado desde la ruta actual (compatible con GitHub Pages bajo `/Autonomiq/`); formulario de nueva contraseña; validación de coincidencia y longitud mínima de 8 caracteres; actualización con `updateUser`; cierre de sesión después de actualizar; manejo del evento `PASSWORD_RECOVERY`. Se añadieron traducciones EN/ES/FR/IT/DE.
- `tests/auth-recovery.spec.cjs`: nuevas pruebas de navegador con Supabase simulado para comprobar URL de retorno, evento de recuperación, validación de contraseñas y actualización.
- `tests/i18n.spec.cjs`: se añadieron las nuevas claves a la comprobación de cobertura de traducciones.
- `.github/workflows/autonomiq-checks.yml`: se añadió la rama aislada al disparador de comprobaciones estáticas y el nuevo test Playwright. El job de smoke live no se ejecuta en esta rama.
- Commits del bloque: `83ede4f2` (flujo UI), `2cf62b8d` (cobertura i18n), `73607d6b` (tests), `e02111cf` (workflow), `595d3ed6` (ruta de test), `bfa871f7` (texto de estado), `7a458b51` (assert de traducción).
- Pendiente: confirmar CI verde; verificar el origen de GitHub Pages antes de cualquier publicación; añadir en Supabase TEST la URL de retorno exacta `https://ikerato.github.io/Autonomiq/` a Redirect URLs; solicitar un nuevo correo y validar el flujo en AUTONOMIQ-TEST. No cambiar Site URL todavía: el flujo usa `redirectTo` explícito. No desplegar, fusionar ni tocar producción.
- No se ha cambiado ninguna configuración de Supabase, no se ha enviado correo desde Resend, no se ha aplicado migración Resend ni se ha activado facturación.


### Resultado CI recuperación de contraseña (2026-12-21, actualización)

- GitHub Actions run `50782094304` (run #180), commit `7a458b51af2fc25df11a694ec96c742f79ad49e8`: job `static-checks` completado con resultado `success`.
- Pasos completados correctamente: pruebas de seguridad Edge Functions, contrato de privilegios de migración Resend, comprobación de tipos Deno, estructura HTML, sintaxis JavaScript, integración AI Manager, instalación Playwright/Chromium, servidor local de pruebas y validación de navegador.
- El job `deployed-test-smoke` quedó `skipped` deliberadamente; no se ha probado Supabase TEST en vivo ni se ha desplegado GitHub Pages.
- El cambio de recuperación queda validado por las comprobaciones automatizadas de CI, pero el acceso real del usuario sigue pendiente. La aplicación publicada no contiene todavía estos cambios hasta que se autorice y realice un despliegue.
- Próximo paso: verificar la configuración de Pages y publicar/validar el cambio únicamente en el entorno acordado; añadir `https://ikerato.github.io/Autonomiq/` a Redirect URLs de AUTONOMIQ-TEST; enviar nuevo enlace de recuperación y comprobar que el usuario puede establecer contraseña e iniciar sesión. Mantener `Site URL` sin cambios por ahora y no tocar producción.


## 39. Vista previa aislada de recuperación de contraseña (21-12-2026)

- Se creó el repositorio público independiente `ikerato/Autonomiq-preview` para preparar una vista previa sin alterar el repositorio principal.
- Se confirmó que el repositorio estaba vacío y que la integración GitHub disponía de permisos de escritura tras la autorización del usuario.
- Se copiaron desde `feature/auth-recovery-test` los archivos `index.html`, `tests/auth-recovery.spec.cjs`, `tests/i18n.spec.cjs`, `tests/ai-manager.spec.cjs`, `tests/request-validation.spec.cjs` y `tests/edge-function-contract.spec.cjs`.
- Se añadió `README.md` con límites de seguridad: vista previa estática; no despliegue de migraciones ni Edge Functions; no secretos; frontend dirigido a AUTONOMIQ-TEST; no usar datos reales.
- No se copiaron workflows del repositorio principal ni configuración CLI de Supabase. No se desplegó nada a Supabase.
- Commits iniciales del repositorio preview: `84fbaae` (index), `6ad72a3` (auth recovery test), `ac6a727` (i18n test), `7f97587` (AI Manager test), `0b071c8` (request validation), `7a4ce5a` (edge contract test), `3412134` (README).
- Estado de validación: creación y escritura de archivos confirmadas por GitHub; todavía no se ha habilitado GitHub Pages ni verificado la web publicada en navegador.
- Siguiente paso: habilitar Pages únicamente en `Autonomiq-preview`, usando `main` y `/(root)`; después comprobar que la URL de preview carga y revisar que el frontend apunta exclusivamente al proyecto AUTONOMIQ-TEST.


### Actualización: vista previa publicada y acceso comprobado (21-12-2026)

- El usuario confirmó que GitHub Actions `pages build and deployment` del repositorio `ikerato/Autonomiq-preview`, commit `3412134`, terminó con `Success` en los jobs `build`, `report-build-status` y `deploy`. GitHub mostró un aviso de obsolescencia de Node.js 20 que no bloqueó el despliegue.
- Se confirmó visualmente que `https://ikerato.github.io/Autonomiq-preview/` carga la pantalla de acceso y muestra el botón `Forgot your password?`.
- El usuario confirmó que pudo iniciar sesión y que ve el Dashboard/servicios y el contenido de la aplicación. Esto valida el acceso normal en la vista previa; no valida todavía el flujo de recuperación de contraseña.
- La vista previa se preparó apuntando al proyecto AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. El usuario confirmó haber añadido la URL `https://ikerato.github.io/Autonomiq-preview/` a Redirect URLs en Authentication → URL Configuration del proyecto TEST. No se modificó Site URL.
- No se ha solicitado un correo de recuperación, no se ha cambiado contraseña y no se ha validado el evento `PASSWORD_RECOVERY` contra Supabase real. El usuario ya accedió con su contraseña actual; no debe pulsar `Forgot your password?` salvo que quiera probar expresamente ese flujo.
- No se ha modificado ni desplegado `main` del repositorio principal, no se han aplicado migraciones ni desplegado Edge Functions, no se ha tocado producción ni se han activado servicios de pago.
- Siguiente paso: mantener la sesión de vista previa y realizar una comprobación funcional segura de módulos con datos exclusivamente de TEST. La recuperación de contraseña queda como prueba pendiente separada; Resend sigue sin envío real validado.


### Actualización: revisión visual de módulos e idioma (21-12-2026)

- El usuario confirma que en la vista previa publicada puede ver el contenido de los módulos de AUTONOMIQ y que desde Settings puede cambiar el idioma.
- Esto confirma disponibilidad visual/navegación percibida por el usuario y el control de idioma en la vista previa. No equivale todavía a validar operaciones CRUD, persistencia, permisos RLS, automatizaciones, llamadas reales a IA ni integraciones externas.
- No se solicitaron correos de recuperación ni se cambió la contraseña.
- Siguiente paso: ejecutar pruebas funcionales controladas exclusivamente con datos de AUTONOMIQ-TEST, módulo por módulo, empezando por Customers y Requests; registrar resultados observados sin afirmar funcionamiento de operaciones no probadas.


### Actualización: revisión visual de módulos y selector de idioma (21-12-2026)

- El usuario confirma que en la vista previa `https://ikerato.github.io/Autonomiq-preview/` puede ver el contenido de los módulos y que desde Settings puede cambiar el idioma.
- Esto confirma visualización y disponibilidad del selector de idioma en la vista previa. No equivale todavía a una prueba exhaustiva de operaciones CRUD, persistencia, permisos RLS, automatizaciones, llamadas IA ni integraciones externas.
- Mantener como entorno de prueba AUTONOMIQ-TEST; evitar datos reales y operaciones que envíen comunicaciones o impliquen pagos.
- Próxima validación recomendada: comprobar que al cambiar ES/EN se traducen también los textos de Dashboard, Customers, Requests, AI Manager y Settings, y que la preferencia se mantiene tras recargar; después probar una operación inocua de lectura/creación con datos QA existentes, sin duplicar registros ni enviar comunicaciones.


### Actualización: i18n comprobado manualmente en vista previa (21-12-2026)

- El usuario confirma que al cambiar el idioma a inglés desde Settings se traducen los módulos principales y que, tras recargar la página, la aplicación conserva el inglés.
- Se considera validado manualmente el cambio de idioma y su persistencia en la vista previa `Autonomiq-preview`, con el alcance visual observado por el usuario.
- Esto no sustituye pruebas automatizadas exhaustivas de todas las cadenas ni valida operaciones backend.
- Siguiente bloque: inspeccionar el código y los tests existentes de Customers/Requests para seleccionar una prueba funcional inocua sobre datos QA en AUTONOMIQ-TEST, evitando duplicados, envíos externos o cambios en producción.


### Revisión de código previa a pruebas Customers/Requests (21-12-2026)

- Inspeccionados `index.html`, `tests/request-validation.spec.cjs`, `tests/edge-function-contract.spec.cjs` y la lógica de perfiles/listado.
- Customers: el módulo carga clientes filtrando por `currentCompany.id`; permite abrir perfil, consultar solicitudes/citas y editar nombre/email/teléfono. La eliminación comprueba antes si existen solicitudes y pide confirmación.
- Requests: el formulario `leadForm` no crea una solicitud aislada: primero inserta un registro en `customers`, después inserta en `service_requests` y, tras guardar, invoca `supabase.functions.invoke('autonomiq-ai')` para analizarla.
- Riesgo identificado: si se crea el cliente y falla la inserción de la solicitud, puede quedar un cliente sin solicitud. Además, una prueba de alta dispara una llamada real a la Edge Function de IA y puede consumir cuota de Gemini. No se debe usar el formulario para una prueba inocua sin tener presente ese efecto.
- El test Playwright existente `tests/request-validation.spec.cjs` solo valida atributos HTML y longitud de descripción; no prueba persistencia Supabase ni RLS. El contrato de Edge Function es una prueba estática, no una prueba funcional de IA.
- No se han creado, editado ni eliminado registros; no se ha invocado Gemini; no se ha enviado ninguna comunicación ni tocado producción.
- Siguiente paso seguro: iniciar con lectura de Customers/Requests y apertura del perfil de un registro QA ya existente. Para probar escritura, reutilizar un registro QA identificable y reversible o pedir autorización específica antes de crear una solicitud que active Gemini.


### Validación manual de idioma del contenido de solicitudes (21-12-2026)

- En la vista previa de AUTONOMIQ-TEST, el usuario confirmó que puede abrir el perfil de un cliente desde Customers.
- El usuario confirmó que, con la interfaz configurada en español, el texto original de una solicitud escrita en inglés permanece en inglés.
- El usuario también confirmó que esa solicitud muestra el resumen de IA y la respuesta sugerida en inglés mientras la interfaz continúa en español.
- Resultado observado: la separación entre idioma de interfaz y contenido de una solicitud se comporta correctamente en el caso comprobado. La IA produjo/mostró el contenido en el idioma del cliente en ese ejemplo.
- Alcance: comprobación manual de un caso existente en la vista previa; no demuestra todavía comportamiento para todos los idiomas, solicitudes nuevas, detección de idiomas mixtos ni todos los componentes de la aplicación.
- No se crearon ni editaron registros, no se invocó IA durante esta comprobación, no se enviaron comunicaciones, no se aplicaron cambios en Supabase y no se tocó producción.
- Siguiente paso: continuar la prueba de lectura de Requests (listado y apertura de detalle) con registros QA existentes, sin crear, editar ni eliminar datos. Después, revisar cobertura automatizada de i18n/contenido antes de cerrar por completo el bloque de internacionalización.


### Revisión de apertura del detalle de Requests (21-12-2026)

- El usuario comprobó que hacer clic en el cliente o servicio de una fila de Requests no abre ninguna vista. Se inspeccionó index.html en la rama feature/auth-recovery-test.
- Hallazgo confirmado en código: la tabla #leads construida por loadLeads() crea filas y celdas de texto, pero no asigna un evento de clic ni una acción de apertura de detalle a la fila o a las celdas. Por tanto, no existe actualmente una navegación implementada desde el listado al detalle de una solicitud.
- La columna de estado sí contiene un selector que actualiza el estado en Supabase al cambiarlo; los botones de análisis ejecutan la Edge Function autonomiq-ai. No deben usarse como sustituto de la apertura de detalle durante las pruebas de lectura.
- El usuario no modificó solicitudes ni invocó IA durante esta comprobación.
- Mejora pendiente: diseñar e implementar una vista/panel de detalle de solicitud que muestre, como mínimo, descripción original, cliente, servicio, estado, prioridad, resumen IA y respuesta sugerida. Debe conservar el aislamiento por company_id, escapar el contenido mostrado y no disparar análisis ni comunicaciones al abrir.
- Siguiente paso: revisar el resto de la lógica de Requests y los tests existentes para diseñar la implementación mínima y sus pruebas, antes de modificar código. Mantener el cambio en feature/auth-recovery-test y la preview TEST; no fusionar ni desplegar a producción.


### Implementación inicial de detalle de Requests (21-12-2026)

- En la rama aislada `feature/auth-recovery-test` se implementó un panel de lectura de detalle para cada solicitud del listado Requests, con botón `View details` / traducciones en ES, EN, FR, IT y DE.
- El panel recupera la solicitud mediante consulta a `service_requests` filtrada por `id` y `company_id`; después recupera el contacto relacionado desde `customers`, también filtrado por `id` y `company_id`.
- Campos mostrados: descripción original, cliente, email, teléfono, servicio, estado, prioridad, resumen IA y respuesta sugerida.
- El contenido de la base de datos se asigna con `textContent`; no se interpreta como HTML. Abrir/cerrar el panel no invoca Gemini, no actualiza estados, no edita respuestas ni envía comunicaciones.
- Archivos modificados: `index.html` (panel, consultas de lectura, acción de apertura y traducciones) y `tests/ai-manager.spec.cjs` (mock de consultas de detalle y prueba de apertura, datos del cliente, ausencia de invocaciones IA/actualizaciones adicionales y renderizado literal de contenido HTML-like).
- Commits de implementación y test: `29d08b345c651f81d97b8c420bbc4009d000b096`, `d39fe71d4025d3d859173b345cc3367fb1bc49ad`, `bb677c2c5fc23654f9979be9e95a929df332f673`, `e2af2d733d0de5dbf28880b19e48e6e9d9a38770`.
- CI asociado al último commit: run #184, ID `50786835047`; al registrar esta nota el job `static-checks` estaba en cola y `deployed-test-smoke` estaba omitido deliberadamente por la condición de la rama. Resultado de pruebas aún pendiente; no declarar validado hasta consultar el resultado final.
- No se ha publicado el cambio en `Autonomiq-preview`, no se ha fusionado la rama, no se han aplicado migraciones ni desplegado funciones, no se han modificado datos reales de Supabase y no se ha tocado producción.
- Próximo paso: revisar el resultado final de CI #184. Si pasa, decidir si copiar la versión validada a la preview aislada para que el usuario compruebe visualmente la ficha con datos QA; mantener la rama sin fusionar y producción intacta.


### Resultado de primera prueba de navegador y corrección del mock (21-12-2026)

- CI #184 (`50786835047`) ejecutó las comprobaciones estáticas correctamente, pero falló en el test Playwright de AI Manager/detalle: la descripción no llegaba al panel porque el mock de `maybeSingle` usaba una arrow function y no conservaba el contexto de la consulta (`this.filters`).
- Resultado: 11 pruebas pasaron y 1 falló. El fallo se localizó en el mock de prueba, no se ha demostrado un fallo de la consulta real ni se ha probado aún contra Supabase.
- Corrección aplicada en `tests/ai-manager.spec.cjs`: `maybeSingle` ahora es una función normal para conservar `this` de la consulta.
- Commit de corrección: `22094db4a91db07623066f4b1fc90e1b467b0528`.
- CI #185 (`50786993381`) está ejecutándose; comprobaciones estáticas y contratos previos completados correctamente, instalación de Chromium en curso en la última consulta. Playwright aún no ha emitido resultado.
- No se ha actualizado la vista previa ni se han realizado operaciones en Supabase/producción.
- Siguiente paso: esperar resultado de CI #185. Si pasa, publicar solo en el repo separado `Autonomiq-preview` para prueba visual del usuario; si falla, corregir según logs y repetir.


### Validación Playwright y publicación en preview TEST (21-12-2026)

- CI #185 (`50786993381`) finalizó con éxito: todas las etapas de `static-checks`, incluida la ejecución Playwright de navegador y el test integrado de AI Manager, terminaron en `success`. `deployed-test-smoke` quedó omitido por la condición configurada para esta rama.
- La corrección del mock de `maybeSingle` permitió recuperar los datos de solicitud y cliente durante la prueba. El test también verifica que el contenido HTML-like se presenta como texto literal, sin crear elementos HTML, y que abrir el detalle no incrementa invocaciones IA ni actualizaciones adicionales.
- Se publicó el `index.html` probado desde `feature/auth-recovery-test` en el repositorio separado `ikerato/Autonomiq-preview`, rama `main`. Commit preview: `6b7c8a536ed3d7a31150826770dba53df4655585`.
- Se comprobó que tanto el código origen como el preview apuntan al proyecto Supabase AUTONOMIQ-TEST (`agizfwkfguahrkjxedrc`), no a producción.
- La publicación de código en el repositorio preview está confirmada; el último registro consultado de Pages aún mostraba el despliegue anterior, por lo que queda pendiente confirmar que GitHub Pages haya terminado de publicar el commit nuevo y que el usuario compruebe visualmente la ficha.
- No se ha fusionado la rama feature, no se ha modificado el repositorio principal `main`, no se han aplicado migraciones ni desplegado Edge Functions, no se han enviado comunicaciones ni se ha tocado producción.
- Siguiente paso: comprobar la publicación efectiva de Pages y pedir al usuario que entre en la preview, abra Requests y pulse `Ver detalles` en una solicitud QA.


### Ajuste visual del panel de detalle de Requests (21-12-2026)

- Tras la comprobación visual del usuario, se confirmó que la ficha abría y recuperaba los datos, pero la presentación del elemento `dl` conservaba el margen/indentación predeterminados del navegador y no organizaba bien etiquetas y valores.
- Se mejoró el CSS de `#requestDetailPanel` y `#requestDetailFields`: cuadrícula de dos columnas en escritorio, etiquetas diferenciadas, valores alineados, separadores discretos, ajuste de texto largo y disposición vertical en móvil.
- Commit de código en `feature/auth-recovery-test`: `1b6be588f602f6a382a70b5c80d08fb225e6f06c`.
- Publicado el mismo `index.html` en `ikerato/Autonomiq-preview` rama `main`, commit `082a776eea229b29a5825cf9029c80436afc8dc6`. La actualización de Pages está pendiente de aparecer como nuevo run/propagarse.
- Es un cambio exclusivamente visual; no altera consultas, permisos, datos ni llamadas IA. No se modificó Supabase ni producción.
- Pendiente: comprobar visualmente la nueva distribución en preview. No marcar el diseño como validado hasta recibir confirmación del usuario.


### Corrección adicional de breakpoint responsive del detalle (21-12-2026)

- La captura posterior del usuario mostró que la ficha seguía en disposición vertical. Al revisar el CSS se confirmó que la regla responsive de una columna se activaba en viewports de hasta 600 px; el navegador/zoom del usuario estaba entrando en ese breakpoint.
- Se redujo el breakpoint específico del panel de detalle a 480 px para mantener las dos columnas en pantallas más amplias y conservar la disposición vertical en móviles estrechos.
- Commit código rama feature: `283c9639434608a415641598b260a585c621efb1`.
- Publicado en preview independiente `ikerato/Autonomiq-preview` rama `main`, commit `8d24040007dc3ca41d1d215e55aeb39a6cbd3b70`.
- Pendiente de nueva comprobación visual por el usuario. La regla anterior no resolvió el caso mostrado; no declarar validado el aspecto hasta recibir nueva captura/confirmación.


### Confirmación visual del detalle de Requests (21-12-2026)

- El usuario confirma que, tras reducir el breakpoint responsive específico a 480 px y actualizar la preview, la presentación del panel de detalle ahora está mejor.
- Se considera resuelto el problema visual inicial a nivel de comprobación del usuario, aunque no se afirma una validación exhaustiva en todos los tamaños de pantalla.
- La ficha de detalle sigue siendo de solo lectura: no invoca Gemini, no cambia estados ni envía comunicaciones al abrirse.
- Siguiente paso: continuar la verificación funcional de Requests desde la preview TEST, sin repetir las comprobaciones ya realizadas y evitando acciones que cambien datos o consuman cuota IA.


### Cobertura automatizada de búsqueda y filtros de Requests (21-12-2026)

- Se revisó `loadLeads()`: búsqueda por nombre de cliente, servicio, resumen IA y respuesta sugerida; filtros por estado, prioridad y servicio. Las cuatro operaciones son de lectura y filtran los registros en memoria tras recuperar solicitudes de la empresa actual.
- Se añadió cobertura Playwright en `tests/ai-manager.spec.cjs` para búsqueda por cliente y filtros de estado, prioridad y servicio. La prueba verifica además que estas interacciones no invocan la Edge Function de IA ni generan escrituras adicionales.
- Commit de test: `696864dbd50ddf87f0f5406ee91338daed7755aa`.
- No se modificó el código de producto ni se interactuó con datos reales de Supabase; la prueba usa el mock local del cliente Supabase.
- No apareció una ejecución nueva de GitHub Actions asociada al commit en la consulta de runs/commit. Por tanto, la nueva cobertura está añadida pero todavía no validada por CI; no afirmar que pasó hasta obtener un run exitoso.
- Las acciones de cambio de estado, edición de respuesta y recordatorio de espera modifican `service_requests`; Analyze again invoca `autonomiq-ai`. No se probaron en la instancia real.
- Siguiente paso: obtener ejecución de CI para la nueva prueba. Si pasa, publicar el test/código de producto validado en preview solo si hubo cambios de producto; después realizar comprobación manual de filtros con los registros QA existentes, sin pulsar acciones de escritura o IA.


### CI #186: búsqueda y filtros de Requests superados (21-12-2026)
- Ejecución GitHub Actions `50788159647`, commit `696864dbd50ddf87f0f5406ee91338daed7755aa`: `static-checks` completado con `success`.
- Pasaron tests de seguridad Edge Functions, contrato de privilegios Resend, tipado, estructura HTML, sintaxis JS, puntos de integración AI Manager, instalación Chromium, servidor local y validación Playwright de navegador.
- La nueva prueba cubre búsqueda por cliente y filtros de estado, prioridad y servicio; verifica que no se producen invocaciones IA ni escrituras adicionales.- `deployed-test-smoke` quedó `skipped` intencionadamente en esta rama; no se ejecutó prueba contra Supabase desplegado.
- No se modificaron datos de Supabase ni el frontend de producto en este bloque; solo se añadieron tests y documentación.
- Siguiente paso: revisar las acciones de Requests que escriben datos (cambio de estado, edición de respuesta y Waiting for customer) mediante pruebas Playwright con mocks, sin modificar registros reales. `Analyze again` seguirá excluido de las pruebas manuales porque invoca Gemini y puede consumir cuota.
### Confirmación manual de búsqueda y filtros de Requests (21-12-2026)

- El usuario confirma que ha probado en la vista previa la búsqueda y los filtros de Requests y que funcionan correctamente.
- Con esta confirmación queda cerrada la comprobación manual de la búsqueda y los filtros por estado, prioridad y servicio, junto con la cobertura automatizada ya superada en CI #186.- Alcance: confirmación manual del usuario en la preview conectada a AUTONOMIQ-TEST. No implica que se hayan probado las acciones que escriben en Supabase ni el análisis IA.
- No se han cambiado estados, editado respuestas, activado recordatorios, ejecutado `Analyze again`, enviado comunicaciones ni tocado producción durante esta comprobación.
- Siguiente paso: revisar las acciones de Requests que escriben datos (cambio de estado, edición de respuesta y Waiting for customer) mediante pruebas Playwright con mocks, sin modificar registros reales. `Analyze again` seguirá excluido de las pruebas manuales porque invoca Gemini y puede consumir cuota.

### Cobertura automatizada de acciones de escritura en Requests (21-12-2026)

- Se amplió `tests/ai-manager.spec.cjs` para probar con un mock local de Supabase tres acciones de Requests: cambio de estado, edición de `ai_reply` mediante el diálogo del navegador y activación de `waiting_for_customer`.- Las aserciones verifican el contenido de cada actualización, el identificador de solicitud, el filtro `company_id` y la actualización del estado en memoria. También verifican que estas acciones no invocan la Edge Function de Gemini.
- Commit: `287b635f0c5f0bd86dfb5958f0e806373ff5e72a`.
- CI run #189, ID `50788960814`: `success`. Job `static-checks` completado, incluidas instalación de Chromium y ejecución de validación Playwright/navegador; `deployed-test-smoke` quedó `skipped` deliberadamente porque esta rama no ejecuta pruebas live. Las nuevas pruebas simuladas quedan superadas.
- No se modificó `index.html`, no se modificaron datos de AUTONOMIQ-TEST ni producción, no se envió ninguna comunicación y no se invocó Gemini.- Siguiente paso: consultar el resultado de CI #189. Si falla, corregir según el log y repetir; si pasa, registrar el resultado y cerrar esta comprobación simulada antes de preparar la validación segura de Resend en AUTONOMIQ-TEST.


- Cierre de bloque: CI #189 finalizó correctamente. Las tres acciones de escritura de Requests quedan cubiertas por pruebas Playwright con mocks, sin escrituras reales ni llamadas a Gemini.


### Inicio de revisión de seguridad de Resend (21-12-2026)

- Confirmado CI #189: run `50788960814`, conclusión `success`; `static-checks` y la ejecución Playwright de navegador completadas correctamente. `deployed-test-smoke` quedó `skipped`; no se ha probado contra Supabase desplegado.
- Revisados `supabase/migrations/202612210001_email_outbox.sql`, `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/resend.ts`, sus tests y el baseline TEST.
- La migración referencia correctamente la clave única compuesta `customers(id, company_id)` y la FK compuesta de `service_requests` existente en el baseline TEST. La tabla `email_outbox` activa RLS, permite a usuarios autenticados solo SELECT/INSERT con política de propietario y reserva las transiciones de estado a RPCs; `finalize_email_send` está concedida solo a `service_role`.
- La Edge Function autentica la sesión con `auth.getUser()`; el destinatario se obtiene del cliente vinculado, no del body; el claim es atómico y usa clave de idempotencia; los errores del proveedor no filtran el cuerpo de respuesta. Los tests unitarios del helper Resend cubren configuración ausente, payload inválido, idempotencia, rate limit, errores de red y respuestas malformadas.
- Pendientes de resolver antes de cualquier envío real: (1) no se ha comprobado una señal explícita de consentimiento/preferencia o base de contacto para el cliente; el claim debe impedir envíos cuando no exista autorización aplicable, según el uso transaccional/comercial previsto; (2) no se ha comprobado configuración de `APP_ALLOWED_ORIGINS` para la preview; el valor por defecto solo permite localhost; (3) la ruta de envío aún no se ha probado ni debe activarse hasta validar migración/RPC y la configuración TEST; (4) falta verificar la integración de interfaz y el flujo de aprobación explícita por el usuario antes del envío.
- No se aplicó la migración, no se desplegó `autonomiq-email`, no se configuraron secretos, no se envió ningún correo y no se tocó producción.
- Siguiente paso: completar revisión de consentimiento, aprobación y CORS; añadir tests de contrato para los casos negativos y comprobar que la UI solo crea borradores/requiere aprobación explícita. Después preparar una aplicación manual de la migración únicamente en AUTONOMIQ-TEST y una prueba de borrador sin envío. No pedir ni copiar claves secretas en el chat.


### Refuerzo preventivo de Resend: CORS, aprobación y alcance de comunicación (21-12-2026)

- En `supabase/functions/_shared/security.ts` se añadió `parseRequiredAllowedOrigins`, que no hereda el fallback localhost. La Edge Function `autonomiq-email` ahora exige la lista explícita `APP_ALLOWED_ORIGINS` para conceder CORS; el origen de GitHub Pages es `https://ikerato.github.io` (sin ruta).
- Se cambió la acción de entrega de `send` a `approve_and_send` para hacer explícito que la llamada autoriza el envío. El endpoint sigue exigiendo sesión autenticada y el RPC registra `approved_by/approved_at`. La interfaz todavía no está conectada a esta acción; antes de habilitar envíos deberá mostrar destinatario, asunto y contenido y pedir confirmación explícita.
- Se limitó el alcance de la outbox mediante `purpose = 'service_request_reply'`, fijado por el servidor y restringido también en la RPC SQL. La integración no admite campañas ni marketing. Esto reduce el alcance a respuestas a solicitudes entrantes; no constituye por sí solo una determinación jurídica de la base legal, que deberá revisarse antes de activar envíos.
- Añadido test Deno para configuración CORS de email sin fallback y origen exacto. Actualizado el contrato de CI para exigir el scope de respuesta a solicitud, el origen CORS explícito y la acción `approve_and_send`.
- Archivos modificados: `supabase/functions/_shared/security.ts`, `supabase/functions/_shared/security_test.ts`, `supabase/functions/autonomiq-email/index.ts`, `supabase/migrations/202612210001_email_outbox.sql`, `.github/workflows/autonomiq-checks.yml`.
- Commits: `675d195ce17e91431e6feca9531c0611a4c96bb1`, `5dab1a9b29b9312ce15fc0609b236416794b4c9e`, `d5bbcf64302a46ec418781c9cb6d1a6c7cc02e00`, `f67ed95eac56d61b1f326c178c47608161587a4b`, `645ddf19e2e1a17be48f0da4dfe61ffc1ef4eba3`, `df450c9cc6e81cf410877e7319b24fc2bcc81cd9`.
- CI #194, run `50789530302`, commit `645ddf19e2e1a17be48f0da4dfe61ffc1ef4eba3`: en cola en la última consulta. Los runs #190–#193 se dispararon por commits intermedios; usar el run #194 para verificar el conjunto final.
- No se aplicó migración, no se desplegó Edge Function, no se configuró ningún secreto, no se creó borrador real ni se envió correo. Producción no fue tocada.
- Siguiente paso: comprobar CI #194. Si pasa, hacer una revisión SQL adicional (incluida la seguridad del RPC y sus privilegios), preparar instrucciones de aplicación manual exclusivamente en AUTONOMIQ-TEST y comprobar la creación de borradores sin llamar al proveedor. No habilitar envío real todavía.


- Incidencia CI #194: el test CORS falló porque la aserción esperaba por error una URL con ruta, mientras que el navegador envía el origen únicamente como esquema + host. Los logs identificaron el error exacto (`preview origin mismatch`); 19 tests pasaron y 1 falló.
- Corrección aplicada en `supabase/functions/_shared/security_test.ts`: ahora la aserción compara con el origen real `https://ikerato.github.io`. Commit `e0e1d37e9227af52ce5ceb022f6844f8dba54f9f`.
- CI #196, run `50789629299`, corresponde al commit corregido y estaba en ejecución en la última consulta. No declarar el bloque validado hasta su conclusión.


### CI #196 y segunda revisión SQL de Resend (21-12-2026)

- CI #196, run `50789629299`, commit `e0e1d37e9227af52ce5ceb022f6844f8dba54f9f`: `success`. Pasaron tests Deno de seguridad/Resend/Gemini, contrato SQL de privilegios y alcance, type-check de Edge Function, comprobaciones HTML/JS y Playwright de navegador. `deployed-test-smoke` quedó `skipped`; no se ejecutó contra Supabase desplegado.
- Revisión SQL adicional: `approve_and_claim_email(uuid)` es `SECURITY DEFINER`, exige `auth.uid()`, cambia atómicamente solo filas `draft`, comprueba que la empresa pertenece al usuario autenticado, valida email vinculado y limita a tres intentos. El destinatario se obtiene de `customers`, no de parámetros del navegador.
- `finalize_email_send` exige actor, outcome permitido y provider ID para `sent`; actualiza solo registros `sending` cuyo aprobador/propietario coincide con el actor. Su ejecución se revoca a `public/anon/authenticated` y se concede a `service_role`.
- La política de inserción de borradores exige empresa propietaria, solicitud y cliente enlazados, creador autenticado y estado inicial `draft`; los usuarios autenticados no tienen permiso directo de UPDATE/DELETE en la outbox. RLS está habilitada.
- Riesgo residual/decisión: la aprobación queda registrada en el momento de llamar a `approve_and_send`; por tanto, la interfaz futura debe mostrar destinatario, asunto y cuerpo exactos y pedir confirmación antes de invocar esa acción. No existe aún esa interfaz ni se ha activado el endpoint en Supabase.
- El alcance se limita a respuesta a una solicitud iniciada por el cliente (`service_request_reply`); no se permitirá marketing/campañas en esta integración. La empresa debe mantener el contenido estrictamente relacionado con la solicitud y respetar las preferencias/oposiciones del contacto. No se ha añadido una tabla/flag genérico de consentimiento porque no debe confundirse la respuesta solicitada con consentimiento de marketing.
- No se ha aplicado migración, desplegado Edge Function, configurado secretos, creado borrador en Supabase, contactado Resend ni enviado correo. Producción sigue intacta.
- Siguiente paso seguro: preparar una guía para que el usuario aplique manualmente la migración solo en AUTONOMIQ-TEST; después desplegar únicamente en TEST y probar `action=draft` con un registro QA existente. No ejecutar `approve_and_send`, no configurar Resend ni enviar correo sin autorización explícita posterior.

### Aplicación y verificación de migración Resend en AUTONOMIQ-TEST (21-12-2026)

- El usuario ejecutó manualmente el contenido completo de `supabase/migrations/202612210001_email_outbox.sql` desde el SQL Editor del proyecto AUTONOMIQ-TEST.
- Supabase devolvió `Success. No rows returned`.
- Verificación posterior de catálogo mediante `to_regclass('public.email_outbox')`, `to_regprocedure('public.approve_and_claim_email(uuid)')` y `to_regprocedure('public.finalize_email_send(uuid,uuid,text,text,text)')`: los tres objetos aparecen presentes con las firmas esperadas.
- Esta es una verificación real de existencia de tabla y funciones en AUTONOMIQ-TEST; no prueba todavía RLS mediante sesiones de usuario, comportamiento de las RPC, ni el envío de correo.
- No se desplegó `autonomiq-email`, no se configuraron secretos ni `APP_ALLOWED_ORIGINS`, no se creó ningún borrador real, no se llamó a Resend, no se envió correo y no se tocó producción.
- Rama documental: `feature/auth-recovery-test`. No se ha hecho merge ni despliegue.
- Siguiente paso: verificar permisos efectivos/RLS y desplegar la Edge Function únicamente en AUTONOMIQ-TEST cuando el procedimiento y las credenciales de TEST estén preparados; después probar solo `action=draft` con un registro QA. Mantener bloqueado `approve_and_send` y cualquier envío real hasta disponer de una pantalla de revisión y autorización explícita.

### Verificación de permisos y políticas RLS de Resend en AUTONOMIQ-TEST (21-12-2026)

- Consulta de `information_schema.role_table_grants` y `information_schema.routine_privileges`: `authenticated` dispone únicamente de SELECT/INSERT en `email_outbox` y EXECUTE en `approve_and_claim_email`; no dispone de UPDATE/DELETE ni EXECUTE en `finalize_email_send`. `service_role` dispone de EXECUTE en `finalize_email_send` y privilegios de tabla necesarios para la función de servidor.
- Consulta de `pg_proc`: ambas RPC tienen `SECURITY DEFINER=true` y `search_path=public`.
- Consulta de `pg_policies`: existen exactamente las políticas esperadas para `authenticated`: INSERT con comprobación de borrador no aprobado, creador autenticado y relación de propiedad empresa/solicitud/cliente; SELECT limitado a empresas cuyo `owner_id=auth.uid()`.
- Estas verificaciones de catálogo confirman la configuración declarada de grants, funciones y RLS en AUTONOMIQ-TEST. No sustituyen todavía una prueba de comportamiento con sesiones reales de distintos usuarios.
- No se ha desplegado la Edge Function, configurado Resend ni secretos, creado borradores reales ni enviado correos. Producción no se ha tocado.
- Siguiente paso: revisar el código y los requisitos de despliegue de `autonomiq-email` en la rama `feature/auth-recovery-test`; preparar despliegue únicamente en AUTONOMIQ-TEST y probar la acción `draft`, sin habilitar `approve_and_send`.

### Configuración CORS de autonomiq-email en AUTONOMIQ-TEST (21-12-2026)

- El usuario confirma que ha añadido el secreto personalizado `APP_ALLOWED_ORIGINS` con valor `https://ikerato.github.io` en Edge Functions → Secrets del proyecto AUTONOMIQ-TEST.
- Pendiente de comprobación visual de que el nombre aparece guardado; no se ha compartido ni solicitado ningún valor sensible.
- No se han añadido `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`.
- La función sigue con el despliegue existente (aprox. 10 horas de antigüedad según la pantalla Overview); no se ha pulsado Deploy updates.
- No se ha invocado la función ni enviado correo.
- Antes de desplegar: confirmar APP_ALLOWED_ORIGINS visible, revisar configuración de verificación JWT (actualmente ON en pantalla) y compatibilidad del código con secretos legacy disponibles. El código de la rama usa SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY, ambos visibles como secretos predeterminados deprecated en Supabase; no asumir que es seguro migrar sin validar.


### Despliegue inicial de autonomiq-email en AUTONOMIQ-TEST (21-12-2026)

- El usuario confirmó que pulsó **Deploy updates** desde Edge Functions → `autonomiq-email` en el proyecto cuyo nombre es `AUTONOMIQ-TEST` y cuyo Project ID verificado en Project Settings → General es `agizfwkfguahrkjxedrc`.
- Antes del despliegue se compararon los tres archivos del editor de Supabase con la rama `feature/auth-recovery-test` del repositorio `ikerato/Autonomiq`: `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/security.ts` y `supabase/functions/_shared/resend.ts`. Se comprobó que el contenido mostrado por el usuario coincidía con GitHub; `security.ts` se completó con `parseRequiredAllowedOrigins` para coincidir con la versión de la rama.
- Tras pulsar Deploy updates, la pantalla Overview mostró el despliegue reciente (aprox. 4 minutos), **0 invocaciones desde el último despliegue y 0 errores**. La pantalla Logs no mostró resultados.
- Interpretación: el Dashboard indica que el despliegue se realizó y no reporta errores de invocación; como no hubo invocaciones, la ejecución funcional de la nueva versión sigue sin probarse. No afirmar todavía que la función funciona de extremo a extremo.
- No se añadieron `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; no se ejecutó Test, no se invocó la función, no se creó borrador, no se llamó a Resend ni se envió correo. No se modificó producción.
- Riesgo/precaución: la cabecera de Supabase mostró la etiqueta `PRODUCTION` junto a la rama `main`, aunque el Project ID coincide con AUTONOMIQ-TEST. El ID del proyecto es la referencia de entorno confirmada; no confundir esa etiqueta de rama con el entorno de producción real.
- Siguiente paso: verificar la configuración efectiva de la función y preparar una prueba autenticada exclusivamente de `action=draft` con un registro QA, sin ejecutar `approve_and_send`. Antes de ello, confirmar que la UI no puede activar envíos y mantener las claves de Resend ausentes. No ejecutar pruebas que puedan enviar correos.


### Revisión de secretos de autonomiq-email tras el despliegue (21-12-2026)

- Captura de Supabase → Edge Functions → Secrets en AUTONOMIQ-TEST: en Custom secrets aparecen `GEMINI_API_KEY` y `APP_ALLOWED_ORIGINS`; no aparecen `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`.
- No se añadieron ni modificaron secretos. Por tanto, el proveedor Resend sigue sin estar configurado y no se han habilitado envíos reales.
- La captura no muestra completa la sección Default secrets; no se ha inspeccionado ni modificado su contenido en esta revisión.
- JWT legacy permanece activado en Settings de `autonomiq-email`; no se cambió la configuración.
- Próximo paso seguro: localizar en AUTONOMIQ-TEST una solicitud QA vinculada a un cliente con email válido y preparar una invocación autenticada de `action=draft` solamente. No ejecutar `approve_and_send`, no configurar claves de Resend y no enviar mensajes.

### Diagnóstico de fallo al crear borrador Resend (21-12-2026)

- En AUTONOMIQ-TEST, la invocación autenticada de `autonomiq-email` con `action=draft` llegó a la función, pero respondió HTTP 500. El log de Edge Function mostró PostgreSQL `42501` (`insufficient_privilege`) al insertar en `email_outbox`.
- Consultas de solo lectura confirmaron que la solicitud QA existe, que cliente y solicitud comparten `company_id`, que el cliente tiene email, que el propietario de la empresa existe y que su UID coincide con el usuario `ikeracero5@gmail.com` en AUTONOMIQ-TEST.
- Se revisaron los grants de lectura en `companies`, `customers` y `service_requests`, así como las políticas RLS de esas tablas y `email_outbox`. No se ha desactivado RLS ni cambiado ningún permiso. La causa exacta sigue sin identificarse porque el log original solo registraba el código SQL.
- Se añadió en la rama `feature/auth-recovery-test` un diagnóstico interno más detallado para el error de inserción (código, mensaje, detalles y hint de PostgreSQL). Estos datos se escriben solo en los logs de la Edge Function; la respuesta HTTP al cliente sigue siendo genérica y no expone detalles de la base de datos.
- Commit de instrumentación: `7f7a5c08c4e4f0080902def72ad25be54880b260`.
- Estado: cambio preparado en GitHub; todavía no está desplegado en AUTONOMIQ-TEST ni probado. No repetir la petición hasta sincronizar/desplegar esta versión en TEST.
- No se modificaron tablas, políticas, grants, datos, secretos ni producción. No se configuró Resend, no se ejecutó `approve_and_send` y no se envió ningún correo.
- Siguiente paso: actualizar únicamente el archivo `index.ts` de `autonomiq-email` en Supabase AUTONOMIQ-TEST con la versión de esta rama, desplegar TEST y repetir una sola vez `action=draft`; inspeccionar el mensaje SQL detallado en los logs para aplicar una corrección mínima.


### Corrección de esquema y prueba funcional de borrador Resend en AUTONOMIQ-TEST (2026-12-22)

- Diagnóstico confirmado: la tabla preexistente `public.email_outbox` no contenía la columna `purpose`, aunque la migración `202612210001_email_outbox.sql` la declara dentro de `CREATE TABLE IF NOT EXISTS`. Al existir ya la tabla, esa instrucción no añadió la columna.
- Corrección aplicada manualmente por el usuario en el SQL Editor de AUTONOMIQ-TEST: `ALTER TABLE public.email_outbox ADD COLUMN purpose text NOT NULL DEFAULT 'service_request_reply' CHECK (purpose = 'service_request_reply')`, seguido de la notificación de recarga del schema de PostgREST.
- Verificación de solo lectura posterior: `information_schema.columns` devuelve `purpose | text | NO | 'service_request_reply'::text`. La columna existe, es NOT NULL y tiene el default esperado.
- Prueba funcional posterior de `autonomiq-email` en AUTONOMIQ-TEST, acción `draft`, usando la solicitud QA existente `82c4f118-980a-460e-9683-fdd94b2813bd`: respuesta `success: true`; borrador creado con ID `f11ba943-91c4-4f2e-b639-a90a9251ef10`, estado `draft`, fecha `2026-12-22T11:11:39.828363+00:00`.
- Resultado: queda validada la creación autenticada de borradores contra la base de datos TEST tras corregir la columna ausente. La prueba no ejecutó `approve_and_send`, no llamó al proveedor Resend y no envió ningún correo.
- No se añadieron `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; Resend no está configurado para envío externo. No se modificaron políticas RLS ni grants en esta corrección. No se tocó producción, no se hizo merge y no se desplegó a producción.
- Rama documental: `feature/auth-recovery-test`. Esta actualización registra la evidencia comunicada por el usuario; no implica que CI se haya ejecutado de nuevo.
- Pendiente antes de habilitar envíos: integrar una UI de revisión que muestre destinatario, asunto y contenido exactos y requiera confirmación explícita; completar revisión de consentimiento/base jurídica y preferencias del contacto; validar CORS y comportamiento de las RPC con sesiones reales; añadir/ejecutar pruebas específicas de aprobación, límites, errores, reintentos e idempotencia. Mantener bloqueado `approve_and_send` hasta superar esos controles y recibir autorización expresa.
- Siguiente paso seguro: revisar la integración de borradores en la interfaz y diseñar el flujo de revisión/aprobación sin habilitar todavía el envío real. No configurar secretos de Resend ni enviar correos.


### Integración inicial de borradores de correo en Requests (2026-12-22)

- En la rama `feature/auth-recovery-test` se añadió en el detalle de Requests una sección para preparar un correo: destinatario del cliente (solo lectura), asunto editable y contenido editable basado inicialmente en `ai_reply`.
- El botón ejecuta exclusivamente `supabase.functions.invoke('autonomiq-email', { body: { action: 'draft', request_id, subject, text } })`. No se añadió ninguna llamada a `approve_and_send` ni una acción de envío.
- Antes de crear un borrador, la interfaz consulta `email_outbox` por `service_request_id`, `company_id` y estado `draft`; si encuentra uno, carga asunto y texto y deshabilita la creación de otro. Se añade una protección de estado para evitar doble clic durante la petición.
- Se añadieron las claves de interfaz para inglés, español, francés, italiano y alemán.
- Archivos modificados:
  - `index.html`: sección de preparación, consulta de borrador existente, guardado de borrador y traducciones.
  - `tests/ai-manager.spec.cjs`: mock de `supabase.functions.invoke` y prueba de que el botón envía la acción `draft` con los campos esperados y no habilita una segunda pulsación tras éxito.
- Commits: `2e50469` (interfaz) y `2d45756` (prueba).
- CI asociado al commit `2d457561881a3fe1784fd298b67aa2812045a15d`, run `51043964116`: las comprobaciones de type-check de Edge Function, estructura HTML, sintaxis JS y puntos de integración AI Manager aparecen completadas con éxito. La instalación de Chromium seguía en curso en la última consulta; la ejecución Playwright aún no había comenzado y el run no tenía conclusión final. Por tanto, las pruebas de navegador NO están confirmadas como superadas.
- El smoke test desplegado quedó omitido (skipped); no se ha realizado validación desplegada adicional.
- No se ha desplegado el frontend, no se ha fusionado la rama, no se han añadido secretos de Resend, no se ha enviado correo y no se ha tocado producción.
- Limitación pendiente: el control de borrador existente depende de que la política SELECT RLS permita al usuario consultar la fila. Si la consulta falla, la UI informa de error pero permite continuar; la protección de duplicados no es una garantía transaccional ante concurrencia entre pestañas/dispositivos. Debe validarse con sesiones reales y reforzarse con idempotencia/constraint si procede tras inspeccionar el esquema.
- Siguiente paso: obtener conclusión final del CI y revisar/corregir cualquier fallo Playwright. Después validar en entorno local/TEST la consulta de borrador existente y el flujo visual, manteniendo el envío real bloqueado. No configurar `RESEND_API_KEY` ni `RESEND_FROM_EMAIL` hasta que exista una aprobación explícita segura y el usuario lo autorice.


### Resultado final CI de integración de borradores (2026-12-22)

- El workflow GitHub Actions run `51043964116` terminó con `status=completed`, `conclusion=success` (actualizado a las 11:22:49 UTC).
- Job `static-checks`: completado con éxito, sin pasos fallidos.
- Chromium se instaló correctamente; el servidor local de pruebas arrancó correctamente; `Run browser validation and AI Manager tests` terminó con éxito; la carga de captura AI Manager también terminó con éxito.
- Job `deployed-test-smoke`: `skipped` intencionadamente. Este CI valida el entorno local de pruebas y contratos estáticos; no demuestra el comportamiento de la interfaz desplegada contra Supabase TEST.
- Resultado: integración frontend de preparación/guardado de borradores supera el CI asociado. No se ha desplegado el frontend, no se ha fusionado la rama ni se ha tocado producción.
- Se mantiene bloqueado el envío real: no hay secretos Resend configurados, no se ejecutó `approve_and_send` y no se envió ningún correo.
- Siguiente paso seguro: revisar el estado final del código y los controles de error/duplicados de la consulta de borrador; después preparar una validación controlada en AUTONOMIQ-TEST solo si no requiere activar envío externo. Antes de cualquier envío, completar una interfaz explícita de revisión/consentimiento y obtener autorización del usuario.


### Endurecimiento de duplicados en borradores de correo (2026-12-22)

- Revisión del flujo en `index.html` detectó que un error al consultar `email_outbox` dejaba habilitado el botón de creación. También podía existir ambigüedad si el servidor guardaba un borrador pero la respuesta se perdía.
- Corrección en commit `8e245b65d112ab860f07142520ee1458de4d33ce`: el flujo falla de forma cerrada cuando no puede verificar el estado de borradores; ante error/resultado incierto de guardado, no permite reintentar desde el mismo estado y pide volver a abrir la solicitud para consultar si el borrador llegó a crearse. Se añadieron traducciones para los cinco idiomas.
- Prueba añadida en `tests/ai-manager.spec.cjs`, commit `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a`: simula un error de consulta a `email_outbox` y comprueba que el botón queda deshabilitado y se muestra el aviso correspondiente.
- CI disparado por el primer commit: run `51045016337`, asociado al SHA `8e245b65d112ab860f07142520ee1458de4d33ce`; estaba `in_progress` en la última consulta. El segundo commit de prueba puede requerir un run adicional; comprobar que el resultado cubre el SHA `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a` antes de considerar validada la prueba nueva.
- Limitación pendiente: la consulta previa y el bloqueo de UI reducen duplicados, pero no garantizan idempotencia transaccional entre sesiones/dispositivos concurrentes. Debe inspeccionarse el contrato SQL y, si hace falta, incorporar una restricción/operación idempotente en servidor con migración y pruebas específicas.
- No se ha desplegado el frontend, no se ha modificado Supabase, no se han configurado secretos Resend, no se ha ejecutado `approve_and_send` y no se ha enviado correo. Producción permanece intacta.
- Siguiente paso: comprobar CI de ambos commits y validar el flujo en entorno local/TEST sin habilitar envíos externos. Después estudiar protección de concurrencia en base de datos antes de habilitar creación multiusuario.


### CI final de endurecimiento de borradores (2026-12-22)

- Run `51045016337` para el commit `8e245b65d112ab860f07142520ee1458de4d33ce`: completado con `success`.
- Run `51045060957` para el commit `89f44fe6804fe2f7ea4af3b5471705c5e0fc811a` (incluye la prueba de fallo de lookup): completado con `success`.
- En el run del segundo commit, job `static-checks` terminó con éxito, sin pasos fallidos; sintaxis JS y `Run browser validation and AI Manager tests` aparecen en éxito.
- `deployed-test-smoke` quedó `skipped`; no se ha probado la interfaz desplegada contra Supabase TEST.
- Resultado: el comportamiento fail-closed ante error de consulta de borrador y la prueba automática correspondiente pasan CI local simulado.
- No se ha desplegado frontend, no se ha modificado Supabase, no se han configurado secretos Resend, no se ha ejecutado `approve_and_send` ni se ha enviado correo. Producción intacta.
- Próximo paso técnico: estudiar la protección de concurrencia/idempotencia en la capa SQL/Edge Function para evitar duplicados entre sesiones, y preparar una validación controlada de lectura/creación de borrador en TEST sin habilitar envío externo.


### Protección transaccional de borradores de correo — implementación en rama (2026-12-22)

- Auditoría de 202612210001_email_outbox.sql y supabase/functions/autonomiq-email/index.ts: la acción draft insertaba directamente en email_outbox; no había constraint ni operación SQL que evitara duplicados concurrentes. La consulta previa del frontend no garantizaba exclusión entre pestañas/sesiones.
- Nueva migración supabase/migrations/202612220001_atomic_email_drafts.sql: añade la RPC create_or_get_service_request_email_draft. La función requiere sesión autenticada, comprueba que la solicitud pertenece a una empresa cuyo propietario es auth.uid(), valida contenido y email asociado, y usa pg_advisory_xact_lock por ID de solicitud para serializar las peticiones concurrentes. Devuelve el borrador draft existente o crea uno; no sobrescribe el contenido de un borrador existente. Devuelve además created para distinguir creación de reutilización.
- supabase/functions/autonomiq-email/index.ts: la acción draft usa la RPC en lugar de insertar directamente. No cambia la acción approve_and_send.
- index.html: si una llamada concurrente devuelve un borrador existente, vuelve a cargar el detalle y muestra el borrador real en lugar de afirmar que los cambios locales se guardaron.
- .github/workflows/autonomiq-checks.yml: añade comprobaciones estáticas del bloqueo advisory, verificación del propietario, alcance del borrador, permiso de ejecución y uso de la RPC desde Edge Function.- Commits del bloque: cda3b53 (migración inicial), d613fc7 (Edge Function), 5874f2e (resultado created/reused), a5d7e73 (UI ante reutilización), 6975dc5 (contrato CI) y 562049b (ajuste de aserción CI).
- CI inicial run 51045746271 falló en el contrato estático porque esperaba el literal purpose en el Edge Function tras mover la inserción a SQL; no fue un fallo de ejecución SQL ni de Deno. Se corrigió la aserción para comprobar el alcance en la migración.
- CI de seguimiento run 51045963359: pendiente en la última comprobación. Job deployed-test-smoke omitido intencionadamente; comprobar el resultado final de static-checks antes de considerar validado el cambio.
- No se ha aplicado la nueva migración en Supabase, no se ha desplegado la Edge Function ni el frontend, no se han configurado secretos Resend, no se ha ejecutado approve_and_send, no se ha enviado correo, no se ha hecho merge y no se ha tocado producción.
- Siguiente paso: confirmar CI. Si pasa, revisar la migración final y preparar su aplicación manual solo en AUTONOMIQ-TEST; después desplegar la Edge Function únicamente en TEST y ejecutar una prueba autenticada de concurrencia/reutilización sin envío externo. La migración no debe aplicarse a producción.

### Actualización de validación — borradores atómicos (2026-12-22)

- Corregida la aserción de CI que buscaba la llamada RPC en una sola línea, aunque el código usa una llamada multilínea. Commit: d2e36942e08d2a249d10cbb2fc4806d80df0f8e0.- CI run 51046408757, commit d2e36942e08d2a249d10cbb2fc4806d80df0f8e0: completed/success. Job static-checks SUCCESS, incluyendo tests de seguridad Edge Functions, contrato de migración/privilegios, type-check Deno, estructura HTML, sintaxis JS, integración AI Manager y validación Playwright. Job deployed-test-smoke SKIPPED intencionadamente.
- Esto valida los contratos estáticos y tests automatizados locales; no valida todavía la migración en PostgreSQL real ni concurrencia real en Supabase.
- La migración 202612220001_atomic_email_drafts.sql y la nueva versión de autonomiq-email siguen sin desplegarse en AUTONOMIQ-TEST. No se ha tocado producción, no se ha enviado correo ni configurado Resend.
- Próximo paso: revisión final de compatibilidad de la RPC con esquema/grants actuales y preparar la ejecución manual de la migración solo en AUTONOMIQ-TEST. Después desplegar Edge Function solo en TEST y probar creación/reutilización autenticada, incluyendo llamadas concurrentes. Mantener el envío real desactivado.

### Revisión de seguridad de migración de borradores atómicos (2026-12-22)

- Revisados en GitHub, rama feature/auth-recovery-test, los archivos 202612220001_atomic_email_drafts.sql, 202612210001_email_outbox.sql y supabase/functions/autonomiq-email/index.ts.
- La RPC nueva exige auth.uid(), obtiene company_id/customer_id desde service_requests y customers, y limita la solicitud a una company cuyo owner_id coincide con el usuario autenticado. No acepta company_id ni customer_id aportados por el cliente.- El advisory transaction lock por request_id serializa la búsqueda/inserción dentro de una transacción. La RPC reutiliza el draft activo sin sobrescribirlo; si no existe, inserta uno nuevo. La Edge Function invoca la RPC con el cliente Supabase autenticado.
- Los privilegios de la función revocan PUBLIC y anon y conceden EXECUTE a authenticated. SECURITY DEFINER con search_path fijo a public. No se observa una vía directa para elegir otra empresa mediante parámetros.
- La validación de email en SQL es deliberadamente básica (presencia de @); la Edge Function también comprueba una cadena con @. No equivale a verificar entregabilidad, pero el destinatario se resuelve desde customers y no se acepta desde el body.
- Mejora menor identificada: al insertar, nullif(p_text_body, '')/nullif(p_html_body, '') no recorta espacios antes de guardar. La validación sí rechaza contenido totalmente vacío. No bloquea el despliegue, pero podría normalizarse con btrim en un ajuste posterior.
- La revisión de código no sustituye una ejecución contra PostgreSQL real. Aún no se ha aplicado esta migración en AUTONOMIQ-TEST ni probado concurrencia real. CI #209 (run 51046408757) sí pasó todos los checks estáticos/Playwright; deployed-test-smoke fue skipped.- Decisión: la migración es coherente para pasar a una validación controlada en AUTONOMIQ-TEST. Aplicarla únicamente allí, después comprobar existencia/definición/grants de la RPC. Luego desplegar la Edge Function de la misma rama en TEST y probar creación/reutilización y concurrencia sin configurar Resend ni ejecutar approve_and_send.
- Sin cambios en producción, secretos, envíos ni datos de negocio durante esta revisión.


### Aplicación de RPC atómica en AUTONOMIQ-TEST (2026-12-22)
- El usuario aplicó en SQL Editor de AUTONOMIQ-TEST la definición de public.create_or_get_service_request_email_draft desde la migración 202612220001_atomic_email_drafts.sql. Resultado comunicado: Success.
- Verificación de catálogo/privilegios ejecutada en el mismo proyecto: SECURITY DEFINER=true; function_config=["search_path=public"]; authenticated_can_execute=true; anon_can_execute=false; service_role_can_execute=false.
- Resultado: función y permisos coinciden con el diseño esperado. Esto no valida todavía su comportamiento funcional con sesión autenticada ni concurrencia real.
- Próximo paso: sincronizar y desplegar en AUTONOMIQ-TEST la versión de supabase/functions/autonomiq-email/index.ts de feature/auth-recovery-test, que invoca esta RPC. Mantener RESEND_API_KEY y RESEND_FROM_EMAIL ausentes; probar únicamente action=draft y reutilización/concurrencia. No ejecutar approve_and_send ni tocar producción.


### Sincronización de frontend de pruebas para borradores de email (2026-12-22)

- El usuario autorizó actualizar el repositorio `ikerato/Autonomiq-preview` para incorporar la UI de borradores y continuar la validación en TEST.
- Auditoría previa: `index.html` de `ikerato/Autonomiq`, rama `feature/auth-recovery-test`, contenía `emailDraftSection`, `saveEmailDraft` y traducciones/estados de borrador. El `index.html` de `ikerato/Autonomiq-preview`, rama `main`, no contenía esos elementos.
- Ambos archivos apuntaban al mismo proyecto Supabase TEST (`agizfwkfguahrkjxedrc`); no se detectó diferencia de URL/clave pública de Supabase que requiriera preservar configuración distinta.
- Se actualizó únicamente `index.html` en `ikerato/Autonomiq-preview`, rama `main`, copiando el contenido exacto del archivo de `feature/auth-recovery-test`.
- Commit creado en preview: `6230ae06966c238f19ff7a5fb195a297253fcfa4`. El nuevo blob coincide con el blob fuente `ffd8b2746b66c25c66791e9d1373104ddfd9c2a7`.
- No se modificó producción ni se hizo merge en el repositorio principal. No se configuraron secretos Resend ni se envió ningún correo.
- Estado de validación: cambio confirmado en GitHub; la propagación de GitHub Pages y la presencia funcional de la sección en el navegador aún no se han verificado.
- Siguiente paso: recargar la página de AUTONOMIQ Preview con recarga forzada; abrir de nuevo la solicitud QA `AUTONOMIQ QA Follow-up`; comprobar que aparece la sección de borrador. Después probar guardar/recuperar con sesión autenticada, únicamente acción `draft`. No usar `approve_and_send`.


### Ajuste de claridad del estado de borrador (2026-12-22)

- Tras revisar la captura de AUTONOMIQ Preview, se confirmó que la UI recupera el borrador y rellena los campos de asunto/contenido; el mensaje anterior decía erróneamente “Review it below”, aunque no existe una segunda vista previa.
- Actualizadas las traducciones de `emailDraftExists` en EN/ES/FR/IT/DE para indicar que el borrador existente ya está cargado en los campos superiores.
- Añadida una aserción Playwright en `tests/ai-manager.spec.cjs` para comprobar el nuevo texto en inglés.
- Commits: UI `a21bb84ffe627027b016b30fb2033b0f5e11aed5`; test `f304b034ddf53253064c37b8b9e6f3c1ccfc72d4`.
- No se ha observado un workflow CI asociado al commit de test mediante la consulta de runs por evento push/pull_request; por tanto, este cambio aún no se considera validado por CI.
- Los tests actuales usan un mock de Supabase para el flujo UI. No prueban la RPC PostgreSQL real ni concurrencia simultánea en AUTONOMIQ-TEST. La UI visible confirma la lectura del draft existente, pero no acredita todavía la reutilización atómica de la RPC ni la ausencia de duplicados concurrentes.
- Siguiente paso: actualizar AUTONOMIQ Preview con la corrección de texto solo después de validar el commit mediante CI; revisar/añadir una prueba de integración segura para la RPC en TEST con sesión autenticada, sin Resend ni envío.


### Corrección de prueba de borrador guardado — CI pendiente (2026-12-22)

- Auditoría del CI run `51050335616` (commit `f304b034ddf53253064c37b8b9e6f3c1ccfc72d4`): el único fallo estaba en `tests/ai-manager.spec.cjs`. La prueba guardaba correctamente el borrador y recibía el mensaje `Draft saved for review.`, pero inmediatamente esperaba el mensaje reservado para cuando se vuelve a abrir una solicitud con un borrador existente. No era un fallo de la aplicación ni de la Edge Function.
- Run anterior `51050327280` para el commit `a21bb84ffe627027b016b30fb2033b0f5e11aed5`: completed/success.
- Corregido `tests/ai-manager.spec.cjs` en commit `18034d237e152479581c710df4692fef6cde8d26`: ahora comprueba primero el mensaje de guardado, cierra y vuelve a abrir la solicitud, verifica que se recuperan asunto/contenido y comprueba entonces el mensaje de borrador existente y el bloqueo del botón.
- El workflow asociado al nuevo commit todavía no aparecía en la consulta inmediata de GitHub Actions; CI queda pendiente de confirmación. No considerar validada la corrección hasta que el run termine con success.
- No se modificó `index.html`, Supabase, Edge Functions, preview ni producción. No se configuraron secretos Resend ni se envió correo.
- Siguiente paso: confirmar CI del commit `18034d2`. Si pasa, realizar la validación controlada de creación/reutilización atómica del borrador con sesión autenticada en AUTONOMIQ-TEST, sin envío externo.


### Mock de borradores persistente en Playwright — CI pendiente (2026-12-22)

- CI run `51053357838` del commit `18034d237e152479581c710df4692fef6cde8d26`: failure únicamente en `tests/ai-manager.spec.cjs` (11 tests passed, 1 failed). El test reabrió la solicitud y esperaba recuperar el borrador, pero el mock de `email_outbox` siempre devolvía `null`; el mock de `functions.invoke` tampoco persistía el borrador creado. El fallo era una inconsistencia del mock, no evidencia de fallo de la aplicación real.
- Corregido `tests/ai-manager.spec.cjs` en commit `51b0b9cb160c697fdda21e34ade943938cdbbf9e`: el mock conserva el borrador creado, devuelve `created` correctamente y lo devuelve al consultar `email_outbox`, permitiendo probar el ciclo guardar/cerrar/reabrir.
- CI del commit `51b0b9c` pendiente de resultado. No se ha tocado `index.html`, Supabase, Edge Functions, preview ni producción. No se ha enviado correo ni activado Resend.
- Siguiente paso: verificar el CI del nuevo commit; si pasa, continuar con la validación controlada de la RPC atómica en AUTONOMIQ-TEST.


### Resultado CI del mock persistente — superado (2026-12-22)

- CI run `51053751697` para el commit `51b0b9cb160c697fdda21e34ade943938cdbbf9e`: completed/success. La corrección del mock persistente queda validada por CI.
- Revisada la migración `202612220001_atomic_email_drafts.sql` y la Edge Function `autonomiq-email/index.ts`: el flujo `draft` llama a `create_or_get_service_request_email_draft`; la RPC exige `auth.uid()`, valida propiedad/relaciones, serializa por request mediante advisory transaction lock y devuelve borrador existente sin sobrescribirlo.
- No hay conector Supabase disponible en esta sesión. El CI no ejecuta la RPC contra la base TEST y el smoke deploy está omitido. Por tanto, todavía no se afirma que la RPC haya superado una prueba funcional autenticada o de concurrencia real.
- Próxima validación: usar la interfaz ya autenticada de AUTONOMIQ-TEST con una solicitud QA nueva (no reutilizar la que ya tiene borrador) para crear un draft y comprobar después, desde SQL Editor de TEST, que solo existe un draft activo para esa solicitud y que una segunda invocación autenticada devuelve el mismo ID con `created=false`. No llamar a `approve_and_send`; no configurar secretos Resend ni enviar correo.


### Reemplazo controlado de borradores de correo — implementación en rama (2026-12-22)

- El usuario observó que la UI recuperaba el borrador anterior y no permitía sustituirlo sin borrar texto manualmente. Se decidió conservar el borrador activo y permitir editar/reemplazar su contenido mediante una acción explícita con confirmación.
- Nueva migración `supabase/migrations/202612220002_replace_email_drafts.sql`: sustituye la firma anterior de la RPC por una versión con parámetro `p_replace_existing boolean`. Mantiene autenticación, comprobación de propiedad de empresa/solicitud, validación de contenido y bloqueo advisory por solicitud. Si hay un draft activo, solo lo actualiza cuando el usuario solicita reemplazo; la actualización está limitada a filas `status='draft'` y `purpose='service_request_reply'`. No borra filas ni toca mensajes enviados/procesados.
- `supabase/functions/autonomiq-email/index.ts`: admite `replace_existing=true` y pasa el flag a la RPC. El flujo sigue siendo exclusivamente de borrador; no ejecuta `approve_and_send`.
- `index.html`: añade botón traducido “Replace draft / Reemplazar borrador” visible cuando existe un borrador. Los campos recuperados siguen siendo editables. El botón exige confirmación antes de sobrescribir el texto anterior. La creación inicial y el manejo fail-closed ante errores de consulta se mantienen.
- `tests/ai-manager.spec.cjs`: el mock conserva el borrador y prueba reemplazo, confirmación, payload `replace_existing=true`, persistencia de asunto/contenido y recuperación tras reabrir.
- `.github/workflows/autonomiq-checks.yml`: amplía el contrato estático para verificar las salvaguardas de la migración de reemplazo.
- Commits del bloque: migración `33389c73b367fab940f04c2297b8b5e662856a09`; Edge Function `43d5c7fc99ab4fcee65ee8d065443ba0637e663d`; UI `8ba5d017425db50504398e71dcec2706bd230835`; test `559be25e79cc35db4453f633f58cb6b85993edea`; CI contract `0ffad9739cb7828d68f086f5ce34712d5f083940`.
- Estado de validación: código preparado en `feature/auth-recovery-test`; el CI del commit final aún debe consultarse. No se ha aplicado la nueva migración ni desplegado la Edge Function/frontend en AUTONOMIQ-TEST. No se ha actualizado AUTONOMIQ Preview.
- Seguridad/operaciones: no se ha configurado Resend, no se ha enviado correo, no se ha ejecutado `approve_and_send` y no se ha tocado producción.
- Siguiente paso: comprobar CI del commit `0ffad97`; corregir cualquier fallo. Si pasa, preparar instrucciones para aplicar la migración únicamente en AUTONOMIQ-TEST, desplegar Edge Function solo en TEST y probar reemplazo autenticado sin envío. La actualización de Preview requerirá autorización expresa posterior.


### Ajuste de prueba Playwright del reemplazo de borradores (2026-12-22)

- El primer CI del bloque, run `51055706948` (commit `0ffad9739cb7828d68f086f5ce34712d5f083940`), superó seguridad Edge, contrato SQL, type-check, HTML y sintaxis JS, pero falló en la prueba de navegador.
- Causa identificada en logs: la prueba esperaba el contenido sustituido en la primera reapertura, antes de ejecutar la acción de reemplazo. Era un orden incorrecto de aserciones del test; no evidencia de fallo de la UI.
- Corregido `tests/ai-manager.spec.cjs` en commit `5ba9778757a0a5ad887a044afb8df61ba76ba2d2`: primero verifica que la reapertura recupera el borrador original, después acepta la confirmación y reemplaza, y finalmente vuelve a abrir para verificar la persistencia del contenido nuevo.
- CI de este último commit pendiente de ejecución/resultado. No se ha aplicado migración ni desplegado nada en Supabase/Preview. No Resend, no correos, no producción.
- Siguiente paso: comprobar el nuevo CI y corregir cualquier fallo antes de pedir intervención del usuario.


- Resultado posterior: CI run `51055931176` (run #219), asociado al commit de código `5ba9778757a0a5ad887a044afb8df61ba76ba2d2`, terminó `completed/success`. Quedan superadas las comprobaciones automáticas, incluida la prueba Playwright corregida.
- El documento maestro se actualiza en este commit para reflejar el resultado. La migración `202612220002_replace_email_drafts.sql` y la Edge Function modificada siguen pendientes de aplicar/desplegar en AUTONOMIQ-TEST; CI no equivale a validación funcional contra Supabase.


### Aplicación de migración de reemplazo de borradores en AUTONOMIQ-TEST (2026-12-22)

- El usuario ejecutó la migración `supabase/migrations/202612220002_replace_email_drafts.sql` en SQL Editor y comunicó resultado `Success`.
- La migración reemplaza la firma previa de `public.create_or_get_service_request_email_draft` por la firma con `p_replace_existing boolean`; conserva autenticación, comprobación de propiedad, validación de contenido y bloqueo advisory por solicitud.
- El resultado `Success` confirma que Supabase aceptó la ejecución SQL. Aún no se ha verificado por consulta de catálogo la firma/grants desplegados ni el comportamiento de reemplazo con sesión autenticada.
- La Edge Function `supabase/functions/autonomiq-email/index.ts` de `feature/auth-recovery-test` ya invoca la RPC con `p_replace_existing`; su despliegue en AUTONOMIQ-TEST sigue pendiente.
- No se han configurado secretos Resend, no se ha llamado a `approve_and_send`, no se ha enviado correo, no se ha actualizado Preview ni se ha tocado producción.
- Siguiente paso: desplegar en AUTONOMIQ-TEST únicamente la Edge Function `autonomiq-email` desde la rama `feature/auth-recovery-test`; mantener Resend sin configurar. Después validar la acción `draft` y el reemplazo autenticado sin envío externo.


### Despliegue de Edge Function de borradores en AUTONOMIQ-TEST (2026-12-22)

- El usuario confirmó que en Supabase Dashboard, proyecto AUTONOMIQ-TEST, la función `autonomiq-email` mostraba el código con `p_replace_existing` y que al pulsar **Deploy updates** el panel devolvió `Successfully`.
- Esto confirma que el Dashboard aceptó el despliegue de la versión editada en el proyecto TEST. La versión fuente correspondiente está en `feature/auth-recovery-test`, archivo `supabase/functions/autonomiq-email/index.ts` (blob SHA `351f233b224b421d5f384d0b15a7752ee1c16501`).
- Los archivos compartidos `_shared/security.ts` y `_shared/resend.ts` ya estaban presentes en la lista de archivos del editor y no se modificaron durante esta operación.
- Aún no se ha realizado una prueba funcional posterior al despliegue de la acción `draft` ni del reemplazo autenticado. El mensaje `Successfully` no demuestra por sí solo el comportamiento de la RPC ni la ejecución end-to-end.
- No se han configurado secretos Resend, no se ha ejecutado `approve_and_send`, no se ha enviado correo, no se ha actualizado Preview ni se ha tocado producción.
- Siguiente paso: verificar la firma y los permisos de la RPC en AUTONOMIQ-TEST y ejecutar una prueba autenticada controlada de creación/reemplazo de borrador, sin envío externo.


### Actualización autorizada de AUTONOMIQ Preview — UI de reemplazo de borrador (2026-12-22)

- El usuario autorizó expresamente actualizar AUTONOMIQ Preview para poder probar el reemplazo de borradores.
- Comparación previa: `ikerato/Autonomiq/index.html` en `feature/auth-recovery-test` contenía la UI “Replace draft” y el payload `replace_existing`; `ikerato/Autonomiq-preview/index.html` en `main` no contenía esos elementos.
- Se actualizó únicamente `index.html` de `ikerato/Autonomiq-preview`, rama `main`, copiando exactamente el archivo fuente verificado.
- Commit de Preview: `1dcba0e7166a9e4fff03846119b61a8028fdef15`. El blob resultante coincide con el blob fuente `dabd68e187c5f579095c376a53c6f602a5f545fc`.
- El commit está confirmado en GitHub; la propagación de GitHub Pages y el funcionamiento visible del botón aún deben verificarse en el navegador.
- No se modificó el repositorio principal ni se hizo merge. No se tocó producción, no se configuró Resend ni se envió correo.
- Siguiente paso: recargar AUTONOMIQ Preview forzando caché, reabrir la solicitud QA y confirmar que aparece “Replace draft”. Después probar reemplazo autenticado solo mediante acción `draft`, sin envío externo.


### Verificación funcional del reemplazo y recuperación de borrador en AUTONOMIQ-TEST (2026-12-22)

- Tras el despliegue de `autonomiq-email` en AUTONOMIQ-TEST y la actualización autorizada de AUTONOMIQ Preview, el usuario ejecutó desde la UI autenticada la acción de reemplazo del borrador QA.
- La interfaz devolvió el mensaje exacto `Draft replaced and saved for review.`.
- El usuario cerró y volvió a abrir los detalles de la solicitud `AUTONOMIQ QA Follow-up`. La captura posterior muestra recuperados el asunto `Prueba de reemplazo AUTONOMIQ` y el contenido `Hola, este es el nuevo borrador de prueba de AUTONOMIQ. Estamos comprobando que el reemplazo funciona correctamente.`, junto con el estado visual de borrador existente.
- Evidencia: reemplazo aceptado por la Edge Function y persistencia/recuperación del nuevo asunto y contenido tras reabrir la solicitud en Preview. Esto valida el flujo funcional de reemplazo desde la interfaz en AUTONOMIQ-TEST.
- Limitación: no se ha hecho una consulta SQL independiente para inspeccionar la fila ni una prueba de concurrencia; no afirmar esos aspectos como verificados.
- Seguridad: no se ha enviado correo, no se ha ejecutado `approve_and_send`, no se han configurado secretos Resend y no se ha tocado producción.
- Siguiente paso: verificar por SQL la firma y grants de la RPC desplegada y, si coinciden, cerrar el bloque de borradores y continuar con la siguiente tarea prioritaria de Resend sin habilitar envío externo.


### Verificación de firma y permisos RPC — AUTONOMIQ-TEST (2026-12-22)

- El usuario ejecutó en SQL Editor de AUTONOMIQ-TEST una consulta de solo lectura sobre `public.create_or_get_service_request_email_draft`.
- Resultado confirmado:
  - Argumentos: `p_request_id uuid, p_subject text, p_text_body text, p_html_body text, p_replace_existing boolean`.
  - `security_definer = true`.
  - `function_settings = ["search_path=public"]`.
  - `authenticated_can_execute = true`.
  - `anon_can_execute = false`.
  - `service_role_can_execute = false`.
- La firma coincide con la Edge Function desplegada y los permisos observados corresponden al diseño previsto para invocación autenticada.
- Junto con la prueba de reemplazo y recuperación desde Preview, queda verificado el flujo de borradores autenticados en AUTONOMIQ-TEST.
- No se ha configurado Resend, no se ha enviado correo, no se ha habilitado ningún servicio de pago y no se ha tocado producción.
- Siguiente bloque según el orden del proyecto: continuar la integración de Resend de forma segura, empezando por auditoría de la ruta de envío y sus requisitos; mantener envío real desactivado hasta autorización explícita.


### Hardening adicional de permisos de borradores Resend (2026-12-22)

- Auditoría del flujo: el frontend consulta `email_outbox` para recuperar borradores y utiliza la Edge Function/RPC atómica para crear o reemplazar; no se encontró inserción directa del frontend en `email_outbox`.
- Hallazgo: la migración inicial concedía `INSERT` a `authenticated` y la política RLS permitía a un propietario insertar drafts directamente. Aunque estaba acotado por empresa/propietario, esto permitía saltarse la RPC y su serialización por solicitud.
- Corrección preparada en la rama `feature/auth-recovery-test`: nueva migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`, que revoca únicamente `INSERT` a `authenticated`. Se mantiene el permiso de lectura y la RPC `SECURITY DEFINER` sigue siendo la vía de creación/reemplazo.
- CI actualizado en `.github/workflows/autonomiq-checks.yml` para comprobar que la migración mantiene esa restricción.
- Commits: migración `010077946d8714a63f6a9e1239facfdf7973511f`; contrato CI `396bcb82dc10afe9e05990499c499240317c4d18`.
- El frontend no requiere cambios para esta restricción según la búsqueda estática realizada.
- Estado: código preparado en GitHub; la migración todavía NO se ha aplicado en AUTONOMIQ-TEST y CI del commit del workflow aún no ha devuelto ejecución visible. No se debe considerar validado hasta completar ambas comprobaciones.
- Seguridad: no se han configurado secretos Resend, no se ha enviado correo, no se ha actualizado producción y no se ha tocado el proyecto de producción.
- Siguiente paso: esperar/consultar CI; si pasa, aplicar la migración únicamente en AUTONOMIQ-TEST y verificar con SQL que authenticated ya no tiene INSERT y conserva SELECT.

## 36. Reanudación y CI de endurecimiento Resend — 2026-12-22

- Reanudación realizada desde el documento canónico en `feature/auth-recovery-test`, no desde la rama histórica `feature/complete-interface-i18n`.
- Se comprobó que la migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql` existe y contiene únicamente `REVOKE INSERT ON public.email_outbox FROM authenticated`; mantiene la creación/reemplazo a través de la RPC atómica `SECURITY DEFINER`. No se ha aplicado todavía en AUTONOMIQ-TEST.
- CI del commit `396bcb82dc10afe9e05990499c499240317c4d18`: run ID `51063771708`; job `static-checks=success`, incluidos tests Deno, contrato de privilegios Resend, `deno check`, estructura HTML, sintaxis JS y Playwright. El job `deployed-test-smoke` quedó `skipped`, por estar excluida esta rama de su condición.
- Corrección aplicada en `.github/workflows/autonomiq-checks.yml`, commit `32ad30931a51934ad56f23ee4eb8412312d1803c`: se añade `feature/auth-recovery-test` a la condición de `deployed-test-smoke`, para que los siguientes pushes en esta rama ejecuten las comprobaciones live no destructivas de AUTONOMIQ-TEST.
- En la primera consulta posterior al commit correctivo aún no aparecía un run asociado; su CI queda pendiente de consultar. No declarar superada la validación live hasta comprobar `deployed-test-smoke`.
- No se ha aplicado la migración de hardening, no se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha ejecutado la acción de envío, no se ha enviado correo, no se ha habilitado facturación y no se ha tocado producción.
- Siguiente paso: comprobar el CI del commit `32ad30931a51934ad56f23ee4eb8412312d1803c`. Si pasa el smoke TEST, aplicar en AUTONOMIQ-TEST únicamente `202612220003_restrict_email_outbox_insert.sql` y verificar por SQL que `authenticated` conserva `SELECT` y pierde `INSERT`. Después continuar con pruebas negativas de permisos y flujo Resend sin envío externo.

## 37. Resultado del smoke live tras incluir auth-recovery-test — 2026-12-22

- CI run ID `51064499073`, commit de workflow `32ad30931a51934ad56f23ee4eb8412312d1803c`.
- `static-checks=success`: contrato SQL de Resend, tests Deno, `deno check`, validación HTML/JS y Playwright completados correctamente.
- `deployed-test-smoke=failure`: la prueba de preflight CORS esperaba `Access-Control-Allow-Origin: http://localhost:8005`, pero la Edge Function de AUTONOMIQ-TEST no devolvió ese origen permitido. La segunda prueba del smoke (POST sin sesión) pasó con el 401 esperado.
- La prueba live de persistencia de preferencias se ejecutó y pasó (1 passed). Gemini E2E quedó `skipped` por su gate explícito; no se hizo una nueva llamada Gemini.- Diagnóstico aún abierto: `autonomiq-ai` construye CORS a partir de `APP_ALLOWED_ORIGINS`; el test fija `http://localhost:8005`. No se ha comprobado el valor actual de esa variable en Supabase TEST, así que no asumir que la función esté rota ni modificar la allowlist a ciegas.
- Siguiente paso: revisar en Supabase Dashboard, proyecto AUTONOMIQ-TEST, Edge Functions → Secrets, el valor de `APP_ALLOWED_ORIGINS` (solo los orígenes, sin copiar claves). Compararlo con el origen real de Preview `https://ikerato.github.io`. Después ajustar el test al origen realmente permitido o, si falta el origen necesario, corregir la variable únicamente en TEST y volver a ejecutar CI.
- No se ha aplicado `202612220003_restrict_email_outbox_insert.sql`; no se ha configurado Resend, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.

## 38. Cierre del smoke CORS y permisos de email_outbox — 2026-12-22
- Se aplicó en AUTONOMIQ-TEST la migración `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`. El usuario confirmó el resultado de la consulta de permisos: `authenticated` conserva `SELECT=true` y tiene `INSERT=false`.
- En Supabase TEST, el usuario actualizó `APP_ALLOWED_ORIGINS` a `https://ikerato.github.io,http://localhost:8005`, para incluir el origen de Preview y el origen local esperado por el smoke.
- Se reejecutó el job fallido del run de GitHub Actions `51064499073`. Consulta posterior del run asociado al commit `32ad30931a51934ad56f23ee4eb8412312d1803c`: `deployed-test-smoke=success` y `static-checks=success`. El fallo CORS observado anteriormente queda superado en esta ejecución.
- El estado del flujo de borradores Resend ya tenía validación funcional previa: creación/reemplazo y recuperación del borrador desde Preview; firma/grants de RPC comprobados; ahora también queda confirmada la restricción de INSERT directo sobre `email_outbox`.
- No se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha invocado `approve_and_send`, no se ha enviado ningún correo y no se ha tocado producción. El envío real permanece desactivado y requiere autorización explícita.
- No se ha desplegado ninguna actualización nueva de Edge Functions en este bloque. Antes de plantear un despliegue, comparar el código desplegado con los archivos versionados y revisar la configuración de TEST.- Siguiente paso: auditar el contrato y las pruebas de la ruta `approve_and_send` y sus RPC de claim/finalización, verificar que los fallos, idempotencia y reintentos están cubiertos sin enviar correo externo. Después, preparar la validación controlada en TEST; no configurar credenciales ni activar envíos sin autorización.

## 39. Auditoría de cobertura del flujo de envío Resend — 2026-12-22

- Revisión estática de `tests/resend_test.ts`: cubre ausencia de API key sin llamada de red, contenido inválido, claves de idempotencia inválidas, cabecera `Idempotency-Key`, rate limit 429, rechazo 4xx, fallo 5xx/resultado incierto, error de red y respuesta de proveedor malformada. Estas pruebas forman parte de `static-checks`, cuyo último run consultado terminó en success.
- Revisión de `supabase/functions/autonomiq-email/index.ts` y migración inicial: la ruta de envío exige sesión autenticada, deriva destinatario desde el cliente asociado, reclama atómicamente un draft mediante RPC, usa una clave de idempotencia estable por email y finaliza el estado mediante RPC reservada a service_role. Los resultados inciertos se marcan `needs_review` en lugar de reintentarse a ciegas.
- Hallazgo de producto importante: en `index.html` de `feature/auth-recovery-test` solo se han encontrado acciones de guardar y reemplazar borradores. No aparece una acción frontend `approve_and_send` ni un flujo de aprobación/envío. Por tanto, el envío desde la interfaz no está completo; no confundir la existencia de la ruta backend con una experiencia de envío funcional.- Pendiente técnico para el siguiente bloque: diseñar y probar el flujo explícito de aprobación/envío en UI, con confirmación clara del destinatario y contenido, control de doble clic, estados `sending/sent/failed/needs_review`, y tratamiento seguro de resultados inciertos. Revisar también el mecanismo de recuperación manual de `needs_review`: actualmente el claim solo acepta filas en estado `draft`, por lo que no se debe prometer reintento automático de esos casos.
- No se ha llamado a Resend ni se ha enviado correo. No se han añadido credenciales ni se ha tocado producción. No se ha desplegado ninguna función durante esta auditoría.
- Próximo paso: inspeccionar el HTML/CSS/i18n existente del panel de borradores y diseñar el flujo de aprobación/envío sin habilitar el proveedor; añadir tests de contrato/Playwright y mantener la operación real bloqueada hasta autorización expresa.

## 40. Revalidación CORS y revisión de integración frontend Resend — 2026-12-22
- Reejecución del job fallido del run GitHub Actions `51064499073` solicitada correctamente mediante la acción de re-run de jobs fallidos.
- Resultado consultado después de la reejecución: `deployed-test-smoke=success` y `static-checks=success`. El smoke incluye CORS live y persistencia de preferencias en AUTONOMIQ-TEST; ambas comprobaciones finalizaron correctamente. La prueba autenticada Gemini/DB sigue `skipped` por su gate y no se considera validada.
- El usuario confirmó que `APP_ALLOWED_ORIGINS` en AUTONOMIQ-TEST quedó configurada como `https://ikerato.github.io,http://localhost:8005`. No se modificó producción.
- El usuario confirmó la consulta de privilegios de `public.email_outbox`: `authenticated` conserva `SELECT=true` y tiene `INSERT=false`. La migración `202612220003_restrict_email_outbox_insert.sql` queda aplicada en TEST.
- Revisión actual de `index.html`: la sección de correo solo expone guardar y reemplazar borradores. La interfaz consulta y carga el borrador existente, pero no conserva actualmente su ID para una acción de aprobación/envío ni presenta botón de envío.
- Revisión actual de `supabase/functions/autonomiq-email/index.ts`: el backend sí implementa `action: "approve_and_send"`, exige `email_id`, credenciales de Resend y service role, reclama atómicamente el borrador mediante `approve_and_claim_email`, deriva el destinatario desde el cliente vinculado y finaliza el resultado mediante `finalize_email_send`. El flujo real no se ha invocado.- No se ha configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`, no se ha enviado correo real, no se ha activado facturación y no se ha tocado producción.
- Siguiente paso: inspeccionar las migraciones/RPC y la cobertura de pruebas de `approve_and_claim_email` y `finalize_email_send`; después implementar en frontend un paso explícito de aprobación con confirmación de destinatario y contenido, bloqueo de doble clic y estados de envío/resultado incierto. Mantener el proveedor desactivado y probar con mocks/contratos; cualquier envío externo seguirá bloqueado hasta autorización explícita.

## 41. Auditoría de RPC y resultados Resend — 2026-12-22

- Inspeccionadas las funciones SQL de `supabase/migrations/202612210001_email_outbox.sql`: `approve_and_claim_email(uuid)` reclama atómicamente solo filas `draft`, valida propiedad de empresa y email vinculado, registra `approved_by/approved_at`, incrementa `attempt_count` (máximo 3) y devuelve el destinatario desde `customers`.- `finalize_email_send` acepta únicamente outcomes `rejected`, `uncertain` o `sent`; convierte `uncertain` en `needs_review`, y solo la Edge Function con service role puede invocarla. El backend usa una clave de idempotencia estable `autonomiq-email-<email_id>`.
- `supabase/functions/_shared/resend_test.ts` cubre ausencia de credenciales, contenido inválido, clave de idempotencia, header de idempotencia, 429/4xx, 5xx, error de red y respuesta malformada. No se ha encontrado cobertura de integración del flujo UI `approve_and_send` porque todavía no existe ese control en frontend.
- Riesgo/limitación confirmada: aunque `attempt_count` tiene límite 3, la RPC solo reclama filas en estado `draft`; tras `failed` o `needs_review` no existe un mecanismo de reintento. No añadir reintentos automáticos ni presentar `needs_review` como seguro para reintentar: primero se necesita un procedimiento explícito de conciliación/revisión para evitar duplicados.
- No se ha configurado Resend ni se ha invocado `approve_and_send`; no se ha enviado correo real ni se ha tocado producción.
- Siguiente paso: implementar primero el control frontend de aprobación con confirmación visible del destinatario y del contenido, confirmación adicional antes de llamar a la Edge Function, bloqueo de doble clic y mensajes diferenciados para `sent`, rechazo y resultado incierto. Añadir tests de interfaz con la llamada a `functions.invoke` interceptada/mockeada, y mantener la configuración del proveedor ausente para impedir envíos externos durante las pruebas. Diseñar por separado la conciliación de `needs_review` antes de habilitar reintentos.

## 42. Interfaz de aprobación Resend y bloqueo de envío externo — 2026-12-22

- En `index.html` se añadió el control `approveAndSendEmail`, visible solo cuando se recupera un borrador con ID. La confirmación previa muestra destinatario, asunto y contenido completo. La llamada usa exclusivamente `action: "approve_and_send"` y el ID del borrador; el navegador no envía destinatarios arbitrarios.
- Se añadió bloqueo de doble clic/segundo envío y estado de resultado no confirmado. Si la respuesta se pierde o no confirma `status: "sent"`, la interfaz bloquea el botón y advierte que no se debe reintentar hasta revisar el estado, evitando duplicados.
- En `supabase/functions/autonomiq-email/index.ts` se añadió la bandera obligatoria `RESEND_SEND_ENABLED === "true"` antes de reclamar el borrador o contactar con Resend. Si falta o no es exactamente `true`, la función responde 503 y no reclama el borrador ni llama al proveedor. Esto mantiene el envío externo desactivado por defecto.
- Se añadieron traducciones para el nuevo botón, confirmación y estados en inglés, español, francés, italiano y alemán.
- En `tests/ai-manager.spec.cjs` se añadió cobertura del flujo de aprobación mediante un mock en memoria; no realiza peticiones a Resend ni envíos externos. En `.github/workflows/autonomiq-checks.yml` se añadió un contrato estático que exige la bandera de activación y la llamada frontend de aprobación con el ID del borrador.
- Commits de implementación en `feature/auth-recovery-test`: `6592cec9b02668b5c2df75b76770053612e9de5a` (UI), `0f04d045d34a1402fd76552b2207a8185862620d` (gate backend), `33e839a5c9c19fe0e3b0f0ce2a6b7934683a2837` (test UI), `b3d1ad30101ccdbba99dd62ce3ac95827f1dfc14` (confirmación de contenido completo), `4458a888d497f3a140acf60557d44f70c19f3d16` (contrato CI).
- Verificación de lectura posterior: el botón y la función están presentes, la confirmación incluye el contenido completo, el mock de prueba registra la acción y el workflow exige el gate. No se ha ejecutado todavía un run de CI asociado a estos commits; la consulta de runs para el último commit no devolvió ejecuciones. No se afirma que los tests hayan pasado.
- No se ha configurado ni habilitado `RESEND_SEND_ENABLED`, no se han añadido credenciales `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, no se ha invocado el flujo real, no se ha enviado correo y no se ha tocado producción.
- Próximo paso: conseguir y revisar la ejecución de GitHub Actions de esta rama. Si los tests pasan, revisar cualquier fallo antes de modificar. Después añadir pruebas backend de la bandera desactivada y planear conciliación de `needs_review`; mantener envío externo bloqueado hasta autorización explícita.

## 43. CI de aprobación Resend — run #227 superado (2026-12-22)

- Rama: `feature/auth-recovery-test`.
- Commit validado: `4458a888d497f3a140acf60557d44f70c19f3d16`.
- GitHub Actions run #227, ID `51066968315`: conclusión global `success`, duración observada 1 min 33 s.
- Job `static-checks=success`: completó tests de seguridad Deno, contrato de privilegios de migración Resend, `deno check`, validaciones HTML/JavaScript, puntos de integración AI Manager y pruebas de navegador/Playwright.
- Job `deployed-test-smoke=success`: completó smoke live de Edge Function en AUTONOMIQ-TEST y comprobación live de persistencia de preferencias.
- El paso `Run authenticated Gemini and database integration test` quedó `skipped` por su gate. Este run no valida una nueva ejecución autenticada de Gemini/DB.
- Los dos jobs finalizaron en verde. GitHub muestra advertencias deprecadas sobre acciones que solicitan Node.js 20 y se ejecutan con Node.js 24; no afectaron a la conclusión del run, pero conviene actualizar las acciones en un bloque de mantenimiento.
- Con este resultado queda validado el contrato CI del flujo de aprobación Resend y las pruebas mock de interfaz incluidas en `static-checks`. No demuestra un envío real a Resend ni la entrega de correo.
- Seguridad/costes: `RESEND_SEND_ENABLED` no se ha habilitado; no se han configurado `RESEND_API_KEY` ni `RESEND_FROM_EMAIL`; no se ha invocado el envío real, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.
- Pendiente: añadir prueba backend explícita de bandera de envío desactivada y diseñar conciliación segura de `needs_review` antes de considerar reintentos. Mantener el proveedor desactivado.
- Siguiente paso: continuar el hardening de Resend sin credenciales ni envío externo; después revisar el cierre del bloque Resend antes de pasar a Stripe, manteniendo las reglas de autorización y presupuesto 0 €.

## 44. Hardening del orden del gate Resend — 2026-12-22

- Revisión de `supabase/functions/_shared/resend_test.ts`: ya existía una prueba unitaria de `isResendSendEnabled` que exige el valor literal `"true"`; comprueba que `undefined`, vacío, `"false"`, mayúsculas y espacios mantienen el envío desactivado. No se duplicó esa prueba.
- Hallazgo de cobertura: el test unitario acredita la lógica booleana del helper, pero por sí solo no garantiza que la Edge Function compruebe el gate antes de reclamar el borrador o contactar con el proveedor.
- Cambio en `.github/workflows/autonomiq-checks.yml`, commit `c3470489bda59136533d6d2d33bfbafcccbdd213`: el contrato estático ahora verifica el orden de ejecución del gate, la lectura de credenciales, la RPC `approve_and_claim_email` y la llamada `sendResendEmail`. Exige que el gate aparezca antes de los otros tres pasos.
- Verificación de escritura: commit confirmado en `feature/auth-recovery-test`. En la primera consulta de GitHub Actions todavía no aparecía un run asociado; CI pendiente. No afirmar que la nueva aserción haya pasado hasta consultar el run.
- Revisión SQL: `approve_and_claim_email` solo reclama filas en estado `draft`; `finalize_email_send` transforma outcomes inciertos en `needs_review` y solo actualiza filas que estén en `sending`. No existe una ruta de reintento para `needs_review`, lo cual es deliberado para evitar duplicados cuando el proveedor pudo haber aceptado el mensaje.
- Decisión de seguridad: no implementar reintentos ni una transición manual a `draft` sin una conciliación fiable del estado del proveedor. El procedimiento futuro deberá permitir registrar una entrega confirmada o una no-entrega confirmada con evidencia, manteniendo el historial y evitando reenvíos ciegos.
- No se han añadido credenciales, no se ha habilitado `RESEND_SEND_ENABLED`, no se ha llamado a Resend, no se ha enviado correo, no se ha activado facturación y no se ha tocado producción.
- Siguiente paso: verificar el CI del commit `c3470489bda59136533d6d2d33bfbafcccbdd213`. Si pasa, cerrar esta prueba de orden del gate y definir el procedimiento de conciliación de `needs_review` antes de dar Resend por terminado.

## 45. CI del hardening del gate Resend — run #232 superado (2026-12-22)

- Commit probado: `c3470489bda59136533d6d2d33bfbafcccbdd213`.
- GitHub Actions run #232, ID `51067828971`: ambos jobs completados con conclusión `success`.
- `static-checks=success`: tests unitarios Deno de seguridad, Gemini y Resend; contrato SQL/privilegios; comprobación de tipos de la Edge Function; estructura HTML y sintaxis JS; integración AI Manager; validación Playwright de navegador y pruebas AI Manager; artefacto de captura.
- `deployed-test-smoke=success`: smoke live de Edge Function y persistencia de preferencias en AUTONOMIQ-TEST.
- `Run authenticated Gemini and database integration test=skipped`: continúa sin validar el E2E autenticado Gemini/DB.
- La nueva aserción estática que exige que el gate Resend se ejecute antes de leer credenciales, reclamar el borrador y llamar al proveedor ha pasado dentro de `static-checks`.
- No se habilitó Resend, no se configuraron credenciales, no se envió correo real, no se activó facturación ni se tocó producción.
- Estado: hardening del orden del gate validado en CI. Sigue pendiente diseñar y probar una conciliación segura de `needs_review` antes de habilitar envíos o reintentos.
- Siguiente paso: inspeccionar el flujo de estados y los mecanismos de auditoría para definir una conciliación sin reenvíos ciegos; mantener el proveedor desactivado.


## 46. Validación autenticada Gemini y corrección de URL TEST — 2026-12-22

- Rama: `feature/auth-recovery-test`. Commit de código/workflow: `2b38a664e5091f445290e9ef258386781e2612bd` (`[run-gemini-test] Document explicit Free Tier integration-test trigger`).
- El primer intento del run #233 falló en `Verify live AUTONOMIQ-TEST preference persistence` con `Invalid path specified in request URL`; por la secuencia del job, la prueba Gemini quedó omitida.
- El usuario actualizó el secreto GitHub `AUTONOMIQ_TEST_SUPABASE_URL` con la URL base confirmada del proyecto AUTONOMIQ-TEST: `https://agizfwkfguahrkjxedrc.supabase.co`. No se expusieron claves ni contraseñas.
- Se reejecutaron únicamente los jobs fallidos del run #233 (run ID `51072316375`), intento 2. Resultado final consultado en GitHub: `static-checks=success` y `deployed-test-smoke=success`.
- En el job live del intento 2: smoke de Edge Function = success; persistencia de preferencias con login/re-login = success; prueba autenticada Gemini y base de datos = success. La prueba Gemini ya no quedó omitida y completó correctamente en AUTONOMIQ-TEST.
- Conclusión: queda validada la integración básica autenticada Gemini/DB en TEST, bajo la variable explícita `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`. No equivale a validación de robustez completa ni autorización para producción.
- Los controles estáticos también finalizaron en success. No se modificó `main`, no hubo merge ni despliegue a producción.
- Resend sigue sin credenciales `RESEND_API_KEY`/`RESEND_FROM_EMAIL`, con `RESEND_SEND_ENABLED` desactivado; no se invocó el envío ni se mandó correo. No se habilitó facturación ni se activó ningún servicio de pago.
- Siguiente paso: completar la revisión final de robustez/i18n de la rama y el procedimiento de conciliación `needs_review` de Resend. Mantener el proveedor desactivado; no pasar a Stripe hasta cerrar Resend y obtener autorización para cualquier acción externa.


## 47. Diseño de conciliación segura de Resend — 2026-12-22

- Rama revisada: `feature/auth-recovery-test`. No se modificó código ni se activó envío.
- Revisión de `supabase/functions/autonomiq-email/index.ts`, `supabase/functions/_shared/resend.ts`, sus pruebas y la migración `202612210001_email_outbox.sql`.
- Estado actual: resultados de red/5xx/respuesta ilegible se marcan `needs_review`; el borrador deja de ser reclamable por `approve_and_claim_email`, que solo acepta `draft`. Esto evita un reenvío ciego, pero aún no existe flujo de conciliación.
- El sistema genera una clave estable `autonomiq-email-<email_id>` y la envía como `Idempotency-Key`. La documentación oficial de Resend indica que la retención de claves es de 24 horas; repetir la misma petición y clave dentro de la ventana devuelve el resultado original, mientras que no se debe confiar en esa garantía después de expirar. La API ofrece consulta por ID de email, pero no se identificó un endpoint de búsqueda por clave de idempotencia.
- Decisión de diseño: no reabrir `needs_review` como `draft` ni reenviar a ciegas. Dentro de la ventana documentada podría diseñarse una recuperación controlada con el payload original inmutable y la misma clave, previa comprobación de elegibilidad. Fuera de ventana, resolver mediante evidencia verificable (ID/evento del proveedor) o mantener bloqueo y escalar a revisión humana.
- Pendiente antes de implementar: comprobar la política exacta de retención/consulta de eventos y el contrato de webhooks de Resend; definir persistencia de eventos con verificación de firma, deduplicación, asociación inequívoca al outbox y RPC de conciliación service-role-only. Añadir pruebas de ventana expirada, eventos duplicados/fuera de orden, identidad de tenant y ausencia de reenvío.
- No se configuró `RESEND_API_KEY`, `RESEND_FROM_EMAIL` ni `RESEND_SEND_ENABLED`; no se llamó a Resend ni se envió correo. Sin cambios en `main` ni producción.
- Siguiente paso: diseñar y probar el contrato de eventos/webhook y la RPC de conciliación en tests locales/mocks antes de aplicar migraciones o desplegar a AUTONOMIQ-TEST.


## 48. Contrato de webhook y pruebas de conciliación — 2026-12-22

- Investigación documental oficial de Resend:  - Las solicitudes de webhook incluyen los headers `svix-id`, `svix-timestamp` y `svix-signature`; la firma debe verificarse contra el cuerpo HTTP crudo, antes de parsearlo. Referencia: https://resend.com/changelog/managing-webhooks-via-api
  - Resend documenta eventos `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`; los eventos incluyen `data.email_id`. Referencias: https://resend.com/migrate/postmark y https://resend.com/changelog/webhook-event-visibility
  - La clave de idempotencia se conserva 24 horas y requiere misma clave y mismo payload para devolver el resultado original. Referencia: https://resend.com/changelog/idempotency-keys
- Implicaciones de diseño:
  1. Endpoint de webhook separado del endpoint autenticado de usuario; solo POST, tamaño máximo, secreto `RESEND_WEBHOOK_SECRET`, validación de firma sobre bytes originales y tolerancia temporal/replay conforme a Svix.
  2. Persistir eventos verificados en una tabla de auditoría con unicidad por `svix-id`; duplicados deben responder 2xx sin volver a aplicar efectos. No almacenar secretos ni cuerpos completos innecesarios.
  3. Validar estrictamente tipo, `data.email_id`, destinatario y timestamp. Aplicar transiciones de estado monotónicas y no permitir que eventos tardíos reviertan un estado más avanzado.  4. Para asociar un evento futuro a un borrador de AUTONOMIQ de forma inequívoca, incluir un tag de correlación estable derivado del UUID del outbox en el payload de envío y validar ese tag en el webhook. No correlacionar únicamente por destinatario/asunto/fecha.
  5. Los eventos `email.sent`/consulta por ID pueden aportar evidencia de aceptación; `email.delivered` aporta evidencia de entrega al servidor receptor. `bounced`/ `complained` deben registrarse como resultados separados, sin reintentar automáticamente.
  6. Los registros `needs_review` antiguos sin ID/tag verificable no se deben autoasociar ni reenviar; permanecen bloqueados para revisión.
  7. La recuperación idempotente solo puede considerarse dentro de las 24 horas documentadas, con payload inmutable y misma clave. Fuera de ventana, no reintentar automáticamente.
- Plan de pruebas sin proveedor real:
  - firma válida/inválida/ausente, cuerpo alterado, timestamp fuera de ventana;
  - evento repetido (mismo `svix-id`), IDs de proveedor desconocidos y tag ausente/malformado;  - eventos duplicados y fuera de orden (`sent`, `delivered`, `bounced`, `complained`);
  - aislamiento entre compañías, RPC no invocable por authenticated/anon y límites de tamaño;
  - `needs_review` antiguo no se autoasocia ni se reenvía; reintento solo en caso explícitamente elegible, dentro de ventana, con payload/key idénticos.
- Estado: diseño y plan documentados; no se ha creado endpoint, migración ni código de webhook. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha creado webhook en Resend ni se han realizado llamadas reales. Envío continúa desactivado.
- Siguiente paso: implementar primero pruebas unitarias puras para validación/correlación y diseñar la migración de auditoría/RPCs; revisar permisos y tests estáticos antes de cualquier aplicación en AUTONOMIQ-TEST.


## 49. Validador de eventos Resend y primera CI — 2026-12-22

- Rama confirmada: `feature/auth-recovery-test`; HEAD actual de código: `67c7c4bd5667f6b101ed0e7ef5ef163b554be6c5`.
- Archivos añadidos:
  - `supabase/functions/_shared/resend_webhook.ts`: parser puro para los cinco eventos de correo acordados; valida tipo, fecha, `data.email_id`, destinatario único y tag de correlación `autonomiq_outbox_id`. La función deja explícito que la verificación criptográfica Svix debe ocurrir antes de invocarla.
  - `supabase/functions/_shared/resend_webhook_test.ts`: pruebas para evento válido, tipo no permitido, envoltorio/fecha inválidos, ID ausente, múltiples destinatarios, tag ausente/malformado y destinatario inválido.
- Workflow `.github/workflows/autonomiq-checks.yml` actualizado para incluir `resend_webhook_test.ts` en la ejecución Deno.
- Commits:
  - `538ff62c5d5edb7a67315676cce58c70efdbbac5` — parser.
  - `91fd31733370dd59a7f09563119819e7a09e9dd7` — pruebas.
  - `67c7c4bd5667f6b101ed0e7ef5ef163b554be6c5` — workflow.
- CI #235, run ID `51074122306`: `static-checks=success`, incluyendo pruebas Deno (nuevas incluidas), contrato de privilegios, deno check, validación HTML/JS y Playwright navegador. `deployed-test-smoke=failure` únicamente en el paso de persistencia de preferencias; el smoke de Edge Function fue success y Gemini/DB quedó skipped por dependencia del job. No se debe declarar el workflow completo verde.
- No se ha añadido todavía verificación Svix, endpoint webhook, migración de eventos, correlación en el payload de envío ni RPC de conciliación. El parser es una primera capa y no debe usarse como endpoint público sin firma verificada.
- No se configuraron secretos, no se creó webhook en Resend ni se enviaron correos. Envío sigue desactivado; sin cambios en producción ni en `main`.
- Pendiente inmediato: investigar el fallo del test de persistencia de preferencias del run #235 sin repetir ni modificar pruebas exitosas innecesariamente; después diseñar la verificación Svix y ampliar pruebas de transiciones/deduplicación antes de migrar.


## 50. Diagnóstico del fallo de persistencia en CI #235 — 2026-12-22

- Se descargaron los logs del job fallido `deployed-test-smoke` (job ID `157702017917`) del run #235 (`51074122306`).
- Resultado exacto: `tests/deployed-user-preferences.spec.cjs:50` esperaba `saved.interface_language === "es"`, pero la consulta inmediatamente posterior al `upsert` devolvió `"en"`. El login inicial y la consulta previa no fallaron; el smoke de Edge Function pasó. La integración autenticada Gemini/DB se omitió por la dependencia fallida.
- Revisados el test y la migración `202612200003_user_interface_preferences.sql`: la tabla tiene RLS habilitado, políticas SELECT/INSERT/UPDATE limitadas a `auth.uid() = user_id`, y grants SELECT/INSERT/UPDATE a authenticated. El test usa el mismo user_id autenticado y hace upsert con `onConflict: user_id`.
- Diagnóstico acotado: el fallo está en la persistencia efectiva del upsert (o en la configuración/esquema/políticas desplegadas en AUTONOMIQ-TEST), no en el inicio de sesión ni en la lectura inicial. Los logs no muestran error PostgREST explícito; no se debe atribuir todavía a una política concreta sin inspección de solo lectura del entorno.
- Precaución: el test muta la preferencia de la cuenta TEST y restaura el valor previo en `finally`; no se ha repetido porque no conviene volver a mutar una cuenta real hasta aislar la causa. No se han ejecutado SQL de escritura ni cambios en Supabase.
- No se modificó código ni se desplegó nada en este bloque. Producción y `main` siguen intactas; Resend continúa desactivado.
- Siguiente paso: inspección estrictamente de solo lectura en AUTONOMIQ-TEST de definición de tabla, triggers, políticas efectivas, grants y migraciones aplicadas; después preparar un test aislado con usuario/registro desechable y limpieza controlada, sin tocar la preferencia habitual de la cuenta.


## 51. Inspección parcial de privilegios de user_preferences — 2026-12-22

- El usuario compartió el resultado de `information_schema.role_table_grants` para `public.user_preferences` en AUTONOMIQ-TEST.
- Confirmado: `authenticated` dispone de SELECT, INSERT y UPDATE, por lo que la ausencia de esos grants no explica por sí sola el fallo de upsert.
- Hallazgo de hardening: aparecen privilegios adicionales TRUNCATE, REFERENCES y TRIGGER concedidos a `anon` y/o `authenticated`. No son necesarios para la función de preferencias. Antes de revocarlos se debe revisar el conjunto completo de grants efectivos y el modelo de permisos esperado; no ejecutar cambios todavía.
- Pendiente de evidencia: salida de consulta de políticas RLS (incluyendo `polcmd`, `USING` y `WITH CHECK`) y salida de triggers de la tabla. Sin esas salidas no se puede atribuir el fallo a una política o trigger.
- No se ejecutó SQL de escritura ni se modificó Supabase. Producción intacta.
- Siguiente paso: obtener las salidas de políticas y triggers; después proponer una migración mínima de privilegios y/o corrección RLS sustentada en evidencia, validarla en CI y aplicar solo en AUTONOMIQ-TEST con autorización.

- Ampliación de sección 51: el usuario compartió las políticas RLS efectivas de AUTONOMIQ-TEST. Se confirman SELECT (r) con `USING user_id = auth.uid()`, INSERT (a) con `WITH CHECK user_id = auth.uid()`, y UPDATE (w) con ambas expresiones. No se observa una anomalía en esas tres políticas; aún falta consultar triggers.

- Resultado de triggers recibido el 2026-12-22: consulta a `information_schema.triggers` para `public.user_preferences` devolvió `Success. No rows returned`. No hay triggers visibles en esa tabla; por tanto, un trigger de tabla no explica el valor revertido.
- Con los grants y políticas RLS ya revisados, todavía no se ha identificado la causa del upsert que devuelve `interface_language = 'en'`. No se ha modificado la base de datos ni repetido el test que muta la cuenta.

- Ampliación del diagnóstico: el usuario compartió columnas efectivas de `public.user_preferences`: `user_id uuid NOT NULL`, `interface_language text NOT NULL DEFAULT 'en'::text`, `updated_at timestamptz NOT NULL DEFAULT now()`. Coinciden con la estructura principal definida por la migración. Aún falta confirmar constraints e índices desplegados; no se ha identificado la causa del upsert.

- Índices/constraints: el usuario compartió el resultado visible de `pg_indexes`; existe `user_preferences_pkey`, índice UNIQUE B-tree sobre `user_id`, compatible con `ON CONFLICT (user_id)`. La captura muestra únicamente el resultado de índices (1 fila), no el resultado de `pg_constraint`; las constraints siguen pendientes de confirmar.

- Cierre de inspección de constraints (2026-12-22): el usuario compartió `pg_constraint`. Se confirma CHECK de `interface_language` limitado a `en/es/fr/it/de`, PRIMARY KEY sobre `user_id` y FOREIGN KEY a `auth.users(id) ON DELETE CASCADE`. Junto con las columnas, grants básicos, políticas RLS, ausencia de triggers e índice UNIQUE, la estructura observada coincide con el diseño esperado.
- Conclusión: no hay anomalía estructural evidente en `user_preferences` que explique el fallo CI #235. La causa sigue sin identificarse; no se deben revocar privilegios adicionales ni modificar políticas/migraciones por conjetura. No se repitió el test live porque altera temporalmente la preferencia de la cuenta AUTONOMIQ-TEST.
- Próximo paso técnico: inspeccionar el contrato real de la respuesta PostgREST del `upsert` en el test (capturar status/error y representación devuelta con `.select()`), y revisar que el test está usando el mismo proyecto, clave publishable y usuario esperado. Diseñar la instrumentación para que siempre restaure la preferencia previa en `finally`; ejecutar solo en AUTONOMIQ-TEST y con autorización del usuario.

## 52. Instrumentación del upsert de preferencias y protección de ejecución live — 2026-12-22

- En `tests/deployed-user-preferences.spec.cjs`, el upsert de prueba ahora solicita la representación devuelta por PostgREST mediante `.select("user_id, interface_language, updated_at").single()` y valida explícitamente que la fila devuelta corresponde al usuario autenticado y contiene `interface_language: "es"`. La lectura independiente posterior también valida usuario e idioma, separando el resultado del upsert de la lectura subsiguiente.
- Commit del test: `2ebd80b322004510748fce0dfee155510e05a818`.
- En `.github/workflows/autonomiq-checks.yml`, la prueba live de persistencia queda protegida por un disparador explícito: ejecución manual (`workflow_dispatch)) o push cuyo mensaje contenga `[run-preferences-test]`. Esto evita que cada push de desarrollo modifique temporalmente la preferencia de la cuenta AUTONOMIQ-TEST.
- Commit del workflow: `98ecff437647f3715cf153f0adffa754ab552950`.
- CI #238, run ID `51076109421`, iniciado para el commit del workflow; estado observado al registrar: queued. No se ha ejecutado la prueba live de preferencias en este cambio, porque el mensaje de commit no contiene el marcador y no se solicitó ejecutar manualmente.
- No se ha modificado la base de datos, no se ha repetido el test que muta la preferencia, no se han usado secretos fuera de GitHub Actions y producción/main permanecen intactas.
- Próximo paso: esperar/consultar CI #238; si los controles estáticos pasan, revisar el diff y, cuando el usuario autorice expresamente, lanzar el test live con `[run-preferences-test]` o workflow_dispatch. Confirmar que el bloque `finally` restaura y verifica la preferencia original.

- Resultado CI #238: run `51076109421` completado con conclusión `success`. `static-checks=success` (incluye tests Deno, type-check, validaciones HTML/JS y Playwright AI Manager); `deployed-test-smoke=success` (smoke Edge Function AUTONOMIQ-TEST).
- Confirmado en pasos del job: `Verify live AUTONOMIQ-TEST preference persistence=skipped`, tal como se pretendía al exigir disparador explícito; la prueba de Gemini/DB también quedó skipped. Por tanto, este CI valida los cambios estáticos y smoke, pero NO resuelve aún el fallo live de persistencia.
- Próximo paso: revisión explícita del usuario antes de disparar la prueba live con `[run-preferences-test]`. El test restaura la preferencia anterior en `finally`, pero no se ejecutará hasta autorización expresa.

- Ejecución autorizada CI #239, run ID `51076499034`, commit `fe6b77ca4d287c200f16b7e3e3b7e043b5af5b58`: el paso live `Verify live AUTONOMIQ-TEST preference persistence` terminó en SUCCESS; log confirma `1 passed (3.9s)`. Smoke Edge Function también terminó success (2 tests passed).
- La prueba instrumentada recibió y validó la fila del upsert con `interface_language: "es"`, realizó lectura inmediata y recuperación tras cerrar sesión/iniciar sesión de nuevo; el test completó el bloque `finally` de restauración sin fallar. No se puede afirmar por ello que se haya demostrado cada escritura de restauración (el bloque actual no comprueba su resultado).
- El job `deployed-test-smoke` está completado success. En la última consulta, `static-checks` seguía in_progress, por lo que la conclusión global de CI #239 aún está pendiente. No declarar CI completo verde hasta verificarlo.
- El fallo previo de CI #235 no se ha reproducido. Como la prueba actual pasó sin cambios de esquema/RLS, la causa original permanece sin demostrar; posible intermitencia o diferencia de respuesta PostgREST, no atribuir a una causa concreta.
- Próximo paso: verificar conclusión final de CI #239 y mejorar el `finally` para comprobar explícitamente la restauración de la preferencia previa, sin volver a mutar la cuenta innecesariamente.

- Cierre final CI #239: consulta posterior confirma workflow `completed`, conclusión global `success`; ambos jobs `static-checks` y `deployed-test-smoke` terminaron success. Run: https://github.com/ikerato/Autonomiq/actions/runs/51076499034.

## 53. Verificación explícita de limpieza del test de preferencias — 2026-12-22

- Se modificó `tests/deployed-user-preferences.spec.cjs` para que el bloque `finally` compruebe el resultado de restaurar la preferencia anterior y realice una lectura posterior que verifique el valor original. Si no existía fila antes del test, comprueba el borrado y la ausencia posterior de la fila temporal.
- Los errores de la prueba principal y los errores de limpieza se conservan conjuntamente mediante `AggregateError`, evitando ocultar el fallo original cuando también falla la restauración. También se comprueba el cierre de sesión.
- Commit del test: `41f2ec2ecd6f1ac429bfe1bd3aa9bd1cd05c95d8`.
- No se ha ejecutado de nuevo el test live ni se ha vuelto a modificar la cuenta AUTONOMIQ-TEST. La nueva verificación de restauración queda pendiente de una ejecución live expresamente autorizada; los controles estáticos/CI determinarán primero que el cambio es válido.
- No se han cambiado migraciones, políticas, secretos, configuración Supabase, envío Resend ni producción. No hay despliegue a producción.
- Siguiente paso: comprobar CI del commit y revisar los resultados. Solo después, solicitar autorización antes de volver a ejecutar el test live que modifica temporalmente la preferencia de la cuenta TEST.
- Resultado CI #240, run ID `51078882025`, commit `41f2ec2ecd6f1ac429bfe1bd3aa9bd1cd05c95d8`: workflow completado con conclusión global SUCCESS. `static-checks=success` y `deployed-test-smoke=success`. Los pasos estáticos de tests Deno de seguridad, contrato de privilegios Resend, deno check, validación HTML/JavaScript, integración AI Manager y Playwright navegador terminaron correctamente.
- La ejecución live de persistencia no se lanzó en este CI; por tanto, el nuevo código de verificación del cleanup estático pasa, pero su comportamiento contra AUTONOMIQ-TEST aún no está validado en vivo. No se repitió la mutación de la preferencia.
- Próximo paso: solicitar autorización explícita antes de ejecutar una vez el test live de preferencias para verificar restauración real. Después, cerrar el diagnóstico y retomar la hoja de ruta de robustez/i18n y Resend.

- Resultado de la ejecución live autorizada CI #241, run ID `51079322152`, commit `e932cc06747ca35158e7158bb19bfe6913a9ee8a`: en AUTONOMIQ-TEST, `Verify live AUTONOMIQ-TEST preference persistence` terminó SUCCESS; logs confirman `1 passed (5.3s)`. El smoke de Edge Function también terminó SUCCESS con `2 passed (1.1s)`.
- La versión mejorada del test ejecutó el cleanup y comprobó mediante lectura posterior que la preferencia anterior quedó restaurada (o que se eliminó la fila temporal si no existía antes). La comprobación live de restauración queda validada.- La prueba autenticada Gemini/DB quedó skipped deliberadamente en este run. En el momento de registrar, `deployed-test-smoke=success` y `static-checks` seguía in_progress; no declarar aún el CI global completado.
- No se ha tocado producción, main, ni se ha activado Resend o cualquier servicio de pago. No se envió correo real.
- Próximo paso: verificar la conclusión final del job static-checks y del CI #241.

- Cierre final CI #241: workflow `51079322152` completado con conclusión global SUCCESS; `static-checks=success` y `deployed-test-smoke=success`. La prueba live de restauración y todos los controles estáticos están verdes.
- La incidencia de cleanup queda cerrada para AUTONOMIQ-TEST. No es necesario volver a ejecutar esta prueba salvo cambios futuros en el flujo de preferencias.
- Siguiente bloque de producto según hoja de ruta: revisión de robustez/i18n pendiente y continuar integración Resend en modo desactivado; no configurar credenciales ni habilitar envíos sin autorización específica.
## 54. Auditoría de cobertura i18n tras CI #241 — 2026-12-22

- Se revisó el workflow activo: `.github/workflows/autonomiq-checks.yml` ejecuta explícitamente `tests/i18n.spec.cjs` junto con AI Manager, validación de solicitudes, contrato de Edge Function y recuperación de cuenta.
- Logs de `static-checks` en CI #241 (`51079322152`) confirman que Playwright ejecutó 12 tests y terminó `12 passed (8.8s)`; el job completo terminó SUCCESS.
- La suite i18n comprueba: políticas/migración de preferencias por usuario y cinco idiomas soportados (en/es/fr/it/de); presencia de todas las claves de diccionario en los cinco idiomas; claves dinámicas; ausencia de literales ingleses en llamadas message/alert/confirm; slug correcto de la Edge Function; textos estáticos y atributos placeholder/aria-label etiquetados; y recuperación de idioma tras cerrar/iniciar sesión con mock de Supabase.
- Resultado: cobertura automatizada de i18n y su flujo principal está verde en CI. Esto no demuestra por sí solo revisión lingüística humana de la calidad de cada traducción ni cobertura de cada pantalla/estado dinámico en navegador real; mantener esos puntos como revisión funcional pendiente si se detectan textos no traducidos.- No se modificó código de producto ni datos de Supabase en esta auditoría. El test live de preferencias ya quedó validado y restauró el valor anterior.
- Próximo bloque técnico: continuar con la implementación del webhook de Resend (parser puro ya existe, pero falta endpoint público con verificación Svix, deduplicación, persistencia de eventos y transiciones monotónicas). Mantener envío desactivado; no configurar secretos ni activar proveedor sin autorización.

## 55. Correlación de correo saliente con eventos Resend — 2026-12-22

- Se actualizó `supabase/functions/_shared/resend.ts` para exigir un `outboxId` válido y enviar a Resend el tag `autonomiq_outbox_id` con el UUID de `email_outbox`. Se mantiene la cabecera de idempotencia existente.
- `supabase/functions/autonomiq-email/index.ts` pasa el ID devuelto por la RPC de claim (`claimed.email_id`) al helper de envío.
- `supabase/functions/_shared/resend_test.ts` verifica el tag y que un ID de correlación ausente se rechaza antes de cualquier llamada de red.
- Commits: helper `54c760332d93a75f91e3c0d905e1898abcc7d334`; tests `cc921dc16a371ff4b4ab4f4c163a719057aaed7e`; integración `526c85f49cb2532ae80eb529052ac647729ac477`.
- Aún no se ha creado ni desplegado el endpoint webhook ni la migración de eventos. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend y no se ha enviado correo real. El gate `RESEND_SEND_ENABLED` permanece sin activar.
- Próximo paso: comprobar CI de los commits y, si pasa, implementar la recepción pública con verificación Svix sobre el cuerpo crudo, límite de tamaño, deduplicación persistente y RPC de transición monotónica validando UUID/tag, provider email ID y destinatario. Aplicar migración solo en AUTONOMIQ-TEST tras revisión/permiso; no producción.

## 56. Verificación criptográfica de webhooks Svix — 2026-12-22

- Se añadió `supabase/functions/_shared/resend_webhook_signature.ts`, que usa la biblioteca oficial `npm:svix@2.11.2` para verificar firma y timestamp mediante `Webhook.verify(rawBody, headers)`. Se exige secreto y los tres headers `svix-id`, `svix-timestamp`, `svix-signature`; el helper falla cerrado y limita el cuerpo a 256 KB. El SDK aplica su tolerancia temporal predeterminada de cinco minutos.
- Se añadió `resend_webhook_signature_test.ts`: firma válida, modificación del cuerpo, firma inválida, secreto ausente, timestamps antiguos/futuros, headers ausentes y payload excesivo.
- Workflow actualizado para ejecutar los nuevos tests Deno.
- Commits: helper `42661d0c7fdc8343679c102e1819efab8a3b5569`; tests `515671fb72568ebc4020c658d41b8a3b172f0577`; CI `1e4b159cac75fad6c8508d5af6c6ae9260352f30`.
- CI #? run ID `51080684689`: `static-checks=success` y `deployed-test-smoke=success`. Static checks ejecutó los tests Deno de firma, validación de tipos, contratos y Playwright; todos los pasos completados correctamente.
- CI #242 run ID `51080091434` también terminó SUCCESS: correlación de outbox en envío, tests y smoke TEST. Dos runs anteriores de commits intermedios fallaron porque aún no incluían el campo requerido `outboxId`; el commit posterior integrador corrigió el contrato y pasó CI.
- Referencias oficiales consultadas: documentación Svix sobre verificación con librería oficial, cuerpo raw y tolerancia de timestamp (https://docs.svix.com/receiving/verifying-payloads/how); paquete oficial fijado a versión 2.11.2 (https://www.npmjs.com/package/svix).
- No se ha creado el endpoint público, migración de eventos, ni persistencia/deduplicación. No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend, no se ha desplegado función ni enviado correo. No se ha activado `RESEND_SEND_ENABLED`.
- Próximo paso: diseñar y probar migración/RPC service-role-only para guardar `svix-id` idempotente y reconciliar eventos con `email_outbox` usando `outboxId`, provider ID y recipient; luego crear endpoint público que verifique firma antes de parsear y persista evento atómicamente. No ejecutar migración ni desplegar sin autorización expresa.

## 57. Ledger privado de eventos webhook Resend — 2026-12-22

- Se añadió migración pendiente `supabase/migrations/202612220004_resend_webhook_events.sql` (commit `423167e51de204a32ac585e82b337dc0e88497cf`). No se ha aplicado en Supabase.
- La migración añade `email_outbox.delivery_status` separado del estado de envío y una tabla `resend_webhook_events` con `svix_id` como clave primaria para deduplicación, tipo, provider email ID, outbox UUID, fecha del evento y estado de procesamiento.
- Las RPC service-role-only registran eventos, comprueban outbox UUID + provider ID + destinatario actual, y reconcilian eventos que lleguen mientras el envío siga en estado `sending`. Estados monotónicos: delivered no retrocede a delayed/sent; bounced no se degrada a delivered; complained prevalece. El destinatario se mantiene temporalmente solo para eventos pendientes y se borra al procesar/ignorar; no se guarda el payload original.
- Tabla sin acceso para public/anon/authenticated, RLS activado, ejecución de RPC restringida a service_role. El SQL aún requiere revisión de diseño y ejecución de tests contra PostgreSQL real antes de aplicarlo.
- Se añadió `tests/resend-webhook-migration-contract.spec.cjs` (commit `91bad82beaba0a2bdd65861f2211896b8e50f2b6`) y se incorporó al workflow (commit `e7f60f879d66c23fb097a51473057646e9335374`). Primer CI del contrato falló por una aserción de test con nombre de variable incorrecto (`provider_message_id` frente a `stored_provider_id`), no por ejecución SQL. La aserción se corrigió en commit `fa13f30de99d0e661dcfb7e04dd9f7d3b878b780`; su CI está pendiente de aparecer/terminar.
- CI de la migración base (#? run `51081342096`) terminó SUCCESS en static-checks y deployed-test-smoke, pero el smoke no aplica ni ejecuta migraciones nuevas.
- Aún no existe endpoint Edge Function público, no se ha aplicado la migración, no se han configurado secretos/webhook en Resend ni activado envíos. No hay despliegue ni cambios en producción.
- Próximo paso: confirmar CI corregido; realizar revisión SQL de transacciones/privilegios/retención y agregar pruebas de transición/deduplicación. Después implementar endpoint que lea cuerpo raw, verifique Svix antes de parsear, llame la RPC de registro y, tras finalizar un envío, ejecute reconciliación de eventos pendientes. Aplicación de migración solo en AUTONOMIQ-TEST con autorización expresa.

## 58. Endpoint de recepción de webhooks Resend — 2026-12-22

- Se añadió `supabase/functions/resend-webhook/index.ts` (commit `752b35294689d0f1730368e8180f7a8509be9683`). Solo acepta POST JSON, lee el cuerpo mediante stream con límite de 256 KB, verifica Svix sobre el cuerpo raw antes de parsear, valida el evento y usa exclusivamente la service-role key en servidor para llamar a las RPC. No devuelve detalles internos.
- Se configuró `[functions.resend-webhook] verify_jwt = false` en `supabase/config.toml` (commit `8bafedcb10b111041b95e050c9ba6a3186c0ec12`), porque Resend autentica con firma Svix y no con JWT de Supabase. La firma se verifica obligatoriamente dentro de la función.
- Tras guardar un evento, el endpoint llama a `reconcile_pending_resend_events`, incluso si es un duplicado idéntico, para permitir recuperar eventos que llegaron antes de que el envío terminara. Tras finalizar un envío como `sent`, `autonomiq-email` llama también a esa RPC (commit `61fc35b00934797adb41d6feb8bcb163538a7716`). Un fallo de conciliación no provoca reenvío del correo.
- Se endureció la migración `202612220004_resend_webhook_events.sql` para guardar SHA-256 del cuerpo y rechazar un mismo `svix-id` reutilizado con un payload diferente (commit `37da9583dc1d491cd593e0c4c73af64832ce4a19`; versión SQL reconstruida y corregida en `5daaced1de50c2045842e192b52607f9eaa5b4a5`). El hash no permite reconstruir el cuerpo; no se almacena el payload raw. El parser exige ahora UUID válido en el tag outbox para evitar llamadas SQL inválidas (commit `e5a08682f6414371dc1d647f5222522d3e5ff9f3`).
- Tests de contrato añadidos para migración y endpoint, y workflow ampliado para ejecutarlos y hacer `deno check` de la nueva función. Commits de tests/workflow: `49d716e909771940d159206f74641273c2a8000f`, `fc63a456f25c591b8d35cbac1d9b58b1bb1ea6dd`, `8cfc3744d0c6f269f1d0c0f65b5697145913cfa1`, `bb5bebb00f9cc482b326d5f78f6f53b0170b2df5`, `43a7a7b36c41e59a3441b7100f8aa6ff70248558`.
- CI de iteraciones intermedias detectó errores reales en los tests de contrato (assert no importado y aserción incorrecta); se corrigieron. CI run `51084491675` terminó SUCCESS: `static-checks=success` y `deployed-test-smoke=success`. Pasaron ambos contratos de webhook, tests Deno de firma/parser, contratos de privilegios, `deno check` de las Edge Functions, validación HTML/JS y Playwright/AI Manager. El smoke TEST también pasó, pero no aplica la nueva migración ni despliega el webhook.
- No se ha aplicado la migración en Supabase, no se ha desplegado la función, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha creado endpoint en el panel de Resend ni activado `RESEND_SEND_ENABLED`. No se ha enviado correo real ni tocado producción.
- Pendiente antes de activar: CI completo verde; revisión/ejecución de migración en AUTONOMIQ-TEST solo con autorización expresa; pruebas de integración reales de webhook con evento firmado y registros de prueba; configurar el secreto y registrar endpoint en Resend únicamente con autorización. Después, verificar eventos entregados/retrasados/rebotados/quejas y retención/limpieza de eventos pendientes.


## 59. Aplicación y verificación de la migración del ledger Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario ejecutó en SQL Editor de Supabase la migración `supabase/migrations/202612220004_resend_webhook_events.sql` con el proyecto AUTONOMIQ-TEST seleccionado. Supabase devolvió `Success. No rows returned`; el resultado se confirmó después mediante consultas de solo lectura.
- Estructura: `public.resend_webhook_events` existe y `public.email_outbox.delivery_status` existe.
- Seguridad: RLS está activado en `resend_webhook_events`.
- RPC: `record_resend_webhook_event` y `reconcile_pending_resend_events` existen; `service_role` puede ejecutarlas y `authenticated` no puede ejecutarlas. No se consultaron en este bloque los privilegios de ejecución de `anon`/PUBLIC, por lo que no se amplía la conclusión más allá de los roles comprobados.
- Grants de tablas observados en `information_schema.role_table_grants`: `authenticated` conserva únicamente `SELECT` sobre `email_outbox`; `service_role` conserva los privilegios operativos completos sobre `email_outbox` y `resend_webhook_events`; para `resend_webhook_events` no aparecen grants de `anon` ni `authenticated`. El propietario `postgres` mantiene los privilegios propios de administración.
- Conclusión: la migración está aplicada en AUTONOMIQ-TEST y las estructuras, RLS y permisos consultados coinciden con el diseño esperado. Esto no demuestra todavía la recepción end-to-end de un webhook firmado ni la conciliación real de eventos.
- No se ha desplegado `resend-webhook` durante este bloque, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado un endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED` ni se ha enviado correo. No se ha tocado producción, no se ha activado facturación y no se ha hecho merge.
- Siguiente paso: auditar el estado real de la Edge Function `resend-webhook` en la rama y comparar con lo desplegado en AUTONOMIQ-TEST; después preparar un despliegue exclusivo en TEST y una prueba de webhook firmado con datos controlados. Mantener el envío saliente desactivado y no configurar secretos ni registrar el endpoint sin autorización expresa.

## 60. Preparación del despliegue controlado de resend-webhook — 2026-12-22

- Rama: `feature/auth-recovery-test`. Se creó `.github/workflows/deploy-resend-webhook-test.yml` para desplegar exclusivamente la Edge Function `resend-webhook` en AUTONOMIQ-TEST (project ref fijo `agizfwkfguahrkjxedrc`). Commit inicial del workflow: `032bbf03e4e3ef7dd7a9dc07f2c00ecf0d9ff598`.
- Se detectó una limitación de GitHub: `workflow_dispatch` no permite lanzar manualmente el workflow mientras el archivo no exista en la rama predeterminada. No se modificará `main` para resolverlo.
- Para mantener el despliegue disponible solo desde la rama de trabajo y conservar una aprobación explícita, el workflow se cambió a disparador `push` exclusivo de `feature/auth-recovery-test`, y el job solo se ejecuta cuando el mensaje del commit contiene exactamente el marcador `[deploy-resend-webhook-test]`. Commit de este hardening: `da015360725537e945ab4a8f3029f847ec55cb89`. Lectura posterior confirmó el contenido actualizado.
- Antes de desplegar, el workflow comprueba la rama, la configuración `verify_jwt = false`, la presencia del endpoint, helpers y migración. Después usa Supabase CLI y el secreto GitHub `SUPABASE_ACCESS_TOKEN`; despliega únicamente `resend-webhook` en el project ref TEST fijado. No aplica migraciones, no cambia secretos de Supabase y no configura Resend.
- Estado: workflow preparado y verificado por lectura; no se ha disparado ni probado una ejecución de despliegue. La existencia del workflow no demuestra que el secreto `SUPABASE_ACCESS_TOKEN` esté presente o sea válido.
- Seguridad: no se ha desplegado la función, no se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED`, no se ha enviado correo, no se ha tocado producción ni se ha modificado `main`.
- El usuario confirmó que el secreto GitHub Actions `SUPABASE_ACCESS_TOKEN` existe y autorizó expresamente desplegar únicamente `resend-webhook` en AUTONOMIQ-TEST. No se ha leído ni expuesto el valor del secreto.
- Este commit incluye el marcador de activación `[deploy-resend-webhook-test]`; por el diseño del workflow, al publicarse en la rama autorizada inicia el despliegue de una sola Edge Function al proyecto TEST. No aplica migraciones ni configura secretos.

## 61. Despliegue de resend-webhook en AUTONOMIQ-TEST — 2026-12-22

- El usuario confirmó la existencia del secreto GitHub Actions `SUPABASE_ACCESS_TOKEN` y autorizó expresamente desplegar únicamente la Edge Function `resend-webhook` en AUTONOMIQ-TEST. El valor del secreto no se leyó ni se expuso.
- Primer intento, run GitHub Actions `51089760103`: falló en el paso de despliegue porque Supabase CLI exigía confirmación no interactiva (`--yes`). Los controles previos de rama, configuración y archivos sí pasaron. El log confirmó que no se modificó el proyecto en ese intento.
- Se corrigió el workflow `.github/workflows/deploy-resend-webhook-test.yml` para añadir `--yes` a la orden de despliegue. Commit: `b462789b66042b123a177420f0613a0d165b1f8f`. La lectura posterior confirmó la orden actualizada.
- Segundo intento, run `51089916602`: conclusión global `success`. El log confirma: `Confirmed by --yes: Deploy 1 Function`; se cargaron `index.ts`, `_shared/resend_webhook_signature.ts` y `_shared/resend_webhook.ts`; Supabase confirmó `Deployed Functions ...: resend-webhook` para el proyecto `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST).
- Resultado: la Edge Function `resend-webhook` está desplegada en AUTONOMIQ-TEST. El despliegue no aplicó migraciones ni desplegó otras funciones. La migración de eventos ya constaba aplicada y verificada en la sección 59.
- No se ha configurado `RESEND_WEBHOOK_SECRET`, no se ha registrado el endpoint en Resend, no se ha activado `RESEND_SEND_ENABLED`, no se ha configurado `RESEND_API_KEY`/`RESEND_FROM_EMAIL` ni se ha enviado correo. Por tanto, el endpoint aún no está listo para aceptar webhooks firmados de Resend y no se ha validado recepción end-to-end. Producción y `main` permanecen intactas.
- Pendiente inmediato: comprobar el estado de CI general del commit de despliegue; después preparar, con autorización específica, la configuración del secreto de firma y una prueba controlada de webhook firmado. Mantener el envío saliente desactivado.

## 62. Prueba real de envío Resend en AUTONOMIQ-TEST — 2026-12-22

- Se confirmó la recepción en la interfaz de AUTONOMIQ-TEST del borrador de prueba con destinatario `autonomiq.contact@gmail.com`, asunto `Prueba tecnica AUTONOMIQ` y cuerpo exacto `Este es un único correo de prueba para verificar la integración de Resend con AUTONOMIQ-TEST.`.
- El usuario habilitó temporalmente el secreto `RESEND_SEND_ENABLED=true` en los Secrets de Supabase TEST para ejecutar la prueba única previamente autorizada. La Edge Function `autonomiq-email` estaba desplegada en TEST con el bloqueo temporal de un solo mensaje: comprueba destinatario vinculado, asunto, texto exacto y ausencia de HTML, y vuelve a comprobar los campos reclamados justo antes de llamar a Resend.
- AUTONOMIQ mostró `Correo enviado correctamente`. Después, el usuario aportó captura de Gmail donde aparece el mensaje recibido en la bandeja de entrada, remitente `AUTONOMIQ Test <onboarding@resend.dev>`, asunto correcto y cuerpo coincidente. Esto acredita un envío y recepción reales para este único caso de prueba.
- Alcance: valida el flujo básico de envío de un correo desde AUTONOMIQ-TEST a la cuenta de prueba. No valida campañas, envío a clientes, entregabilidad con dominio propio, reputación del remitente, respuestas entrantes ni operación de producción.
- Seguridad pendiente de cierre: tras la prueba se indicó eliminar `RESEND_SEND_ENABLED` de Supabase TEST para volver a bloquear el envío. A la hora de esta actualización, el usuario aún no ha confirmado su eliminación. No enviar más correos ni volver a pulsar aprobación. Antes de continuar con otras pruebas de envío, comprobar que el secreto está ausente.
- No se ha tocado producción, no se ha habilitado facturación ni se ha contratado un dominio. No se ha hecho merge.
- Siguiente paso: confirmar eliminación de `RESEND_SEND_ENABLED`; después mejorar el diseño visual de la tarjeta de correo y su confirmación, sin modificar la lógica de autorización, idempotencia ni el bloqueo del envío. Mantener el gate desactivado durante el rediseño.

## 63. Cierre del gate de envío tras la prueba Resend — 2026-12-22

- El usuario confirma que ha eliminado el secreto `RESEND_SEND_ENABLED` de Supabase AUTONOMIQ-TEST después de recibir el correo de prueba.
- Se registra como confirmación del usuario; no se ha consultado directamente el panel de Secrets desde esta sesión. El gate debe considerarse desactivado según esa confirmación.
- No realizar más envíos ni activar de nuevo el secreto durante el rediseño de la interfaz. Cualquier futura prueba de envío requerirá autorización específica y comprobación de destinatario/alcance.
- Siguiente paso: rediseñar la tarjeta de preparación de correo y el diálogo de confirmación, conservando el gate fail-closed, la validación del destinatario, la idempotencia y el estado de no reintentar ante resultado incierto. Mantener el trabajo en `feature/auth-recovery-test` y validar por CI; no publicar ni tocar producción sin autorización.

## 64. Rediseño de interfaz de correo y confirmación de envío — 2026-12-22

- Rama de trabajo verificada: `feature/auth-recovery-test`. Se inspeccionó el `index.html` vigente (SHA inicial `92eaed1c68b68296b55710afb67c6e7196e50e76`) y se conservaron el flujo de borrador, la carga de borradores existentes, el botón de aprobación condicionado a un borrador activo y la llamada `approve_and_send` con el ID persistido.
- Se mejoró la tarjeta de preparación de correo: jerarquía visual, icono, campos agrupados, espaciado, estados y acciones diferenciadas. Guardar/reemplazar quedan como acciones secundarias y aprobar/enviar como acción principal, manteniéndose inicialmente oculto y deshabilitado hasta que se cargue un borrador.
- Se sustituyó el `window.confirm` nativo por un diálogo HTML accesible y estilizado que muestra destinatario, asunto y contenido mediante `textContent`, con botones Cancelar y Enviar. Escape/cierre cancela por defecto. El diálogo aplica el idioma de interfaz seleccionado al abrirse y dispone de textos EN/ES/FR/IT/DE.
- La lógica de envío backend, el gate `RESEND_SEND_ENABLED`, la comprobación de destinatario/campos, la idempotencia y el tratamiento fail-closed de resultado incierto no se modificaron. No se envió ningún correo durante este rediseño. No se cambió ninguna Edge Function, migración, secreto ni proyecto Supabase.
- Commits: interfaz `71fac4de87dd4d7bbdb0f9d4c6fb62674a39106c`; corrección para aplicar idioma al abrir diálogo `d3816639346194785df6dd247b5083e035c4e160`; test de contrato `4d887a4318e8783c5a4afedf471fcb31557ce3fc`; incorporación del test al CI `ae0908ffa8f9f92aa55cf66a33e6051f4bca93f5`.
- Se añadió `tests/email-composer-ui-contract.spec.cjs` para comprobar tarjeta, destinatario de solo lectura, botón de envío oculto/deshabilitado por defecto, diálogo accesible, campos de resumen, confirmación no nativa, traducciones en cinco idiomas y conservación de la llamada al ID de borrador y del fail-closed. El workflow `.github/workflows/autonomiq-checks.yml` ejecuta el nuevo contrato.
- CI de AUTONOMIQ branch checks para commit `ae0908ffa8f9f92aa55cf66a33e6051f4bca93f5`: run `51103509868` terminó `failure` por un test antiguo que esperaba el diálogo nativo. Se corrigió el test en el commit `2534ab6139dbf4d9b83b85c956e316eda9244dcd`, y una segunda ejecución `51103970070` detectó una expectativa de email mock incorrecta. Corregida en `470952a600d7ee0a32bd9d025a2b82d2dcb3a3e5`; CI run `51104265036` terminó `success` el 2026-12-22. `static-checks` y `deployed-test-smoke` pasaron; los tests live de persistencia de preferencias y Gemini/database estaban `skipped`, no se consideran validados en esta ejecución.
- El rediseño está en el repositorio principal, rama de feature. No se ha actualizado `Autonomiq-preview/main` ni GitHub Pages; no se ha hecho merge, no se ha tocado `main` ni producción.
- Siguiente paso: comprobar resultado CI y corregir cualquier fallo. Solo después, solicitar/confirmar autorización antes de publicar la interfaz en el repositorio de preview. Mantener `RESEND_SEND_ENABLED` ausente y no realizar más envíos.

## 65. Publicación del rediseño de correo en AUTONOMIQ Preview — 2026-12-22

- El usuario autorizó expresamente actualizar únicamente `index.html` en `ikerato/Autonomiq-preview`, rama `main`, usando la versión verificada de `ikerato/Autonomiq`, rama `feature/auth-recovery-test`.
- Antes de publicar se comparó la configuración de Supabase de ambos archivos: ambos apuntaban al proyecto AUTONOMIQ-TEST `agizfwkfguahrkjxedrc`. No se cambió la URL ni la clave publicable.
- Se actualizó únicamente `index.html` en `Autonomiq-preview/main`. Commit: `2d0cebc0208417cfc26e135474d122d32ce547a1` (`Publish verified email composer redesign from TEST branch`).
- Verificación posterior mediante lectura independiente de ambos repositorios: el contenido completo de `Autonomiq-preview/main/index.html` coincide exactamente con `Autonomiq/feature/auth-recovery-test/index.html`; ambos devuelven el blob SHA `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`.
- Comprobaciones estáticas del contenido publicado: diálogo HTML personalizado presente; claves de traducción de confirmación presentes; confirmación nativa anterior eliminada del flujo de envío; URL de Supabase sigue apuntando a AUTONOMIQ-TEST.
- Alcance: solo se modificó `index.html` en el repositorio de Preview. No se modificó `main` del repositorio principal, no hubo merge, no se desplegó ninguna Edge Function, no se tocaron secretos ni ajustes de Supabase, no se enviaron correos y no se tocó producción.
- No se ejecutó una prueba visual en navegador ni una suite CI independiente en el repositorio Preview; la verificación realizada fue por commit, lectura del archivo y comparación exacta de contenido. La publicación del repositorio está confirmada; la propagación efectiva de GitHub Pages debe comprobarse aparte.
- Estado de seguridad: mantener `RESEND_SEND_ENABLED` ausente según la confirmación del usuario registrada en la sección 63. No habilitarlo ni realizar envíos sin autorización específica.
- Siguiente paso: comprobar que GitHub Pages ha propagado el commit publicado y revisar visualmente la tarjeta y el diálogo en Preview, sin activar el envío. Después continuar con la validación pendiente de `resend-webhook` (configuración de firma y prueba controlada con autorización expresa), antes de avanzar a Stripe.


## 66. Verificación visual de la tarjeta de correo en AUTONOMIQ Preview — 2026-12-22

- El usuario abrió la solicitud de prueba desde Gestor de IA y aportó una captura de la sección «Preparar correo para el cliente» en AUTONOMIQ Preview.
- Evidencia visual confirmada en la captura: tarjeta y jerarquía visual cargadas; destinatario, asunto y contenido visibles; aviso «Guarda un borrador para revisarlo. No se enviará nada.»; botón «Guardar borrador» presente.
- Esta comprobación confirma que GitHub Pages está sirviendo la interfaz actualizada al menos en la vista de preparación de correo observada por el usuario. No se ha comprobado visualmente el diálogo de confirmación previo al envío.
- No se pulsó «Guardar borrador», «Aprobar y enviar» ni se marcó ninguna solicitud como revisada. No se modificaron datos ni se envió correo en esta comprobación.
- El código mantiene el botón de aprobación oculto hasta que exista un borrador activo; el diálogo personalizado está presente en index.html, pero su apertura visual queda pendiente de una prueba controlada. Mantener el gate RESEND_SEND_ENABLED ausente y no realizar envíos.
- Siguiente paso: continuar la validación técnica de resend-webhook sin registrar endpoint en Resend ni activar secretos de envío. Cualquier prueba que requiera configurar RESEND_WEBHOOK_SECRET o enviar un evento de prueba se delimitará y pedirá autorización específica antes de modificar configuración externa.


## 67. Auditoría técnica de resend-webhook tras la verificación visual — 2026-12-22

- Rama verificada: feature/auth-recovery-test. HEAD leído desde GitHub: `08523248d0faba0c56ac609ac0bcbfc70e177ac5` (actualización documental de la sección 66). No se modificó código de aplicación en este bloque.
- Se releyeron `supabase/functions/resend-webhook/index.ts`, `supabase/functions/_shared/resend_webhook_signature.ts`, `supabase/functions/_shared/resend_webhook.ts`, `supabase/config.toml`, la migración `202612220004_resend_webhook_events.sql`, los contratos de endpoint/migración y el workflow de despliegue TEST.
- Revisión de código: endpoint solo POST y JSON; límite de cuerpo de 256 KB; verifica firma Svix sobre el cuerpo raw antes de parsear JSON; rechaza secreto/firma ausente o inválida; valida tipos de evento y correlación; persiste ID Svix y hash SHA-256; trata duplicados de forma idempotente y conflictos de mismo ID con cuerpo distinto como 409; reconcilia eventos tempranos; usa service role solo en servidor. Configuración de Supabase mantiene `verify_jwt = false` para el callback firmado por proveedor.
- Revisión de migración: ledger con `svix_id` único, RLS habilitado, acceso revocado a `public`/`anon`/`authenticated`, permisos concedidos a `service_role`, funciones privilegiadas con `search_path` fijado, correlación con outbox/cliente y limpieza del email temporal después de procesar. La migración figura como aplicada y verificada en la sección 59; no se volvió a ejecutar ni modificar.
- Despliegue TEST: el workflow run `51089916602` terminó `success`; sus pasos confirmaron despliegue de una única función `resend-webhook` al proyecto `agizfwkfguahrkjxedrc`. No se desplegó ninguna función adicional en este bloque.
- CI del código funcional `470952a600d7ee0a32bd9d025a2b82d2dcb3a3e5`: run `51104265036` terminó `success`. Pasaron contratos de migración y endpoint, tests unitarios Deno de seguridad/webhook/firma, verificación de privilegios, `deno check` de Edge Functions, validación de HTML/JS y pruebas Playwright de navegador/AI Manager; también pasó el smoke test live de Edge Functions en AUTONOMIQ-TEST. Persistencia de preferencias y Gemini/database E2E quedaron `skipped`, no se consideran validados.
- El workflow de despliegue de webhook aparece `skipped` para el commit `470952a6` porque ese commit no llevaba el marcador de despliegue; esto no revierte el despliegue previo confirmado por el run `51089916602`.
- Límites de esta auditoría: no se pudo inspeccionar directamente el valor/estado de `RESEND_WEBHOOK_SECRET` desde GitHub ni desde Supabase en esta sesión; el registro previo indica que todavía no estaba configurado. No se registró endpoint en Resend, no se envió evento, no se activó `RESEND_SEND_ENABLED`, no se tocaron secretos, no se hicieron llamadas de escritura a Supabase ni se tocó producción.
- Conclusión: el código, los contratos y el despliegue de `resend-webhook` en TEST están verificados por revisión y CI; falta la configuración de firma y una prueba real de recepción firmada para cerrar el circuito Resend.
- Siguiente paso: cuando el usuario autorice esa fase, configurar `RESEND_WEBHOOK_SECRET` en Supabase AUTONOMIQ-TEST y registrar el endpoint en Resend, manteniendo el envío saliente desactivado. Después ejecutar una prueba de webhook controlada (evento de prueba o reenvío) y comprobar persistencia/estado en TEST. No hacerlo sin autorización específica porque implica modificar secretos y configuración externa.


## 68. Autorización para configurar firma de Resend y limitación de acceso — 2026-12-22

- El usuario autorizó expresamente configurar `RESEND_WEBHOOK_SECRET` y registrar el webhook en Resend/Supabase AUTONOMIQ-TEST, con los envíos salientes desactivados y sin tocar producción.
- Antes de actuar se inspeccionaron las herramientas conectadas disponibles. En esta sesión no hay acciones operativas de Supabase ni Resend conectadas. La conexión de Supabase aparece como disponible pero no instalada/conectada en ChatGPT; además, la API de GitHub disponible permite leer y editar contenido del repositorio, pero excluye los endpoints de secretos de Actions. No se puede escribir un secreto de Edge Function ni registrar un endpoint en la cuenta Resend de forma segura desde las herramientas actuales.
- No se intentó simular la configuración mediante código, commits, variables del repositorio ni peticiones no autorizadas. No se generó, mostró ni almacenó ningún secreto. No se modificó Supabase, Resend, GitHub Secrets ni producción.
- Endpoint de destino confirmado por el código desplegado: `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`. La función requiere `RESEND_WEBHOOK_SECRET` con el valor de firma Svix que entrega Resend al crear el webhook. Eventos aceptados por el parser/contrato: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`.
- Estado: autorización concedida, ejecución bloqueada por falta de conexión operativa segura a Supabase/Resend. Los envíos salientes continúan desactivados (`RESEND_SEND_ENABLED` no se habilita).
- Siguiente paso: conectar Supabase en ChatGPT o abrir el panel de Supabase AUTONOMIQ-TEST y Resend para completar la configuración guiada. No pegar claves ni secretos en el chat. Una vez conectado el acceso adecuado, volver a verificar proyecto y entorno antes de escribir el secreto y registrar el endpoint.


## 69. Recepción de eventos Resend confirmada en AUTONOMIQ-TEST — 2026-12-22

- El usuario aportó captura del panel de Resend del webhook existente `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`, con estado `Enabled` y creado aproximadamente una hora antes de la comprobación.
- El detalle del webhook muestra `email.sent` y `email.delivered`, además de otros tres eventos ocultos tras el indicador `+3`. El número total coincide con los cinco tipos admitidos por el contrato de la Edge Function, aunque la captura no permite verificar individualmente los tres nombres ocultos.
- El historial visible contiene un evento `email.delivered` y otro `email.sent`, ambos con estado `Success`, HTTP `200 - OK` y una respuesta `{"received":true,"outcome":"applied"}`. Esto confirma recepción y aplicación satisfactoria de esos dos eventos en el endpoint de AUTONOMIQ-TEST.
- La captura incluye datos de un correo de prueba de AUTONOMIQ (`AUTONOMIQ Test <onboarding@resend.dev>`; asunto `Prueba tecnica AUTONOMIQ`). No se repitió el envío ni se pulsó Replay durante esta comprobación.
- El Signing Secret aparece enmascarado en el panel; no se copió, reveló ni modificó. La respuesta 200/applied es evidencia funcional de que la firma del evento inspeccionado fue aceptada por la función.
- El intento de crear un webhook adicional mostró el límite de endpoints del plan. Se canceló el formulario y se localizó el webhook existente; no se contrató ni actualizó ningún plan y no se creó un segundo endpoint.
- No se cambió código, migraciones, secretos, configuración de Supabase ni configuración del webhook durante esta comprobación. No se activó `RESEND_SEND_ENABLED` ni se tocó producción.
- Estado: recepción de eventos Resend en AUTONOMIQ-TEST confirmada para `email.sent` y `email.delivered`. Pendiente inspeccionar de forma segura los tres eventos restantes, verificar la persistencia/estado resultante en TEST y comprobar el gate de envío saliente permanece desactivado antes de cualquier prueba futura de envío.
- Siguiente paso: auditar en TEST los registros de eventos/outbox asociados a los IDs ya procesados, sin reejecutar ni enviar correos. Mantener el webhook existente, no crear otro endpoint y no exponer el Signing Secret.

## 70. Estado de entrega de Resend verificado en email_outbox — 2026-12-22

- En Supabase Table Editor, proyecto AUTONOMIQ-TEST (agizfwkfguahrkjxedrc), se inspeccionó la tabla resend_webhook_events: dos filas para el mismo outbox_id, con eventos email.sent y email.delivered, y el mismo provider_email_id.
- En email_outbox, el registro correspondiente (asunto Prueba tecnica AUTONOMIQ) muestra status=sent, delivery_status=delivered, attempt_count=1, last_error=NULL; provider_message_id coincide con el identificador de proveedor registrado en los eventos. updated_at es posterior a la creación/recepción de los eventos.
- Un segundo registro (asunto Prueba de reemplazo AUTONOMIQ) permanece status=draft, delivery_status=unknown, attempt_count=0, sin provider_message_id, coherente con un borrador no enviado.
- Resultado: recepción, persistencia y actualización del estado de entrega quedan verificadas para el correo de prueba en AUTONOMIQ-TEST. No se modificaron filas ni se repitieron envíos.
- Límites de esta comprobación: solo se observaron los eventos email.sent y email.delivered; no se probaron rebotes, quejas ni retrasos. No se comprobó aquí el valor de RESEND_SEND_ENABLED ni se habilitó el envío saliente. Producción no fue tocada.
- Siguiente paso: auditar el gate de envío saliente y las pruebas/contratos de Resend antes de considerar cerrada la integración; mantener los envíos desactivados hasta autorización explícita.

## 71. Auditoría estática del gate de envío saliente Resend — 2026-12-22

- Rama inspeccionada: feature/auth-recovery-test. Se leyeron autonomiq-email/index.ts, _shared/resend.ts y _shared/resend_test.ts.
- autonomiq-email comprueba isResendSendEnabled(RESEND_SEND_ENABLED) antes de leer la clave del proveedor, reclamar el borrador o llamar a Resend. Si el gate no está habilitado devuelve HTTP 503 con Email sending is disabled.
- _shared/resend.ts habilita únicamente con el valor literal exacto true. undefined, cadena vacía, false, mayúsculas y espacios antes/después fallan de forma cerrada.
- Las pruebas Deno existentes cubren esos valores, ausencia de API key sin llamada de red, contenido incompleto sin llamada de red, validación de idempotencia/correlación y tratamiento de errores del proveedor. En este bloque se inspeccionó el código de pruebas, pero no se ejecutó Deno localmente ni se obtuvo una nueva ejecución CI.
- La función contiene además un bloqueo temporal de un único mensaje de prueba, que compara destinatario, asunto y texto guardados en la base de datos antes del envío. No se modificó ni se eliminó ese bloqueo.
- Límite importante: esta auditoría del código no permite conocer el valor real de RESEND_SEND_ENABLED en los secretos del proyecto AUTONOMIQ-TEST ni demostrar por sí sola qué versión está desplegada ahora. No se leyó ni modificó ningún secreto, no se invocó la función, no se envió correo y no se tocó producción.
- Estado: protección fail-closed confirmada en el código fuente; configuración efectiva del entorno y versión desplegada pendientes de verificación segura.
- Siguiente paso: verificar desde Supabase AUTONOMIQ-TEST el estado de despliegue y la configuración de la variable sin revelar su valor. Mantener el gate desactivado; no habilitar envíos reales.

## 72. Comprobación manual de secretos Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario confirma desde Supabase > Edge Functions > Secrets que `RESEND_WEBHOOK_SECRET` aparece en la lista. Su valor no se mostró ni se copió al chat.
- El usuario confirma que `RESEND_SEND_ENABLED` no aparece en la lista de secretos.
- Según el código inspeccionado en la sección 71, el gate solo se considera habilitado cuando la variable vale exactamente `true`; si está ausente, el envío saliente queda bloqueado con respuesta 503 antes de llamar a Resend.
- Esta comprobación confirma ausencia de la variable en la lista visible, pero no verifica por sí sola la versión desplegada de `autonomiq-email`. No se creó la variable, no se cambió ningún secreto, no se ejecutó la función y no se envió ningún correo.
- El webhook de Resend figura previamente como Enabled y el usuario mostró eventos `email.sent` y `email.delivered` con HTTP 200 y resultado `applied` en el ledger de TEST (secciones anteriores). No se repitió el replay.
- Siguiente paso: mantener `RESEND_SEND_ENABLED` ausente y verificar en Edge Functions el despliegue actual de `autonomiq-email`/`resend-webhook`; no activar envíos salientes.


## 73. Verificación visual de despliegues Resend en AUTONOMIQ-TEST — 2026-12-22

- El usuario aportó captura de Supabase > Edge Functions > `autonomiq-email` > Overview. La pantalla muestra la URL `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/autonomiq-email`, último despliegue aproximado de una hora, 2 invocaciones desde el despliegue, tasas 4XX/5XX de 0 % y mensaje de ausencia de errores en las últimas 24 horas.
- El usuario aportó captura equivalente de `resend-webhook` > Overview. La pantalla muestra la URL `https://agizfwkfguahrkjxedrc.supabase.co/functions/v1/resend-webhook`, último despliegue aproximado de dos horas, 2 invocaciones desde el despliegue, tasas 4XX/5XX de 0 % y mensaje de ausencia de errores en las últimas 24 horas.
- Ambas URLs corresponden al proyecto AUTONOMIQ-TEST (`agizfwkfguahrkjxedrc`). Las capturas confirman que las dos funciones están desplegadas y que el panel no registra errores en el intervalo mostrado; no demuestran por sí solas el contenido/versionado exacto del despliegue ni habilitación de envío saliente.
- Correlacionando con las secciones 69–72, `resend-webhook` ya tiene recepción y aplicación verificadas para `email.sent` y `email.delivered`, con estado `delivered` reflejado en `email_outbox`.
- No se pulsó Test, no se invocaron funciones manualmente, no se modificaron secretos ni configuración, no se enviaron correos y no se tocó producción. `RESEND_SEND_ENABLED` permanece ausente según la comprobación manual anterior; no habilitarlo.
- Siguiente paso: mantener los envíos salientes bloqueados. La verificación de Overview de ambas funciones queda registrada; no repetir capturas salvo que cambie el despliegue o aparezca un error. Antes de avanzar a Stripe, decidir si se cierra Resend con los eventos ya probados o si se autorizan pruebas controladas adicionales de eventos no cubiertos (delayed, bounced, complained), siempre solo en TEST.


## 74. Verificación de suscripción de eventos del webhook Resend — 2026-12-22

- El usuario aportó captura del detalle del webhook existente en Resend, con estado `Enabled`, endpoint de AUTONOMIQ-TEST y el desplegable `+3` abierto.
- Quedan identificados los cinco eventos suscritos: `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced` y `email.complained`. Coinciden con los cinco tipos admitidos por el código revisado de `resend-webhook`.
- La recepción y aplicación real siguen demostradas únicamente para `email.sent` y `email.delivered` (HTTP 200, `outcome: applied`, y estado `delivered` persistido en `email_outbox`, secciones 69–70). La captura de suscripciones no demuestra procesamiento real de `email.delivery_delayed`, `email.bounced` ni `email.complained`.
- No se modificó el webhook, no se pulsó Replay, no se expuso el Signing Secret, no se enviaron correos y no se tocó producción.
- Conclusión: configuración de suscripción del webhook verificada para los cinco eventos; circuito de recepción/persistencia probado parcialmente para `sent` y `delivered`. Mantener `RESEND_SEND_ENABLED` ausente y el envío saliente bloqueado.
- Siguiente paso: considerar cerrada la configuración básica de Resend, dejando explícitamente pendiente la prueba controlada de los tres eventos no ejercitados. Antes de avanzar a Stripe, comprobar si el usuario quiere realizar esas pruebas adicionales en TEST; no generarlas mediante envíos reales ni cambiar el gate de envío sin autorización específica.


## 75. Inicio del bloque Stripe — auditoría de estado en repositorio (2026-12-22)

- El usuario autorizó iniciar el bloque Stripe con presupuesto 0 €, únicamente en AUTONOMIQ-TEST; no se autoriza activar pagos reales, contratar servicios, introducir tarjetas ni tocar producción.
- Rama comprobada: `feature/auth-recovery-test`; HEAD antes de esta actualización: `488fa0ac6bd05eeec81982debd13c1026b06ab46`.
- Se inspeccionó el árbol completo del repositorio en esa rama buscando rutas relacionadas con Stripe, pagos, billing, suscripciones, checkout e invoices. No hay funciones, migraciones, workflows ni tests Stripe existentes.
- Se revisó `index.html`: no contiene referencias a Stripe, pagos, suscripciones o checkout. `supabase/config.toml` tampoco contiene configuración Stripe.
- Se revisó `supabase/migrations/202612200002_test_environment_baseline.sql`: el esquema base incluye `companies`, `customers`, `service_requests` y `appointments`, con RLS por propietario/empresa; no define clientes Stripe, suscripciones, productos, precios, facturas ni eventos de webhook.
- No existe `package.json` en la raíz (la consulta devolvió 404); no se asume una dependencia Stripe ya instalada.
- Resultado: Stripe no está integrado todavía en el código de esta rama. No se hicieron cambios de aplicación, no se crearon secretos ni recursos Stripe, no se aplicaron migraciones, no se ejecutaron cobros ni se tocó Supabase/producción.
- Decisión técnica inicial: diseñar una integración de suscripciones con Stripe en modo test, usando Edge Functions y webhooks firmados; el navegador nunca recibirá la secret key. Persistencia multi-tenant vinculada a `companies`, RLS para lectura de estado y cambios de suscripción únicamente desde eventos verificados del proveedor. No crear ni activar recursos de Stripe ni desplegar hasta revisar contratos, seguridad e idempotencia.
- Siguiente paso: auditar el modelo de empresa/autenticación y los patrones actuales de Edge Functions/migraciones para definir el esquema mínimo y los contratos de checkout/webhook en TEST, sin pedir todavía claves ni modificar servicios externos.


## 76. Auditoría de autenticación, tenancy y patrones Edge Functions para Stripe — 2026-12-22

- Revisados `index.html`, `supabase/functions/_shared/security.ts`, `autonomiq-ai/index.ts`, `autonomiq-email/index.ts`, `resend-webhook/index.ts`, `supabase/config.toml` y migraciones baseline/webhook.
- Autenticación actual: cliente Supabase en navegador; Edge Functions de usuario (`autonomiq-ai`, `autonomiq-email`) exigen `Authorization` y validan sesión mediante `supabase.auth.getUser()`. El webhook de proveedor (`resend-webhook`) no usa JWT de usuario y verifica firma Svix antes de procesar; `verify_jwt=false` solo para ese endpoint.
- Tenancy: `companies.owner_id` referencia `auth.users`; RLS limita lectura/actualización de empresa al propietario y el acceso a customers/requests/appointments se valida mediante `companies.owner_id = auth.uid()`. El frontend obtiene la empresa visible con `select('id,name').limit(1).maybeSingle()` y conserva `currentCompany.id`; el alta de empresa asigna `owner_id` desde el usuario autenticado. La interfaz actual parece operar con una empresa seleccionada implícita, aunque la tabla no impone unicidad de empresa por propietario.
- Patrones seguros reutilizables: credenciales de servidor leídas desde `Deno.env`; cliente Supabase de usuario para operaciones bajo RLS; cliente service-role solo dentro de funciones servidor y para RPC privilegiadas; webhook Resend con firma, límite de cuerpo, ledger idempotente y reconciliación.
- `supabase/config.toml` actualmente solo desactiva `verify_jwt` para `resend-webhook`; no hay configuración Stripe.
- Implicación para Stripe: el modelo debe vincular un `stripe_customer_id` y una suscripción a `company_id`, nunca confiar en `company_id`, precio, importe ni estado enviado por el navegador. Checkout debe exigir sesión válida y verificar propiedad de empresa; el webhook Stripe debe verificar firma sobre el cuerpo raw, registrar `event.id` único y aplicar transiciones idempotentes. La clave secreta y el webhook secret permanecen solo en Edge Function secrets. La lectura del estado por el dashboard debe estar protegida por RLS.
- Riesgo de diseño pendiente: no se ha decidido formalmente si se permitirá más de una empresa por usuario ni los estados comerciales/trial. No añadir restricciones de unicidad ni reglas de negocio hasta cerrar esos supuestos. Recomendación inicial para MVP: una suscripción por empresa, con Stripe Customer persistente por empresa y catálogo/precios definidos exclusivamente en servidor.
- No se modificó código de aplicación, no se creó migración, no se añadieron dependencias ni secretos, no se llamó a Stripe ni se cambió Supabase. Sin despliegues ni operaciones económicas.
- Siguiente paso: fijar el alcance de producto mínimo para Stripe (suscripción mensual/anual y qué estado de suscripción permite acceso) antes de diseñar las tablas y contratos. Mantener TEST y modo de prueba; no usar datos de tarjeta reales.


## 77. Decisión de modalidades comerciales Stripe — 2026-12-22

- El usuario acepta ofrecer dos modalidades de suscripción para AUTONOMIQ: mensual y anual.
- No se han definido importes, moneda comercial final, duración del periodo de prueba ni reglas de acceso por estado. No crear Products/Prices ni configurar trials en Stripe hasta contar con decisiones explícitas y autorización para operar el panel en modo test.
- Diseño técnico deberá parametrizar dos Price IDs distintos en secretos/configuración de TEST; el navegador no podrá elegir importes ni enviar IDs arbitrarios. El backend mapeará un selector cerrado (`monthly`/`annual`) a Price IDs configurados en servidor.
- Se mantiene presupuesto 0 €, Stripe exclusivamente en modo test, sin pagos reales, sin contratar planes y sin tocar producción.
- Siguiente paso: diseñar y revisar el esquema de persistencia multi-tenant, la función autenticada de creación de Checkout y el webhook firmado/idempotente; definir por separado qué estados permiten acceso antes de aplicar cambios.


## 78. Diseño técnico propuesto de Stripe para AUTONOMIQ-TEST — 2026-12-22

### Modelo de datos propuesto (aún no aplicado)
- `company_billing`: una fila por empresa (`company_id` PK/FK), `stripe_customer_id` único nullable, `stripe_subscription_id` único nullable, `stripe_price_id`, `plan_interval` (`monthly`/`annual`), `subscription_status` con CHECK cerrado, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `created_at`, `updated_at`. No almacenar datos de tarjeta ni información bancaria.
- `stripe_webhook_events`: ledger de eventos con `stripe_event_id` UNIQUE, `event_type`, `payload_sha256`, `processed_at`, `processing_status`/error técnico acotado y timestamps. Evitar guardar el payload completo si no es necesario; minimizar datos personales.
- RLS: propietario de `companies` puede leer su propia fila de billing mediante relación `company_id`; ningún cliente puede insertar/modificar billing ni eventos directamente. Escrituras exclusivamente mediante Edge Functions/RPC servidor con privilegios mínimos. Revocar grants públicos/anon/authenticated para ledger; no exponer secretos.

### Contratos Edge Function propuestos
- `stripe-create-checkout`: POST autenticado. Valida JWT con `auth.getUser()`, acepta solo `plan_interval` cerrado (`monthly` o `annual`), obtiene empresa desde DB bajo RLS y verifica `owner_id`; recupera/crea Stripe Customer de forma idempotente y usa Price ID configurado en servidor. No aceptar importe, moneda, `customer_id`, `company_id`, URL arbitraria ni Price ID desde navegador. Devuelve únicamente URL de Checkout validada y referencia no sensible.
- `stripe-webhook`: POST público con `verify_jwt=false` solo porque Stripe autentica mediante firma. Lee raw body con límite estricto, verifica `Stripe-Signature` usando endpoint secret antes de parsear; inserta `event.id` en ledger con unicidad; procesa transiciones idempotentes y detecta mismo ID con hash distinto. Nunca confiar en metadata sin contrastar Customer/Subscription/empresa persistidos. Responder 2xx solo tras persistencia/gestión fiable; errores transitorios 5xx para reintento.
- Eventos mínimos a manejar: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Validar relación customer/subscription y Price ID esperado en cada evento.
- Secretos previstos solo en Supabase TEST: `STRIPE_SECRET_KEY` (clave `sk_test_`), `STRIPE_WEBHOOK_SECRET` (`whsec_`), `STRIPE_PRICE_MONTHLY_ID`, `STRIPE_PRICE_ANNUAL_ID`, más URL/redirects fijos permitidos. Nunca ponerlos en HTML, repositorio, logs o respuestas.

### Seguridad y límites operativos
- Stripe en test mode; cero pagos reales, cero upgrades de plan, cero servicios de pago. No usar tarjetas reales. No desplegar ni crear productos/precios/webhooks hasta autorización específica del usuario.
- Checkout y Customer creation con idempotency keys derivadas de empresa y operación; una suscripción por empresa en MVP. Bloquear checkout duplicado si ya hay suscripción activa o sesión pendiente válida.
- Validar allowlist de URLs de éxito/cancelación; CORS restringido a orígenes de la app; rate limit/anti-abuso en backend; logs sin PII ni secretos.
- Mantener separación TEST/producción y comprobar `project_ref` antes de cualquier operación futura. No aplicar migraciones fuera de TEST.

### Decisión funcional que falta
- El usuario aceptó modalidades mensual y anual, pero no se han definido precio, moneda, trial ni política de acceso por estado. Propuesta pendiente de aprobación: `active` y `trialing` permiten acceso; `past_due` dispone de periodo de gracia configurable; `unpaid`, `canceled` e `incomplete_expired` no permiten acceso; `incomplete`/`incomplete` checkout permanecen pendientes. No implementar entitlement hasta aprobación.

### Estado de ejecución
- Diseño documentado únicamente; no se crearon archivos ni migraciones, no se instalaron dependencias, no se crearon recursos Stripe, no se añadieron secrets, no se desplegó ninguna función y no se cambió Supabase.
- Siguiente paso: confirmar política de acceso y si se desea trial antes de implementar migración, funciones y tests locales/CI.


## 79. Política comercial y de acceso recomendada para Stripe — 2026-12-22

- El usuario delega la elección de la política de prueba y acceso buscando maximizar conversión sostenible y rentabilidad; no ha autorizado fijar importes ni activar cobros.
- Recomendación de producto para validar en MVP: prueba gratuita de 14 días sin tarjeta al registrarse (reduce fricción inicial y permite demostrar valor); al terminar, solicitar elección de plan mensual/anual y método de pago para continuar. No iniciar cobro automático sin consentimiento claro.
- Estados y acceso: `trialing` y `active` permiten acceso; `past_due` conserva acceso durante una gracia de 7 días desde el primer impago para recuperación; al superar la gracia sin pago, restringir funciones de pago y permitir acceso limitado a facturación/exportación/soporte; `unpaid` bloquea funciones de pago; `incomplete`/`incomplete_expired` no conceden acceso de suscripción; `canceled` conserva acceso hasta `current_period_end` si la cancelación es al final del periodo ya pagado, y se restringe inmediatamente solo cuando el proveedor confirme cancelación efectiva sin periodo vigente. No tratar el estado `cancel_at_period_end=true` como cancelado antes de la fecha fin.
- Trial: una prueba por empresa en MVP, con control servidor para evitar reinicios abusivos; la política de elegibilidad debe ser transparente. No solicitar tarjeta durante el trial inicial; al convertir, Checkout recoge el método de pago.
- Retención y recuperación: enviar avisos previos al fin del trial y durante la gracia por canales consentidos; reintentos de cobro los gestiona Stripe según configuración revisada; no duplicar cobros desde AUTONOMIQ. Cancelación sencilla y confirmación clara.
- Monetización: no fijar precios sin entrevistas/validación de disposición a pagar, coste variable por uso (IA/correo/WhatsApp), segmento objetivo y comparación competitiva actual. Evaluar margen bruto por plan y limitar/medir consumo para evitar que clientes intensivos generen pérdidas. El precio anual podrá ofrecer incentivo moderado frente a 12 mensualidades, pero el descuento debe calcularse después de conocer costes y precio objetivo.
- Esta es una recomendación estratégica inicial, no una garantía de que sea la mejor política del mercado ni de rentabilidad. Debe validarse con métricas de activación, conversión trial→paid, churn, recuperación de impagos, ARPA y margen bruto.
- Se mantiene Stripe TEST, presupuesto 0 €, sin productos/precios creados, sin secretos, sin despliegues ni cobros; producción intacta. La implementación debe seguir pendiente hasta traducir esta política en reglas testeables y confirmar requisitos legales/fiscales aplicables.
- Siguiente paso: implementar primero el esquema de billing y los tests de política de acceso en la rama de trabajo, sin conectar Stripe ni crear recursos externos; revisar resultados antes de añadir Checkout/webhook.


## 80. Primera base de facturación Stripe — esquema y política testeable (2026-12-22)

### Rama, commits y archivos
- Repositorio: `ikerato/Autonomiq`; rama: `feature/auth-recovery-test`.
- Último commit de este bloque: `426ae5599769b1b3bb15d43b799d3b965bdb417c`.
- `supabase/migrations/202612220005_company_billing.sql`: nueva tabla `company_billing`, una fila por empresa, IDs Stripe únicos y nullable, modalidad mensual/anual, estado controlado, fechas del trial, inicio de impago, periodo vigente y cancelación al final del periodo.
- La migración activa RLS, permite al propietario de la empresa únicamente SELECT de su fila y revoca escrituras de `public`, `anon` y `authenticated`; `service_role` conserva privilegios de servidor.
- `supabase/functions/_shared/billing.ts`: helper puro de política de acceso, sin llamadas a Stripe ni Supabase. Devuelve acceso completo, gracia, limitado o ninguno a partir de estado y fechas confiables.
- `supabase/functions/_shared/billing_test.ts`: pruebas Deno para trial de 14 días (fecha de fin suministrada), acceso activo, gracia de 7 días, cancelación al final del periodo y cierre seguro para estados sin acceso.
- `tests/company-billing-migration-contract.spec.cjs`: contrato estático de estructura, RLS y privilegios de la migración.
- `.github/workflows/autonomiq-checks.yml`: incorpora el contrato SQL, la suite Deno de billing y el type-check del helper a CI.

### Política reflejada en el helper
- `trialing`: acceso completo solo si existe `trial_ends_at` y el trial no ha expirado; si falta la fecha, falla cerrado.
- `active`: acceso completo.
- `past_due`: gracia de 7 días desde `past_due_since`; sin fecha fiable o tras la gracia, acceso limitado.
- `canceled`: conserva acceso únicamente si `cancel_at_period_end=true` y el periodo actual sigue vigente.
- `not_started`, `unpaid`, `incomplete`, `incomplete_expired` y `paused`: sin acceso de suscripción.
- La prueba de 14 días no se calcula ni se inicia todavía en el alta de empresa: el helper consume fechas persistidas confiables. La elegibilidad de una sola prueba por empresa aún requiere un mecanismo servidor y debe diseñarse antes de activar trial real.

### Validación y límites
- Se verificó por lectura el contenido de los archivos creados y el diff del último commit. No se ha ejecutado aún la suite Deno/Node en un runner ni se ha confirmado el resultado de GitHub Actions; CI queda pendiente de resultado.
- No se ha conectado este helper al frontend ni a una Edge Function; por tanto, todavía no aplica restricciones de acceso en la aplicación.
- La migración está únicamente en el repositorio. No se ha aplicado en AUTONOMIQ-TEST ni en producción.
- No se añadieron dependencias, claves, secrets, productos/precios, webhooks ni recursos Stripe. No se llamó a Stripe, no se realizaron pagos y no se desplegó ninguna función.
- Riesgo pendiente: la política de trial único por empresa no queda garantizada solo por esta tabla, porque eliminar una empresa elimina su fila; diseñar control antifraude/retención de elegibilidad sin guardar datos innecesarios. Revisar también el comportamiento ante cambios de estado fuera de orden antes del webhook.

### Siguiente paso
- Obtener el resultado CI de `426ae5599769b1b3bb15d43b799d3b965bdb417c`; corregir cualquier fallo antes de avanzar.
- Después revisar la idempotencia y elegibilidad del trial y diseñar el ledger `stripe_webhook_events` y la función autenticada de Checkout, manteniendo todo sin conexión externa y sin desplegar. La migración solo se aplicará en AUTONOMIQ-TEST tras revisión y autorización explícita.



## 81. Stripe — trial persistente, ledger de webhooks y CI verificado (2026-12-22)

### Cambios en repositorio
- Rama de trabajo: `feature/auth-recovery-test`. Commit de código/CI del bloque: `fe1aa4195ea31f2b81b8a16cf6ff12fbbd9cef54`.
- `supabase/migrations/202612220006_stripe_trial_and_webhook_ledger.sql`: añade `company_trial_claims`, independiente de la fila de empresa y con clave única por `owner_id`; eliminar/recrear una empresa no borra el derecho ya consumido. La política resultante es una prueba por cuenta propietaria. La fila se elimina al borrar la cuenta Auth.
- La misma migración añade `stripe_webhook_events`, con ID de evento único, tipo, objeto, hash SHA-256, fecha del evento, estado, contador de intentos y marcas de procesamiento. No persiste el payload completo.
- RPCs privilegiadas disponibles solo para `service_role`: reclamar trial, registrar evento/detectar reutilización de ID con contenido distinto, reclamar procesamiento con bloqueo de fila y lease de 5 minutos, y finalizar mediante token de intento para impedir que un worker antiguo finalice el intento más reciente.
- `tests/stripe-trial-webhook-migration-contract.spec.cjs`: verifica contrato de tablas, persistencia de elegibilidad, hash, bloqueo, lease, fencing token y privilegios.
- `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato estático en CI.

### Validación CI
- GitHub Actions run ID `51117562884`, commit `fe1aa4195ea31f2b81b8a16cf6ff12fbbd9cef54`: `static-checks=success` y `deployed-test-smoke=success`.
- El contrato Stripe nuevo pasó. También pasaron contratos Resend/billing, tests de seguridad Deno, type-check, validaciones HTML/JS, AI Manager y Playwright/browser validation.
- Smoke live de AUTONOMIQ-TEST pasó. La prueba live de preferencias y la integración Gemini fueron omitidas deliberadamente en este run.
- CI valida tests y contratos estáticos; no demuestra que la migración se haya aplicado ni que las RPCs se hayan ejecutado en PostgreSQL.

### Riesgos y decisiones pendientes
- La protección implementada es por cuenta propietaria, no por identidad de empresa. Es más restrictiva que “una vez por empresa” si un propietario gestiona varias empresas; revisar este supuesto antes de activar trial real y comunicar la política con transparencia.
- El ledger hace idempotente la recepción del mismo evento y evita workers concurrentes para ese evento. **Todavía no resuelve el orden entre eventos distintos de una misma suscripción**. No usar `event.created` como única garantía de orden.
- Siguiente diseño: serializar reconciliación por suscripción y, al recibir un evento válido, consultar el estado canónico actual de la suscripción desde Stripe antes de actualizar `company_billing`. Aplicar cambios bajo bloqueo transaccional y validar que Customer/Subscription/Price pertenecen a la empresa esperada. No desplegar ni llamar a Stripe hasta revisar implementación.
- No se ha aplicado ninguna migración en AUTONOMIQ-TEST ni producción. No se han creado productos, precios, webhooks ni claves Stripe; no se ha desplegado función ni realizado pagos. No se ha tocado producción.
- La actualización de este documento registra solo los resultados verificados en GitHub. Próximo paso: implementar y probar reconciliación ordenada por suscripción; después diseñar Checkout autenticado. La aplicación de migraciones en TEST requiere autorización específica previa.



## 82. Stripe — reconciliación serializada por suscripción (2026-12-22)

### Diseño y archivos
- Rama: `feature/auth-recovery-test`.
- `supabase/migrations/202612220007_stripe_subscription_reconciliation.sql`: incorpora una cola durable por `stripe_subscription_id`, con generación solicitada, generación reconciliada, generación reclamada y lease.
- Cada webhook Stripe verificado para una suscripción conocida debe incrementar la generación. El worker reclama la generación pendiente, consulta el objeto Subscription actual directamente en Stripe y pasa esa instantánea canónica a la RPC de aplicación.
- Si llega otro webhook durante la consulta externa, incrementa la generación. La RPC rechaza la instantánea del worker antiguo porque su token ya no coincide; un worker posterior vuelve a consultar Stripe. Si el webhook llega después de aplicar, crea una nueva generación y provoca otra reconciliación. Así no se usa `event.created` como orden definitivo.
- La aplicación exige coincidencia de `stripe_subscription_id` y `stripe_customer_id` con el registro de billing y valida estado, modalidad y ventanas temporales. Las RPCs quedan reservadas a `service_role`; RLS y grants bloquean acceso directo desde clientes.
- `tests/stripe-subscription-reconciliation-contract.spec.cjs`: contrato estático para cola, generaciones, lease, fencing token, mapeo Customer/Subscription y permisos.
- `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato en CI.

### Commits y validación
- Migración inicial: `26a53681206ea53ccf4c689a6dd0133f488e8825`.
- Test contractual: `10f71b22439cb0af991ec647293fffef47ae0fe6`.
- Workflow: `434f39c84aa55c3ff3502c9fddf607d0081005f6`.
- Endurecimiento de validación de estado y token de reclamación: `3a0550a36a2da3943328e5d06daf9bb4430dba54`; test adicional: `8653aaf6f76b5dc7764d6dcec12463638d08b0c0`.
- En GitHub Actions run #289 (ID `51118292750`), el nuevo contrato de reconciliación falló por una expresión regular demasiado escapada en el propio test; los contratos Stripe previos sí pasaron. El smoke de AUTONOMIQ-TEST terminó correctamente; preferencias y Gemini se omitieron. Se corrigió el regex en commit `ee93366fad41bdf0fb9922c4b5bcf829ddbe06fc` y el run #290 (ID `51118481000`) quedó en cola para revalidar. No declarar el bloque CI superado hasta ver el resultado del #290.
- No se ha ejecutado SQL contra PostgreSQL. El test es contractual/estático, no una prueba de concurrencia real en base de datos.

### Límites y siguiente paso
- Aún no existe Edge Function `stripe-webhook` que verifique firma, registre el evento, encole la reconciliación y gestione reintentos; tampoco se ha conectado la cola a Stripe API. Esta migración define el mecanismo de persistencia y fencing, no una integración completa.
- No se ha llamado a Stripe, no se han creado Products/Prices/Webhooks, no se han añadido secrets, no se ha aplicado migración en AUTONOMIQ-TEST ni producción y no se ha desplegado nada.
- Siguiente paso: revisar el resultado final del run #289; después diseñar la Edge Function webhook y su contrato de eventos, y Checkout autenticado. Mantener sin llamadas externas hasta disponer de autorización específica.



## 83. Stripe — Edge Function webhook y validación de firma (2026-12-22)

### Rama, commits y archivos
- Rama verificada: `feature/auth-recovery-test`; HEAD al cerrar este bloque: `5a5010957a627327e307be7aa8310c552ad7dd77`.
- `supabase/functions/_shared/stripe_webhook.ts`: verificación HMAC SHA-256 de Stripe sobre el cuerpo HTTP exacto, ventana anti-replay de 300 segundos, comparación de firma en tiempo constante y parser limitado a `customer.subscription.created/updated/deleted`.
- `supabase/functions/_shared/stripe_webhook_test.ts`: pruebas de firma válida, cuerpo modificado, secreto ausente, timestamp fuera de ventana y eventos válidos/no admitidos.
- `supabase/functions/stripe-webhook/index.ts`: endpoint POST, límite de 256 KB, verificación previa a JSON.parse, ledger idempotente, claim de evento, cola serializada, recuperación de la suscripción canónica desde Stripe API, validación de customer/price/status, aplicación mediante RPC con fencing y finalización del ledger.
- `supabase/config.toml`: `verify_jwt = false` solo para `stripe-webhook`, porque el proveedor autentica mediante firma Stripe verificada en la función.
- `tests/stripe-webhook-endpoint-contract.spec.cjs`: contrato estático de seguridad y flujo.
- `.github/workflows/autonomiq-checks.yml`: añade contrato de endpoint, test Deno de firma/parser y `deno check` de la nueva función.
- Commits del bloque: `05edccc00bd2f136d05bba19c16dfe41a0c2ace7` (helper), `2975b0fa7ab4e1bea183c127ba1804e37d7cdcd7` (tests), `851354b3a63abdf6ebdff9f23e97dddd9193386c` (endpoint), `434ec59b7b67c042db30cb6f159839d507a6ae50` (config), `161e97cb0ca6c85116e7121ce6da3a0afc58cc7e` (contract), `496a9555c834215668e2d24bf5a467ef9c842002` (workflow), `24dfb7b82c0a806bd4f68b0dd2d4df27a0821057` (type-check workflow), `5a5010957a627327e307be7aa8310c552ad7dd77` (fix TypeScript ArrayBuffer para Web Crypto).

### Validación observada y corrección aplicada
- GitHub Actions run #296 (ID `51119262209`, commit `496a9555c834215668e2d24bf5a467ef9c842002`): los contratos estáticos y el smoke de AUTONOMIQ-TEST pasaron; el test Deno falló por incompatibilidad de tipos `Uint8Array<ArrayBufferLike>` al importar la clave Web Crypto.
- Se corrigió el helper para copiar los bytes de la clave a un `ArrayBuffer` antes de `crypto.subtle.importKey`, commit `5a5010957a627327e307be7aa8310c552ad7dd77`.
- GitHub Actions run #298 (ID `51119400202`), sobre ese commit, terminó con `static-checks=success` y `deployed-test-smoke=success`. Se verificaron instalación de Chromium, servidor local y ejecución de Playwright; todos los pasos del job estático finalizaron correctamente.
- El smoke live de AUTONOMIQ-TEST pasó. Los tests live de preferencias y Gemini se omitieron por sus condiciones de ejecución, no se consideran validados por este run.

### Límites de alcance y riesgos conocidos
- La función aún no está desplegada ni configurada con secretos. No se ha llamado a Stripe ni se ha creado un endpoint en el Dashboard de Stripe.
- Las migraciones `202612220005`, `202612220006` y `202612220007` no se han aplicado en AUTONOMIQ-TEST ni producción.
- El handler solo trata eventos de ciclo de vida de suscripciones; otros eventos Stripe se reconocen como no admitidos y se responden como ignorados. No cubre todavía eventos de facturas ni conciliación de pagos.
- La asociación se valida contra `company_billing` y exige que el Price recuperado coincida con el Price ya registrado. Cambios de precio requieren un flujo explícito posterior.
- El handler usa Stripe API para recuperar el objeto Subscription actual; no usa el snapshot histórico del evento como autoridad. Si otro evento incrementa la generación mientras se consulta Stripe, la RPC rechaza la generación obsoleta y se responde con reintento.
- Los tests actuales prueban helper/parser y contratos estáticos; todavía no prueban una transacción PostgreSQL real ni concurrencia integrada, ni mocks completos del ciclo HTTP del handler.
- Siguiente paso: verificar el CI del commit `5a5010957a627327e307be7aa8310c552ad7dd77`; corregir cualquier fallo; ampliar tests del handler con fetch/RPC simulados. Después revisar y pedir autorización separada para aplicar migraciones en AUTONOMIQ-TEST. No desplegar ni crear secretos sin permiso.


### Revalidación posterior al fix (actualización 2026-12-22)
- GitHub Actions run #298 (ID `51119400202`), commit `5a5010957a627327e307be7aa8310c552ad7dd77`: `static-checks=success` y `deployed-test-smoke=success`.
- Todos los pasos del job estático, incluidos Chromium, servidor local y Playwright, finalizaron correctamente. El smoke de AUTONOMIQ-TEST también terminó correctamente.
- Las pruebas live de preferencias y Gemini se omitieron por sus condiciones de ejecución; no se consideran validadas por este run.


### Endurecimiento adicional de la llamada a Stripe API (2026-12-22)
- En `supabase/functions/stripe-webhook/index.ts`, la consulta canónica de suscripción ahora usa `AbortSignal.timeout(10_000)` y `redirect: "error"`: limita esperas externas y rechaza redirecciones inesperadas. Commit `c0cd9385a597f8710dd897ee65368af0cd40ad9b`.
- `tests/stripe-webhook-endpoint-contract.spec.cjs` exige ambas protecciones. Commit `b5725920382c8b47f50e43f8cbf35282aaa76a90`.
- CI del cambio de timeout (run #299, ID `51119858980`) estaba en curso al registrar esta nota; el contrato actualizado se incorporó en el commit posterior y requiere que CI recoja ese HEAD.
- No se hicieron llamadas a Stripe durante estas pruebas, ni se cambió configuración externa.


## 84. Stripe — handler inyectable y pruebas con dobles (2026-12-22)

### Cambios
- `supabase/functions/_shared/stripe_webhook_handler.ts`: extrae la lógica HTTP a `createStripeWebhookHandler(deps)`, con inyección de lectura de entorno, cliente Supabase y fetch de Stripe. Permite ejecutar el flujo completo sin red ni credenciales reales.
- `supabase/functions/stripe-webhook/index.ts`: queda como adaptador de producción que conecta `serve`, Supabase y fetch reales con el handler inyectable.
- `supabase/functions/_shared/stripe_webhook_handler_test.ts`: cinco pruebas con cliente/RPC y Stripe simulados: firma inválida antes de inicializar cliente privilegiado, duplicado ya procesado sin llamada a Stripe, reconciliación correcta, fallo de Stripe con respuesta reintentable y generación obsoleta con respuesta reintentable.
- `tests/stripe-webhook-endpoint-contract.spec.cjs`: actualizado para validar la lógica en el handler extraído y que la Edge Function lo expone mediante `serve`.
- `.github/workflows/autonomiq-checks.yml`: ejecuta los tests simulados nuevos y hace type-check del handler.

### Commits de implementación
- `5d8f76d13b827219b3c50f6e4a065f5d439352c7`: extracción del handler.
- `cdcb58d6b67da035d56a44cb9578c9ab71e98ce7`: adaptador Edge Function.
- `933e50b0451175550a7716d645f7c0752fdacac1`: ajuste inicial de tipos del cliente.
- `f7f88585b39e8f8afd922ae83e244ec891080014`: tests simulados.
- `8041f0614cd731d70265b76e47eab04a30bb801c`: CI ejecuta pruebas y type-check del handler.
- `1b29b167f4098cf34385c7046c3f7de9376b41fd`: contrato estático actualizado para el handler inyectable.
- `efb3f596f715c21c162d8368127c85ac17815e03`: firma de tests usa timestamp actual para respetar la ventana anti-replay.
- `f4fa6684cdb478b687c6168ec42e841e6e043fd6`: tipo RPC corregido para aceptar el builder thenable de Supabase.

### Resultados y correcciones observadas
- CI #304 y #305 fallaron en el contrato porque corrían sobre commits anteriores a la actualización del test; el smoke de AUTONOMIQ-TEST fue correcto.
- CI #306 pasó el contrato y el smoke, pero detectó que las firmas simuladas usaban un timestamp fijo ya fuera de la ventana de 300 segundos. Se corrigieron para usar el reloj actual.
- CI #307 pasó los tests unitarios/simulados y el contrato, y el smoke de TEST pasó; falló el type-check porque el builder RPC de Supabase es `PromiseLike`, no `Promise`. Se corrigió el tipo del adaptador a `PromiseLike` en el commit `f4fa6684cdb478b687c6168ec42e841e6e043fd6`.
- La validación CI del HEAD actual `f4fa6684cdb478b687c6168ec42e841e6e043fd6` está pendiente; no declarar el bloque validado hasta comprobar todos los jobs.

### Límites
- Estas pruebas son simulaciones locales en CI; no sustituyen pruebas PostgreSQL reales ni concurrencia integrada.
- No se ha desplegado `stripe-webhook`, no se han aplicado migraciones, no se han creado secretos ni endpoints en Stripe, y no se han efectuado llamadas reales a Stripe.
- Siguiente paso: confirmar CI del HEAD actual, resolver fallos si aparecen y ampliar escenarios de seguridad/reintentos. Después preparar una revisión de las tres migraciones Stripe y solicitar autorización expresa antes de aplicarlas en AUTONOMIQ-TEST.


### Resultado final de CI y revisión SQL (2026-12-22)
- GitHub Actions run #308 (ID `51120621804`), commit `f4fa6684cdb478b687c6168ec42e841e6e043fd6`: ambos jobs terminaron con éxito: `static-checks=success` y `deployed-test-smoke=success`. Incluye los cinco tests simulados del handler, contrato estático y type-check de Edge Functions. Los diagnósticos live de preferencias/Gemini siguieron omitidos por sus condiciones.
- Revisión estática de las migraciones `202612220006` y `202612220007`, contrastadas con `202612220005_company_billing.sql` y con los nombres/argumentos RPC usados por el handler: las firmas RPC coinciden; RLS está habilitado y acceso directo a tablas/RPC restringido a `service_role`; la cola comprueba customer/subscription y generación/lease antes de aplicar el snapshot. La tabla de conciliación depende de `company_billing`, creada en la migración 005.
- Esta revisión no equivale a ejecutar PostgreSQL: todavía no se han aplicado migraciones ni probado constraints, locks, grants efectivos o carreras en una base real.
- No se ha detectado una discrepancia estática de firma RPC en este pase. Antes de aplicar las migraciones, falta una prueba SQL real en AUTONOMIQ-TEST y revisar cómo se inicializarán de forma segura las filas `company_billing` y cómo el flujo de checkout asignará `stripe_subscription_id`; el webhook depende de ese mapeo previo y responde con reintento si aún no existe.
- Siguiente paso: preparar un plan de validación aislado en AUTONOMIQ-TEST (backup/rollback, orden 005→006→007, prueba de permisos y RPC, duplicados y concurrencia). Solicitar autorización expresa antes de ejecutar cualquier migración o cambio en Supabase.


## 85. Preparación de validación PostgreSQL Stripe en AUTONOMIQ-TEST (2026-12-22)

### Revisión previa
- Confirmada rama `feature/auth-recovery-test`, HEAD antes de esta anotación: `75a308f594aebf683916348eacc9dc797a4838e3`.
- Revisadas las migraciones `202612220005_company_billing.sql`, `202612220006_stripe_trial_and_webhook_ledger.sql` y `202612220007_stripe_subscription_reconciliation.sql`, junto con el contrato estático de reconciliación.
- La migración 007 depende de `company_billing` de la 005. El webhook busca primero una fila con `stripe_subscription_id` y necesita `stripe_customer_id` y `stripe_price_id`; sin este mapeo devuelve un error reintentable. No se debe intentar una reconciliación real antes de provisionar ese mapeo de prueba.
- No se encontró discrepancia estática entre las firmas RPC de las migraciones y los argumentos enviados por el handler.

### Protocolo propuesto — aún no ejecutado
1. Confirmar en Supabase Dashboard que el proyecto seleccionado es AUTONOMIQ-TEST (ref `agizfwkfguahrkjxedrc`) y no producción. Exportar/guardar el estado previo y confirmar una vía de recuperación antes de cambios de esquema.
2. Comprobar el historial de migraciones para evitar re-aplicar 005, 006 o 007 si ya constan aplicadas. No ejecutar archivos a ciegas ni editar el historial manualmente.
3. Aplicar en TEST, solo tras autorización expresa, las migraciones pendientes en orden 005 → 006 → 007, una por una, verificando el resultado tras cada una.
4. Verificar catálogos: tablas presentes, RLS activo, grants de tablas y ejecución de RPC solo para `service_role`; comprobar que `anon` y `authenticated` no pueden leer/escribir ledger, claims o cola ni ejecutar RPC internas.
5. Preparar fixtures sintéticos y aislados: usuario de prueba, empresa de prueba y fila `company_billing` con IDs Stripe ficticios coherentes. No usar clientes, usuarios, IDs ni datos de producción.
6. Validar `claim_company_trial`: ventana válida, ventana inválida, primera reclamación, segunda reclamación del mismo owner y persistencia de la reclamación al borrar/recrear la empresa de fixture (sin borrar el usuario de prueba).
7. Validar ledger: primer registro, mismo event ID + mismo hash, mismo event ID + hash distinto, claim exclusivo concurrente, recuperación tras lease vencido, incremento de intento y rechazo de finalización con token antiguo.
8. Validar cola: enqueue inicial, incremento de generación, claim único, lease vigente, nuevo enqueue mientras hay worker activo, rechazo del snapshot antiguo, aceptación del snapshot vigente, rechazo de customer/subscription no coincidentes y reintento tras lease vencido.
9. Verificar que todas las operaciones de fixture quedan aisladas y limpiar únicamente los datos sintéticos creados para la prueba. Guardar evidencia de resultados y errores sin incluir secretos.

### Criterios de aceptación
- Sin acceso de cliente a datos internos; las RPC privilegiadas solo ejecutables por `service_role`.
- Una sola reclamación de prueba por owner, incluso tras recrear la empresa.
- Un evento procesado no se procesa de nuevo; mismo ID con contenido diferente se rechaza.
- Un solo worker puede finalizar el intento vigente; tokens antiguos no pueden sobrescribirlo.
- Solo la generación vigente y el mapeo exacto de empresa/customer/subscription pueden actualizar `company_billing`.
- Cualquier error de fixture o prueba deja TEST recuperable y no afecta a producción.

### Límites y autorización
- Este protocolo es una preparación documental, no una prueba SQL ejecutada. No hay conexión SQL activa disponible en este entorno para consultar o modificar AUTONOMIQ-TEST.
- No se han aplicado migraciones, creado fixtures, modificado secretos, configurado Stripe ni desplegado funciones.
- No ejecutar cambios de esquema ni fixtures en Supabase hasta recibir autorización expresa del usuario y confirmar de nuevo el proyecto TEST seleccionado.

### Siguiente paso
- Obtener acceso acotado y autorizado para ejecutar la validación en AUTONOMIQ-TEST (preferiblemente SQL Editor del proyecto TEST o credencial temporal de mínimo privilegio). Antes de la ejecución, confirmar el historial real de migraciones y acordar el plan de recuperación. Mantener producción intacta.


## 86. Auditoría de esquema Resend en AUTONOMIQ-TEST (2026-12-22)

### Entorno y evidencia consultada
- Repositorio: `ikerato/Autonomiq`; rama verificada: `feature/auth-recovery-test`; HEAD antes de esta anotación: `8f02022e5314698ae72b8cfa04c584b8d4526e78`.
- Proyecto Supabase comprobado por el usuario: AUTONOMIQ-TEST, ref `agizfwkfguahrkjxedrc`. No se modificó producción.
- El historial `supabase_migrations.schema_migrations` contiene `202612210001` y las tres migraciones base de diciembre 20; no contiene `202612220001`–`202612220007`.
- El usuario confirmó que existen `email_outbox` y `resend_webhook_events`, con las columnas esperadas; `email_outbox.delivery_status` también existe.

### Comparación de Resend con GitHub
- Se revisaron en la rama las migraciones `202612210001_email_outbox.sql` y `202612220001`–`202612220004`.
- En TEST existen las restricciones e índices principales definidos por esas migraciones. RLS está habilitado en ambas tablas; las políticas visibles de `email_outbox` son las dos políticas de propietario. No aparecen políticas para `resend_webhook_events`.
- Permisos observados: `authenticated` tiene SELECT pero no INSERT/UPDATE/DELETE en `email_outbox`; `service_role` conserva permisos de escritura.
- Las seis funciones examinadas existen con firmas y permisos coherentes con el diseño esperado. Las definiciones completas de `create_or_get_service_request_email_draft`, `record_resend_webhook_event` y `reconcile_pending_resend_events` se compararon con los SQL de la rama y coinciden con las versiones esperadas (incluido `p_replace_existing` en la función de borradores).
- `apply_resend_delivery_state` no concede EXECUTE directo a authenticated ni service_role; es invocada internamente desde funciones SECURITY DEFINER autorizadas. No se detecta discrepancia en los permisos observados.

### Conclusión y límites
- Evidencia suficiente para concluir que los cambios de Resend de `202612220001`–`202612220004` están presentes en el esquema TEST, aunque esas versiones no figuren en el historial de migraciones. No se conoce el procedimiento por el que se aplicaron; no inferir que se ejecutaron mediante Supabase CLI.
- La migración base `202612210001` sí aparece en el historial.
- No se ha modificado manualmente el historial, ni se han vuelto a ejecutar migraciones. No se ha enviado correo ni activado `RESEND_SEND_ENABLED`.
- RLS está habilitado, pero no forzado para el propietario de las tablas (`relforcerowsecurity=false`); esto no constituye por sí solo un fallo. La revisión de SECURITY DEFINER/grants debe mantenerse al evaluar futuras funciones.
- Esta auditoría no sustituye pruebas de ejecución transaccional, concurrencia ni pruebas end-to-end del proveedor. Tampoco confirma entrega real de correo.

### Siguiente paso
- Preparar una reconciliación documental/operativa del historial de migraciones para TEST sin insertar filas artificiales ni reejecutar SQL a ciegas. Primero determinar el procedimiento soportado por Supabase para registrar/reconciliar migraciones ya aplicadas y conservar evidencia/recuperación. Las migraciones Stripe `202612220005`–`007` siguen pendientes y no deben aplicarse sin autorización expresa.


## 87. Reconciliación del historial de migraciones Resend en AUTONOMIQ-TEST (2026-12-22)

### Rama y estado del repositorio
- Repositorio: `ikerato/Autonomiq`.
- Rama local y remota verificadas por el usuario: `feature/auth-recovery-test`, siguiendo `origin/feature/auth-recovery-test`.
- HEAD antes de esta actualización: `ffd80a095f542bb7adcbadfa08eff42469c0bc91` (`docs: record Resend TEST schema audit`).
- `git status --short --branch`: sin cambios versionados ni modificados; permanece el directorio no seguido `supabase/.temp/`. Se dejó intacto.
- Documento maestro leído antes de actualizar; la sección 86 recogía la auditoría de esquema y dejaba pendiente reconciliar el historial.

### Acción realizada y evidencia
- Proyecto confirmado por Supabase CLI: AUTONOMIQ-TEST, ref `agizfwkfguahrkjxedrc`. La CLI muestra además la etiqueta `production`; el ref comprobado corresponde al proyecto TEST acordado.
- Supabase CLI: `3.7.0`.
- Se ejecutó `supabase migration repair <version> --status applied --remote=agizfwkfguahrkjxedrc` individualmente para las versiones `202612220001`, `202612220002`, `202612220003` y `202612220004`. En cada ejecución la CLI solicitó confirmación y el usuario confirmó el destino AUTONOMIQ-TEST.
- Cada operación devolvió `Repaired migration history: [<version>] => applied` y `Finished supabase migration repair.`
- Verificación posterior con `supabase migration list --remote=agizfwkfguahrkjxedrc`: las versiones `202612220001`–`202612220004` aparecen coincidentes en Local y Remote.
- Las versiones `202612220005`, `202612220006` y `202612220007` siguen presentes localmente y vacías en Remote. No se modificaron.

### Alcance, límites y seguridad
- La acción reconcilió únicamente el historial remoto de migraciones; no volvió a ejecutar el SQL de esquema.
- No se aplicaron migraciones Stripe, no se configuró Stripe, no se activó `RESEND_SEND_ENABLED`, no se enviaron correos y no se tocaron producción.
- La lista de migraciones verifica la correspondencia del historial, no la funcionalidad end-to-end de Resend. Siguen pendientes pruebas transaccionales, concurrencia, integración real con proveedor y entrega de correo.
- No se ejecutaron pruebas automatizadas ni cambios de código en este bloque.
- No se modificó ni eliminó `supabase/.temp/`.

### Resultado y siguiente paso
- Reconciliación del historial de Resend en AUTONOMIQ-TEST completada y verificada: 4/4 versiones esperadas.
- Siguiente paso: continuar la validación funcional de Resend en TEST sin habilitar envío externo hasta autorización explícita. Mantener Stripe 005–007 sin aplicar y respetar el orden de trabajo acordado.

## 88. Pruebas de contrato de Resend ejecutadas localmente (2026-12-22)

### Rama y estado del repositorio
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo: `3fb757db97b74ec298ab6e97767c46e44858181a` (`docs: record Resend migration history reconciliation in TEST`).
- El usuario verificó localmente que la rama sigue `origin/feature/auth-recovery-test` y que no hay cambios versionados pendientes. Permanece `?? supabase/.temp/`; se dejó intacto.

### Pruebas ejecutadas
Desde `/Users/ikerborjabad/Autonomiq`, con Node.js instalado, el usuario ejecutó individualmente:
- `node tests/resend-webhook-endpoint-contract.spec.cjs` — PASS (`Resend webhook endpoint contract passed`).
- `node tests/resend-webhook-migration-contract.spec.cjs` — PASS (`Resend webhook migration contract passed`).
- `node tests/email-composer-ui-contract.spec.cjs` — PASS (`Email composer UI contract: passed`).

Resultado: 3/3 pruebas de contrato estáticas superadas. No se reportaron errores.

### Alcance y límites
- Estas pruebas validan los contratos estáticos del endpoint, la migración del webhook y la interfaz de composición de borradores.
- No son pruebas end-to-end del proveedor, no demuestran entrega real, no validan concurrencia/transacciones PostgreSQL y no acreditan el envío de correo.
- No se enviaron correos, no se habilitó `RESEND_SEND_ENABLED`, no se modificaron secretos ni se tocó producción.
- No se modificó código de aplicación en este bloque; la actualización es documental.

### Siguiente paso
- Continuar con validación funcional aislada de Resend en AUTONOMIQ-TEST, revisando primero los tests y controles disponibles para no duplicar trabajo. Mantener el envío externo deshabilitado hasta autorización explícita. No aplicar migraciones Stripe ni adelantar su integración.


## 89. Pruebas unitarias Deno de Resend superadas (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo a esta actualización: `dd7bd2fe4ede5ede0ead2840954beb34a494ba54` (`docs: record passing Resend contract tests`).
- Se leyó la versión vigente del documento maestro antes de añadir esta entrada; no se modificó código de aplicación.

### Entorno local y pruebas ejecutadas
- El usuario instaló Deno en macOS Apple Silicon y verificó: `deno 2.9.10 (long term support, release, aarch64-apple-darwin)`.
- Desde `/Users/ikerborjabad/Autonomiq`, ejecutó:
  `deno test supabase/functions/_shared/resend_test.ts supabase/functions/_shared/resend_webhook_test.ts supabase/functions/_shared/resend_webhook_signature_test.ts`.
- Deno comprobó los tres archivos y ejecutó:
  - `resend_test.ts`: 9/9 PASS.
  - `resend_webhook_test.ts`: 5/5 PASS.
  - `resend_webhook_signature_test.ts`: 5/5 PASS.
- Resultado total reportado por Deno: `ok | 19 passed | 0 failed` (151 ms).

### Alcance y límites
- Las pruebas unitarias cubren la compuerta de envío deshabilitada por defecto, ausencia de API key, validación de contenido y claves de idempotencia, solicitud autenticada con cabecera estable, errores/rate limits del proveedor, fallos de red/respuestas malformadas, eventos webhook y correlación, y verificación de firma Svix sobre el cuerpo exacto, tolerancia temporal y límites de payload.
- Son pruebas unitarias con red/proveedor simulados; no demuestran entrega real, funcionamiento end-to-end con la cuenta Resend, concurrencia/transacciones PostgreSQL ni despliegue correcto.
- No se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se cambiaron secretos, no se aplicaron migraciones y no se tocó producción.
- No se dispone aún de una comprobación nueva del estado local de Git después de las pruebas; el HEAD remoto anterior sí está verificado.

### Resultado y siguiente paso
- Validación unitaria Deno de Resend completada: 19/19 PASS.
- Siguiente paso: revisar y ejecutar, si existen y son seguras, las pruebas de integración/contrato restantes y validar el flujo en AUTONOMIQ-TEST sin habilitar envío externo. Mantener el presupuesto en 0 €, el entorno TEST separado y producción intacta.


## 90. Pruebas unitarias Deno de seguridad, Gemini, billing y Stripe webhook (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo: `1bd988c34f6243653aa34992d9c9d26d4d048ef2` (`docs: record passing Resend Deno unit tests`).
- Documento maestro leído antes de añadir esta sección. No se modificó código de aplicación.

### Pruebas ejecutadas por el usuario
Desde `/Users/ikerborjabad/Autonomiq`, con Deno 2.9.10:
```bash
deno test \
  supabase/functions/_shared/security_test.ts \
  supabase/functions/_shared/gemini_test.ts \
  supabase/functions/_shared/billing_test.ts \
  supabase/functions/_shared/stripe_webhook_test.ts \
  supabase/functions/_shared/stripe_webhook_handler_test.ts
```
Resultados:
- `security_test.ts`: 9/9 PASS.
- `gemini_test.ts`: 4/4 PASS.
- `billing_test.ts`: 5/5 PASS.
- `stripe_webhook_test.ts`: 3/3 PASS.
- `stripe_webhook_handler_test.ts`: 5/5 PASS.
- Total informado por Deno: `ok | 26 passed | 0 failed` (122 ms).

### Resultado acumulado y límites
- En las secciones 89 y 90 constan 45 pruebas unitarias Deno superadas: 19 de Resend y 26 de seguridad/Gemini/billing/Stripe webhook.
- Las pruebas son unitarias y usan dependencias simuladas; no demuestran integraciones reales con proveedores, pagos reales, entrega de correo, despliegue ni comportamiento end-to-end.
- No se activó envío Resend, no se realizaron pagos, no se cambiaron secretos, no se aplicaron migraciones y no se tocó producción.
- La ejecución local de estas pruebas no equivale a una ejecución completa del workflow de GitHub Actions.

### Siguiente paso
- Ejecutar localmente el `deno check` del workflow sobre las Edge Functions indicadas y resolver solo errores reproducibles. Después revisar los contratos estáticos y pruebas de navegador, sin desplegar ni activar servicios externos.


## 91. Comprobación de tipos Deno de Edge Functions completada (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota verificada: `feature/auth-recovery-test`.
- HEAD previo: `dcea2fbfd812cb997d97eaa5d2f3b90adf5630bc` (`docs: record passing security and integration unit tests`).
- Documento maestro leído antes de actualizarlo.

### Comando ejecutado por el usuario
Desde el repositorio local:
```bash
deno check \
  supabase/functions/_shared/billing.ts \
  supabase/functions/_shared/stripe_webhook.ts \
  supabase/functions/_shared/stripe_webhook_handler.ts \
  supabase/functions/autonomiq-ai/index.ts \
  supabase/functions/autonomiq-email/index.ts \
  supabase/functions/resend-webhook/index.ts \
  supabase/functions/stripe-webhook/index.ts
```
- Deno mostró `Check` para los siete archivos y volvió al prompt sin errores visibles.
- Resultado reportado: comprobación de tipos completada sin errores en los siete módulos.
- No se ejecutó aquí una compilación/deploy ni una invocación live de Edge Functions.

### Resultado acumulado
- Tests unitarios Deno registrados en secciones 89–90: 45 PASS, 0 FAIL.
- `deno check`: 7/7 módulos comprobados sin errores visibles.
- Pruebas de contrato Node de Resend registradas en sección 88: 3/3 PASS.
- Estas pruebas estáticas/unitarias no demuestran entrega real, persistencia transaccional/concurrencia en PostgreSQL ni end-to-end con el proveedor.

### Alcance y seguridad
- No se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se modificaron secretos, no se aplicaron migraciones, no se ejecutó deploy y no se tocó producción.
- El workflow `.github/workflows/autonomiq-checks.yml` contiene además contratos Node, controles estáticos de privilegios/alcance de correo, comprobación HTML/JavaScript, AI Manager, Playwright y un smoke remoto limitado a AUTONOMIQ-TEST; los checks remotos y la ejecución completa del workflow no quedan acreditados por el comando local anterior.
- El workflow de push ignora cambios bajo `docs/**`; un commit de documentación no dispara esas comprobaciones automáticamente.

### Siguiente paso
- Ejecutar en local los contratos Node y las validaciones HTML/JavaScript/Playwright disponibles, evitando reinstalaciones/repeticiones innecesarias. Después, revisar el estado real de AUTONOMIQ-TEST para validar creación y aprobación de borradores sin permitir envío externo. Mantener servicios de pago y producción intactos.


## 92. Contratos de migraciones de billing y Stripe superados (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo verificado: `a1a446c89e348a7a8edbabebb1813bf20ec93ec5`.
- El documento maestro fue leído antes de esta actualización.

### Pruebas ejecutadas localmente por el usuario
```bash
node tests/company-billing-migration-contract.spec.cjs
node tests/stripe-trial-webhook-migration-contract.spec.cjs
node tests/stripe-subscription-reconciliation-contract.spec.cjs
node tests/stripe-webhook-endpoint-contract.spec.cjs
```
Resultado reportado:
- Company billing migration contract: PASS.
- Stripe trial-claim and webhook-ledger migration contract: PASS.
- Stripe subscription reconciliation migration contract: PASS.
- Stripe webhook endpoint contract: PASS.
- Total de este bloque: 4/4 PASS, 0 FAIL.

### Alcance
- Son pruebas de contrato locales sobre archivos del repositorio. No prueban cobros, suscripciones reales, recepción de webhooks en producción ni estado remoto de PostgreSQL.
- No se han ejecutado pagos, cambiado configuración/secretos, activado billing, desplegado funciones ni tocado producción.

### Siguiente paso
- Ejecutar la validación local de estructura HTML, sintaxis JavaScript inline e integración AI Manager, y después Playwright. No repetir contratos ya superados salvo que cambien los archivos cubiertos.


## 93. Validación de estructura HTML y sintaxis JavaScript (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD previo comprobado: `5c07d12adf1de287d6b51a5eb6c5c34b4b38681f`.
- Documento maestro leído antes de actualizarlo.

### Comprobación local reportada
El usuario sincronizó el commit `5c07d12` y ejecutó el validador Python de estructura de `index.html`, seguido de `node --check /tmp/autonomiq-inline.js`.
Salida reportada:
```
HTML parsed; 131 IDs checked; 1 inline script(s) extracted.
```
- El analizador no informó IDs duplicados ni discrepancia entre aperturas/cierres de scripts.
- `node --check` terminó y devolvió el prompt sin errores visibles.
- Resultado: estructura HTML parseada correctamente; sintaxis del JavaScript inline aparentemente válida. No se ha inspeccionado un log de proceso independiente, por lo que se registra la salida exacta observada.

### Alcance y límites
- No se ha validado visualmente el renderizado ni comportamiento en navegador.
- No se ha probado aún Playwright ni el smoke remoto de AUTONOMIQ-TEST.
- No se modificó código de producto, no se desplegó, no se enviaron correos, no se activó billing y no se tocó producción.

### Siguiente paso
- Ejecutar en local la validación de integración del AI Manager y, a continuación, Playwright. La suite Playwright contiene pruebas de interfaz, solicitudes, contrato de Edge Functions, i18n y recuperación de autenticación; puede revelar fallos que no detecta el análisis estático.


## 94. Suite Playwright local superada (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama de trabajo: `feature/auth-recovery-test`.
- Documento maestro recuperado de la rama antes de actualizarlo; blob previo: `e634a9233f4f18fd1f3668157127e701f833b6f8`.
- Último commit de referencia previamente sincronizado por el usuario: `9b3ea4b3733a152dd51b42aef593244ddce42713` (`docs: record HTML and inline JavaScript checks`). No se ha recibido una nueva salida local de `git status` ni `git log` tras esta ejecución.

### Preparación del entorno local
- Node.js/npm ya estaban instalados. El usuario instaló Playwright localmente con `npm install --no-save @playwright/test`; no se añadió como dependencia declarada del proyecto.
- Playwright verificado: `1.66.1`.
- Chromium, Chrome Headless Shell y FFmpeg descargados mediante `npx playwright install chromium`; `npx playwright install --list` confirmó sus rutas locales.
- La primera ejecución de Playwright falló en cuatro pruebas por `ERR_CONNECTION_REFUSED` al no estar escuchando el servidor HTTP local en `127.0.0.1:4173`. No se atribuyó ese fallo al código de la aplicación.
- Se inició el servidor local con `python3 -m http.server 4173 --bind 127.0.0.1` en una segunda Terminal y se repitió la suite.

### Pruebas ejecutadas y resultado
Comando ejecutado desde `/Users/ikerborjabad/Autonomiq`:
```bash
npx playwright test \
  tests/ai-manager.spec.cjs \
  tests/request-validation.spec.cjs \
  tests/edge-function-contract.spec.cjs \
  tests/i18n.spec.cjs \
  tests/auth-recovery.spec.cjs
```
- Resultado final reportado por Playwright: `12 passed (8.8s)`, 0 fallidas.
- AI Manager: PASS.
- Contrato de seguridad de Edge Function: PASS.
- Migración de preferencias/RLS y locales soportados: PASS.
- Validación de descripción significativa de nuevas solicitudes: PASS.
- Cobertura de claves y mensajes dinámicos en los cinco idiomas: PASS.
- Ausencia de literales sin traducir en llamadas de mensajes/alertas: PASS.
- Consistencia del slug de Edge Function: PASS.
- Etiquetado de textos y atributos traducibles: PASS.
- Recuperación de preferencia de idioma tras cerrar e iniciar sesión (mock frontend): PASS.
- Solicitud de restablecimiento de contraseña y URL de redirección: PASS.
- Evento PASSWORD_RECOVERY y actualización segura de contraseña (mock frontend): PASS.

### Alcance, límites y seguridad
- La primera ejecución con 4 fallos queda clasificada como intento inválido por servidor local no iniciado; la repetición con el servidor activo es la evidencia válida: 12/12 PASS.
- Las pruebas de recuperación de contraseña y persistencia de idioma utilizan mocks del frontend; no sustituyen pruebas live con Auth/Supabase. La prueba del contrato de Edge Function tampoco acredita por sí sola el estado remoto del servicio.
- No se ejecutó despliegue, no se enviaron correos, no se activó `RESEND_SEND_ENABLED`, no se hicieron pagos ni se habilitó billing, no se modificaron secretos y no se tocó producción.
- La instalación local de Playwright fue no persistente (`--no-save`). No se ha comprobado todavía el estado de Git local después de la instalación ni si `node_modules` está ignorado; revisar antes de cualquier commit.

### Resultado y siguiente paso
- Suite Playwright local: 12/12 PASS.
- Siguiente paso: comprobar en el Mac `git status --short --branch` y `git log -1 --oneline`, confirmar que la rama sigue `feature/auth-recovery-test` y que no hay cambios inesperados; mantener intacto `supabase/.temp/`. Después revisar la ejecución CI correspondiente y decidir qué pruebas TEST remotas faltan, sin activar servicios externos ni tocar producción.


## 95. Exclusión de artefactos locales de desarrollo (2026-12-22)

### Rama y evidencia
- Repositorio: `ikerato/Autonomiq`.
- Rama remota comprobada antes de este cambio: `feature/auth-recovery-test`.
- HEAD previo: `efed6320e1b97e141cc81fbe05f6862b3db24119`.
- El usuario ejecutó `git check-ignore -v artifacts node_modules supabase/.temp test-results`; no hubo salida, lo que confirmó que ninguna de esas rutas estaba ignorada.
- El listado local de la raíz no mostró un archivo `.gitignore`.
- Se comprobó el HEAD remoto y que `.gitignore` no existía en la rama antes de crearlo.

### Cambio aplicado
- Se creó `.gitignore` en `feature/auth-recovery-test`.
- Commit: `ac40eb8de906d599d20efadaae6e8d79239fd66c` (`chore: ignore local test artifacts`).
- Reglas añadidas:
  - `/node_modules/`
  - `/artifacts/`
  - `/test-results/`
  - `/supabase/.temp/`
- La regla de Supabase solo excluye el estado temporal local del CLI; no se borró ni modificó ningún archivo o carpeta local. No se añadieron dependencias ni artefactos al repositorio.

### Verificación y límites
- Se volvió a leer el archivo `.gitignore` desde GitHub y su contenido coincide con las cuatro reglas anteriores.
- HEAD remoto verificado tras el commit: `ac40eb8de906d599d20efadaae6e8d79239fd66c`.
- Todavía falta que el usuario haga pull y compruebe localmente `git status` y `git check-ignore -v`; no afirmar que las carpetas ya están ignoradas en su Mac hasta recibir esa salida.
- No se ejecutaron pruebas, workflows, despliegues ni operaciones contra Supabase. No se tocaron producción, secretos, correo ni billing.

### Siguiente paso
- Sincronizar este commit en el Mac con `git pull --ff-only origin feature/auth-recovery-test`; después verificar que las cuatro rutas aparecen como ignoradas y que `git status --short --branch` no muestra esos directorios. Mantener intactos sus contenidos.


## 96. Sincronización local y verificación de reglas .gitignore (2026-12-22)

### Verificación reportada por el usuario
- Ejecutó `git pull --ff-only origin feature/auth-recovery-test`.
- Resultado: fast-forward desde `efed632` hasta `ffcc2fa`, incorporando `.gitignore` y la actualización de este documento.
- `git status --short --branch` mostró únicamente:
  `## feature/auth-recovery-test...origin/feature/auth-recovery-test`
  Por tanto, el árbol de trabajo local está limpio y la rama local está sincronizada con `origin`.
- `git check-ignore -v artifacts node_modules supabase/.temp test-results` confirmó:
  - `.gitignore:5:/artifacts/`
  - `.gitignore:2:/node_modules/`
  - `.gitignore:9:/supabase/.temp/`
  - `.gitignore:6:/test-results/`
- Las cuatro carpetas siguen existiendo localmente; solo se excluyen del seguimiento de Git. No se borró ni alteró su contenido.

### Estado y siguiente paso
- Commit remoto de referencia: `ffcc2fa4c13236188b69dc935ae76f892530e236`.
- Bloque de higiene del repositorio cerrado. No se ejecutaron pruebas, workflows, despliegues ni operaciones contra Supabase.
- Retomar la validación técnica pendiente de Resend/AUTONOMIQ-TEST sin habilitar envío externo, cambiar secretos, activar billing ni tocar producción.


## 97. Validación unitaria y contratos locales de Resend; migraciones Stripe identificadas (2026-12-22)

### Rama, sincronización y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama sincronizada localmente por el usuario: `feature/auth-recovery-test`.
- Pull reportado: fast-forward desde `ffcc2fa` hasta `d87f9dd`; el pull incorporó únicamente la actualización previa del documento maestro.
- La lista de migraciones remotas se ejecutó con Supabase CLI 3.7.0 contra el ref `agizfwkfguahrkjxedrc`, identificado como AUTONOMIQ-TEST.
- No se recibió `git status` ni `git log` después de estas pruebas; el HEAD local exacto y la limpieza del árbol no se vuelven a afirmar en esta entrada.

### Pruebas ejecutadas por el usuario
- Tests Deno:
  - `supabase/functions/_shared/resend_test.ts`: 9/9 PASS.
  - `supabase/functions/_shared/resend_webhook_test.ts`: 5/5 PASS.
  - `supabase/functions/_shared/resend_webhook_signature_test.ts`: 5/5 PASS.
  - Total: `19 passed | 0 failed`.
- Contratos Node:
  - `node tests/resend-webhook-migration-contract.spec.cjs`: PASS.
  - `node tests/resend-webhook-endpoint-contract.spec.cjs`: PASS.
- Resultado de este bloque: 19/19 tests Deno y 2/2 contratos Node superados.

### Auditoría de historial de migraciones
- `supabase migration list --remote=agizfwkfguahrkjxedrc` mostró coincidencia local/remota para:
  - `202612200001` a `202612200003`.
  - `202612210001`.
  - `202612220001` a `202612220004`.
- Las versiones `202612220005`, `202612220006` y `202612220007` existen localmente en el repositorio, pero aparecen sin versión remota registrada.
- Se leyeron los tres SQL desde la rama:
  - `202612220005_company_billing.sql`: tabla de estado de facturación por empresa, RLS de lectura para el propietario y escrituras reservadas a service_role.
  - `202612220006_stripe_trial_and_webhook_ledger.sql`: registro de elegibilidad de prueba única por propietario, ledger de eventos Stripe y RPCs restringidos a service_role.
  - `202612220007_stripe_subscription_reconciliation.sql`: cola/generaciones de reconciliación de suscripciones, RLS y RPCs restringidos a service_role.
- Estas tres migraciones pertenecen al bloque Stripe, no a Resend. Se mantienen pendientes y no deben aplicarse durante el cierre de Resend.

### Seguridad, alcance y límites
- No se ejecutó `migration repair`, no se aplicó SQL, no se desplegaron funciones, no se habilitó `RESEND_SEND_ENABLED`, no se enviaron correos, no se modificaron secretos ni se tocó producción.
- Los tests Deno usan dependencias simuladas y los contratos Node inspeccionan estructura/código; no prueban envío real, entrega, transacciones/concurrencia PostgreSQL ni integración end-to-end con Resend.
- La salida del CLI mostró el encabezado `Target: project AUTONOMIQ-TEST (agizfwkfguahrkjxedrc) · production`. El project ref coincide con el de TEST registrado, pero la etiqueta `production` del CLI no se interpreta aquí como validación del entorno; no se realizó ninguna escritura.
- Persisten pendientes las pruebas de flujo funcional en TEST y de integración real con Resend sin habilitar envío externo.

### Decisión y siguiente paso
- Mantener las migraciones Stripe 005–007 sin aplicar y continuar exclusivamente con validación funcional segura de Resend en AUTONOMIQ-TEST.
- Antes de cualquier operación de escritura en Supabase, confirmar de forma inequívoca el project ref y el entorno en el Dashboard.
- Mantener correo saliente deshabilitado y no realizar envíos externos hasta autorización explícita.


## 98. Auditoría visual de Edge Functions Resend en AUTONOMIQ-TEST (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama remota comprobada antes de editar: `feature/auth-recovery-test`.
- HEAD previo: `c8d50420b7ae8b1f2a230508ae437a650d8d81b1`.
- Documento maestro leído desde esa rama; blob previo: `ab7d7a07b6282f78b9ba9b1216c5b9b6b056b6c2`.
- El usuario confirmó en su Mac el fast-forward local desde `d87f9dd` hasta `c8d5042`; `git status --short --branch` mostró únicamente `## feature/auth-recovery-test...origin/feature/auth-recovery-test`, sin cambios pendientes.

### Evidencia observada en Supabase Dashboard
- El proyecto mostrado en el Dashboard es `AUTONOMIQ-TEST`; las URL visibles de ambas funciones contienen el project ref `agizfwkfguahrkjxedrc`.
- La lista de Edge Functions muestra `autonomiq-email` y `resend-webhook` desplegadas.
- `autonomiq-email`:
  - URL observada: `/functions/v1/autonomiq-email`.
  - Overview: último despliegue indicado como hace 3 horas; el panel indicó 2 invocaciones desde el último despliegue y ningún error.
  - Logs (filtro Last 24 hours): aparecen varias peticiones POST y OPTIONS con HTTP 200, además de mensajes de arranque y apagado. Esto confirma respuestas HTTP satisfactorias en las peticiones visibles, pero no demuestra que se haya enviado o entregado correo.
  - Settings: `Verify JWT with legacy secret` aparece ON. Se conserva así; coincide con el requisito de autenticación de usuario del flujo de la función.
- `resend-webhook`:
  - URL observada: `/functions/v1/resend-webhook`.
  - Overview: último despliegue indicado como hace 4 horas; el panel indicó 2 invocaciones desde el último despliegue y ningún error.
  - Logs (Last 24 hours): aparecen dos peticiones POST con HTTP 200, más arranque y apagado. No se ve en la captura el contenido del evento ni evidencia de correlación/persistencia; por tanto, no se afirma que un evento auténtico de Resend haya sido procesado.
  - Settings: `Verify JWT with legacy secret` aparece OFF. Se conserva así para que la función pueda validar la firma Svix/Resend mediante su lógica propia.
- En la cabecera del Dashboard se observa la rama `main` con etiqueta `PRODUCTION` dentro del proyecto llamado `AUTONOMIQ-TEST`. La captura no permite determinar por sí sola el significado operativo de esa etiqueta. No se cambió de rama ni se realizó ninguna escritura en Supabase; la semántica de la etiqueta queda como punto de cautela antes de futuras operaciones remotas.

### Decisiones, límites y seguridad
- No se pulsó Test ni Deploy, no se cambiaron Settings ni secretos, no se ejecutó SQL ni se aplicaron/repararon migraciones.
- `RESEND_SEND_ENABLED` permanece sin activar según el estado previamente registrado; no se enviaron correos ni se confirmó entrega.
- No se modificó producción, no se activó billing y no se incurrió en gasto.
- Las respuestas HTTP 200 no sustituyen pruebas de lógica interna, validación de firma, persistencia del evento, correlación con destinatarios ni entrega de correo.
- Mantener `autonomiq-email` con JWT ON y `resend-webhook` con JWT OFF; no cambiar estas opciones sin una revisión específica del código y del entorno.

### Resultado y siguiente paso
- Auditoría visual de presencia, logs y configuración JWT de ambas funciones completada; integración Resend todavía no está cerrada.
- Siguiente paso: inspeccionar el flujo de creación/recuperación/aprobación de borradores y sus RPCs en AUTONOMIQ-TEST mediante pruebas seguras y de solo lectura cuando sea posible. Antes de cualquier operación de escritura, aclarar el significado de la etiqueta `PRODUCTION` en la rama `main` del proyecto AUTONOMIQ-TEST. No habilitar envío externo ni tocar producción.


## 99. Verificación funcional de Resend: envío y webhook entregado en AUTONOMIQ-TEST (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada antes de editar: `feature/auth-recovery-test`.
- HEAD previo: `5d5d5c2265263e902afe1afdcfbf80796351a062`.
- Documento maestro leído desde la rama antes de actualizarlo; blob previo: `a5507479b9772c76285a549cc8339174040609fd`.

### Evidencia SQL de solo lectura aportada desde AUTONOMIQ-TEST
- En `public.email_outbox` existen dos registros: un `draft` y un `sent`.
- El registro `sent` tiene `purpose=service_request_reply`, `delivery_status=delivered`, `attempt_count=1`, aprobación registrada, `provider_message_id` presente y sin `last_error`.
- En `public.resend_webhook_events`, el mismo `outbox_id` tiene dos eventos:
  - `email.sent`, con `processing_status=applied`.
  - `email.delivered`, con `processing_status=applied`.
- Para ambos eventos, `provider_email_id` coincide con `email_outbox.provider_message_id` y `outbox_id` coincide con el ID del registro de salida.
- Los timestamps reportados sitúan la creación del borrador antes de su aprobación; los eventos del proveedor fueron recibidos y aplicados después del envío.

### Conclusión verificada y alcance
- La evidencia confirma una ejecución real de envío desde AUTONOMIQ-TEST y la recepción/procesamiento de los eventos `email.sent` y `email.delivered` de Resend, correlacionados con el mismo registro de salida y el mismo identificador de proveedor.
- `delivered` es el estado comunicado por el proveedor y aplicado por el webhook; no constituye una comprobación independiente de que el destinatario haya leído el mensaje.
- No se consultaron ni copiaron direcciones de correo, asunto, cuerpo, identificadores personales ni secretos.
- La evidencia de esta entrada procede de consultas SQL de solo lectura ejecutadas por el usuario y de sus resultados compartidos en la conversación; no se ejecutó SQL desde esta sesión.
- No se cambió código, configuración ni secretos en este bloque. No se activó billing ni se tocó producción. Este registro confirma el envío que ya aparece en la base de datos; no se inició un envío adicional durante la auditoría.

### Estado y siguiente paso
- Se cierra la comprobación de trazabilidad de un envío Resend en AUTONOMIQ-TEST: registro de salida, aprobación, identificador del proveedor y ambos eventos del webhook correlacionan correctamente.
- Sigue pendiente revisar el contrato de UI del compositor y cerrar las pruebas funcionales restantes del flujo de borradores sin generar otro envío externo. Mantener `RESEND_SEND_ENABLED` sin cambios y no enviar más correos sin autorización explícita.


## 100. Contratos locales del compositor de correo y endpoint Resend superados (2026-12-22)

### Rama y estado
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD antes de esta actualización: `cac59598a737b4f160efd3283bef440d3277f293`.
- Documento maestro leído antes de editar; blob: `9e25310105ddb33e386e9ee80f34285cbea4a4c9`.
- El usuario sincronizó previamente el commit de la sección 99 mediante `git pull --ff-only`; su salida mostró fast-forward y rama limpia.

### Pruebas ejecutadas localmente por el usuario
- `node tests/email-composer-ui-contract.spec.cjs`: PASS (`Email composer UI contract: passed`).
- `node tests/resend-webhook-endpoint-contract.spec.cjs`: PASS (`Resend webhook endpoint contract passed`).

### Alcance y límites
- Queda verificado que los contratos estáticos actuales del compositor y del endpoint webhook pasan en el entorno local del usuario.
- Estas dos pruebas no sustituyen una prueba de navegador con backend real ni verifican por sí solas el estado remoto desplegado.
- Las pruebas Deno de Resend (19/19), los contratos de migraciones/webhook y la trazabilidad SQL de los eventos `email.sent` y `email.delivered` constan en entradas anteriores.
- En este bloque no se modificó código de aplicación, no se ejecutó SQL, no se enviaron correos, no se modificaron secretos ni se desplegó ninguna función. Producción y billing permanecieron intactos.

### Estado y siguiente paso
- Contratos locales del compositor y endpoint webhook superados.
- Mantener `RESEND_SEND_ENABLED` y la configuración actual sin cambios; no realizar más envíos sin autorización explícita.
- Pendiente para cerrar el bloque Resend: completar las comprobaciones seguras restantes del flujo de borradores y confirmar los límites del entorno AUTONOMIQ-TEST antes de cualquier prueba de escritura. Después continuar según el orden acordado del proyecto.


## 101. Revisión estática del flujo de borradores Resend y plan de pruebas seguras (2026-12-22)

### Rama y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD antes de esta actualización: `24973b39ebbd715b90a8d4467a1fbdd17befbfad`.
- El usuario sincronizó ese commit mediante `git pull --ff-only origin feature/auth-recovery-test`; la salida mostró fast-forward `cac5959..24973b3` y `git status --short --branch` sin cambios locales.

### Código inspeccionado (lectura estática, sin modificaciones)
- `index.html`, blob `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`:
  - `openRequestDetails()` consulta `email_outbox` filtrando por solicitud, empresa y estado `draft`; si encuentra uno, carga asunto y texto en el compositor y habilita el control de aprobación/envío asociado al ID del borrador.
  - Si falla la consulta del borrador, bloquea guardar y reemplazar (fail-closed).
  - `submitEmailDraft()` invoca `autonomiq-email` con acción `draft`; distingue creación/recuperación y reemplazo, y bloquea reintentos cuando el resultado no puede confirmarse.
  - El envío permanece en una acción separada `approve_and_send`, con confirmación explícita de interfaz.
- `supabase/migrations/202612220001_atomic_email_drafts.sql`, blob `6de8a6b18827cd3737e27d614cc809c85cd8ef91`: RPC owner-scoped con `auth.uid()`, validación de solicitud/empresa/cliente, límites de contenido y bloqueo transaccional por solicitud; devuelve el borrador existente sin sobrescribirlo.
- `supabase/migrations/202612220002_replace_email_drafts.sql`, blob `f332a9ca5557103172aeb60be5ed61ff6a7fad41`: permite reemplazo explícito solo mientras el registro siga en estado `draft`, bajo el mismo bloqueo.
- `supabase/migrations/202612220003_restrict_email_outbox_insert.sql`, blob `d5cf3ad59099f8e2d98c45b01b4927a3de5fec0c`: revoca INSERT directo a `authenticated`; la creación debe pasar por la RPC.

### Resultado, límites y seguridad
- La inspección confirma que el código contempla recuperación del borrador, creación idempotente por solicitud y reemplazo explícito; es una conclusión estática, no una prueba de ejecución real.
- No se encontró mediante la búsqueda de código una prueba específica dedicada a la secuencia funcional de crear, recuperar y reemplazar borradores. La búsqueda no sustituye una exploración exhaustiva de todos los archivos del repositorio.
- En este bloque no se ejecutaron pruebas, no se modificó código de aplicación, no se ejecutó SQL, no se realizaron escrituras en Supabase, no se enviaron correos, no se activó `RESEND_SEND_ENABLED`, no se cambiaron secretos ni se desplegó. Producción y billing permanecieron intactos.
- Sigue sin aclararse la etiqueta `PRODUCTION` observada anteriormente en el selector de rama `main` dentro del proyecto identificado como AUTONOMIQ-TEST; no hacer escrituras remotas hasta confirmar inequívocamente el entorno.

### Siguiente paso exacto
- Diseñar y añadir pruebas automatizadas aisladas para el flujo de borradores: creación, segunda llamada que recupera el mismo ID sin duplicar, reemplazo explícito, rechazo de reemplazo tras dejar de ser `draft`, aislamiento por propietario y concurrencia/idempotencia.
- Separar contratos/unit tests locales de cualquier prueba PostgreSQL/Auth live. Para pruebas live, exigir confirmación inequívoca del proyecto TEST y datos de prueba aislados; no invocar `approve_and_send` ni contactar con Resend.
- No activar envío externo ni tocar producción. Mantener el orden acordado: cerrar Resend antes de avanzar a Stripe.


## 102. Contrato automatizado del flujo de borradores Resend y CI superado (2026-12-22)

### Rama, commits y archivos
- Repositorio: `ikerato/Autonomiq`.
- Rama: `feature/auth-recovery-test`.
- HEAD de código antes de esta actualización: `2f7a22a7be401e5602af2d84c8910f77d8f878aa`.
- Archivos añadidos/modificados:
  - Nuevo `tests/email-draft-flow-contract.spec.cjs`: contrato estático del flujo de borradores.
  - `.github/workflows/autonomiq-checks.yml`: ejecuta el nuevo contrato dentro de `static-checks`.
- No se modificaron `index.html`, Edge Functions ni migraciones SQL.

### Cobertura de la nueva prueba
- Comprueba que la autenticación del endpoint ocurre antes de procesar acciones.
- Comprueba que la acción `draft` está separada de `approve_and_send` y no llama al proveedor ni a la RPC de claim.
- Comprueba la llamada a la RPC atómica con el parámetro explícito `p_replace_existing`.
- Comprueba estáticamente el bloqueo transaccional por solicitud, el scope del propietario/empresa/cliente, la recuperación del borrador existente sin crear otro, y el reemplazo solo mientras el estado siga siendo `draft`.
- Comprueba que el cliente autenticado no puede insertar directamente en `email_outbox`.
- Comprueba la consulta de borrador de la UI limitada a solicitud/empresa/estado, y el cierre seguro cuando falla la consulta.
- Límite: es un contrato estático de código/SQL. No ejecuta PostgreSQL, no demuestra concurrencia real ni sustituye una prueba Auth/RLS en vivo.

### CI y pruebas
- Run #51144832775, commit `2f7a22a7be401e5602af2d84c8910f77d8f878aa`: **success**.
  - `Verify Resend email draft flow contract`: success.
  - `Run browser validation and AI Manager tests`: success.
  - `deployed-test-smoke`: success.
- El smoke remoto de AUTONOMIQ-TEST terminó correctamente; las pruebas de persistencia de preferencias y Gemini quedaron `skipped` por no formar parte de este evento.
- En la primera iteración, el nuevo contrato falló por una aserción de autenticación ubicada en el bloque equivocado; se corrigió para comprobar la autenticación previa al despacho de acciones. La ejecución final del contrato y del workflow completo pasó.
- Despliegues `Deploy AUTONOMIQ email to TEST` y `Deploy Resend webhook to AUTONOMIQ-TEST`: `skipped`; no se desplegó código.

### Seguridad y límites
- No se ejecutó SQL ni se escribieron datos en Supabase.
- No se envió correo, no se invocó la acción `approve_and_send`, no se activó `RESEND_SEND_ENABLED`, no se cambiaron secretos ni se habilitó billing.
- No se tocó producción.
- La etiqueta `PRODUCTION` observada en el selector de rama `main` dentro del proyecto AUTONOMIQ-TEST continúa sin aclararse; no hacer pruebas live de escritura hasta confirmar el entorno inequívocamente.

### Siguiente paso exacto
- Sincronizar el commit documental de esta sección en el Mac.
- Después, planificar una prueba transaccional real de creación/recuperación/reemplazo con usuario y datos de prueba aislados en AUTONOMIQ-TEST, pero solo cuando se aclare la etiqueta de entorno. La prueba no debe llamar a `approve_and_send` ni contactar con Resend.
- No cerrar Resend como integración completamente validada todavía: falta la prueba de escritura/lectura de borradores con PostgreSQL/Auth reales y la verificación de permisos RLS en sesión autenticada.



## 103. Auditoría del harness de pruebas Resend y separación de pruebas live TEST (2026-12-22)

### Rama, commits y documento
- Repositorio: `ikerato/Autonomiq`.
- Rama verificada: `feature/auth-recovery-test`.
- HEAD actual antes de esta actualización: `83c7cf2a962d1f7a02cf4226b2c8ec2f6bcd21dc` (commit documental de la sección 102; su padre es el commit de código `2f7a22a7be401e5602af2d84c8910f77d8f878aa`).
- Documento maestro leído antes de editar; blob actual: `3b727eaead774867ebb3bb1babe4effe2411e097`.
- La rama se localizó mediante la búsqueda de ramas de GitHub y se contrastó el HEAD consultando los commits recientes de esa rama.

### Inventario verificado de pruebas
- El repositorio no contiene `package.json` en la raíz; el workflow instala Playwright y Supabase JS de forma explícita con `npm install --no-save`.
- En `tests/` ya existen, entre otras, las pruebas `email-draft-flow-contract.spec.cjs`, `email-composer-ui-contract.spec.cjs`, `resend-webhook-endpoint-contract.spec.cjs` y `resend-webhook-migration-contract.spec.cjs`. No crear duplicados de estos contratos.
- El contrato `email-draft-flow-contract.spec.cjs` cubre estáticamente la separación draft/envío, autenticación, RPC, bloqueo, scope de propietario y reemplazo permitido solo en estado draft. No ejecuta PostgreSQL ni demuestra RLS/concurrencia en vivo.
- Existe `tests/deployed-user-preferences.spec.cjs`: prueba live autenticada que modifica temporalmente la preferencia del usuario y restaura el valor previo (o elimina la fila si no existía). El workflow la ejecuta solo con `workflow_dispatch` o un push cuyo mensaje incluya `[run-preferences-test]`.
- Existe `tests/deployed-edge-function-integration.spec.cjs`: prueba live que crea una solicitud temporal, invoca `autonomiq-ai` y elimina/verifica la eliminación de esa solicitud. Requiere credenciales TEST y la variable `AUTONOMIQ_TEST_GEMINI_FREE_TIER_CONFIRMED=true`; el workflow además exige la variable de repositorio correspondiente y un disparador explícito `[run-gemini-test]` o `workflow_dispatch`.
- Existe `tests/deployed-edge-function-smoke.spec.cjs`: prueba remota de solo lectura funcional (preflight CORS y rechazo sin sesión) que el workflow ejecuta en el job de smoke.
- La auditoría confirma que ya hay harness y gates para preferencias/Gemini; no se deben volver a crear ni lanzar automáticamente pruebas que escriben datos. El flujo live de borradores Resend aún no tiene una prueba dedicada de create/recover/replace con PostgreSQL/Auth reales identificada en el inventario.

### Entorno y seguridad
- Los workflows de despliegue auditados en el bloque anterior apuntan al project ref `agizfwkfguahrkjxedrc` (AUTONOMIQ-TEST). La etiqueta `PRODUCTION` asociada a la única rama `main` describe la rama principal/producción de ese proyecto Supabase; no demuestra que sea el entorno comercial de producción de AUTONOMIQ. La separación relevante se verifica por el project ref del proyecto TEST.
- En este bloque solo se leyó GitHub. No se ejecutó ningún test, no se invocó Supabase, no se modificaron datos, no se enviaron correos, no se desplegó, no se modificaron secretos ni se activó billing. Producción comercial permanece intacta.
- No se ha probado todavía el flujo live de borradores Resend con PostgreSQL/Auth/RLS. Tampoco se ha confirmado mediante ejecución local un harness de PostgreSQL aislado.

### Decisión y siguiente paso
- No repetir contratos existentes ni disparar los workflows de preferencias/Gemini: ambos pueden escribir datos.
- Siguiente paso técnico: inspeccionar configuración Supabase y migraciones para determinar si se puede levantar una base local aislada y probar allí la RPC de borradores con dos usuarios, recuperación idempotente, reemplazo condicionado al estado draft y aislamiento RLS. Si el entorno local no existe o requiere cambios de herramientas, preparar primero un plan seguro; no usar la base remota como sustituto.
- Mantener Resend sin nuevos envíos y no invocar `approve_and_send`. Cerrar Resend solo tras validar el ciclo de borradores y permisos con PostgreSQL/Auth reales en entorno aislado.
- Tras cerrar Resend, continuar con la integración Stripe en modo de pruebas y sin activar billing ni realizar cargos. La captación comercial, landing pages y publicidad automatizada se desarrollarán después de asegurar el flujo del producto y sus controles de consentimiento, presupuesto y revisión humana.


## 104. Viabilidad de pruebas PostgreSQL locales para borradores Resend (2026-12-22)

### Configuración y migraciones inspeccionadas
- `supabase/config.toml` (blob `6b83d665eca4388cd0888db66a456dc2165bcbf0`) declara `project_id = "agizfwkfguahrkjxedrc"`, el identificador de AUTONOMIQ-TEST. La configuración no contiene credenciales ni una URL remota.
- Existe `supabase/migrations/202612200002_test_environment_baseline.sql`, que crea el esquema mínimo de empresas, clientes, solicitudes y citas, con relaciones y RLS por propietario.
- Existe `supabase/migrations/202612210001_email_outbox.sql` y las migraciones posteriores `202612220001` a `202612220004` para borradores atómicos, reemplazo condicionado, restricción de INSERT y eventos webhook.
- No existe actualmente el directorio `supabase/tests/`; tampoco hay un paquete de pruebas SQL pgTAP en el repositorio.
- Las migraciones de Stripe `202612220005` a `202612220007` están presentes, pero indican expresamente que requieren revisión/autorización para aplicarse a AUTONOMIQ-TEST. CI no las aplica automáticamente.

### Conclusión técnica
- El repositorio sí contiene una migración baseline suficiente para plantear un entorno local Supabase aislado y aplicar la cadena de migraciones desde cero, sin conectarse al proyecto remoto.
- Es viable añadir pruebas SQL pgTAP para dos usuarios autenticados que validen creación y recuperación del mismo borrador, reemplazo explícito, rechazo de acceso cruzado y restricción de escritura directa.
- No se ha comprobado disponibilidad de Docker en el Mac ni se ha ejecutado `supabase start`, `supabase db reset` o `supabase test db`. Por tanto, la viabilidad está respaldada por la configuración/migraciones, pero el entorno local aún no está probado.

### Seguridad y siguiente paso
- Solo se inspeccionaron archivos de GitHub. No se conectó al proyecto Supabase remoto, no se aplicaron migraciones, no se escribieron datos, no se enviaron correos, no se desplegó y no se tocó producción ni billing.
- Siguiente bloque: añadir un conjunto pequeño de pruebas pgTAP y un job de CI que arranque Supabase local efímero, aplique las migraciones y ejecute las pruebas; el job no debe recibir secretos ni URL remota. No incluir migraciones ni acciones de Stripe en el job.
- Si el arranque local/CI no puede completarse de forma reproducible, detenerse y corregir el harness antes de considerar cualquier prueba remota. No utilizar AUTONOMIQ-TEST remoto para sustituir este entorno local.


## 105. Primera prueba PostgreSQL aislada para Resend y corrección de reemplazo (2026-12-22)

### Cambios realizados en GitHub
- Rama: `feature/auth-recovery-test`.
- Commits de implementación:
  - `5b7091f7060fec2d94375df8cd750d1dc7529465`: nueva migración `supabase/migrations/202612220008_resend_draft_replace_requires_existing.sql`.
  - `e69d9325c65d4762c08a006fed8a0d830c211f67`: nueva prueba SQL `supabase/tests/resend_email_drafts.test.sql`.
  - `75de813b85f3914253709d2aed3953513ba35689`: job `resend-postgres-isolated` en `.github/workflows/autonomiq-checks.yml`.
- La migración corrige un caso detectado en el código existente: si se pedía reemplazar un borrador que ya no estaba en estado `draft`, la RPC podía continuar por la rama de creación e insertar un nuevo borrador. Ahora `p_replace_existing=true` sin borrador editable genera una excepción y no crea uno nuevo.
- La prueba pgTAP cubre 10 aserciones: creación, recuperación sin duplicar, no sobrescritura al recuperar, reemplazo explícito, persistencia, aislamiento entre dos propietarios, bloqueo de INSERT directo, rechazo de reemplazo tras salir de draft y ausencia de fila duplicada.
- El job de CI inicia un Supabase local efímero, aplica migraciones localmente y ejecuta `supabase test db`. No recibe URL remota, claves, tokens ni secretos. No despliega ni accede a AUTONOMIQ-TEST remoto.

### Estado de verificación
- GitHub confirma los tres archivos en la rama y el job nuevo aparece en el workflow.
- Workflow run #316, ID `51147264726`, commit `75de813b85f3914253709d2aed3953513ba35689`: en curso en la última consulta.
- En la ejecución, el smoke remoto de solo lectura de AUTONOMIQ-TEST terminó `success`; las pruebas remotas de preferencias y Gemini quedaron `skipped`.
- Los contratos estáticos de Resend, Stripe y seguridad, el type-check de Edge Functions y las comprobaciones de HTML/JavaScript terminaron `success` hasta el último estado observado.
- El job local `resend-postgres-isolated` estaba ejecutando `supabase start`; todavía no se ha confirmado el resultado de reset de migraciones ni pgTAP. No declarar estas pruebas superadas hasta que finalice CI.

### Límites de seguridad
- No se conectó ni escribió en Supabase remoto. No se envió correo, no se invocó `approve_and_send`, no se desplegó, no se activó billing y no se tocó producción.
- La corrección está añadida como migración nueva; no se reescribieron migraciones históricas.
- Resend sigue pendiente de validación completa: el nuevo test local debe pasar y aún falta validar la operación real de lectura/creación de borradores y permisos con el backend de TEST, sin envío.

### Siguiente paso
- Consultar el resultado del workflow #316. Si falla el arranque, las migraciones o pgTAP, corregir el harness local y volver a ejecutar CI antes de continuar. Si pasa, documentar el resultado y evaluar una validación autenticada de TEST limitada a borradores, manteniendo desactivado el envío.

## 106. Corrección del orden de migraciones para base local limpia (2026-12-22)

### Diagnóstico y cambio
- Rama: `feature/auth-recovery-test`.
- El workflow #316 (`51147264726`) terminó `failure` en el job `resend-postgres-isolated`. El log mostró que la migración `202612200001_add_service_request_review_fields.sql` intentaba alterar `public.service_requests` antes de que la baseline `202612200002_test_environment_baseline.sql` creara la tabla.
- Se corrigió la migración inicial para comprobar `to_regclass('public.service_requests')` y añadir columnas/índice solo cuando la tabla ya existe. En una instalación limpia, la baseline posterior crea esos campos e índice; en una base existente, la migración conserva su función de añadirlos. No se reordenaron ni reescribieron migraciones históricas.
- Archivo modificado: `supabase/migrations/202612200001_add_service_request_review_fields.sql`.
- Commit: `7077adf72eb5f61fd984372cefd10c639a1c1f1f`.
- Se volvió a leer el archivo desde GitHub y se verificó el contenido guardado (blob `3e4993b596dc67beeda31094a54884465cf6054b`).

### Verificación y límites
- El commit generó ejecuciones de los workflows de despliegue de email/webhook, ambas observadas como `skipped`; no se observó todavía una nueva ejecución de `AUTONOMIQ branch checks` para este commit en la consulta realizada. Por tanto, la corrección está guardada pero aún no está validada por una reconstrucción local PostgreSQL/pgTAP.
- El fallo anterior del job local sigue siendo un fallo real del run #316; no se marca como superado.
- No se conectó a Supabase remoto, no se aplicaron migraciones remotas, no se escribieron datos, no se enviaron correos, no se desplegó, no se activó billing y no se tocó producción.

### Siguiente paso
- Confirmar que GitHub Actions inicia `AUTONOMIQ branch checks` para el commit `7077adf`. Si no se inicia automáticamente, inspeccionar la configuración/estado del workflow y ejecutar solo el CI de rama por un mecanismo seguro. Después revisar logs de `supabase db reset --local` y `supabase test db`; corregir cualquier siguiente fallo antes de considerar Resend validado.

## 107. CI completo y pruebas PostgreSQL aisladas de Resend superadas (2026-12-22)

### Rama, commits y ejecuciones
- Repositorio: `ikerato/Autonomiq`; rama: `feature/auth-recovery-test`.
- Commit de código validado: `7077adf72eb5f61fd984372cefd10c639a1c1f1f`.
- Workflow #317, run ID `51147946389`: **success**.
- Job `resend-postgres-isolated`: **success**. Se inició Supabase local efímero, se aplicaron desde cero todas las migraciones locales (incluidas las migraciones de Stripe presentes en la rama, sin aplicarlas al proyecto remoto) y se ejecutó `supabase test db`.
- Log de pgTAP: `supabase/tests/resend_email_drafts.test.sql .. ok`; `Files=1, Tests=10`; `Result: PASS`.
- Job `static-checks`: **success**, incluidas pruebas de seguridad Edge Function, contratos de Resend y Stripe, privilegios de migración, type-check, HTML/JavaScript y validación de navegador/AI Manager.
- Job `deployed-test-smoke`: **success**; comprobación remota de solo lectura. Las pruebas live de preferencias y Gemini quedaron **skipped** por no tener disparador explícito.
- Workflow de despliegue de email asociado al mismo commit, run ID `51147946454`: **skipped**. No se desplegó código.

### Interpretación y límites
- La corrección de orden de migraciones de la sección 106 queda validada en una reconstrucción limpia de Supabase local.
- Las diez aserciones PostgreSQL/Auth/RLS de borradores Resend pasan en entorno local aislado: creación, recuperación sin duplicados, no sobrescritura, reemplazo explícito, persistencia, aislamiento de propietario, restricción de INSERT directo y rechazo del reemplazo cuando ya no existe un borrador editable.
- Esto valida migraciones y RPC en PostgreSQL local; **no** demuestra todavía el flujo autenticado de borradores contra AUTONOMIQ-TEST ni el envío real mediante Resend. No se invocó `approve_and_send` ni se enviaron correos.
- No se ejecutaron escrituras remotas, no se aplicaron migraciones a Supabase remoto, no se activó billing y no se tocó producción.

### Siguiente paso exacto
- Revisar la configuración/estado del proyecto AUTONOMIQ-TEST y preparar una validación autenticada remota, estrictamente limitada a crear/recuperar/reemplazar borradores de prueba y verificar RLS, sin enviar correo. Antes de cualquier escritura remota, confirmar que el proyecto y los datos de prueba son inequívocamente TEST y que la prueba limpia sus datos. Mantener el envío desactivado. No avanzar a Stripe hasta completar esa validación de Resend.

## 108. Validación autenticada de borradores Resend en AUTONOMIQ-TEST (2026-12-22)

### Cambios de prueba y CI
- Rama: `feature/auth-recovery-test`.
- Commit de prueba: `a3eb2acc3b2ce944ca564771ad95a87d42790a4d` — añade `tests/deployed-resend-drafts.spec.cjs`.
- Commit de workflow: `3fd035edda355041769092eab65e3c842190e657` — añade comprobación de sintaxis y un paso live condicionado exclusivamente al marcador `[run-resend-drafts-test]`.
- El test fija el hostname a `agizfwkfguahrkjxedrc.supabase.co` (AUTONOMIQ-TEST), requiere las credenciales dedicadas de TEST y reutiliza una empresa existente sin modificarla. Crea un cliente y una solicitud temporales con correo `.invalid`, ejecuta únicamente la acción `draft`, y limpia/verify la eliminación de la solicitud, borrador en cascada y cliente.
- Cobertura live: creación del borrador; recuperación del mismo ID sin sobrescribir; reemplazo explícito conservando ID; lectura RLS del propietario; rechazo de INSERT directo; una única fila por solicitud.
- El test no llama a `approve_and_send`, no invoca el proveedor Resend y no realiza envíos.

### Resultado live comprobado
- Workflow #318, run ID `51148744383`, commit `3fd035edda355041769092eab65e3c842190e657`: **success** (todos los jobs).
- Job `deployed-test-smoke`: **success**. Smoke remoto: 2 passed. Prueba autenticada de borradores Resend: **1 passed (15.7 s)**.
- Job `static-checks`: **success**. Incluye contratos, seguridad, type-check y pruebas de navegador/AI Manager.
- Job `resend-postgres-isolated`: **success**. Supabase local, reset completo de migraciones y pgTAP: `Files=1, Tests=10`, `Result: PASS`.
- Resultado global del run #318: **success**; los tres jobs (`static-checks`, `deployed-test-smoke`, `resend-postgres-isolated`) finalizaron correctamente.
- La prueba live usó los secretos de TEST presentes en GitHub Actions y verificó su limpieza mediante el propio test.
- Job `static-checks`: **success**, incluyendo contratos, seguridad, type-check y pruebas de navegador/AI Manager.
- Job `resend-postgres-isolated`: **success**. Supabase local efímero arrancó, `supabase db reset --local` aplicó desde cero todas las migraciones y `supabase test db` pasó: `Files=1, Tests=10`, `Result: PASS`.
- Workflows `Deploy AUTONOMIQ email to TEST` y `Deploy Resend webhook to AUTONOMIQ-TEST` asociados al commit: **skipped**. No se desplegó ninguna función.

### Seguridad y alcance
- El test solo escribe registros temporales en AUTONOMIQ-TEST bajo la sesión del usuario de pruebas. La empresa existente no se modifica; el cliente, solicitud y borrador temporales se eliminan y se verifica su ausencia.
- No se envió correo, no se invocó `approve_and_send`, no se habilitó Resend delivery, no se cambiaron secretos, no se aplicaron migraciones remotas, no se activó billing y no se tocó producción.
- La prueba confirma el flujo de borradores en la Edge Function desplegada de TEST y los permisos RLS de lectura/creación. No confirma el envío real de correo, webhooks de entrega ni recepción en buzón.

### Siguiente paso exacto
- Esperar y verificar el resultado final del job `resend-postgres-isolated` del run #318. Si pasa, Resend quedará validado para el ciclo de borradores sin envío. Después revisar los pendientes de integración de entrega/webhook y el control explícito de activación; no realizar ningún envío real sin autorización expresa. Solo entonces pasar al bloque Stripe en modo test, sin cargos ni billing.

## 109. Auditoría inicial de Stripe tras validar Resend (2026-12-22)

### Estado de código verificado
- Rama: `feature/auth-recovery-test`; repositorio `ikerato/Autonomiq`.
- Migraciones presentes: `202612220005_company_billing.sql`, `202612220006_stripe_trial_and_webhook_ledger.sql` y `202612220007_stripe_subscription_reconciliation.sql`.
- Edge Function presente: `supabase/functions/stripe-webhook/index.ts`, con verificación de firma sobre el cuerpo HTTP sin modificar, tolerancia temporal de 5 minutos, ledger idempotente, cola de reconciliación por generación/lease y consulta de la suscripción canónica a Stripe antes de aplicar su estado.
- Política de acceso de facturación en `supabase/functions/_shared/billing.ts`: trial con fecha de expiración, acceso activo, gracia de 7 días para `past_due`, cancelación al final del periodo y cierre seguro para estados no pagados/incompletos.
- Tests existentes: contratos de migraciones de billing/trial/ledger/reconciliación/webhook y tests Deno de firma, handler y reglas de acceso. Run #318 pasó todos los tests existentes y aplicó las migraciones 005–007 en la base local efímera.

### Carencias detectadas (Stripe aún no es integración completa)
- La inspección de `index.html` (blob `2c7922b5d7e03fe6e79eba671f18b072d5e30e09`) no encontró referencias a Stripe, suscripciones, checkout ni billing; no hay interfaz de facturación conectada.
- El inventario de `supabase/functions` contiene solo `stripe-webhook` como función Stripe. No existe todavía una función de creación de Checkout Session, Customer Portal, alta de cliente o inicio de suscripción.
- No se encontró un workflow de despliegue de Stripe; el workflow actual de rama solo aplica migraciones a Supabase local efímero. Las migraciones 005–007 indican que no deben aplicarse al proyecto remoto sin revisión/autorización.
- En la auditoría inicial aún no había pruebas pgTAP específicas de Stripe; se añadieron y ejecutaron después en el bloque documentado en la sección 110. Los contratos estáticos y tests Deno siguen siendo complementarios a esas pruebas SQL.
- No se ha comprobado ni configurado una cuenta Stripe, claves de test, Price IDs ni webhook secret. No inventar valores ni activar billing.

### Seguridad y límites
- No se llamó a Stripe, no se crearon clientes/productos/suscripciones, no se procesaron pagos, no se modificaron secretos y no se aplicaron migraciones al Supabase remoto.
- No se ha desplegado `stripe-webhook`; el código presente no equivale a una integración activa.
- Mantener modo test únicamente cuando se disponga de credenciales/Price IDs de prueba y autorización para configurarlos. No introducir datos de tarjeta ni ejecutar cargos reales.

### Siguiente paso exacto
- Las pruebas pgTAP locales de Stripe ya están añadidas y pasan (sección 110). Siguiente bloque: diseñar Checkout Session y Customer Portal server-side, con precios/configuración exclusivamente de test y controles de autorización.
- Antes de enlazar una cuenta Stripe o añadir secretos/Price IDs, pedir al usuario solo los datos/permisos imprescindibles. No crear productos ni precios en una cuenta, no activar billing ni ejecutar cargos. Sin despliegue a producción.

## 110. Pruebas PostgreSQL aisladas para Stripe (2026-12-22)

### Cambios
- Rama: `feature/auth-recovery-test`.
- Archivo nuevo: `supabase/tests/stripe_billing.test.sql`.
- Cubre 32 aserciones pgTAP: trial claim una sola vez por propietario; ledger de eventos idempotente y detección de reutilización de ID con payload distinto; claim concurrente, reintento y finalización; generación de reconciliación, lease, fencing de snapshot obsoleto, aplicación de snapshot canónico y bloqueo de mapeo de customer incorrecto; privilegios de tablas/RPC y RLS de lectura por propietario.
- Fixtures de dos propietarios y dos empresas con IDs fijos dentro de transacción; el test termina en `ROLLBACK`. No necesita claves Stripe ni hace llamadas externas.
- Commits de implementación/corrección: `405628008ff1e00f1cb054033a0fa2cfd63f0e90`, `d6c4dbb12c0cd33e0615da0369239c3c4942cd40`, `7b7f9b2c4105568f4997e2ae46aa448e9263b3bb`. Las primeras ejecuciones detectaron y permitieron corregir el número de aserciones y la propiedad del fixture de trial; no se ocultaron los fallos intermedios.

### Resultado verificado
- Workflow #322, run ID `51149496271`, commit `7b7f9b2c4105568f4997e2ae46aa448e9263b3bb`: **success**.
- `resend-postgres-isolated`: **success**. Supabase local efímero, reset de todas las migraciones y pgTAP: `supabase/tests/resend_email_drafts.test.sql .. ok`; `supabase/tests/stripe_billing.test.sql ....... ok`; `Files=2, Tests=42`; `Result: PASS`.
- `static-checks`: **success**, incluidos contratos Stripe/Resend, tests Deno de firma/handler/billing, type-check y pruebas de navegador.
- `deployed-test-smoke`: **success**; smoke remoto de solo lectura. Las pruebas live de preferencias/Gemini no se activaron.
- Workflows de despliegue email/webhook: **skipped**. No se desplegó ninguna función.

### Límites
- La validación Stripe realizada hasta ahora es local/aislada: prueba SQL, lógica de webhook con dependencias simuladas y política de acceso. No demuestra conexión con una cuenta Stripe ni recepción real de webhooks.
- No se conectó con Stripe, no se crearon productos/precios/clientes/suscripciones, no se procesaron pagos, no se modificaron secretos ni se aplicaron migraciones al Supabase remoto.

### Siguiente paso exacto
- Diseñar la capa server-side de Checkout Session y Customer Portal en modo test, definiendo de forma explícita los límites de empresa/usuario, catálogo/Price IDs, URL de retorno, idempotencia, autorización y validación de webhook. No activar ni desplegar hasta disponer de configuración de test confirmada y permisos necesarios. No crear cargos ni activar billing.

## 111. Corrección del vínculo entre cliente y suscripción Stripe (2026-12-22)

### Diagnóstico
- El webhook anterior solo buscaba `company_billing` por `stripe_subscription_id`. En el alta inicial desde Checkout, la empresa ya puede tener `stripe_customer_id`, pero el ID de suscripción todavía no está asociado; el primer evento `customer.subscription.created` habría quedado sin mapeo y sería reintentado sin poder reconciliar.
- Se confirmó leyendo `supabase/functions/_shared/stripe_webhook_handler.ts`, el parser `stripe_webhook.ts` y la migración de reconciliación.

### Cambios
- Nueva migración `supabase/migrations/202612220009_stripe_subscription_customer_binding.sql`: RPC `bind_stripe_subscription_to_customer(text,text)`, solo ejecutable por `service_role`. Vincula un `sub_...` únicamente con el registro `company_billing` que ya contiene el `cus_...`; permite repetición idempotente del mismo vínculo y no permite sustituir una suscripción ya asociada.
- `stripe_webhook.ts`: el parser exige un customer ID válido y admite customer expandido o string.
- `stripe_webhook_handler.ts`: tras verificar firma y registrar/claimar el evento, llama al RPC de vínculo con el customer ID del evento firmado; después consulta el registro de billing y recupera la suscripción canónica de Stripe, comprobando customer y price antes de aplicar el snapshot.
- Tests Deno de parser/handler ampliados; contrato estático de webhook ampliado; `supabase/tests/stripe_billing.test.sql` ampliado de 32 a 38 aserciones para vínculo inicial, idempotencia, customer no mapeado, intento de rebind e IDs malformados.
- Commits del bloque: `5ce176320db9bd854e340253769e17901861e00f`, `e9e6a8418dcca573aad56b0c4a33bd3321fd0bfc`, `6747e72ee2db7cfb9e089859cd84bfb9bb371110`, `167aa9d44a5faa1e42eab8e7f17aab4b9727675a`, `09d4e0f9a34c0616a2667517e599ef2cdf52c4fe`, `64e7dc5a32e0cd29a8b69812e28324c2a0a7c511`, `87acf5ea525d097072c21087792f0e73e35bc917`.

### Verificación observada hasta ahora
.
- Workflow #331, run ID `51150992173`, commit `02e28ffc591aebb20955b2fe3698785bbb06b12c`: **in_progress** en la última consulta; pgTAP aún no está confirmado.
- Los workflows de despliegue de email/webhook asociados a este bloque quedaron **skipped**. No se desplegó ninguna función.

### Seguridad y siguiente paso
- La migración solo se ha ejecutado en el harness local efímero de CI; no se ha aplicado al Supabase remoto.
- No se conectó con Stripe, no se crearon clientes/suscripciones, no se hicieron pagos ni se modificaron secretos.
- Siguiente paso: confirmar el resultado del run #329 y corregir cualquier fallo de pgTAP. Después continuar con Checkout Session/Customer Portal en modo test, usando configuración de precio exclusivamente server-side y sin crear cargos ni activar billing.
