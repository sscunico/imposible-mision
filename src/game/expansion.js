// Torre ampliada. Modificación pedida por el usuario: NO es parte del juego original.
//
//  - 82 salas: las 32 originales y 50 nuevas (src/data/new-rooms.json, diseñadas con tools/rooms/), repartidas al
//    azar en cada partida en una torre de 9 columnas y 16 pisos (el original: 9 x 6, con 8 ascensores).
//  - El mapa del ascensor se desplaza: muestra 6 pisos y acompaña al agente cuando el ascensor sube o baja.
//  - Puerta de salida: el piso de arriba de todo está vacío; cuando el agente junta todas las tarjetas (las 9
//    tarjetas armadas o, según la opción, las 36 piezas encontradas) aparece ahí una puerta. Con la opción "más
//    fácil" ('always') está desde el principio. Al cruzarla termina la partida con el final del juego (la escena de
//    $AAD9 y el resumen "MISIÓN CUMPLIDA").
//
// Cómo se conecta con el motor original (detalle y evidencia en reverse-engineering/rooms.md):
//  - El motor sigue viendo su mapa de 9 x 6 ($FF96, una celda por sala con su número $00-$1F), el dibujo del mapa
//    ($FC00-$FF2F, 17 x 6 caracteres) y lo revelado ($FF30-$FF95). Esta modificación guarda la torre completa y le
//    muestra al motor una ventana de 6 pisos. Mientras el ascensor viaja ($3A91 y $3AB1, la vuelta de sus bucles)
//    la ventana se corre de a un piso para que el agente quede en los pisos del medio: se reescriben esas tablas y
//    la posición $28 en 8 píxeles. Es una traslación: el ascensor lee el dibujo del mapa relativo a $28, así que
//    sigue igual.
//  - El número de sala que ve el motor sólo importa por la clase (de qué lado y a qué altura están las puertas:
//    $00-$07, $08-$0F, $10-$17, $18-$1F y el bit 0) y por cuatro casos especiales ($11 y $1B, los cuartos de claves;
//    $07 y $14). Las salas nuevas usan un número de su clase que no es especial. Los datos de la sala se buscan por
//    celda y no por número: al entrar ($8B99) se apunta la tabla $0E70 a la sala de esa celda, y el color del
//    pasillo ($78FD) sale de la sala de la celda.
//  - Cada sala guarda su estado en sus propios bytes (muebles revisados, piezas, posición de las plataformas). Las
//    originales quedan donde están; la sala nueva que se juega se copia en $0400 (memoria libre: la pantalla del
//    KERNAL, que el juego no usa) y al salir se guarda de vuelta. Su lista de plataformas va en la entrada 29 de
//    $1FDA/$2016 (para "reinicio de plataformas") con la copia de respaldo en $0600.
//  - En cada partida nueva ($38D2, también RESTORE) se reponen las tablas; después del mapa original ($3992) se arma
//    la torre y después de repartir los muebles ($39DA) se reparten de nuevo entre las 82 salas.

import NEW_ROOMS from '../data/new-rooms.json' with { type: 'json' };
import { parseRoom, liftBytes, classOfId, doorsOfClass, roomClass } from './room-format.js';

export const WORLD_ROWS = 16;                 // pisos de la torre (el 0 es el de la salida)
export const WORLD_COLS = 9;
const SHAFTS = 8, WIN = 6, CHARS = 17, ROW_BYTES = 0x88;
const GRID = 0xFF96, BITMAP = 0xFC00, VIS = 0xFF30, BLANK = 0xFC, GLYPH_BASE = 0x8A;
const ROOM_TABLE = 0x0E70, GLYPHS = 0xB593, GLYPHS_LEN = 0xA0;
const LIFT_LISTS = 0x1FDA, LIFT_BACKUPS = 0x2016, EXTRA_SLOT = 29;
const FURNITURE_SLOTS = 0x30F3, SLOT_COUNT = 128;       // contenido de los muebles que reparte $B263
const ROBOT_TYPES = 0x2212;                               // tipos de robot que sortea $B07E
export const STAGING = 0x0400, STAGING_BACKUP = 0x0600, STAGING_MAX = 0x200;
const MAP_CHARS = 0x5C50, MAP_SCREEN = 0x4289;            // glifos del mapa y su primera celda en pantalla
const POS_X = 0x27, POS_Y = 0x28, X0 = 0x6B, Y0 = 0xB8;   // posición del agente en el mapa (sprite 6)
const SOLVED = 0xD8, PIECES_FOUND = 0xD6;
const ENDING = 0xAAD9;                                    // escena final y resumen (el mismo que la tecla Q del crack)

export const HOOKS = {
  init: 0x38D2, afterMap: 0x3992, shaftTop: 0x3998, afterSetup: 0x39DA, rideUp: 0x3A91, rideDown: 0x3AB1, corridor: 0x3A15,
  pocket: 0x3AF5, typeCell: 0x78EA, typeRead: 0x78FD, enterRoom: 0x8B99, terminal: 0x9F03,
  // La terminal de seguridad guarda la memoria de color en $0400-$07FF al abrirse y la repone al cerrarse: justo
  // donde está la sala nueva que se juega (ver más abajo).
  termSave: 0x9D20, termSaved: 0x9D55, termRestore: 0x9E62, termRestored: 0x9E97,
  // Colores de las plataformas que dibuja "reiniciar plataformas" desde la terminal (en la copia de $0400).
  liftColor: [0xAC59, 0xAC6A, 0xAC7B],
};

// Código del juego que se da por sentado (se verifica antes de instalar los ganchos).
const SIGNATURES = [
  [0x3992, '20 94 72 20 A2 72 20 57 78 A9 02'], [0x7857, 'A2 07 BD C0 0D'], [0x39D7, '20 36 72 A9 00'], [0x3A8E, '20 E4 73 A5 1E'], [0x3AAE, '20 E4 73 A5 1D'],
  [0x78EA, 'B9 96 FF 0A A8 B9 70 0E'], [0x78FB, '68 A8 AD'], [0x8B96, 'B9 96 FF 85 7E'],
  [0x8C14, 'A4 2B B9 96 FF'], [0x9F01, 'A5 7E A0 FF'], [0xA3D0, 'A5 7E 0A AA BD 70 0E'],
  [0xA12E, 'A0 00 B9 DA 1F'], [0xB263, 'A2 FE BD F3 30'], [0xB0B1, 'BD 12 22'],
  [0xAAD9, '78 A9 00 8D 15 D0'], [0x2014, 'FF FF'], [0x2050, 'FF FF'],
  [0x9D20, 'A0 00 B9 00 40'], [0x9D3A, 'B9 00 D8 99 00 04'], [0x9D55, 'BA 86 E8'],
  [0x9E62, 'A0 00 B9 00 C1'], [0x9E7C, 'B9 00 04 99 00 D8'], [0x9E97, 'AD 18 D0 18 69 02'],
  [0xAC57, 'A5 84 91 14'], [0xAC68, 'A5 84 91 14'], [0xAC79, 'A5 84 91 14'], [0xA177, 'A5 15 18 69 2C 85 15'],
];
const CANON = { A0: 0x00, A1: 0x01, B0: 0x08, B1: 0x09, C0: 0x10, C1: 0x13, D0: 0x18, D1: 0x19 };
const NOT_SEARCHABLE = new Set([0x02, 0x15, 0x18, 0x19, 0x1A]);   // terminal, máquina de Elvin, cuartos de claves
const SPECIAL_CONTENT = new Set([0xFE, 0xFB]);
// Cuarto de la salida en el mapa: una caja abierta (0 = trazo), con el pasillo arriba hacia su ascensor.
const EXIT_GLYPH = [0xFF, 0x00, 0x3C, 0x24, 0x3C, 0x3C, 0x00, 0xFF];

function fromBase64(s) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

// Generador de números al azar con semilla (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = n => Math.floor(next() * n);
  next.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = next.int(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  // Para guardar la partida (src/game/savegame.js): por dónde va la secuencia, y seguir desde ahí.
  next.state = () => a;
  next.setState = s => { a = s >>> 0; };
  return next;
}

function checkCode(ram) {
  for (const [addr, text] of SIGNATURES) {
    text.split(' ').map(h => parseInt(h, 16)).forEach((v, i) => {
      if (ram[addr + i] !== v) {
        throw new Error(`torre ampliada: en $${(addr + i).toString(16).toUpperCase()} se esperaba ` +
          `$${v.toString(16).toUpperCase().padStart(2, '0')}`);
      }
    });
  }
}

// Salas nuevas desde el JSON (o una lista de Uint8Array, para pruebas).
export function loadNewRooms(data = NEW_ROOMS) {
  const list = Array.isArray(data) ? data : data.rooms;
  return list.map((r, i) => {
    const bytes = r instanceof Uint8Array ? r : fromBase64(r.bytes);
    const room = parseRoom(bytes, 0);
    if (room.length !== bytes.length) throw new Error(`sala nueva ${i}: largo ${bytes.length}, el formato da ${room.length}`);
    if (bytes.length > STAGING_MAX) throw new Error(`sala nueva ${i}: no entra en $0400 (${bytes.length} bytes)`);
    return { name: r.name || `nueva ${i + 1}`, bytes, room };
  });
}

// Puertas de cada clase en el mapa: lado izquierdo (ascensor x-1) y derecho (ascensor x).
function doorRows(cls) {
  const d = doorsOfClass(cls);
  return { left: d.left !== null, right: d.right !== null, leftTop: d.left === 'top', rightTop: d.right === 'top' };
}

// Arma la torre: a cada sala una celda (fila 1-15; la fila 0 es para la salida). Columna 0: sólo salas con puerta a
// la derecha (D); columna 8: sólo con puerta a la izquierda (C). Todos los ascensores con puertas quedan
// conectados entre sí (por las salas de dos puertas) y en la fila de abajo hay una puerta alta para empezar.
export function buildWorld(rooms, rand, rows = WORLD_ROWS) {
  for (let attempt = 0; attempt < 2000; attempt++) {
    const cells = new Int16Array(rows * WORLD_COLS).fill(-1);
    const order = rand.shuffle(rooms.map((_, i) => i));
    let ok = true;
    for (const i of order) {
      const k = rooms[i].cls[0];
      const free = [];
      for (let y = 1; y < rows; y++) for (let x = 0; x < WORLD_COLS; x++) {
        if (cells[y * WORLD_COLS + x] >= 0) continue;
        if (x === 0 && k !== 'D') continue;
        if (x === WORLD_COLS - 1 && k !== 'C') continue;
        free.push(y * WORLD_COLS + x);
      }
      if (!free.length) { ok = false; break; }
      // Las de una sola puerta prefieren los bordes, como en el original.
      const edge = free.filter(c => (k === 'D' && c % WORLD_COLS === 0) || (k === 'C' && c % WORLD_COLS === WORLD_COLS - 1));
      const pick = edge.length && rand() < 0.45 ? edge : free;
      cells[pick[rand.int(pick.length)]] = i;
    }
    if (!ok) continue;
    const world = { rows, cells, rooms };
    const shafts = shaftSpans(world);
    // Conexión: cada sala de dos puertas une sus dos ascensores.
    const parent = [...Array(SHAFTS).keys()];
    const find = s => (parent[s] === s ? s : (parent[s] = find(parent[s])));
    for (let c = 0; c < cells.length; c++) {
      if (cells[c] < 0) continue;
      const x = c % WORLD_COLS, d = doorRows(rooms[cells[c]].cls);
      if (d.left && d.right) parent[find(x - 1)] = find(x);
    }
    const used = shafts.map((s, k) => (s ? k : -1)).filter(k => k >= 0);
    if (!used.length || used.some(k => find(k) !== find(used[0]))) continue;
    // Arranque: una puerta alta en el piso de abajo.
    const starts = [];
    const y = rows - 1;
    for (let k = 0; k < SHAFTS; k++) {
      const l = cells[y * WORLD_COLS + k], r = cells[y * WORLD_COLS + k + 1];
      if ((l >= 0 && doorRows(rooms[l].cls).right && doorRows(rooms[l].cls).rightTop) ||
          (r >= 0 && doorRows(rooms[r].cls).left && doorRows(rooms[r].cls).leftTop)) starts.push(k);
    }
    if (!starts.length) continue;
    world.start = { shaft: starts[rand.int(starts.length)], row: y };
    // Salida: arriba del ascensor que llega más alto.
    const top = Math.min(...used.map(k => shafts[k].top));
    const candidates = used.filter(k => shafts[k].top === top);
    const shaft = candidates[rand.int(candidates.length)];
    // Celda de la salida: a la izquierda del ascensor (puerta a la derecha, D0) o a la derecha (C0).
    const leftCell = shaft, rightCell = shaft + 1;
    const useLeft = rightCell === WORLD_COLS - 1 ? true : leftCell === 0 ? true : rand() < 0.5;
    world.exit = useLeft ? { x: leftCell, cls: 'D0', shaft } : { x: rightCell, cls: 'C0', shaft };
    world.exitOpen = false;
    world.attempts = attempt + 1;
    return world;
  }
  throw new Error('torre ampliada: no se pudo armar una torre conectada');
}

// Ascensores: de la puerta más alta a la más baja de cada uno (con la salida, si está abierta).
export function shaftSpans(world) {
  const spans = Array(SHAFTS).fill(null);
  const add = (k, y) => {
    if (k < 0 || k >= SHAFTS) return;
    const s = spans[k];
    if (!s) spans[k] = { top: y, bottom: y }; else { s.top = Math.min(s.top, y); s.bottom = Math.max(s.bottom, y); }
  };
  for (let c = 0; c < world.cells.length; c++) {
    if (world.cells[c] < 0) continue;
    const x = c % WORLD_COLS, y = Math.floor(c / WORLD_COLS), d = doorRows(world.rooms[world.cells[c]].cls);
    if (d.left) add(x - 1, y);
    if (d.right) add(x, y);
  }
  if (world.exit && world.exitOpen) add(world.exit.shaft, 0);
  return spans;
}

// Dibujo del mapa de toda la torre, con el mismo formato que $FC00 (17 caracteres de 8 bytes por piso; 0 = trazo)
// y las mismas piezas del juego (tabla $B593).
export function composeBitmap(world, glyphs) {
  const bm = new Uint8Array(world.rows * ROW_BYTES).fill(0xFF);
  shaftSpans(world).forEach((s, k) => {
    if (!s) return;
    for (let y = s.top; y <= s.bottom; y++) for (let py = 0; py < 8; py++) bm[y * ROW_BYTES + (2 * k + 1) * 8 + py] &= 0xE7;
  });
  const draw = (x, y, cls, exit = false) => {
    let ptr = y * ROW_BYTES + (x > 0 ? 16 * x - 8 : 0), src, n;
    const odd = cls[1] === '1' ? 1 : 0;
    if (cls[0] === 'A') { src = odd * 0x18; n = 24; }
    else if (cls[0] === 'B') { src = 0x30 + odd * 0x18; n = 24; }
    else if (cls[0] === 'C') { src = 0x60 + odd * 0x10; n = 16; }
    else { src = 0x80 + odd * 0x10; n = 16; if (x !== 0) ptr += 8; }
    for (let i = 0; i < n; i++) bm[ptr + i] &= glyphs[src + i];
    if (exit) {   // la caja de la sala se reemplaza por la de la salida
      const box = cls[0] === 'C' ? ptr + 8 : ptr;
      for (let i = 0; i < 8; i++) bm[box + i] = (bm[box + i] | 0xFF) & EXIT_GLYPH[i];
    }
  };
  for (let c = 0; c < world.cells.length; c++) {
    if (world.cells[c] >= 0) draw(c % WORLD_COLS, Math.floor(c / WORLD_COLS), world.rooms[world.cells[c]].cls);
  }
  if (world.exit && world.exitOpen) draw(world.exit.x, 0, world.exit.cls, true);
  return bm;
}

// Caracteres del mapa que ocupa una celda (para revelar la salida).
export function cellChars(x, cls) {
  const first = x > 0 ? 2 * x - 1 : 0;
  if (cls[0] === 'D') return x > 0 ? [2 * x, 2 * x + 1] : [0, 1];
  if (cls[0] === 'C') return [first, first + 1];
  return [first, first + 1, first + 2];
}

export function installExpansion(m, { newRooms = loadNewRooms(), exitRule = 'cards', onEvent = () => {} } = {}) {
  const ram = m.bus.ram;
  checkCode(ram);
  const pristineTable = ram.slice(ROOM_TABLE, ROOM_TABLE + 64);
  const glyphs = ram.slice(GLYPHS, GLYPHS + GLYPHS_LEN);
  const robotTypes = ram.slice(ROBOT_TYPES, ROBOT_TYPES + 32);
  const slotAddrs = [];
  for (let i = 0; i < SLOT_COUNT; i++) slotAddrs.push(ram[FURNITURE_SLOTS + 2 * i] | (ram[FURNITURE_SLOTS + 2 * i + 1] << 8));

  // Las 82 salas: originales (en su lugar de la memoria) y nuevas (bytes propios, se copian a $0400 para jugarlas).
  const rooms = [];
  for (let id = 0; id < 32; id++) {
    const addr = pristineTable[2 * id] | (pristineTable[2 * id + 1] << 8);
    const room = parseRoom(ram, addr);
    rooms.push({ number: id, name: `original ${id}`, original: true, id, addr, cls: classOfId(id), type: room.type,
      liftsOffset: room.liftsOffset, furnitureOffset: room.furnitureOffset, length: room.length });
  }
  newRooms.forEach((nr, i) => {
    const cls = roomClass(nr.room);
    rooms.push({ number: 32 + i, name: nr.name, original: false, id: CANON[cls], cls, type: nr.room.type,
      base: nr.bytes.slice(), bytes: nr.bytes.slice(), lifts: liftBytes(nr.room), room: nr.room,
      liftsOffset: nr.room.liftsOffset, furnitureOffset: nr.room.furnitureOffset, length: nr.bytes.length });
  });

  const st = {
    rooms, world: null, bitmap: null, vis: null, top: 0, staged: null, current: null, exitRule,
    exitOpened: false, finished: false, games: 0, shifts: 0,
  };
  m.expansion = st;

  const engineId = i => (i === 'exit' ? CANON[st.world.exit.cls] : rooms[i].id);
  const cellRoom = (x, y) => {
    const w = st.world;
    if (y === 0 && w.exitOpen && x === w.exit.x) return 'exit';
    const i = w.cells[y * WORLD_COLS + x];
    return i >= 0 ? i : null;
  };

  function syncVisFromEngine() {
    for (let r = 0; r < WIN; r++) for (let c = 0; c < CHARS; c++) {
      if (ram[VIS + r * CHARS + c] !== BLANK) st.vis[(st.top + r) * CHARS + c] = 1;
    }
  }

  function writeWindow(display) {
    for (let r = 0; r < WIN; r++) {
      const y = st.top + r;
      for (let x = 0; x < WORLD_COLS; x++) {
        const i = cellRoom(x, y);
        ram[GRID + r * WORLD_COLS + x] = i === null ? 0xFF : engineId(i);
      }
      ram.set(st.bitmap.subarray(y * ROW_BYTES, (y + 1) * ROW_BYTES), BITMAP + r * ROW_BYTES);
      for (let c = 0; c < CHARS; c++) ram[VIS + r * CHARS + c] = st.vis[y * CHARS + c] ? GLYPH_BASE + r * CHARS + c : BLANK;
    }
    if (display) {
      ram.set(ram.subarray(BITMAP, BITMAP + WIN * ROW_BYTES), MAP_CHARS);
      for (let r = 0; r < WIN; r++) for (let c = 0; c < CHARS; c++) ram[MAP_SCREEN + 40 * (r + 1) + c] = ram[VIS + r * CHARS + c];
    }
  }

  // El truco de las llaves (src/game/keys.js): toda la torre revelada en el mapa del ascensor.
  st.revealAll = (display = true) => {
    if (!st.world) return false;
    syncVisFromEngine();
    st.vis.fill(1);
    writeWindow(display);
    return true;
  };
  // Dónde está la marca del agente en el dibujo de toda la torre (en píxeles; el sprite 6 del mapa).
  st.mapPos = () => ({ x: ram[POS_X] - X0, y: ram[POS_Y] - Y0 + 8 * st.top });
  // ¿Se está viendo el pasillo o el ascensor? (el cuadro de la última vuelta de sus bucles)
  st.shaftFrame = -1e9;

  function shiftTo(top) {
    syncVisFromEngine();
    ram[POS_Y] = (ram[POS_Y] + 8 * (st.top - top)) & 0xFF;
    st.top = top;
    st.shifts++;
    writeWindow(true);
    m.bus.write(0xD00D, ram[POS_Y]);   // marca del agente en el mapa (sprite 6), sin esperar al próximo cuadro
  }

  function maybeShift() {
    const r = (ram[POS_Y] - Y0) >> 3;
    let top = st.top;
    if (r < 2) top = Math.max(0, st.top - (2 - r));
    else if (r > 3) top = Math.min(st.world.rows - WIN, st.top + (r - 3));
    if (top !== st.top) shiftTo(top);
  }

  function saveStaging() {
    if (!st.staged) return;
    st.staged.bytes.set(ram.subarray(STAGING, STAGING + st.staged.length));
    st.staged = null;
  }

  function exitReady() {
    if (st.exitRule === 'always') return true;
    return st.exitRule === 'pieces' ? ram[PIECES_FOUND] >= 36 : ram[SOLVED] >= 9;
  }

  // Abre la salida en la torre: la sala del piso 0, el ascensor alargado hasta ahí y los dos ya revelados en el mapa
  // (para que se vea adónde ir).
  function placeExit() {
    const w = st.world;
    const before = shaftSpans(w)[w.exit.shaft].top;
    w.exitOpen = true;
    st.exitOpened = true;
    st.bitmap = composeBitmap(w, glyphs);
    for (const c of cellChars(w.exit.x, w.exit.cls)) st.vis[c] = 1;
    for (let y = 0; y <= before; y++) st.vis[y * CHARS + 2 * w.exit.shaft + 1] = 1;
  }

  function openExit(display) {
    const w = st.world;
    syncVisFromEngine();
    placeExit();
    writeWindow(display);
    // Si el agente está parado en el tope de ese ascensor, el juego lo tiene marcado ($1D) y no lo deja subir: el
    // ascensor ahora sigue hasta la salida.
    if (ram[POS_X] === X0 + 16 * w.exit.shaft) ram[0x1D] = 0;
    onEvent({ type: 'exit-open', rule: st.exitRule });
  }

  function checkExit(display) {
    if (!st.world || st.world.exitOpen || st.finished || !exitReady()) return;
    openExit(display);
  }

  // ---- ganchos ----
  m.addHook(HOOKS.init, () => {
    saveStaging();
    ram.set(pristineTable, ROOM_TABLE);
    ram[LIFT_LISTS + 2 * EXTRA_SLOT] = ram[LIFT_LISTS + 2 * EXTRA_SLOT + 1] = 0xFF;
    ram[LIFT_BACKUPS + 2 * EXTRA_SLOT] = ram[LIFT_BACKUPS + 2 * EXTRA_SLOT + 1] = 0xFF;
    st.world = null; st.current = null; st.finished = false; st.exitOpened = false;
  });

  m.addHook(HOOKS.afterMap, () => {
    // Semilla: el mapa que acaba de armar el juego (cambia en cada partida según el momento de llegada).
    let seed = 0x9E3779B9 ^ (ram[0xEB] << 8 | ram[0xEC]) ^ (st.games * 0x85EBCA6B);
    for (let a = 0xFFCC; a < 0xFFEC; a++) seed = Math.imul(seed ^ ram[a], 0x01000193) >>> 0;
    for (let a = GRID; a < GRID + 54; a++) seed = Math.imul(seed ^ ram[a], 0x01000193) >>> 0;
    st.seed = seed >>> 0;
    st.rand = rng(st.seed);
    st.games++;
    for (const r of rooms) if (!r.original) r.bytes = r.base.slice();
    st.world = buildWorld(rooms, st.rand);
    st.bitmap = composeBitmap(st.world, glyphs);
    st.vis = new Uint8Array(st.world.rows * CHARS);
    st.top = st.world.rows - WIN;
    if (st.exitRule === 'always') placeExit();   // opción "más fácil": la puerta está desde el principio
    writeWindow(false);
    ram[POS_X] = X0 + 16 * st.world.start.shaft;
    ram[POS_Y] = Y0 + 8 * (st.world.start.row - st.top);
  });

  // El original siempre empieza arriba de todo del ascensor 0, y la inicialización dibuja el tope del ascensor y
  // marca que no se puede subir ($3998: JSR $7857, $1D = 1). En la torre se empieza abajo: si el ascensor sigue
  // hacia arriba, ese paso se saltea.
  m.addHook(HOOKS.shaftTop, () => {
    if (!st.world) return;
    const span = shaftSpans(st.world)[st.world.start.shaft];
    if (span && span.top < st.world.start.row) m.cpu.pc = HOOKS.shaftTop + 3;
  });

  m.addHook(HOOKS.afterSetup, () => {
    const rand = st.rand;
    // Robots de las salas nuevas: el mismo sorteo que $B07E (tabla $2212; con orbe, la segunda mitad).
    for (const r of rooms) {
      if (r.original) continue;
      const p = r.room;
      let off = 4 + 3 * p.platforms.length + 1 + 3 * p.doors.length + 1 + 6;
      for (let k = 0; k < p.robots.length; k++, off += 3) r.bytes[off] = robotTypes[rand.int(32) | (p.orb ? 0x10 : 0)];
    }
    // Muebles: los 128 lugares del original y los de las salas nuevas, todos vacíos; después 36 piezas, 18 siestas
    // y 18 reinicios de plataformas en lugares al azar (el original: 9 y 9 en 32 salas).
    const slots = slotAddrs.map(a => ({ buf: ram, at: a }));
    for (const r of rooms) {
      if (r.original) continue;
      r.room.furniture.forEach((f, k) => {
        if (!NOT_SEARCHABLE.has(f.type) && !SPECIAL_CONTENT.has(f.content)) slots.push({ buf: r.bytes, at: r.furnitureOffset + 4 * k + 3, room: r });
      });
    }
    for (const s of slots) s.buf[s.at] = 0xFF;
    const free = rand.shuffle(slots.slice());
    const put = v => { const s = free.pop(); s.buf[s.at] = v; };
    for (let piece = 0; piece < 36; piece++) put(piece);
    for (let k = 0; k < 18; k++) { put(0xFC); put(0xFD); }
    st.slots = slots.length;
  });

  m.addHook(HOOKS.rideUp, () => { st.shaftFrame = m.framesDone; maybeShift(); checkExit(true); });
  m.addHook(HOOKS.rideDown, () => { st.shaftFrame = m.framesDone; maybeShift(); checkExit(true); });
  m.addHook(HOOKS.corridor, () => { st.shaftFrame = m.framesDone; checkExit(true); });
  m.addHook(HOOKS.pocket, () => { st.shaftFrame = -1e9; checkExit(false); });

  let typeCell = 0;
  m.addHook(HOOKS.typeCell, () => { typeCell = m.cpu.y; });
  m.addHook(HOOKS.typeRead, () => {
    if (!st.world) return;
    const i = cellRoom(typeCell % WORLD_COLS, st.top + Math.floor(typeCell / WORLD_COLS));
    if (i === null) return;
    const a = i === 'exit' ? 7 : rooms[i].type;
    const cpu = m.cpu;
    cpu.a = a;
    cpu.p = (cpu.p & ~0x82) | (a === 0 ? 0x02 : 0) | (a & 0x80);
    cpu.pc = 0x7900;
  });

  m.addHook(HOOKS.enterRoom, () => {
    if (!st.world) return;
    const cell = m.cpu.y, id = m.cpu.a;
    const i = cellRoom(cell % WORLD_COLS, st.top + Math.floor(cell / WORLD_COLS));
    saveStaging();
    if (i === 'exit') {
      st.finished = true;
      onEvent({ type: 'exit-reached' });
      m.cpu.sp = 0xFF;
      m.cpu.pc = ENDING;
      return;
    }
    if (i === null) return;
    const r = rooms[i];
    st.current = r;
    if (r.original) {
      ram[ROOM_TABLE + 2 * id] = r.addr & 0xFF; ram[ROOM_TABLE + 2 * id + 1] = r.addr >> 8;
      return;
    }
    ram.set(r.bytes, STAGING);
    ram.set(r.lifts, STAGING_BACKUP);
    ram[ROOM_TABLE + 2 * id] = STAGING & 0xFF; ram[ROOM_TABLE + 2 * id + 1] = STAGING >> 8;
    const lifts = STAGING + r.liftsOffset;
    ram[LIFT_LISTS + 2 * EXTRA_SLOT] = lifts & 0xFF; ram[LIFT_LISTS + 2 * EXTRA_SLOT + 1] = lifts >> 8;
    ram[LIFT_BACKUPS + 2 * EXTRA_SLOT] = STAGING_BACKUP & 0xFF; ram[LIFT_BACKUPS + 2 * EXTRA_SLOT + 1] = STAGING_BACKUP >> 8;
    st.staged = r;
  });

  // Terminal de seguridad: muestra el número de sala de la torre (originales 0-31, nuevas 32-81).
  m.addHook(HOOKS.terminal, () => { if (st.current) m.cpu.a = st.current.number; });
  // La terminal guarda la memoria de color en $0400-$07FF ($9D3A) y la repone desde ahí al cerrar ($9E7C): pisaría la
  // sala nueva que se juega y la copia de sus plataformas. Mientras la terminal está abierta, su copia de los colores
  // queda aparte y la sala vuelve a su lugar (así "reiniciar plataformas" lee la sala de verdad); al cerrar se
  // intercambian otra vez para que el juego reponga los colores, y después vuelve la sala.
  let underTerminal = null, terminalColors = null;
  m.addHook(HOOKS.termSave, () => { underTerminal = ram.slice(STAGING, 0x0800); });
  m.addHook(HOOKS.termSaved, () => {
    if (!underTerminal) return;
    terminalColors = ram.slice(STAGING, 0x0800);
    ram.set(underTerminal, STAGING);
  });
  m.addHook(HOOKS.termRestore, () => {
    if (!terminalColors) return;
    underTerminal = ram.slice(STAGING, 0x0800);
    ram.set(terminalColors, STAGING);
  });
  m.addHook(HOOKS.termRestored, () => {
    if (terminalColors && underTerminal) ram.set(underTerminal, STAGING);
    underTerminal = terminalColors = null;
  });
  // "Reiniciar plataformas" desde la terminal ($A0F5) dibuja las plataformas en la pantalla guardada ($C1xx) y sus
  // colores en la copia de colores: el puntero ($14) apunta a $D8xx + $2C00 = $04xx ($A177). Esa copia ahora está
  // aparte, así que el color va ahí y el STA ($14),Y se saltea (si no, caería sobre la sala).
  st.terminalColorWrites = 0;
  for (const at of HOOKS.liftColor) {
    m.addHook(at, () => {
      if (!terminalColors) return;
      const to = ((ram[0x14] | ram[0x15] << 8) + m.cpu.y) & 0xFFFF;
      if (to < STAGING || to >= 0x0800) return;
      terminalColors[to - STAGING] = m.cpu.a;
      st.terminalColorWrites++;
      m.cpu.pc = (at + 2) & 0xFFFF;
    });
  }

  st.saveStaging = saveStaging;
  // Vuelve a dibujar la torre y la ventana (pruebas y herramientas que cambian st.world a mano).
  st.rebuild = (display = true) => { syncVisFromEngine(); st.bitmap = composeBitmap(st.world, glyphs); writeWindow(display); };
  st.summary = () => summary(m);
  return st;
}

// Resumen para la interfaz y las pruebas.
export function summary(m) {
  const st = m.expansion;
  if (!st || !st.world) return null;
  const ram = m.bus.ram;
  const row = st.top + ((ram[POS_Y] - Y0) >> 3);
  return {
    rooms: st.rooms.length, rows: st.world.rows, top: st.top, row, exitOpen: st.world.exitOpen,
    current: st.current ? st.current.number : null, rule: st.exitRule,
    solved: ram[SOLVED], piecesFound: ram[PIECES_FOUND],
  };
}
