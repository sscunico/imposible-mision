// Las llaves de colores y la puerta (modificación pedida por el usuario: NO es parte del juego original; los dibujos
// son propios).
//
// Pedido: "Agrega la logia que hay buscando 3 llaves de 3 colores y que hay una puerta en algun lado que si la abris
// terminas el juego".
//
// Cómo anda:
//  - Las llaves: una roja, una verde y una azul, escondidas en un mueble vacío de tres salas distintas de la torre (al
//    azar, con la semilla de la partida; el mueble se elige la primera vez que se entra a la sala, como con las
//    tarjetas de liberar de src/game/freedom.js). Al revisarlo, en vez de "Nothing here." sale el cartel de las claves
//    con el dibujo de la llave: en $98FA (el salto al cartel de "nada") se copian los 18 caracteres a $5000 y se sigue
//    en $9956, que los invierte, los dibuja y espera a que se suelte el joystick, sin sumar al contador de claves; al
//    soltarlo el juego marca el mueble como revisado. El juego pinta la tinta del color del fondo de la sala sobre el
//    papel blanco; lo de adentro de la llave se pinta del color de la llave sobre la imagen terminada (C64.overlays),
//    donde está el dibujo en la pantalla ($4000: los caracteres $00-$11, una fila y una columna más adentro que la
//    esquina del cartel, que el juego tiene en $10/$11).
//  - La puerta: en una sala de la torre que no sea de los dos pisos de abajo, parada en un piso, con lugar arriba
//    (cinco filas sin pisos ni muebles), lejos de los ascensores y en una plataforma con muebles (se llega). Es una
//    puerta doble de metal de 22 x 36 con tres cerraduras (una de cada color) y una lamparita arriba; se pinta sólo
//    sobre el fondo de la sala: los muebles, los pisos, el agente y los robots quedan adelante.
//  - Frente a la puerta, ARRIBA (como para revisar un mueble): mete las llaves que tiene, de a una (clic: el ojo de la
//    cerradura se pone blanco). Sin las tres, la lamparita titila y dice cuáles faltan. Con las tres, la lamparita se
//    pone verde, las hojas se corren y sale luz; los robots se quedan quietos ($47 = $40), Nabla no dispara y termina
//    la partida con el final de la salida de la torre ($AAD9: "MISIÓN CUMPLIDA").
//  - Arriba a la derecha de la sala, tres llavecitas: vacías las que faltan, llenas las que tiene el agente (o que ya
//    están en la puerta).
//  - Lo que dicen: Tuerca se entusiasma, Centinela se enoja, Nabla lo registra y la banda lo comenta. Tuerca da pistas
//    (src/game/cast.js): qué mueble de la sala tiene una llave y, si no hay ninguna, para qué lado queda la próxima
//    llave (o la puerta, cuando ya están las tres).
//  - El truco (opción, pedido del usuario: "un truco que todas las llaves las tiene el agente juntadas y muestra todo el
//    mapa completo y señala donde está la puerta"): el agente empieza con las tres llaves (no queda ninguna escondida),
//    el mapa del ascensor muestra la torre entera revelada y, con la tecla del mapa (M, el botón "Mapa" o el botón 9
//    del gamepad), aparece o desaparece arriba un mapa de toda la torre (los 16 pisos) con la sala de la puerta
//    titilando, y el agente (para que no tape la pantalla, empieza oculto).

import { rng, cellChars } from './expansion.js';
import { JOY } from '../machine/c64.js';
import { PAL } from '../graphics/vic2.js';
import { glyphFor } from './font.js';
import { isFree, BARRA } from './gang.js';

export const KEYS_HOOKS = {
  init: 0x38D2, nothing: 0x98FA, sign: 0x9956, roomLoop: 0x724C, roomSwitch: 0xA248, terminal: 0x9D09, pocket: 0x3AC6,
  // El cartel se borra al soltar el joystick ($99CD) o al morir mientras está ($99BB).
  posterDone: 0x99CD, posterDeath: 0x99BB, ending: 0xAAD9,
  // Los bucles de revisar un mueble y los del ascensor (también son de la sala).
  frames: [0x98A6, 0x99B7, 0xAD26, 0xAD53, 0xADBA, 0xADEA],
};
// Código del juego que se da por sentado (se verifica antes de instalar).
const SIGNATURES = [
  [0x98F1, '86 EA BD 5A 4F C9 FF D0 03 4C D6 99'], [0x9956, '20 83 9B 4C B4 99'],
  [0x99B4, '20 6B 7F A5 43 F0 0C 20 1B 9C A6 EA 20 28 9B'], [0x99CD, '20 1B 9C A6 EA'], [0xAAD9, '78 A9 00 8D 15 D0'],
];

// Las tres llaves: el color de adentro (fill) y el del brillo (light), del C64.
export const KEY_COLORS = [
  { id: 'roja', name: 'ROJA', fill: 2, light: 10 },
  { id: 'verde', name: 'VERDE', fill: 5, light: 13 },
  { id: 'azul', name: 'AZUL', fill: 6, light: 14 },
];
export const KEY_IDS = KEY_COLORS.map(k => k.id);
const COLOR = Object.fromEntries(KEY_COLORS.map(k => [k.id, k]));
const NOT_SEARCHABLE = new Set([0x02, 0x15, 0x18, 0x19, 0x1A]);
const SPECIAL_ROOM = new Set([0x15, 0x18, 0x19, 0x1A]);
const OX = 32, OY = 35, W = PAL.VISIBLE_W;
// Cuadros: cada llave que entra en su cerradura; las hojas que se corren, la luz antes del final y lo más que espera a
// que terminen de hablar.
export const INSERT = 22;
export const OPEN = { slide: 54, hold: 110, max: 330 };
// Frente a la puerta: a cuántos píxeles del medio (como frente a un mueble).
export const REACH = 7;

// ======================= el dibujo de la llave (el cartel) =======================
// 48 x 24, como las tarjetas (src/game/card-art.js): '#' el borde, 'o' lo de adentro, 'h' el brillo (la fila de
// adentro debajo del borde de arriba) y '.' el papel. En los bytes del cartel todo lo que no es papel es tinta.
export const KEY_W = 48, KEY_H = 24;
const TEETH = [[33, 35, 20], [36, 37, 17], [38, 40, 21], [41, 42, 18], [43, 45, 20]];
function keyShape(x, y) {
  const d = Math.hypot(x + 0.5 - 12, y + 0.5 - 12);
  if (d <= 10.6 && d >= 4.4) return true;                                   // el ojo de la llave (la argolla)
  if (x >= 21 && x <= 25 && y >= 7 && y <= 16) return true;                  // el cuello
  if (x >= 25 && x <= 45 && y >= 9 && y <= 14) return true;                  // la caña
  return TEETH.some(([a, b, to]) => x >= a && x <= b && y >= 15 && y <= to);  // los dientes, con las muescas
}
export function keyPicture() {
  const rows = [];
  for (let y = 0; y < KEY_H; y++) {
    let row = '';
    for (let x = 0; x < KEY_W; x++) {
      if (!keyShape(x, y)) { row += '.'; continue; }
      row += [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !keyShape(x + dx, y + dy)) ? '#' : 'o';
    }
    rows.push(row);
  }
  return rows.map((row, y) => [...row].map((ch, x) => (ch === 'o' && y > 0 && rows[y - 1][x] === '#' ? 'h' : ch)).join(''));
}
const KEY_ART = keyPicture();
// Los 144 bytes de los 18 caracteres del cartel, en el formato del juego (como cardBytes).
export function keyBytes() {
  const out = new Uint8Array(144);
  for (let g = 0; g < 18; g++) {
    const cx = 8 * (g % 6), cy = 8 * Math.floor(g / 6);
    for (let r = 0; r < 8; r++) {
      let b = 0;
      for (let c = 0; c < 8; c++) if (KEY_ART[cy + r][cx + c] !== '.') b |= 0x80 >> c;
      out[8 * g + r] = b;
    }
  }
  return out;
}

// ======================= el dibujo de la puerta =======================
// 22 x 36: la lamparita arriba (l), el marco (negro K, gris oscuro D) y dos hojas de metal (gris G, el canto claro L y
// la juntura oscura) con dos paneles hundidos cada una. Encima de la juntura, las tres cerraduras (PLATE: 'c' el color
// de su llave, 'k' el ojo: negro cerrada, blanco abierta).
export const DOOR_W = 22, DOOR_H = 36;
const GREYS = { K: 0, D: 11, G: 12, L: 15 };
const PLATE = ['.cccc.', 'cckkcc', 'ckkkkc', 'cckkcc', 'cckkcc', '.cccc.'];
export const PLATE_ROWS = [10, 18, 26];
const PLATE_X = 8;
const LEAF_TOP = 7, LEAF_BOTTOM = 34;
function leafBase(x, y) {
  // la hoja izquierda va de 2 a 10 y la derecha de 11 a 19 (cada una: canto claro, gris y el borde oscuro)
  const rel = x <= 10 ? x - 2 : x - 11;
  const p0 = x <= 10 ? 1 : 3;                    // los paneles, del lado de afuera (las cerraduras van en el medio)
  for (const [top, bottom] of [[9, 18], [22, 32]]) {
    if (y < top || y > bottom || rel < p0 || rel > p0 + 4) continue;
    if (y === top || rel === p0) return 'D';
    if (y === bottom || rel === p0 + 4) return 'L';
    return 'G';
  }
  return rel === 0 ? 'L' : rel === 8 ? 'D' : 'G';
}
function doorBase() {
  const rows = [
    '.........KKKK.........',
    '........KllllK........',
    '........KllllK........',
    '......KKKKKKKKKK......',
    'KKKKKKKKKKKKKKKKKKKKKK',
    'KDDDDDDDDDDDDDDDDDDDDK',
    'KDKKKKKKKKKKKKKKKKKKDK',
  ];
  for (let y = LEAF_TOP; y <= LEAF_BOTTOM; y++) {
    let row = 'KD';
    for (let x = 2; x <= 19; x++) row += leafBase(x, y);
    rows.push(row + 'DK');
  }
  rows.push('KKKKKKKKKKKKKKKKKKKKKK');
  return rows;
}
const DOOR_ART = doorBase();
// La puerta como filas de colores (-1: no se pinta) según cómo está: locks (cuáles cerraduras ya tienen su llave), lamp
// (el color de la lamparita) y open (de 0 a 1: cuánto se corrieron las hojas; en el hueco, la luz).
export function doorPixels({ locks = [false, false, false], lamp = 2, open = 0 } = {}) {
  const out = Array.from({ length: DOOR_H }, () => new Int8Array(DOOR_W).fill(-1));
  const s = Math.round(Math.max(0, Math.min(1, open)) * 9);
  const leaf = (x, y) => {
    for (let i = 0; i < 3; i++) {
      const py = y - PLATE_ROWS[i], px = x - PLATE_X;
      if (py < 0 || py > 5 || px < 0 || px > 5) continue;
      const ch = PLATE[py][px];
      if (ch === 'c') return COLOR[KEY_IDS[i]].fill;
      if (ch === 'k') return locks[i] ? 1 : 0;
    }
    return GREYS[DOOR_ART[y][x]];
  };
  for (let y = 0; y < DOOR_H; y++) for (let x = 0; x < DOOR_W; x++) {
    const ch = DOOR_ART[y][x];
    if (y >= LEAF_TOP && y <= LEAF_BOTTOM && x >= 2 && x <= 19) {
      const left = x <= 10, from = left ? x + s : x - s;
      if (left ? from <= 10 : from >= 11) out[y][x] = leaf(from, y);
      else out[y][x] = Math.abs(x - 10.5) < s * 0.55 ? 1 : 7;          // el hueco: luz blanca, amarilla en los bordes
      continue;
    }
    if (ch !== '.') out[y][x] = ch === 'l' ? lamp : GREYS[ch];
  }
  return out;
}

// ======================= dónde puede ir la puerta =======================
// Lugares de una sala (info: an.roomInfo) para la puerta: parada en la fila r (un piso de c - 1 a c + 3), con las cinco
// filas de arriba libres (sin pisos ni muebles), sin muebles cerca en ese piso (no se confunde con revisar uno), lejos
// de los ascensores y en una plataforma que tiene algún mueble para revisar (se llega).
export function doorSpots(info) {
  const { data, grid, furniture } = info, solid = grid.solid, out = [];
  for (let r = 6; r <= 24; r++) for (let c = 3; c <= 34; c++) {
    let ok = true;
    for (let x = c - 1; x <= c + 3 && ok; x++) if (!solid[r][x]) ok = false;
    for (let y = r - 5; y <= r - 1 && ok; y++) for (let x = c - 1; x <= c + 3; x++) if (solid[y][x]) { ok = false; break; }
    if (!ok) continue;
    const near = f => f.row <= r - 1 && f.row + f.h - 1 >= r - 5 && f.col <= c + 5 && f.col + f.w - 1 >= c - 3;
    if (furniture.some(near)) continue;
    // El ascensor sube de su fila (la parada de abajo) hasta la de arriba (menos las distancias entre paradas), con el
    // agente parado encima: no tiene que pasar por la puerta.
    const lift = L => {
      const top = L.row - L.gaps.reduce((a, b) => a + b, 0);
      return c <= L.col + 4 && c + 2 >= L.col - 2 && r - 5 <= L.row && r >= top - 5;
    };
    if (data.lifts.some(lift)) continue;
    let a = c - 1, b = c + 3;
    while (a - 1 >= 0 && solid[r][a - 1]) a--;
    while (b + 1 < 40 && solid[r][b + 1]) b++;
    if (!furniture.some(f => f.floor === r && f.col >= a && f.col + f.w - 1 <= b && f.cat && !NOT_SEARCHABLE.has(f.type))) continue;
    out.push({ row: r, col: c, x0: 8 * c + 1, y0: 8 * r - DOOR_H, cx: 8 * c + 12 });
  }
  return out;
}

// ======================= las llavecitas de arriba =======================
// 11 x 5 (el ojo con su agujero, la caña y dos dientes), con el borde negro alrededor.
const ICON = (() => {
  const S = new Set();
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { const d = Math.hypot(x - 2, y - 2); if (d <= 2.3 && d >= 0.9) S.add(`${x},${y}`); }
  for (let x = 5; x <= 10; x++) S.add(`${x},2`);
  S.add('8,3'); S.add('10,3');
  const edge = new Set();
  for (const p of S) {
    const [x, y] = p.split(',').map(Number);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = `${x + dx},${y + dy}`; if (!S.has(q)) edge.add(q); }
  }
  const pts = s => [...s].map(p => p.split(',').map(Number));
  return { fill: pts(S), edge: pts(edge) };
})();
// Dónde va cada una (en la sala: la fila de arriba, a la derecha, antes de la pared).
export const HUD = { x: [271, 285, 299], y: 2 };

// El mapa de toda la torre del truco: dónde va (en la imagen, sin el borde) y sus colores.
export const CHEAT_MAP = { x: 2, y: 2, split: 140, bg: 0, edge: 14, ink: 13, door: [7, 2], agent: 1 };

export function installKeys(m, an, cast = null, crew = null, { onEvent = () => {}, cheat = false } = {}) {
  if (!an || !m.expansion) throw new Error('las llaves necesitan la torre ampliada y a Centinela (src/game/android.js)');
  const ram = m.bus.ram, vic = m.vic, st = m.expansion;
  for (const [addr, text] of SIGNATURES) {
    text.split(' ').map(h => parseInt(h, 16)).forEach((v, i) => {
      if (ram[addr + i] !== v) throw new Error(`llaves: en $${(addr + i).toString(16).toUpperCase()} se esperaba $${v.toString(16).toUpperCase()}`);
    });
  }
  const kit = cast && cast.kit;
  const K = {
    rooms: new Map(),     // color -> número de sala donde está escondida (todavía sin mueble)
    spots: new Map(),     // número de sala -> [{ color, k }] (k: el mueble, en la tabla del juego $4F55 + 6k)
    held: new Set(),      // las que tiene el agente
    used: new Set(),      // las que ya están en su cerradura
    door: null,           // { room, row, col, x0, y0, cx }
    ready: false, seen: false, opened: false, ended: false, room: null, anim: null, poster: null, deny: null,
    blink: -1, clicks: [], upWas: false, inRoom: false, lastRoomFrame: -1e9, rand: rng(1), frame: 0,
    cheat: !!cheat,       // el truco: las tres llaves y el mapa completo con la puerta
    cheated: false,       // (ya se aplicó en esta partida)
    mapShown: false,      // el mapa del truco a la vista (se prende y se apaga con la tecla del mapa)
  };
  m.colorKeys = K;
  const R = () => K.rand();
  const roomNo = () => (st.current ? st.current.number : null);
  const g = () => cast && cast.gang;

  function reset() {
    K.rooms.clear(); K.spots.clear(); K.held.clear(); K.used.clear();
    K.door = null; K.ready = false; K.seen = false; K.opened = false; K.ended = false; K.room = null;
    K.anim = null; K.poster = null; K.deny = null; K.blink = -1; K.clicks = []; K.upWas = false; K.inRoom = false;
    K.cheated = false; K.mapShown = false;
  }
  reset();
  m.addHook(KEYS_HOOKS.init, () => reset());

  // ======================= dónde están =======================
  function towerRooms() {
    if (!st.world || !st.rooms) return [];
    const out = new Set();
    for (const i of st.world.cells) {
      const r = i !== null && i >= 0 ? st.rooms[i] : null;
      if (r && !SPECIAL_ROOM.has(r.number)) out.add(r);
    }
    return [...out];
  }
  const searchable = f => !!f.cat && !NOT_SEARCHABLE.has(f.type);
  const cellOf = number => (st.world ? st.world.cells.indexOf(number) : -1);
  const info = r => { try { return an.roomInfo(r); } catch { return null; } };
  // Las salas que pueden tener una llave: con algún mueble vacío para revisar, sin la puerta y sin una tarjeta de
  // liberar que todavía no tiene mueble (src/game/freedom.js).
  function keyRooms(except = new Set()) {
    const cards = new Set(m.freedom ? [...m.freedom.rooms.values()] : []);
    return towerRooms().filter(r => {
      if (except.has(r.number) || cards.has(r.number) || (K.door && K.door.room === r.number)) return false;
      const i = info(r);
      return !!i && i.furniture.some(f => searchable(f) && f.content === 0xFF);
    });
  }
  // La primera vez que corre la sala en la partida (la torre ya está armada): la puerta y las salas de las llaves.
  function ensure() {
    if (K.ready || !st.world) return;
    K.ready = true;
    K.rand = rng(((st.seed || 1) ^ 0x11A7E5) >>> 0);
    const rows = st.world.rows;
    const doorRooms = towerRooms().filter(r => {
      const c = cellOf(r.number);
      return c >= 0 && Math.floor(c / 9) < rows - 2;
    }).map(r => ({ r, spots: (info(r) && doorSpots(info(r))) || [] })).filter(x => x.spots.length);
    if (doorRooms.length) {
      const pick = doorRooms[Math.floor(R() * doorRooms.length)];
      const s = pick.spots[Math.floor(R() * pick.spots.length)];
      K.door = { room: pick.r.number, ...s };
    }
    const rooms = keyRooms();
    for (let i = rooms.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [rooms[i], rooms[j]] = [rooms[j], rooms[i]]; }
    KEY_IDS.forEach((color, i) => { if (rooms[i]) K.rooms.set(color, rooms[i].number); });
    onEvent({ type: 'keys-hidden', rooms: Object.fromEntries(K.rooms), door: K.door && K.door.room });
  }
  // Al entrar a una sala con una llave todavía sin mueble: un mueble vacío al azar (sin nada ni revisado: $FF en la
  // tabla del juego, y que no tenga una tarjeta de liberar).
  function placeHere() {
    const n = roomNo();
    if (n === null) return;
    const pending = KEY_IDS.filter(c => K.rooms.get(c) === n);
    if (!pending.length) return;
    const i = info(st.current);
    if (!i) return;
    const cards = ((m.freedom && m.freedom.spots.get(n)) || []).map(s => s.k);
    const taken = new Set([...(K.spots.get(n) || []).map(s => s.k), ...cards]);
    for (const color of pending) {
      K.rooms.delete(color);
      const free = i.furniture.map((f, k) => k).filter(k => searchable(i.furniture[k]) && ram[0x4F5A + 6 * k] === 0xFF && !taken.has(k));
      if (!free.length) {                                     // no hay dónde: a otra sala de la torre
        const others = keyRooms(new Set([n, ...K.rooms.values(), ...K.spots.keys()]));
        if (others.length) K.rooms.set(color, others[Math.floor(R() * others.length)].number);
        continue;
      }
      const k = free[Math.floor(R() * free.length)];
      taken.add(k);
      K.spots.set(n, [...(K.spots.get(n) || []), { color, k }]);
      onEvent({ type: 'keys-placed', color, room: n, k });
    }
  }
  // ¿Hay una llave en el mueble que se está revisando? ($EA: su lugar en la tabla, 6k)
  function keyHere() {
    const n = roomNo(), list = n === null ? null : K.spots.get(n);
    if (!list || ram[0xEA] % 6) return null;
    return list.find(s => s.k === ram[0xEA] / 6) || null;
  }
  an.keyHere = () => !!keyHere();
  // (Para Tuerca, src/game/cast.js: el color de la llave escondida en el mueble k de la sala, o null.)
  an.keyAt = k => { const s = (K.spots.get(roomNo()) || []).find(x => x.k === k); return s ? s.color : null; };

  // ======================= el cartel de la llave =======================
  m.addHook(KEYS_HOOKS.nothing, () => {
    if (m.cpu.pc !== KEYS_HOOKS.nothing) return;              // (ya lo atendió otro: una tarjeta de liberar)
    const s = keyHere();
    if (!s) return;
    ram.set(keyBytes(), 0x5000);
    m.cpu.pc = KEYS_HOOKS.sign;
    const n = roomNo();
    K.spots.set(n, K.spots.get(n).filter(x => x !== s));
    K.held.add(s.color);
    K.poster = { color: s.color, at: ((ram[0x10] | ram[0x11] << 8) - 0x4000) & 0xFFFF };
    onEvent({ type: 'key-found', color: s.color, room: n, held: [...K.held], used: [...K.used] });
    found(s.color);
  });
  m.addHook(KEYS_HOOKS.posterDone, () => { K.poster = null; });
  m.addHook(KEYS_HOOKS.posterDeath, () => { K.poster = null; });
  // Dónde quedó el dibujo en la pantalla: los 18 caracteres en orden (si no, todavía no se dibujó o ya no está).
  function posterPicture() {
    const P = K.poster;
    if (!P) return null;
    const pic = P.at + 41;
    if (pic < 0 || pic + 85 >= 1000) return null;
    for (let gch = 0; gch < 18; gch++) if (ram[0x4000 + pic + 40 * Math.floor(gch / 6) + (gch % 6)] !== gch) return null;
    return { x: OX + 8 * (pic % 40), y: OY + 8 * Math.floor(pic / 40), color: P.color };
  }
  K.posterPicture = posterPicture;
  m.overlays.push(frame => {
    const p = posterPicture();
    if (!p) return;
    const C = COLOR[p.color], ink = vic.regs[0x21] & 15, edge = ink === C.fill ? 0 : -1;
    for (let y = 0; y < KEY_H; y++) for (let x = 0; x < KEY_W; x++) {
      const ch = KEY_ART[y][x], c = ch === 'o' ? C.fill : ch === 'h' ? C.light : ch === '#' ? edge : -1;
      if (c >= 0) frame[(p.y + y) * W + p.x + x] = c;
    }
  });

  // ======================= lo que dicen =======================
  const present = who => !!(kit && kit.present(who));
  const crewHere = () => ['chaveta', 'pico', ...BARRA].filter(present);
  const centinelaAngry = () => !!(kit && kit.centinelaAwake() && !isFree(g(), 'centinela'));
  function say(who, cat, opts = {}) {
    if (!kit) return who === 'centinela' && an.react ? an.react(cat) : false;
    return kit.sayCat(who, cat, { life: 300, ...opts });
  }
  function found(color) {
    const all = K.held.size + K.used.size === 3;
    an.sfxPlay('llave', 'puerta');
    if (!kit) { if (an.react) an.react(all ? 'centinela_llaves_todas' : 'centinela_llave'); return; }
    const T = cast.tuerca;
    if (T && !T.hurt) say('tuerca', all ? 'tuerca_llaves_todas' : `tuerca_llave_${color}`, { delay: 30, always: true });
    if (centinelaAngry()) {
      an.feel('llave');
      say('centinela', all ? 'centinela_llaves_todas' : 'centinela_llave', { delay: T ? 170 : 30 });
    } else if (present('nabla')) say('nabla', 'nabla_llave', { delay: T ? 170 : 40 });
    const others = crewHere();
    if (others.length) { const w = others[Math.floor(R() * others.length)]; say(w, `${w}_llave`, { delay: 300 }); }
  }
  // La puerta: la ven por primera vez, no se abre, entra una llave, se abre.
  function react(kind) {
    if (!kit) { if (an.react) an.react(`centinela_puerta_${kind}`); return; }
    const T = cast.tuerca, tOk = T && !T.hurt;
    if (kind === 'cerradura') {
      if (tOk) say('tuerca', 'tuerca_cerradura', { always: true, life: 200 });
      if (centinelaAngry()) { an.feel('cerradura'); say('centinela', 'centinela_cerradura', { delay: tOk ? 120 : 0, life: 250 }); }
      else if (present('nabla')) say('nabla', 'nabla_cerradura', { delay: tOk ? 120 : 0, life: 250 });
      return;
    }
    const cat = { vista: 'puerta_vista', cerrada: 'puerta_cerrada', abierta: 'puerta_abierta' }[kind];
    if (tOk) say('tuerca', `tuerca_${cat}`, { always: true, delay: kind === 'vista' ? 150 : 10, life: kind === 'vista' ? 600 : 300, urgent: kind === 'abierta' });
    if (centinelaAngry()) {
      if (kind === 'abierta') an.feel('exitOpen');
      say('centinela', `centinela_${cat}`, { delay: tOk ? 160 : 20, life: 400 });
    } else if (present('nabla')) say('nabla', `nabla_${cat}`, { delay: tOk ? 160 : 20, life: 400 });
    if (kind === 'abierta') {
      const others = crewHere();
      if (others.length) { const w = others[Math.floor(R() * others.length)]; say(w, `${w}_puerta_abierta`, { delay: 60, life: 300 }); }
    }
  }

  // ======================= la puerta =======================
  const doorHere = () => !!K.door && roomNo() === K.door.room;
  function nearDoor(ag) {
    const D = K.door;
    return doorHere() && !ag.dead && ag.standing && ag.row === D.row && Math.abs(ag.x - D.cx) <= REACH;
  }
  K.nearDoor = () => nearDoor(an.agentState());
  const missing = () => KEY_IDS.filter(c => !K.used.has(c));
  function use() {
    if (K.used.size === 3) { startOpen(); return; }
    const list = KEY_IDS.filter(c => K.held.has(c) && !K.used.has(c));
    if (list.length) { K.anim = { kind: 'insert', list, t: 0 }; onEvent({ type: 'keys-insert', colors: list }); return; }
    deny();
  }
  function deny() {
    const miss = missing();
    K.deny = { until: K.frame + 170, miss };
    K.blink = K.frame + 60;
    an.sfxPlay('cerrada', 'puerta');
    onEvent({ type: 'keys-door-locked', missing: miss });
    react('cerrada');
  }
  function startOpen() {
    K.anim = { kind: 'open', t: 0 };
    K.opened = true;
    K.deny = null;
    ram[0x47] = 0x40;                                          // los robots, quietos
    if (cast) cast.truceUntil = an.frame + OPEN.max + 60;      // Nabla no dispara
    if (an.talk && !an.talk.sfx) an.stopTalk();
    an.sfxPlay('puerta', 'puerta');
    onEvent({ type: 'keys-door-open', room: K.door.room });
    react('abierta');
  }
  function stepAnim() {
    const A = K.anim;
    if (!A) return;
    A.t++;
    m.joy2 = 0;                                                // el agente se queda quieto mientras tanto
    if (A.kind === 'insert') {
      if (A.t % INSERT) return;
      const color = A.list.shift();
      K.held.delete(color);
      K.used.add(color);
      K.clicks.push({ color, until: K.frame + 30 });
      const i = KEY_IDS.indexOf(color), D = K.door;
      if (an.emit) for (let j = 0; j < 8; j++) an.emit.spark(OX + D.x0 + PLATE_X + 3 + (R() - 0.5) * 10, OY + D.y0 + PLATE_ROWS[i] + 3 + (R() - 0.5) * 10);
      an.sfxPlay('cerradura', 'puerta');
      onEvent({ type: 'keys-lock', color, used: [...K.used] });
      if (A.list.length) return;
      K.anim = null;
      if (K.used.size === 3) startOpen();
      else { react('cerradura'); K.deny = { until: K.frame + 170, miss: missing() }; }
      return;
    }
    if (ram[0x47] === 0xFF) ram[0x47] = 0x40;
    if (A.t >= OPEN.slide + OPEN.hold && (!an.busy() || A.t >= OPEN.max)) finish();
  }
  // El final de la salida de la torre ($AAD9, con "MISIÓN CUMPLIDA"): antes, lo mismo que al salir de la sala (se
  // callan y se van todos; src/game/android.js y src/game/cast.js lo hacen en $A248).
  function finish() {
    K.anim = null;
    K.ended = true;
    K.inRoom = false;
    onEvent({ type: 'keys-ending' });
    if (m.hooks && m.hooks.has(KEYS_HOOKS.roomSwitch)) m.runHooks(KEYS_HOOKS.roomSwitch);
    st.finished = true;
    m.cpu.sp = 0xFF;
    m.cpu.pc = KEYS_HOOKS.ending;
  }
  K.open = startOpen;                                          // (para las pruebas)
  K.give = color => { if (!COLOR[color]) return false; K.held.add(color); return true; };

  // ======================= cada cuadro de la sala =======================
  let lastTick = -1;
  function tick(main) {
    if (m.framesDone === lastTick) return;
    lastTick = m.framesDone;
    K.frame++;
    K.inRoom = true;
    K.lastRoomFrame = m.framesDone;
    const room = st.current;
    if (!room || K.ended) return;
    if (K.room !== room) {
      K.room = room;
      K.deny = null; K.clicks = [];
      ensure();
      applyCheat();
      placeHere();
      if (doorHere() && !K.seen) {
        K.seen = true;
        onEvent({ type: 'keys-door-seen', room: room.number });
        react('vista');
      }
    }
    K.clicks = K.clicks.filter(c => c.until > K.frame);
    if (K.anim) { stepAnim(); return; }
    if (!main) return;
    const up = !!(m.joy2 & JOY.UP);
    if (up && !K.upWas && nearDoor(an.agentState())) use();
    K.upWas = up;
  }
  // El truco: con la torre armada, las tres llaves en el bolsillo (ninguna queda escondida) y toda la torre en el mapa.
  function applyCheat(display = false) {
    if (!K.cheat || K.cheated || !st.world) return false;
    ensure();
    K.cheated = true;
    K.rooms.clear(); K.spots.clear();
    for (const c of KEY_IDS) if (!K.used.has(c)) K.held.add(c);
    if (st.revealAll) st.revealAll(display);
    onEvent({ type: 'keys-cheat', door: K.door && K.door.room });
    return true;
  }
  K.applyCheat = applyCheat;
  for (const at of [0x3A15, 0x3A91, 0x3AB1]) m.addHook(at, () => applyCheat(true));   // el pasillo y el ascensor
  m.addHook(KEYS_HOOKS.roomLoop, () => tick(true));
  for (const at of KEYS_HOOKS.frames) m.addHook(at, () => tick(false));
  // La sala deja de verse: al salir, en la terminal y en la computadora de bolsillo (vuelve con el bucle de la sala).
  for (const at of [KEYS_HOOKS.roomSwitch, KEYS_HOOKS.terminal, KEYS_HOOKS.pocket]) m.addHook(at, () => { K.inRoom = false; });
  const showing = () => K.inRoom && !K.ended && m.framesDone - K.lastRoomFrame <= 50 && !(m.terminal && m.terminal.active);

  // ======================= dibujo =======================
  // La puerta: antes que los personajes (que quedan adelante) y sólo sobre el fondo de la sala.
  function doorState() {
    const A = K.anim, f = K.frame;
    const locks = KEY_IDS.map(c => K.used.has(c));
    let lamp = K.used.size === 3 ? 13 : 2;
    if (K.blink > f && (f >> 3) & 1) lamp = 0;
    if (A && A.kind === 'insert') lamp = (f >> 2) & 1 ? 7 : 2;
    const open = A && A.kind === 'open' ? Math.min(1, A.t / OPEN.slide) : K.opened ? 1 : 0;
    return { locks, lamp, open: open * open * (3 - 2 * open) };
  }
  K.doorState = doorState;
  m.overlays.unshift(frame => {
    if (!K.door || !showing() || !doorHere()) return;
    const S = doorState(), pic = doorPixels(S), bg = vic.regs[0x21] & 15, D = K.door;
    const x0 = OX + D.x0, y0 = OY + D.y0;
    for (let y = 0; y < DOOR_H; y++) for (let x = 0; x < DOOR_W; x++) {
      const c = pic[y][x];
      if (c < 0) continue;
      const p = (y0 + y) * W + x0 + x;
      if (frame[p] === bg) frame[p] = c;
    }
    // La cerradura que recién se abrió titila; abierta, un resplandor amarillo alrededor del marco.
    for (const c of K.clicks) {
      if ((K.frame >> 1) & 1) continue;
      const py = y0 + PLATE_ROWS[KEY_IDS.indexOf(c.color)];
      for (let y = 1; y < 5; y++) for (let x = 1; x < 5; x++) if (PLATE[y][x] === 'k') frame[(py + y) * W + x0 + PLATE_X + x] = 7;
    }
    if (S.open > 0.4) {
      const r = Math.round(2 + 3 * S.open);
      for (let y = y0 - r; y < y0 + DOOR_H; y++) for (let x = x0 - r; x < x0 + DOOR_W + r; x++) {
        if (y >= y0 + 4 && x >= x0 && x < x0 + DOOR_W) continue;
        if (y < y0 + 4 && x >= x0 + 6 && x < x0 + 16 && y >= y0) continue;
        const p = y * W + x;
        if (((x + y + (K.frame >> 2)) & 1) === 0 && frame[p] === bg) frame[p] = 7;
      }
    }
  });
  // Las llavecitas de arriba a la derecha: llenas las que tiene o ya puso; vacías (sólo el borde) las que faltan.
  m.overlays.push(frame => {
    if (!showing()) return;
    KEY_IDS.forEach((color, i) => {
      const x0 = OX + HUD.x[i], y0 = OY + HUD.y, has = K.held.has(color) || K.used.has(color);
      for (const [x, y] of ICON.edge) frame[(y0 + y) * W + x0 + x] = 0;
      if (has) for (const [x, y] of ICON.fill) frame[(y0 + y) * W + x0 + x] = COLOR[color].fill;
    });
  });
  // El mapa de toda la torre (el truco), en el pasillo y el ascensor: el dibujo del mapa del juego (los 16 pisos), la
  // sala de la puerta titilando con una flecha y "PUERTA", y el agente (un punto que titila).
  const cheatShowing = () => !!(K.cheat && K.cheated && K.mapShown && !K.ended && st.world && st.bitmap &&
    (m.framesDone - st.shaftFrame <= 3 || showing()) && !(m.terminal && m.terminal.active));
  // La tecla del mapa: lo muestra o lo oculta (sólo con el truco). Devuelve si quedó a la vista.
  K.toggleMap = () => { if (!K.cheat) return false; K.mapShown = !K.mapShown; onEvent({ type: 'keys-map', shown: K.mapShown }); return K.mapShown; };
  K.cheatShowing = cheatShowing;
  K.doorCell = () => {
    if (!K.door || !st.world) return null;
    const c = cellOf(K.door.room);
    if (c < 0) return null;
    const x = c % 9, y = Math.floor(c / 9), i = st.world.cells[c], cls = st.world.rooms[i].cls;
    const chars = cellChars(x, cls);
    return { x, y, x0: 8 * chars[0], x1: 8 * (chars[chars.length - 1] + 1) - 1, y0: 8 * y, y1: 8 * y + 7 };
  };
  // Cada piso del mapa en 5 líneas en vez de 8 (las filas 0, 3 y 7 del dibujo repiten las de al lado): los 16 pisos
  // entran arriba del tablero. Va del lado contrario al agente (sprite 2) para no taparlo.
  const MAP_ROWS = [1, 2, 4, 5, 6];
  m.overlays.push(frame => {
    if (!cheatShowing()) return;
    const C = CHEAT_MAP, rows = st.world.rows, w = 17 * 8, h = rows * MAP_ROWS.length, bm = st.bitmap, f = m.framesDone;
    // (en la sala, el agente de la sala; en el pasillo y el ascensor, su sprite 2)
    const r = vic.regs, agentX = showing() ? an.agentState().x + 12 : r[4] + ((r[0x10] >> 2) & 1) * 256 - 24 + 12;
    const bw = w + 6, bh = h + 6 + 11;
    const x0 = OX + (agentX >= C.split ? C.x : 320 - C.x - bw) + 3, y0 = OY + C.y + 3;
    K.cheatBox = { x0, y0, w, h, rows: MAP_ROWS.length };      // (dónde quedó: para las pruebas)
    const px = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < OY + 200) frame[y * W + x] = c; };
    for (let y = -3; y < bh - 3; y++) for (let x = -3; x < w + 3; x++) {
      const edge = y === -3 || y === bh - 4 || x === -3 || x === w + 2;
      px(x0 + x, y0 + y, edge ? C.edge : C.bg);
    }
    for (let fl = 0; fl < rows; fl++) MAP_ROWS.forEach((row, j) => {
      for (let ch = 0; ch < 17; ch++) {
        const b = bm[fl * 0x88 + ch * 8 + row];
        for (let bit = 0; bit < 8; bit++) if (!(b & (0x80 >> bit))) px(x0 + ch * 8 + bit, y0 + fl * MAP_ROWS.length + j, C.ink);
      }
    });
    const d = K.doorCell(), col = C.door[(f >> 3) & 1], ly = y0 + h + 3;
    if (d) {
      const t = y0 + d.y * MAP_ROWS.length - 1, b = t + MAP_ROWS.length + 1;
      // La sala entera pintada (titila entre amarillo y rojo) y un marco alrededor.
      for (let y = t; y <= b; y++) for (let x = d.x0 - 1; x <= d.x1 + 1; x++) {
        const edge = y === t || y === b || x === d.x0 - 1 || x === d.x1 + 1;
        const p = (y0 + (y - y0)) * W + x0 + x;
        if (edge || frame[p] === C.ink) px(x0 + x, y, col);
      }
      // Abajo, qué es cada cosa: el cuadro de la puerta y el punto del agente.
      for (let x = 0; x < 6; x++) for (let y = 0; y < 6; y++) if (x === 0 || y === 0 || x === 5 || y === 5) px(x0 + 2 + x, ly + 1 + y, col);
      text(frame, 'PUERTA', x0 + 10 + 24, ly, col);
    }
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) px(x0 + 76 + x, ly + 3 + y, C.agent);
    text(frame, 'AGENTE', x0 + 82 + 24, ly, C.agent);
    if ((f >> 3) % 4 !== 3) {
      const a = st.mapPos(), fl = Math.floor((a.y + 4) / 8);
      // (sobre el hueco del ascensor: el dibujo del hueco k está en los píxeles 16k + 11 y 12; un borde negro alrededor)
      for (let y = -1; y < 5; y++) for (let x = -1; x < 5; x++) {
        const edge = y === -1 || y === 4 || x === -1 || x === 4;
        px(x0 + a.x + 10 + x, y0 + fl * MAP_ROWS.length + y, edge ? 0 : C.agent);
      }
    }
  });
  // El aviso arriba de la puerta: qué llaves faltan.
  const text = (frame, s, cx, y, color) => {
    const x0 = Math.max(OX, Math.min(OX + 320 - 8 * s.length, Math.round(cx - 4 * s.length)));
    for (const [dx, dy, c] of [[1, 1, 0], [0, 0, color]]) {
      [...s].forEach((ch, i) => {
        const gl = glyphFor(ram, ch);
        if (!gl) return;
        for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) if (gl[r] & (0x80 >> b)) frame[(y + r + dy) * W + x0 + 8 * i + b + dx] = c;
      });
    }
  };
  K.denyText = () => {
    const miss = K.deny ? K.deny.miss : missing();
    if (!miss.length) return '';
    return miss.length === 1 ? `FALTA LA ${COLOR[miss[0]].name}` : `FALTAN ${miss.length}: ${miss.map(c => COLOR[c].name).join(miss.length === 2 ? ' Y ' : ', ')}`;
  };
  m.overlays.push(frame => {
    if (!K.deny || K.deny.until <= K.frame || !showing() || !doorHere()) return;
    const D = K.door;
    text(frame, K.denyText(), OX + D.cx, Math.max(OY, OY + D.y0 - 11), 1);
  });

  // ======================= las pistas de Tuerca =======================
  // Para qué lado queda lo que falta: la llave más cercana que todavía no encontró o, con las tres, la puerta.
  // Devuelve la categoría de la frase (tuerca_dir_llave_arriba_izq...) o null (si está en esta sala o no se sabe).
  // Con what = 'puerta' (la charla: "¿y la puerta?") apunta a la puerta aunque falten llaves.
  function target(what = null) {
    if (!st.world || !st.current) return null;
    if (what === 'puerta' || K.held.size + K.used.size === 3) return K.door ? { what: 'puerta', room: K.door.room } : null;
    const rooms = [...K.rooms.entries()].map(([color, room]) => ({ color, room }))
      .concat([...K.spots.entries()].flatMap(([room, list]) => list.map(s => ({ color: s.color, room }))));
    const here = cellOf(st.current.number);
    if (here < 0 || !rooms.length) return null;
    const dist = r => { const c = cellOf(r.room); return c < 0 ? 1e9 : Math.abs(c % 9 - here % 9) + Math.abs(Math.floor(c / 9) - Math.floor(here / 9)); };
    const best = rooms.sort((a, b) => dist(a) - dist(b))[0];
    return { what: 'llave', room: best.room, color: best.color };
  }
  an.keysHint = (what = null) => {
    const t = target(what);
    if (!t) return null;
    const here = cellOf(st.current.number), c = cellOf(t.room);
    if (here < 0 || c < 0 || c === here) return null;
    const dy = Math.floor(c / 9) - Math.floor(here / 9), dx = c % 9 - here % 9;
    const v = dy < 0 ? 'arriba' : dy > 0 ? 'abajo' : 'piso', h = dx < 0 ? 'izq' : dx > 0 ? 'der' : 'aca';
    return { cat: `tuerca_dir_${t.what}_${v}_${h}`, what: t.what, color: t.color || null, v, h };
  };
  // La puerta de esta sala (para señalarla) y qué decir de ella.
  an.doorHere = () => (doorHere() && !K.ended ? { x: K.door.cx, y: K.door.y0 + 18, all: K.held.size + K.used.size === 3, used: K.used.size } : null);
  an.keysState = () => ({ held: [...K.held], used: [...K.used], door: !!K.door, seen: K.seen, opened: K.opened });

  // ======================= la terminal de comandos =======================
  const term = m.terminal;
  const names = list => list.map(c => COLOR[c].name).join(', ');
  const floorOf = number => { const c = cellOf(number); return c < 0 ? null : st.world.rows - Math.floor(c / 9); };
  if (term && term.extra) {
    term.extra.commands.push((cmd, line, io) => {
      if (!/^(LLAVES|LLAVE|PUERTA|CERRADURA|CERRADURAS)$/.test(cmd)) return false;
      const has = KEY_IDS.filter(c => K.held.has(c)), put = KEY_IDS.filter(c => K.used.has(c));
      const miss = KEY_IDS.filter(c => !K.held.has(c) && !K.used.has(c));
      io.say('LA PUERTA DE ELVIN TIENE TRES CERRADURAS: ROJA, VERDE Y AZUL. CON LAS TRES LLAVES SE ABRE Y SE TERMINA LA MISIÓN.');
      if (has.length) io.say(`TENÉS: ${names(has)}.`);
      if (put.length) io.say(`YA EN LA PUERTA: ${names(put)}.`);
      if (miss.length) io.say(`FALTAN: ${names(miss)} (EN LOS MUEBLES DE LA TORRE).`);
      if (K.door && st.world) io.say(K.seen ? `LA PUERTA ESTÁ EN LA SALA ${K.door.room}, PISO ${floorOf(K.door.room)}.` : `LA PUERTA ESTÁ EN EL PISO ${floorOf(K.door.room)}.`);
      io.say('PARATE FRENTE A LA PUERTA Y EMPUJÁ PARA ARRIBA.');
      io.ready();
      return true;
    });
    term.extra.help.push(() => [' LLAVES     LAS TRES LLAVES Y LA PUERTA']);
    term.extra.status.push(() => {
      const out = [];
      const has = KEY_IDS.filter(c => K.held.has(c) || K.used.has(c));
      out.push(`LLAVES: ${has.length ? names(has) : 'NINGUNA'} (DE 3)`);
      if (K.used.size) out.push(`EN LA PUERTA: ${names(KEY_IDS.filter(c => K.used.has(c)))}`);
      return out;
    });
    term.extra.banner.push(() => (K.held.size || K.used.size ? [` LLAVES: ${K.held.size + K.used.size} DE 3 (USÁ LLAVES)`] : []));
    if (term.extra.state) term.extra.state.push(() => ({ llaves: {
      tiene: [...K.held], enLaPuerta: [...K.used], faltan: KEY_IDS.filter(c => !K.held.has(c) && !K.used.has(c)),
      puertaVista: K.seen, pisoDeLaPuerta: K.door && st.world ? floorOf(K.door.room) : null,
    } }));
  }
  return K;
}
