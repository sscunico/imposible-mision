// Las plataformas móviles para los personajes (src/game/lifts.js): las mueve el código del juego, con o sin el agente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installLifts, parseLifts, rowAt, stops, agentOnLift, agentLiftCell } from '../src/game/lifts.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };

// Una partida con una sala nueva con plataformas móviles a la derecha del ascensor del arranque; el agente adentro.
export function liftGame({ pick = r => r.room.lifts.length >= 1 } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const st = installExpansion(m, {});
  const events = [];
  const L = installLifts(m, { onEvent: e => events.push(e) });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && pick(r));
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!st.current && k++ < 900) m.runFrame();
  frames(m, 40);
  m.joy2 = 0;
  frames(m, 20);
  return { m, st, L, events, ram: m.bus.ram, room: st.rooms[ni] };
}
export function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}
// Que quede parado de frente (la pose $0E, la que mira $AC81).
export function standStill(m) { let k = 0; do m.runFrame(); while (m.bus.ram[0x3F] !== 0x0E && k++ < 100); }
// Un ascensor que puede subir o bajar desde donde está: [índice, la parada a la que va].
function movable(list) {
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    if (l.stop + 1 < stops(l)) return [i, l.stop + 1];
    if (l.stop > 0) return [i, l.stop - 1];
  }
  return null;
}

test('La lista de plataformas de la sala se lee de donde la deja el juego ($81/$82)', () => {
  const { L, room } = liftGame();
  const list = L.list();
  assert.equal(list.length, room.room.lifts.length);
  list.forEach((l, i) => {
    const want = room.room.lifts[i];
    assert.equal(l.col, want.col);
    assert.deepEqual(l.gaps, want.gaps);
    assert.equal(rowAt(l, 0, l.stop), l.row);
  });
  assert.deepEqual(parseLifts(new Uint8Array(4).fill(0xFF), 0), []);
});

test('Un personaje mueve una plataforma con el código del juego, sin llevarse al agente', () => {
  const { m, L, events, ram } = liftGame();
  const list = L.list(), [i, to] = movable(list);
  const before = list[i], agentY = ram[0x2D], agentX = ram[0x2C];
  assert.equal(L.agent(), null, 'el agente no está en esa plataforma');
  let moved = 0;
  L.onStep.push((li, dy) => { if (li === i) moved += dy; });
  const job = L.request(i, to, { by: 'tuerca' });
  let k = 0; while (!job.done && k++ < 400) m.runFrame();
  assert.ok(job.done, 'llegó');
  const after = L.list()[i];
  assert.equal(after.stop, to);
  assert.equal(after.row, rowAt(before, 0, to), 'la fila nueva es la de la parada');
  assert.equal(moved, 8 * (after.row - before.row), 'lo que va arriba se movió lo mismo que la plataforma');
  assert.equal(ram[0x2D], agentY, 'el agente no se movió');
  assert.equal(ram[0x2C], agentX);
  assert.ok(events.some(e => e.type === 'lift-ride' && e.by === 'tuerca' && !e.withAgent));
  // La traba del joystick quedó como estaba y el juego sigue en el bucle de la sala.
  frames(m, 5);
  assert.equal(L.busy(), false);
});

test('Con el agente parado en la plataforma, el personaje lo lleva ("te subo")', () => {
  const { m, L, ram } = liftGame();
  const list = L.list(), [i, to] = movable(list), l = list[i];
  // El agente arriba de la plataforma de arriba del ascensor, quieto.
  placeAgent(m, 8 * l.col + 12, l.row);
  standStill(m);
  const cell = agentLiftCell(ram);
  assert.equal(cell.row, l.row, 'la fila del agente');
  assert.deepEqual(agentOnLift(ram, L.list()), { i, k: 0 });
  const y0 = ram[0x2D];
  const job = L.request(i, to, { by: 'tuerca' });
  let k = 0; while (!job.done && k++ < 400) m.runFrame();
  assert.ok(job.done && job.withAgent);
  const dRows = L.list()[i].row - l.row;
  // (El juego lo reacomoda un píxel al volver al bucle, como cuando la mueve él.)
  const dy = ((ram[0x2D] - y0) << 24) >> 24;
  assert.ok(Math.abs(dy - 8 * dRows) <= 1, `el agente subió o bajó con ella (${dy} píxeles, la plataforma ${8 * dRows})`);
  assert.deepEqual(agentOnLift(ram, L.list()), { i, k: 0 }, 'y sigue parado en ella');
});

test('Cuando la mueve el agente, los que van parados en ella también se mueven', () => {
  const { m, L } = liftGame({ pick: r => r.room.lifts.some(l => l.stop + 1 < l.gaps.length + 1) });
  const list = L.list(), i = list.findIndex(l => l.stop + 1 < stops(l)), l = list[i];
  placeAgent(m, 8 * l.col + 12, l.row);
  standStill(m);
  let moved = 0;
  L.onStep.push((li, dy) => { if (li === i) moved += dy; });
  m.joy2 = JOY.UP;
  let k = 0; while (L.list()[i].stop === l.stop && k++ < 200) m.runFrame();
  m.joy2 = 0;
  frames(m, 30);
  assert.equal(L.list()[i].stop, l.stop + 1, 'subió');
  assert.equal(moved, -8 * l.gaps[l.stop]);
});
