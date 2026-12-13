// Diseña las 50 salas nuevas de la torre ampliada y las guarda en src/data/new-rooms.json.
// Uso: node tools/rooms/generate.mjs [semilla]
//
// Cada sala se arma con las mismas piezas que las originales (pisos en las filas 6, 12, 18 y 24, plataformas
// intermedias, ascensores, muebles, terminal de seguridad, robots y a veces el orbe) siguiendo uno de varios
// estilos, y se acepta sólo si el validador (tools/rooms/model.mjs) comprueba que se puede recorrer: desde cada
// puerta se llega a la otra y a todos los muebles, y no hay forma de quedar encerrado. Los colores salen de las
// salas originales. Las clases (de qué lado y a qué altura están las puertas) se reparten para que la torre tenga
// salas de una y de dos puertas como el original. El resultado es determinista para una semilla.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseRoom, encodeRoom, roomClass } from '../../src/game/room-format.js';
import { rng } from '../../src/game/expansion.js';
import { FURNITURE, TERMINAL, doorList, liftRows, toRoom, validate } from './model.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const r = p => resolve(ROOT, p);

// Clases de las 50 salas nuevas (con las 32 originales: 22 de cada clase de dos puertas y 19-20 de una).
export const CLASS_PLAN = [
  ...Array(7).fill('A0'), ...Array(7).fill('A1'), ...Array(6).fill('B0'), ...Array(6).fill('B1'),
  ...Array(6).fill('C0'), ...Array(6).fill('C1'), ...Array(6).fill('D0'), ...Array(6).fill('D1'),
];

// Encierros tolerados (fracción de los estados alcanzables): como en el original, de ahí se sale con RUN/STOP (Esc),
// que repone las plataformas de la sala, o con un reinicio de plataformas en el terminal.
const MAX_TRAPPED = 0.12;

const SEARCHABLE = [0x00, 0x01, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0F, 0x10,
  0x11, 0x12, 0x13, 0x14, 0x16, 0x17];

function originals() {
  const img = JSON.parse(readFileSync(r('src/data/entry-image.json'), 'utf8'));
  const ram = new Uint8Array(Buffer.from(img.ram, 'base64'));
  const rooms = [];
  for (let id = 0; id < 32; id++) {
    const a = ram[0x0E70 + 2 * id] | (ram[0x0E71 + 2 * id] << 8);
    rooms.push(parseRoom(ram, a));
  }
  return rooms;
}

// ---------- piezas de construcción ----------

class Design {
  constructor(cls, rand) {
    this.cls = cls; this.rand = rand;
    this.floors = new Map(); this.lifts = []; this.furniture = []; this.robots = []; this.orb = null;
    this.doors = doorList(cls);
  }
  // Fila de plataforma: lista de columnas ocupadas (Set) para editar fácil.
  cols(row) { if (!this.floors.has(row)) this.floors.set(row, new Set()); return this.floors.get(row); }
  span(row, c0, c1) { const s = this.cols(row); for (let c = c0; c <= c1; c++) if (c >= 1 && c <= 38) s.add(c); }
  carve(row, c0, c1) { const s = this.floors.get(row); if (s) for (let c = c0; c <= c1; c++) s.delete(c); }
  // Ascensor: paradas de abajo hacia arriba (filas), n plataformas extra apiladas, parada inicial.
  lift(col, stops, n = 0, start = 0) {
    const l = { col, stops, n, start };
    this.lifts.push(l);
    this.carveLifts();
    return l;
  }
  // El recorrido de los ascensores (y 5 filas arriba, el alto del agente) queda siempre libre.
  carveLifts() {
    for (const l of this.lifts) {
      const rows = new Set(); l.stops.forEach((_, s) => liftRows(l, s).forEach(x => rows.add(x)));
      const top = Math.min(...rows), bottom = Math.max(...rows);
      for (let row = top - 5; row <= bottom; row++) this.carve(row, l.col, l.col + 2);
    }
  }
  // Segmentos [c0, c1] de una fila.
  segments(row) {
    const s = this.floors.get(row); const out = [];
    if (!s) return out;
    let start = -1;
    for (let c = 0; c <= 40; c++) {
      if (s.has(c) && start < 0) start = c;
      if (!s.has(c) && start >= 0) { out.push([start, c - 1]); start = -1; }
    }
    return out;
  }
  finalFloors() {
    this.carveLifts();
    // Una plataforma no puede empezar donde la dirección de pantalla termina en $FF (fila 6 col. 15, fila 12
    // col. 31): se alarga un carácter a la izquierda si ahí no pasa un ascensor; si no, se acorta.
    for (const [row, s] of this.floors) {
      for (const [c0] of this.segments(row)) {
        if (((0xC100 + row * 40 + c0) & 0xFF) !== 0xFF) continue;
        const liftHere = this.lifts.some(l => c0 - 1 >= l.col && c0 - 1 <= l.col + 2);
        if (!liftHere && c0 - 1 >= 1) s.add(c0 - 1); else s.delete(c0);
      }
    }
    const m = new Map();
    for (const row of [...this.floors.keys()].sort((a, b) => a - b)) {
      const segs = this.segments(row);
      if (segs.length) m.set(row, segs);
    }
    return m;
  }
  doorAt(row, side) { return this.doors.some(d => d.row === row && d.side === side); }
}

const pick = (rand, arr) => arr[rand.int(arr.length)];
const between = (rand, a, b) => a + rand.int(b - a + 1);

// Pone el piso de las puertas pegado a la pared.
function doorFloors(d) {
  for (const door of d.doors) {
    if (door.side === 'left') d.span(door.row, 1, 4); else d.span(door.row, 35, 38);
  }
}

// ---------- estilos ----------

// Cuatro pisos casi enteros unidos por una cadena de ascensores en columnas distintas.
function styleFloors(d) {
  const { rand } = d;
  for (const row of [6, 12, 18, 24]) d.span(row, 1, 38);
  const used = [];
  const col = () => {
    for (let t = 0; t < 50; t++) {
      const c = between(rand, 5, 32);
      if (used.every(u => Math.abs(u - c) > 5)) { used.push(c); return c; }
    }
    return null;
  };
  const pairs = [[24, 18], [18, 12], [12, 6]];
  for (const [lo, hi] of pairs) {
    const c = col(); if (c === null) continue;
    d.lift(c, [lo, hi], 0, rand() < 0.5 ? 0 : 1);
  }
  if (rand() < 0.6) { const c = col(); if (c !== null) d.lift(c, [24, 18, 12], 0, 0); }
  // Agujeros para bajar en los pisos del medio.
  for (let k = between(rand, 0, 2); k > 0; k--) {
    const row = pick(rand, [12, 18]); const c = between(rand, 8, 28);
    if (used.every(u => Math.abs(u - c) > 6)) d.carve(row, c, c + between(rand, 3, 5));
  }
  return 'Pisos y ascensores';
}

// Columna central de ascensor largo que recorre los cuatro pisos; pisos partidos a los costados.
function styleTower(d) {
  const { rand } = d;
  const center = between(rand, 15, 21);
  for (const row of [6, 12, 18, 24]) { d.span(row, 1, center - 1); d.span(row, center + 3, 38); }
  d.lift(center, [24, 18, 12, 6], 0, between(rand, 0, 3));
  // Ascensores cortos a los costados para no depender sólo del central.
  if (rand() < 0.7) d.lift(between(rand, 4, center - 6), [24, 18], 0, 0);
  if (rand() < 0.7) d.lift(between(rand, center + 6, 33), [12, 6], 0, 1);
  // Huecos de salto en algunos pisos (3 caracteres, con apoyo largo a los dos lados).
  for (const row of [12, 18]) if (rand() < 0.4) {
    const c = rand() < 0.5 ? between(rand, 6, center - 9) : between(rand, center + 7, 29);
    d.carve(row, c, c + 2);
  }
  return 'Torre central';
}

// Pilares cortos sobre ascensores apilados (dos plataformas que se mueven juntas).
function stylePaternoster(d) {
  const { rand } = d;
  const step = pick(rand, [6, 7, 8]);
  for (const row of [6, 12, 18, 24]) d.span(row, 1, 38);
  let c = between(rand, 3, 5), k = 0;
  while (c + 2 <= 34) {
    if (k % 2 === 0) d.lift(c, [24, 18], 1, rand() < 0.5 ? 0 : 1);
    else d.lift(c, [18, 12], 1, rand() < 0.5 ? 0 : 1);
    c += step + between(rand, 0, 3); k++;
  }
  return 'Ascensores dobles';
}

// Escalera de plataformas intermedias para bajar y ascensores para subir.
function styleStairs(d) {
  const { rand } = d;
  for (const row of [6, 24]) d.span(row, 1, 38);
  const leftToRight = rand() < 0.5;
  // Escalones: pisos 12 y 18 cortos, en zig-zag, más algunos intermedios.
  const steps = [[9, 6, 16], [12, 14, 26], [15, 24, 34], [18, 10, 20], [21, 2, 12]];
  for (const [row, a, b] of steps) {
    const c0 = leftToRight ? a : 39 - b, c1 = leftToRight ? b : 39 - a;
    d.span(row, c0, c1);
  }
  d.span(12, leftToRight ? 30 : 2, leftToRight ? 37 : 9);
  d.span(18, leftToRight ? 26 : 5, leftToRight ? 37 : 13);
  // Ascensores para subir de vuelta.
  d.lift(leftToRight ? between(rand, 27, 30) : between(rand, 7, 10), [24, 18], 0, 0);
  d.lift(leftToRight ? 34 : 2, [18, 12, 6], 0, 0);
  if (rand() < 0.6) d.lift(leftToRight ? 3 : 34, [24, 18, 12, 6], 0, 0);
  return 'Escalera';
}

// Islas: plataformas cortas en cada piso con muchos ascensores entre ellas.
function styleIslands(d) {
  const { rand } = d;
  const width = pick(rand, [4, 5, 6]);
  for (const row of [6, 12, 18, 24]) d.span(row, 1, 38);
  let c = between(rand, width + 1, width + 3);
  const stopsList = [[24, 18], [18, 12], [12, 6], [24, 18, 12], [18, 12, 6]];
  while (c + 2 <= 35) {
    d.lift(c, pick(rand, stopsList), 0, 0);
    c += 3 + width + between(rand, 0, 2);
  }
  return 'Islas';
}

// Pozos: piso de abajo con fosas y ascensores; arriba pisos con huecos.
function stylePits(d) {
  const { rand } = d;
  for (const row of [6, 12, 18]) d.span(row, 1, 38);
  d.span(24, 1, 38);
  const cols = [];
  for (let c = between(rand, 6, 9); c <= 30; c += between(rand, 8, 11)) cols.push(c);
  cols.forEach((c, i) => d.lift(c, i % 2 ? [24, 18, 12] : [24, 18], 0, 0));
  d.lift(cols.length ? (cols[cols.length - 1] + 5 <= 34 ? cols[cols.length - 1] + 5 : 2) : 20, [12, 6], 0, 0);
  return 'Fosas';
}

// Pasarelas: pisos con cortes que se cruzan saltando (huecos de 3) y pocos ascensores.
function styleBridges(d) {
  const { rand } = d;
  for (const row of [6, 12, 18, 24]) d.span(row, 1, 38);
  for (const row of [12, 18]) {
    const c = between(rand, 13, 22);
    d.carve(row, c, c + 2);
  }
  d.lift(between(rand, 3, 8), [24, 18], 0, 0);
  d.lift(between(rand, 28, 33), [18, 12], 0, 0);
  d.lift(between(rand, 12, 24), [12, 6], 0, rand() < 0.5 ? 0 : 1);
  return 'Pasarelas';
}

const STYLES = [styleFloors, styleTower, stylePaternoster, styleStairs, styleIslands, stylePits, styleBridges];

// ---------- muebles, robots, colores ----------

function place(d, palette, reach) {
  const { rand } = d;
  const floors = d.finalFloors();
  const taken = Array.from({ length: 25 }, () => new Uint8Array(40));
  const liftCols = c => d.lifts.some(l => c >= l.col - 1 && c <= l.col + 3);
  const doorZone = (row, c) => d.doors.some(door => door.row === row && (door.side === 'left' ? c <= 5 : c >= 34));
  const fits = (type, row, col) => {
    const [w, h] = FURNITURE[type];
    const top = row - h;
    if (top < 0 || col < 1 || col + w - 1 > 38) return false;
    const segs = floors.get(row) || [];
    if (!segs.some(([a, b]) => col >= a && col + w - 1 <= b)) return false;
    for (let c = col; c < col + w; c++) {
      if (liftCols(c) || doorZone(row, c) || !reach.has(row * 40 + c)) return false;
      for (let y = top; y < row; y++) {
        if (taken[y][c]) return false;
        for (const [rr, segs2] of floors) if (rr === y && segs2.some(([a, b]) => c >= a && c <= b)) return false;
      }
    }
    return true;
  };
  const put = (type, row, col) => {
    const [w, h] = FURNITURE[type];
    for (let c = col; c < col + w; c++) for (let y = row - h; y < row; y++) taken[y][c] = 1;
    d.furniture.push({ row: row - h, col, type });
  };
  const tryPut = (type, rows) => {
    for (let t = 0; t < 60; t++) {
      const row = pick(rand, rows), col = between(rand, 1, 38);
      if (fits(type, row, col)) { put(type, row, col); return true; }
    }
    return false;
  };
  const rows = [...floors.keys()];
  // Terminal de seguridad: uno o dos, como en las originales.
  tryPut(TERMINAL, rows.filter(x => x === 6 || x === 24).length ? rows.filter(x => x === 6 || x === 24) : rows);
  if (rand() < 0.4) tryPut(TERMINAL, rows);
  const count = between(rand, 4, 7);
  const kinds = rand.shuffle(SEARCHABLE.slice());
  let placed = 0;
  for (const type of kinds) {
    if (placed >= count) break;
    if (tryPut(type, rows)) placed++;
  }
  // Robots en segmentos largos de los pisos principales, lejos de las puertas.
  const spots = [];
  for (const row of [6, 12, 18, 24]) for (const [a, b] of floors.get(row) || []) {
    if (b - a < 7) continue;
    for (let c = a + 1; c <= b - 2; c++) {
      if (reach.has(row * 40 + c) && !d.doors.some(door => door.row === row && (door.side === 'left' ? c < 12 : c > 27))) spots.push([row, c]);
    }
  }
  const nRobots = Math.min(between(rand, 1, 4), 4);
  const usedRows = new Set();
  for (let k = 0; k < nRobots && spots.length; k++) {
    const options = spots.filter(([row]) => !usedRows.has(row));
    if (!options.length) break;
    const [row, col] = pick(rand, options);
    usedRows.add(row);
    d.robots.push({ row, col });
  }
  // Orbe en una de cada cinco salas, con el comportamiento de alguno de las originales y saliendo del centro de la
  // sala (lejos de las puertas, para que no toque al agente apenas entra).
  if (d.robots.length < 4 && rand() < 0.2) d.orb = [pick(rand, palette.orbs)[0], between(rand, 0x70, 0xC0), between(rand, 0x70, 0xA8)];
  const p = pick(rand, palette.colors);
  Object.assign(d, { type: p.type, mc1: p.mc1, mc2: p.mc2, color: p.color, sprites: p.sprites });
  return placed;
}

// ---------- generación ----------

function signature(d) {
  return [...d.finalFloors()].map(([row, segs]) => row + ':' + segs.map(s => s.join('-')).join(',')).join('|') +
    '/' + d.lifts.map(l => l.col + ':' + l.stops.join(',')).join('|');
}

export function ascii(d) {
  const g = Array.from({ length: 25 }, () => Array(40).fill(' '));
  for (let y = 0; y < 25; y++) { g[y][0] = '|'; g[y][39] = '|'; }
  for (const door of d.doors) for (let y = door.row - 5; y < door.row; y++) g[y][door.side === 'left' ? 0 : 39] = ' ';
  for (const [row, segs] of d.finalFloors()) for (const [a, b] of segs) for (let c = a; c <= b; c++) g[row][c] = '=';
  d.lifts.forEach((l, i) => { for (const row of liftRows(l, l.start)) for (let c = l.col; c <= l.col + 2; c++) g[row][c] = String(i); for (const st of l.stops) if (g[st][l.col] === ' ') g[st][l.col] = ':'; });
  for (const f of d.furniture) { const [w, h] = FURNITURE[f.type]; for (let y = f.row; y < f.row + h; y++) for (let c = f.col; c < f.col + w; c++) g[y][c] = f.type === TERMINAL ? 'T' : 'm'; }
  for (const rb of d.robots) g[rb.row - 1][rb.col] = 'R';
  return g.map((l, i) => String(i).padStart(2) + ' ' + l.join('')).join(String.fromCharCode(10));
}

export function generate(seed = 1984) {
  const orig = originals();
  const palette = {
    colors: orig.filter(o => [3, 5, 7].includes(o.type)).map(o => ({ type: o.type, mc1: o.mc1, mc2: o.mc2, color: o.color, sprites: o.sprites.slice(0, 4) })),
    orbs: orig.filter(o => o.orb).map(o => o.orb),
  };
  const rand = rng(seed);
  const plan = rand.shuffle(CLASS_PLAN.slice());
  const rooms = [], seen = new Set(), styleCount = new Map();
  let tries = 0;
  for (let i = 0; i < plan.length; i++) {
    const cls = plan[i];
    let ok = false;
    for (let attempt = 0; attempt < 400 && !ok; attempt++) {
      tries++;
      const d = new Design(cls, rng(Math.floor(rand() * 2 ** 32)));
      // Estilos poco usados primero, para que haya variedad.
      const order = STYLES.slice().sort((a, b) => (styleCount.get(a) || 0) - (styleCount.get(b) || 0) + (d.rand() - 0.5) * 1.5);
      const style = order[0];
      const name = style(d);
      doorFloors(d);
      // Primero la estructura: que las puertas se conecten; los muebles van sólo donde el agente puede pararse.
      const bare = validate({ cls, floors: d.finalFloors(), lifts: d.lifts, furniture: [], robots: [] }, { maxTrapped: MAX_TRAPPED });
      if (!bare.ok) { if (process.env.ROOMS_DEBUG) console.log(cls, name, 'estructura:', bare.errors.slice(0, 2).join(' | ')); continue; }
      const placed = place(d, palette, bare.reachable);
      if (placed < 4) { if (process.env.ROOMS_DEBUG) console.log(cls, name, 'pocos muebles', placed); continue; }
      const model = { cls, floors: d.finalFloors(), lifts: d.lifts, furniture: d.furniture, robots: d.robots };
      const v = validate(model, { maxTrapped: MAX_TRAPPED });
      if (!v.ok) {
        if (process.env.ROOMS_DEBUG) console.log(cls, name, v.errors.slice(0, 2).join(' | '));
        if (process.env.ROOMS_DEBUG === 'ascii' && /encerrado/.test(v.errors.join())) console.log(ascii(d));
        continue;
      }
      const sig = signature(d);
      if (seen.has(sig)) continue;
      seen.add(sig);
      const room = toRoom({ ...d, floors: d.finalFloors() });
      const { bytes } = encodeRoom(room);
      const back = parseRoom(bytes, 0);
      if (back.length !== bytes.length || roomClass(back) !== cls || back.platforms.length !== room.platforms.length) {
        throw new Error(`la sala ${i} no se lee igual de lo que se escribió`);
      }
      styleCount.set(style, (styleCount.get(style) || 0) + 1);
      rooms.push({ name: `${32 + i} · ${name}`, style: name, cls, states: v.states, trapped: v.trappedFraction,
        bytes: Buffer.from(bytes).toString('base64') });
      ok = true;
    }
    if (!ok) throw new Error(`no se pudo diseñar la sala ${i} (${cls})`);
  }
  return { seed, tries, rooms };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const seed = Number(process.argv[2] || 1984);
  const out = generate(seed);
  const styles = {};
  for (const room of out.rooms) styles[room.style] = (styles[room.style] || 0) + 1;
  writeFileSync(r('src/data/new-rooms.json'), JSON.stringify({
    note: 'Salas nuevas de la torre ampliada (modificación, no son del juego original). Generado por tools/rooms/generate.mjs.',
    seed: out.seed, rooms: out.rooms.map(({ name, style, cls, bytes }) => ({ name, style, cls, bytes })),
  }, null, 1));
  console.log(`${out.rooms.length} salas en ${out.tries} intentos · semilla ${seed}`);
  console.log(Object.entries(styles).map(([k, v]) => `${k}: ${v}`).join(' · '));
}
