# Aviso de serie truncada (fallback) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar un banner en el cuerpo del dashboard cuando la serie no se pudo extender con datos vivos (API caída o sin datos nuevos), con la causa diferenciada y el último año disponible.

**Architecture:** `construirSerieExtendida()` deja de devolver un array y devuelve `{ datos, meta }`; el endpoint `/api/serie-historica` sirve ese objeto y detecta 3 motivos (`ok`, `api-caida`, `sin-datos-nuevos`). El frontend importa un módulo nuevo `aviso.js` que mapea `meta` a un contenedor oculto por defecto en `index.html`. Sin dependencias nuevas.

**Tech Stack:** Node >= 22 (fetch global), Express, node-cache, frontend ES modules vanilla, Tailwind por CDN.

**Spec:** `docs/superpowers/specs/2026-12-08-aviso-serie-fallback-design.md`

## Global Constraints

- Trabajar en el branch `feat/aviso-serie-fallback` (ya creado desde `main`). Nunca pushear a `main` directo; PR con merge commit.
- Commits en español, prefijo convencional, atómicos (cada tarea su commit).
- Autor de commits: `git config --local user.email rgmamani@gmail.com` (Vercel bloquea si no).
- No agregar dependencias ni secretos; el repo sigue 100 % público.
- El fallback estático `public/javascripts/modules/datos.js` (2000–2024) no se toca.
- `/api/datos-economicos` no se toca.
- Verificación local: `npm start` (http://localhost:3000). Para matarlo en PowerShell: `Get-NetTCPConnection -LocalPort 3000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }`. NO matar procesos node globalmente.
- `/api/version`: al bump actualizar AMBOS: `package.json` version y `FECHA_ACTUALIZACION_APP` en `routes/api.js`.

**Interfaces compartidas:**

```ts
type MotivoSerie = 'ok' | 'api-caida' | 'sin-datos-nuevos';

type MetaSerie = {
  hasta: number | null;        // último año presente en datos
  apiDisponible: boolean;      // SMVM y CBT respondieron
  motivo: MotivoSerie;
};

// GET /api/serie-historica -> { datos: Registro[], meta: MetaSerie }
// Registro = { year, smvm, cbt, jubilacion?, note?, cobertura }
```

---

### Task 1: Backend — contrato `{ datos, meta }` + harness de verificación

**Files:**
- Create: `scripts/verificar-meta-serie.mjs`
- Modify: `routes/api.js:156-223` (`construirSerieExtendida`)
- Modify: `routes/api.js:225-241` (comentario del endpoint, la respuesta ya sale del retorno nuevo)

**Interfaces:**
- Consumes: `fetchSerieCompleta(id, start)` y `serieHistorica` (existentes).
- Produces: `construirSerieExtendida(): Promise<{ datos: Registro[], meta: MetaSerie }>`; `/api/serie-historica` responde ese objeto.

- [ ] **Step 1: Escribir el harness que falla (TDD)**

Crear `scripts/verificar-meta-serie.mjs`:

```js
// scripts/verificar-meta-serie.mjs
// Verifica /api/serie-historica con fetch stubeado para los 3 motivos del meta.
// Uso: node scripts/verificar-meta-serie.mjs
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const realFetch = globalThis.fetch;
const raiz = process.cwd();

let stubApi = null;
globalThis.fetch = (url, opciones) => {
  const destino = String(url);
  if (destino.includes('apis.datos.gob.ar') && stubApi) return stubApi(destino, opciones);
  return realFetch(url, opciones);
};

const respuestaJson = (data) =>
  new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

const escenarios = [
  {
    nombre: 'api-caida',
    stub: () => Promise.reject(new Error('HTTP 521')),
    esperado: { motivo: 'api-caida', apiDisponible: false, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'sin-datos-nuevos',
    stub: () => respuestaJson([]),
    esperado: { motivo: 'sin-datos-nuevos', apiDisponible: true, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'ok',
    stub: (url) => {
      if (url.includes('57.1_SMVMM')) return respuestaJson([['2025-12-01', 350000]]);
      if (url.includes('150.1_LA_POBREZA')) return respuestaJson([['2025-12-01', 1300000]]);
      if (url.includes('58.1_MP_0_M_13')) return respuestaJson([['2025-12-01', 320000]]);
      return respuestaJson([]);
    },
    esperado: { motivo: 'ok', apiDisponible: true, hasta: 2025, filas: 26 },
  },
];

let fallos = 0;

for (const escenario of escenarios) {
  stubApi = escenario.stub;

  // Módulos frescos => caché en memoria fresca (node-cache) por escenario
  for (const archivo of Object.keys(require.cache)) {
    if (archivo.startsWith(raiz) && !archivo.includes(`${path.sep}node_modules${path.sep}`)) {
      delete require.cache[archivo];
    }
  }

  const app = require('../app.js');
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();

  try {
    const resp = await realFetch(`http://127.0.0.1:${port}/api/serie-historica`);
    const body = await resp.json();
    const meta = body.meta || {};
    const filas = Array.isArray(body.datos) ? body.datos.length : -1;
    const errores = [];
    if (meta.motivo !== escenario.esperado.motivo) errores.push(`motivo=${meta.motivo}`);
    if (meta.apiDisponible !== escenario.esperado.apiDisponible) errores.push(`apiDisponible=${meta.apiDisponible}`);
    if (meta.hasta !== escenario.esperado.hasta) errores.push(`hasta=${meta.hasta}`);
    if (filas !== escenario.esperado.filas) errores.push(`filas=${filas}`);

    if (errores.length === 0) {
      console.log(`OK  ${escenario.nombre}`);
    } else {
      fallos += 1;
      console.error(`FALLA ${escenario.nombre}: ${errores.join(', ')}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

if (fallos > 0) {
  console.error(`\n${fallos} escenario(s) fallaron`);
  process.exit(1);
}
console.log('\nTodos los escenarios OK');
```

- [ ] **Step 2: Correr el harness para verlo fallar**

Run: `node scripts/verificar-meta-serie.mjs`
Expected: FAIL en los 3 escenarios (la respuesta actual es un array: `body.meta` undefined, `body.datos` undefined) y salida `3 escenario(s) fallaron`, exit code 1.

- [ ] **Step 3: Implementar el meta en `construirSerieExtendida`**

Reemplazar en `routes/api.js` la función completa (desde `// Agrega los años más recientes...` hasta el cierre antes del endpoint) por:

```js
// Agrega los años más recientes (desde el último año del JSON) con datos oficiales vivos.
// Devuelve { datos, meta } para que el frontend pueda avisar si la serie quedó truncada.
async function construirSerieExtendida() {
    const base = serieHistorica.map(item => ({
        ...item,
        cobertura: parseFloat(((item.smvm / item.cbt) * 100).toFixed(1))
    }));

    const anioBase = serieHistorica.length > 0 ? serieHistorica[serieHistorica.length - 1].year : 2016;
    const start = `${anioBase + 1}-01-01`;

    // Cada serie captura su error por separado: así distinguimos API caída de "sin datos nuevos"
    const capturar = (promesa) => promesa
        .then(rows => ({ rows }))
        .catch(error => ({ error }));

    const [rSmvm, rCbt, rJub] = await Promise.all([
        capturar(fetchSerieCompleta(SERIES_IDS.smvm, start)),
        capturar(fetchSerieCompleta(SERIES_IDS.cbt, start)),
        capturar(fetchSerieCompleta(SERIES_IDS.jubilacion, start))
    ]);

    const apiDisponible = !rSmvm.error && !rCbt.error;

    if (apiDisponible) {
        try {
            // Agrupar por año: último valor de cada serie en cada año
            const ultimoPorAnio = (rows) => {
                const mapa = {};
                for (const row of rows) {
                    const anio = parseInt(row.fecha.slice(0, 4), 10);
                    if (!mapa[anio] || row.fecha > mapa[anio].fecha) mapa[anio] = row;
                }
                return mapa;
            };
            const smvmPorAnio = ultimoPorAnio(rSmvm.rows);
            const cbtPorAnio = ultimoPorAnio(rCbt.rows);
            const jubPorAnio = rJub.rows && rJub.rows.length > 0 ? ultimoPorAnio(rJub.rows) : {};

            const aniosNuevos = Object.keys(smvmPorAnio)
                .map(Number)
                .filter(a => a > anioBase)
                .sort();

            for (const anio of aniosNuevos) {
                const smvm = smvmPorAnio[anio];
                const cbt = cbtPorAnio[anio] || null;
                if (!cbt) continue;

                const mesSmvm = MESES_ES[parseInt(smvm.fecha.slice(5, 7), 10) - 1];
                const mesCbt = MESES_ES[parseInt(cbt.fecha.slice(5, 7), 10) - 1];
                const valorCbt = Math.round(cbt.valor);
                const jub = jubPorAnio[anio] || null;

                const fila = {
                    year: anio,
                    smvm: Math.round(smvm.valor),
                    cbt: valorCbt,
                    note: `Datos oficiales en vivo: SMVM ${mesSmvm} ${anio}; CBT ${mesCbt} ${anio} (API datos.gob.ar).`,
                    cobertura: parseFloat(((smvm.valor / valorCbt) * 100).toFixed(1))
                };
                if (jub) {
                    fila.jubilacion = Math.round(jub.valor * 100) / 100;
                    const mesJub = MESES_ES[parseInt(jub.fecha.slice(5, 7), 10) - 1];
                    fila.note += ` Haber mín. jubilatorio ${mesJub} ${anio} (ANSES).`;
                }
                base.push(fila);
            }
        } catch (error) {
            // La API respondió pero el armado falló: se reporta como sin datos nuevos
            console.warn('No se pudo armar la extensión de la serie:', error.message);
        }
    } else {
        const causa = (rSmvm.error || rCbt.error).message;
        console.warn('No se pudo consultar la API oficial:', causa);
    }

    let motivo = 'ok';
    if (!apiDisponible) motivo = 'api-caida';
    else if (base.length === serieHistorica.length) motivo = 'sin-datos-nuevos';

    return {
        datos: base,
        meta: {
            hasta: base.length > 0 ? base[base.length - 1].year : null,
            apiDisponible,
            motivo
        }
    };
}
```

- [ ] **Step 4: Correr el harness y verlo pasar**

Run: `node scripts/verificar-meta-serie.mjs`
Expected:
```
OK  api-caida
OK  sin-datos-nuevos
OK  ok

Todos los escenarios OK
```
exit code 0.

- [ ] **Step 5: Verificar en vivo con la API real (hoy caída)**

Run (en una terminal): `npm start`
En otra: `node -e "fetch('http://localhost:3000/api/serie-historica').then(r=>r.json()).then(j=>console.log(j.meta, j.datos.length, j.datos.at(-1).year))"`
Expected con datos.gob.ar caída: `{ hasta: 2024, apiDisponible: false, motivo: 'api-caida' } 25 2024`.
Matar el server con el comando de PowerShell de Global Constraints.

- [ ] **Step 6: Commit**

```bash
git add routes/api.js scripts/verificar-meta-serie.mjs
git commit -m "feat: exponer metadata de la serie (hasta, apiDisponible, motivo)"
```

---

### Task 2: Frontend — banner de aviso

**Files:**
- Create: `public/javascripts/modules/aviso.js`
- Modify: `public/index.html:166-168` (insertar el contenedor entre el grid de KPIs y la card del gráfico)
- Modify: `public/javascripts/app.js` (import + `refreshData` + hook de test)

**Interfaces:**
- Consumes: `MetaSerie` de la respuesta de `/api/serie-historica` (Task 1).
- Produces: `renderAvisoSerie(meta: MetaSerie | null): void` exportado; `window.EconomicData.renderAvisoSerie` para verificación manual.

- [ ] **Step 1: Crear el módulo `aviso.js`**

```js
// Aviso visible cuando la serie no se pudo extender con datos vivos.
// Motivos: 'api-caida' (no respondió datos.gob.ar) o 'sin-datos-nuevos' (respondió sin años nuevas).
// 'ok' oculta el banner.
const BASE = 'mb-6 rounded-xl border px-4 py-3 text-sm flex items-start gap-3';

const ESTILOS = {
  'api-caida': {
    clases: `${BASE} border-amber-500/30 bg-amber-500/10 text-amber-200`,
    icono: 'fa-triangle-exclamation text-amber-400',
    texto: (hasta) => `No se pudo consultar la API oficial (datos.gob.ar). Mostrando datos hasta <strong>${hasta}</strong>; se reintenta automáticamente.`
  },
  'sin-datos-nuevos': {
    clases: `${BASE} border-slate-600/60 bg-slate-800/60 text-slate-300`,
    icono: 'fa-circle-info text-slate-400',
    texto: (hasta) => `La fuente oficial todavía no publicó datos posteriores a <strong>${hasta}</strong>.`
  }
};

export function renderAvisoSerie(meta) {
  const el = document.getElementById('aviso-serie');
  if (!el) return;

  const estilo = meta && ESTILOS[meta.motivo];
  if (!estilo) {
    el.className = `${BASE} hidden`;
    el.innerHTML = '';
    return;
  }

  const hasta = Number(meta.hasta);
  const anio = Number.isFinite(hasta) ? hasta : '—';
  el.className = estilo.clases;
  el.innerHTML = `<i class="fa-solid ${estilo.icono} mt-0.5"></i><span>${estilo.texto(anio)}</span>`;
}
```

- [ ] **Step 2: Insertar el contenedor en `index.html`**

Entre el `</div>` que cierra el grid de KPIs (línea 166) y el comentario `<!-- Main Interactive Chart Card -->` (línea 168), insertar:

```html
        <!-- Aviso de serie truncada (oculto por defecto; lo maneja aviso.js) -->
        <div id="aviso-serie" class="hidden"></div>

```

- [ ] **Step 3: Conectar en `app.js`**

Al inicio de `public/javascripts/app.js`, agregar el import después de los existentes:

```js
import { renderAvisoSerie } from './modules/aviso.js';
```

Reemplazar la función `refreshData` completa por:

```js
  refreshData: async function() {
    try {
      const response = await fetch('/api/serie-historica');
      const payload = await response.json();
      const serie = payload && Array.isArray(payload.datos) ? payload.datos : null;

      if (serie && serie.length > 0) {
        // Update economicData with fresh data from API
        economicData.length = 0;
        economicData.push(...serie);
        // Re-render
        renderKPIs();
        renderTable();
        rebuildChart();
        renderAvisoSerie(payload.meta);
        // Revelar los valores en vivo con fade
        setKpisCargando(false);
      } else {
        // Sin datos: revelar el fallback y avisar que no se pudo consultar
        renderAvisoSerie({ motivo: 'api-caida', hasta: economicData.length > 0 ? economicData[economicData.length - 1].year : null });
        setKpisCargando(false);
      }
    } catch (error) {
      console.error('Error refreshing data from API:', error);
      // Error: revelar el fallback de datos.js y avisar
      renderAvisoSerie({ motivo: 'api-caida', hasta: economicData.length > 0 ? economicData[economicData.length - 1].year : null });
      setKpisCargando(false);
    }
  }
```

Y al final del archivo, junto a `window.EconomicData.formatMoney = formatMoney;`, agregar:

```js
window.EconomicData.renderAvisoSerie = renderAvisoSerie;
```

- [ ] **Step 4: Verificar en el navegador (caso API caída real)**

Con `npm start` corriendo, usar chrome-devtools MCP:
1. Navegar a http://localhost:3000
2. Evaluar:

```js
const el = document.getElementById('aviso-serie');
({
  visible: !el.classList.contains('hidden'),
  texto: el.textContent.trim(),
  filas: document.querySelectorAll('#tableBody tr').length
})
```

Expected: `visible: true`, `texto` contiene `"No se pudo consultar la API oficial"` y `"2024"`, `filas: 25`.

3. Verificar el caso oculto desde la consola:

```js
window.EconomicData.renderAvisoSerie({ motivo: 'ok', apiDisponible: true, hasta: 2024 });
document.getElementById('aviso-serie').classList.contains('hidden')
```

Expected: `true`.

4. Verificar el texto del otro motivo:

```js
window.EconomicData.renderAvisoSerie({ motivo: 'sin-datos-nuevos', apiDisponible: true, hasta: 2024 });
document.getElementById('aviso-serie').textContent.trim()
```

Expected: contiene `"todavía no publicó datos posteriores a 2024"`.

- [ ] **Step 5: Commit**

```bash
git add public/javascripts/modules/aviso.js public/index.html public/javascripts/app.js
git commit -m "feat: banner de aviso cuando la serie no se extiende"
```

---

### Task 3: Versión, backlog y PR

**Files:**
- Modify: `package.json:3` (version)
- Modify: `routes/api.js` (`FECHA_ACTUALIZACION_APP`)
- Modify: `docs/backlog.md` (entrada en Resueltos)

**Interfaces:**
- Consumes: nada.
- Produces: versión `2.3.0` y fecha `08/12/2026` visibles en `/api/version` y en el footer.

- [ ] **Step 1: Bump de versión**

En `package.json` cambiar `"version": "2.2.0"` por `"version": "2.3.0"`.
En `routes/api.js` cambiar `const FECHA_ACTUALIZACION_APP = '19/10/2026';` por `const FECHA_ACTUALIZACION_APP = '08/12/2026';`.

- [ ] **Step 2: Actualizar el backlog**

En `docs/backlog.md`, al inicio de la sección `## Resueltos (referencia rápida)`, agregar:

```markdown
- [x] **Aviso de serie truncada (08/12, PR pendiente)** — `/api/serie-historica` ahora devuelve `{ datos, meta }` con `hasta`, `apiDisponible` y `motivo` (`ok` / `api-caida` / `sin-datos-nuevos`). El frontend muestra un banner ámbar entre KPIs y gráfico cuando la API oficial no responde o no publicó años nuevos, en vez de truncar la serie en silencio (caso real: datos.gob.ar HTTP 521 el 08/12 dejaba la serie en 2024). Verificado con harness `scripts/verificar-meta-serie.mjs` (3 motivos) y browser MCP.
```

- [ ] **Step 3: Verificar `/api/version`**

Run (con `npm start`): `node -e "fetch('http://localhost:3000/api/version').then(r=>r.json()).then(console.log)"`
Expected: `{ version: '2.3.0', nombre: 'datita', fechaActualizacion: '08/12/2026' }`.

- [ ] **Step 4: Commit y PR**

```bash
git add package.json routes/api.js docs/backlog.md
git commit -m "chore: v2.3.0 (aviso de serie truncada)"
git push -u origin feat/aviso-serie-fallback
gh pr create --title "feat: aviso visible cuando la serie no se extiende" --body "## Qué

Cuando datos.gob.ar no responde o no publica años nuevos, el dashboard mostraba la serie truncada en 2024 sin avisar. Ahora `/api/serie-historica` devuelve `{ datos, meta }` con `hasta`, `apiDisponible` y `motivo`, y el frontend muestra un banner entre los KPIs y el gráfico.

## Motivos
- `api-caida`: no se pudo consultar la API oficial.
- `sin-datos-nuevos`: la API respondió pero no hay años nuevos utilizables.
- `ok`: sin banner.

## Verificación
- `node scripts/verificar-meta-serie.mjs` (3 escenarios con fetch stubeado).
- Browser MCP local: banner visible con la API caída + 25 filas; casos oculto y sin-datos-nuevos vía \`window.EconomicData.renderAvisoSerie\`.

## Notas
- Breaking change de `/api/serie-historica` (único consumidor conocido: el frontend del repo).
- v2.3.0."
```

Expected: PR creado; el deploy de Vercel queda READY en el hostname del PR/deployment.

---

## Verificación final (después del merge del dueño)

- `git checkout main && git pull`
- Smoke checks: `/` 200, `/api/version` 2.3.0, `/api/serie-historica` es objeto con `meta`.
- Con la API caída, el banner aparece en producción; cuando datos.gob.ar vuelva, `meta.motivo = 'ok'` y el banner desaparece.
- Borrar branch local/remoto y actualizar `docs/backlog.md` con el número de PR.
