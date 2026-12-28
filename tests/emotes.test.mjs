// Los gestos (src/game/emotes.js, y los de Centinela y Pico): saltitos de alegría, vueltas alrededor del agente,
// escaparse de la sala (y volver) y guiarlo hasta un mueble que tiene algo.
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
import { EMOTE } from '../src/game/emotes.js';
import * as gang from '../src/game/gang.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };

// La sala de siempre (a la derecha del ascensor del arranque), con los que se pidan; sin robots.
function emoteGame({ who = ['tuerca'], centinela = false, kind = 'C0:2' } = {}) {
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
  const ni = st.rooms.findIndex((r, i) => i >= 32 && `${r.cls}:${r.room.robots.length}` === kind);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (who.includes(k)) cast.hosts[k].add(number); }
  if (!centinela) an.hosts.delete(number); else an.hosts.add(number);
  an.mem.introduced = true;
  an.firstRoomHost = centinela;
  cast.mem.met = true; cast.mem.presented = true;                                     // (Tuerca ya se presentó)
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
  m.bus.ram[0x54] = 0xFF; m.vic.write(0x15, m.vic.regs[0x15] & ~0x70);              // sin robots
  frames(m, 30);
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
const said = (m, an) => {
  const out = [];
  m.addHook(0x7249, () => { if (an.talk && an.talk.cat && out[out.length - 1] !== an.talk.cat) out.push(an.talk.cat); });
  return out;
};
// El agente en el medio de un piso ancho; Tuerca, en el mismo piso (a un costado).
function sameWideFloor(m, cast, K) {
  const s = cast.nav.segs.filter(q => !q.lift).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0];
  const mid = Math.round((s.x0 + s.x1) / 2);
  placeAgent(m, mid, s.row);
  standStill(m);
  Object.assign(K, { seg: s.id, x: mid - 40, y: s.y, route: [], goalSeg: s.id, goalX: mid - 40, jump: null, anticip: 0, nextJump: null });
  return { s, mid };
}

test('Festejo: tres saltitos en el lugar, dándose vuelta en el aire, contento y con notas de música', () => {
  const { m, an, cast, events } = emoteGame();
  const T = cast.tuerca;
  assert.ok(T);
  const heard = said(m, an);
  sameWideFloor(m, cast, T);
  frames(m, 5);
  assert.ok(cast.emotes.start('tuerca', 'festejo'), 'empieza');
  let hops = 0, turns = 0, face = T.face, x0 = T.x;
  const notes0 = an.fx.notes.length;
  const k = until(m, () => {
    if (T.hop && T.hop.t === 1) hops++;
    if (T.face !== face) { turns++; face = T.face; }
    return events.some(e => e.type === 'emote-end' && e.who === 'tuerca');
  }, 200);
  assert.ok(k >= 0, 'terminó');
  assert.equal(events.find(e => e.type === 'emote-end').why, 'ok');
  assert.ok(hops >= EMOTE.festejo, `saltitos: ${hops}`);
  assert.ok(turns >= 2, 'se da vuelta');
  assert.ok(Math.abs(T.x - x0) < 1, 'en el lugar');
  assert.ok(an.fx.notes.length > notes0 || events.length, 'notas');
  frames(m, 120);
  assert.ok(heard.includes('tuerca_festejo'), `lo dice: ${heard}`);
});

test('Vueltas: Tuerca se pone al lado del agente y le salta por arriba, de un lado al otro, y festeja', () => {
  const { m, cast, events } = emoteGame();
  const T = cast.tuerca;
  const { mid } = sameWideFloor(m, cast, T);
  frames(m, 5);
  assert.ok(cast.emotes.start('tuerca', 'vueltas'), 'empieza');
  let side = Math.sign(T.x - mid), crossings = 0, top = Infinity;
  const k = until(m, () => {
    const s = Math.sign(T.x - mid);
    if (s && s !== side) { crossings++; side = s; }
    if (T.jump) top = Math.min(top, T.y);
    return events.some(e => e.type === 'emote-end' && e.who === 'tuerca');
  }, 900);
  assert.ok(k >= 0, 'terminó');
  assert.equal(events.find(e => e.type === 'emote-end').why, 'ok');
  assert.equal(events.filter(e => e.type === 'emote-leap' && e.who === 'tuerca').length, EMOTE.vueltas, 'dos saltos');
  assert.ok(crossings >= EMOTE.vueltas, `le pasó por arriba: ${crossings}`);
  assert.ok(top < cast.nav.segs[T.seg].y - 20, 'por arriba de la cabeza del agente');
});

test('Escapa: corre hasta la puerta, sale de la sala (no se ve ni habla) y un rato después vuelve por la misma puerta', () => {
  const { m, an, cast, events } = emoteGame();
  const T = cast.tuerca;
  const heard = said(m, an);
  assert.ok(cast.emotes.start('tuerca', 'escapa'), 'empieza');
  const k = until(m, () => events.some(e => e.type === 'emote-away' && e.who === 'tuerca'), 1500);
  assert.ok(k >= 0, 'salió');
  assert.ok(T.x < 0 || T.x > 320, `afuera: ${T.x}`);
  assert.ok(cast.emotes.away('tuerca'));
  assert.equal(cast.kit.sayCat('tuerca', 'tuerca_saludo', { always: true }), false, 'afuera no habla');
  const out = T.x;
  const k2 = until(m, () => events.some(e => e.type === 'emote-back' && e.who === 'tuerca'), EMOTE.away[1] + 400);
  assert.ok(k2 >= 0, 'volvió');
  assert.ok(T.x >= 0 && T.x <= 320, 'adentro');
  assert.ok(Math.sign(out - 160) === Math.sign(T.x - 160), 'por la misma puerta');
  frames(m, 200);
  assert.ok(heard.includes('tuerca_escapa') && heard.includes('tuerca_regresa'), `lo dice: ${heard}`);
});

test('Cuando Nabla apunta su rayo, alguno de los que miran se escapa de la sala (los liberados se plantan)', () => {
  const { m, cast, events } = emoteGame({ who: ['tuerca', 'nabla', 'perno'] });
  assert.ok(cast.nabla && cast.crew.perno, 'están');
  let escaped = false;
  for (let i = 0; i < 12 && !escaped; i++) {
    cast.nabla.beam = null;
    cast.attack('agent');
    frames(m, 60);
    escaped = events.some(e => e.type === 'emote' && e.kind === 'escapa');
  }
  assert.ok(escaped, 'se escapó alguno');
  // Liberados, no.
  const { m: m2, cast: c2, events: ev2 } = emoteGame({ who: ['nabla', 'perno'] });
  gang.free(c2.gang, 'perno');
  for (let i = 0; i < 12; i++) { c2.nabla.beam = null; c2.attack('agent'); frames(m2, 60); }
  assert.ok(!ev2.some(e => e.type === 'emote' && e.kind === 'escapa' && e.who === 'perno'), 'Perno liberado no se escapa');
});

test('Un liberado guía al agente hasta un mueble que tiene algo: lo llama, lo espera y, cuando llega, se lo señala', () => {
  const { m, cast, crew, F, events } = emoteGame({ who: ['chaveta'] });
  const K = crew.chaveta;
  assert.ok(K);
  const goods = cast.kit.goodies();
  assert.ok(goods.length, 'hay muebles con algo');
  gang.free(cast.gang, 'chaveta');
  F.announce.clear();
  // El agente, quieto, lejos de los muebles con algo.
  const far = cast.nav.segs.filter(q => !q.lift).map(s => ({ s, d: Math.min(...goods.map(f => Math.hypot(8 * f.col + 4 * f.w - (s.x0 + s.x1) / 2, 8 * f.floor - 1 - s.y))) }))
    .sort((a, b) => b.d - a.d)[0].s;
  placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  standStill(m);
  const k = until(m, () => events.some(e => e.type === 'emote' && e.who === 'chaveta' && e.kind === 'guia'), EMOTE.guideIdle + 400);
  assert.ok(k >= 0, 'sale a guiarlo');
  const k2 = until(m, () => events.some(e => e.type === 'emote-guide-there' && e.who === 'chaveta'), 1500);
  assert.ok(k2 >= 0, 'llegó al mueble');
  const tg = K.emote.target;
  assert.ok(goods.some(f => f.col === tg.f.col && f.row === tg.f.row), 'un mueble con algo');
  // El agente va hasta ahí.
  const seg = cast.nav.segs[tg.seg];
  placeAgent(m, Math.min(Math.max(tg.fx, seg.x0 + 2), seg.x1 - 2), seg.row);
  standStill(m);
  const k3 = until(m, () => events.some(e => e.type === 'emote-guided' && e.who === 'chaveta'), 200);
  assert.ok(k3 >= 0, 'se lo señaló');
  assert.ok(K.pointAt && Math.abs(K.pointAt.x - tg.fx) < 1, 'señala el mueble');
});

test('Pico da vueltas volando alrededor de la cabeza del agente; asustado, se va por la puerta y vuelve', () => {
  const { m, cast, crew, events } = emoteGame({ who: ['pico'] });
  const P = crew.pico;
  assert.ok(P);
  frames(m, 60);
  // Que esté posado (si está volando, que llegue).
  until(m, () => !['fly', 'sleep', 'eat', 'bath', 'shake'].includes(P.mode), 600);
  if (P.mode !== 'perch') Object.assign(P, { mode: 'perch', fly: null });
  const ag = cast.kit.agentPos();
  P.x = ag.cx + 40; P.y = ag.cy - 10;
  assert.ok(cast.emotes.start('pico', 'vueltas'), 'empieza');
  assert.equal(P.mode, 'orbit');
  let angle = 0, last = null, near = 0;
  const k = until(m, () => {
    const a = cast.kit.agentPos(), th = Math.atan2(P.y - (a.cy - 14), P.x - a.cx);
    if (P.orbit && P.orbit.near) {
      near++;
      if (last !== null) { let d = th - last; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; angle += d; }
      last = th;
      assert.ok(Math.hypot(P.x - a.cx, P.y - (a.cy - 14)) <= 22, 'cerca de la cabeza');
    }
    return P.mode !== 'orbit';
  }, 600);
  assert.ok(k >= 0, 'terminó');
  assert.ok(Math.abs(angle) >= 3.5 * Math.PI, `dos vueltas: ${(angle / Math.PI).toFixed(1)}π`);
  // Escapa.
  until(m, () => P.mode === 'perch', 600);
  P.mode = 'perch'; P.fly = null; P.report = null;
  cast.emotes.cool.pico = 0;
  assert.ok(cast.emotes.start('pico', 'escapa'), 'se escapa');
  const k2 = until(m, () => P.away, 900);
  assert.ok(k2 >= 0, 'se fue');
  const k3 = until(m, () => events.some(e => e.type === 'emote-back' && e.who === 'pico'), 1200);
  assert.ok(k3 >= 0, 'volvió');
  assert.ok(!P.away);
});

test('Centinela liberado: festeja con tres saltitos y le da dos vueltas al agente volando', () => {
  const { m, an, cast, events } = emoteGame({ who: [], centinela: true });
  until(m, () => an.active, 300);
  frames(m, 60);
  gang.free(cast.gang, 'centinela');
  m.freedom.announce.clear();
  frames(m, 30);
  const a = an.active;
  // Festejo.
  while (an.emoting()) m.runFrame();
  cast.emotes.cool.centinela = 0;
  assert.ok(cast.emotes.start('centinela', 'festejo'), 'festeja');
  let hops = 0;
  until(m, () => { if (a.hop && a.hop.t === 1) hops++; return !a.cheer; }, 200);
  assert.ok(hops >= 3, `tres saltitos: ${hops}`);
  // Vueltas: cerca del agente, en su piso.
  const ag = an.agentState();
  a.x = ag.x + 12 + 40; a.y = 8 * ag.row + 28; a.path = []; a.vx = a.vy = 0; a.cell = Math.round((a.y - 52) / 8) * 40 + Math.round((a.x - 24) / 8);
  cast.emotes.cool.centinela = 0;
  assert.ok(cast.emotes.start('centinela', 'vueltas'), 'empieza las vueltas');
  {
    let side = Math.sign(a.x - 12 - ag.x), crossings = 0;
    const k = until(m, () => {
      const s = Math.sign(a.x - 12 - an.agentState().x);
      if (s && s !== side) { crossings++; side = s; }
      return !a.orbit;
    }, 600);
    assert.ok(k >= 0, 'terminó');
    assert.ok(crossings >= 3, `le pasó por adelante y por atrás: ${crossings}`);
    assert.ok(events.some(e => e.type === 'emote-end' && e.who === 'centinela' && e.kind === 'vueltas'));
  }
});

test('Encontró una pieza: los amigos que están festejan (Tuerca, callado: ya lo dice a su manera)', () => {
  const { m, an, cast, events } = emoteGame();
  const T = cast.tuerca;
  sameWideFloor(m, cast, T);                                                          // (lejos de los ascensores)
  Object.assign(T, { lift: null, liftHelp: null, mode: 'idle' });
  frames(m, 10);
  an.happen('piece');
  const k = until(m, () => events.some(e => e.type === 'emote' && e.who === 'tuerca'), 30);
  assert.ok(k >= 0, 'Tuerca festeja');
  assert.ok(['festejo', 'vueltas'].includes(events.find(e => e.type === 'emote' && e.who === 'tuerca').kind));
});
