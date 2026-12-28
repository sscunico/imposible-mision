// Guardar y cargar la partida (src/game/savegame.js): sólo en el ascensor o el pasillo; lo guardado se puede clonar
// (IndexedDB) y, cargado en una partida nueva (con otro mapa), sigue byte a byte igual que la original.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion, rng } from '../src/game/expansion.js';
import { installAndroid } from '../src/game/android.js';
import { installCast } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installTerminal } from '../src/game/terminal.js';
import { installFreedom } from '../src/game/freedom.js';
import { installKeys } from '../src/game/keys.js';
import { installTalk } from '../src/game/talk.js';
import { canSave, snapshot, restore, describe } from '../src/game/savegame.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const until = (m, pred, max = 3000) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };

// Como src/main.js con todas las modificaciones.
function game(phase) {
  const m = bootSnapshot(phase);
  applyMods(m, {});
  const onEvent = () => {};
  const mods = {};
  mods.expansion = installExpansion(m, {});
  mods.android = installAndroid(m, { onEvent });
  mods.cast = installCast(m, mods.android, { onEvent });
  mods.crew = installCrew(m, mods.android, mods.cast, { onEvent });
  mods.terminal = installTerminal(m, { onEvent });
  mods.freedom = installFreedom(m, mods.android, mods.cast, mods.crew, { onEvent });
  mods.keys = installKeys(m, mods.android, mods.cast, mods.crew, { onEvent });
  mods.talk = installTalk(m, mods.android, mods.cast, mods.crew, { onEvent });
  return { m, mods };
}

// Hasta el ascensor del arranque (la partida empieza con el botón). A la derecha va una sala nueva con la puerta
// izquierda alta, a la altura del pasillo del arranque (como en tests/expansion.test.mjs).
function toLift({ m, mods }) {
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const st = mods.expansion, w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0');
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  assert.ok(until(m, () => canSave(m, mods)) >= 0, 'llega al ascensor');
}

// Un recorrido fijo: entra a la sala de al lado, camina, vuelve al pasillo; después baja con el ascensor.
function script(m, n0, len) {
  const f = m.framesDone - n0;
  if (f >= len) return false;
  const t = f % 900;
  m.joy2 = t < 260 ? JOY.RIGHT : t < 330 ? 0 : t < 600 ? JOY.LEFT : t < 700 ? JOY.DOWN : t < 760 ? JOY.UP : 0;
  return true;
}
function play(m, len) { const n0 = m.framesDone; while (script(m, n0, len)) m.runFrame(); m.joy2 = 0; }

// Un orden fijo para comparar (los Map y Set como listas).
function stable(v, seen = new Set()) {
  if (v === null || typeof v !== 'object') return typeof v === 'number' && !Number.isFinite(v) ? String(v) : v;
  if (seen.has(v)) return '[ciclo]';
  seen.add(v);
  let out;
  if (ArrayBuffer.isView(v)) out = createHash('sha1').update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)).digest('hex');
  else if (v instanceof Map) out = { $map: [...v].map(([k, x]) => [stable(k, seen), stable(x, seen)]) };
  else if (v instanceof Set) out = { $set: [...v].map(x => stable(x, seen)) };
  else if (Array.isArray(v)) out = v.map(x => stable(x, seen));
  else out = Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k], seen)]));
  seen.delete(v);
  return out;
}
const ramHash = m => createHash('sha1').update(m.bus.ram).update(m.bus.colorRam).digest('hex');

test('El generador al azar sigue desde donde se guardó', () => {
  const a = rng(1234);
  for (let i = 0; i < 17; i++) a();
  const s = a.state(), next = [a(), a(), a()];
  const b = rng(99);
  b.setState(s);
  assert.deepEqual([b(), b(), b()], next);
});

test('Partida guardada: sólo en el ascensor o el pasillo; se puede clonar; cargada en otra partida sigue igual, byte a byte', () => {
  const A = game(0);
  toLift(A);
  // Una vuelta por la sala de al lado, para que haya algo que recordar.
  A.m.joy2 = JOY.RIGHT;
  assert.ok(until(A.m, () => A.mods.cast.room, 900) >= 0, 'entra a la sala');
  assert.equal(canSave(A.m, A.mods), false, 'adentro de la sala no se puede');
  frames(A.m, 120);
  A.m.joy2 = JOY.LEFT;
  assert.ok(until(A.m, () => canSave(A.m, A.mods), 1500) >= 0, 'vuelve al pasillo');
  A.m.joy2 = 0;
  frames(A.m, 2);
  assert.ok(canSave(A.m, A.mods));

  const save = structuredClone(snapshot(A.m, A.mods, { meta: describe(A.m, A.mods) }));
  const size = JSON.stringify(save, (k, v) => (ArrayBuffer.isView(v) ? v.length : v instanceof Map ? [...v] : v instanceof Set ? [...v] : v)).length;
  assert.ok(size < 4e6, `tamaño ${size}`);
  assert.ok(save.mods.an && save.mods.cast && save.mods.F && save.mods.K && save.mods.T, 'están los datos de cada uno');
  assert.ok(save.mods.an.mem.rooms.size >= 1, 'Centinela recuerda la sala');

  const before = { ram: ramHash(A.m), mods: stable(snapshot(A.m, A.mods).mods) };
  play(A.m, 1800);
  const after = { frames: A.m.framesDone, ram: ramHash(A.m), mods: stable(snapshot(A.m, A.mods).mods) };

  // Otra partida, con otro mapa (ya armado), y otra que se carga ni bien arranca (como la página).
  for (const built of [true, false]) {
    const B = game(5);
    if (built) {
      let n = 0; while (B.m.cpu.pc !== 0x3995 && n++ < 5e6) B.m.step();
      assert.notEqual(B.mods.expansion.world.cells.join(), A.mods.expansion.world.cells.join(), 'el mapa de la nueva es otro');
    }
    restore(B.m, B.mods, save);
    assert.equal(ramHash(B.m), before.ram, 'la máquina repuesta');
    assert.deepEqual(stable(snapshot(B.m, B.mods).mods), before.mods, 'los datos repuestos');
    assert.equal(B.mods.android.gang, B.mods.cast.gang, 'la banda sigue compartida');
    play(B.m, 1800);
    assert.equal(B.m.framesDone, after.frames);
    assert.equal(ramHash(B.m), after.ram, 'la RAM sigue igual después de jugar');
    assert.deepEqual(stable(snapshot(B.m, B.mods).mods), after.mods, 'y los datos de los personajes');
  }
});
