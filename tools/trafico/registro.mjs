// Lo que anota el servidor para la página Tráfico (tools/trafico/index.mjs): las visitas abiertas ahora, cuánta gente
// hubo al mismo tiempo minuto a minuto, quiénes vinieron cada día y, para la historia, cada navegador (un número al
// azar) con su última IP (la ve el administrador, para los que no entraron con Google) y cada cuenta de Google que
// entró (el nombre y la foto). Los días van con la hora de
// la zona del tráfico (TRAFICO_ZONA; si no, la de Argentina). Una visita sin noticias en 90 segundos terminó (los
// navegadores espacian los avisos de las pestañas de fondo hasta un minuto).
//
// En archivos JSON en la carpeta del tráfico, que queda fuera de la del juego (el servidor de archivos no la muestra):
// dias/AAAA-MM-DD.json, resumen.json (un renglón por día), visitantes.json, usuarios.json, lugares.json y vivas.json
// (las visitas abiertas, para seguirlas si el servidor se reinicia). Se guarda una vez por minuto. Es para una sola
// copia del servidor andando.

import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const VIVO_MS = 90000;
const MAX_VIVAS = 5000;
const MAX_HORAS = 12;
const ID = /^[A-Za-z0-9-]{8,64}$/;
const ZONA_RE = /^[A-Za-z0-9_+-]+(\/[A-Za-z0-9_+-]+){0,3}$/;
const DIA_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;

const texto = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '');
const foto = s => (typeof s === 'string' && /^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 500 ? s : null);

export function createRegistro({ dir, zona = 'America/Argentina/Buenos_Aires', now = () => Date.now(), ubicar = async () => ({ lugar: null }), vivoMs = VIVO_MS } = {}) {
  mkdirSync(join(dir, 'dias'), { recursive: true });
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const enZona = t => {
    const p = {};
    for (const x of fmt.formatToParts(new Date(t))) p[x.type] = x.value;
    return { dia: `${p.year}-${p.month}-${p.day}`, minuto: Number(p.hour) * 60 + Number(p.minute) };
  };
  const leer = (name, def) => { try { return JSON.parse(readFileSync(join(dir, name), 'utf8')); } catch { return def; } };
  const escribir = (name, data) => { const f = join(dir, name); writeFileSync(`${f}.tmp`, JSON.stringify(data)); renameSync(`${f}.tmp`, f); };

  const visitantes = leer('visitantes.json', {});   // id del navegador → { primera, ultima, sesiones, segundos, lugar, sub, ip }
  const usuarios = leer('usuarios.json', {});       // cuenta de Google → { nombre, foto, primera, ultima, sesiones, segundos, lugar }
  const lugares = leer('lugares.json', {});         // clave → { ciudad, region, pais, cc, lat, lon, fuente }
  const resumen = leer('resumen.json', {});         // día → { visitantes, conCuenta, sesiones, segundos, pico, picoMinuto }
  const dias = new Map();                           // (en memoria: hoy, ayer y los de las visitas abiertas)
  const vivas = new Map();
  for (const s of leer('vivas.json', [])) if (s && ID.test(s.sesion)) vivas.set(s.sesion, { ...s, ubicando: false, reintento: 0 });
  const sucios = new Set();
  const pendientes = new Set();

  const vacio = key => ({ dia: key, serie: {}, pico: { n: 0, minuto: null }, visitantes: {}, usuarios: {}, sesiones: 0, segundos: 0 });
  function dia(key) {
    let d = dias.get(key);
    if (!d) { d = leer(join('dias', `${key}.json`), null) || vacio(key); dias.set(key, d); }
    return d;
  }
  const resumir = d => ({ visitantes: Object.keys(d.visitantes).length, conCuenta: Object.keys(d.usuarios).length, sesiones: d.sesiones,
    segundos: Math.round(d.segundos), pico: d.pico.n, picoMinuto: d.pico.minuto });
  const activas = t => [...vivas.values()].filter(s => t - s.ultimo <= vivoMs);
  const segundos = s => Math.max(0, Math.round((s.ultimo - s.desde) / 1000));

  // Quién vino hoy (y de dónde): el navegador, el día y la cuenta.
  function anotar(s, t) {
    const key = enZona(t).dia, d = dia(key);
    const v = visitantes[s.visitante] ??= { primera: t, ultima: t, sesiones: 0, segundos: 0, lugar: null, sub: null };
    v.ultima = Math.max(v.ultima, t);
    if (s.sub) v.sub = s.sub;
    if (s.lugar) v.lugar = s.lugar;
    if (s.ip) v.ip = s.ip;
    const dv = d.visitantes[s.visitante] ??= { lugar: null, sub: null, celular: false };
    if (s.sub) dv.sub = s.sub;
    if (s.lugar) dv.lugar = s.lugar;
    if (s.celular) dv.celular = true;
    if (s.ip) dv.ip = s.ip;
    dv.ultima = t;
    if (s.sub) {
      d.usuarios[s.sub] ??= { sesiones: 0, segundos: 0 };
      const u = usuarios[s.sub];
      if (u) { u.ultima = Math.max(u.ultima, t); if (s.lugar) u.lugar = s.lugar; }
      sucios.add('usuarios');
    }
    sucios.add('visitantes');
    sucios.add(`dia:${key}`);
  }

  // Cuánta gente hay al mismo tiempo, en el minuto de ahora (el máximo del minuto) y el pico del día.
  function muestra(t) {
    const vs = activas(t);
    if (!vs.length) return;
    const n = vs.length, j = vs.filter(s => s.jugando && s.visible).length;
    const { dia: key, minuto } = enZona(t), d = dia(key);
    const prev = d.serie[minuto] || [0, 0];
    d.serie[minuto] = [Math.max(prev[0], n), Math.max(prev[1], j)];
    if (n > d.pico.n) d.pico = { n, minuto };
    sucios.add(`dia:${key}`);
  }

  function ubicarSesion(s, ip) {
    const t = now();
    if (s.ubicando || s.ubicada || t < s.reintento) return;
    s.ubicando = true;
    const p = Promise.resolve().then(() => ubicar({ ip, zona: s.zona })).then(r => {
      if (r && r.lugar) {
        const { clave, ...datos } = r.lugar;
        lugares[clave] = datos;
        sucios.add('lugares');
        s.lugar = clave;
        if (vivas.get(s.sesion) === s) anotar(s, now());
        else if (visitantes[s.visitante]) visitantes[s.visitante].lugar = clave;
      }
      s.ubicada = !(r && r.reintentar);
      s.reintento = now() + 120000;
    }).catch(() => { s.reintento = now() + 120000; }).finally(() => { s.ubicando = false; pendientes.delete(p); });
    pendientes.add(p);
  }

  function cerrar(s) {
    vivas.delete(s.sesion);
    const seg = segundos(s);
    const key = enZona(s.desde).dia, d = dia(key);
    d.sesiones++;
    d.segundos += seg;
    const dv = d.visitantes[s.visitante];
    if (dv) { dv.sesiones = (dv.sesiones || 0) + 1; dv.segundos = (dv.segundos || 0) + seg; }
    sucios.add(`dia:${key}`);
    const v = visitantes[s.visitante];
    if (v) { v.sesiones++; v.segundos += seg; sucios.add('visitantes'); }
    if (s.sub) {
      const du = d.usuarios[s.sub] ??= { sesiones: 0, segundos: 0 };
      du.sesiones++;
      du.segundos += seg;
      const u = usuarios[s.sub];
      if (u) { u.sesiones++; u.segundos += seg; }
      sucios.add('usuarios');
    }
  }

  // El aviso de la página (src/ui/presence.js): sub, si entró con Google (la cookie del servidor); ip, para ubicarla.
  function ping(p = {}, { sub = null, ip = null } = {}) {
    const t = now();
    if (!ID.test(String(p.sesion || '')) || !ID.test(String(p.visitante || ''))) return false;
    let s = vivas.get(p.sesion);
    if (s && s.visitante !== p.visitante) return false;
    if (p.fin) { if (s) { s.ultimo = t; cerrar(s); } return true; }
    if (!s) {
      if (vivas.size >= MAX_VIVAS) return false;
      const abierta = Math.min(Math.max(Number(p.abierta) || 0, 0), MAX_HORAS * 3600);
      s = { sesion: p.sesion, visitante: p.visitante, desde: t - abierta * 1000, ultimo: t, sub: null, lugar: null, ubicada: false, ubicando: false, reintento: 0 };
      vivas.set(s.sesion, s);
    }
    s.ultimo = t;
    s.jugando = !!p.jugando;
    s.visible = p.visible !== false;
    s.celular = !!p.celular;
    s.idioma = texto(p.idioma, 35) || null;
    s.zona = typeof p.zona === 'string' && p.zona.length <= 64 && ZONA_RE.test(p.zona) ? p.zona : null;
    if (sub) s.sub = sub;
    if (ip) s.ip = ip;
    anotar(s, t);
    muestra(t);
    ubicarSesion(s, ip);
    return true;
  }

  // Entró con Google (la cuenta ya verificada): el nombre y la foto, para la lista de quiénes entraron.
  function entrar({ sub, nombre, foto: f }) {
    const t = now(), prev = usuarios[sub];
    usuarios[sub] = { nombre: texto(nombre, 80) || 'Sin nombre', foto: foto(f), primera: prev?.primera ?? t, ultima: t,
      sesiones: prev?.sesiones ?? 0, segundos: prev?.segundos ?? 0, lugar: prev?.lugar ?? null };
    sucios.add('usuarios');
  }

  function guardar() {
    let res = false;
    for (const k of sucios) {
      if (!k.startsWith('dia:')) continue;
      const key = k.slice(4), d = dias.get(key);
      if (!d) continue;
      escribir(join('dias', `${key}.json`), d);
      resumen[key] = resumir(d);
      res = true;
    }
    if (sucios.has('visitantes')) escribir('visitantes.json', visitantes);
    if (sucios.has('usuarios')) escribir('usuarios.json', usuarios);
    if (sucios.has('lugares')) escribir('lugares.json', lugares);
    if (res) escribir('resumen.json', resumen);
    escribir('vivas.json', [...vivas.values()].map(({ ubicando, reintento, ...s }) => s));
    sucios.clear();
    const t = now(), keep = new Set([enZona(t).dia, enZona(t - DAY).dia]);
    for (const s of vivas.values()) keep.add(enZona(s.desde).dia);
    for (const key of [...dias.keys()]) if (!keep.has(key)) dias.delete(key);
  }

  // Una vez por minuto: terminan las visitas sin noticias, se anota el minuto y se guarda.
  function tick() {
    const t = now();
    for (const s of [...vivas.values()]) if (t - s.ultimo > vivoMs) cerrar(s);
    muestra(t);
    guardar();
  }

  // Lo que ve el administrador: ahora, el día pedido (AAAA-MM-DD; si no, hoy) y la historia.
  function informe({ dia: pedido } = {}) {
    const t = now(), hoy = enZona(t).dia;
    const key = DIA_RE.test(String(pedido || '')) && pedido <= hoy ? pedido : hoy;
    const d = dias.get(key) || leer(join('dias', `${key}.json`), null) || vacio(key);
    const lugar = k => (k && lugares[k] ? { clave: k, ...lugares[k] } : null);
    const persona = sub => { const u = sub && usuarios[sub]; return u ? { nombre: u.nombre, foto: u.foto } : { nombre: null, foto: null }; };
    const ahora = activas(t).sort((a, b) => a.desde - b.desde);
    const lugaresDe = list => {
      const m = new Map();
      for (const k of list) if (k && lugares[k]) m.set(k, (m.get(k) || 0) + 1);
      return [...m].map(([k, n]) => ({ ...lugar(k), visitantes: n })).sort((a, b) => b.visitantes - a.visitantes);
    };

    const vivo = {
      sesiones: ahora.map(s => ({ ...persona(s.sub), conCuenta: !!s.sub, lugar: lugar(s.lugar), desde: s.desde, segundos: segundos(s),
        jugando: !!(s.jugando && s.visible), visible: s.visible !== false, celular: !!s.celular, idioma: s.idioma || null,
        ip: s.sub ? null : s.ip || null })),
      enLaPagina: ahora.length,
      jugando: ahora.filter(s => s.jugando && s.visible).length,
      conCuenta: ahora.filter(s => s.sub).length,
      celular: ahora.filter(s => s.celular).length,
    };
    vivo.lugares = lugaresDe(ahora.map(s => s.lugar));

    // El día (con las visitas que siguen abiertas, si empezaron ese día).
    const abiertas = ahora.filter(s => enZona(s.desde).dia === key);
    const porCuenta = new Map(Object.entries(d.usuarios).map(([sub, x]) => [sub, { ...x }]));
    for (const s of abiertas) {
      if (!s.sub) continue;
      const x = porCuenta.get(s.sub) || { sesiones: 0, segundos: 0 };
      x.sesiones++;
      x.segundos += segundos(s);
      porCuenta.set(s.sub, x);
    }
    const ultimaDe = sub => usuarios[sub]?.ultima ?? null;
    const diaInfo = {
      dia: key, esHoy: key === hoy,
      serie: Object.entries(d.serie).map(([m, [n, j]]) => [Number(m), n, j]).sort((a, b) => a[0] - b[0]),
      pico: d.pico,
      visitantes: Object.keys(d.visitantes).length,
      conCuenta: porCuenta.size,
      celular: Object.values(d.visitantes).filter(v => v.celular).length,
      sesiones: d.sesiones + abiertas.length,
      segundos: Math.round(d.segundos + abiertas.reduce((a, s) => a + segundos(s), 0)),
      usuarios: [...porCuenta].filter(([sub]) => usuarios[sub]).map(([sub, x]) => ({ ...persona(sub), lugar: lugar(usuarios[sub].lugar),
        sesiones: x.sesiones, segundos: Math.round(x.segundos), ultima: ultimaDe(sub) })).sort((a, b) => (b.ultima || 0) - (a.ultima || 0)),
      lugares: lugaresDe(Object.values(d.visitantes).map(v => v.lugar)),
      // Los que no entraron con Google: su IP, de dónde, el dispositivo y cuánto estuvieron (con las visitas abiertas).
      sinCuenta: Object.entries(d.visitantes).filter(([id, v]) => !v.sub && !abiertas.some(s => s.visitante === id && s.sub)).map(([id, v]) => {
        const open = abiertas.filter(s => s.visitante === id);
        return { ip: open.find(s => s.ip)?.ip || v.ip || null, lugar: lugar(v.lugar), celular: !!v.celular, ultima: v.ultima || null,
          sesiones: (v.sesiones || 0) + open.length, segundos: Math.round((v.segundos || 0) + open.reduce((a, s) => a + segundos(s), 0)) };
      }).sort((a, b) => (b.ultima || 0) - (a.ultima || 0)).slice(0, 300),
    };

    // La historia: un renglón por día (hoy, al momento) y los totales de los últimos 7, 30 y 90 días y de siempre.
    const res = { ...resumen };
    const recHoy = dias.get(hoy) || leer(join('dias', `${hoy}.json`), null);
    if (recHoy) {
      const r = resumir(recHoy), open = ahora.filter(s => enZona(s.desde).dia === hoy);
      res[hoy] = { ...r, sesiones: r.sesiones + open.length, segundos: r.segundos + open.reduce((a, s) => a + segundos(s), 0) };
    }
    const lista = Object.entries(res).filter(([, r]) => r.visitantes > 0).map(([k, r]) => ({ dia: k, ...r })).sort((a, b) => a.dia.localeCompare(b.dia));
    const diaDe = new Map();
    const diaDeT = tt => { const k = Math.floor(tt / 60000); if (!diaDe.has(k)) diaDe.set(k, enZona(tt).dia); return diaDe.get(k); };
    const vDias = Object.values(visitantes).map(v => diaDeT(v.ultima));
    const uDias = Object.values(usuarios).map(u => diaDeT(u.ultima));
    const periodos = {};
    for (const [nombre, n] of [['7', 7], ['30', 30], ['90', 90], ['todo', 0]]) {
      const primero = n ? enZona(t - (n - 1) * DAY).dia : '';
      const ds = lista.filter(x => x.dia >= primero);
      const top = ds.reduce((b, x) => (x.pico > (b ? b.pico : 0) ? x : b), null);
      periodos[nombre] = { desde: primero || lista[0]?.dia || hoy, hasta: hoy, dias: ds.length,
        visitantes: vDias.filter(k => k >= primero).length, conCuenta: uDias.filter(k => k >= primero).length,
        sesiones: ds.reduce((a, x) => a + x.sesiones, 0), segundos: ds.reduce((a, x) => a + x.segundos, 0),
        pico: top ? { n: top.pico, dia: top.dia, minuto: top.picoMinuto } : null };
    }
    const vivasDe = sub => ahora.filter(s => s.sub === sub);
    const historia = {
      usuarios: Object.entries(usuarios).map(([sub, u]) => {
        const open = vivasDe(sub);
        return { nombre: u.nombre, foto: u.foto, lugar: lugar(u.lugar), primera: u.primera, ultima: u.ultima, ultimaDia: diaDeT(u.ultima),
          sesiones: u.sesiones + open.length, segundos: Math.round(u.segundos + open.reduce((a, s) => a + segundos(s), 0)) };
      }).sort((a, b) => b.ultima - a.ultima),
      lugares: lugaresDe(Object.values(visitantes).map(v => v.lugar)),
    };
    return { zona, ahora: t, hoy, vivo, dia: diaInfo, dias: lista, periodos, historia, primerDia: lista[0]?.dia || hoy };
  }

  return { ping, entrar, tick, guardar, informe, enZona, esperar: () => Promise.all([...pendientes]), vivas };
}
