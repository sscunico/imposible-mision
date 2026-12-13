// Torre ampliada (src/game/expansion.js): 50 salas nuevas, mapa del ascensor que se desplaza y puerta de salida.
// Partidas reales desde la imagen de arranque, con el código del juego corriendo en el emulador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import {
  installExpansion, loadNewRooms, shaftSpans, composeBitmap, summary, STAGING, STAGING_BACKUP, WORLD_ROWS,
} from '../src/game/expansion.js';
import { parseRoom, encodeRoom, roomClass, liftBytes } from '../src/game/room-format.js';
import { fromRoom, validate } from '../tools/rooms/model.mjs';
import { CLASS_PLAN } from '../tools/rooms/generate.mjs';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const hold = (m, bits, n) => { m.joy2 = bits; frames(m, n); m.joy2 = 0; };
const STATUS_ROW = 0x28, GRID = 0xFF96, BITMAP = 0xFC00, MAP_CHARS = 0x5C50;

function game({ phase = 0, mods = {}, exitRule = 'cards', beforeStart = null } = {}) {
  const m = bootSnapshot(phase);
  applyMods(m, { noRobotDeath: true, infiniteTime: true, ...mods });
  const events = [];
  const st = installExpansion(m, { exitRule, onEvent: e => events.push(e.type) });
  if (beforeStart) {   // justo después de armar la torre ($3992), antes de dibujar el ascensor
    let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
    beforeStart(m, st);
  }
  frames(m, 300); hold(m, JOY.FIRE, 10); frames(m, 300);
  return { m, st, ram: m.bus.ram, events };
}

test('Las 50 salas nuevas: formato del juego, clases previstas y recorrido validado', () => {
  const rooms = loadNewRooms();
  assert.equal(rooms.length, 50);
  const classes = {};
  for (const nr of rooms) {
    const { bytes } = encodeRoom(nr.room);
    assert.deepEqual([...bytes], [...nr.bytes], `${nr.name}: se vuelve a escribir igual`);
    assert.ok(nr.bytes.length <= 0x200, `${nr.name}: entra en $0400-$05FF`);
    const cls = roomClass(nr.room);
    classes[cls] = (classes[cls] || 0) + 1;
    const v = validate(fromRoom(nr.room, cls), { maxTrapped: 0.12 });
    assert.ok(v.ok, `${nr.name}: ${v.errors.join(' | ')}`);
    assert.ok(nr.room.furniture.some(f => f.type === 0x02), `${nr.name}: tiene terminal de seguridad`);
    assert.ok(nr.room.furniture.filter(f => f.type !== 0x02).length >= 4, `${nr.name}: al menos 4 muebles para revisar`);
  }
  const plan = {}; for (const c of CLASS_PLAN) plan[c] = (plan[c] || 0) + 1;
  assert.deepEqual(classes, plan);
});

test('La torre: 82 salas una vez cada una, ascensores conectados, se empieza abajo y el ascensor sube', () => {
  const { m, st, ram } = game();
  const w = st.world;
  assert.equal(w.rows, WORLD_ROWS);
  const placed = [...w.cells].filter(i => i >= 0).sort((a, b) => a - b);
  assert.deepEqual(placed, [...Array(82).keys()], 'cada sala en una celda');
  for (let x = 0; x < 9; x++) assert.equal(w.cells[x], -1, 'el piso 0 queda libre para la salida');
  for (let c = 0; c < w.cells.length; c++) {
    if (w.cells[c] < 0) continue;
    const k = st.rooms[w.cells[c]].cls[0];
    if (c % 9 === 0) assert.equal(k, 'D', 'columna 0: puerta a la derecha');
    if (c % 9 === 8) assert.equal(k, 'C', 'columna 8: puerta a la izquierda');
  }
  // Ascensores conectados: cada sala de dos puertas une los dos que toca.
  const parent = [...Array(8).keys()];
  const find = s => (parent[s] === s ? s : (parent[s] = find(parent[s])));
  for (let c = 0; c < w.cells.length; c++) {
    if (w.cells[c] < 0) continue;
    const k = st.rooms[w.cells[c]].cls[0];
    if (k === 'A' || k === 'B') parent[find(c % 9 - 1)] = find(c % 9);
  }
  const used = shaftSpans(w).map((s, k) => (s ? k : -1)).filter(k => k >= 0);
  assert.ok(used.every(k => find(k) === find(w.start.shaft)), 'todos los ascensores se alcanzan desde el arranque');
  assert.ok(used.includes(w.exit.shaft), 'la salida queda sobre un ascensor alcanzable');
  assert.equal(w.start.row, WORLD_ROWS - 1);
  assert.equal(summary(m).row, WORLD_ROWS - 1);
  assert.equal(st.top, WORLD_ROWS - 6);
  assert.equal(ram[0x1D], 0, 'el ascensor del arranque no está marcado como tope');
  const y0 = ram[STATUS_ROW];
  hold(m, JOY.UP, 60);
  assert.ok(ram[STATUS_ROW] < y0, 'sube');
});

test('El mapa del ascensor se desplaza con el agente y siempre muestra la parte de la torre que corresponde', () => {
  const { m, st, ram } = game();
  const glyphs = ram.slice(0xB593, 0xB593 + 0xA0);
  const world = composeBitmap(st.world, glyphs);
  const span = shaftSpans(st.world)[st.world.start.shaft];
  const tops = new Set([st.top]);
  m.joy2 = JOY.UP;
  for (let i = 0; i < 2000 && !ram[0x1D]; i++) {
    m.runFrame();
    if (i % 25 === 0) {
      tops.add(st.top);
      const r = summary(m).row - st.top;
      if (st.top > 0 && st.top < WORLD_ROWS - 6) assert.ok(r >= 2 && r <= 3, `el agente queda en los pisos del medio (${r})`);
      for (let row = 0; row < 6; row++) {
        const y = st.top + row;
        assert.deepEqual([...ram.slice(BITMAP + row * 0x88, BITMAP + (row + 1) * 0x88)], [...world.slice(y * 0x88, (y + 1) * 0x88)]);
        for (let x = 0; x < 9; x++) {
          const i2 = st.world.cells[y * 9 + x];
          assert.equal(ram[GRID + row * 9 + x] !== 0xFF, i2 >= 0, 'la celda del motor coincide con la torre');
        }
      }
      assert.deepEqual([...ram.slice(MAP_CHARS, MAP_CHARS + 6 * 0x88)], [...ram.slice(BITMAP, BITMAP + 6 * 0x88)], 'lo que se ve es el mapa');
    }
  }
  m.joy2 = 0;
  assert.equal(summary(m).row, span.top, 'llega al piso más alto de su ascensor');
  assert.ok(tops.size >= Math.min(6, WORLD_ROWS - 6 - Math.max(0, span.top - 2)), `el mapa se corrió (${[...tops]})`);
  assert.ok(st.shifts > 0);
});

test('Una sala nueva se juega desde $0400 y conserva su estado al salir y volver', () => {
  let swapped = null;
  const { m, st, ram } = game({
    beforeStart: (mm, s) => {
      const w = s.world, here = w.start.row * 9 + w.start.shaft + 1;   // a la derecha del ascensor del arranque
      // Una sala nueva con puerta izquierda alta (la del arranque) va en esa celda.
      const ni = s.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0');
      const other = w.cells.indexOf(ni);
      [w.cells[other], w.cells[here]] = [w.cells[here], ni];
      s.rebuild(false);
      swapped = ni;
    },
  });
  const room = st.rooms[swapped];
  hold(m, JOY.RIGHT, 400); frames(m, 60);
  assert.equal(st.current, room, 'entró a la sala nueva');
  assert.equal(st.staged, room);
  const id = ram[0x7E];
  assert.equal(ram[0x0E70 + 2 * id] | (ram[0x0E71 + 2 * id] << 8), STAGING, 'el juego la lee de $0400');
  assert.deepEqual([...ram.slice(STAGING, STAGING + room.length)], [...room.bytes]);
  assert.deepEqual([...ram.slice(STAGING_BACKUP, STAGING_BACKUP + room.lifts.length)], [...liftBytes(room.room)]);
  assert.equal(ram[0x2014] | (ram[0x2015] << 8), STAGING + room.liftsOffset, 'plataformas en la tabla de reinicios ($1FDA)');
  assert.equal(ram[0x2050] | (ram[0x2051] << 8), STAGING_BACKUP);
  // Un mueble revisado ($F0) queda así en la sala aunque se salga.
  const at = STAGING + room.furnitureOffset + 3;
  ram[at] = 0xF0;
  st.saveStaging();
  assert.equal(room.bytes[room.furnitureOffset + 3], 0xF0);
  assert.equal(st.staged, null);
});

test('Con las 9 tarjetas aparece la puerta arriba de todo y al cruzarla termina con MISIÓN CUMPLIDA', () => {
  const { m, st, ram, events } = game({
    mods: { spanishTexts: true },
    beforeStart: (mm, s) => {   // se arranca en el ascensor de la salida, para no recorrer la torre entera
      const w = s.world, k = w.exit.shaft, sp = shaftSpans(w)[k];
      w.start = { shaft: k, row: sp.bottom };
      s.top = Math.min(w.rows - 6, Math.max(0, sp.bottom - 5));
      s.rebuild(false);
      mm.bus.ram[0x27] = 0x6B + 16 * k; mm.bus.ram[0x28] = 0xB8 + 8 * (sp.bottom - s.top);
    },
  });
  assert.equal(st.world.exitOpen, false);
  m.joy2 = JOY.UP;
  for (let i = 0; i < 3000 && !ram[0x1D]; i++) {
    m.runFrame();
    if (i === 200) {
      assert.equal(st.world.exitOpen, false, 'con 8 tarjetas no hay puerta');
      ram[0xD8] = 9;
    }
  }
  m.joy2 = 0; frames(m, 20);
  assert.deepEqual(events, ['exit-open']);
  assert.equal(st.world.exitOpen, true);
  assert.equal(summary(m).row, 0, 'el ascensor llega al piso 0');
  hold(m, st.world.exit.cls === 'D0' ? JOY.LEFT : JOY.RIGHT, 300);
  assert.deepEqual(events, ['exit-open', 'exit-reached']);
  frames(m, 900);
  const screen = ram.slice(0x4000, 0x43E8);
  const word = [...'CUMPLIDA'].map(c => 0x71 + c.charCodeAt(0) - 65);
  const has = screen.some((_, i) => word.every((v, k) => screen[i + k] === v));
  assert.ok(has, 'la pantalla final dice MISIÓN CUMPLIDA');
  assert.notEqual(ram[0xD4], 6, 'no terminó por tiempo');
});

test('Con la otra regla la puerta aparece al encontrar las 36 piezas', () => {
  const { m, st, ram, events } = game({ exitRule: 'pieces' });
  ram[0xD8] = 9; frames(m, 10);
  assert.equal(st.world.exitOpen, false, 'las tarjetas no alcanzan');
  ram[0xD6] = 36; frames(m, 10);
  assert.equal(st.world.exitOpen, true);
  assert.deepEqual(events, ['exit-open']);
});

test('Las 36 piezas, 18 siestas y 18 reinicios se reparten entre las 82 salas', () => {
  const { st, ram } = game();
  const counts = new Map();
  const add = v => counts.set(v, (counts.get(v) || 0) + 1);
  for (const r of st.rooms) {
    const bytes = r.original ? ram.slice(r.addr, r.addr + r.length) : r.bytes;
    parseRoom(bytes, 0).furniture.forEach(f => add(f.content));
  }
  for (let p = 0; p < 36; p++) assert.equal(counts.get(p), 1, `pieza ${p}`);
  assert.equal(counts.get(0xFC), 18);
  assert.equal(counts.get(0xFD), 18);
  assert.equal(counts.get(0xFE), 1, 'la terminal de Elvin sigue en su sala');
  const inNew = st.rooms.filter(r => !r.original).some(r => parseRoom(r.bytes, 0).furniture.some(f => f.content < 36));
  assert.ok(inNew, 'hay piezas en salas nuevas');
});

test('RESTORE arma otra torre y repone las tablas del juego', () => {
  const { m, st, ram } = game();
  const first = st.world;
  ram[0x0E70] = 0x00; ram[0x0E71] = 0x04;   // como si se hubiera entrado a una sala nueva con número $00
  m.pressRestore();
  frames(m, 300); hold(m, JOY.FIRE, 10); frames(m, 300);
  assert.notEqual(st.world, first);
  assert.notDeepEqual([...st.world.cells], [...first.cells], 'la torre cambió');
  assert.equal(ram[0x0E70] | (ram[0x0E71] << 8), 0x15BA, 'la sala $00 vuelve a su lugar');
  assert.equal(summary(m).row, WORLD_ROWS - 1);
});

test('Si el ascensor ya estaba en su tope cuando aparece la puerta, sigue subiendo hasta la salida', () => {
  const { m, st, ram } = game({
    beforeStart: (mm, s) => {
      const w = s.world, k = w.exit.shaft, sp = shaftSpans(w)[k];
      w.start = { shaft: k, row: sp.bottom };
      s.top = Math.min(w.rows - 6, Math.max(0, sp.bottom - 5));
      s.rebuild(false);
      mm.bus.ram[0x27] = 0x6B + 16 * k; mm.bus.ram[0x28] = 0xB8 + 8 * (sp.bottom - s.top);
    },
  });
  const top = shaftSpans(st.world)[st.world.exit.shaft].top;
  m.joy2 = JOY.UP;
  for (let i = 0; i < 3000 && !ram[0x1D]; i++) m.runFrame();
  m.joy2 = 0; frames(m, 20);
  assert.equal(summary(m).row, top, 'parado en el tope de su ascensor');
  ram[0xD8] = 9; frames(m, 10);
  assert.equal(st.world.exitOpen, true);
  m.joy2 = JOY.UP;
  for (let i = 0; i < 1500 && summary(m).row > 0; i++) m.runFrame();
  m.joy2 = 0;
  assert.equal(summary(m).row, 0, 'llega al piso de la salida sin bajar antes');
});

test('Opción más fácil: la puerta de salida está abierta desde el principio', () => {
  const { st, events } = game({ exitRule: 'always' });
  const w = st.world;
  assert.equal(w.exitOpen, true);
  assert.equal(shaftSpans(w)[w.exit.shaft].top, 0, 'el ascensor de la salida llega al piso 0');
  const chars = w.exit.cls === 'D0' ? [2 * w.exit.x, 2 * w.exit.x + 1] : [2 * w.exit.x - 1, 2 * w.exit.x];
  for (const c of chars) assert.equal(st.vis[c], 1, 'la salida ya se ve en el mapa');
  assert.deepEqual(events, [], 'no hay aviso: ya estaba');
});
