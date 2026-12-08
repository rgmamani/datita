# CI de verificación — diseño

**Fecha:** 08/12/2026
**Estado:** aprobado (diseño conversado)

## Problema

Los dos harness de verificación (`scripts/verificar-meta-serie.mjs` y `scripts/verificar-aviso.mjs`) existen desde v2.3.x pero solo se corren a mano. Un PR puede mergearse con la clasificación del `meta` o el banner roto sin que nadie lo note.

## Alcance

Un workflow de GitHub Actions que ejecute ambos harness en cada PR a `main` y en cada push a `main`.

- **Archivo:** `.github/workflows/verify.yml`.
- **Disparadores:** `pull_request` (base `main`) y `push` a `main`.
- **Job único** `verify` en `ubuntu-latest`, `timeout-minutes: 5`, `permissions: contents: read`.
- **Concurrencia:** grupo por `github.ref` con `cancel-in-progress: true`.
- **Pasos:** checkout → setup-node 22 con caché de npm → `npm ci` → `npm run verify`.
- **Script npm:** `verify` corre los dos harness; el de aviso con `--disable-warning=MODULE_TYPELESS_PACKAGE_JSON` (el backend es CJS y los módulos del frontend son ESM).

## Fuera de alcance (YAGNI)

- Lint/typecheck: no existen en el repo.
- Matriz de versiones de Node: se verifica el mínimo documentado (22).
- Cron/schedule: la API oficial se consulta en cada request; no hay datos que envejezcan en el repo.
- Deploy desde Actions: Vercel despliega por su integración con GitHub.

## Contrato

- `npm run verify` → exit 0 si los 6 escenarios del `meta` y los 14 casos del banner/respuesta pasan; exit 1 si alguno falla.
- El workflow no escribe nada en el repo ni toca producción.
- Si el check falla, el PR se ve rojo; bloquear el merge queda para cuando se marque como required en el ruleset.

## Criterios de aceptación

1. El PR del cambio muestra el check `verify` en verde.
2. Un harness roto (por ejemplo, un assert inválido) pone el check en rojo.
3. `npm run verify` funciona igual en local (PowerShell) y en CI (Linux).
