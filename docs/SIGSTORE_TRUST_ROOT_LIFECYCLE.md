# AUTONOMIQ — Política de ciclo de vida del trust root Sigstore

**Fecha:** 2026-12-30  
**Estado:** propuesta operativa en validación CI; no habilita producción ni ingesta OIDC.

## 1. Estado de confianza actual

El verificador Edge Runtime utiliza los paquetes oficiales fijados:

| Paquete | Versión fijada | Uso |
|---|---:|---|
| `@sigstore/verify` | `4.1.5` | Validación criptográfica, identidad, firma y transparencia |
| `@sigstore/bundle` | `5.0.1` | Deserialización del bundle |
| `@sigstore/protobuf-specs` | `0.5.2` | Tipos protobuf `TrustedRoot` |
| `@sigstore/tuf` | `5.0.2` | Snapshot oficial que contiene `trusted_root.json` |

La función no ejecuta TUF en vivo. Lee el target `trusted_root.json` incluido en `@sigstore/tuf@5.0.2` y construye `TrustedRoot → toTrustMaterial → Verifier`. El runtime valida certificados, issuer/SAN, DSSE, Rekor y política de identidad, pero la actualización del material de confianza se gestiona por versión de paquete.

En el snapshot inspeccionado:
- TUF root metadata version: `16`.
- Expiración del TUF root metadata: `2027-04-22T19:27:31Z`.
- Trusted root: 2 autoridades de certificado, 2 logs Rekor, 2 logs CT y 1 autoridad de timestamp.

Esta fecha es la expiración del TUF root metadata del paquete, no una garantía de que todos los certificados/log keys permanezcan válidos hasta entonces. El verificador aplica sus ventanas `validFor` durante cada validación.

## 2. Reglas de pinning y procedencia

1. Mantener versiones exactas, nunca rangos `^` o `~`, en imports Edge Runtime y en el manifiesto aislado de auditoría.
2. Verificar firmas de registry npm y provenance attestations con `npm audit signatures` en CI.
3. Los manifiestos fuente de `@sigstore/verify@4.1.5`, `@sigstore/bundle@5.0.1` y `@sigstore/tuf@5.0.2` declaran `publishConfig.provenance=true`. `@sigstore/protobuf-specs@0.5.2` no declara ese campo en su `package.json`; no afirmar que su provenance está disponible hasta que el audit lo demuestre. Su registry signature, versión y repositorio de origen deben comprobarse igualmente.
4. Conservar como artefacto de CI el informe JSON de `npm audit signatures --json --include-attestations`, el package-lock generado y el resumen del trust root.
5. No aceptar una actualización por el mero hecho de que exista una versión más reciente. Revisar repositorio, workflow publicador, commit de origen, versión, integrity/signature y provenance antes de actualizar.

Referencia npm: `npm audit signatures` verifica firmas de registry y provenance attestations de los paquetes instalados; el informe JSON puede incluir los bundles verificados. Documentación: https://docs.npmjs.com/cli/audit.html y https://docs.npmjs.com/viewing-package-provenance/.

## 3. Monitorización y umbrales

El workflow `.github/workflows/autonomiq-sigstore-trust-root-audit.yml`:
- se ejecuta al cambiar el fixture/verificador y semanalmente (lunes 06:17 UTC);
- instala únicamente las dependencias fijadas en un directorio aislado;
- ejecuta `npm audit signatures`;
- inspecciona el root metadata embebido y el target `trusted_root.json`;
- falla si el root metadata es inválido o expira en 30 días o menos;
- falla si faltan autoridades de certificados o logs de transparencia;
- conserva evidencias 30 días.

El umbral de 30 días es preventivo, no una fecha de actualización automática. Si se alcanza, el sistema debe fallar cerrado y abrir una propuesta de actualización para revisión humana.

## 4. Proceso de actualización

1. Detectar nueva versión oficial o alerta de expiración/rotación.
2. Abrir una rama/PR de actualización; no modificar `main` ni producción.
3. Actualizar las versiones exactas y el manifest del snapshot.
4. Revisar provenance, source repo, workflow publicador, source commit, registry signature e integrity.
5. Comparar cambios del trusted root: autoridades, logs, claves, ventanas `validFor`, endpoints y tipos de claves.
6. Ejecutar:
   - auditoría npm de firmas/provenance;
   - prueba positiva con una attestación real;
   - nueve pruebas negativas;
   - prueba en Supabase Edge Runtime local;
   - CI de rama y pruebas de regresión.
7. Revisión humana de seguridad y aprobación del propietario antes de cualquier despliegue remoto.
8. Registrar versión anterior, nueva, hashes, evidencias y rollback plan.

No descargar ni aceptar un trusted root enviado por el usuario, el cliente SaaS o la propia propuesta del agente. No permitir que el agente actualice y apruebe su propio trust root.

## 5. Rollback y comportamiento fail-closed

- Conservar el último conjunto exacto de versiones/snapshot que pasó CI.
- Si una actualización falla, mantener el snapshot anterior solo mientras siga vigente y sus claves continúen dentro de `validFor`; nunca ignorar expiración.
- Si la procedencia no se verifica, falta un campo obligatorio, el trust root está expirado, una firma/transparency proof falla o no se puede validar identidad/digest/commit: rechazar la attestación.
- No degradar a verificación parcial ni saltarse Rekor, identidad exacta o digest.
- No activar ingesta OIDC, propuestas, queue, writer ni workers como consecuencia de un CI verde aislado.

## 6. Gaps abiertos antes de producción

- Confirmar mediante CI qué paquetes exactos tienen provenance attestations verificables y cuáles solo registry signatures.
- Fijar también el grafo transitivo efectivo de dependencias del runtime (lockfile/integrity), no solo los cuatro paquetes directos.
- Añadir comprobaciones de ventanas `validFor` del trusted root, no solo la expiración del TUF root metadata.
- Integrar el verificador con evidencia Docker host-side, JTI/replay, run attempt, commit/ref/workflow, digest, predicate, política server-side y aprobación del propietario.
- Hacer un test end-to-end en AUTONOMIQ-TEST solo tras confirmar el project ref y la separación de producción. No desplegar ni escribir remotamente sin autorización.

## 7. Evidencia actual

- Supabase Edge Runtime direct-verifier CI #33, #34 y #35: PASS.
- Nueve casos negativos: rechazados.
- Trust root mode: `pinned_snapshot_not_live_tuf`.
- CI de rama #1611: PASS.
- Workflow de auditoría npm/procedencia: primera ejecución en curso a 2026-12-30.
- Ingesta OIDC, cola, writer y workers: desactivados.



## Integrated OIDC/Docker proof evidence — CI #1694 — 2026-12-30

The integrated proof is now real and passed in CI #1694 (`52777052269`, commit `025366aa27e50188145fdfe3570adb6613932e22`). It verifies the GitHub OIDC identity, exact reusable-workflow signer, real GitHub Artifact Attestation, canonical evidence subject digest, and Rekor transparency inside disposable local Supabase Edge Runtime. Eight live negative mutations were rejected, including a changed Merkle inclusion-path node. This does not change the trust-root update mode: it remains a pinned snapshot from `@sigstore/tuf@5.0.2`, not a live TUF refresh.

The next implementation gate is to extend the audit beyond TUF root metadata expiry and structural presence: verify `validFor` windows of certificate authorities, Rekor logs, CT logs and timestamp authorities; pin the full transitive runtime dependency graph/integrity; and record per-package registry signatures/provenance outcomes. Keep fail-closed behavior and do not enable proposal ingestion or workers.