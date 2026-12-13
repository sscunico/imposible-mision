// La mente de los tres personajes (modificación; ver src/game/android.js y src/game/cast.js): qué recuerdan del agente,
// cómo miran y qué ven de los muebles.
//
// Memoria (el reconocimiento, la "anagnórisis" del teatro griego):
//  - al empezar la partida nadie conoce al agente: la primera vez que lo ve, cada uno lo trata como a un desconocido
//    (Centinela lo escanea, Nabla lo registra, Tuerca se sorprende);
//  - en otra sala lo reconoce, y a veces se acuerda de algo que le vio hacer (lo más memorable primero: una muerte, una
//    pieza, un rayo esquivado...), cada cosa una sola vez (un "callback" de comedia repetido deja de ser gracioso);
//  - Centinela además lo ve todo por las cámaras: lo que el agente hizo antes de conocerlo lo une con su cara al verlo
//    ("Así que vos sos el que revisó la heladera");
//  - lo que el jefe les cuenta a los otros (en una escena) les alcanza para reconocerlo sin haberlo visto.
//
// Mirada (lo que más vida les da a los ojos, según la animación y los estudios de la mirada):
//  - los ojos no se deslizan: saltan de una cosa a otra (sacadas, de 2 o 3 cuadros) y se quedan un rato en cada una;
//    escuchando sostienen la mirada, hablando la corren más seguido, con miedo saltan sin parar ("Eyes Alive", Lee,
//    Badler y Badler, 2002); quien escucha mira a quien habla;
//  - parpadean como la gente: unas 17 veces por minuto en reposo, 26 hablando, 4 o 5 concentrados (Bentivoglio y
//    otros, 1997), más seguido con miedo; los saltos grandes de la mirada casi siempre van con un parpadeo (Evinger y
//    otros, 1994; en animación, "un parpadeo en cada giro de cabeza", Richard Williams). Cerrar es más rápido que abrir;
//    contentos o con sueño, parpadean despacio; sorprendidos, dos veces seguidas;
//  - nunca quedan duros: un ruido suave (simplex noise, como el sistema Improv de Ken Perlin, 1996) les mueve un poco
//    los ojos y el cuerpo aunque estén quietos (la "pose en movimiento" de los animadores).

import { createNoise2D } from 'simplex-noise';
import { rng } from './expansion.js';

export const CAST = ['centinela', 'tuerca', 'nabla', 'pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno'];

// ---------- memoria ----------
// Qué tan memorable es cada cosa que hizo el agente.
export const SALIENCE = { muere: 6, pieza: 5, esquiva: 4, herido: 4, salta: 3, terminal: 3, clave: 3, pista: 2, nada: 2, revisa: 1 };

export function createMemory() {
  return {
    who: Object.fromEntries(CAST.map(w => [w, { met: false, meetings: 0, lastRoom: null, lastFrame: -1e9, heard: false,
      recalled: new Set() }])),
    deeds: [], next: 1,
    // Los muebles: lo que tenía cada uno al principio (el registro de Elvin, que conoce la familia) y lo que vio cada
    // personaje la última vez; los soplos que todavía no le llegaron al jefe.
    inventory: { first: new Map(), seen: Object.fromEntries(CAST.map(w => [w, new Map()])),
      saw: Object.fromEntries(CAST.map(w => [w, new Set()])) },
    reports: [],
  };
}

// ---------- la memoria de los muebles ----------
// Qué hay en un mueble: una pieza (0-35), una clave (reinicio $FC o siesta $FD), nada ($FF) o ya revisado ($F0).
export const contentKind = c => (c < 36 ? 'pieza' : c === 0xFC || c === 0xFD ? 'clave' : c === 0xFF ? 'nada'
  : c === 0xF0 ? 'revisado' : null);
const invKey = (room, f) => `${room}:${f.row * 40 + f.col}`;
// Registra lo que tienen los muebles de una sala la primera vez que alguien la ve (antes de que el agente revise nada).
export function register(mem, room, furniture) {
  for (const f of furniture) {
    const kind = contentKind(f.content), key = invKey(room, f);
    if (kind && f.cat && !mem.inventory.first.has(key)) mem.inventory.first.set(key, { kind, obj: f.cat.slice('mueble_'.length) });
  }
}
// Lo que tenía un mueble al principio ({ kind, obj } o null).
export const hadInside = (mem, room, f) => mem.inventory.first.get(invKey(room, f)) || null;
// Vio cómo el agente revisaba ese mueble (cuando falte lo que tenía, no le va a sorprender).
export function witness(mem, who, room, f) { if (f) mem.inventory.saw[who].add(invKey(room, f)); }
// Un personaje mira los muebles (los que ve): devuelve lo que desapareció desde la última vez que los vio (tenía una
// pieza o una clave y ahora está revisado) sin que él lo viera pasar.
export function observe(mem, who, room, furniture) {
  const seen = mem.inventory.seen[who], saw = mem.inventory.saw[who], gone = [];
  for (const f of furniture) {
    const kind = contentKind(f.content);
    if (!kind || !f.cat) continue;
    const key = invKey(room, f), before = seen.get(key);
    if ((before === 'pieza' || before === 'clave') && kind === 'revisado' && !saw.has(key)) {
      gone.push({ f, was: before, obj: f.cat.slice('mueble_'.length) });
    }
    seen.set(key, kind);
  }
  return gone;
}

// Algo que hizo el agente. witnesses: los que lo vieron ('centinela', 'tuerca', 'nabla') y 'camara' (las cámaras de
// Centinela, en cualquier sala). key: el mueble (fila * 40 + columna) y obj: qué mueble es ('heladera'...).
export function remember(mem, kind, { room = null, frame = 0, obj = null, key = null, why = null } = {}, witnesses = []) {
  if ((kind === 'nada' || kind === 'pieza') && key !== null) {
    // "No había nada" (o "una pieza") en un mueble reemplaza al "lo revisó" de ese mismo mueble.
    mem.deeds = mem.deeds.filter(d => !(d.kind === 'revisa' && d.key === key && d.room === room));
  }
  const same = kind === 'revisa' && mem.deeds.find(d => d.kind === 'revisa' && d.key === key && d.room === room);
  if (same) { for (const w of witnesses) same.by.add(w); return same; }     // revisarlo otra vez no es nuevo
  const d = { id: mem.next++, kind, room, frame, obj, key, why, by: new Set(witnesses) };
  mem.deeds.push(d);
  if (mem.deeds.length > 80) mem.deeds.shift();
  return d;
}

// Un encuentro: la primera vez en la partida no lo conoce; cada sala nueva donde lo vuelve a ver es otro encuentro.
export function meet(mem, who, room, frame) {
  const w = mem.who[who];
  const first = !w.met, again = w.met && w.lastRoom !== room;
  if (first || again) w.meetings++;
  const heard = w.heard;
  w.met = true; w.lastRoom = room; w.lastFrame = frame;
  return { first, again, meetings: w.meetings, heard };
}
export const knows = (mem, who) => mem.who[who].met;

// El jefe les cuenta a los otros quién es el agente: lo reconocen sin haberlo visto.
export function tell(mem, from, to) {
  if (!mem.who[from].met || mem.who[to].met) return false;
  mem.who[to].heard = true;
  return true;
}

// Algo que vio (Centinela: también por las cámaras) y todavía no le recordó: lo más memorable y, entre iguales, lo más
// reciente. before: sólo lo que pasó antes de ese cuadro (lo de las cámaras antes de conocerlo).
export function recall(mem, who, { kinds = null, before = Infinity, camera = who === 'centinela', onlyCamera = false,
  mark = true } = {}) {
  const w = mem.who[who];
  let best = null, score = -Infinity;
  for (const d of mem.deeds) {
    if (w.recalled.has(d.id) || d.frame > before || (kinds && !kinds.includes(d.kind))) continue;
    const saw = d.by.has(who), cam = camera && d.by.has('camara');
    if (onlyCamera ? !cam || saw : !saw && !cam) continue;
    const s = (SALIENCE[d.kind] || 1) * 1e7 + d.frame;
    if (s > score) { score = s; best = d; }
  }
  if (best && mark) w.recalled.add(best.id);
  return best;
}

// ---------- mirada ----------
// Cada cuánto parpadea (cuadros, a 50 por segundo) según lo que está haciendo.
export const BLINK_EVERY = { idle: 176, talk: 115, listen: 150, focus: 660, scared: 60, sleepy: 300 };
// Cuánto sostiene la mirada en una cosa (mínimo y máximo, en cuadros).
export const FIXATION = { idle: [40, 150], talk: [25, 70], listen: [60, 160], focus: [90, 220], scared: [6, 22], sleepy: [80, 200] };
// Cuánto cierra el párpado en cada cuadro del parpadeo: cierra en 2, queda cerrado 1 y abre en 3.
export const BLINK_SHAPE = [0.5, 1, 1, 0.66, 0.33];
export const SLOW_BLINK = [0.25, 0.5, 0.75, 1, 1, 1, 1, 1, 0.8, 0.6, 0.4, 0.2];
const SACCADE = 0.55, PURSUIT = 0.22, BIG = 0.9;

// slow: parpadea siempre despacio (el párpado mecánico de Nabla).
export function createGaze(rand, frame = 0, { slow = false } = {}) {
  return { x: 0, y: 0, tx: 0, ty: 0, ex: 0, ey: 0, key: null, until: frame, blinkAt: frame + 30 + Math.floor(rand() * 120),
    blink: null, lastBlink: -1e9, closure: 0, rand, saccades: 0, blinks: 0, slow };
}

// Un parpadeo (slow: despacio, contento o con sueño; double: dos seguidos, sorprendido).
export function blink(g, frame, { slow = false, double = false } = {}) {
  if (g.blink && frame - g.blink.start < g.blink.shape.length) return false;
  g.blink = { start: frame, shape: slow || g.slow ? SLOW_BLINK : BLINK_SHAPE, double };
  g.lastBlink = frame;
  g.blinks++;
  return true;
}

// Mirar algo ya (dir: hacia dónde, de -1 a 1 en cada eje), durante al menos `hold` cuadros.
export function lookAt(g, frame, key, dir, hold = 30) {
  const jump = Math.hypot(dir[0] - g.x, dir[1] - g.y);
  g.key = key; g.tx = dir[0]; g.ty = dir[1]; g.until = frame + hold;
  if (jump >= BIG) {
    g.saccades++;
    if (frame - g.lastBlink > 20 && g.rand() < 0.85) blink(g, frame);
  }
}

// Cada cuadro. targets: [{ key, dir: [x, y], w: peso }]; mode: idle | talk | listen | focus | scared | sleepy;
// jitter: un ruido suave de -1 a 1 (o null) para los micromovimientos de la mirada quieta.
export function stepGaze(g, frame, targets, mode = 'idle', jitter = null) {
  const cur = targets.find(t => t.key === g.key);
  if (cur) { g.tx = cur.dir[0]; g.ty = cur.dir[1]; }                        // lo sigue si se mueve
  if ((frame >= g.until || !cur) && targets.length) {
    // Cambia de blanco: al azar según el peso (la cosa que ya miraba pesa menos: los ojos van y vienen).
    const ws = targets.map(t => t.w * (t.key === g.key ? 0.6 : 1));
    let r = g.rand() * ws.reduce((a, b) => a + b, 0), pick = targets[0];
    for (let i = 0; i < targets.length; i++) { r -= ws[i]; if (r <= 0) { pick = targets[i]; break; } }
    const [lo, hi] = FIXATION[mode] || FIXATION.idle;
    lookAt(g, frame, pick.key, pick.dir, lo + Math.floor(g.rand() * (hi - lo)));
  }
  // Sacada (salto rápido) si está lejos; si no, lo sigue suave. Quieto, apenas tiembla.
  const k = Math.hypot(g.tx - g.x, g.ty - g.y) > 0.35 ? SACCADE : PURSUIT;
  g.x += (g.tx - g.x) * k;
  g.y += (g.ty - g.y) * k;
  const jx = jitter ? 0.06 * jitter : 0;
  g.ex = g.x + jx; g.ey = g.y;
  // Parpadeos: cada tanto según lo que hace (entre la mitad y una vez y media de lo normal).
  if (frame >= g.blinkAt) {
    blink(g, frame, { slow: mode === 'sleepy' });
    const every = BLINK_EVERY[mode] || BLINK_EVERY.idle;
    g.blinkAt = frame + Math.round(every * (0.5 + g.rand()));
  }
  g.closure = 0;
  if (g.blink) {
    const i = frame - g.blink.start, n = g.blink.shape.length;
    if (i < n) g.closure = g.blink.shape[i];
    else if (g.blink.double && i < n + 2) g.closure = 0;
    else if (g.blink.double && i < 2 * n + 2) g.closure = g.blink.shape[i - n - 2];
    else g.blink = null;
  }
  return g;
}

// Ruido suave para los micromovimientos (cada canal es una curva distinta; t en cuadros / 60 más o menos).
export function createIdle(seed) {
  const n = createNoise2D(rng(seed >>> 0));
  return (t, channel = 0) => n(t, channel * 31.7 + 0.5);
}

// ---------- objetos ----------
// El color de un mueble: el que más tiene su dibujo (en la imagen del VIC-II, sin lo que se dibuja encima), sin contar
// el fondo. f: { col, row, w, h } en caracteres; la sala empieza en (ox, oy) de la imagen.
export function dominantColor(frame, f, bg, W, ox = 32, oy = 35) {
  const count = new Array(16).fill(0);
  for (let y = 8 * f.row; y < 8 * (f.row + f.h); y++) for (let x = 8 * f.col; x < 8 * (f.col + f.w); x++) {
    const k = frame[(y + oy) * W + x + ox] & 15;
    if (k !== bg) count[k]++;
  }
  let best = null;
  for (let k = 0; k < 16; k++) if (count[k] && (best === null || count[k] > count[best])) best = k;
  return best;
}
// El género del nombre del mueble (para el color: "la heladera blanca", "el sillón blanco").
export const genderOf = name => (/^la /i.test(name) ? 'f' : 'm');
