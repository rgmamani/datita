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
