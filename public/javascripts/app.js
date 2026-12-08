// Entrada de la app: carga módulos, conecta eventos y sandbox de datos
import { economicData, formatMoney, interpretarRespuestaSerie } from './modules/datos.js';
import { renderKPIs, setKpisCargando } from './modules/kpis.js';
import { renderTable, toggleOrdenAnio } from './modules/tabla.js';
import { initChart, rebuildChart, setMode, toggleLogScale } from './modules/grafico.js';
import { renderAvisoSerie } from './modules/aviso.js';

// Conecta todos los event listeners de la página
function setupEventListeners() {
  // Search Input Event
  document.getElementById('searchInput').addEventListener('input', (e) => {
    renderTable(e.target.value);
  });

  // Sort by year (toggle asc/desc on table header)
  document.getElementById('btnOrdenAnio').addEventListener('click', () => {
    toggleOrdenAnio();
  });

  // Log Scale Toggle Button
  const btnLogScale = document.getElementById('btnLogScale');
  btnLogScale.addEventListener('click', () => {
    const activado = toggleLogScale(); // null = no aplica en modo cobertura
    if (activado === null) return;

    btnLogScale.classList.toggle('bg-brand-blue', activado);
    btnLogScale.classList.toggle('text-white', activado);
    btnLogScale.classList.toggle('bg-slate-700/60', !activado);
  });

  // Mode Selector Buttons
  const btnModeValues = document.getElementById('btnModeValues');
  const btnModeCoverage = document.getElementById('btnModeCoverage');
  const chartTypeBadge = document.getElementById('chartTypeBadge');

  btnModeValues.addEventListener('click', () => {
    if (!setMode('values')) return;
    btnLogScale.style.display = 'flex';

    btnModeValues.className = 'px-3 py-1 rounded-md text-xs font-medium bg-brand-blue text-white shadow transition';
    btnModeCoverage.className = 'px-3 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-white transition';
    chartTypeBadge.textContent = 'Valores Nominales';
  });

  btnModeCoverage.addEventListener('click', () => {
    if (!setMode('coverage')) return;
    btnLogScale.style.display = 'none';

    btnModeCoverage.className = 'px-3 py-1 rounded-md text-xs font-medium bg-brand-blue text-white shadow transition';
    btnModeValues.className = 'px-3 py-1 rounded-md text-xs font-medium text-slate-400 hover:text-white transition';
    chartTypeBadge.textContent = 'Porcentaje de Cobertura';
  });
}

// Carga la versión de la app desde el backend y la muestra en el footer
async function cargarVersion() {
  try {
    const response = await fetch('/api/version');
    const info = await response.json();
    const el = document.getElementById('footer-version');
    if (el && info && info.version) {
      el.innerHTML = `<span class="font-semibold text-slate-500">v${info.version}</span> &bull; Actualizado: ${info.fechaActualizacion}`;
    }
  } catch (error) {
    console.error('Error cargando versión:', error);
  }
}

// Convierte '2026-10-15' en 'oct 2026' (usando la tabla de meses abreviados del backend)
function formatoMesAnio(fecha) {
  const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const [anio, mes] = fecha.split('-');
  return `${MESES_ES[parseInt(mes, 10) - 1]} ${anio}`;
}

// Muestra en el footer la fecha del último dato publicado por serie (fuente: /api/datos-economicos)
async function cargarUltimoDato() {
  try {
    const response = await fetch('/api/datos-economicos');
    const d = await response.json();
    const el = document.getElementById('footer-ultimo-dato');
    if (!el || !d) return;

    const partes = [];
    if (d.salarioMinimoFecha) partes.push(`SMVM ${formatoMesAnio(d.salarioMinimoFecha)}`);
    if (d.fechaDatoCbt) partes.push(`CBT ${formatoMesAnio(d.fechaDatoCbt)}`);
    if (d.fechaDatoJubilacion) partes.push(`haber mín. ${formatoMesAnio(d.fechaDatoJubilacion)}`);

    if (partes.length > 0) {
      el.textContent = `Último dato publicado: ${partes.join(' · ')}`;
    }
  } catch (error) {
    // Sin fechas visibles: la línea del footer queda vacía
    console.error('Error cargando último dato publicado:', error);
  }
}

// Inicializa la app cuando el DOM está listo
document.addEventListener('DOMContentLoaded', () => {
  renderKPIs();
  renderTable();
  initChart();
  setupEventListeners();
  // Carga datos reales del backend (serie histórica + años recientes del API oficial)
  EconomicData.refreshData();
  cargarVersion();
  cargarUltimoDato();
});

// Último año del fallback local (para el aviso cuando no hay respuesta utilizable)
function ultimoAnioLocal() {
  return economicData.length > 0 ? economicData[economicData.length - 1].year : null;
}

// Export for potential API data integration
const EconomicData = {
  economicData,
  refreshData: async function() {
    try {
      const response = await fetch('/api/serie-historica');
      const payload = await response.json();
      const { datos: serie, meta } = interpretarRespuestaSerie(payload);

      if (serie && serie.length > 0) {
        // Update economicData with fresh data from API
        economicData.length = 0;
        economicData.push(...serie);
        // Re-render
        renderKPIs();
        renderTable();
        rebuildChart();
        renderAvisoSerie(meta);
        // Revelar los valores en vivo con fade
        setKpisCargando(false);
      } else {
        // Sin datos: respetar el motivo que informó el backend; si no hay meta, fue una falla
        renderAvisoSerie(meta || { motivo: 'api-caida', hasta: ultimoAnioLocal() });
        setKpisCargando(false);
      }
    } catch (error) {
      console.error('Error refreshing data from API:', error);
      // Error: revelar el fallback de datos.js y avisar
      renderAvisoSerie({ motivo: 'api-caida', hasta: ultimoAnioLocal() });
      setKpisCargando(false);
    }
  }
};

window.EconomicData = EconomicData;
window.EconomicData.formatMoney = formatMoney;
window.EconomicData.renderAvisoSerie = renderAvisoSerie;
