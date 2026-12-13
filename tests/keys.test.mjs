// Las llaves de colores y la puerta (src/game/keys.js): el dibujo de la llave y de la puerta, dónde se esconden, el
// cartel al revisar el mueble (con el color pintado encima), las llavecitas de arriba, la puerta con sus tres
// cerraduras y el final ("MISIÓN CUMPLIDA"). Partidas reales desde la imagen de arranque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid } from '../src/game/android.js';
import { installCast } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installTerminal } from '../src/game/terminal.js';
import { installFreedom } from '../src/game/freedom.js';
import {
  installKeys, keyPicture, keyBytes, doorPixels, doorSpots, KEY_COLORS, KEY_IDS, KEY_W, KEY_H, DOOR_W, DOOR_H, PLATE_ROWS,
  HUD, INSERT, OPEN, REACH, CHEAT_MAP,
} from '../src/game/keys.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const W = PAL.VISIBLE_W, OX = 32, OY = 35;
const until = (m, pred, max = 1500) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };

// La sala de siempre (a la derecha del ascensor del arranque), con los que se pidan, las tarjetas y las llaves.
function keysGame({ tuerca = false, terminal = false, kind = 'C0:2', spanishTexts = false, cheat = false } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true, spanishTexts });
  const events = [];
  const onEvent = e => events.push(e);
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent });
  const cast = installCast(m, an, { onEvent });
  const crew = installCrew(m, an, cast, { onEvent });
  const term = terminal ? installTerminal(m, { onEvent }) : null;
  const F = installFreedom(m, an, cast, crew, { onEvent });
  const K = installKeys(m, an, cast, crew, { onEvent, cheat });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && `${r.cls}:${r.room.robots.length}` === kind);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (k === 'tuerca' && tuerca) cast.hosts[k].add(number); }
  an.hosts.delete(number);
  an.mem.introduced = true;
  an.firstRoomHost = false;
  return { m, st, an, cast, crew, term, F, K, room: st.rooms[ni], events, ram: m.bus.ram };
}
function enter(m, cast) {
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
}
function walkTo(m, an, x) {
  for (let t = 0; t < 600 && Math.abs(an.agentState().x - x) >= 3; t++) { m.joy2 = an.agentState().x < x ? JOY.RIGHT : JOY.LEFT; m.runFrame(); }
  m.joy2 = 0; frames(m, 5);
}
const noRobots = m => { m.bus.ram[0x54] = 0xFF; m.vic.write(0x15, m.vic.regs[0x15] & ~0x70); };
// La puerta en esta sala, en el lugar más cercano al agente (en su piso).
function doorHere(m, an, cast, K) {
  const ag = an.agentState();
  const spots = doorSpots(an.roomInfo(cast.room)).filter(s => s.row === ag.row).sort((a, b) => Math.abs(a.cx - ag.x) - Math.abs(b.cx - ag.x));
  assert.ok(spots.length, 'hay lugar para la puerta en el piso del agente');
  K.door = { room: cast.room.number, ...spots[0] };
  return K.door;
}
const press = (m, bits = JOY.UP) => { m.joy2 = bits; frames(m, 3); m.joy2 = 0; };

test('La llave: 48 x 24 (6 x 3 caracteres del cartel), con el ojo, la caña y los dientes; los bytes como los del cartel', () => {
  const pic = keyPicture();
  assert.equal(pic.length, KEY_H);
  for (const row of pic) assert.equal(row.length, KEY_W);
  const count = ch => pic.join('').split('').filter(c => c === ch).length;
  assert.ok(count('#') > 120 && count('o') + count('h') > 250, `borde ${count('#')}, adentro ${count('o') + count('h')}`);
  assert.ok(count('h') > 10, 'tiene brillo');
  // El agujero del ojo (en el medio de la argolla) es papel; la caña, de punta a punta.
  assert.equal(pic[12][12], '.');
  assert.notEqual(pic[11][40], '.');
  const b = keyBytes();
  assert.equal(b.length, 144);
  for (const [g, x, y] of [[0, 0, 0], [8, 16, 8], [17, 40, 16]]) {
    for (let r = 0; r < 8; r++) {
      let v = 0;
      for (let c = 0; c < 8; c++) if (pic[y + r][x + c] !== '.') v |= 0x80 >> c;
      assert.equal(b[8 * g + r], v, `carácter ${g}, fila ${r}`);
    }
  }
  assert.deepEqual(KEY_IDS, ['roja', 'verde', 'azul']);
  assert.equal(new Set(KEY_COLORS.map(k => k.fill)).size, 3, 'tres colores distintos');
});

test('La puerta: 22 x 36, tres cerraduras de colores (el ojo blanco con su llave), la lamparita y las hojas que se corren', () => {
  const closed = doorPixels({ locks: [false, false, false], lamp: 2, open: 0 });
  assert.equal(closed.length, DOOR_H);
  for (const row of closed) assert.equal(row.length, DOOR_W);
  assert.equal(closed[1][10], 2, 'la lamparita');
  KEY_COLORS.forEach((k, i) => {
    assert.equal(closed[PLATE_ROWS[i]][10], k.fill, `la cerradura ${k.id}`);
    assert.equal(closed[PLATE_ROWS[i] + 2][10], 0, 'el ojo, negro');
  });
  const one = doorPixels({ locks: [false, true, false] });
  assert.equal(one[PLATE_ROWS[1] + 2][10], 1, 'con su llave, el ojo blanco');
  assert.equal(one[PLATE_ROWS[0] + 2][10], 0);
  // Abierta: en el medio, la luz; las cerraduras se fueron con las hojas.
  const open = doorPixels({ locks: [true, true, true], lamp: 13, open: 1 });
  for (let y = 8; y < 34; y++) assert.ok([1, 7].includes(open[y][10]) && [1, 7].includes(open[y][11]), `fila ${y}: luz`);
  assert.equal(open[1][10], 13);
  // Las esquinas de arriba no se pintan (la lamparita es angosta).
  assert.equal(closed[0][0], -1);
});

test('Dónde va la puerta: parada en un piso, con lugar arriba, sin muebles al lado y lejos de los ascensores', () => {
  const { m, an, cast } = keysGame();
  enter(m, cast);
  const info = an.roomInfo(cast.room), solid = info.grid.solid;
  const spots = doorSpots(info);
  assert.ok(spots.length > 0, 'en esta sala hay lugar');
  for (const s of spots) {
    for (let x = s.col - 1; x <= s.col + 3; x++) assert.ok(solid[s.row][x], 'el piso');
    for (let y = s.row - 5; y < s.row; y++) for (let x = s.col - 1; x <= s.col + 3; x++) assert.ok(!solid[y][x], 'arriba, libre');
    for (const f of info.furniture) {
      const rows = f.row <= s.row - 1 && f.row + f.h - 1 >= s.row - 5, cols = f.col <= s.col + 5 && f.col + f.w - 1 >= s.col - 3;
      assert.ok(!(rows && cols), 'ningún mueble al lado');
    }
    assert.equal(s.y0 + DOOR_H, 8 * s.row, 'parada en el piso');
  }
});

test('Las llaves se esconden en tres salas distintas de la torre; la puerta, en otra, que no es de los dos pisos de abajo', () => {
  const { m, st, cast, K, events } = keysGame();
  enter(m, cast);
  const e = events.find(x => x.type === 'keys-hidden');
  assert.ok(e, 'se escondieron');
  const rooms = Object.values(e.rooms);
  assert.equal(rooms.length, 3);
  assert.equal(new Set(rooms).size, 3, 'en salas distintas');
  assert.ok(K.door && !rooms.includes(K.door.room), 'la puerta, en otra sala');
  const c = st.world.cells.indexOf(K.door.room);
  assert.ok(Math.floor(c / 9) < st.world.rows - 2, 'no está en los dos pisos de abajo');
  const spots = doorSpots(m.android.roomInfo(st.rooms[K.door.room]));
  assert.ok(spots.some(s => s.row === K.door.row && s.col === K.door.col), 'en un lugar válido de su sala');
  // Ninguna con una tarjeta de liberar que todavía no tiene mueble.
  for (const r of rooms) assert.ok(![...m.freedom.rooms.values()].includes(r));
});

test('Al revisar el mueble que tiene una llave sale su cartel, pintado del color de la llave; queda arriba a la derecha', () => {
  const { m, an, cast, K, ram, events } = keysGame();
  enter(m, cast);
  frames(m, 30);
  const ag = an.agentState(), info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(x => x.floor === ag.row && x.cat && x.type !== 2);
  assert.ok(k >= 0, 'un mueble en el piso del agente');
  const f = info.furniture[k];
  ram[0x4F5A + 6 * k] = 0xFF;
  K.spots.set(cast.room.number, [{ color: 'verde', k }]);
  assert.equal(an.keyAt(k), 'verde', 'Tuerca lo sabe');
  walkTo(m, an, 8 * f.col + 4 * f.w);
  const nothing = an.mem.nothing;
  m.joy2 = JOY.UP;
  until(m, () => events.some(e => e.type === 'key-found'), 300);
  frames(m, 20);
  assert.ok(events.some(e => e.type === 'key-found' && e.color === 'verde'), 'la encontró');
  // El juego invirtió los caracteres al dibujar el cartel (como con las claves).
  const want = keyBytes();
  let same = 0;
  for (let i = 0; i < 144; i++) if (ram[0x5000 + i] === (want[i] ^ 0xFF)) same++;
  assert.equal(same, 144, 'el dibujo de la llave en los caracteres del cartel');
  // Lo de adentro, del color de la llave, justo sobre el dibujo del cartel.
  const p = K.posterPicture();
  assert.ok(p, 'el cartel está en la pantalla');
  const pic = keyPicture(), green = KEY_COLORS[1];
  let fill = 0, inside = 0;
  for (let y = 0; y < KEY_H; y++) for (let x = 0; x < KEY_W; x++) {
    const c = m.frontFrame[(p.y + y) * W + p.x + x];
    if (pic[y][x] === 'o') { inside++; if (c === green.fill) fill++; }
    if (pic[y][x] === '.') assert.equal(c, 1, `(${x}, ${y}): papel blanco`);
  }
  assert.equal(fill, inside, 'pintada de verde');
  assert.ok(K.held.has('verde'));
  assert.equal(an.mem.nothing, nothing, 'no cuenta como "nada"');
  m.joy2 = 0;
  frames(m, 30);
  assert.equal(ram[0x4F5A + 6 * k], 0xF0, 'el mueble quedó revisado');
  assert.equal(K.poster, null, 'el cartel se borró');
  assert.equal(an.keyAt(k), null);
  // La llavecita de arriba: llena la verde (con su borde negro); de las otras, sólo el borde.
  const icon = i => { const out = []; for (let y = -1; y <= 5; y++) for (let x = -1; x <= 11; x++) out.push(m.frontFrame[(OY + HUD.y + y) * W + OX + HUD.x[i] + x]); return out; };
  assert.ok(icon(1).filter(c => c === green.fill).length >= 15, 'la verde, llena');
  assert.ok(icon(1).filter(c => c === 0).length >= 15, 'con borde negro');
  assert.equal(icon(0).filter(c => c === KEY_COLORS[0].fill).length, 0, 'la roja, vacía');
  assert.ok(icon(0).filter(c => c === 0).length >= 15, 'el borde de la que falta');
});

test('Frente a la puerta sin llaves no se abre: titila y avisa cuáles faltan', () => {
  const { m, an, cast, K, events } = keysGame();
  enter(m, cast);
  noRobots(m);
  const D = doorHere(m, an, cast, K);
  frames(m, 5);
  // Se pinta sólo sobre el fondo de la sala.
  const bg = m.vic.regs[0x21] & 15;
  let painted = 0;
  for (let y = 0; y < DOOR_H; y++) for (let x = 0; x < DOOR_W; x++) {
    const p = (OY + D.y0 + y) * W + OX + D.x0 + x;
    if (m.frontFrame[p] !== m.vic.frame[p]) { painted++; assert.equal(m.vic.frame[p], bg, 'sólo sobre el fondo'); }
  }
  assert.ok(painted > 400, `la puerta se ve (${painted} píxeles)`);
  walkTo(m, an, D.cx);
  assert.ok(Math.abs(an.agentState().x - D.cx) <= REACH && K.nearDoor(), 'frente a la puerta');
  press(m);
  frames(m, 5);
  const e = events.find(x => x.type === 'keys-door-locked');
  assert.ok(e, 'no se abrió');
  assert.deepEqual(e.missing, ['roja', 'verde', 'azul']);
  assert.equal(K.denyText(), 'FALTAN 3: ROJA, VERDE, AZUL');
  assert.equal(K.anim, null);
  assert.ok(!K.opened);
  // Una sola vez por cada vez que se empuja (no se repite mientras se mantiene apretado).
  m.joy2 = JOY.UP; frames(m, 30); m.joy2 = 0; frames(m, 3);
  assert.equal(events.filter(x => x.type === 'keys-door-locked').length, 2);
});

test('Con las tres llaves: entran de a una (clic), se abre, los robots se quedan quietos y termina con MISIÓN CUMPLIDA', () => {
  const { m, an, cast, K, ram, events } = keysGame({ spanishTexts: true });
  enter(m, cast);
  const D = doorHere(m, an, cast, K);
  noRobots(m);
  walkTo(m, an, D.cx);
  K.give('roja');
  press(m);
  frames(m, INSERT + 5);
  assert.deepEqual([...K.used], ['roja'], 'entró la roja');
  assert.deepEqual(events.filter(e => e.type === 'keys-lock').map(e => e.color), ['roja']);
  assert.equal(K.denyText(), 'FALTAN 2: VERDE Y AZUL');
  assert.deepEqual(K.doorState().locks, [true, false, false]);
  K.give('verde'); K.give('azul');
  frames(m, 5);
  press(m);
  until(m, () => K.anim && K.anim.kind === 'open', 3 * INSERT + 20);
  assert.deepEqual(events.filter(e => e.type === 'keys-lock').map(e => e.color), ['roja', 'verde', 'azul'], 'de a una, en orden');
  assert.ok(events.some(e => e.type === 'keys-door-open'));
  frames(m, 10);
  assert.notEqual(ram[0x47], 0xFF, 'los robots, quietos');
  assert.ok(cast.truceUntil > an.frame, 'Nabla no dispara');
  frames(m, OPEN.slide);
  assert.ok(K.doorState().open > 0.99, 'las hojas se corrieron');
  until(m, () => K.ended, OPEN.max + 30);
  assert.ok(K.ended, 'terminó');
  assert.equal(cast.room, null, 'como al salir de la sala: se fueron todos');
  frames(m, 900);
  const screen = ram.slice(0x4000, 0x43E8);
  const word = [...'CUMPLIDA'].map(c => 0x71 + c.charCodeAt(0) - 65);
  assert.ok(screen.some((_, i) => word.every((v, k) => screen[i + k] === v)), 'la pantalla final dice MISIÓN CUMPLIDA');
  assert.notEqual(ram[0xD4], 6, 'no terminó por tiempo');
  const order = events.filter(e => /^keys-(door-open|ending)$/.test(e.type)).map(e => e.type);
  assert.deepEqual(order, ['keys-door-open', 'keys-ending']);
});

test('LLAVES en la terminal: qué llaves tiene, cuáles faltan y en qué piso está la puerta', () => {
  const { m, cast, term, K, st } = keysGame({ terminal: true });
  enter(m, cast);
  K.give('azul');
  term.open();
  const settle = () => { let k = 0; while ((term.out.length || term.waiting) && k++ < 900) m.runFrame(); };
  settle();
  assert.match(term.screenText(), /LLAVES: 1 DE 3 \(USÁ LLAVES\)/, 'el aviso al abrir');
  term.type('LLAVES\n'); settle();
  const text = term.screenText();
  assert.match(text, /TENÉS: AZUL/);
  assert.match(text, /FALTAN: ROJA, VERDE/);
  const floor = st.world.rows - Math.floor(st.world.cells.indexOf(K.door.room) / 9);
  assert.match(text, new RegExp(`PUERTA ESTÁ EN EL PISO ${floor}`));
  term.type('ESTADO\n'); settle();
  assert.match(term.screenText(), /LLAVES: AZUL \(DE 3\)/);
  assert.deepEqual(term.state().llaves.tiene, ['azul']);
});

test('Una partida nueva (RESTORE o al terminar) empieza sin llaves y con otra puerta', () => {
  const { m, K } = keysGame();
  K.give('roja');
  K.used.add('verde');
  m.cpu.pc = 0x38D2;                     // la inicialización del juego
  frames(m, 2);
  assert.equal(K.held.size + K.used.size, 0);
  assert.equal(K.door, null, 'la puerta se elige otra vez al entrar a la primera sala');
});

test('El truco: el agente empieza con las tres llaves, la torre entera en el mapa y, en el pasillo, el mapa de toda la torre con la puerta señalada', () => {
  const { m, st, an, cast, K, events, ram } = keysGame({ cheat: true });
  assert.ok(K.cheated, 'se aplicó en el pasillo');
  assert.deepEqual([...K.held].sort(), [...KEY_IDS].sort(), 'las tres llaves');
  assert.equal(K.rooms.size + K.spots.size, 0, 'no queda ninguna escondida');
  assert.ok(K.door, 'hay puerta');
  assert.ok(st.vis.every(v => v === 1), 'toda la torre revelada');
  assert.ok(events.some(e => e.type === 'keys-cheat' && e.door === K.door.room));
  // El mapa de toda la torre (16 pisos), con la sala de la puerta marcada: oculto hasta apretar la tecla del mapa.
  assert.ok(!K.cheatShowing(), 'empieza oculto (no tapa la pantalla)');
  assert.equal(K.toggleMap(), true);
  assert.ok(K.cheatShowing(), 'con la tecla, se ve en el pasillo');
  assert.ok(events.some(e => e.type === 'keys-map' && e.shown));
  const d = K.doorCell();
  assert.ok(d && d.y >= 0 && d.y < st.world.rows);
  m.runFrame();
  const fr = m.frontFrame, { x0, y0, h, rows } = K.cheatBox;
  assert.equal(h, st.world.rows * rows, 'los 16 pisos');
  assert.ok(y0 + h + 14 <= OY + 120, 'arriba del tablero');
  assert.equal(fr[(y0 - 3) * W + x0 + 40], CHEAT_MAP.edge, 'el borde del mapa');
  let ink = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < 136; x++) if (fr[(y0 + y) * W + x0 + x] === CHEAT_MAP.ink) ink++;
  assert.ok(ink > 300, `las salas dibujadas (${ink} píxeles)`);
  const mark = fr[(y0 + d.y * rows - 1) * W + x0 + d.x0 + 2];
  assert.ok(CHEAT_MAP.door.includes(mark), 'la sala de la puerta, marcada');
  // En la sala también se ve (si está a la vista); otra vez la tecla, se oculta.
  enter(m, cast);
  assert.ok(K.cheatShowing(), 'en la sala, a la vista');
  assert.equal(K.toggleMap(), false);
  assert.ok(!K.cheatShowing(), 'oculto');
  // Partida nueva: se vuelve a aplicar.
  m.cpu.pc = 0x38D2;
  frames(m, 2);
  assert.equal(K.held.size, 0);
  assert.equal(K.cheated, false);
  assert.equal(K.mapShown, false, 'la partida nueva empieza con el mapa oculto');
});

test('Sin el truco, nada cambia: ninguna llave de entrada y el mapa sin revelar', () => {
  const { st, K } = keysGame();
  assert.equal(K.cheated, false);
  assert.equal(K.held.size, 0);
  assert.ok(!K.cheatShowing());
  assert.equal(K.toggleMap(), false, 'sin el truco, la tecla del mapa no hace nada');
  assert.ok(!K.cheatShowing());
  assert.ok(st.vis.some(v => v === 0));
});
