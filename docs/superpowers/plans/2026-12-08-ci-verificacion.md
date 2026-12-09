# CI de verificación — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que GitHub Actions corra los dos harness del repo en cada PR a `main` y en cada push a `main`, con un script npm `verify` compartido entre CI y uso local.

**Architecture:** Un único workflow (`.github/workflows/verify.yml`) con un job `verify` en `ubuntu-latest` que hace checkout, configura Node 22 con caché de npm, `npm ci` y `npm run verify`. El script `verify` de `package.json` encadena los dos harness existentes; no se agrega código de aplicación.

**Tech Stack:** GitHub Actions, Node 22, npm, acción de terceros: `actionlint` (solo para validar el YAML localmente).

**Spec:** `docs/superpowers/specs/2026-12-08-ci-verificacion-design.md`

> **Nota (09/12/2026):** registro histórico de la implementación del 08/12. El workflow evolucionó después: `runs-on` fijo a `ubuntu-24.04`, `cancel-in-progress` solo para PRs y `npm ci --no-audit --no-fund` (PR #37). La fuente de verdad es `.github/workflows/verify.yml`; los snippets de este plan reflejan el as-built original.

## Global Constraints

- Trabajar en el branch `feat/ci-verificacion` (ya creado; contiene el commit del spec `d95c583`). Nunca pushear a `main` directo; PR con merge commit.
- Commits en español, prefijo convencional, atómicos (cada tarea su commit).
- Autor de commits: `git config --local user.email rgmamani@gmail.com` (ya configurado en el repo).
- No agregar dependencias ni secretos; el repo sigue 100 % público.
- No tocar `routes/api.js`, `public/`, `data/` ni los harness: este cambio no modifica comportamiento de la app.
- Node 22 en CI (mínimo documentado en `AGENTS.md`).
- El repo es público: el workflow usa solo permisos de lectura (`contents: read`).
- No se bumpea versión: no hay cambio de runtime.

**Interfaces compartidas:**

```
npm run verify  -> exit 0 si pasan los 6 escenarios de meta y los 14 casos de banner/respuesta
                -> exit 1 si cualquiera falla (los scripts ya llaman a process.exit(1) / assert)
```

---

### Task 1: Script npm `verify`

**Files:**
- Modify: `package.json:5-7` (bloque `scripts`)

**Interfaces:**
- Consumes: `scripts/verificar-meta-serie.mjs` y `scripts/verificar-aviso.mjs` (existentes, sin cambios).
- Produces: `npm run verify` para Task 2 (lo invoca el workflow) y para uso local.

- [ ] **Step 1: Agregar el script a `package.json`**

El bloque `scripts` queda así:

```json
  "scripts": {
    "start": "node ./bin/www",
    "verify": "node scripts/verificar-meta-serie.mjs && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-aviso.mjs"
  },
```

Sin coma final después del último script (JSON válido).

- [ ] **Step 2: Verificar que pasa en local (PowerShell)**

Run: `npm run verify`
Expected: las 6 líneas `OK  <escenario>` + `Todos los escenarios OK`, luego `OK aviso: 8 casos de banner + 6 de respuesta`, exit code 0. Los warnings `No se pudo consultar la API oficial: HTTP 521` vienen de los stubs del harness (que simulan la API caída); el suite no consulta la API real.

- [ ] **Step 3: Verificar que un harness roto devuelve exit 1 (negativo)**

Editar temporalmente `scripts/verificar-aviso.mjs`: cambiar la línea

```js
assert.equal(nuevo.meta.motivo, 'ok');
```

por

```js
assert.equal(nuevo.meta.motivo, 'roto');
```

Run: `npm run verify; "exit code: $LASTEXITCODE"`
Expected: `AssertionError`, `exit code: 1` (el assert roto está en el segundo harness; el `&&` propaga su exit 1).

Revertir el cambio:

```bash
git checkout -- scripts/verificar-aviso.mjs
```

Run: `npm run verify`
Expected: vuelve a exit code 0.

- [ ] **Step 4: Commit**

```bash
git add package.json
git commit -m "chore: script npm verify para correr los harness"
```

---

### Task 2: Workflow de GitHub Actions

**Files:**
- Create: `.github/workflows/verify.yml`

**Interfaces:**
- Consumes: `npm run verify` (Task 1).
- Produces: check `verify` en GitHub para PRs a `main` y pushes a `main`.

- [ ] **Step 1: Crear el workflow**

Contenido exacto de `.github/workflows/verify.yml`:

```yaml
name: Verificar

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: "verify-${{ github.ref }}"
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - name: Checkout
        uses: actions/checkout@v7
      - name: Configurar Node 22
        uses: actions/setup-node@v7
        with:
          node-version: "22"
          cache: npm
      - name: Instalar dependencias
        run: npm ci
      - name: Correr harness
        run: npm run verify
```

- [ ] **Step 2: Validar el YAML con actionlint (gate obligatorio del skill de workflows)**

En PowerShell, desde la raíz del repo:

```powershell
$v = "1.7.12"
$tmp = Join-Path $env:TEMP "actionlint-$v"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$zip = Join-Path $tmp "actionlint_${v}_windows_amd64.zip"
Invoke-WebRequest -Uri "https://github.com/rhysd/actionlint/releases/download/v$v/actionlint_${v}_windows_amd64.zip" -OutFile $zip
$sums = [System.Text.Encoding]::UTF8.GetString((Invoke-WebRequest -Uri "https://github.com/rhysd/actionlint/releases/download/v$v/actionlint_${v}_checksums.txt" -UseBasicParsing).Content)
$esperado = ($sums -split "`n" | Select-String "actionlint_${v}_windows_amd64\.zip").ToString().Split()[0]
$real = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLower()
if ($real -ne $esperado) { throw "checksum no coincide" }
Expand-Archive -Path $zip -DestinationPath $tmp -Force
& (Join-Path $tmp "actionlint.exe") -shellcheck= -pyflakes= -color .github/workflows/verify.yml
"exit code: $LASTEXITCODE"
```

Expected: sin salida y `exit code: 0`.

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/verify.yml
git commit -m "ci: workflow de verificacion en PRs y main"
```

---

### Task 3: Docs y PR (con verificación del check en verde)

**Files:**
- Modify: `AGENTS.md:12` (comando de verificación)
- Modify: `docs/backlog.md` (entrada en Resueltos)

**Interfaces:**
- Consumes: el workflow de Task 2 (el check `verify` debe aparecer en el PR).
- Produces: PR abierto con el check en verde.

- [ ] **Step 1: Documentar `npm run verify` en `AGENTS.md`**

Reemplazar la línea de verificación por:

```markdown
- Verificación: `npm run verify` (corre `scripts/verificar-meta-serie.mjs`: 6 escenarios de `meta` y contenido de la última fila; y `scripts/verificar-aviso.mjs`: banner + interpretación de la respuesta). GitHub Actions corre ese mismo comando en cada PR a `main` y push a `main` (`.github/workflows/verify.yml`). Smoke de endpoints: `/` (200), `/api/version`, `/api/serie-historica` (objeto `{ datos, meta }`: 25 registros base 2000–2024 + años en vivo), `/api/datos-economicos`. No hay lint ni typecheck.
```

- [ ] **Step 2: Entrada en el backlog**

Al inicio de `## Resueltos (referencia rápida)`, agregar:

```markdown
- [x] **CI de verificación (08/12, PR pendiente)** — `.github/workflows/verify.yml` corre `npm run verify` (los dos harness) en PRs a `main` y pushes a `main`, con Node 22, caché de npm, `permissions: contents: read`, timeout de 5 min y cancelación de runs viejos por ref. Sin deploy: Vercel sigue por su integración. `npm run verify` también queda como comando local.
```

- [ ] **Step 3: Commit**

```bash
git add AGENTS.md docs/backlog.md
git commit -m "docs: npm run verify y CI en AGENTS/backlog"
```

- [ ] **Step 4: Push y PR**

```bash
git push -u origin feat/ci-verificacion
gh pr create --title "ci: verificar los harness en cada PR y push a main" --body-file "$env:TEMP\datita-pr-body-ci.md" --base main --head feat/ci-verificacion
```

Si `gh` no está en la cuenta correcta: `gh auth switch --user rgmamani` antes del push (ver `AGENTS.md`).

Contenido del body (`$env:TEMP\datita-pr-body-ci.md`):

```markdown
## Qué

Los dos harness del repo (`verificar-meta-serie.mjs`, `verificar-aviso.mjs`) solo se corrían a mano. Este PR agrega un workflow que los ejecuta en cada PR a `main` y en cada push a `main`, a través de un script npm `verify` compartido con el uso local.

## Cambios

- `package.json`: script `verify` (encadena los dos harness).
- `.github/workflows/verify.yml`: job único `verify` en `ubuntu-latest`, Node 22 con caché de npm, `npm ci` + `npm run verify`, `permissions: contents: read`, timeout 5 min, `concurrency` con `cancel-in-progress`.
- `AGENTS.md` y `docs/backlog.md`: documentan el comando y el CI.

## Verificación

- `npm run verify` en local: 6 escenarios de `meta` + 8 casos de banner + 6 de respuesta, exit 0.
- Caso negativo: un assert roto hace fallar `npm run verify` con exit 1.
- `actionlint -shellcheck= -pyflakes=` → exit 0.
- El check `verify` de este PR debe quedar en verde.

## Notas

- No cambia runtime ni deploy (Vercel sigue por su integración con GitHub).
- No es required check todavía: se puede marcar en el ruleset cuando quieras bloquear merges con tests rojos.
```

- [ ] **Step 5: Confirmar el check en verde en el PR**

```bash
gh pr checks --watch
```

Expected: `verify` en `pass`. Si falla, leer el log (`gh run view <id> --log-failed`) y corregir antes de pedir el merge.

---

## Verificación final (después del merge del dueño)

- `git checkout main && git pull`
- `gh run list --workflow=verify.yml --limit 2` → el run del push a `main` en verde.
- Borrar el branch local/remoto y actualizar `docs/backlog.md` con el número de PR (por PR, como manda el flujo).
