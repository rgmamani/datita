# Backlog

Estado de tareas pendientes del proyecto. Mantener actualizado en cada sesión.

## Pendiente (confirmado)

(nada — todo lo confirmado está resuelto)

## Descartados

- [x] **[P7] PoC con LLM por indicador (21/10)** — archivado sin desarrollar (GitHub #5, #6, #7, placeholders de marzo 2025 sin adopción en 19 meses). El problema original ("LLM como fuente de datos") quedó resuelto por la integración con la API oficial de datos.gob.ar (v2.0.0) + curación 2000–2024 en JSON. Descarte razonado: **(1)** un LLM en producción exigiría API key en el backend — el repo es 100% público sin secretos, convención explícita — y los LLM inventan valores, inaceptable para datos económicos oficiales; **(2)** como script de curación local sería viable, pero hoy no hace falta (las fuentes publican en formatos ya consumidos); **(3)** chat sobre los datos agrega costos y superficie de abuso en un site público sin auth. Revisitación posible: solo si la fuente oficial se rompe, y como script de curación con humano en el loop, nunca como fuente en vivo.

## Resueltos (referencia rápida)

- [x] **Majors de Dependabot (09/12, PR #42 y #43; v2.4.0)** — primer run del bot: `express` 4.22.3 → 5.3.0 y `debug` 2.6.9 → 4.4.3, ambos majors. El bump de express no rompió nada (no hay wildcards ni `req.param`; `res.sendFile` usa ruta absoluta) y la app quedó en 2.4.0. #43 chocó en `package-lock.json` por el merge previo de #42 y se resolvió con `@dependabot rebase` (el branch quedó con ambos bumps). Verificado: CI del push a `main` en verde, `npm ci` + `npm run verify` local OK y smoke 200 en `/`, `/api/version`, `/api/datos-economicos` y `/api/serie-historica`.

- [x] **Dependabot (09/12, PR #41)** — `.github/dependabot.yml`: chequeos semanales de `npm` y `github-actions`, minor/patch agrupados (un PR por grupo; majors separados), límite de 5 PRs abiertos. Devuelve la señal de vulnerabilidades que `npm ci --no-audit` dejó de imprimir y mantiene las acciones sin pin manual por SHA.

- [x] **Required check `verify` (09/12)** — ruleset `Main protection` actualizado por API: `required_status_checks` con el context exacto `verify` y `strict_required_status_checks_policy: false` (no exige rama al día). El bypass del dueño (`User rgmamani`, modo `pull_request`) y las reglas previas (PR obligatorio, force-push/delete bloqueados) quedaron intactos. Sin cambios en el repo, por eso no tiene PR.

- [x] **Node de Vercel fijado en 22.x (09/12, PR #39)** — `engines.node` de `package.json` **pisa** el Node.js Version del Project Setting: el `>=22` del fix pass (#37) llevó producción de 24.x a 26.x y habilitó auto-upgrade de majors. Ahora `22.x`, en paridad con el CI (Node 22) y con el mínimo documentado; nota en `AGENTS.md` y piso del README alineado a `>= 22`. Verificado en el build de producción del merge (`26.x` → `22.x`, sin warning de auto-upgrade).

- [x] **Fix pass del review del CI (08/12, PR #37)** — `cancel-in-progress` condicionado a PRs (el run en curso de `main` ya no se cancela; en ráfagas queda solo el último pendiente en cola), `runs-on` fijado a `ubuntu-24.04` (el alias `ubuntu-latest` rotó a 26.04), `npm ci --no-audit --no-fund`, `engines.node` (el `>=22` inicial se corrigió a `22.x`, ver entrada del 09/12), `npm run verify` documentado en el README y aclaración en el plan de que los warnings 521 salen de los stubs. Descartados con motivo: pin por SHA de las acciones (Dependabot, ver Pendiente) y endurecer el stub del harness (hoy es hermético; archivo preexistente).

- [x] **CI de verificación (08/12, PR #35)** — `.github/workflows/verify.yml` corre `npm run verify` (los dos harness) en PRs a `main` y pushes a `main`, con Node 22, caché de npm, `permissions: contents: read`, timeout de 5 min y cancelación de runs viejos en cada PR. Sin deploy: Vercel sigue por su integración. `npm run verify` también queda como comando local.

- [x] **Fix pass del aviso de serie (08/12, PR #33)** — tras la revisión del PR #31: el harness cubre 6 escenarios (CBT faltante, fallo asimétrico, jubilación caída) y valida el contenido de la última fila; `hasta` sale de `Math.max`; el frontend usa `interpretarRespuestaSerie` (tolera el contrato nuevo `{ datos, meta }` y el viejo array durante el edge-cache) y respeta el `meta` del backend cuando `datos` viene vacío; `#aviso-serie` es `role="status" aria-live="polite"`; `AGENTS.md` documenta los harness. v2.3.1.

- [x] **Aviso de serie truncada (08/12, PR #31)** — `/api/serie-historica` ahora devuelve `{ datos, meta }` con `hasta`, `apiDisponible` y `motivo` (`ok` / `api-caida` / `sin-datos-nuevos`). El frontend muestra un banner ámbar entre KPIs y gráfico cuando la API oficial no responde o no publicó años nuevos, en vez de truncar la serie en silencio (caso real: datos.gob.ar HTTP 521 el 08/12 dejaba la serie en 2024). Verificado con harness `scripts/verificar-meta-serie.mjs` (3 motivos) y `scripts/verificar-aviso.mjs` (5 casos) + browser headless.

- [x] **Tooltips en controles del gráfico (21/10, PR #27)** — title nativo en Escala Logarítmica / Valores / Cobertura con explicación en lenguaje llano. Desktop-only (el hover no existe en touch; queda como semántica accesible).

- [x] **Orden por año en la tabla (21/10, PR #25)** — idea del dueño: click en el header "Año" alterna asc/desc (flecha indicadora, orden sobrevive a las búsquedas). Decisión de alcance: solo año (YAGNI — ordenar por valores nominales aporta poco; cobertura/otras columnas queda como posible iteración). Verificado con browser MCP en local y producción.

- [x] **Bug header mobile (19/10, PR #24)** — en ~360px el título "DATITA - Economía Argentina" se apilaba y quedaba recortado por arriba (captura del dueño en `docs/screenshot-mobile.jpeg`). Causa raíz: altura fija `h-16` del header con contenido envuelto de ~90px. Fix: `min-h-16 py-2.5 sm:h-16 sm:py-0` — el header crece en mobile y queda idéntico en desktop. Bug preexistente: la auditoría responsive del PR #18 no cubrió el header.

- [x] **[P5]/[P6] Fecha del último dato + Web Analytics (19/10, PR #22)** — decisión técnica: **contador de visitas público descartado** (las opciones gratuitas de Vercel Hobby son insuficientes: Edge Config solo 100 escrituras/mes, Blob exige token y 2.000 writes/mes, terceros suman dependencia). En su lugar: **Vercel Web Analytics** (50.000 eventos/mes gratis, métricas solo en el dashboard — no en la UI) + **"Último dato publicado"** en el footer, calculado desde `/api/datos-economicos` (campos `salarioMinimoFecha` / `fechaDatoCbt` / `fechaDatoJubilacion`, que ya existían — cero cambios de backend). Web Analytics habilitado y verificado en producción el mismo día (script `/_vercel/insights/script.js` → 200; requiere deploy posterior al click de "Enable"). v2.2.0.

- [x] **[P4] Protección de branch (19/10)** — repo pasado a público (protección gratis) + **ruleset** `Main protection` en `main`: PR obligatorio (0 aprobaciones), force-push y delete bloqueados, y bypass `User` para el dueño en modo `pull_request` (mergea sus propios PRs sin review; el push directo a `main` queda bloqueado hasta para admins). Nota: la branch protection clásica es incompatible con repo de un solo dev (bloquea el self-merge aunque las aprobaciones requeridas sean 0).

- [x] **Autoría en el footer (18/10, PR #19)** — "Visualización interactiva por Gabriel Mamani" con enlace a http://rgmamani.github.io/ en la primera línea del footer (estilo discreto, hover brand-blue).

- [x] **Responsive (18/10, PR #18)** — auditoría en 390 / 768 / 1440: la base ya era responsiva; se corrigió el KPI 5 en tablet (`sm:col-span-2` → filas 2+2+2) y las cards de periodos van 2×2 desde 640px (`sm:grid-cols-2`).

- [x] **Cards de periodos (18/10, PR #17)** — se agregó la card "2012 - 2017: Estadística y Sinceramiento" (amber) y la card de aceleración inflacionaria ahora llega "2018 - Presente", con narrativa del haber jubilatorio (inclusión previsional en 2003-2011 y el dato reciente de cobertura ~27% vs ~24%). Grid de 4 columnas.

- [x] **Jubilación en la UI (18/10, PR #15)** — haber mínimo ANSES en todo el dashboard (v2.1.0): datos curados 2000–2024 (`data/serie-historica.json` + fallback `datos.js`, script `scripts/generar-serie-jubilacion.mjs`), extensión en vivo 2025+ en `/api/serie-historica`, KPI 5 con skeleton/fade, 3ra línea/valor y línea punteada de cobertura en el gráfico, columna en la tabla. E2E en local y producción (27 registros, jubilación sep 2026 = $428.633) OK. Pulido post-review mergeado en **PR #16** (guard de `d.cbt` en cobertura jubilatoria + comentario de KPIs).

- [x] **Decisión Docker/Score (18/10)** — se eliminaron `Dockerfile`, `docker-build.sh`, `score.yaml` y `.dockerignore` + referencias en README, AGENTS.md y `.gitignore`. El deploy real es Vercel (push a main) y el local es `npm start`.

- [x] **Pruebas E2E con chrome-devtools en producción (18/10)** — valida en vivo: KPIs estado final (5/5 visibles, skeletons apagados), gráfico y toggles (escala log, modo cobertura con ocultado del toggle log), búsqueda de tabla (filtra y des-filtra con eventos input reales), footer. **Bug encontrado y corregido**: `setKpisCargando(false)` cancelaba el fade de los swaps en re-llamadas a `refreshData` (el dip de opacidad moría en el mismo tick); fix `0dd8fb3` con marcador `dataset.kpiSwap` — verificado el ciclo fade-out/fade-in completo por muestreo de opacidad. Único warning en consola: el conocido del Tailwind Play CDN. El diagnóstico del fallo de arranque del MCP sigue vigente en el historial de commits (`f53592f`).
- [x] Pulido de UI: KPIs + UX — skeleton loaders hasta llegar datos en vivo + fade en actualización (v2.0.0)
- [x] Dashboard v2 con datos oficiales en vivo (v2.0.0) — ✅ desplega en Vercel: https://datita-app.vercel.app
- [x] Modularización del frontend en módulos ES (`public/javascripts/modules/`)
- [x] Corrección de author de commits para deploy de Vercel (git config local)
- [x] Limpieza de `docs/` (fuentes oficiales centralizadas en `docs/links-de-interes.md`)
