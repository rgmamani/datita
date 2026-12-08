// scripts/verificar-aviso.mjs
// Verifica renderAvisoSerie con un DOM mínimo (sin navegador) y la
// interpretación de la respuesta de /api/serie-historica.
// Uso: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-aviso.mjs
// (el warning se debe a que el backend es CommonJS y los módulos del frontend son ESM)
import assert from 'node:assert/strict';

const elemento = { className: '', innerHTML: '' };
globalThis.document = {
  getElementById: (id) => (id === 'aviso-serie' ? elemento : null),
};

const { renderAvisoSerie } = await import('../public/javascripts/modules/aviso.js');
const { interpretarRespuestaSerie } = await import('../public/javascripts/modules/datos.js');

// 'ok' -> oculto y vacío
renderAvisoSerie({ motivo: 'ok', apiDisponible: true, hasta: 2024 });
assert.ok(elemento.className.includes('hidden'), 'ok debe ocultar el banner');
assert.equal(elemento.innerHTML, '');

// 'api-caida' -> visible, texto y color ámbar
renderAvisoSerie({ motivo: 'api-caida', apiDisponible: false, hasta: 2024 });
assert.ok(!elemento.className.includes('hidden'), 'api-caida debe mostrarse');
assert.match(elemento.innerHTML, /No se pudo consultar la API oficial/);
assert.match(elemento.innerHTML, /2024/);
assert.match(elemento.className, /amber/);

// 'sin-datos-nuevos' -> visible con el texto de fuente sin publicar
renderAvisoSerie({ motivo: 'sin-datos-nuevos', apiDisponible: true, hasta: 2024 });
assert.ok(!elemento.className.includes('hidden'));
assert.match(elemento.innerHTML, /todavía no publicó datos posteriores a/);
assert.match(elemento.innerHTML, /2024/);

// null -> oculto
renderAvisoSerie(null);
assert.ok(elemento.className.includes('hidden'), 'sin meta debe ocultar el banner');

// motivo desconocido -> oculto (no rompe)
renderAvisoSerie({ motivo: 'otro', apiDisponible: true, hasta: 2024 });
assert.ok(elemento.className.includes('hidden'), 'motivo desconocido debe ocultar el banner');

// hasta no numérico -> '—' sin romper
renderAvisoSerie({ motivo: 'api-caida', hasta: null });
assert.match(elemento.innerHTML, /—/);

// --- interpretarRespuestaSerie ---

// Contrato nuevo
const nuevo = interpretarRespuestaSerie({
  datos: [{ year: 2024 }],
  meta: { motivo: 'ok', apiDisponible: true, hasta: 2024 },
});
assert.equal(nuevo.datos.length, 1);
assert.equal(nuevo.meta.motivo, 'ok');

// Contrato viejo (array): se usa igual, sin meta
const viejo = interpretarRespuestaSerie([{ year: 2024 }]);
assert.equal(viejo.datos.length, 1);
assert.equal(viejo.meta, null);

// datos vacíos con meta: el meta se preserva (no se fuerza api-caida)
const vacio = interpretarRespuestaSerie({ datos: [], meta: { motivo: 'sin-datos-nuevos', hasta: 2024 } });
assert.deepEqual(vacio.datos, []);
assert.equal(vacio.meta.motivo, 'sin-datos-nuevos');

// Respuestas inválidas
assert.deepEqual(interpretarRespuestaSerie(null), { datos: null, meta: null });
assert.deepEqual(interpretarRespuestaSerie({}), { datos: null, meta: null });
assert.deepEqual(interpretarRespuestaSerie('texto'), { datos: null, meta: null });

console.log('OK aviso: 8 casos de banner + 6 de respuesta');
