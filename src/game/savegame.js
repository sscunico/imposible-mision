// Guardar y cargar la partida (no es del juego original: lo pidió el usuario, con su cuenta de Gmail).
//
// Sólo se guarda en el ascensor y los pasillos (el bucle $3A15 y el viaje $3A91/$3AB1, que marcan st.shaftFrame en
// src/game/expansion.js): ahí no hay sala armada, ni personajes en escena, ni terminal ni charla abiertas, y lo que
// queda de las modificaciones son datos (la torre, la memoria de cada uno, las tarjetas, las llaves...).
//
// Una partida guardada es:
//   - la máquina entera (src/machine/state.js: CPU, RAM, VIC-II, SID, CIAs), que repuesta sigue byte a byte igual;
//   - los datos de cada modificación: se copian sus campos (objetos, arreglos, Map, Set, arreglos tipados) salvo las
//     funciones y lo que es "cableado" (el banco de voces, los dibujos, los ganchos); los generadores al azar van con
//     el punto de su secuencia (rng().state() de src/game/expansion.js); lo que apunta a otro módulo, a la máquina o a
//     una sala de la torre se guarda como una referencia ({ $ref }) y al cargar apunta al mismo de la partida nueva;
//   - los bytes de las salas nuevas (los muebles revisados y los robots sorteados viven ahí).
// Para cargar se arranca una partida nueva con las mismas opciones, se repone la máquina y se vuelcan los datos
// adentro de los objetos de esa partida (en su lugar: las clausuras que los tienen siguen viéndolos).
// El resultado es un objeto que se puede guardar en IndexedDB (structuredClone) tal cual.

import { saveState, loadState } from '../machine/state.js';
import { rng } from './expansion.js';
import { createIdle } from './mind.js';

export const SAVE_VERSION = 1;
// Si el último cuadro del ascensor o del pasillo fue hace más que esto, ya no se está ahí (entró a una sala, abrió
// la computadora de bolsillo...).
export const SAVE_WINDOW = 3;
const MAX_NODES = 2e6;   // por las dudas: si algo apuntara al banco de voces, mejor un error que guardar 300 MB

// Lo que no se guarda de cada módulo (además de las funciones): cableado, configuración que viene de las opciones y lo
// que suena en ese momento.
const SKIP = {
  st: ['rooms', 'exitRule'],
  // (an.gang es el mismo objeto que cast.gang: se guarda una vez y vuelve a quedar compartido)
  an: ['voice', 'bank', 'sfx', 'listeners', 'present', 'emit', 'where', 'PRESENT_KINDS', 'talk'],
  cast: ['extra', 'kit', 'SHUSH'],
  crew: ['kit', 'barraApi', 'picoHook'],
  K: ['cheat'],
  T: ['keyLabel'],
  term: ['ai', 'flags', 'extra'],
};

// Los módulos de la partida, con un nombre cada uno (el mismo al guardar y al cargar).
export function modRoots(m, mods = {}) {
  const roots = {
    st: mods.expansion || m.expansion || null,
    an: mods.android || m.android || null,
    cast: mods.cast || m.cast || null,
    crew: mods.crew || null,
    F: mods.freedom || m.freedom || null,
    K: mods.keys || m.colorKeys || null,
    T: mods.talk || m.talk || null,
    term: mods.terminal || m.terminal || null,
  };
  if (!roots.crew && roots.cast) roots.crew = roots.cast.crew || null;
  roots.barra = roots.crew ? roots.crew.barra || null : null;
  roots.lifts = roots.cast ? roots.cast.lifts || m.lifts || null : m.lifts || null;
  roots.emotes = roots.cast ? roots.cast.emotes || null : null;
  return roots;
}

// Lo que se guarda como referencia: la máquina y sus chips, los módulos, las salas y el cableado grande.
function wiring(m, roots) {
  const out = new Map();
  const add = (name, v) => { if (v && typeof v === 'object' && !out.has(v)) out.set(v, name); };
  add('m', m); add('bus', m.bus); add('cpu', m.cpu); add('vic', m.vic); add('sid', m.sid); add('cia1', m.cia1); add('cia2', m.cia2);
  for (const [name, r] of Object.entries(roots)) add('root:' + name, r);
  const { st, an, cast, crew, term } = roots;
  if (st && st.rooms) { add('rooms', st.rooms); st.rooms.forEach((r, i) => add('room:' + i, r)); }
  if (an) for (const k of SKIP.an) if (k !== 'talk') add('an.' + k, an[k]);
  if (cast) for (const k of SKIP.cast) add('cast.' + k, cast[k]);
  if (crew) for (const k of SKIP.crew) add('crew.' + k, crew[k]);
  if (term) add('term.ai', term.ai);
  return out;
}
const byName = refs => new Map([...refs].map(([obj, name]) => [name, obj]));

const isTyped = v => ArrayBuffer.isView(v) && !(v instanceof DataView);
const isRng = v => typeof v === 'function' && typeof v.state === 'function' && typeof v.setState === 'function';
const plainProto = v => { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };
const SKIPPED = Symbol('no se guarda');

// ---------- guardar ----------
function packer(refs) {
  const seen = new Map();
  let nodes = 0;
  function pack(v) {
    if (v === null || v === undefined) return v;
    const t = typeof v;
    if (t === 'number' || t === 'string' || t === 'boolean') return v;
    if (t === 'bigint' || t === 'symbol') return SKIPPED;
    if (t === 'function') return isRng(v) ? { $rng: v.state() } : SKIPPED;
    if (refs.has(v)) return { $ref: refs.get(v) };
    if (seen.has(v)) return seen.get(v);
    if (++nodes > MAX_NODES) throw new Error('partida guardada: demasiados datos (¿algo apunta al banco de voces?)');
    if (isTyped(v)) { const c = v.slice(); seen.set(v, c); return c; }
    if (v instanceof Map) {
      const out = new Map(); seen.set(v, out);
      for (const [k, x] of v) { const pk = pack(k), px = pack(x); if (pk !== SKIPPED && px !== SKIPPED) out.set(pk, px); }
      return out;
    }
    if (v instanceof Set) {
      const out = new Set(); seen.set(v, out);
      for (const x of v) { const px = pack(x); if (px !== SKIPPED) out.add(px); }
      return out;
    }
    if (Array.isArray(v)) {
      // Una lista con funciones es cableado (los que corren en cada cuadro, los que escuchan): queda la de la partida.
      if (v.some(x => typeof x === 'function' && !isRng(x))) return SKIPPED;
      const out = []; seen.set(v, out);
      for (const x of v) { const px = pack(x); out.push(px === SKIPPED ? null : px); }
      return out;
    }
    if (v instanceof Promise || v instanceof Error || (typeof Node !== 'undefined' && v instanceof Node)) return SKIPPED;
    // Un objeto (o una instancia de una clase, como el BASIC de la terminal: se guardan sus campos y al cargar se
    // vuelcan en la instancia de la partida nueva).
    const out = plainProto(v) ? {} : { $cls: v.constructor ? v.constructor.name : '?' };
    seen.set(v, out);
    for (const k of Object.keys(v)) { const px = pack(v[k]); if (px !== SKIPPED) out[k] = px; }
    return out;
  }
  return pack;
}

// ¿Se puede guardar ahora? En el ascensor o el pasillo, con la torre armada y nada abierto.
export function canSave(m, mods = {}) {
  const roots = modRoots(m, mods);
  const st = roots.st;
  if (!st || !st.world || st.finished) return false;
  if (m.framesDone - st.shaftFrame > SAVE_WINDOW) return false;
  if (roots.cast && roots.cast.room) return false;
  if (roots.term && roots.term.active) return false;
  if (roots.T && roots.T.active) return false;
  return true;
}

// La foto de la partida. meta: lo que se muestra en la lista (piezas, sala, hora del juego...).
export function snapshot(m, mods = {}, { settings = null, meta = {} } = {}) {
  const roots = modRoots(m, mods);
  const refs = wiring(m, roots);
  const pack = packer(refs);
  const data = {};
  for (const [name, root] of Object.entries(roots)) {
    if (!root) continue;
    const skip = new Set(SKIP[name] || []);
    const out = {};
    for (const k of Object.keys(root)) {
      if (skip.has(k)) continue;
      const px = pack(root[k]);
      if (px !== SKIPPED) out[k] = px;
    }
    data[name] = out;
  }
  const st = roots.st;
  const rooms = st ? st.rooms.map(r => (r.original ? null : r.bytes.slice())) : null;
  return {
    version: SAVE_VERSION, savedAt: Date.now(), frames: m.framesDone,
    machine: saveState(m), mods: data, rooms, settings, meta,
  };
}

// ---------- cargar ----------
function restorer(names) {
  const memo = new Map();
  // Un valor nuevo a partir de lo guardado (no hay uno de la partida nueva donde volcarlo).
  function revive(v) {
    if (v === null || typeof v !== 'object') return v;
    if ('$ref' in v && Object.keys(v).length === 1) return names.has(v.$ref) ? names.get(v.$ref) : null;
    if ('$rng' in v && Object.keys(v).length === 1) { const r = rng(1); r.setState(v.$rng); return r; }
    if (memo.has(v)) return memo.get(v);
    if (isTyped(v)) { const c = v.slice(); memo.set(v, c); return c; }
    if (v instanceof Map) { const out = new Map(); memo.set(v, out); for (const [k, x] of v) out.set(revive(k), revive(x)); return out; }
    if (v instanceof Set) { const out = new Set(); memo.set(v, out); for (const x of v) out.add(revive(x)); return out; }
    if (Array.isArray(v)) { const out = []; memo.set(v, out); for (const x of v) out.push(revive(x)); return out; }
    if ('$cls' in v) return null;   // una instancia sin su par en la partida nueva: no se puede rearmar
    const out = {}; memo.set(v, out);
    for (const k of Object.keys(v)) out[k] = revive(v[k]);
    return out;
  }
  // Lo guardado volcado en lo que ya hay (cur), si son de la misma clase; si no, uno nuevo.
  function merge(cur, v) {
    if (v === null || typeof v !== 'object') return v;
    if ('$ref' in v && Object.keys(v).length === 1) return names.has(v.$ref) ? names.get(v.$ref) : null;
    if ('$rng' in v && Object.keys(v).length === 1) {
      if (isRng(cur)) { cur.setState(v.$rng); return cur; }
      return revive(v);
    }
    if (memo.has(v)) return memo.get(v);
    if (cur === null || typeof cur !== 'object') return revive(v);
    if (isTyped(v)) {
      if (isTyped(cur) && cur.constructor === v.constructor && cur.length === v.length) { cur.set(v); memo.set(v, cur); return cur; }
      return revive(v);
    }
    if (v instanceof Map) {
      if (!(cur instanceof Map)) return revive(v);
      memo.set(v, cur);
      const entries = [];
      for (const [k, x] of v) {
        const key = revive(k);
        entries.push([key, merge(key !== null && typeof key === 'object' ? undefined : cur.get(key), x)]);
      }
      cur.clear();
      for (const [k, x] of entries) cur.set(k, x);
      return cur;
    }
    if (v instanceof Set) {
      if (!(cur instanceof Set)) return revive(v);
      memo.set(v, cur);
      const items = [...v].map(revive);
      cur.clear();
      for (const x of items) cur.add(x);
      return cur;
    }
    if (Array.isArray(v)) {
      if (!Array.isArray(cur)) return revive(v);
      memo.set(v, cur);
      const items = v.map((x, i) => merge(cur[i], x));
      cur.length = 0;
      cur.push(...items);
      return cur;
    }
    if ('$cls' in v) {
      if (!cur.constructor || cur.constructor.name !== v.$cls) return cur;
      memo.set(v, cur);
      for (const k of Object.keys(v)) if (k !== '$cls') cur[k] = merge(cur[k], v[k]);
      return cur;
    }
    if (Array.isArray(cur) || cur instanceof Map || cur instanceof Set || isTyped(cur)) return revive(v);
    memo.set(v, cur);
    for (const k of Object.keys(v)) {
      if (typeof cur[k] === 'function' && !isRng(cur[k])) continue;   // un método de la partida nueva queda
      cur[k] = merge(cur[k], v[k]);
    }
    return cur;
  }
  return merge;
}

// Repone una partida guardada en una máquina con las modificaciones recién instaladas (con las mismas opciones con
// que se guardó; ver settings en snapshot). Devuelve la máquina.
export function restore(m, mods = {}, save) {
  if (!save || save.version !== SAVE_VERSION) throw new Error('partida guardada: versión desconocida');
  loadState(save.machine, m);
  const roots = modRoots(m, mods);
  const names = byName(wiring(m, roots));
  const merge = restorer(names);
  for (const [name, data] of Object.entries(save.mods || {})) {
    const root = roots[name];
    if (!root) continue;
    for (const k of Object.keys(data)) {
      if (typeof root[k] === 'function' && !isRng(root[k])) continue;
      root[k] = merge(root[k], data[k]);
    }
  }
  const { st, an } = roots;
  if (st && save.rooms) {
    save.rooms.forEach((bytes, i) => {
      const r = st.rooms[i];
      if (!bytes || !r || r.original) return;
      if (r.bytes && r.bytes.length === bytes.length) r.bytes.set(bytes); else r.bytes = bytes.slice();
    });
  }
  // La mirada distraída de todos (an.idle, src/game/mind.js createIdle) sale de una semilla: se rearma con la guardada.
  if (an && Number.isFinite(an.idleSeed)) an.idle = createIdle(an.idleSeed);
  return m;
}

// Para la lista de partidas: lo que se ve de una partida guardada sin cargarla.
export function describe(m, mods = {}) {
  const ram = m.bus.ram;
  const roots = modRoots(m, mods);
  const st = roots.st;
  const bcd = v => (v >> 4) * 10 + (v & 15);
  return {
    pieces: ram[0xD6],                       // piezas encontradas ($D6)
    solved: ram[0xD8],                       // tarjetas armadas ($D8)
    clock: `${bcd(ram[0xD4])}:${String(bcd(ram[0xD3])).padStart(2, '0')}`,   // la hora del juego (horas $D4, minutos $D3)
    room: st && st.current ? st.current.number : null,
    keys: roots.K ? roots.K.held.size : 0,
    cards: roots.F ? roots.F.held.size : 0,
  };
}
