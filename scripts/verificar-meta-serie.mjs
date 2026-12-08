// scripts/verificar-meta-serie.mjs
// Verifica /api/serie-historica con fetch stubeado: motivos del meta, tolerancia
// a fallos por serie y contenido de la última fila.
// Uso: node scripts/verificar-meta-serie.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const realFetch = globalThis.fetch;
// Raíz del repo derivada del propio script (no depende del cwd)
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

// Respuesta completa de 2025 (SMVM + CBT + jubilación)
const conDatos2025 = (url) => {
  if (url.includes('57.1_SMVMM')) return respuestaJson([['2025-12-01', 350000]]);
  if (url.includes('150.1_LA_POBREZA')) return respuestaJson([['2025-12-01', 1300000]]);
  if (url.includes('58.1_MP_0_M_13')) return respuestaJson([['2025-12-01', 320000]]);
  return respuestaJson([]);
};

const escenarios = [
  {
    nombre: 'api-caida',
    stub: () => Promise.reject(new Error('HTTP 521')),
    esperado: { motivo: 'api-caida', apiDisponible: false, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'api-caida-solo-smvm',
    // Fallo asimétrico: CBT responde vacío pero SMVM rechaza => API caída
    stub: (url) => {
      if (url.includes('57.1_SMVMM')) return Promise.reject(new Error('HTTP 521'));
      return respuestaJson([]);
    },
    esperado: { motivo: 'api-caida', apiDisponible: false, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'sin-datos-nuevos',
    stub: () => respuestaJson([]),
    esperado: { motivo: 'sin-datos-nuevos', apiDisponible: true, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'sin-datos-nuevos-por-cbt-faltante',
    // SMVM trae 2025 pero CBT no: la fila no se puede armar => sin datos nuevos
    stub: (url) => {
      if (url.includes('57.1_SMVMM')) return respuestaJson([['2025-12-01', 350000]]);
      return respuestaJson([]);
    },
    esperado: { motivo: 'sin-datos-nuevos', apiDisponible: true, hasta: 2024, filas: 25 },
  },
  {
    nombre: 'ok-con-jubilacion',
    stub: conDatos2025,
    esperado: {
      motivo: 'ok',
      apiDisponible: true,
      hasta: 2025,
      filas: 26,
      ultima: { year: 2025, smvm: 350000, cbt: 1300000, cobertura: 26.9, jubilacion: 320000 },
    },
  },
  {
    nombre: 'ok-sin-jubilacion',
    // Jubilación caída no condiciona apiDisponible ni el motivo: la fila sale sin haber
    stub: (url) => {
      if (url.includes('58.1_MP_0_M_13')) return Promise.reject(new Error('HTTP 502'));
      return conDatos2025(url);
    },
    esperado: {
      motivo: 'ok',
      apiDisponible: true,
      hasta: 2025,
      filas: 26,
      ultima: { year: 2025, smvm: 350000, cbt: 1300000, cobertura: 26.9, sinJubilacion: true },
    },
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
    const datos = Array.isArray(body.datos) ? body.datos : null;
    const filas = datos ? datos.length : -1;
    const errores = [];
    if (meta.motivo !== escenario.esperado.motivo) errores.push(`motivo=${meta.motivo}`);
    if (meta.apiDisponible !== escenario.esperado.apiDisponible) errores.push(`apiDisponible=${meta.apiDisponible}`);
    if (meta.hasta !== escenario.esperado.hasta) errores.push(`hasta=${meta.hasta}`);
    if (filas !== escenario.esperado.filas) errores.push(`filas=${filas}`);

    if (datos && datos.length > 0) {
      // 'hasta' debe ser el último año de los datos, no una posición del array
      const maxAnio = Math.max(...datos.map((d) => d.year));
      if (meta.hasta !== maxAnio) errores.push(`hasta!=max(year)=${maxAnio}`);
    }

    const esperadoUltima = escenario.esperado.ultima;
    if (esperadoUltima) {
      const ultima = datos && datos.length > 0 ? datos[datos.length - 1] : null;
      if (!ultima) {
        errores.push('sin ultima fila');
      } else {
        for (const campo of ['year', 'smvm', 'cbt', 'cobertura']) {
          if (campo in esperadoUltima && ultima[campo] !== esperadoUltima[campo]) {
            errores.push(`ultima.${campo}=${ultima[campo]}`);
          }
        }
        if (esperadoUltima.jubilacion !== undefined && ultima.jubilacion !== esperadoUltima.jubilacion) {
          errores.push(`ultima.jubilacion=${ultima.jubilacion}`);
        }
        if (esperadoUltima.sinJubilacion && 'jubilacion' in ultima) {
          errores.push(`ultima.jubilacion no deberia existir (${ultima.jubilacion})`);
        }
        if (typeof ultima.note !== 'string' || ultima.note.length === 0) {
          errores.push('ultima.note vacia');
        }
      }
    }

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
