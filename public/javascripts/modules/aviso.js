// Aviso visible cuando la serie no se pudo extender con datos vivos.
// Motivos: 'api-caida' (no respondió datos.gob.ar) o 'sin-datos-nuevos' (respondió sin años nuevos).
// 'ok' (o meta ausente) oculta el banner.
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

  const anio = typeof meta.hasta === 'number' && Number.isFinite(meta.hasta) ? meta.hasta : '—';
  el.className = estilo.clases;
  el.innerHTML = `<i class="fa-solid ${estilo.icono} mt-0.5"></i><span>${estilo.texto(anio)}</span>`;
}
