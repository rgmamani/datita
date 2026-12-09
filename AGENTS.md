# AGENTS.md — Datita

Dashboard de indicadores económicos argentinos (SMVM vs CBT/CBA, haberes jubilatorios). Express + frontend vanilla sin build step, desplegado en Vercel. Responder y commitear en español.

## Comandos

```bash
npm start                          # node ./bin/www → http://localhost:3000
npx vercel --prod --yes            # deploy manual a producción (repo ya vinculado a Vercel)
```

- Verificación: `npm run verify` (corre `scripts/verificar-meta-serie.mjs`: 6 escenarios de `meta` y contenido de la última fila; y `scripts/verificar-aviso.mjs`: banner + interpretación de la respuesta). GitHub Actions corre ese mismo comando en cada PR a `main` y push a `main` (`.github/workflows/verify.yml`). Smoke de endpoints: `/` (200), `/api/version`, `/api/serie-historica` (objeto `{ datos, meta }`: 25 registros base 2000–2024 + años en vivo), `/api/datos-economicos`. No hay lint ni typecheck.
- Requiere Node >= 22 (se usa `fetch` global). PowerShell en dev local: no hay binarios Unix.

## Arquitectura (no obvia por los nombres)

- **Doble entrada**: `bin/www` corre el server local; `api/index.js` es la entrada serverless de Vercel y solo exporta la app Express de `app.js` (raíz).
- **`public/` + rewrites**: en Vercel los archivos de `public/` se sirven estáticos y ganan sobre los rewrites de `vercel.json`; todo lo demás va a la función `/api`. No cambiar este patrón sin entender el orden filesystem → rewrite.
- El warning de build *"Internal rewrites in backend framework projects now route requests..."* es conocido y los endpoints funcionan — no "corregirlo" a ciegas.
- `routes/index.js` (router `/`) es código muerto en local: `express.static` atiende `/` antes que el router. Existe como fallback `sendFile`.
- **Frontend**: una sola página (`public/index.html`) con módulos ES nativos (sin bundler, todo por **CDN**): la entrada es `public/javascripts/app.js` (wiring DOM, eventos, `window.EconomicData`) que importa desde `public/javascripts/modules/` (`datos.js` = serie fallback + formatMoney, `kpis.js`, `tabla.js`, `grafico.js`, `aviso.js` = banner de serie truncada). El `tailwind.config` inline en el HTML debe espejar `tailwind.config.js` — cambiar ambos. Módulos nuevos = `type="module"`; verificar con browser headless (`--dump-dom`) que se renderizan las filas de la tabla (25 base + años en vivo).
- `docs/links-de-interes.md` es la lista de fuentes oficiales del proyecto (API de series, catalogo sspm, páginas de difusión). `docs/backlog.md` mantiene las tareas pendientes de cada sesión — mantenerlo al día.

## Datos (API oficial datos.gob.ar)

- Fuente: `https://apis.datos.gob.ar/series/api/series/` (IDs de series en `SERIES_IDS`, en `routes/api.js`).
- **Consultar cada serie por separado** con `start_date`: las queries combinadas de varios IDs son poco fiables.
- La API devuelve meses futuros calendarizados: **filtrar `fecha <= hoy`** (ya lo hace `fetchSerieCompleta`).
- Caché TTL de 1 hora con node-cache; al probar cambios de datos no verás valores frescos — reiniciar o esperar. En serverless el caché es por instancia (se reinicia más seguido).
- `data/serie-historica.json` es la base curada 2000–2024; el endpoint extendido agrega los años recientes con valores en vivo de la API. Valores históricos corregidos a mano: tocar con cuidado (ej. SMVM 2013 = 3300).
- `scripts/generar-serie-jubilacion.mjs` es el script one-off que curó la serie de jubilación (valor de diciembre por año, 2000–2024) en el JSON y regenera el fallback `datos.js`. Es idempotente, pero si se vuelve a correr **sobrescribe los valores de `jubilacion`** con lo que traiga la API (correcciones manuales a la jubilación se perderían; los de SMVM/CBT se preservan).
- `/api/version` lee `package.json` al cargar el módulo + constante hardcoded `FECHA_ACTUALIZACION_APP` en `routes/api.js`: al bump de versión, actualizar **ambos**.

## Deploy Vercel

- Repo vinculado a GitHub (`rgmamani/datita`): **cada push a `main` despliega automático** a https://datita-app.vercel.app (proyecto `datita-app`, team `rgmamanis-projects`). La configuración de deploy vive en `vercel.json`.
- ⚠️ **Node de Vercel**: sale de `engines.node` de `package.json` (hoy `22.x`), que **pisa** el Node.js Version del Project Setting. Usar un major explícito (`22.x`); nunca `>=22` — Vercel lo mapea al último major (26.x en 12/2026) y además avisa que se auto-actualiza cuando sale uno nuevo (visto en PR #37: producción saltó de 24.x a 26.x sin tocar settings).
- ⚠️ **Caché de edge al verificar deploys**: después de que un deploy queda READY, `curl` a `datita-app.vercel.app` puede seguir sirviendo el HTML viejo por caché de edge en el POP local (visto con PR #19: el dueño veía el contenido nuevo en su navegador y `curl` el viejo, incluso con query string). Para verificar contenido: abrir en navegador o comparar contra el hostname del deployment; los checks de código de estado (`/` 200, `/api/version`) siguen siendo fiables.

## Flujo de trabajo (feature branch + PR, con protección de branch)

Desde el 18/10/2026 el flujo es feature branch + PR (merge commit). Desde el 19/10/2026 `main` está protegido con un **ruleset de GitHub** (`Main protection`, el repo es público): PR obligatorio con 0 aprobaciones + **bypass para el dueño** (`User rgmamani`, modo `pull_request`) — el dueño mergea sus propios PRs pero el push directo a `main` sigue bloqueado hasta para admins; force-push y delete de `main` bloqueados. **También los commits docs van por PR** (la excepción anterior quedó obsoleta). Nota: la branch protection clásica no sirve en repo de un solo dev (exige 1 approving review que nadie puede dar, ni con count 0 — el merge lo desbloqueó el ruleset).

1. crear branch `feat|fix|chore/<tema>` desde `main` actualizado, commitear ahí (atómicos estilo tren), **pushear el branch** y abrir PR con `gh pr create`;
2. **no existe el push directo a `main`** (bloqueado por GitHub): el dueño revisa y mergea desde GitHub. Antes de mergear, `gh pr checks` debe mostrar `verify` en verde (el CI corre en cada PR, pero todavía **no** es required check en el ruleset);
3. cuando el dueño avisa que mergeó: actualizar `main`, verificar deploy READY + smoke checks (`/` 200, `/api/version`, `/api/serie-historica`), borrar el branch (local y remoto) y actualizar `docs/backlog.md` (que ahora también va por PR).
- ⚠️ **Autor de commits**: Vercel bloquea deploys (`COMMIT_AUTHOR_REQUIRED`) si el email del commit no está asociado a la cuenta de GitHub del repo. Este repo usa `git config --local user.email rgmamani@gmail.com`; la config global de git NO sirve acá. Los deploys pueden quedar en estado BLOCKED silenciosamente: chequear con `vercel ls` o `list_deployments`.
- ⚠️ **Credencial de push**: `gh` puede tener más de una cuenta logueada y la activa puede no ser `rgmamani`. Si el push falla con `403 ... denied to <otra-cuenta>`, corregir con `gh auth switch --user rgmamani` + el credential helper local del repo (`git config --local credential.helper ""` y `git config --local --add credential.helper "!gh auth git-credential"`, ya configurado), que fuerza la cuenta de este repo sin tocar la config global. Visto por primera vez el 21/10/2026.
- Sitio y repo 100% públicos (deployment protection desactivada; repo con licencia MIT y ruleset de protección en `main` desde el 19/10/2026); la app no tiene secretos ni variables de entorno — mantenerlo así.

## Convenciones

- Commits en español con prefijo convencional (`feat|fix|chore|refactor|docs`), atómicos estilo tren (cada cambio su commit).
- Todo el contenido visible (UI, notes, footer) está en español con formato de moneda `es-AR`.
