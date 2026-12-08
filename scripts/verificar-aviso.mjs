// scripts/verificar-aviso.mjs
// Verifica renderAvisoSerie con un DOM mínimo (sin navegador).
// Uso: node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-aviso.mjs
// (el warning se debe a que el backend es CommonJS y los módulos del frontend son ESM)
import assert from 'node:assert/strict';

const elemento = { className: '', innerHTML: '' };
globalThis.document = {
  getElementById: (id) => (id === 'aviso-serie' ? elemento : null),
};

const { renderAvisoSerie } = await import('../public/javascripts/modules/aviso.js');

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

// hasta no numérico -> '—' sin romper
renderAvisoSerie({ motivo: 'api-caida', hasta: null });
assert.match(elemento.innerHTML, /—/);

console.log('OK aviso: 5 casos');
