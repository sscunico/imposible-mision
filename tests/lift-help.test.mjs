// Los personajes y las plataformas móviles (src/game/lifts.js, src/game/cast.js, src/game/freedom.js): Tuerca le trae
// la plataforma al agente que la espera quieto al lado del hueco del ascensor y, con los dos arriba, lo sube; un
// liberado de la banda hace lo mismo (la misión 'ascensor').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid } from '../src/game/android.js';
import { installCast } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installFreedom } from '../src/game/freedom.js';
import { rowAt, stops } from '../src/game/lifts.js';
import * as gang from '../src/game/gang.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };

// Una sala nueva con ascensores a la derecha del ascensor del arranque, sin Centinela ni Nabla; con los que se pidan.
function liftHelpGame({ who = ['tuerca'] } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const onEvent = e => events.push(e);
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent });
  const cast = installCast(m, an, { onEvent });
  const crew = installCrew(m, an, cast, { onEvent });
  const F = installFreedom(m, an, cast, crew, { onEvent });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.room.lifts.length >= 2);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (who.includes(k)) cast.hosts[k].add(number); }
  an.hosts.delete(number);
  an.mem.introduced = true;
  an.firstRoomHost = false;
  cast.mem.met = true;                                                                // (Tuerca ya se presentó)
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
  // Sin robots (que no lo empujen ni salgan a desarmarlos).
  m.bus.ram[0x54] = 0xFF; m.vic.write(0x15, m.vic.regs[0x15] & ~0x70);
  return { m, an, cast, crew, F, events, ram: m.bus.ram };
}
function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}
function standStill(m) { let k = 0; do m.runFrame(); while (m.bus.ram[0x3F] !== 0x0E && k++ < 100); }
const until = (m, pred, max = 1500) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };
const nextTo = (A, B) => (B.c0 - A.c1 >= 1 && B.c0 - A.c1 <= 2) || (A.c0 - B.c1 >= 1 && A.c0 - B.c1 <= 2);
// Un piso fijo al lado del hueco de un ascensor cuya plataforma está en otro piso (y no en el de ese piso).
function waitingSpot(cast) {
  const nav = cast.nav, list = cast.lifts.list();
  for (const P of nav.segs.filter(s => s.lift)) {
    const l = list[P.lift.i];
    for (let s = 0; s < stops(l); s++) {
      if (s === l.stop) continue;
      const row = rowAt(l, P.lift.k, s);
      if ([...Array(l.n + 1).keys()].some(k => rowAt(l, k, l.stop) === row)) continue;
      const A = nav.segs.find(q => !q.lift && q.row === row && nextTo(q, P) && q.x1 - q.x0 >= 20);
      if (A) return { P, A, i: P.lift.i, stop: s, x: P.c0 > A.c1 ? A.x1 - 3 : A.x0 + 3 };
    }
  }
  return null;
}

test('Tuerca le trae la plataforma al agente que la espera al lado del hueco y, con los dos arriba, lo sube', () => {
  const { m, cast, events, ram } = liftHelpGame();
  const T = cast.tuerca, L = cast.lifts;
  assert.ok(T, 'Tuerca está');
  const W = waitingSpot(cast);
  assert.ok(W, 'hay un piso al lado de un ascensor con la plataforma en otro lado');
  placeAgent(m, W.x, W.A.row);
  standStill(m);
  assert.equal(L.agent(), null, 'el agente no está arriba de la plataforma');
  const k = until(m, () => events.some(e => e.type === 'cast-lift-help' && e.who === 'tuerca' && e.kind === 'traer'), 1500);
  assert.ok(k >= 0, 'Tuerca sale a traerla');
  const k2 = until(m, () => L.list()[W.i].stop === W.stop && !L.busy() && !T.lift && !T.liftHelp, 2000);
  assert.ok(k2 >= 0, `la trajo (parada ${L.list()[W.i].stop}, quería ${W.stop})`);
  assert.ok(events.some(e => e.type === 'lift-ride' && e.by === 'tuerca' && !e.withAgent), 'la movió sin el agente');
  assert.equal(cast.nav.segs[T.seg].lift && cast.nav.segs[T.seg].lift.i, W.i, 'Tuerca se quedó arriba de la plataforma');
  assert.ok(Math.abs(T.y - W.A.y) <= 1, `a la altura del agente (${T.y} vs ${W.A.y})`);
  // El agente se sube y se queda quieto: lo sube (o lo baja) una parada, con Tuerca.
  const l = L.list()[W.i];
  placeAgent(m, 8 * l.col + 12, W.A.row);
  standStill(m);
  assert.ok(L.agent(), 'el agente, arriba de la plataforma');
  const row0 = Math.round((ram[0x2D] + ram[0x8DCD + ram[0x3F]] - 0x32) / 8);
  const k3 = until(m, () => events.some(e => e.type === 'cast-lift-help' && e.who === 'tuerca' && e.kind === 'subir'), 1500);
  assert.ok(k3 >= 0, 'Tuerca lo sube');
  const k4 = until(m, () => !L.busy() && !T.lift && L.list()[W.i].stop !== W.stop, 1500);
  assert.ok(k4 >= 0, 'llegó a otra parada');
  assert.ok(events.some(e => e.type === 'lift-ride' && e.by === 'tuerca' && e.withAgent), 'con el agente arriba');
  const row1 = Math.round((ram[0x2D] + ram[0x8DCD + ram[0x3F]] - 0x32) / 8);
  assert.equal(row1, L.list()[W.i].row - 6 * cast.nav.segs[W.P.id].lift.k, `el agente viajó (fila ${row0} → ${row1})`);
  assert.ok(Math.abs(T.y - cast.nav.segs[T.seg].y) <= 1, 'Tuerca viajó con él');
});

test('Un liberado de la banda (Chaveta) también le trae la plataforma: la misión ascensor', () => {
  const { m, cast, crew, F, events } = liftHelpGame({ who: ['chaveta'] });
  const K = crew.chaveta, L = cast.lifts;
  assert.ok(K, 'Chaveta está');
  gang.free(cast.gang, 'chaveta');
  F.announce.clear();                                                                  // (que no se quede festejando)
  frames(m, 30);
  const W = waitingSpot(cast);
  assert.ok(W);
  placeAgent(m, W.x, W.A.row);
  standStill(m);
  const k = until(m, () => events.some(e => e.type === 'freedom-mission' && e.who === 'chaveta' && e.kind === 'ascensor'), 1500);
  assert.ok(k >= 0, 'sale a traerla');
  const k2 = until(m, () => L.list()[W.i].stop === W.stop && !L.busy() && !K.lift, 2000);
  assert.ok(k2 >= 0, 'la trajo');
  assert.ok(events.some(e => e.type === 'lift-ride' && e.by === 'chaveta'));
  const k3 = until(m, () => events.some(e => e.type === 'freedom-mission-end' && e.who === 'chaveta' && e.kind === 'ascensor'), 600);
  assert.ok(k3 >= 0, 'terminó la misión');
  assert.equal(events.find(e => e.type === 'freedom-mission-end' && e.kind === 'ascensor').why, 'ok');
});
