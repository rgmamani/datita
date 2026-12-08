# Spec — Aviso visible cuando la serie no se extiende (fallback)

Fecha: 08/12/2026 · Feature branch: `feat/aviso-serie-fallback` · Basado en brainstorming (info de este archivo).

## Objetivo

Que el dashboard no muestre en silencio una serie truncada en 2024. Cuando la extensión con datos vivos de datos.gob.ar falla (API caída o sin datos nuevos), se muestra un aviso en el cuerpo de la página, con la causa diferenciada y el último año disponible.

Motivo: el 08/12/2026 la API oficial respondió HTTP 521 y `/api/serie-historica` devolvió 25 filas (2000–2024) sin ninguna señal visual; parecía que el proyecto "solo tenía datos hasta 2024".

## Decisiones (respuestas del usuario)

1. **Ubicación**: banner en el cuerpo, entre el grid de KPIs y la card del gráfico (visible al scrollear).
2. **Causas distinguidas**: API caída vs. API viva pero sin datos nuevos (textos distintos).
3. **Contrato del endpoint**: `/api/serie-historica` pasa a devolver `{ datos, meta }` (breaking, único consumidor conocido es el frontend de este repo).

## Backend (`routes/api.js`)

`construirSerieExtendida()` devuelve `{ datos, meta }`:

- `datos`: base curada (con `cobertura`) + años > 2024 con datos vivos, igual que hoy.
- `meta`:
  - `hasta`: último año presente en `datos` (number).
  - `apiDisponible`: `true` si SMVM y CBT respondieron; `false` si alguna falló.
  - `motivo`: `'ok'` | `'api-caida'` | `'sin-datos-nuevos'`.
    - `'ok'`: se agregó al menos un año nuevo.
    - `'api-caida'`: falló el fetch de SMVM o CBT (timeout, HTTP no-ok, red).
    - `'sin-datos-nuevos'`: ambas respondieron pero no hubo años nuevos utilizables (p. ej. falta CBT para el año).
- La jubilación sigue siendo tolerante a fallos y **no** condiciona el aviso.
- `/api/serie-historica` devuelve el objeto; el caché de 1 h guarda `{ datos, meta }` completo.
- `/api/datos-economicos`: sin cambios.

## Frontend

- Nuevo módulo `public/javascripts/modules/aviso.js` con `renderAvisoSerie(meta)`:
  - `motivo === 'ok'` → oculta el contenedor.
  - `'api-caida'` → banner ámbar con icono de alerta: "No se pudo consultar la API oficial (datos.gob.ar). Mostrando datos hasta **<hasta>**; se reintenta automáticamente."
  - `'sin-datos-nuevos'` → banner ámbar suave: "La fuente oficial todavía no publicó datos posteriores a **<hasta>**."
- Contenedor `<div id="aviso-serie" class="hidden">` en `public/index.html`, entre el grid de KPIs y la card del gráfico.
- `app.js` → `refreshData`:
  - Lee `data.datos` cuando la respuesta es objeto; en el `catch` o respuesta vacía muestra `api-caida` con `hasta` = último año del fallback.
  - Sin botón de reintento (YAGNI): el TTL de 1 h y la próxima visita reintentan solos.

## Fuera de alcance

- Botón de reintento manual / polling.
- Cambios a `/api/datos-economicos`.
- Advertencias por antigüedad de datos cuando la extensión sí funciona (p. ej. último dato de hace N meses).

## Riesgos / invariantes

- El fallback estático `datos.js` (2000–2024) sigue siendo espejo del JSON y no cambia.
- Si `/api/serie-historica` falla por completo, el banner debe aparecer igual (no depender de la respuesta).
- No agregar secretos ni dependencias nuevas; sigue siendo 100 % público.

## Versión

Bump a `2.3.0` y `FECHA_ACTUALIZACION_APP` a `08/12/2026` (regla de AGENTS.md).

## Verificación

- Local con la API caída: `/api/serie-historica` → objeto, `meta.motivo = 'api-caida'`, `hasta = 2024`, banner visible.
- Harness Node que stubea `fetch` (solo llamadas a `apis.datos.gob.ar`) para cubrir los 3 motivos: caída, sin datos nuevos, ok.
- Browser headless (`--dump-dom`) local: el banner aparece en el caso caída y las 25 filas siguen renderizando.
