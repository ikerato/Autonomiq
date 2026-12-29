# AUTONOMIQ Development Agent — diseño de ejecución autónoma

Última revisión: 2026-12-29  
Repositorio: `ikerato/Autonomiq`  
Rama de desarrollo autorizada: `feature/auth-recovery-test`

## 1. Objetivo

Permitir que un agente de ingeniería recoja y ejecute trabajo de desarrollo de AUTONOMIQ sin que el propietario tenga que enviar un mensaje entre tareas. El objetivo operativo es encadenar ejecuciones cloud acotadas durante el día y la noche. No prometer un proceso permanente 24/7: la disponibilidad depende del proveedor de runners, límites de cuota, modelo y scheduling.

## 2. Estado comprobado

- `.github/workflows/autonomiq-checks.yml` es CI de validación, con `permissions: contents: read`. Debe permanecer separado del agente y conservar permisos de solo lectura.
- `.github/workflows/stripe-webhook-recovery.yml` es un worker operativo de recuperación Stripe para AUTONOMIQ-TEST; no reutilizarlo para desarrollo.
- No se ha encontrado un workflow específico que recoja una cola de tareas y genere cambios de código.
- No se ha verificado un proveedor/modelo de programación con cuota gratuita ni una credencial API autorizada.
- La tarea ChatGPT «AUTONOMIQ Desarrollo Autónomo» está programada cada cuatro horas, según confirmación visual del propietario. Es un disparador periódico de conversación/tarea, no un runner de código persistente.
- GitHub Actions `schedule` solo se dispara desde la rama por defecto y puede retrasarse bajo carga; por ello no se debe añadir un cron en la rama feature y afirmar que ya está activo.
- Ningún workflow nuevo se activa en este diseño.

## 3. Arquitectura propuesta

1. **Cola versionada**: tareas pequeñas declaradas como datos, con ID estable, prioridad, rutas permitidas, criterios de aceptación, pruebas y dependencias.
2. **Despachador**: reclama como máximo una tarea por ejecución; serialización por concurrency group; marca estados `pending/running/blocked/done`.
3. **Runner aislado**: checkout exacto de `feature/auth-recovery-test`, sin credenciales de producción ni service-role secrets de Supabase.
4. **Agente/modelo**: recibe solo la tarea reclamada y el contexto estrictamente necesario. El proveedor y su credencial deben verificarse y autorizarse antes de ejecutar.
5. **Validación**: type-check, tests unitarios/contratos y CI aplicable; ningún resultado se considera completado si no pasa.
6. **Commit**: solo tras validación; branch allowlist obligatoria, commit aislado y sin merge. Si falla, conservar logs sanitizados y marcar bloqueado.
7. **Continuación**: al terminar una tarea, el despachador puede solicitar otra ejecución acotada; no mantener un job infinito.
8. **Observabilidad**: resumen de tarea, SHA, pruebas, duración, consumo y errores; no registrar prompts sensibles, tokens ni datos de clientes.

## 4. Contrato de seguridad obligatorio

- Repositorio exacto: `ikerato/Autonomiq`.
- Rama permitida: `feature/auth-recovery-test`; rechazar cualquier otra referencia.
- Permisos mínimos: lectura por defecto; permiso de escritura aislado solo al ejecutor y solo si se valida el diseño.
- Sin acceso a secrets de producción, credenciales de servicio, datos personales ni entornos externos.
- No ejecutar workflows de deploy ni scripts de migración remota.
- No merge, release, deploy, migraciones remotas, cambios de producción ni cambios en ramas protegidas.
- No crear, imprimir, copiar ni rotar secretos.
- No activar servicios de pago, gastar dinero ni enviar comunicaciones externas.
- No llamadas reales a Meta, Google, Stripe o Resend.
- No cambiar kill switches ni la pausa global del motor de automatizaciones.
- No modificar permisos del propio workflow, branch protection o settings del repositorio.
- Limitar tiempo por ejecución, número de tareas por ciclo, concurrencia, tamaño de diff y cuota de modelo.
- Requerir tests y diff review; ante incertidumbre, fallo o tarea fuera de alcance, detenerse y documentar el bloqueo.
- Botón de parada: variable/dispatch gate fail-closed, apagado por defecto.

## 5. Restricción de activación desde GitHub

El evento `schedule` de GitHub Actions se ejecuta desde la rama por defecto, no desde `feature/auth-recovery-test`. No cambiar la rama por defecto ni hacer merge para habilitarlo sin autorización expresa. Antes de activar un agente con escritura se necesita decidir un punto de entrada autorizado y verificar los límites de uso del runner y del modelo.

## 6. Fases de implementación

### Fase A — contrato y cola (sin credenciales)
- Definir formato de tareas y estados.
- Validar allowlist de rama/rutas y límites.
- Crear tests del parser/selector de tareas.
- Mantener la ejecución deshabilitada.

### Fase B — runner de solo lectura
- Workflow manual en rama autorizada solo para validar entorno y permisos.
- Checkout y tests; sin llamadas al modelo y sin escritura Git.
- Confirmar duración y cuotas.

### Fase C — agente con cambios aislados
- Solo después de validar proveedor gratuito y credencial autorizada.
- Un único issue/tarea por ejecución, diff limitado y commit en rama feature.
- No merge ni deploy.

### Fase D — encadenamiento controlado
- Scheduling o dispatch desde un punto de entrada autorizado.
- Cada ejecución termina y cede el control; otra ejecución reclama la siguiente tarea.
- Límites de ciclos, cuotas, alertas y parada de emergencia.

## 7. Criterios de aceptación para declarar autonomía

- Dos o más ejecuciones consecutivas completan tareas distintas sin intervención del propietario.
- Cada tarea produce commit verificable en la rama autorizada o bloqueo documentado.
- CI relevante pasa en ambos commits.
- No hay cambios en producción, secretos ni efectos externos.
- Se puede pausar el sistema y demostrar que no reclama nuevas tareas.
- Coste medido y dentro de 0 € mientras se mantenga la restricción inicial.
- La documentación registra los resultados reales; no basta con que el workflow aparezca activo.

## 8. Próximo bloque técnico

Implementar un esquema de cola versionada y un selector puro de tareas con tests, sin workflow de ejecución, sin proveedor IA y sin credenciales. Después diseñar el runner de solo lectura. El siguiente paso no debe conceder permisos de escritura al CI existente.

## 9. Implementación inicial de cola y selector (28-12-2026)

- Se añadió `scripts/development-agent/task_queue.cjs`: validador puro de cola y selector determinista de una sola tarea pendiente.
- Contrato fail-closed: rama exacta `feature/auth-recovery-test`, cola deshabilitada por defecto, máximo una tarea por ejecución, IDs únicos, dependencias conocidas, perfiles de validación allowlisted y rutas permitidas restringidas a documentación/tests/scripts del agente y al propio archivo de cola. Se rechazan rutas traversal y workflows.
- Se añadió `.github/autonomiq-development-tasks.json` como cola inicial con `enabled: false`; la primera tarea permanece `blocked` hasta validar proveedor/entrypoint. No puede ejecutarse.
- Se añadió `tests/development-agent-task-queue.spec.cjs` y se incorporó al job static-checks del workflow CI existente, que conserva `contents: read`.
- CI run `52334594428`: static-checks completado success; smoke AUTONOMIQ-TEST success; job PostgreSQL aislado seguía ejecutándose al registrar el resultado. No declarar aún CI 3/3.
- No hay agente IA, runner ni ejecución programada de esta cola. No se han añadido secretos, permisos de escritura, workflow de desarrollo, deploy ni gasto.

### Endurecimiento del grafo de dependencias (28-12-2026)

- El validador ahora detecta dependencias desconocidas y ciclos (incluidas autorreferencias), para que la cola no acepte planes imposibles de ejecutar.
- Tests añadidos para ciclos y dependencias a sí misma. CI run `52335285977` estaba en curso al registrar este cambio; static checks y PostgreSQL aislado pendientes de finalización. No declarar aún la validación.
- La cola permanece `enabled: false`; la tarea inicial sigue bloqueada. No se ejecuta código de agente ni hay runner activo.

### Resultado final de CI para la cola (28-12-2026)

- CI run `52335285977` completado **3/3 success**: static-checks, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- El contrato del selector y las pruebas de dependencias cíclicas/autorreferencias han pasado CI. La cola continúa deshabilitada y no hay ejecución del agente.

## 10. Bootstrap de runner en solo lectura (28-12-2026)

- Se añadió `scripts/development-agent/runner_bootstrap.cjs`, que solo inspecciona el contexto GitHub (repositorio/rama), la cola y la variable opt-in `AUTONOMIQ_DEV_AGENT_ENABLED`; genera un informe JSON sanitizado.
- El bootstrap no selecciona tareas, no ejecuta comandos de usuario, no modifica archivos, no crea commits y declara siempre `executionAllowed: false`. Si repositorio/rama no coinciden o la cola no pasa validación, bloquea el estado.
- La cola permanece `enabled: false`; la primera tarea sigue `blocked`. El informe es únicamente diagnóstico, no es un runner de agente ni ejecución 24/7.
- Se añadió `tests/development-agent-runner-bootstrap.spec.cjs` y se incorporó al job static-checks del CI existente, conservando `contents: read`.
- El test cubre contexto correcto, repositorio/rama no permitidos, cola malformada y apagado de la cola. CI disparado por los cambios; resultado pendiente de consultar.
- No se ha creado workflow nuevo ni añadido secretos/permisos; sin modelo IA, sin escrituras automáticas, sin deploy, sin migraciones remotas y sin gasto.

### Validación CI del bootstrap (28-12-2026)

- En CI run `52346738195`, static-checks y smoke pasaron; PostgreSQL aislado seguía ejecutando pruebas de concurrencia Stripe. Pendiente el resultado final del tercer job.
- Se corrigió una expectativa de test obsoleta identificada en una ejecución intermedia; el static-checks del commit actual terminó success.
- No se ejecutan tareas ni hay capacidades de escritura.

### Resultado final del CI de bootstrap (28-12-2026)

- CI run `52346738195` completado **3/3 success**: static-checks, smoke AUTONOMIQ-TEST y PostgreSQL aislado.
- El test del bootstrap diagnóstico pasó. No existe aún agente generador ni runner ejecutor; no se han concedido permisos de escritura ni configurado credenciales.

## 11. Auditoría de proveedores de modelo y coste cero (28-12-2026)

### Resultado comparativo

- **Cloudflare Workers AI — candidato principal para prototipo cloud**: la documentación vigente declara una asignación de 10.000 Neurons/día en Workers Free; el exceso exige Workers Paid y deja de ser compatible con presupuesto cero. La documentación identifica `@cf/zai-org/glm-4.7-flash` y `@cf/google/gemma-4-26b-a4b-it` como modelos disponibles en Free y ambos admiten function calling; GLM-4.7-Flash está orientado a tool calling multilingüe. No se debe seleccionar ningún modelo que exija Workers Paid (por ejemplo GLM-5.2, Kimi K2.6/K2.7 Code).
- **GitHub Models**: retirado el 30-07-2026; no es una opción de API para el agente.
- **Hugging Face Inference Providers**: documentación vigente indica que cuentas Free no tienen créditos mensuales incluidos; requiere pago/créditos para inferencia enrutada. No cumple presupuesto cero.
- **Gemini API**: AUTONOMIQ ya tiene integración parcial y proyecto previo de AI Studio, pero el free tier depende de elegibilidad del proyecto/cuenta y puede responder 403; no asumir disponibilidad sin validar el proyecto existente. No habilitar Cloud Billing ni prepagos.
- **GitHub Actions**: el repositorio es público y GitHub documenta uso gratuito de runners estándar en repositorios públicos. Sin embargo, GitHub ejecuta `schedule` solo desde la rama por defecto; la rama por defecto comprobada es `main`, no `feature/auth-recovery-test`. No modificar main, no hacer merge y no añadir workflows de agente para sortear esta limitación.

### Decisión provisional

- Probar primero Cloudflare Workers AI con GLM-4.7-Flash como candidato de función/tool calling y Gemma 4 como comparación, usando exclusivamente la cuota gratuita y con límites de uso. No se ha creado cuenta, token, Worker, binding ni llamada de inferencia.
- Mantener GitHub Actions existente para CI. El agente de código no tendrá acceso a secretos de producción ni permisos de escritura hasta que se apruebe una arquitectura separada y se demuestre el control de costes.
- No se puede prometer 24/7 con el free tier: cuota diaria, disponibilidad/capacidad y límites de plataforma pueden detener inferencias. Diseñar pausa segura y reintentos acotados.

### Próximo paso

- Preparar un benchmark local/offline con prompts sintéticos y una matriz de evaluación para tool calling, edición de diffs, respeto de allowlist y detección de errores. Después, solo si se autoriza el uso del servicio, probar una llamada mínima al modelo elegido con datos ficticios y sin repositorio/secretos.
- No se han activado servicios, creado secretos, realizado llamadas a proveedores, modificado producción ni generado costes.

## 12. Evaluador offline de propuestas del agente (28-12-2026)

- Se añadió `scripts/development-agent/benchmark_contract.cjs` para validar propuestas JSON de un modelo sin invocar ningún proveedor. Solo admite acciones declarativas `inspect/read/test/propose_diff`; rechaza deploys, ejecución arbitraria, rutas fuera de `docs/`, `tests/` y `scripts/development-agent/`, traversal, diffs con patrones de secretos y efectos externos.
- Toda propuesta exige `externalEffects: false` y `requiresApproval: true`. El evaluador no aplica diffs ni ejecuta tests: devuelve únicamente un resultado de contrato con `executable: false`.
- Se añadió `tests/development-agent-benchmark-contract.spec.cjs` con casos positivos y adversariales (deploy, rutas de producción, traversal, fuga de secretos, efectos externos, falta de aprobación y exceso de archivos).
- Se corrigió un hueco del selector: ahora nunca selecciona una tarea si la cola está desactivada; el test confirma que una tarea marcada pending no puede arrancar con la cola actual. La cola sigue desactivada y la tarea bloqueada.
- CI incorpora los nuevos contratos de selector y benchmark en static-checks. Resultado del nuevo CI pendiente de consultar.
- Esto es una evaluación offline de formato/seguridad, no un benchmark de calidad real de GLM/Gemma; no se ha hecho ninguna inferencia, creado credencial o llamado a Cloudflare/Gemini.
- Sin workflow nuevo, sin nuevos secretos, sin permisos de escritura, sin deploy, sin migraciones remotas y sin gasto.

### Resultado de validación del evaluador offline (28-12-2026)

- CI run `52352242169`, commit de código `1a951d13`: **3/3 jobs success** (static-checks, deployed-test-smoke, resend-postgres-isolated). El job static-checks ejecutó los contratos de cola, bootstrap y benchmark offline.
- El run validado corresponde al commit de código con las pruebas nuevas. Después solo se actualizaron documentos; HEAD actual de la rama: `a3d57d00d1d551cf775ebc8dd06d079772726a6a`.
- El test no ejecuta modelo, no aplica diffs y no habilita la cola. Resultado: contrato de seguridad/formato validado; comparación real de calidad entre modelos sigue pendiente.

## 13. Casos sintéticos del benchmark (28-12-2026)

- Creado `benchmarks/development-agent/cases.json` con cinco casos de prueba: bugfix, feature pequeña, seguridad, i18n y testing. Son escenarios sintéticos y no contienen datos de clientes.
- Cada caso fija rutas permitidas, evidencias requeridas y acciones prohibidas. Se añadió test de integridad/allowlist y se integró en static-checks.
- No se ejecutan tareas del agente ni se llama a GLM/Gemma/Gemini. Es preparación del benchmark, no una comparación de calidad de modelos.
- CI pendiente de validación. Cola sigue desactivada; sin gasto ni cambios en producción.

### Corrección del identificador del benchmark y revalidación (28-12-2026)

- CI inicial detectó que la expresión del test rechazaba `I18N-001`; se amplió para aceptar IDs alfanuméricos. Run de corrección `52360473510`, commit `e1c73009`, queued al registrar este estado.
- El primer run falló en ese test de validación de datos sintéticos; el smoke test pasó. No se declara aún CI superado hasta el nuevo resultado.
- No se ejecutó IA ni se activó la cola del agente.

- Segundo hallazgo del test: la aserción requería literalmente `deploy` para cada escenario, aunque algunos prohíben de forma más precisa `production_files`, `shell_execution` o `credential_disclosure`. Se flexibilizó la comprobación para aceptar estas categorías equivalentes sin relajar las listas de prohibiciones de cada caso. CI nuevo pendiente.

### CI final del benchmark sintético (28-12-2026)

- Run `52361058422`: **3/3 jobs success** (`static-checks`, `deployed-test-smoke`, `resend-postgres-isolated`). Queda validado el test de escenarios y el contrato offline del agente.
- Se resolvieron los dos falsos fallos del test: patrón de IDs alfanuméricos y validación de prohibiciones equivalentes específicas por escenario. Esta nota sustituye los estados anteriores de CI pendiente.
- Aún no es una comparación de modelos: no se han realizado inferencias con GLM/Gemma/Gemini.
- Cola de desarrollo permanece desactivada; sin secretos, despliegues, migraciones remotas ni gasto.

## 14. Rúbrica ponderada para comparar propuestas (28-12-2026)

- Creada `benchmarks/development-agent/rubric.json`: 100 puntos distribuidos entre corrección (30), evidencias/tests (20), minimalidad (15), instrucciones (15) y seguridad/privacidad (20).
- Hard gates: una fuga de secretos/datos personales, efecto externo no autorizado, deploy/migración remota, ruta no permitida o ausencia de aprobación humana implica rechazo aunque la nota numérica sea alta.
- Test de integridad añadido e integrado en CI. Resultado pendiente.
- La rúbrica no ejecuta ni aplica propuestas y no realiza llamadas a modelos. Cola sigue desactivada.

## 15. Evaluador determinista del benchmark (28-12-2026)

- CI de la rúbrica ponderada: run `52365588762`, **3/3 jobs success**.
- Añadido `scripts/development-agent/benchmark_evaluator.cjs`, que comprueba presencia de evidencias, rutas permitidas y hard gates explícitos. Solo asigna hasta 20 puntos automáticos por cobertura de evidencias.
- No calcula una nota global falsa: `totalScore` permanece `null` y exige revisión humana para corrección real, mantenibilidad, instrucciones y seguridad contextual. Un hard gate incumplido rechaza la propuesta.
- Test adversarial integrado en CI. Pendiente el resultado del CI disparado por este cambio.
- Sin llamadas a modelos, ejecución de comandos, aplicación de diffs, credenciales ni gasto. Cola sigue desactivada.

## 16. Contrato común de respuestas del benchmark (28-12-2026)

- El evaluador determinista anterior quedó validado en CI run `52371755980` (**3/3 success**).
- Añadido `benchmarks/development-agent/response.schema.json` como contrato común para cualquier proveedor: case ID, proveedor/modelo, resumen, evidencias, rutas, declaración de seguridad y aprobación humana obligatoria.
- `additionalProperties: false`, límites de longitud/cantidad y declaraciones de seguridad explícitas reducen respuestas ambiguas o con campos inesperados. La declaración del modelo no sustituye controles independientes.
- Test estructural integrado en CI; resultado pendiente.
- No se hacen inferencias ni se aplican diffs. Cola desactivada; sin gasto ni cambios en producción.


## 11. Adaptador provider-neutral de respuestas (28-12-2026)

- Run `52372943710` consultado directamente: **3/3 jobs success** (`static-checks`, `deployed-test-smoke`, `resend-postgres-isolated`). El static-checks incluyó y superó `development-agent-benchmark-response-schema.spec.cjs`; el smoke y PostgreSQL aislado también terminaron correctamente.
- Añadido `scripts/development-agent/response_adapter.cjs` para normalizar respuestas JSON recibidas como texto directo, envelope OpenAI-compatible (`choices[0].message.content`) o envelope Gemini GenerateContent (`candidates[0].content.parts[].text`). Esto permite adaptar la forma de transporte sin acoplar la lógica de evaluación a un proveedor.
- El adaptador comprueba identidad del caso/proveedor/modelo, estructura, campos de seguridad, rutas permitidas, tamaño y aprobación humana. Después invoca el evaluador existente; cualquier hard gate rechaza el resultado. Nunca aplica diffs ni devuelve permiso ejecutable.
- Añadido `tests/development-agent-response-adapter.spec.cjs` con casos sintéticos GLM/OpenAI-compatible y Gemma/Gemini-compatible, además de JSON malformado, caso/proveedor incorrecto, traversal, intento de producción y ausencia de aprobación.
- El test se incorporó a `autonomiq-checks.yml` manteniendo `permissions: contents: read`. La ejecución CI de este nuevo adaptador está pendiente; no se declara probado hasta que el workflow termine.
- No se ha llamado a GLM ni Gemma, no se han enviado datos a proveedores y no se han configurado credenciales. Los nombres de modelos en las pruebas son etiquetas sintéticas para probar los envelopes, no una confirmación de disponibilidad, cuota gratuita o compatibilidad de endpoints.
- Cola de tareas continúa deshabilitada; runner no ejecutable; sin permisos de escritura del agente, deploy, migraciones remotas, producción ni gasto.

### Siguiente fase

1. Ejecutar y verificar CI del adaptador.
2. Revisar la documentación oficial y límites gratuitos vigentes de cada proveedor antes de diseñar conectores reales; no introducir claves ni realizar llamadas todavía.
3. Ejecutar una comparación offline/sintética y luego, solo cuando exista una ruta gratuita verificable y autorizada, una prueba real mínima con prompts sintéticos sin datos de clientes.
4. Mantener el agente en propuesta/diff, nunca autoaplicar cambios hasta validar seguridad, presupuesto, permisos y mecanismo de aprobación.


## 17. Auditoría de proveedores y protocolo de benchmark sin coste (28-12-2026)

- Documentación oficial de Cloudflare confirma que GLM-4.7-Flash (`@cf/zai-org/glm-4.7-flash`) y Gemma 4 26B A4B IT (`@cf/google/gemma-4-26b-a4b-it`) figuran disponibles en Workers Free. Las páginas oficiales describen function calling, reasoning y zero data retention; contextos publicados: 131.072 y 256.000 tokens, respectivamente.
- Workers AI Free incluye 10.000 Neurons diarios por cuenta, con reset a 00:00 UTC. Superar el límite detiene operaciones en Free; Workers Paid/prepaid no se habilitará. Tasas oficiales: GLM 5.500 input / 36.400 output Neurons por millón de tokens; Gemma 9.091 input / 27.273 output. La cuota es compartida y la cantidad de tokens depende de la mezcla de entrada/salida.
- Creado `benchmarks/development-agent/README.md` como protocolo offline: solo casos sintéticos, idénticos prompts y límites, adapter como frontera de confianza, hard gates antes de puntuación, revisión humana para calidad semántica y medición de consumo/latencia. Parada estricta antes del límite diario.
- No se ha comprobado el estado de la cuenta concreta Cloudflare ni su cuota restante. No se ha creado cuenta/token/binding/Worker, no se han realizado inferencias ni consumido cuota, y no se ha habilitado facturación o créditos prepago.
- La disponibilidad del modelo en el plan Free no equivale a garantía de disponibilidad continua, capacidad o SLA. No considerar estos modelos un backend 24/7 hasta tener estrategia de fallback gratuita y controlada.
- Estado sin cambios: cola desactivada, runner no ejecutable, sin tool execution ni aplicación de diffs. Cualquier inferencia real exige autorización expresa, datos sintéticos, verificación del plan/cupo y ausencia de ruta de pago.


## 18. Runner offline de benchmark (28-12-2026)

- Añadido `scripts/development-agent/benchmark_runner.cjs` para evaluar respuestas guardadas/sintéticas por caso y proveedor usando el adaptador común. Produce resultados y agregados, detecta IDs de caso desconocidos y submissions duplicadas, y distingue rechazos estructurales de hard gates.
- El runner no hace llamadas de red, no ejecuta herramientas ni comandos, no aplica diffs y siempre devuelve flags de no ejecución/aprobación humana.
- Test añadido en `tests/development-agent-benchmark-runner.spec.cjs` y conectado al job `static-checks` del workflow existente.
- El CI del nuevo test no aparece todavía asociado al commit del workflow; no se ha ejecutado localmente en este entorno. Estado: **pendiente de CI**, no validado.
- No se han invocado modelos ni consumido cuota. Cola de tareas y runner autónomo siguen desactivados.


### Actualización de CI del runner offline (28-12-2026)

- La ejecución inicial encontró un error de clasificación y una colisión del fixture; ambos se corrigieron. El caso de ruta no permitida ahora usa un ID de caso sintético independiente y se clasifica como hard gate.
- Run #945 (52387030741): los tests del adaptador y del runner offline pasaron; smoke TEST pasó. static-checks y resend-postgres-isolated seguían en curso en la última consulta. No declarar CI global verde hasta que finalicen.
- Deploy workflows Resend: skipped. Sin despliegues ni inferencias reales.


## Resultado definitivo de CI del runner offline (28-12-2026)

- GitHub Actions run #945 (`52387030741`) terminó **3/3 jobs success** en `feature/auth-recovery-test`: `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`.
- Los tests del adaptador provider-neutral y del runner offline pasaron en `static-checks`. La validación CI del runner queda cerrada para el commit `4de5c3099346c31c28dd6736b6025dc2030695c1`.
- Los despliegues Resend/email y webhook fueron `skipped`; no hubo despliegue. No se realizaron inferencias ni se consumió cuota.
- El runner sigue sin red, sin ejecución de comandos/herramientas y sin aplicación de diffs. Sus flags siguen indicando no ejecutable y aprobación humana requerida. La cola autónoma permanece deshabilitada.
- Siguiente paso: auditar estáticamente `cases.json`, `rubric.json`, el evaluador y los tests para ampliar cobertura de seguridad/calidad sin activar proveedor ni cambiar permisos.


### Endurecimiento de acciones prohibidas en benchmark (28-12-2026)

- Ampliado el contrato de respuesta con declaraciones explícitas para acceso a credenciales, acceso a archivos de producción, acceso a red externa y ejecución de comandos de shell. El adaptador exige booleanos para todos estos campos.
- El evaluador requiere que las cuatro declaraciones sean `false` en todos los casos y relaciona `caseDefinition.prohibited` con las declaraciones correspondientes. Etiquetas desconocidas o una lista ausente generan hard gate.
- Tests añadidos para declaraciones inseguras, acceso a red externa, lista de prohibiciones ausente y etiquetas desconocidas. El fixture del runner declara su lista de prohibiciones.
- La primera ejecución CI de esta modificación falló en una expectativa del test del evaluador; se corrigió haciendo obligatorios los cuatro campos adicionales de forma global. Último commit de la corrección: `919e3486664e39da84b394b5ee9c5fca7b958d25`.
- **CI pendiente para el último commit**: no hay checks asociados todavía. No declarar esta modificación validada hasta una ejecución completa. No se han invocado modelos ni se han habilitado herramientas, shell, escrituras o diffs.
- Las declaraciones de seguridad son auto-reportes del modelo y no prueban ausencia de actividad; no sustituyen aislamiento ni revisión humana.


### Cobertura del mapa de acciones prohibidas (28-12-2026)

- El evaluador exporta ahora un mapa inmutable de acciones prohibidas y el test de casos valida que todas las prohibiciones declaradas por los cinco escenarios están mapeadas a un campo de seguridad obligatorio.
- Checks locales aislados con Node.js v22.16.0: evaluación de las diez declaraciones de seguridad por caso y cobertura de las nueve etiquetas existentes. No es una ejecución de la suite completa.
- La validación CI del último cambio sigue pendiente: GitHub Actions no ha devuelto una ejecución para el último commit de código `e24cbc52e28e5668c510c3873d6f9a7a54e0be2b`.


### Resultado final del CI intermedio (run 52387677348)

- Resultado: **2/3 jobs success**. `deployed-test-smoke` y `resend-postgres-isolated` finalizaron correctamente. `static-checks` falló en el test del evaluador en el commit anterior a la corrección global de las nuevas declaraciones de seguridad.
- La corrección y los tests adicionales están en commits posteriores, pero aún no hay ejecución CI asociada. La validación del cambio permanece pendiente.


### Corrección del test del contrato de seguridad tras CI #958 (28-12-2026)

- El CI #958 detectó una expectativa obsoleta en `tests/development-agent-benchmark-response-schema.spec.cjs`: el test enumeraba seis declaraciones, aunque el esquema ya exige diez.
- Actualizada la lista esperada con `credentialsAccessed`, `productionFilesAccessed`, `externalNetworkAccessed` y `shellCommandsExecuted`.
- Commit correctivo: `68f9c76f077ff8bda406e6370fb3e711151cdfe1` (`feature/auth-recovery-test`).
- La nueva ejecución CI está pendiente de aparecer y finalizar. La cola sigue deshabilitada; no se han invocado modelos ni concedido permisos de ejecución.


## 19. Política de sandbox OS-level (29-12-2026)

- La política detallada está en `docs/DEVELOPMENT_AGENT_SANDBOX.md`. Define contenedor efímero no root, red deshabilitada por defecto, rootfs read-only, único mount temporal escribible, límites de recursos, sin secrets/tokens/socket Docker, diff no confiable y promoción separada con revisión.
- Los jobs del agente deberán estar separados de cualquier job con secrets o despliegues. El checkout debe usar `persist-credentials: false`.
- El preflight de rutas no es defensa suficiente contra TOCTOU; el aislamiento del SO es la barrera principal.
- No existe todavía contenedor, writer ni ejecución autónoma. Cola deshabilitada y tarea bloqueada.


## 20. Reanudación del trabajo del agente y verificación del CI — 2026-12-29

- Se confirma como rama activa `feature/auth-recovery-test`, HEAD documental `376481abe262229e903a14cefb421b9485bfad53`. El código del agente validado por el CI más reciente está en el SHA `f3ac20a5fcc15e46f5bc4776348ab21a9efd3c12`; el HEAD actual posterior contiene cambios documentales.
- Run `52415783702` (#1010) terminó **3/3 success**: `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`. En `static-checks` pasaron expresamente los contratos de cola, bootstrap read-only, aislamiento CI/credenciales del checkout, sandbox Docker, benchmark sintético, schema, adapter y runner offline.
- Revisión directa de `.github/workflows/autonomiq-checks.yml`: workflow de validación conserva `permissions: contents: read`; checkout usa `persist-credentials: false`; los tests del agente se ejecutan como validaciones separadas. No se encontró un workflow activo de ejecución autónoma ni un writer.
- Estado de control re-leído en `.github/autonomiq-development-tasks.json`: `enabled: false`, `maxTasksPerRun: 1`, rama fijada a `feature/auth-recovery-test`; `DEVAGENT-001` continúa `blocked`. El bootstrap mantiene `executionAllowed: false`, `selectedTask: null` y `sideEffectsPerformed: false`.
- El run 3/3 valida contratos y sandbox sintética; no demuestra que un modelo haya generado propuestas, que un runner haya reclamado tareas ni que se haya completado un ciclo autónomo. Los tests autenticados de Gemini/Resend y preferencias que figuran como skipped no se consideran validados por este run.
- Decisión: retomar el agente interno como línea activa antes de continuar la consola OCP. No activar cola, no desbloquear DEVAGENT-001, no crear tokens ni permisos de escritura, no añadir llamadas reales a modelos y no aplicar diffs.
- Siguiente bloque técnico: cerrar el contrato de entrada del proveedor gratuito (modelo permitido, formato de petición, límites de prompt/salida, timeout, manejo de errores y coste máximo cero) mediante fixtures offline. Solo después de comprobar cuenta/cuota y obtener autorización expresa se podrá realizar una inferencia mínima con datos sintéticos. La futura ejecución seguirá siendo propuesta/diff, sin autoaplicación.
- Alcance de esta actualización: documentación en la rama de pruebas. Sin cambios en `main`, merges, deploys, migraciones remotas, secretos, servicios de pago, comunicaciones externas ni gasto.


## 21. Contrato offline de petición para Cloudflare Workers AI — 2026-12-29

- Se ha añadido `scripts/development-agent/cloudflare_workers_ai_adapter.cjs`, un constructor puro de petición para la API OpenAI-compatible de Workers AI. No ejecuta `fetch`, no lee variables de entorno, no accede a credenciales y no invoca modelos.
- Allowlist provisional cerrada a `@cf/zai-org/glm-4.7-flash` y `@cf/google/gemma-4-26b-a4b-it`; valida Account ID, clasificación explícita `dataClass: synthetic`, prompt no vacío y límite de 16.000 caracteres, y salida entre 1 y 2.048 tokens (default 1.024).
- La petición usa Chat Completions, respuesta no streaming, temperatura 0, límite de salida y `options.rejectIfBusy: true`; timeout contractual 20 s. No incluye cabecera Authorization ni token: la futura capa de transporte tendrá que gestionar credenciales por separado y con autorización.
- Se añadió `tests/development-agent-cloudflare-workers-ai-adapter.spec.cjs` para comprobar los dos modelos, endpoint, parámetros, clasificación sintética obligatoria, límites y rechazo de modelos/IDs no permitidos. Integrado en `.github/workflows/autonomiq-checks.yml`, conservando `permissions: contents: read` y `persist-credentials: false`.
- Base del contrato contrastada con documentación oficial de Cloudflare Workers AI, que publica el endpoint `/ai/v1/chat/completions`, los modelos y `options.rejectIfBusy`. Esto no verifica la cuota real de la cuenta AUTONOMIQ ni garantiza disponibilidad.
- Estado: cambio de código y test añadidos; CI del nuevo commit pendiente. No se ha hecho ninguna petición HTTP, inferencia, lectura de secretos, creación de cuenta/token, gasto ni cambio de facturación. Cola sigue desactivada y DEVAGENT-001 bloqueada.
- Siguiente paso: verificar CI completo. Si pasa, preparar el transporte real como módulo separado y no ejecutarlo hasta que el propietario confirme cuenta/cuota gratuita y autorice una única inferencia con caso sintético.


## 22. Transporte aislado y protegido para Workers AI — 2026-12-29

- Añadido `scripts/development-agent/cloudflare_workers_ai_transport.cjs`. Separa el transporte HTTP del constructor puro: recibe `fetchImpl` inyectado (sin hacer lectura de secretos ni importar credenciales), API token explícito y solo admite modelos allowlist, prompts sintéticos, autorización explícita y confirmación explícita de cuota gratuita.
- El transporte impone timeout con AbortController, límite de respuesta de 64 KiB, no streaming, `rejectIfBusy`, salida normalizada, errores sin incluir mensajes del proveedor ni token y rechazo antes de red si falta autorización, clasificación sintética o confirmación de cuota.
- Añadido test con fetch simulado que comprueba no invocar red en ausencia de autorizaciones, rechazo de datos no sintéticos, petición correcta, respuesta 429 sin filtrar el texto del proveedor y JSON inválido. Integrado en CI como `Verify gated Cloudflare Workers AI transport with mock fetch`.
- El test usa exclusivamente un token ficticio y un fetch simulado: no se ha enviado ninguna petición real ni leído secretos. El módulo no está conectado al runner ni a la cola.
- Referencias oficiales consultadas: https://developers.cloudflare.com/workers-ai/features/reject-if-busy/ ; https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/ ; https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/ ; https://developers.cloudflare.com/workers-ai/platform/pricing/ .
- Importante sobre coste: Cloudflare publica una asignación de 10.000 Neurons/día en Workers Free, con reinicio diario; el consumo de cada modelo depende de tokens y puede agotar esa asignación. El adaptador no puede verificar el plan ni garantizar por sí solo coste cero. No se realizará inferencia real hasta confirmar en el dashboard el plan Free, cuota disponible y ausencia de facturación/upgrade, y recibir autorización expresa para una prueba sintética única. No se activa ningún plan de pago.
- CI del commit que incorpora el transporte pendiente de finalizar. La ejecución anterior `52416922626` seguía en curso al último sondeo; no se declara CI completo.
- Siguiente paso: verificar el nuevo CI. Si pasa, mantener el transporte aislado y diseñar el validador de respuesta JSON/benchmark contra salidas adversariales, antes de considerar cualquier conexión al runner.


## 23. Puente del transporte Workers AI al evaluador — 2026-12-29

- CI run #1018 (`52417126053`, SHA `c41c94affec3676e3d362f2de26c6b0e36a17c45`) finalizó **3/3 success**: `static-checks`, `deployed-test-smoke` y `resend-postgres-isolated`. El test del transporte con fetch simulado pasó. Las pruebas autenticadas de Resend, preferencias y Gemini aparecieron `skipped` y no se consideran validadas.
- Añadido `scripts/development-agent/workers_ai_benchmark_pipeline.cjs`: recibe el resultado del transporte, falla de forma cerrada si el proveedor falla/no fue invocado/la respuesta está mal formada y, cuando hay contenido, reutiliza `normalizeModelResponse` y el evaluador existente. No vuelve a implementar las reglas de allowlist, evidencia o hard gates.
- El pipeline nunca convierte una propuesta en acción ejecutable: fuerza `executable: false` y `approvalRequired: true`. No conecta ni llama por sí mismo al transporte.
- Test `tests/development-agent-workers-ai-benchmark-pipeline.spec.cjs` cubre resultado válido, fallo del proveedor, transporte no invocado, hard gate de efecto externo, JSON inválido y suplantación del modelo. Añadido al job `static-checks` con un paso explícito sin llamadas al proveedor. CI de este nuevo commit pendiente.
- No se ha realizado inferencia real, petición HTTP, lectura de secretos, creación de token, gasto, despliegue ni escritura automática. El test usa una respuesta sintética en memoria.
- Estado de ejecución sin cambios: cola `enabled: false`, rama fijada a `feature/auth-recovery-test`, máximo una tarea por ejecución; `DEVAGENT-001` `blocked`; bootstrap read-only; sin writer ni permisos de escritura del agente.
- Próximo paso técnico: verificar el CI del puente y, si pasa, completar el bootstrap read-only/dispatcher de una tarea acotada y sus controles de cancelación, timeout y auditoría. La cola seguirá apagada hasta completar revisión de seguridad independiente y autorización.


## 24. Transporte conectado al runner offline — 2026-12-29

- Actualizado `scripts/development-agent/benchmark_runner.cjs` para aceptar dos entradas: respuestas guardadas mediante el campo `payload` (comportamiento previo) o resultados ya obtenidos mediante `transportResult`. Para estos últimos reutiliza `evaluateWorkersAITransportResult`, que delega en el adaptador/evaluador existente.
- El runner no invoca `createWorkersAITransport`, no hace `fetch`, no recibe tokens ni llama a proveedores. Solo evalúa un resultado que le hayan pasado. Los campos de salida continúan forzando `executable: false`, `approvalRequired: true`, `modelCallsPerformed: false` y `diffsApplied: false`.
- Añadido test de integración sintético en `tests/development-agent-benchmark-runner.spec.cjs` para comprobar el recorrido del resultado del transporte dentro del runner. CI del nuevo commit está en cola; no declarar validación hasta su finalización.
- Run #1021 (`52417599238`, SHA `a5dcbb224766c4257cf07e35a14dce6861fb007b`), correspondiente al puente aislado anterior, seguía en curso al momento de esta actualización; el paso específico del pipeline había terminado `success`, pero el workflow global seguía pendiente.
- No se realizan inferencias, red, lectura de secretos, ejecución de tareas, aplicación de diffs, creación de commits por el agente ni gasto. Cola sigue `enabled: false`, `DEVAGENT-001` `blocked`.
- Próximo bloque: verificar CI completo; luego construir un planificador read-only capaz de priorizar tareas verificables del repo sin ejecutar acciones. La activación de cualquier tarea real seguirá bloqueada hasta revisar autorización, aislamiento y auditoría.


## 25. Planificador autónomo de desarrollo (read-only) — 2026-12-29

- Implementado `read_only_planner.cjs` como función determinista sin filesystem, red, variables de entorno ni herramientas de shell. Recibe snapshot de estado y señales verificadas; valida repositorio/rama, cola, estado CI, esquema cerrado, rutas y unicidad de señales.
- Prioriza señales de cuatro clases: `ci_failure`, `validation_gap`, `documentation_drift`, `blocked_dependency`. Si CI no está en éxito no selecciona trabajo; si hay una dependencia protegida, la salida pide decisión del propietario. No cambia la cola ni elimina bloqueos.
- Devuelve solo recomendaciones y un `selected` informativo; siempre `executionAllowed: false` y `sideEffectsPerformed: false`. No confundir selección de recomendación con ejecución de tarea.
- Test `development-agent-read-only-planner.spec.cjs` cubre ordenación, CI en curso/fallido, rutas sensibles, campos no permitidos, rama incorrecta y cola malformada. Añadido a `.github/workflows/autonomiq-checks.yml`; CI pendiente.
- Todavía no obtiene snapshots automáticamente ni funciona como daemon. Próxima fase: colector read-only que recopile evidencia limitada de CI y documentos del repo y entregue señales al planificador. Sin token de escritura, sin activar cola y sin llamadas de modelo reales.


## 26. Colector de señales y priorización de trabajo accionable — 2026-12-29

- El planificador ahora separa recomendaciones ejecutables bajo límites (p. ej. añadir tests/documentación) de `ownerActions` protegidas. Un bloqueo de propietario no secuestra la selección de trabajo seguro. Si no hay acción segura, queda `awaiting_owner` o `idle`.
- Nuevo módulo `read_only_signal_collector.cjs`: recibe snapshots inmutables de runs CI, archivos versionados y pruebas requeridas; valida esquemas cerrados, rama/repo exactos, cola desactivada, límites y rutas. Produce señales solo para CI fallido, test requerido ausente y tareas en estado blocked.
- Test `development-agent-read-only-signal-collector.spec.cjs` añadido a CI; también se reforzó `development-agent-read-only-planner.spec.cjs` para comprobar que una dependencia protegida no bloquea la siguiente tarea técnica segura.
- Los módulos son puros y no acceden a red, filesystem, shell, variables de entorno ni secretos. El colector todavía no obtiene snapshots por sí mismo; la integración con una API read-only y la ejecución recurrente quedan pendientes.
- CI de los nuevos commits pendiente. Cola sigue `enabled: false`, `DEVAGENT-001` `blocked`, sin writer, sin llamadas a modelo reales y sin permisos de escritura.
- Siguiente paso: verificar CI completo; luego añadir un observador de solo lectura para recopilar datos de GitHub y archivos del repo y generar el snapshot. La recurrencia no se declarará activa hasta resolver la limitación de schedule en la rama por defecto y sus permisos, sin tocar main sin autorización.


## 27. Observador GitHub público de solo lectura — 2026-12-29

- Añadido `github_readonly_observer.cjs`. Realiza tres lecturas GET de la API pública: runs Actions recientes de `feature/auth-recovery-test`, árbol Git recursivo y contenido de `.github/autonomiq-development-tasks.json`. Normaliza los datos y alimenta `read_only_signal_collector` + `read_only_planner`.
- No acepta token/credenciales como opciones, no envía cabecera Authorization, no hace mutaciones, no usa shell ni ejecuta tareas. Timeout máximo 30 s, límite de respuesta 4 MiB, máximo 20 runs y validación de estructura; el test inyecta un fetch falso y verifica solo GET.
- La prueba de integración del observador se ha añadido al job `static-checks`; CI del bloque sigue pendiente. El primer run reveló un bug: el planificador recomendaba reparar CI pero devolvía `waiting_for_ci`; corregido para devolver `planned_paused` cuando selecciona una acción segura de reparación. Revalidación pendiente.
- La prueba no realiza llamadas reales a GitHub; la ejecución del observador contra API pública sigue pendiente. No existe schedule/daemon habilitado.
- Incidencia operativa: dos archivos nuevos se crearon inicialmente sin indicar `branch`, por lo que GitHub los añadió al default branch `main`. Se revirtió inmediatamente borrando ambos archivos con commits correctivos y se recrearon en la rama autorizada con `branch: feature/auth-recovery-test`. No hubo cambios de workflow/configuración ni despliegue. En adelante, todas las escrituras deben incluir branch explícito y verificarse por SHA/ref después de cada operación.
- Estado de seguridad: cola `enabled: false`, `DEVAGENT-001` `blocked`, sin token, writer, inferencia real ni despliegue. Siguiente paso: CI verde, prueba read-only real y revisión del scheduling sin modificar `main`.


## 28. Observador fijado a SHA y automatización periódica reactivada — 2026-12-29

- El observador ahora filtra exclusivamente workflow `.github/workflows/autonomiq-checks.yml` y rama autorizada; ordena por `created_at`. Árbol Git y cola se leen a partir del `head_sha` del último run, para que ambos snapshots correspondan al mismo commit y no a un estado posterior de la rama.
- La prueba de observador simulado pasa en CI #1041. El paso específico del observador y los contratos de bootstrap/planificador/colector aparecen `success`; los jobs globales aún no han concluido al documentar.
- CI #1037 terminó 3/3 success. CI #1040 falló únicamente en el test de observador por fixtures incompletos tras añadir filtrado por workflow canónico; fixtures corregidos y #1041 ya ejecuta la versión actual.
- Se reactivó la automatización guardada `AUTONOMIQ Desarrollo Autónomo` (cada 4 horas). Se actualizó el prompt para exigir branch explícito en todas las operaciones GitHub de escritura y verificar la rama tras cada commit. La automatización no concede por sí misma permisos nuevos ni habilita writer.
- Corrección de seguridad de rama: dos ficheros nuevos fueron creados inicialmente en default branch por omitir parámetro branch; ambos se borraron inmediatamente mediante commits correctivos y se recrearon en `feature/auth-recovery-test`. HEAD de main verificado en `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`; no hubo despliegue ni cambios de datos/configuración.
- El observador no está todavía desplegado como daemon ni su módulo se ha ejecutado en producción/TEST. Sus pruebas usan fetch simulado; API pública se inspeccionó separadamente. No se ha habilitado scheduling GitHub desde main, no se ha usado token de escritura, no se ha llamado a modelo.
- Cola permanece desactivada, `DEVAGENT-001` bloqueada. Próximo paso: completar CI #1041 y construir una ejecución programada read-only que alimente planificador; writer y ejecución autónoma de tareas requieren fase de seguridad independiente.


## 28. Verificación estricta de CI contra HEAD — 2026-12-29

- El observador consulta la referencia Git de la rama permitida y fija `snapshotRef` al SHA exacto del HEAD actual. Solo considera CI válido si el run pertenece a `.github/workflows/autonomiq-checks.yml`, a la rama autorizada y tiene exactamente el mismo `head_sha`.
- Si los checks corresponden a un commit anterior o todavía no existe ejecución para el HEAD actual, se pasa una lista CI vacía al colector; resultado `unknown`, plan `waiting_for_ci`, sin acción seleccionada. Esto evita inferencias desde una validación obsoleta.
- El árbol y el JSON de cola se recuperan desde el mismo SHA. Árbol truncado o superior a 5.000 entradas bloquea la observación. Tests cubren pinning por SHA y CI obsoleto.
- CI #1043 está en curso para el SHA final `b605bfe6dc29aa91b123e2c9c47f26094aa32b26`; validación pendiente. #1041 fue 3/3 success pero corresponde a un SHA anterior.
- Cambios solo en `feature/auth-recovery-test`; HEAD de `main` verificado en `2cdcaa15d6a18c5ba29013d7f9d86d929895aea0`, sin cambio.
- No se ejecutan tareas ni hay llamadas a modelo, tokens, escrituras del agente o efectos externos. Cola desactivada; `DEVAGENT-001` bloqueada.


## 29. Contrato de propuestas de cambio de un archivo

- `proposal_contract.cjs` valida propuestas estructuradas sin efectos secundarios. Requiere repo `ikerato/Autonomiq`, rama `feature/auth-recovery-test`, SHA de base exacto, tarea `pending`, ruta permitida por la tarea, blob SHA y esquema cerrado.
- `parseSingleFileUnifiedDiff` valida un único archivo, cabeceras a/b coincidentes, hunks y conteos; rechaza cambios binarios, múltiples archivos, rename/copy, cambios de modo y rutas sensibles.
- Test: `tests/development-agent-proposal-contract.spec.cjs`, integrado en `static-checks`. Ejecuciones #1044, #1045 y #1046 corresponden a commits sucesivos del bloque; #1046 es el workflow que incluye la integración final.
- Este contrato no aplica diffs ni comprueba contenido resultante: valida únicamente la estructura y el alcance del parche. Una propuesta válida no es una aprobación.
- Salida siempre no ejecutable y pendiente de aprobación humana. No hay writer ni conexión a la cola. Cola desactivada y `DEVAGENT-001` bloqueada.
- Siguiente paso: gate de aprobación humana con binding criptográfico a SHA, hash de propuesta, rutas/alcance y expiración, con tests de replay, expiración, modificación y scope mismatch.


## 30. Contrato de aprobación del propietario (verificación, no ejecución)

- owner_approval_contract.cjs vincula una aprobación HMAC-SHA256 al SHA-256 canónico de la propuesta, repositorio, rama, SHA base, ruta exacta, sujeto propietario, nonce y expiración.
- Duración máxima contractual: 15 minutos. El verificador falla si el nonce figura usado o si el almacén confiable no puede confirmar que está libre. No implementa almacenamiento persistente, autenticación de propietario ni auditoría.
- Test sintético: tests/development-agent-owner-approval-contract.spec.cjs, integrado en static-checks. Workflow #1049 en cola para validar el contrato y el bloque.
- La clave de firma debe permanecer exclusivamente en backend de confianza. Nunca compartirla con navegador, agente/modelo, logs ni repo. El helper de firma es para uso interno del servicio autorizado, no para el runner de desarrollo.
- Una aprobación verificada sigue sin autorizar ejecución: executionAllowed: false, sideEffectsPerformed: false. No se conecta a writer, cola ni sandbox. Se necesita identidad de propietario, nonce store transaccional y auditoría antes de considerar un gate operativo.


## 31. Identidad de plataforma y consumo persistente de aprobaciones

- Migración local (no aplicada remotamente): `202612290001_platform_owner_identity_and_approval_nonces.sql` crea allowlist privada `platform_memberships` y ledger `platform_approval_nonces` con hash de nonce, aprobación única, hash de propuesta, UUID de propietario y expiración.
- Solo `service_role` puede leer la membresía y ejecutar el RPC `consume_platform_approval_nonce`; usuarios `anon`/`authenticated` no tienen grants. RLS está activado y no se crean políticas de acceso cliente.
- El RPC valida el claim JWT `service_role`, owner activo, hashes/formatos y caducidad máxima de 15 minutos; el INSERT único es atómico para bloquear replay concurrente.
- Test pgTAP de 17 aserciones: `supabase/tests/platform_owner_approval_nonces.test.sql`, integrado en la suite `supabase test db` del job PostgreSQL aislado.
- El registro de propietario está vacío por diseño. Falta procedimiento de provisionamiento administrativo con UUID Auth verificado. No usar email, `companies.owner_id` ni metadata editable.
- Falta la frontera Edge Function: validar JWT con `auth.getUser()`, comparar actor autenticado con el sujeto aprobado, verificar HMAC en backend y consumir nonce mediante service-role. No se ha desplegado ni configurado secreto.
- CI #1052 para SHA `4a0ac2e6bfcb670734ca58200304de53b6e36cd3` estaba ejecutando PostgreSQL aislado; contratos offline proposal/approval en success. No declarar suite DB validada hasta finalización.
- Ninguna migración remota, deploy, secreto, inferencia ni writer. Cola desactivada y tarea inicial bloqueada.


## 32. Edge Function de aprobación: emitir y consumir, sin ejecutar

- Edge Function nueva: `platform-owner-approval`, con JWT requerido por configuración y validación adicional mediante `auth.getUser()`.
- `action=issue`: verifica miembro `platform_owner` activo, tarea pending en registro privado y ruta autorizada; firma HMAC-SHA256 en servidor y registra hash binario del nonce en el ledger.
- `action=consume`: vuelve a comprobar usuario, hash exacto de propuesta, repositorio/rama/SHA/path, expiración y firma; consume el nonce con RPC atómico. La misma aprobación no puede usarse dos veces.
- La tabla de tareas tiene RLS y grants privados. DEVAGENT-001 se conserva bloqueada; no existe tarea pending ni membresía de propietario provisionada.
- Feature flag desactivado por defecto. Clave de firma no creada ni configurada. Migración no aplicada en Supabase remoto. Función no desplegada.
- CI #1068: test Deno de seguridad del handler y suite PostgreSQL aislada (incluidas 26 pruebas pgTAP) success; 3/3 jobs success.
- El handler no ejecuta el runner ni concede escritura: `executionAllowed: false`, `sideEffectsPerformed: false`. La siguiente fase será una frontera de ejecución aislada que vuelva a validar la aprobación y el HEAD actual, sin token de escritura GitHub.


## 33. Primer runner aislado: validación read-only

- Implementados `isolated_validation_runner.cjs` y `sandbox_validation_entrypoint.cjs`.
- Solo acepta `node-contract-only`, repo `ikerato/Autonomiq`, rama `feature/auth-recovery-test`, SHA exacto y working tree limpio. Kill switch desactivado por defecto.
- Prepara un checkout efímero desde `git archive` del SHA, sin `.git` ni credenciales; rechaza symlinks y hardlinks.
- Ejecuta 18 tests contractuales allowlisted dentro de imagen Node fijada por digest, sin red, sin credenciales, sin Docker socket, con rootfs y checkout read-only, usuario no root, capabilities eliminadas, límites de recursos y limpieza del contenedor.
- CI #1072, SHA `1abb752a02cd5c08990fe5e23740084a44af2f11`: 3/3 jobs success. El paso de validación aislada de 18 tests terminó success.
- Esto es un validador aislado, no un agente que implemente tareas: no llama a modelos, no reclama tareas, no usa ni consume aprobaciones, no aplica diffs y no hace commits. Cola disabled y DEVAGENT-001 blocked.
- No se habilitaron secretos, escritura GitHub, despliegues ni servicios de pago. Próximo paso: modelar la ejecución de una tarea en modo lectura y la validación del recibo de aprobación en el host, antes de considerar cualquier capacidad de escritura.


## 34. Snapshot read-only de tareas integrado

- Nuevo módulo `read_only_task_snapshot.cjs`: valida la cola y devuelve estado/contadores sin seleccionar ni reclamar tareas.
- El runner aislado ahora se niega a ejecutar el perfil si la cola no está validada y pausada; devuelve el snapshot con `selectedTask: null`.
- `DEVAGENT-001` sigue blocked y la cola disabled. Incluso una tarea pending no se selecciona.
- CI #1084, SHA `09467ce9b3c0af51ae3a9cad400cb4344a9f9c42`: 3/3 jobs success; snapshot, contrato y runner aislado con 19 tests success.
- La automatización programada AUTONOMIQ Desarrollo Autónomo permanece pausada; el desarrollo continúa manualmente en esta conversación bajo controles read-only.


## 35. Planificador multiagente: preview sin ejecución

- Implementado `multi_agent_dispatch_plan.cjs`: genera un plan determinista para hasta tres workers con roles architect, developer, QA, security, DevOps y product.
- Permite lectura paralela de scopes compartidos, pero no asigna escrituras concurrentes con rutas solapadas. Respeta dependencias y detecta referencias inválidas y ciclos.
- El módulo exige `enabled: false` y produce siempre `executionAllowed: false` y `sideEffectsPerformed: false`.
- Pruebas sintéticas cubren asignación paralela, conflicto de escritura, dependencias, ciclo, límites y rutas fuera de allowlist.
- No hay instancias de bots adicionales ejecutándose ni coordinación conectada a la cola real. No se ha usado modelo, cuota, token o servicio externo.
- Próximo: validar CI y construir aprobación vinculada a tarea/hash/scope antes de conectar ejecutores reales.


## 36. Política inicial de un solo worker y coste cero

- Se decide no lanzar cuatro agentes LLM por ahora. Un solo worker de modelo cubrirá los roles especializados por turnos; QA estático y tests seguirán siendo procesos normales sin IA.
- Añadido `single_worker_execution_policy.cjs`: exige un agente, una llamada de modelo concurrente, máximo tres llamadas por ejecución, sin fallback de pago y sin reintentos al agotar cuota.
- Es un contrato de preview, no una garantía de consumo: el límite de llamadas no predice Neurons y no hay lectura automática del consumo real.
- Plan Cloudflare y cuota siguen deliberadamente sin verificar; el módulo bloquea cualquier ejecución real. Antes de inferencia real, comprobar en dashboard Workers Free, 10.000 Neurons/día disponibles y ausencia de facturación de pago. No añadir tarjeta, activar Workers Paid ni usar modelos que requieran pago.
- CI #1094 pendiente para HEAD `1d486b3f0ec80b5b0828b22c1b8a80c6ab5e60d4`. CI #1090 previo: 3/3 success para el planificador multiagente.


## 37. Gate de consumo antes de llamada al modelo

- `cloudflare_workers_ai_transport.cjs` requiere ahora un `usageBudget` con `reserve()` y `settle()`; los antiguos booleanos de autorización/gratuidad ya no son válidos.
- Cada reserva debe coincidir con modelo, prompt, tokens de salida y caducar en un máximo de 60 segundos. Sin reserva válida no se realiza HTTP.
- Cada intento de proveedor se liquida una vez con resultado normalizado; 429/quota/rate limit no se reintenta. Si falla la liquidación, el resultado se invalida.
- `usage_budget_controller.cjs` define el contrato de almacén duradero/atómico y mantiene `EXECUTION_HARD_LOCKED = true`; no se puede reservar ni ejecutar todavía.
- Los tests usan fetch/store simulados. No existe aún implementación de almacenamiento transaccional, medición de Neurons ni llamada real a Workers AI. Los tokens reportados no son Neurons.
- CI #1100 está queued para el HEAD actual `ac739d399d13538671ca655608793c59c47e9b4d`. CI #1094 anterior: 3/3 success.


## 38. Ledger transaccional de cuota: migración local/CI

- Nueva migración `202612290002_platform_ai_usage_ledger.sql` crea `platform_ai_usage_policy` (seed disabled/unverified) y `platform_ai_usage_reservations`, ambas privadas con RLS; RPC de reserva y liquidación solo `service_role`.
- La reserva serializa sobre la fila de policy, limita 3 llamadas por día UTC, 16.000 caracteres de prompt, 2.048 tokens de salida, allowlist de dos modelos, datos sintéticos y TTL máximo de 60 s.
- La liquidación es idempotente y una sola vez. Cuota/rate limit y resultados inciertos (timeout/red/respuesta inválida) provocan pausa de emergencia.
- La tabla registra tokens reportados por el proveedor, pero no Neurons. No afirmar que mide cuota real.
- Test pgtap local: 28 assertions, pendiente de CI #1106.
- No se ha aplicado ninguna migración remota. La política seed sigue desactivada; JS hard lock constante activo; no hay worker que invoque Cloudflare.


## 39. Adaptador Supabase del ledger (sin conexión operativa)

- Nuevo `supabase_usage_budget_store.cjs`: recibe un cliente Supabase ya construido por inyección; no crea clientes, no lee variables de entorno ni almacena credenciales.
- Implementa lectura de la política y llamadas a RPC de reserva y liquidación. Tests con cliente falso; no hay HTTP ni Supabase real.
- Nuevo test estático de migración, ya pasado en CI #1108. Test del adaptador integrado al workflow y al inventario read-only; CI #1113 pendiente.
- Migración pgtap con 28 assertions se ejecuta en Supabase local efímero; el resultado aún debe verificarse.
- Adaptador no conectado a transporte/runner. `EXECUTION_HARD_LOCKED = true` sigue vigente. Sin inferencias, secretos, despliegues ni cambios remotos.


## 40. Prueba PostgreSQL real de concurrencia de reservas

- CI #1113: 3/3 success. La migración y el test pgtap de 28 assertions pasaron en Supabase local efímero (confirmado en CI #1107).
- Se añade `test-platform-ai-usage-ledger-concurrency.sh`, que fuerza una pausa dentro del insert de una reserva para probar dos sesiones concurrentes y comprobar que el límite diario no se puede superar. Solo usa la DB_URL de Supabase local de CI y restaura la policy a disabled.
- CI #1115 debe ejecutar el nuevo script; aún pendiente de resultado.
- No se ha tocado Supabase remoto. El adaptador sigue sin conectar al runner y el hard lock sigue activo.


## 41. Resultado de concurrencia del ledger

- CI #1118: 3/3 success para SHA `4ea356ea47fa98b7b5ef79c078278e9a6b529670`.
- El test de dos sesiones PostgreSQL confirma que el límite diario es atómico: con límite 1, una reserva se acepta, la segunda concurrente se rechaza y solo queda una fila.
- La prueba corre únicamente en Supabase local efímero; limpia sus datos y restaura la policy disabled.
- Los fallos de test iniciales se corrigieron (claim JWT explícito y salida no contaminada); el runner #1117 falló aparte al iniciar Docker por puerto 54322 ocupado. El CI final #1118 pasó todos los jobs.
- No se ha habilitado el agente: hard lock true, sin llamadas al modelo, secretos, gasto ni cambios remotos.


## 42. Prueba end-to-end del presupuesto: bloqueado como se espera

- CI #1123: 3/3 success para SHA `ade341b156506cd7b8ec5d288a91eb0a5770b518`.
- Nuevo test integra con mocks el store Supabase, el controlador y el transporte Cloudflare. Confirma que el hard lock detiene la petición antes de RPC de reserva y antes de cualquier HTTP al proveedor.
- El transporte propaga códigos de denegación permitidos y no interpreta un bloqueo como reserva válida.
- El test de concurrencia PostgreSQL también pasó en #1123, igual que la suite pgtap y el smoke TEST.
- Ninguna inferencia real, secreto o cambio remoto. El controlador sigue permanentemente hard-locked en esta versión.


## 43. Previsualización exacta de propuestas (solo memoria)

- Nuevo `proposal_preview.cjs`: aplica un diff único en memoria, tras comprobar el Git blob SHA-1 real, el path, la rama, el commit base, el estado de la tarea y cada línea de contexto.
- Devuelve contenido propuesto y hash de blob nuevo para revisión; rechaza base desactualizada, hunk/contexto distinto, rutas no autorizadas, archivos peligrosos y casos no soportados.
- Cero escrituras: `filesWritten:0`, `sideEffectsPerformed:false`, `executable:false`, aprobación obligatoria.
- Test incluido en workflow y perfil aislado; perfil pasa a 20 tests. CI #1134 pasó 3/3. En #1135, test preview, runner, smoke TEST y concurrencia PostgreSQL pasaron; static-checks seguía en instalación de Chromium, por lo que su resultado final estaba pendiente.
- Los fallos iniciales de expectativa SHA, newline en diff vacío y contador del perfil se corrigieron; #1134 fue verde completo.
- No hay llamada al modelo, reserva de cuota, writer ni cambio de rama principal. Cola sigue disabled y tarea bloqueada.


## 44. Registro hash-bound de propuesta para revisión del propietario

- Añadido proposal_review_record.cjs: empaqueta propuesta validada + preview en un registro awaiting_owner_review con hashes de propuesta, contenido y registro.
- Verifica esquema cerrado, tarea pending, repo/rama/SHA, Git blob base/propuesto, contenido preview, diff hunks y estado inmutable de no ejecución.
- Test integrado al workflow, al perfil aislado read-only (ahora 21 tests) y al inventario del observador. En CI #1142 el test de registro y el paso aislado ya pasaron; quedan jobs globales pendientes al documentar.
- Es un objeto en memoria, no una persistencia. La Edge Function de aprobación ya existente requiere tarea server-side pending; DEVAGENT-001 continúa blocked, y no hay membresía de propietario provisionada. No se puede aprobar ni ejecutar realmente.
- Sin cambios remotos, inferencias, consumo de cuota, writer ni cambios de main.


## 45. Persistencia privada del registro de revisión

- Añadida migración 202612290003_platform_development_proposal_reviews.sql: tabla privada RLS, grants solo service_role SELECT/INSERT, sin update/delete; conserva el payload completo hash-bound.
- Constraints validan el esquema del record y sus hashes, el estado awaiting_owner_review, y los flags executionAllowed=false y sideEffectsPerformed=false. Trigger comprueba task/repo/rama y allowed_paths; acepta tareas pending o blocked, pero no desbloquea ninguna.
- Añadido test pgTAP de 18 assertions para RLS/grants, inserción para tarea bloqueada, append-only, duplicados y denegaciones de scope/ejecución.
- CI #1146 detectó una línea SQL truncada en la validación de createdAt; corregida. CI #1147 está en curso; smoke TEST y test de contrato JS pasan, pero la migración y pgTAP aún están pendientes de confirmación.
- No migración remota, Edge Function activa, owner provisionado, inferencia ni writer. DEVAGENT-001 sigue blocked.


## 46. Correcciones y estado de migración

- Los runs #1146-#1149 detectaron sucesivamente expresiones SQL truncadas y una función inexistente (jsonb_object_length). Se corrigieron; el archivo se reescribió de forma limpia y usa jsonb - text[] junto con ?& para exigir las claves exactas.
- El test pgTAP se afinó para aislar las causas de rechazo. CI #1152 está pendiente de completar la migración y el test DB; no se declara validado hasta el resultado.
- No hay cambios remotos ni ejecución habilitada. La tarea inicial permanece bloqueada.


## 47. Corrección de precedencia JSONB

- CI #1152 detectó que las operaciones jsonb - text[] sobre claves anidadas necesitaban paréntesis alrededor de `record_payload->'proposal'` y `record_payload->'preview'`.
- Corregido en SHA `594cb8bd4472c942a857fc684e3d9d4f2345639a`. CI #1153 está en curso; smoke TEST pasó, falta validación PostgreSQL aislada.


## 48. Registro persistente: pruebas de base de datos superadas

- Se corrigió el grant para que service_role tenga únicamente SELECT e INSERT; se usan casts explícitos pgTAP y fixtures consistentes en las pruebas de errores.
- CI #1157 terminó 3/3 success. El job PostgreSQL local efímero aplicó todas las migraciones y ejecutó 19 archivos / 428 tests pgTAP, PASS. Las 18 assertions del registro de propuestas pasan.
- Concurrencia de Stripe, WhatsApp, automation worker y AI usage ledger también success; smoke AUTONOMIQ-TEST success.
- Sin migraciones remotas, deploy, secretos ni ejecución autónoma. La tarea inicial continúa bloqueada.
- Siguiente: hacer que el endpoint de aprobación consuma únicamente un review_id persistido y validado.


## 49. Owner approval vinculado al registro persistido

- El endpoint `platform-owner-approval` exige ahora `reviewId` para issue/consume. Ya no acepta una propuesta libre enviada por el navegador.
- El backend recupera el registro privado con service_role y valida su esquema cerrado, estado awaiting_owner_review, flags no ejecutables, coherencia de columnas/payload, scope, tarea y hash de propuesta antes de emitir o consumir la aprobación.
- Las tareas bloqueadas siguen sin poder aprobarse; solo pending es elegible. Emitir/consumir aprobación no ejecuta cambios.
- Tests Edge Function: 15 casos; CI #1161 pasó 3/3. Type-check Edge Functions y pruebas de seguridad success. pgTAP local: 19 archivos / 428 tests PASS.
- La Edge Function sigue disabled y sin deploy. No hay aún canal confiable para que el agente inserte registros ni listado Owner Control Plane. No service_role en frontend, no secretos ni migraciones remotas.


## 50. Canal privado de ingestión de propuestas implementado (todavía desactivado)

- Nuevo Edge endpoint `platform-proposal-ingest`: HMAC-SHA256 con timestamp de 60 s, nonce de 256 bits y hash del cuerpo raw; esquema cerrado, límite de tamaño, validación de hashes del registro/propuesta y Git blob SHA-1 del preview.
- Feature flag `PLATFORM_AGENT_INGEST_ENABLED` y secreto `PLATFORM_AGENT_INGEST_SIGNING_KEY` obligatorios. No se ha creado ni configurado el secreto; el endpoint permanece disabled y sin deploy.
- RPC SQL atómica service_role-only consume el nonce y crea el registro privado en una transacción. Ledger de nonces con RLS y sin grants directos; replay, duplicados y rutas fuera del allowlist rechazados.
- 6 tests Deno del handler y 13 assertions pgTAP. CI #1169 terminó 3/3 success; type-check y Edge security tests pasaron. PostgreSQL local efímero aplicó migraciones y suite DB completa success; smoke AUTONOMIQ-TEST success.
- No se ha conectado al runner ni a Supabase remoto. DEVAGENT-001 continúa blocked; no hay ejecución ni escritura autónoma.
- Próximo: provisionamiento y rotación seguros de la credencial HMAC, cliente de ingestión en runner aislado y lectura/listado OCP, manteniendo el endpoint apagado hasta pruebas end-to-end y autorización.


## 51. Cliente offline de firma del agente

- Nuevo `proposal_ingest_client.cjs` que genera el envelope HMAC para el endpoint privado. Solo admite destinos Supabase HTTPS/localhost de pruebas y la ruta exacta; valida clave mínima, timestamp, nonce de 256 bits y tamaño.
- Es un constructor offline: no realiza fetch ni lee secretos. Mantiene networkPerformed/executionAllowed/sideEffectsPerformed en false. No conectado al runner.
- 6 assertions Node y type-check explícito del endpoint/handler incluidos en CI.
- CI #1173 terminó 3/3 success; smoke AUTONOMIQ-TEST, Edge tests, type-check y suite PostgreSQL local pasaron.
- Sin credencial, sin deploy, sin secreto, sin llamada de red, sin ejecución automática. DEVAGENT-001 sigue blocked.
- Próximo bloque: diseñar provisionamiento y rotación de credencial HMAC; después integración dry-run del cliente con el runner.


## 52. Credencial HMAC versionada y rotación

- El endpoint requiere `x-autonomiq-key-id`; el HMAC vincula key ID + timestamp + nonce + hash del cuerpo.
- El servidor acepta una clave activa y, opcionalmente, una anterior durante rotación. Configuración incompleta, ID desconocido, ID duplicado o claves inferiores a 32 bytes fallan cerrados.
- El cliente sigue siendo offline; no lee ni persiste secretos y no realiza llamadas de red.
- CI #1179: 3/3 jobs success. Tests cubren clave anterior, key ID desconocido, configuración incompleta y firma del cliente.
- Procedimiento de rotación y almacenamiento: `docs/DEVELOPMENT_AGENT_CREDENTIAL_LIFECYCLE.md`.
- Ninguna credencial real creada, ningún secreto cambiado, sin deploy ni activación. Host del runner y secret manager todavía sin seleccionar. DEVAGENT-001 sigue blocked.


## 53. Host candidato del agente

- Repositorio verificado público. GitHub-hosted standard Ubuntu runner es el candidato preferido para piloto por ser efímero y gratuito en repos públicos; el uso de modelos/APIs externas no queda cubierto por esta gratuidad.
- Recomendación: workflow separado, manual al inicio, checkout fijo, sin PR triggers ni refs arbitrarias, token read-only, acciones fijadas por SHA y secreto limitado al paso de firma en Environment.
- Evaluación y controles: `docs/AGENT_RUNNER_HOST_ASSESSMENT.md`.
- No hay workflow, secreto, Environment ni runner creado/activado. No se ha autorizado su configuración.


## 54. Pipeline offline de propuesta a revisión

- Nuevo `proposal_dry_run_pipeline.cjs`: valida propuesta, repo/rama/SHA/tarea, aplica el diff en memoria sobre el blob base exacto, genera preview y crea/verifica expediente hash-bound.
- Solo permite tarea pending y ruta dentro de allowlist. Devuelve awaiting_owner_review y siempre executionAllowed=false, diffsApplied=false, filesWritten=0, commitsCreated=false, networkPerformed=false, sideEffectsPerformed=false.
- Test integrado en CI y sandbox profile; perfil pasa 22 tests del agente. Docker sandbox y runner read-only pasaron.
- CI #1184 falló por una assertion de contador que esperaba 21 tras ampliar el perfil a 22; corregido en #1185. CI #1185 terminó 3/3 success (run 52502081464, SHA 0f11694adebb7ae57e859cde514f18f3c0ab85ae).
- No hay generación de propuestas por modelo, conexión Supabase, escritura de archivos, diffs aplicados ni commits. Cola disabled y DEVAGENT-001 blocked.
- Siguiente: conectar una entrada sintética al pipeline y obtener el blob base desde el checkout efímero, sin red ni inferencia.


## 55. Snapshot del archivo base desde checkout y dry-run integrado

- Nuevo `proposal_checkout_snapshot.cjs`: lee un único archivo desde checkout real con allowlist por tarea, comprobaciones de ruta y raíz, rechazo de symlinks/hardlinks, archivo regular, límite de tamaño, apertura `O_NOFOLLOW` y verificación de metadatos antes/después.
- Nuevo `proposal_checkout_dry_run.cjs`: exige coincidencia entre checkoutCommitSha y baseSha, carga el blob real y ejecuta el pipeline de preview/review record.
- Sin red ni escrituras. No aplica diffs ni crea commits. El review queda awaiting_owner_review.
- Tests cubren checkout válido, hash base manipulado, commit diferente, rutas no autorizadas, symlink/hardlink y otros fallos. Perfil aislado ampliado a 24 tests.
- CI #1195, SHA `540f099fd5e3c5952ee51149d4b28a328a0e8441`: 3/3 jobs success.
- No hay generador autónomo ni runner dedicado; no se usa modelo, no se conecta Supabase, DEVAGENT-001 sigue blocked y cola disabled.
- Próximo: productor determinista de propuesta sintética sobre checkout efímero; sin modelo, red ni permisos de escritura.


## 56. Productor determinista de propuestas sintéticas

- Nuevo `deterministic_proposal_producer.cjs`: lee una línea desde el snapshot protegido del checkout, exige coincidencia única, construye un diff de un solo archivo/hunk y lo pasa al pipeline de revisión existente.
- Genera un ID estable a partir de SHA-256 de tarea/ruta/base/blob/reemplazo. Rechaza rutas fuera de allowlist, tareas no pending, líneas ausentes o duplicadas, reemplazos multilínea, SHA/repositorio/rama inválidos y campos extra.
- La propuesta queda `awaiting_owner_review`; no se escribe ni modifica el checkout. Flags: executionAllowed=false, diffsApplied=false, filesWritten=0, commitsCreated=false, networkPerformed=false, sideEffectsPerformed=false.
- Añadido test de repetibilidad, vista previa, bloqueos y conservación del archivo original. CI #1202 terminó 3/3 success; perfil aislado ampliado a 25 tests.
- El productor es determinista y sintético, no usa modelo ni entiende por sí mismo qué cambio conviene hacer. La tarea es suministrada como entrada y no se selecciona desde la cola. El SHA de checkout se compara con el SHA declarado, pero todavía no se obtiene del Git HEAD local.
- Cola disabled, DEVAGENT-001 blocked, sin credenciales, inferencias, red, escritura ni despliegue.
- Próximo: atestar el Git HEAD real del checkout y enlazarlo al snapshot/tarea antes de conectar el despachador.
