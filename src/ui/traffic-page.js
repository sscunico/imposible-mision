// La página Tráfico (trafico.html), sólo para el administrador: quiénes están ahora, dónde (un mapa), cuánta gente
// hubo al mismo tiempo a lo largo de un día, quiénes entraron con Google y la historia por día. Los datos los da el
// servidor (/api/trafico, tools/trafico/) sólo a la cuenta del administrador; esta página no guarda nada. Se actualiza
// cada 15 segundos. El mapa es Leaflet (unpkg.com) con los mapas de OpenStreetMap (sin clave), oscurecidos con un filtro.
// Todo lo que viene de las cuentas (nombres, fotos, lugares) se pone como texto, nunca como HTML.

import { Account } from './account.js';
import { createAccountView, avatarHtml } from './account-view.js';
import { h, dayChart, columnsChart, tableView, hhmm } from './traffic-charts.js';

const $ = id => document.getElementById(id);
const cssVar = name => getComputedStyle(document.body).getPropertyValue(name).trim();
const colors = () => ({ s1: cssVar('--tr-s1') || '#338ced', s2: cssVar('--tr-s2') || '#e76624', ctx: cssVar('--tr-context') || '#9c9c9c', surface: cssVar('--tr-surface') || '#121828' });
const REFRESH = 15000;

const state = { dia: null, periodo: '30', data: null, loading: false, map: null, layers: null, fitted: false, denied: false };

// ---- formatos ----
const fmtN = n => (n || 0).toLocaleString('es-AR');
const dur = sec => {
  const s = Math.round(sec || 0);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')} min` : ''}`;
};
const WEEK = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fecha = (dia, short = false) => {
  const [y, m, d] = dia.split('-').map(Number);
  return short ? `${d}/${m}` : `${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d}/${m}/${y}`;
};
const zona = () => state.data?.zona;
// (las horas, de 0 a 23 y en la zona del tráfico, como el resto de la página)
const hora = t => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zona() });
const cuando = t => new Date(t).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zona() });
const minutoAhora = d => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: d.zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(d.ahora));
  const g = k => Number(p.find(x => x.type === k)?.value || 0);
  return g('hour') * 60 + g('minute') + 1;
};
const lugarBase = l => {
  if (!l) return 'Sin ubicación';
  return [l.ciudad, l.region && l.region !== l.ciudad ? l.region : null, l.pais && l.pais !== l.ciudad ? l.pais : null].filter(Boolean).join(', ');
};
const lugarTxt = l => lugarBase(l) + (l && l.fuente === 'zona' ? ' (por la zona horaria)' : '');
// En las tablas: el lugar y, si salió de la zona horaria (no de la IP), eso abajo y más chico.
const lugarCell = l => h('span', { class: 'tr-place' }, lugarBase(l),
  l && l.fuente === 'zona' ? h('span', { class: 'tr-place-how', text: 'por la zona horaria' }) : null);
const addDays = (dia, n) => { const [y, m, d] = dia.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

// La persona: su foto y su nombre (de Google), o "Sin cuenta".
function personCell(p) {
  const el = h('span', { class: 'tr-person' });
  if (p && p.nombre) {
    el.innerHTML = avatarHtml({ name: p.nombre, first: p.nombre, picture: p.foto });   // (avatarHtml escapa todo)
    el.append(h('span', { class: 'tr-person-name', text: p.nombre }));
  } else {
    el.append(h('span', { class: 'tr-anon', 'aria-hidden': 'true' }), h('span', { class: 'tr-person-anon' },
      h('span', { class: 'text-secondary', text: 'Sin cuenta' }), p && p.ip ? h('span', { class: 'tr-ip', text: p.ip }) : null));
  }
  return el;
}

function tile(label, value, sub = null, hero = false) {
  return h('div', { class: `tr-tile${hero ? ' tr-hero' : ''}` },
    h('div', { class: 'tr-tile-label', text: label }),
    h('div', { class: 'tr-tile-value', text: value }),
    sub ? h('div', { class: 'tr-tile-sub', text: sub }) : null);
}

function table(caption, head, rows, empty) {
  if (!rows.length) return h('p', { class: 'tr-empty', text: empty });
  return h('div', { class: 'table-responsive' }, h('table', { class: 'table table-sm table-dark tr-table align-middle mb-0', 'aria-label': caption },
    h('thead', {}, h('tr', {}, head.map(c => h('th', { scope: 'col', text: c })))),
    h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
}

// ---- ahora ----
function renderAhora(v) {
  $('tr-ahora-kpis').replaceChildren(
    tile('Jugando ahora', fmtN(v.jugando), `de ${fmtN(v.enLaPagina)} en la página`, true),
    tile('En la página', fmtN(v.enLaPagina)),
    tile('Con cuenta de Google', fmtN(v.conCuenta)),
    tile('En el celular', fmtN(v.celular)),
    tile('Lugares', fmtN(v.lugares.length)));
  const estado = s => (s.jugando ? 'Jugando' : s.visible ? 'En la página' : 'En otra pestaña');
  $('tr-ahora-tabla').replaceChildren(table('Quiénes están ahora', ['Persona', 'Lugar', 'Estado', 'Desde hace', 'Dispositivo', 'Idioma'],
    v.sesiones.map(s => [personCell(s), lugarCell(s.lugar), h('span', { class: `tr-state${s.jugando ? ' is-on' : ''}`, text: estado(s) }),
      dur(s.segundos), s.celular ? 'Celular' : 'Computadora', s.idioma || '—']),
    'Ahora no hay nadie en la página.'));
}

// ---- el mapa ----
function renderMapa(d) {
  const box = $('tr-mapa'), c = colors();
  // Ahora y alguna vez, por lugar.
  const byKey = new Map();
  for (const l of d.historia.lugares) byKey.set(l.clave, { ...l, ahora: 0, nombres: [] });
  for (const s of d.vivo.sesiones) {
    if (!s.lugar) continue;
    const e = byKey.get(s.lugar.clave) || { ...s.lugar, visitantes: 0, ahora: 0, nombres: [] };
    e.ahora++;
    if (s.nombre) e.nombres.push(s.nombre);
    byKey.set(s.lugar.clave, e);
  }
  const places = [...byKey.values()].sort((a, b) => b.ahora - a.ahora || b.visitantes - a.visitantes);
  if (!window.L) {
    box.replaceChildren(h('p', { class: 'tr-empty', text: 'No se pudo cargar el mapa (Leaflet, de unpkg.com). Los lugares están en la tabla de abajo.' }));
  } else {
    const L = window.L;
    if (!state.map) {
      // La rueda del mouse acerca el mapa sólo después de hacer clic en él (si no, no deja bajar la página).
      state.map = L.map(box, { worldCopyJump: true, minZoom: 1, maxZoom: 12, scrollWheelZoom: false }).setView([-20, -40], 2);
      state.map.on('click focus', () => state.map.scrollWheelZoom.enable());
      state.map.on('mouseout blur', () => state.map.scrollWheelZoom.disable());
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, className: 'tr-tiles',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(state.map);
      state.layers = { antes: L.layerGroup().addTo(state.map), ahora: L.layerGroup().addTo(state.map) };
      new ResizeObserver(() => state.map.invalidateSize()).observe(box);
    }
    state.layers.antes.clearLayers();
    state.layers.ahora.clearLayers();
    const r = n => Math.min(22, 4 + 3 * Math.sqrt(n));
    for (const p of [...places].reverse()) {
      const live = p.ahora > 0;
      const m = L.circleMarker([p.lat, p.lon], { radius: r(live ? p.ahora : p.visitantes), color: c.surface, weight: 2, fillColor: live ? c.s1 : c.ctx, fillOpacity: live ? 0.95 : 0.7 });
      const tip = h('div', { class: 'tr-map-tip' }, h('strong', { text: lugarTxt(p) }),
        h('div', { text: `${live ? `Ahora: ${fmtN(p.ahora)} · ` : ''}Alguna vez: ${fmtN(p.visitantes)} ${p.visitantes === 1 ? 'navegador' : 'navegadores'}` }),
        p.nombres.length ? h('div', { text: p.nombres.join(', ') }) : null);
      m.bindTooltip(tip, { direction: 'top', offset: [0, -4] });
      (live ? state.layers.ahora : state.layers.antes).addLayer(m);
    }
    if (!state.fitted && places.length) {
      state.fitted = true;
      state.map.fitBounds(L.latLngBounds(places.map(p => [p.lat, p.lon])).pad(0.3), { maxZoom: 5 });
    }
  }
  $('tr-mapa-tabla').replaceChildren(tableView('Lugares', ['Lugar', 'Ahora', 'Alguna vez (navegadores)', 'Cómo se ubicó'],
    places.map(p => [lugarBase(p), fmtN(p.ahora), fmtN(p.visitantes), p.fuente === 'ip' ? 'Por la IP' : 'Por la zona horaria'])));
}

// ---- un día ----
function renderDia(d, data) {
  const c = colors();
  $('tr-dia-titulo').textContent = `${fecha(d.dia)}${d.esHoy ? ' (hoy)' : ''}`;
  $('tr-dia-kpis').replaceChildren(
    tile('Visitantes', fmtN(d.visitantes), d.celular ? `${fmtN(d.celular)} en el celular` : null),
    tile('Con cuenta de Google', fmtN(d.conCuenta)),
    tile('Pico al mismo tiempo', fmtN(d.pico.n), d.pico.n ? `a las ${hhmm(d.pico.minuto)}` : null),
    tile('Sesiones', fmtN(d.sesiones)),
    tile('Tiempo en el sitio', dur(d.segundos)));
  dayChart($('tr-dia-grafico'), {
    serie: d.serie, until: d.esHoy ? minutoAhora(data) : 1440, title: `Personas al mismo tiempo, ${fecha(d.dia)}`,
    series: [{ name: 'En la página', color: c.s1, index: 1, area: true }, { name: 'Jugando', color: c.s2, index: 2 }],
  });
  $('tr-dia-usuarios').replaceChildren(table('Quiénes entraron con Google ese día', ['Persona', 'Lugar', 'Sesiones', 'Tiempo', 'Última vez'],
    d.usuarios.map(u => [personCell(u), lugarCell(u.lugar), fmtN(u.sesiones), dur(u.segundos), u.ultima ? cuando(u.ultima) : '—']),
    'Ese día nadie entró con Google.'));
  $('tr-dia-sincuenta').replaceChildren(table('Los que no entraron con Google ese día', ['IP', 'Lugar', 'Dispositivo', 'Sesiones', 'Tiempo', 'Última vez'],
    (d.sinCuenta || []).map(v => [h('span', { class: 'tr-ip-cell', text: v.ip || '—' }), lugarCell(v.lugar), v.celular ? 'Celular' : 'Computadora',
      fmtN(v.sesiones), dur(v.segundos), v.ultima ? cuando(v.ultima) : '—']),
    'Ese día no vino nadie sin cuenta.'));
  $('tr-dia-lugares').replaceChildren(table('De dónde vinieron ese día', ['Lugar', 'Navegadores'],
    d.lugares.slice(0, 12).map(l => [lugarCell(l), fmtN(l.visitantes)]), 'Sin lugares ese día.'));
}

// ---- el período ----
function renderPeriodo(data) {
  const c = colors(), key = state.periodo, p = data.periodos[key];
  const nombre = { 7: 'Los últimos 7 días', 30: 'Los últimos 30 días', 90: 'Los últimos 90 días', todo: 'Desde el principio' }[key];
  $('tr-periodo-titulo').textContent = `${nombre} (${fecha(p.desde, true)} al ${fecha(p.hasta, true)})`;
  $('tr-periodo-kpis').replaceChildren(
    tile('Visitantes', fmtN(p.visitantes), 'navegadores distintos'),
    tile('Con cuenta de Google', fmtN(p.conCuenta)),
    tile('Días con visitas', fmtN(p.dias)),
    tile('Sesiones', fmtN(p.sesiones)),
    tile('Tiempo en el sitio', dur(p.segundos)),
    tile('Pico al mismo tiempo', fmtN(p.pico?.n || 0), p.pico ? `${fecha(p.pico.dia, true)} a las ${hhmm(p.pico.minuto ?? 0)}` : null));
  const byDay = new Map(data.dias.map(x => [x.dia, x]));
  const days = [];
  for (let k = p.desde; k <= p.hasta && days.length < 4000; k = addDays(k, 1)) {
    const x = byDay.get(k) || { visitantes: 0, conCuenta: 0, sesiones: 0, segundos: 0, pico: 0, picoMinuto: null };
    days.push({ dia: k, conCuenta: x.conCuenta, sinCuenta: Math.max(0, x.visitantes - x.conCuenta), visitantes: x.visitantes, pico: x.pico, picoMinuto: x.picoMinuto, sesiones: x.sesiones, segundos: x.segundos });
  }
  const visBox = $('tr-periodo-visitantes'), picoBox = $('tr-periodo-pico');
  columnsChart(visBox, { days, title: 'Visitantes por día', dateLabel: fecha,
    stacks: [{ key: 'conCuenta', name: 'Con cuenta de Google', color: c.s2 }, { key: 'sinCuenta', name: 'Sin cuenta', color: c.s1 }] });
  visBox.appendChild(tableView('Visitantes por día', ['Día', 'Visitantes', 'Con cuenta', 'Sin cuenta', 'Sesiones', 'Tiempo en el sitio'],
    [...days].reverse().map(x => [fecha(x.dia), fmtN(x.visitantes), fmtN(x.conCuenta), fmtN(x.sinCuenta), fmtN(x.sesiones), dur(x.segundos)])));
  columnsChart(picoBox, { days, title: 'Pico al mismo tiempo, por día', dateLabel: fecha,
    stacks: [{ key: 'pico', name: 'al mismo tiempo', color: c.s1 }],
    extraRows: x => (x.pico ? [{ color: 'transparent', shape: 'none', name: 'la hora', value: hhmm(x.picoMinuto ?? 0) }] : []) });
  picoBox.appendChild(tableView('Pico al mismo tiempo, por día', ['Día', 'Pico', 'A las'],
    [...days].reverse().map(x => [fecha(x.dia), fmtN(x.pico), x.pico ? hhmm(x.picoMinuto ?? 0) : '—'])));
  const users = data.historia.usuarios.filter(u => key === 'todo' || u.ultimaDia >= p.desde);
  $('tr-periodo-usuarios').replaceChildren(table('Quiénes entraron con Google', ['Persona', 'Lugar', 'Primera vez', 'Última vez', 'Sesiones', 'Tiempo'],
    users.map(u => [personCell(u), lugarCell(u.lugar), cuando(u.primera), cuando(u.ultima), fmtN(u.sesiones), dur(u.segundos)]),
    'Nadie entró con Google en este período.'));
}

function renderFiltros(data) {
  const input = $('f-dia');
  input.min = data.primerDia;
  input.max = data.hoy;
  input.value = data.dia.dia;
  $('f-dia-ant').disabled = data.dia.dia <= data.primerDia;
  $('f-dia-sig').disabled = data.dia.dia >= data.hoy;
  for (const b of document.querySelectorAll('[data-periodo]')) b.setAttribute('aria-pressed', String(b.dataset.periodo === state.periodo));
  for (const b of document.querySelectorAll('[data-dia]')) {
    const want = b.dataset.dia === 'hoy' ? data.hoy : addDays(data.hoy, -1);
    b.setAttribute('aria-pressed', String(data.dia.dia === want));
  }
}

function render(data) {
  state.data = data;
  $('tr-aviso').classList.add('d-none');
  $('tr-contenido').classList.remove('d-none');
  renderAhora(data.vivo);
  renderMapa(data);
  renderFiltros(data);
  renderDia(data.dia, data);
  renderPeriodo(data);
  $('tr-estado').textContent = `Actualizado a las ${new Date(data.ahora).toLocaleTimeString('es-AR', { hourCycle: 'h23', timeZone: data.zona })}; se actualiza cada 15 segundos. Horas de ${data.zona.replace(/_/g, ' ')}.`;
}

function aviso(text, { hide = true } = {}) {
  const el = $('tr-aviso');
  el.textContent = text;
  el.classList.remove('d-none');
  if (hide) { $('tr-contenido').classList.add('d-none'); state.data = null; }
}

async function load() {
  if (state.loading) return;
  state.loading = true;
  document.body.classList.add('tr-cargando');
  try {
    const r = await fetch(`api/trafico${state.dia ? `?dia=${encodeURIComponent(state.dia)}` : ''}`, { cache: 'no-store', credentials: 'same-origin' });
    if (r.status === 404 || r.status === 401 || r.status === 403) aviso('Página no encontrada: la sesión del administrador se cerró. Volvé a entrar con Google desde el juego.');
    else if (!r.ok) aviso(`El servidor respondió ${r.status}; se vuelve a probar en un rato.`, { hide: !state.data });
    else render(await r.json());
  } catch {
    aviso(/^https?:$/.test(location.protocol) ? 'No se pudo conectar con el servidor; se vuelve a probar en un rato.' : 'Abrí la página desde el sitio o con npm start.', { hide: !state.data });
  } finally {
    state.loading = false;
    document.body.classList.remove('tr-cargando');
  }
}

// ---- los filtros (el día y el período, para todo lo de abajo) ----
$('f-dia').addEventListener('change', e => { if (e.target.value) { state.dia = e.target.value; load(); } });
$('f-dia-ant').addEventListener('click', () => { if (state.data) { state.dia = addDays(state.data.dia.dia, -1); load(); } });
$('f-dia-sig').addEventListener('click', () => { if (state.data) { state.dia = addDays(state.data.dia.dia, 1); load(); } });
for (const b of document.querySelectorAll('[data-dia]')) b.addEventListener('click', () => {
  if (!state.data) return;
  state.dia = b.dataset.dia === 'hoy' ? null : addDays(state.data.hoy, -1);
  load();
});
for (const b of document.querySelectorAll('[data-periodo]')) b.addEventListener('click', () => {
  state.periodo = b.dataset.periodo;
  if (state.data) { renderFiltros(state.data); renderPeriodo(state.data); }
});
// Los gráficos se vuelven a dibujar al cambiar el ancho.
let resizeTimer = 0, lastWidth = 0;
new ResizeObserver(entries => {
  const w = Math.round(entries[0].contentRect.width);
  if (w === lastWidth) return;
  lastWidth = w;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (state.data) { renderDia(state.data.dia, state.data); renderPeriodo(state.data); } }, 150);
}).observe($('tr-contenido'));

// La cuenta (el botón de Google arriba): al entrar o salir, se vuelve a pedir.
const account = new Account();
const view = createAccountView(account, { openSaves: () => { location.href = 'index.html'; } });
view.onChange = () => load();
account.init().catch(() => {});

load();
setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
