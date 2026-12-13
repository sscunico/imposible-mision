// La familia de Elvin (src/game/crew.js y la jerarquía en src/game/cast.js): Nabla manda a Centinela; Pico, el loro que
// delata, y Chaveta, el chupamedias que sólo ve su plataforma; y la memoria de los muebles (qué tenían y qué falta).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, wrap, canShow } from '../src/game/android.js';
import { voiceFor, SPEAKERS } from '../src/game/android-mood.js';
import { installCast, PREFIX } from '../src/game/cast.js';
import { installCrew, PICO_ART, CHAVETA_ART, PICO_SIGHT } from '../src/game/crew.js';
import { createMemory, register, observe, hadInside, witness, contentKind } from '../src/game/mind.js';
import * as gang from '../src/game/gang.js';
import { devilColors } from '../src/game/devil-art.js';
import { AIM } from '../src/game/hands.js';
import { PAL } from '../src/graphics/vic2.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };

// La sala de siempre (a la derecha del ascensor del arranque), con los que se pidan. kind: la clase de sala y cuántos
// robots tiene (las de 4 robots no le dejan libre el sprite 7 a Centinela).
// barra: los de la barra de Bulón que estén (src/game/barra.js); los que no se piden, no están.
function crewGame({ centinela = true, tuerca = false, nabla = false, pico = false, chaveta = false, barra = [], kind = 'C0:2', index = null, presented = true } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent: e => events.push(e) });
  const cast = installCast(m, an, { onEvent: e => events.push(e) });
  const crew = installCrew(m, an, cast, { onEvent: e => events.push(e) });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = index ?? st.rooms.findIndex((r, i) => i >= 32 && `${r.cls}:${r.room.robots.length}` === kind);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  const want = { tuerca, nabla, pico, chaveta, ...Object.fromEntries(barra.map(w => [w, true])) };
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (want[k]) cast.hosts[k].add(number); }
  if (!centinela) an.hosts.delete(number); else an.hosts.add(number);       // (Centinela, en pocas salas al azar)
  // Centinela ya se presentó (las primeras palabras de la partida se prueban aparte) y, si la prueba lo saca de la sala,
  // no aparece igual en la primera.
  an.mem.introduced = presented;
  an.firstRoomHost = centinela;
  return { m, st, an, cast, crew, room: st.rooms[ni], events, ram: m.bus.ram };
}
function enter(m, cast) {
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
}
function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}
// ¿El loro está apoyado de verdad? P.y es la fila de las patas (el dibujo no es un cuadrado: se posa en la patita): las
// del medio (de -2 a 1) sobre píxeles dibujados de la sala y ninguna (de -3 a 2) metida en el dibujo.
function standing(cast, x, y) {
  const d = cast.kit.drawnAt;
  return [-2, -1, 0, 1].every(dx => d(x + dx, y + 1)) && [-3, -2, -1, 0, 1, 2].every(dx => !d(x + dx, y));
}
// Un mueble para posar al loro, con lugar en su plataforma para el agente, cerca (a 35-70 píxeles).
function perchSpot(cast) {
  for (const sp of cast.crew.perches()) {
    if (!sp.f) continue;
    const seg = cast.kit.segAt(sp.x, sp.floor);
    const ax = seg && [sp.x + 50, sp.x - 50, sp.x + 35, sp.x - 35, sp.x + 70, sp.x - 70].find(v => v >= seg.x0 + 4 && v <= seg.x1 - 4);
    if (ax !== undefined && ax !== null) return { f: sp, ax };
  }
  return null;
}
// sp: un lugar de crew.perches() (x, y: la fila de las patas, floor, f: el mueble).
function perchOn(P, sp) {
  Object.assign(P, { x: sp.x, y: sp.y, perch: sp, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: false, bathedAt: 1e9 });
}
const untilEvent = (m, events, pred, max = 1500) => { for (let k = 0; k < max; k++) { const e = events.find(pred); if (e) return e; m.runFrame(); } return events.find(pred) || null; };

test('La jerarquía: Nabla, el más inteligente, manda a Centinela (Centinela le dice "señor" y nunca le da órdenes)', () => {
  // Todo lo que Centinela le dice a Nabla, con "señor"; Nabla no admite errores ("Disparo de advertencia.").
  const centinelaLines = [
    ...Object.entries(VOICE.categories).filter(([k]) => !/^(tuerca|nabla|pico|chaveta|bulon|clavija|remache|tornillo|perno)_/.test(k)).flatMap(([, v]) => v.map(e => e.text)),
    ...Object.values(VOICE.castScenes).flat().flat().filter(l => l.who === 'centinela').map(l => l.text),
  ];
  for (const t of centinelaLines.filter(x => /\bNabla\b/.test(x))) assert.ok(/señor/i.test(t), `"${t}"`);
  assert.ok(!VOICE.categories.nabla_falla.some(e => /error/i.test(e.text)), 'el más inteligente no se equivoca');
  // En "mando" el que empieza o el que decide es Nabla: Centinela obedece.
  for (const s of VOICE.castScenes.mando) assert.ok(s.some(l => l.who === 'nabla' && l.act === 'reprograma'), 'Nabla decide');
  assert.ok(VOICE.categories.nabla_plan.length >= 3, 'Nabla se adelanta a lo que vas a hacer');
  // Las escenas de la familia.
  for (const k of ['reunion', 'favor', 'favor_nabla', 'buchon', 'ascenso', 'besamanos', 'campana', 'loro_repite', 'omerta']) {
    assert.ok(VOICE.castScenes[k] && VOICE.castScenes[k].length, k);
    for (const l of VOICE.castScenes[k].flat()) {
      assert.ok(VOICE.clips[l.clip], `voz de "${l.text}"`);
      assert.ok(wrap(PREFIX[l.who] + l.text).length <= 2 && canShow(l.text), l.text);
    }
  }
});

test('Memoria de los muebles: qué tenía cada uno; si falta algo que no vio llevarse, lo descubre', () => {
  const mem = createMemory();
  const f = { row: 5, col: 7, content: 3, cat: 'mueble_heladera' }, g = { row: 9, col: 2, content: 0xFD, cat: 'mueble_cama' };
  register(mem, 12, [f, g]);
  assert.deepEqual(hadInside(mem, 12, f), { kind: 'pieza', obj: 'heladera' });
  assert.equal(contentKind(0xFD), 'clave');
  assert.deepEqual(observe(mem, 'nabla', 12, [f, g]), [], 'la primera vez sólo mira');
  // El agente se lleva la pieza: Nabla no estaba mirando (lo descubre); Centinela sí lo vio (no se sorprende).
  witness(mem, 'centinela', 12, f);
  observe(mem, 'centinela', 12, [f, g]);
  const taken = [{ ...f, content: 0xF0 }, g];
  const gone = observe(mem, 'nabla', 12, taken);
  assert.equal(gone.length, 1);
  assert.equal(gone[0].was, 'pieza');
  assert.equal(gone[0].obj, 'heladera');
  assert.deepEqual(observe(mem, 'centinela', 12, taken), [], 'lo vio pasar');
  assert.deepEqual(hadInside(mem, 12, f), { kind: 'pieza', obj: 'heladera' }, 'el registro se acuerda de lo que tenía');
  // Cada uno lo dice a su manera, con el nombre del mueble.
  for (const [who, kinds] of Object.entries({ centinela: ['falta_pieza', 'falta_clave', 'tenia_pieza', 'tenia_clave', 'tenia_nada'],
    tuerca: ['falta_pieza', 'tenia_pieza', 'tenia_nada'], nabla: ['falta_pieza', 'tenia_pieza'], chaveta: ['falta_pieza', 'falta_clave'] })) {
    for (const kind of kinds) assert.ok(VOICE.objectTemplates.some(t => t.kind === kind && (t.who || 'centinela') === who), `${who}: ${kind}`);
  }
});

test('Revisar otra vez un mueble ya revisado: se acuerdan de lo que tenía ("En la heladera había una pieza")', () => {
  const { m, an, cast, ram } = crewGame({ centinela: false, tuerca: true });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  frames(m, 60);
  const info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(f => f.cat && ![0x02, 0x15, 0x18, 0x19, 0x1A].includes(f.type));
  const f = info.furniture[k];
  // En el registro tenía una pieza; ahora está revisado.
  an.mind.inventory.first.set(`${cast.room.number}:${f.row * 40 + f.col}`, { kind: 'pieza', obj: f.cat.slice(7) });
  ram[0x0400 + info.data.furnitureOffset + 4 * k + 3] = 0xF0;
  while (an.talk) m.runFrame();
  cast.pending = [];
  an.lastSearch = f;
  for (const fn of an.listeners) fn('search', {});
  const want = VOICE.objectTemplates.filter(t => t.kind === 'tenia_pieza' && t.who === 'tuerca').map(t => t.text.split('{obj}')[0].trim());
  let said = null;
  for (let i = 0; i < 400 && !said; i++) { m.runFrame(); if (an.talk && an.talk.who === 'tuerca' && !an.talk.sfx) said = an.talk; }
  assert.ok(said && want.some(w => said.text.startsWith(w)) && said.text.includes(VOICE.objectNames[f.cat.slice(7)]), said && said.text);
});

test('Pico, el loro: se posa arriba de los muebles, vuela sin saltar de golpe, come, duerme y canta', () => {
  assert.ok(PICO_ART.every(r => r.length === 12), '12 de ancho');
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true });
  enter(m, cast);
  const P = crew.pico;
  assert.ok(P, 'está');
  // Posado sobre algo dibujado (un mueble o una plataforma), con las patas.
  assert.ok(standing(cast, P.x, P.y), `posado (${P.x}, ${P.y})`);
  // Vuela de un lugar a otro, de a poco.
  P.nextMove = 0;
  let px = P.x, py = P.y, fastest = 0, flew = false;
  for (let k = 0; k < 400; k++) { m.runFrame(); fastest = Math.max(fastest, Math.hypot(P.x - px, P.y - py)); px = P.x; py = P.y; flew = flew || P.mode === 'fly'; }
  assert.ok(flew, 'voló');
  assert.ok(fastest <= 1.7, `sin saltos (${fastest.toFixed(2)} píxeles por cuadro)`);
  // Come (y mientras come no ve nada) y duerme (las "Z").
  while (P.mode === 'fly') m.runFrame();
  crew.eat();
  frames(m, 3);
  assert.equal(P.mode, 'eat');
  assert.equal(an.present.pico(), false, 'comiendo no está atento');
  frames(m, 30);
  assert.ok(an.fx.drops.some(d => d.kind === 'crumb'), 'las migas');
  P.until = an.frame;
  frames(m, 2);
  crew.sleep();
  frames(m, 3);
  assert.equal(P.mode, 'sleep');
  assert.ok(cast.sleepers().length >= 1, 'duerme (las Z de la siesta)');
  assert.ok(events.some(e => e.type === 'crew-sleep') && events.some(e => e.type === 'crew-eat'));
});

test('Pico no se posa en los muebles revisados (el juego los borra); si desaparece el suyo, se espanta y se va volando', () => {
  const { m, an, cast, crew, events, ram } = crewGame({ centinela: false, pico: true });
  enter(m, cast);
  frames(m, 5);
  const P = crew.pico, info = an.roomInfo(cast.room);
  // Posado arriba de un mueble (en un lugar de verdad: sobre su dibujo).
  const perch = crew.perches().find(sp => sp.f);
  const k = cast.info.furniture.indexOf(perch.f);
  Object.assign(P, { x: perch.x, y: perch.y, perch, mode: 'perch', fly: null, hunger: 0, sleepy: 0, nextMove: an.frame + 1e6, nextChat: an.frame + 1e6, bathedAt: 1e9 });
  frames(m, 10);
  assert.equal(P.mode, 'perch', 'posado arriba del mueble');
  ram[0x0400 + info.data.furnitureOffset + 4 * k + 3] = 0xF0;
  const gone = untilEvent(m, events, e => e.type === 'crew-perch-gone', 30);
  assert.ok(gone, 'se le fue el mueble de abajo');
  assert.equal(P.mode, 'fly', 'se va volando');
  // Nunca más se posa ahí: en un buen rato, cada vez que está posado, es en algo que sigue estando.
  P.nextMove = an.frame;
  for (let i = 0; i < 2500; i++) {
    m.runFrame();
    if (P.mode !== 'fly' && P.perch && P.perch.f) assert.ok(!an.isGone(P.perch.f), 'posado en un mueble que ya no está');
    if (i % 500 === 0) P.nextMove = an.frame;
  }
});

test('Pico ve lo que está cerca de él y en su plataforma (lejos, o en otra plataforma, no lo ve)', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true });
  enter(m, cast);
  m.runFrame();
  const P = crew.pico;
  // Posado en el piso de una plataforma larga.
  const s = cast.nav.segs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const other = cast.nav.segs.find(x => Math.abs(x.y - s.y) > 20 && x.x1 - x.x0 > 20);
  const perch = { x: s.x0 + 4, y: s.y, floor: s.y, f: null };
  const set = () => Object.assign(P, { x: perch.x, y: perch.y, perch, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: false,
    report: null, nextMove: an.frame + 1e6, nextChat: an.frame + 1e6 });
  const floorOf = seg => Math.round((seg.y + 1) / 8);
  set();
  // Lejos en su plataforma: no lo ve.
  if (s.x1 - s.x0 > PICO_SIGHT + 30) {
    placeAgent(m, s.x0 + 4 + PICO_SIGHT + 20, floorOf(s));
    for (let i = 0; i < 40; i++) { set(); m.runFrame(); }
    assert.ok(!events.some(e => e.type === 'crew-saw'), 'lejos no lo ve');
  }
  // En otra plataforma, aunque esté cerca: no lo ve.
  placeAgent(m, Math.max(other.x0, Math.min(other.x1, perch.x + 10)), floorOf(other));
  for (let i = 0; i < 40; i++) { set(); m.runFrame(); }
  assert.ok(!events.some(e => e.type === 'crew-saw'), 'desde otra plataforma no lo ve');
  // Cerca y en su plataforma: lo ve.
  placeAgent(m, perch.x + 40, floorOf(s));
  set();
  const saw = untilEvent(m, events, e => e.type === 'crew-saw', 60);
  assert.ok(saw, 'cerca y en su plataforma, lo ve');
});

test('Donde estaba un mueble que ya no está, se acuerdan de qué era y de lo que tenía', () => {
  const { m, an, cast, ram } = crewGame({ centinela: false, tuerca: true });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  frames(m, 60);
  const info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(f => f.cat && ![0x02, 0x15, 0x18, 0x19, 0x1A].includes(f.type));
  const f = info.furniture[k];
  an.mind.inventory.first.set(`${cast.room.number}:${f.row * 40 + f.col}`, { kind: 'pieza', obj: f.cat.slice(7) });
  ram[0x0400 + info.data.furnitureOffset + 4 * k + 3] = 0xF0;               // revisado: el juego lo borró
  while (an.talk) m.runFrame();
  cast.pending = [];
  let said = null;
  for (let i = 0; i < 400 && !said; i++) {
    placeAgent(m, 8 * f.col + 4 * f.w, f.floor);
    m.runFrame();
    if (an.talk && an.talk.who === 'tuerca' && !an.talk.sfx && an.talk.text.includes(VOICE.objectNames[f.cat.slice(7)])) said = an.talk;
  }
  assert.ok(said && /pieza/.test(said.text), said && said.text);
});

test('Pico ve al agente en su plataforma: "¡Intruso!" y vuela al hombro del jefe a delatarlo', () => {
  const { m, an, cast, crew, events } = crewGame({ pico: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 60);
  const P = crew.pico, { f, ax } = perchSpot(cast);
  perchOn(P, f);
  placeAgent(m, ax, Math.round((f.floor + 1) / 8));
  const saw = untilEvent(m, events, e => e.type === 'crew-saw', 200);
  assert.ok(saw, 'lo vio');
  const seenAt = an.frame;
  let fl = 0; while (P.mode !== 'fly' && fl++ < 60) m.runFrame();
  assert.ok(an.frame - seenAt <= 12, `sale volando enseguida (a los ${an.frame - seenAt} cuadros)`);
  assert.ok(an.fx.emotes.some(e => e.text === '!'), '"!" arriba');
  const rep = untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'pico', 900);
  assert.ok(rep && rep.to === 'centinela', `se lo contó al jefe (${rep && rep.to})`);
  assert.equal(P.mode, 'shoulder', 'desde su hombro');
});

test('Pico sin jefe: sale volando por la puerta más cercana y a los 15 segundos vuelve con Centinela, teletransportado, en su hombro; de premio, una galletita', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true });
  an.mem.introduced = true;
  enter(m, cast);
  m.runFrame();
  const P = crew.pico, { f, ax } = perchSpot(cast);
  perchOn(P, f);
  placeAgent(m, ax, Math.round((f.floor + 1) / 8));
  const r = untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'pico', 600);
  assert.ok(r && r.to === 'door', 'va a buscarlo');
  // La puerta más cercana al loro, y sale de escena por ahí.
  const doors = cast.info.data.doors, dist = d => Math.hypot(8 * d.col - P.x, 8 * (d.row + 2) - P.y);
  const best = doors.slice().sort((a, b) => dist(a) - dist(b))[0];
  const out = untilEvent(m, events, e => e.type === 'crew-fetch', 900);
  assert.ok(out && P.away, 'salió de escena');
  assert.deepEqual([out.door.col, out.door.row], [best.col, best.row], 'por la puerta más cercana');
  assert.ok(P.x < 0 || P.x >= 320, 'fuera de la pantalla');
  assert.ok(!an.active, 'todavía no llegó');
  const t0 = an.frame;
  const come = untilEvent(m, events, e => e.type === 'android-summoned', 900);
  assert.ok(come && !come.overlay, 'llegó Centinela (con su sprite: la sala tiene 2 robots)');
  assert.ok(Math.abs(an.frame - t0 - 750) <= 2, `a los 15 segundos (${an.frame - t0} cuadros)`);
  assert.ok(an.active.summoned && an.active.teleport, 'teletransportado');
  // Aparece del lado de la puerta por donde salió el loro.
  assert.ok(Math.abs(an.shoulderPos().x - 8 * best.col) < 100, 'del lado de la puerta');
  m.runFrame();
  assert.equal(P.mode, 'shoulder', 'con el loro en el hombro');
  assert.ok(!P.away);
  // El teletransporte: al principio sólo la luz (el sprite apagado); después se arma y termina.
  assert.equal((m.vic.regs[0x15] >> 7) & 1, 0, 'al principio, sólo la luz');
  let k = 0; while (an.active.teleport && k++ < 200) m.runFrame();
  m.runFrame();
  assert.ok(!an.active.teleport && (m.vic.regs[0x15] >> 7) & 1, 'ya está');
  // En el hombro sigue sus movimientos.
  for (let i = 0; i < 60; i++) {
    m.runFrame();
    if (P.mode !== 'shoulder') break;
    const sh = an.shoulderPos();
    assert.ok(Math.abs(P.x - sh.x) <= 2 && Math.abs(P.y - sh.y) <= 2, `en el hombro (${P.x},${P.y} / ${sh.x},${sh.y})`);
  }
  const rep = untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'pico' && e.to === 'centinela', 600);
  assert.ok(rep, 'le muestra al intruso');
  // La galletita: Centinela se la muestra (el brazo arriba) y el loro vuela a la galletita y se la come.
  k = 0; while (!an.active.cookie && k++ < 2500) m.runFrame();
  assert.ok(an.active.cookie, 'le da la galletita');
  m.runFrame();
  assert.equal(an.active.arms.near.anim, 'show', 'se la muestra');
  k = 0; while (P.mode !== 'cookie' && k++ < 200) m.runFrame();
  assert.equal(P.mode, 'cookie', 'voló a la galletita');
  const h = an.handPos();
  assert.ok(Math.abs(P.x - h.x) <= 2 && Math.abs(P.y - h.y) <= 3, 'en la mano');
  k = 0; while (P.mode !== 'shoulder' && k++ < 400) m.runFrame();
  assert.ok(!an.active.cookie && P.mode === 'shoulder' && P.hunger < 0.1, 'se la comió (sin hambre) y volvió al hombro');
});

test('Sala con 4 robots: Centinela llega dibujado aparte (no toca el sprite 7); si el agente se va antes, el soplo le llega igual', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true, kind: 'A1:4' });
  an.mem.introduced = true;
  enter(m, cast);
  m.runFrame();
  const P = crew.pico, { f, ax } = perchSpot(cast);
  perchOn(P, f);
  placeAgent(m, ax, Math.round((f.floor + 1) / 8));
  assert.ok(untilEvent(m, events, e => e.type === 'crew-fetch', 1500), 'fue a buscarlo');
  const come = untilEvent(m, events, e => e.type === 'android-summoned', 900);
  assert.ok(come && come.overlay && an.active.overlay, 'dibujado aparte');
  assert.equal(an.active.blocks, null, 'no guarda el sprite');
  assert.equal(m.vic.noCollide & 0x80, 0, 'el sprite 7 sigue siendo del robot (choca)');
  let k = 0; while (an.active.teleport && k++ < 200) m.runFrame();
  m.runFrame();
  assert.ok(an.active.ov && an.active.ov.rows.length, 'se dibuja');
  assert.equal(P.mode, 'shoulder');
  // Otra vez, pero el agente se va de la sala antes de que llegue: Centinela no viene y el soplo queda para después.
  const g = crewGame({ centinela: false, pico: true });
  g.an.mem.introduced = true;
  enter(g.m, g.cast);
  g.m.runFrame();
  const Q = g.crew.pico, s2 = perchSpot(g.cast);
  perchOn(Q, s2.f);
  placeAgent(g.m, s2.ax, Math.round((s2.f.floor + 1) / 8));
  assert.ok(untilEvent(g.m, g.events, e => e.type === 'crew-fetch', 1500), 'fue a buscarlo');
  assert.equal(g.an.mind.reports.length, 0);
  g.cast.deactivate();                                                    // se fue de la sala
  assert.equal(g.an.mind.reports.length, 1, 'el soplo queda para el jefe ("Me contó un pajarito...")');
});

test('El canto del loro: trino, piropo, melodía, canto y silbido (abre el pico al ritmo y le salen notas)', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true });
  enter(m, cast);
  m.runFrame();
  const P = crew.pico;
  const songs = new Set();
  let notes = 0;
  for (let i = 0; i < 80 && songs.size < 5; i++) {
    let k = 0; while (an.busy() && k++ < 400) m.runFrame();
    Object.assign(P, { nextChat: an.frame + 1e6, nextMove: an.frame + 1e6, hunger: 0, sleepy: 0, snitched: true });
    if (crew.sing()) {
      songs.add(events.filter(e => e.type === 'crew-sing').at(-1).song);
      assert.ok(P.song && P.mouthUntil > an.frame, 'canta con el pico');
      m.runFrame();
      notes = Math.max(notes, an.fx.notes.filter(n => n.small).length);
    }
    m.runFrame();
  }
  assert.deepEqual([...songs].sort(), ['canto', 'melodia', 'piropo', 'silbido', 'trino']);
  assert.ok(notes >= 1, 'le salen notas');
});

test('Chaveta sólo ve su plataforma: si el agente llega a ella, sale de golpe ("¡Ajá!") y corre a buchonear', () => {
  assert.ok(CHAVETA_ART.every(r => r.length === 7), '7 columnas dobles, chiquito como Tuerca');
  const { m, an, cast, crew, events } = crewGame({ chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 60);
  const K = crew.chaveta;
  assert.ok(K, 'está');
  // Escondido en una plataforma con muebles; el agente, en otra: no lo ve.
  const mine = cast.nav.segs.find(s => cast.nav.furnitureOn[s.id].length && s.x1 - s.x0 > 40);
  const otherSeg = cast.nav.segs.find(s => Math.abs(s.y - mine.y) > 20 && s.x1 - s.x0 > 30);
  placeAgent(m, (otherSeg.x0 + otherSeg.x1) / 2, Math.round((otherSeg.y + 1) / 8));
  Object.assign(K, { seg: mine.id, x: (mine.x0 + mine.x1) / 2, y: mine.y, route: [], goalSeg: mine.id, goalX: (mine.x0 + mine.x1) / 2,
    jump: null, anticip: 0, nextJump: null, reported: false, report: null, task: null, faintUntil: 0 });
  cast.kit.hide(K, { x: mine.x0 - 100, y: mine.y });
  events.length = 0;
  frames(m, 80);
  assert.ok(!events.some(e => e.type === 'crew-pop'), 'no lo ve desde otra plataforma');
  // En su plataforma: sale ("¡Ajá!", "!" y "boing") y va a buchonear al jefe.
  placeAgent(m, Math.abs(mine.x0 - K.x) > Math.abs(mine.x1 - K.x) ? mine.x0 + 4 : mine.x1 - 4, Math.round((mine.y + 1) / 8));
  const pop = untilEvent(m, events, e => e.type === 'crew-pop', 200);
  assert.ok(pop, 'salió de su escondite');
  const rep = untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'chaveta', 500);
  assert.ok(rep && ['centinela', 'nabla'].includes(rep.to), `buchoneó (${rep && rep.to})`);
  assert.ok(crew.mem.esteem.centinela + crew.mem.esteem.nabla >= 1, 'se gana la estima del jefe');
  // Histriónico: si lo despachan, se desmaya.
  crew.faint();
  assert.ok(K.faintUntil > an.frame && events.some(e => e.type === 'crew-drama'));
});

test('Los favores: en las escenas el jefe le encarga a Chaveta vigilar un mueble o seguir al agente', () => {
  const { m, an, cast, crew, events } = crewGame({ chaveta: true, nabla: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 40);
  cast.nabla.nextAttack = cast.nabla.nextReprogram = Infinity;
  let k = 0; while ((an.talk || an.script || cast.scene) && k++ < 3000) m.runFrame();
  // Tranquilo (sin desmayos ni soplos pendientes) para la escena.
  cast.scene = null; cast.pending = []; cast.after = []; an.stopTalk();
  Object.assign(crew.chaveta, { faintUntil: 0, report: null, reported: true, mode: 'idle', mood: 'neutral' });
  events.length = 0;
  assert.ok(cast.playScene('favor', 0), 'empieza "favor"');
  const fav = untilEvent(m, events, e => e.type === 'crew-favor', 1500);
  assert.ok(fav && fav.favor === 'vigila', 'vigila un mueble');
  assert.equal(crew.chaveta.task.kind, 'vigila');
  k = 0; while (cast.scene && k++ < 2000) m.runFrame();
  assert.ok(cast.playScene('favor_nabla', 0), 'empieza "favor_nabla"');
  const fav2 = untilEvent(m, events, e => e.type === 'crew-favor' && e.favor === 'sigue', 1500);
  assert.ok(fav2, 'lo sigue');
});

test('Las voces de la banda: Pico aguda, rápida y con vibrato de pájaro; Chaveta histriónico; cambian con lo que sienten', () => {
  const r = () => 0.99;
  const ch = voiceFor('neutral', 'pico_dice', r, 'pico'), kv = voiceFor('neutral', 'chaveta_sale', r, 'chaveta');
  assert.ok(SPEAKERS.pico && SPEAKERS.chaveta);
  assert.ok(ch.pitch > 1.1 && ch.vibrato, 'Pico');
  assert.ok(kv.contour > 0.1, 'Chaveta exagera las subidas y bajadas');
  assert.equal(voiceFor('neutral', 'x', r, 'chaveta', 'drama').rhythm, 'drag', 'el drama se arrastra');
  assert.ok(voiceFor('neutral', 'x', r, 'pico', 'miedo').tremolo, 'el loro con miedo tiembla');
  // Pocas palabras para el loro.
  for (const [k, v] of Object.entries(VOICE.categories)) if (k.startsWith('pico_')) for (const e of v) assert.ok(e.text.split(' ').length <= 6, e.text);
});

test('Pico se posa sobre algo dibujado: apoya las patitas (no un cuadrado) y nunca queda en el aire', () => {
  for (const kind of ['C0:2', 'A1:4']) {
    const { m, an, cast, crew } = crewGame({ centinela: false, pico: true, kind });
    enter(m, cast);
    m.runFrame();
    const spots = crew.perches();
    assert.ok(spots.length >= 5 && spots.some(p => p.f) && spots.some(p => !p.f), `${kind}: lugares arriba de los muebles y en el piso`);
    for (const p of spots) assert.ok(standing(cast, p.x, p.y), `${kind}: (${p.x}, ${p.y}) ${p.f ? p.f.cat : 'piso'}`);
    // Un buen rato volando de un lado a otro: cada vez que está posado, está apoyado.
    const P = crew.pico;
    let checked = 0;
    for (let i = 0; i < 3000; i++) {
      Object.assign(P, { hunger: 0, sleepy: 0, snitched: true });
      if (P.mode === 'perch' && an.frame >= P.nextMove) P.nextMove = an.frame + 60;      // que cambie de lugar seguido
      m.runFrame();
      if (['perch', 'wait', 'eat', 'sleep'].includes(P.mode) && !P.away) {
        checked++;
        assert.ok(standing(cast, Math.round(P.x), Math.round(P.y)), `${kind}: en el aire en (${P.x}, ${P.y})`);
      }
    }
    assert.ok(checked > 1000, `${kind}: estuvo posado (${checked} cuadros)`);
  }
});

test('En el hombro de Centinela: las patas sobre su hombro dibujado en cada cuadro mientras él se mueve; si se da vuelta, salta al otro hombro', () => {
  const { m, an, cast, crew, events } = crewGame({ pico: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 60);
  const P = crew.pico, { f, ax } = perchSpot(cast);
  perchOn(P, f);
  placeAgent(m, ax, Math.round((f.floor + 1) / 8));
  assert.ok(untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'pico', 900), 'le avisó al jefe');
  const vic = m.vic, a = an.active, seg = cast.kit.segAt(ax, f.floor);
  const where = new Set(), sides = new Set();
  let onShoulder = 0, onHand = 0, last = null, worst = 0;
  for (let i = 0; i < 2500 && !(onShoulder > 150 && onHand > 15 && P.mode === 'shoulder'); i++) {
    // A mitad de camino el agente se va a la otra punta: Centinela lo sigue (y se da vuelta).
    if (i === 150 && seg) placeAgent(m, Math.abs(seg.x0 - ax) > Math.abs(seg.x1 - ax) ? seg.x0 + 6 : seg.x1 - 6, Math.round((f.floor + 1) / 8));
    m.runFrame();
    if (last && P.mode === 'shoulder') worst = Math.max(worst, Math.hypot(P.x - last.x, P.y - last.y) - Math.hypot(a.vis.x - last.vx, a.vis.y - last.vy));
    last = { x: P.x, y: P.y, vx: a.vis.x, vy: a.vis.y };
    if (P.hop || !['shoulder', 'cookie'].includes(P.mode)) continue;
    // En la imagen del VIC-II (sin lo que se dibuja encima): debajo de las patas del medio, el hombro de Centinela
    // (el color 2 de los robots de la sala, $D026) o, comiendo la galletita, su pinza (el color 1, $D025).
    const want = vic.regs[P.mode === 'shoulder' ? 0x26 : 0x25] & 15;
    for (const dx of [-2, -1, 0, 1]) {
      assert.equal(vic.frame[(P.y + 1 + 35) * 384 + P.x + dx + 32], want, `cuadro ${i}: la pata ${dx} sobre ${P.mode === 'shoulder' ? 'el hombro' : 'la pinza'}`);
    }
    if (P.mode === 'shoulder') { onShoulder++; where.add(a.vis.x + ',' + a.vis.y); sides.add(a.vis.nearRight); } else onHand++;
  }
  assert.ok(onShoulder > 100, `en el hombro (${onShoulder} cuadros)`);
  assert.ok(where.size > 5, `Centinela se movió (${where.size} lugares) y el loro con él`);
  assert.ok(onHand > 10, `comiendo la galletita en la pinza (${onHand} cuadros)`);
  // Ni al seguirlo ni al cambiar de hombro (si Centinela se dio vuelta: sides) se teletransporta: salta de a poco.
  assert.ok(worst <= 6, `sin saltos de golpe (${worst.toFixed(1)} píxeles, ${sides.size} hombro(s))`);
});

test('Si ve una bañera, se baña: se mete hasta la panza, chapotea y salpica (no ve nada) y después sale al borde a sacudirse', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true, index: 58 });
  enter(m, cast);
  m.runFrame();
  const tub = cast.info.furniture.find(f => f.type === 0x0C);
  assert.ok(tub, 'la sala tiene bañera');
  const P = crew.pico, tubSeg = cast.kit.segAt(8 * tub.col + 4 * tub.w, 8 * tub.floor - 1);
  // Posado cerca de la bañera y en su plataforma: la ve.
  const near = crew.perches().filter(p => cast.kit.segAt(p.x, p.floor) === tubSeg && Math.abs(p.x - (8 * tub.col + 4 * tub.w)) < 90);
  assert.ok(near.length, 'un lugar cerca de la bañera');
  Object.assign(P, { x: near[0].x, y: near[0].y, perch: near[0], mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: true,
    bathedAt: -1e9, bathAt: 0, nextMove: an.frame + 1e6, nextChat: an.frame + 1e6 });
  assert.ok(untilEvent(m, events, e => e.type === 'crew-bath', 600), 'se fue a bañar');
  frames(m, 20);
  assert.equal(P.mode, 'bath');
  assert.ok(P.y > P.bath.rim, 'metido en el agua hasta la panza');
  assert.equal(an.present.pico(), false, 'bañándose no ve nada');
  frames(m, 30);
  assert.ok(an.fx.drops.some(d => d.kind === 'splash'), 'salpica');
  assert.ok(untilEvent(m, events, e => e.type === 'crew-bath-done', 500), 'terminó de bañarse');
  assert.ok(standing(cast, Math.round(P.x), Math.round(P.y)), 'parado en el borde de la bañera');
  assert.ok(P.bathedAt > 0, 'por un rato no se vuelve a bañar');
});

test('Chaveta, el diablito (sin cuernos ni tridente): barbita, cola con punta de flecha que se mueve, ojos de gato; se ríe malvado ("JAJA")', () => {
  assert.ok(CHAVETA_ART.every(r => !r.includes('h')), 'sin cuernos');
  assert.ok(CHAVETA_ART.some(r => r.includes('g')), 'la barbita');
  const { m, an, cast, crew, events } = crewGame({ chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 40);
  const K = crew.chaveta;
  const calm = () => Object.assign(K, { hidden: null, hideBehind: null, mode: 'idle', faintUntil: 0, nextSchem: an.frame + 1e6, reported: true, face: 1, report: null, task: null });
  calm();
  let k = 0; while (an.busy() && k++ < 2000) m.runFrame();
  calm();
  const C = crew.colors().chaveta, fr = () => m.frontFrame, at = (x, y) => fr()[(y + 35) * 384 + x + 32];
  const box = () => ({ left: Math.round(K.x) - 7, top: Math.round(K.y) - 15 });
  // La cola: atrás (mirando a la derecha, a la izquierda del cuerpo), del color de la piel, y se mueve como un látigo.
  const tail = () => { const { left, top } = box(), out = []; for (let y = top + 5; y <= top + 15; y++) for (let x = left - 9; x < left; x++) if (at(x, y) === C.H) out.push(x + ',' + y); return out.join(' '); };
  m.runFrame();
  const t1 = tail();
  frames(m, 7);
  const t2 = tail();
  assert.ok(t1.length && t2.length, 'tiene cola');
  assert.notEqual(t1, t2, 'la cola se mueve');
  // Los ojos amarillos con la pupila finita (una raya negra en el medio).
  let eyes = 0;
  for (let i = 0; i < 20 && eyes < 6; i++) {
    m.runFrame();
    const { left, top } = box();
    eyes = 0;
    for (let y = top + 4; y <= top + 5; y++) for (let x = left + 1; x <= left + 12; x++) if (at(x, y) === C.e) eyes++;
  }
  assert.ok(eyes >= 6, `ojos amarillos (${eyes} píxeles)`);
  // Se ríe: el "je-je-je", "JAJA" arriba de la cabeza, los puños arriba (en dos tiempos) y salta de la risa.
  assert.ok(crew.cackle('chaveta_malvado'), 'se ríe');
  assert.ok(events.some(e => e.type === 'crew-laugh'));
  assert.ok(an.fx.emotes.some(e => e.text === 'JAJA'), '"JAJA"');
  const arms = new Set(), ys = new Set();
  for (let i = 0; i < 30; i++) { m.runFrame(); arms.add(K.arms); ys.add(box().top + (K.cackleUntil > an.frame ? (an.frame >> 2) & 1 : 0)); }
  assert.ok(arms.has('cackleA') && arms.has('cackleB'), `sacude los puños (${[...arms]})`);
  assert.ok(VOICE.categories.chaveta_viene && VOICE.categories.chaveta_llama, 'frases de la llamada');
  // Sin tridente: ni la pose ni el dibujo.
  k = 0; while (K.cackleUntil > an.frame && k++ < 200) m.runFrame();
  frames(m, 2);
  assert.ok(!('tridentUntil' in K) && K.arms !== 'trident', 'sin tridente');
});

test('Chaveta te descubre y no hay jefe: corre a una terminal y llama a Centinela; a los 10 segundos llega teletransportado al lado de la terminal y te buchonea', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 30);
  const K = crew.chaveta, seg = cast.nav.segs[K.seg];
  placeAgent(m, Math.abs(seg.x0 - K.x) > Math.abs(seg.x1 - K.x) ? seg.x0 + 4 : seg.x1 - 4, Math.round((seg.y + 1) / 8));
  assert.ok(untilEvent(m, events, e => e.type === 'crew-call-start', 400), 'corre a la terminal');
  assert.ok(untilEvent(m, events, e => e.type === 'crew-typing', 1200), 'llegó y teclea');
  const term = K.call.t;
  assert.equal(term.type, 0x02, 'una terminal de seguridad');
  assert.ok(Math.abs(K.x - (8 * term.col + 12)) < 4, 'parado frente a la terminal');
  assert.ok(untilEvent(m, events, e => e.type === 'crew-call', 300), 'llamó');
  const t0 = an.frame;
  assert.ok(!an.active, 'todavía no llegó');
  const come = untilEvent(m, events, e => e.type === 'android-summoned', 700);
  assert.ok(come && come.by === 'chaveta', 'llegó Centinela: lo llamó Chaveta');
  assert.ok(Math.abs(an.frame - t0 - 500) <= 2, `a los 10 segundos (${an.frame - t0} cuadros)`);
  assert.ok(an.active.teleport, 'teletransportado');
  assert.ok(Math.abs(an.shoulderPos().x - (8 * term.col + 12)) < 48, 'al lado de la terminal');
  assert.ok(events.some(e => e.type === 'crew-laugh'), 'se rió, malvado');
  assert.ok(untilEvent(m, events, e => e.type === 'crew-report' && e.by === 'chaveta' && e.to === 'centinela', 700), 'te buchoneó');
  // Si el agente se va de la sala antes de que llegue, el soplo le llega igual (en otra sala).
  const g = crewGame({ centinela: false, chaveta: true });
  g.an.mem.introduced = true;
  enter(g.m, g.cast);
  frames(g.m, 30);
  const K2 = g.crew.chaveta, s2 = g.cast.nav.segs[K2.seg];
  placeAgent(g.m, Math.abs(s2.x0 - K2.x) > Math.abs(s2.x1 - K2.x) ? s2.x0 + 4 : s2.x1 - 4, Math.round((s2.y + 1) / 8));
  assert.ok(untilEvent(g.m, g.events, e => e.type === 'crew-call', 1800), 'llamó');
  assert.equal(g.an.mind.reports.length, 0);
  g.cast.deactivate();
  assert.equal(g.an.mind.reports.length, 1, 'el soplo queda para el jefe');
});

test('Plataformas móviles: mientras el agente sube o baja, los personajes se siguen moviendo (una vez por cuadro)', () => {
  const { m, an, cast, crew } = crewGame({ centinela: false, pico: true });
  enter(m, cast);
  frames(m, 5);
  const P = crew.pico;
  for (const dir of [JOY.UP, JOY.DOWN]) {
    const lift = an.roomInfo(cast.room).data.lifts[0];
    placeAgent(m, 8 * lift.col + 12, lift.row);
    frames(m, 5);
    // El loro sale volando a otro lado justo cuando arranca el viaje.
    Object.assign(P, { mode: P.mode === 'fly' ? 'fly' : 'perch', hunger: 0, sleepy: 0, snitched: true, nextMove: an.frame });
    const f0 = an.frame, d0 = m.framesDone, xs = new Set();
    m.joy2 = dir;
    for (let i = 0; i < 100; i++) { m.runFrame(); xs.add(Math.round(P.x) + ',' + Math.round(P.y)); }
    m.joy2 = 0;
    const ticks = an.frame - f0, done = m.framesDone - d0;
    assert.ok(ticks >= done - 3 && ticks <= done, `${dir === JOY.UP ? 'sube' : 'baja'}: ${ticks} de ${done} cuadros`);
    assert.ok(xs.size > 20, `el loro siguió volando (${xs.size} lugares)`);
    assert.notEqual(an.roomInfo(cast.room).data.lifts[0].row, lift.row, 'el ascensor se movió');
  }
});

test('Al empezar la partida habla primero Centinela: tranquilo (ánimo neutro), se presenta y no conoce al agente; los demás esperan', () => {
  // La primera sala no es de Centinela, pero en la primera sala de la partida está siempre.
  const { m, an, cast, events } = crewGame({ centinela: false, tuerca: true, nabla: true, pico: true, chaveta: true, presented: false });
  an.firstRoomHost = true;
  assert.equal(an.mind.who.centinela.met, false, 'todavía no lo conoce nadie');
  enter(m, cast);
  assert.ok(an.active, 'Centinela está en la primera sala');
  const said = [];
  let last = null, othersDuring = [];
  for (let i = 0; i < 1500 && said.length < 7; i++) {
    m.runFrame();
    const t = an.talk;
    if (t && t !== last && !t.sfx) { last = t; said.push({ who: t.who || 'centinela', cat: t.cat, mood: t.mood, text: t.text }); }
    if (t && !t.sfx && (t.who || 'centinela') !== 'centinela' && said.filter(s => s.cat === 'd-presentacion').length && an.firstWords()) othersDuring.push(t.text);
  }
  assert.ok(said.length >= 2, 'hablaron');
  assert.equal(said[0].who, 'centinela', `el primero es Centinela (${said[0].who}: ${said[0].text})`);
  assert.equal(said[0].cat, 'd-presentacion', 'y se presenta');
  const pres = said.filter(s => s.cat === 'd-presentacion');
  assert.ok(pres.every(s => s.mood === 'neutral'), `tranquilo: ${pres.map(s => s.mood)}`);
  const firstOther = said.findIndex(s => s.who !== 'centinela');
  assert.ok(firstOther === -1 || said.slice(0, firstOther).every(s => s.cat === 'd-presentacion'), 'nadie habla antes de que termine de presentarse');
  assert.deepEqual(othersDuring, [], 'ni en el medio');
  // Nabla tampoco lo conoce: lo escanea y no lo tiene registrado; no hay "el intruso del que le informé".
  const nab = said.find(s => s.who === 'nabla');
  if (nab) assert.ok(['nabla_desconocido', 'nabla_oyo'].includes(nab.cat), `Nabla: ${nab.cat} "${nab.text}"`);
  assert.ok(!said.some(s => /del que le informé/.test(s.text)), 'Centinela no le había informado nada a Nabla');
  assert.ok(!events.some(e => e.type === 'cast-scene' && e.kind === 'chisme'));
});

test('Pico ve a lo largo de su piso (también del otro lado de un hueco, si no hay pared) y, pasado un rato, vuelve a avisar', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true });
  an.mem.introduced = true;
  enter(m, cast);
  m.runFrame();
  const P = crew.pico, segs = cast.nav.segs, solid = cast.info.grid.solid;
  const clear = (row, x0, x1) => { for (let c = x0 >> 3; c <= x1 >> 3; c++) if (solid[row - 1][c] || solid[row - 2][c]) return false; return true; };
  // Dos tramos del mismo piso separados por un hueco (sin pared), con un lugar para el loro en uno y el agente en el otro.
  let pair = null;
  for (const a of segs) for (const b of segs) {
    if (pair || a === b || a.row !== b.row || b.x0 <= a.x1) continue;
    const spot = crew.perches().find(q => cast.kit.segAt(q.x, q.floor) === a && b.x0 + 4 - q.x <= PICO_SIGHT - 4);
    if (spot && clear(a.row, spot.x, b.x0 + 4)) pair = { spot, b };
  }
  if (pair) {
    events.length = 0;
    Object.assign(P, { x: pair.spot.x, y: pair.spot.y, perch: pair.spot, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: false,
      report: null, nextMove: an.frame + 1e6, nextChat: an.frame + 1e6, bathedAt: 1e9, startled: an.frame });
    placeAgent(m, pair.b.x0 + 4, pair.b.row);
    assert.ok(untilEvent(m, events, e => e.type === 'crew-saw', 40), 'lo ve del otro lado del hueco');
  }
  // Pasados 30 segundos del último aviso, si lo vuelve a ver, avisa otra vez.
  const { f, ax } = perchSpot(cast);
  an.summoning = null;
  Object.assign(P, { report: null, away: false, fetching: false });
  perchOn(P, f);
  Object.assign(P, { nextMove: an.frame + 1e6, nextChat: an.frame + 1e6, startled: an.frame });
  placeAgent(m, ax, Math.round((f.floor + 1) / 8));
  events.length = 0;
  assert.ok(untilEvent(m, events, e => e.type === 'crew-saw', 60), 'lo ve');
  an.summoning = null;
  perchOn(P, f);
  Object.assign(P, { snitched: true, snitchedAt: an.frame - 1600, report: null, away: false, fetching: false, nextMove: an.frame + 1e6, startled: an.frame });
  events.length = 0;
  assert.ok(untilEvent(m, events, e => e.type === 'crew-saw', 60), 'avisa otra vez');
});

test('En el hombro, si Centinela se mueve muchísimo, el loro aletea para no caerse y le pide que se quede quieto', () => {
  const { m, an, cast, crew, events } = crewGame({ pico: true });
  an.mem.introduced = true;
  crew.mem.campana = true;                                                  // (sin la escena del campana en el medio)
  enter(m, cast);
  frames(m, 60);
  const P = crew.pico, a = an.active;
  let k = 0; while ((an.talk || an.script) && k++ < 2000) m.runFrame();
  // En el hombro del jefe (tranquilo: que no se la agarre con él).
  Object.assign(P, { mode: 'shoulder', perch: null, fly: null, hop: null, side: undefined, deliverAt: 0, cookieAt: 0, report: null, nextChat: an.frame + 1e6 });
  an.mood.ira = 0;
  let flapped = false, said = null;
  for (let i = 0; i < 400 && !said; i++) {
    a.x += (i >> 4) & 1 ? -2.6 : 2.6;                                         // va y viene a toda velocidad
    m.runFrame();
    if (P.mode === 'shoulder' && P.flapUntil > an.frame) flapped = true;
    if (an.talk && an.talk.who === 'pico' && an.talk.cat === 'pico_quieto') said = an.talk.text;
  }
  assert.ok(events.some(e => e.type === 'crew-dizzy'), 'se marea');
  assert.ok(flapped, 'aletea para no caerse');
  assert.ok(said, 'le pide que se quede quieto');
  // Quieto de nuevo: se le pasa.
  frames(m, 120);
  assert.ok(P.mode !== 'shoulder' || P.ride < 30, 'tranquilo otra vez');
});

test('El loro amigo se para arriba de la cabeza de Tuerca (sobre su dibujo) y se mueve con él', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, pico: true, tuerca: true });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  frames(m, 30);
  cast.gang.loyalty.pico = 0.1;                                             // se pasó del lado del agente
  const P = crew.pico, T = cast.tuerca;
  assert.ok(T, 'está Tuerca');
  // Posado cerca de Tuerca.
  const near = crew.perches().sort((p, q) => Math.hypot(p.x - T.x, p.y - T.y) - Math.hypot(q.x - T.x, q.y - T.y))[0];
  Object.assign(P, { x: near.x, y: near.y, perch: near, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: true,
    report: null, nextMove: an.frame + 1e6, nextChat: an.frame + 1e6, hintAt: an.frame + 1e6, tuercaAt: 0, bathedAt: 1e9 });
  assert.ok(untilEvent(m, events, e => e.type === 'crew-on-tuerca', 600), 'vuela a la cabeza de Tuerca');
  const C = cast.colors, head = new Set([C.H, C.h]);
  const where = new Set();
  let on = 0;
  for (let i = 0; i < 300; i++) {
    if (i === 60) cast.goTo(T.seg, T.x < 160 ? T.x + 60 : T.x - 60, 0.8);          // Tuerca camina
    m.runFrame();
    if (P.mode !== 'tuerca' || P.hop) continue;
    on++;
    const sp = cast.kit.tuercaPerch(T, P.onTuerca.right);
    assert.deepEqual([P.x, P.y], [sp.x, sp.y], 'arriba de su cabeza');
    for (const dx of [-2, -1, 0, 1]) {
      const px = m.frontFrame[(P.y + 1 + 35) * 384 + P.x + dx + 32];
      assert.ok(head.has(px), `cuadro ${i}: la pata ${dx} sobre la cabeza de Tuerca (${px})`);
    }
    where.add(Math.round(T.x));
  }
  assert.ok(on > 100, `arriba de Tuerca (${on} cuadros)`);
  assert.ok(where.size > 5, `Tuerca caminó (${where.size} lugares) y el loro con él`);
  assert.ok(events.some(e => e.type === 'crew-on-tuerca'));
});

test('La pandilla: roles, lealtad (los golpes de un jefe la bajan, un premio la sube) y cómo responde cada uno al maltrato', () => {
  assert.equal(gang.ROLES.nabla, 'lugarteniente');
  assert.equal(gang.ROLES.centinela, 'soldado');
  assert.equal(gang.ROLES.pico, 'campana');
  assert.equal(gang.ROLES.chaveta, 'aspirante');
  assert.equal(gang.ROLES.tuerca, 'nuevo');
  const g = gang.createGang();
  assert.equal(gang.stance(g, 'pico'), 'leal');
  gang.hurt(g, 'pico', 'jefe');
  assert.ok(g.loyalty.pico < gang.LOYALTY0.pico - 0.2 && g.fear.pico > 0.3, 'un golpe del jefe: menos lealtad, más miedo');
  gang.hurt(g, 'pico', 'jefe');
  assert.equal(gang.stance(g, 'pico'), 'duda', 'ya no buchonea');
  gang.hurt(g, 'pico', 'jefe');
  assert.equal(gang.stance(g, 'pico'), 'traidor', 'se pasa del lado del agente');
  const before = g.loyalty.chaveta;
  gang.hurt(g, 'chaveta', 'robot');
  assert.ok(before - g.loyalty.chaveta < 0.1, 'un robot baja poco');
  gang.reward(g, 'chaveta');
  assert.ok(g.loyalty.chaveta > before - 0.05, 'un premio la sube');
  // Hirschman: el leal aguanta; el que duda protesta si no lo ven; el traidor sin nadie que lo pare se va.
  assert.equal(gang.response(g, 'chaveta', true), 'aguanta');
  g.loyalty.tuerca = 0.45;
  assert.equal(gang.response(g, 'tuerca', true), 'aguanta');
  assert.equal(gang.response(g, 'tuerca', false), 'protesta');
  g.loyalty.tuerca = 0.1;
  assert.equal(gang.response(g, 'tuerca', false), 'se va');
  assert.equal(gang.response(g, 'tuerca', true), 'protesta');
});

test('Un jefe muy enojado se la agarra con el que tiene cerca: lo lastima, se asusta y después queda triste, y le baja la lealtad (los demás se asustan)', () => {
  const { m, an, cast, crew, events } = crewGame({ pico: true, tuerca: true });
  an.mem.introduced = true;
  cast.mem.presented = cast.mem.met = true;
  crew.mem.campana = true;
  enter(m, cast);
  frames(m, 60);
  let k = 0; while ((an.talk || an.script || cast.scene) && k++ < 2000) m.runFrame();
  const P = crew.pico, g = cast.gang, before = g.loyalty.pico, tuercaFear = g.fear.tuerca;
  Object.assign(P, { mode: 'shoulder', perch: null, fly: null, hop: null, side: undefined, deliverAt: 0, cookieAt: 0, report: null, nextChat: an.frame + 1e6 });
  if (cast.tuerca) { const T = cast.tuerca, s = cast.nav.segs[T.seg]; T.x = Math.abs(s.x0 - an.active.x) > Math.abs(s.x1 - an.active.x) ? s.x0 : s.x1; }
  events.length = 0;
  let hit = null;
  for (let i = 0; i < 900 && !hit; i++) { an.mood.ira = 0.95; m.runFrame(); hit = events.find(e => e.type === 'gang-hurt' && e.who === 'pico'); }
  assert.ok(events.some(e => e.type === 'gang-lash' && e.by === 'centinela' && e.who === 'pico'), 'Centinela se la agarró con Pico');
  assert.ok(hit && hit.source === 'centinela', 'lo lastimó (un manotazo)');
  assert.ok(g.loyalty.pico <= before - 0.2, `le bajó la lealtad (${before} -> ${g.loyalty.pico})`);
  assert.equal(P.mood, 'miedo', 'asustado');
  assert.notEqual(P.mode, 'shoulder', 'lo sacó del hombro');
  assert.ok(an.fx.drops.some(d => d.kind === 'feather'), 'plumas');
  if (cast.tuerca) assert.ok(g.fear.tuerca > tuercaFear, 'Tuerca lo vio y se asustó');
  an.mood.ira = 0;
  frames(m, 260);
  assert.equal(P.mood, 'triste', 'y después triste');
  assert.ok(events.some(e => e.type === 'gang-response' && e.who === 'pico'), 'responde (aguanta, protesta o se va)');
});

test('Si Centinela ve que uno no colabora (Pico se calla delante de él), va a una terminal y llama a Nabla; Nabla llega a los 10 segundos y lo castiga', () => {
  const { m, an, cast, crew, events } = crewGame({ pico: true });
  an.mem.introduced = true;
  crew.mem.campana = true;
  enter(m, cast);
  frames(m, 60);
  let k = 0; while ((an.talk || an.script || cast.scene) && k++ < 2000) m.runFrame();
  const P = crew.pico, a = an.active, g = cast.gang;
  g.loyalty.pico = 0.45;                                                     // ya duda: no buchonea
  // Posado cerca de Centinela (lo vigila) y el agente en su piso.
  const spots = crew.perches().filter(q => q.f).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y + 30) - Math.hypot(q.x - a.x, q.y - a.y + 30));
  let sp = null, ax = null;
  for (const q of spots) {
    const seg = cast.kit.segAt(q.x, q.floor), v = seg && [q.x + 40, q.x - 40, q.x + 60, q.x - 60].find(t => t >= seg.x0 + 4 && t <= seg.x1 - 4);
    if (v !== undefined && v !== null) { sp = q; ax = v; break; }
  }
  Object.assign(P, { x: sp.x, y: sp.y, perch: sp, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: false, report: null,
    nextMove: an.frame + 1e6, nextChat: an.frame + 1e6, startled: an.frame, bathedAt: 1e9 });
  a.x = sp.x + 12; a.y = sp.y + 41;                                          // Centinela, al lado: lo vigila
  placeAgent(m, ax, Math.round((sp.floor + 1) / 8));
  events.length = 0;
  const silent = untilEvent(m, events, e => e.type === 'crew-silent', 120);
  assert.ok(silent && silent.watched === 'centinela', 'se calla delante de Centinela');
  assert.ok(events.some(e => e.type === 'gang-offense' && e.who === 'pico' && e.by === 'centinela'), 'Centinela nota que no colabora');
  assert.ok(untilEvent(m, events, e => e.type === 'android-call-start', 60), 'va a una terminal');
  assert.ok(untilEvent(m, events, e => e.type === 'android-typing', 900), 'teclea');
  assert.equal(an.active.arms.near.anim, 'typing');
  const call = untilEvent(m, events, e => e.type === 'gang-call', 300);
  assert.ok(call, 'llama a Nabla');
  const t0 = an.frame, before = g.loyalty.pico;
  const arrives = untilEvent(m, events, e => e.type === 'gang-nabla-arrives', 700);
  assert.ok(arrives && cast.nabla, 'llega Nabla');
  assert.ok(Math.abs(an.frame - t0 - 500) <= 30, `a los 10 segundos (${an.frame - t0} cuadros)`);
  const hurt = untilEvent(m, events, e => e.type === 'gang-hurt' && e.who === 'pico' && e.source === 'nabla', 900);
  assert.ok(hurt, 'Nabla lo castiga (le dispara)');
  assert.ok(g.loyalty.pico < before, 'la lealtad baja');
  assert.ok(['miedo', 'triste'].includes(crew.pico.mood), 'asustado o triste');
});

test('Con la lealtad baja y sin un jefe vigilando, ayudan al agente; delante de un jefe se hacen los distraídos', () => {
  // Chaveta, del lado del agente, sin jefe: le muestra dónde hay algo.
  const { m, an, cast, crew, events } = crewGame({ centinela: false, chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 30);
  cast.gang.loyalty.chaveta = 0.1;
  const K = crew.chaveta, seg = cast.nav.segs[K.seg];
  Object.assign(K, { reported: false, nextSchem: an.frame + 1e6 });
  placeAgent(m, Math.abs(seg.x0 - K.x) > Math.abs(seg.x1 - K.x) ? seg.x0 + 4 : seg.x1 - 4, Math.round((seg.y + 1) / 8));
  assert.ok(untilEvent(m, events, e => e.type === 'crew-help' && e.who === 'chaveta', 200), 'sin jefe: lo ayuda');
  assert.ok(!events.some(e => e.type === 'crew-report' && e.by === 'chaveta'), 'no lo buchonea');
  // Con Centinela al lado: se calla (y Centinela lo nota).
  const g2 = crewGame({ chaveta: true });
  g2.an.mem.introduced = true;
  enter(g2.m, g2.cast);
  frames(g2.m, 30);
  let k = 0; while ((g2.an.talk || g2.an.script || g2.cast.scene) && k++ < 2000) g2.m.runFrame();
  g2.cast.gang.loyalty.chaveta = 0.1;
  const K2 = g2.crew.chaveta, s2 = g2.cast.nav.segs[K2.seg], a = g2.an.active;
  a.x = K2.x + 12; a.y = K2.y + 30;
  Object.assign(K2, { reported: false, nextSchem: g2.an.frame + 1e6, hidden: null, hideBehind: null, mode: 'idle' });
  placeAgent(g2.m, Math.abs(s2.x0 - K2.x) > Math.abs(s2.x1 - K2.x) ? s2.x0 + 4 : s2.x1 - 4, Math.round((s2.y + 1) / 8));
  const sil = untilEvent(g2.m, g2.events, e => e.type === 'crew-silent' && e.who === 'chaveta', 200);
  assert.ok(sil && sil.watched, 'delante del jefe se hace el distraído');
  assert.ok(!g2.events.some(e => e.type === 'crew-help'), 'no lo ayuda delante del jefe');
});

// Pico en el hombro de Centinela, quieto (sin soplo, premio ni charla pendientes).
function picoOnShoulder(opts) {
  const g = crewGame({ pico: true, ...opts });
  const { m, an, cast, crew } = g;
  an.mem.introduced = true;
  crew.mem.campana = true;
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  frames(m, 60);
  let k = 0; while ((an.talk || an.script || cast.scene) && k++ < 2000) m.runFrame();
  Object.assign(crew.pico, { mode: 'shoulder', perch: null, fly: null, hop: null, side: undefined, deliverAt: 0, cookieAt: 0,
    report: null, nextChat: an.frame + 1e6, spinT: 0 });
  an.mood.ira = 0;
  return g;
}
// Rabietas de Centinela una atrás de otra durante n cuadros.
const tantrum = a => { if (!a.tantrum) a.tantrum = { t: 0, fury: false }; };
const shakeFor = (m, a, n) => { for (let i = 0; i < n; i++) { tantrum(a); m.runFrame(); } };

test('Si a Centinela le agarra una rabieta, Pico se agarra fuerte y aletea con miedo, pero se queda en el hombro', () => {
  const { m, an, crew, events } = picoOnShoulder();
  const P = crew.pico, a = an.active;
  a.nextTantrum = Infinity;
  tantrum(a);                                                                // una sola rabieta (36 cuadros)
  let flap = 0, scared = 0;
  for (let i = 0; i < 70; i++) { m.runFrame(); if (P.flapUntil > an.frame) flap++; if (P.mood === 'miedo') scared++; }
  assert.ok(flap > 30 && scared > 30, `se agarra y aletea (${flap}), con miedo (${scared})`);
  frames(m, 200);
  assert.equal(P.mode, 'shoulder', 'una rabieta la aguanta');
  assert.ok(!events.some(e => e.type === 'crew-dizzy-escape'), 'no se escapa');
});

test('Si a Centinela le agarran rabietas seguidas, Pico se marea ("@") y se escapa: fuera de la pantalla, a otro lugar o a la cabeza de Tuerca', () => {
  // Fuera de la pantalla, asustado.
  {
    const { m, an, crew, events } = picoOnShoulder();
    const P = crew.pico;
    crew.spinEscape = 'afuera';
    shakeFor(m, an.active, 100);
    const e = events.find(x => x.type === 'crew-dizzy-escape');
    assert.ok(e && e.to === 'afuera', 'se marea y se escapa');
    assert.ok(an.fx.emotes.some(x => x.text === '@'), 'con el "@" del mareo');
    assert.ok(events.some(x => x.type === 'crew-flee'), 'sale volando');
    let k = 0; while (!P.away && k++ < 900) m.runFrame();
    assert.ok(P.away && P.fled, 'se fue');
    assert.ok(P.x < 0 || P.x >= 320, 'fuera de la pantalla');
    frames(m, 300);
    assert.ok(P.away, 'y no vuelve (en esta visita)');
  }
  // A otro lugar de la sala, lejos del jefe.
  {
    const { m, an, crew, events } = picoOnShoulder();
    const P = crew.pico;
    crew.spinEscape = 'lejos';
    shakeFor(m, an.active, 100);
    assert.equal(events.find(x => x.type === 'crew-dizzy-escape').to, 'lejos');
    let k = 0; while (P.mode === 'fly' && k++ < 600) m.runFrame();
    assert.ok(!P.away && P.perch, 'posado en otro lugar de la sala');
    const sh = an.shoulderPos();
    assert.ok(!sh || Math.hypot(P.x - sh.x, P.y - sh.y) > 40, 'lejos del jefe');
  }
  // A la cabeza de Tuerca, su refugio: se queda aunque el jefe lo mire y Tuerca lo consuela; cuando se le pasa, se va.
  {
    const { m, an, cast, crew, events } = picoOnShoulder({ tuerca: true });
    const P = crew.pico, T = cast.tuerca;
    assert.ok(T, 'está Tuerca');
    // Tuerca a la vista y quieto (sin esconderse del jefe).
    const still = () => Object.assign(T, { hidden: null, mode: 'idle', hurt: null, frozenUntil: an.frame + 60 });
    crew.spinEscape = 'tuerca';
    for (let i = 0; i < 90; i++) { still(); tantrum(an.active); m.runFrame(); }
    assert.equal(events.find(x => x.type === 'crew-dizzy-escape').to, 'tuerca');
    const on = untilEvent(m, events, x => x.type === 'crew-on-tuerca' && x.refuge, 600);
    assert.ok(on, 'vuela a la cabeza de Tuerca');
    let stay = 0, consoled = false;
    for (let i = 0; i < 300; i++) {
      still();
      m.runFrame();
      if (P.mode === 'tuerca') stay++;
      consoled = consoled || (an.talk && an.talk.cat === 'tuerca_loro_mareado');
    }
    assert.ok(stay > 250, `se queda en su refugio (${stay} cuadros)`);
    // (si los otros están hablando, el consuelo espera su turno)
    for (let i = 0; i < 600 && !consoled; i++) { still(); m.runFrame(); consoled = !!(an.talk && an.talk.cat === 'tuerca_loro_mareado'); }
    assert.ok(consoled, 'Tuerca lo consuela');
    let k = 0; while (P.mode === 'tuerca' && k++ < 900) { still(); m.runFrame(); }
    assert.ok(P.mode !== 'tuerca', 'cuando se le pasa, se va');
  }
});

test('Si el agente le salta por arriba, se agacha para que no lo lastime; si está enojado, le hace un gesto de enojo ("#@$%!")', () => {
  const { m, an, cast, crew, events } = crewGame({ centinela: false, tuerca: true });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  frames(m, 40);
  const T = cast.tuerca;
  // Tuerca quieto en el medio de una plataforma larga; el agente a su izquierda, en esa plataforma.
  const s = cast.nav.segs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  const mid = Math.round((s.x0 + s.x1) / 2);
  const hold = () => Object.assign(T, { seg: s.id, x: mid, y: s.y, route: [], goalSeg: s.id, goalX: mid, jump: null, hidden: null, hideBehind: null,
    mode: 'idle', decided: an.frame + 1e6, nextHint: Infinity, mood: 'enojado', moodUntil: an.frame + 1e6 });
  hold();
  placeAgent(m, mid - 40, s.row);
  frames(m, 5);
  events.length = 0;
  // Salto mortal hacia la derecha (por arriba de Tuerca).
  let ducked = false;
  m.joy2 = JOY.RIGHT | JOY.FIRE;
  for (let i = 0; i < 70; i++) {
    if (i > 2) m.joy2 = JOY.RIGHT;
    if (!ducked) Object.assign(T, { mood: 'enojado', moodUntil: an.frame + 1e6 });       // enojado (hasta que se agacha)
    m.runFrame();
    T.x = mid; T.goalX = mid;
    if (an.frame < (T.duckUntil || 0)) ducked = true;
  }
  m.joy2 = 0;
  frames(m, 30);
  assert.ok(ducked, 'se agachó');
  const j = events.find(e => e.type === 'gang-jumped' && e.who === 'tuerca');
  assert.ok(j && j.angry, 'le saltaron por arriba, y estaba enojado');
  assert.ok(an.fx.emotes.some(e => e.text === '#@$%!') || T.fistUntil > an.frame - 40, 'el gesto de enojo');
});

test('Chaveta señala con la manito que flota (sin brazo) y con el cuerpo: se agacha, la mano sale, se pasa, se asienta y al final vuelve al hombro', () => {
  const { m, an, cast, crew } = crewGame({ centinela: false, chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 30);
  const K = crew.chaveta;
  if (K.hidden) crew.kit.popOut(K);
  // En el medio de su plataforma, mirando para el lado que tiene más lugar (para que la mano no llegue al borde).
  const seg = cast.nav.segs[K.seg], mid = Math.round((seg.x0 + seg.x1) / 2);
  Object.assign(K, { x: mid, reported: false, nextSchem: an.frame + 1e6, mode: 'idle', report: null, route: [], goalSeg: K.seg, goalX: mid, cackleUntil: 0 });
  frames(m, 10);
  const dir = K.x < 160 ? 1 : -1, f0 = an.frame, C = devilColors('chaveta', m.vic.regs[0x21] & 15);
  K.face = dir;
  K.pointUntil = f0 + 70; K.pointAt = { x: K.x + 80 * dir, y: K.y - 12, until: f0 + 70 };
  const FW = PAL.VISIBLE_W, at = (x, y) => m.frontFrame[(35 + y) * FW + 32 + x];
  const log = [];
  let air = -1;
  for (let i = 0; i < 76; i++) {
    m.runFrame();
    const h = K.aimSide ? { ...K.handTip } : null;
    log.push(h);
    // Sosteniendo: entre el hombro y la mano no hay brazo (aire).
    if (h && h.phase === 'sostiene' && air < 0) {
      const sh = h.shoulder, n = Math.ceil(Math.hypot(h.x - sh.x, h.y - sh.y));
      air = 0;
      for (let j = 1; j < n; j++) {
        const c = at(Math.round(sh.x + (h.x - sh.x) * j / n), Math.round(sh.y + (h.y - sh.y) * j / n));
        if (c !== C.H && c !== 0 && c !== h.fill) air++;
      }
      assert.equal(at(h.x, h.y), h.fill, 'la punta del dedo, del color de la manito');
      assert.ok(Math.sign(h.x - K.x) === dir, `del lado de lo que señala (${h.x} / ${K.x})`);
    }
  }
  const on = log.filter(Boolean);
  const phases = on.map(h => h.phase).filter((p, i, all) => p !== all[i - 1]);
  assert.deepEqual(phases, ['preparacion', 'golpe', 'asienta', 'sostiene', 'retirada'], 'las fases del gesto');
  assert.ok(on[0].dist <= 0, 'empieza en el hombro (la anticipación)');
  assert.equal(Math.max(...on.map(h => h.dist)), AIM.reach + AIM.over, 'se pasa');
  assert.ok(air >= 1, `la mano flota separada del cuerpo (${air} píxeles de aire)`);
  assert.ok(on[on.length - 1].dist < AIM.reach, 'vuelve al hombro');
  assert.ok(log[log.length - 1] === null, 'y deja de señalar');
});

// Pedido del usuario: "cuando algún objeto se terminó de buscar y desapareció los robots asuman que ese objeto ya se
// juntó, o sea que no está más y no pueden señalarlo o hablar de ese objeto".
test('Chaveta no señala un mueble que ya no está: si el agente lo termina de revisar mientras lo señala, baja la mano', () => {
  const { m, an, cast, crew, ram } = crewGame({ centinela: false, chaveta: true });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 30);
  const K = crew.chaveta;
  if (K.hidden) crew.kit.popOut(K);
  const info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(x => /^mueble_/.test(x.cat) && !an.isGone(x));
  const f = info.furniture[k], at = 0x0400 + info.data.furnitureOffset + 4 * k + 3;
  const seg = cast.nav.segs[K.seg], mid = Math.round((seg.x0 + seg.x1) / 2), fx = 8 * f.col + 4 * f.w;
  Object.assign(K, { x: mid, reported: false, nextSchem: an.frame + 1e6, mode: 'idle', report: null, route: [], goalSeg: K.seg, goalX: mid, cackleUntil: 0 });
  K.face = Math.sign(fx - K.x) || 1;
  K.pointUntil = an.frame + 200; K.pointAt = { x: fx, y: 8 * f.row + 4, until: K.pointUntil, f };
  frames(m, 20);
  assert.ok(K.arms === 'pointR' || K.arms === 'pointL', 'lo señala');
  // El juego le pone $F0 y lo borra.
  ram[at] = 0xF0;
  frames(m, 2);
  assert.ok(an.isGone(f), 'ya no está');
  assert.ok(K.pointUntil <= an.frame + AIM.back && !K.pointAt.f, `baja la mano (la retirada del gesto: ${K.pointUntil - an.frame} cuadros)`);
  frames(m, AIM.back + 1);
  assert.ok(K.arms !== 'pointR' && K.arms !== 'pointL', `ya no señala (${K.arms})`);
});
