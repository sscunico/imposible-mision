// Las tarjetas de liberar (src/game/freedom.js, src/game/card-art.js) y la siesta con la lealtad (src/game/gang.js):
// el cartel de la tarjeta al revisar un mueble, LIBERAR en la terminal, los que se quedan despiertos en la siesta y lo
// que hacen los liberados (y los que perdieron toda la lealtad): desarmar robots, tirarle tuercas a Nabla y defender
// al agente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, HOOKS } from '../src/game/android.js';
import { installCast, ATTACK } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installTerminal, COLS } from '../src/game/terminal.js';
import { installFreedom, WORK, HITS, REBEL, PARTS, CABLES, SCREWS } from '../src/game/freedom.js';
import { STRIKE, STRIKE_HIT, STRIKE_END } from '../src/game/android-art.js';
import { cardBytes, cardPicture, CARD_WHO, CARD_W, CARD_H } from '../src/game/card-art.js';
import * as gang from '../src/game/gang.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const W = PAL.VISIBLE_W;

// La sala de siempre (a la derecha del ascensor del arranque), con los que se pidan, y las tarjetas de liberar.
function freeGame({ centinela = false, tuerca = false, nabla = false, pico = false, chaveta = false, barra = [], kind = 'C0:2', terminal = false } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const onEvent = e => events.push(e);
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent });
  const cast = installCast(m, an, { onEvent });
  const crew = installCrew(m, an, cast, { onEvent });
  const term = terminal ? installTerminal(m, { onEvent }) : null;
  const F = installFreedom(m, an, cast, crew, { onEvent });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && `${r.cls}:${r.room.robots.length}` === kind);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  const want = { tuerca, nabla, pico, chaveta, ...Object.fromEntries(barra.map(x => [x, true])) };
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (want[k]) cast.hosts[k].add(number); }
  if (!centinela) an.hosts.delete(number); else an.hosts.add(number);
  an.mem.introduced = true;
  an.firstRoomHost = centinela;
  return { m, st, an, cast, crew, term, F, room: st.rooms[ni], events, ram: m.bus.ram };
}
function enter(m, cast) {
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
}
const until = (m, pred, max = 1500) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };
const robotCount = ram => (ram[0x54] === 0xFF ? 0 : Math.floor(ram[0x54] / 6) + 1);
// Camina hasta x (en la sala) por su piso.
function walkTo(m, an, x) {
  for (let t = 0; t < 600 && Math.abs(an.agentState().x - x) >= 3; t++) { m.joy2 = an.agentState().x < x ? JOY.RIGHT : JOY.LEFT; m.runFrame(); }
  m.joy2 = 0; frames(m, 5);
}
// La siesta, como la de la terminal: los robots quietos ($47 = $40, que sube hasta $FF) en esta sala.
function siesta(m, an) { an.sleepRoom = m.expansion.current; m.bus.ram[0x47] = 0x40; }
// Sin robots en la sala (para probar lo de Nabla sin que salgan a desarmar).
function noRobots(m) { m.bus.ram[0x54] = 0xFF; m.vic.write(0x15, m.vic.regs[0x15] & ~0x70); }
// Las categorías de lo que se va diciendo (cada cuadro).
function listen(m, an) {
  const out = [];
  m.addHook(HOOKS.roomLoop, () => { if (an.talk && out[out.length - 1] !== an.talk.cat) out.push(an.talk.cat); });
  return out;
}

test('Las tarjetas de liberar: una por personaje, de 48 x 24 (6 x 3 caracteres), con el personaje y un candado abierto', () => {
  assert.deepEqual(CARD_WHO, ['centinela', 'tuerca', 'pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']);
  const seen = new Set();
  for (const who of CARD_WHO) {
    const pic = cardPicture(who);
    assert.equal(pic.length, CARD_H, who);
    for (const row of pic) assert.equal(row.length, CARD_W, who);
    const b = cardBytes(who);
    assert.equal(b.length, 144, '18 caracteres de 8 bytes');
    // El carácter g es la parte de la fila g / 6 y la columna g % 6 de la imagen (como el mapa del cartel del juego).
    for (const [g, x, y] of [[0, 0, 0], [7, 8, 8], [17, 40, 16]]) {
      for (let r = 0; r < 8; r++) {
        let v = 0;
        for (let c = 0; c < 8; c++) if (pic[y + r][x + c] === '#') v |= 0x80 >> c;
        assert.equal(b[8 * g + r], v, `${who}: carácter ${g}, fila ${r}`);
      }
    }
    const ink = pic.join('').split('').filter(c => c === '#').length;
    assert.ok(ink > 200 && ink < 700, `${who}: ${ink} píxeles de tinta`);
    // El candado (a la derecha) es el mismo en todas; el personaje (a la izquierda), distinto.
    assert.equal(pic.map(r => r.slice(26)).join('|'), cardPicture('tuerca').map(r => r.slice(26)).join('|'));
    seen.add(pic.map(r => r.slice(0, 24)).join('|'));
  }
  assert.equal(seen.size, CARD_WHO.length, 'cada uno con su dibujo');
});

test('La siesta: Chaveta y la barra se duermen si son leales; el que ya no lo es (o el liberado) se queda despierto y lo dice', () => {
  const { m, an, cast, crew, events } = freeGame({ chaveta: true, barra: ['bulon', 'perno'], pico: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 60);
  const g = cast.gang;
  g.loyalty.perno = 0.4;                                  // duda: ya no obedece la siesta
  gang.free(g, 'bulon');                                  // liberado con su tarjeta
  assert.ok(gang.obeysSiesta(g, 'chaveta') && !gang.obeysSiesta(g, 'perno') && !gang.obeysSiesta(g, 'bulon'));
  assert.ok(gang.obeysSiesta(g, 'nabla') && gang.obeysSiesta(g, 'centinela'), 'los jefes, sí (si no están liberados)');
  const said = listen(m, an);
  siesta(m, an);
  const k = until(m, () => crew.chaveta.asleep, 120);
  assert.ok(k >= 0, 'Chaveta se durmió');
  frames(m, 10);
  assert.ok(!crew.perno.asleep && !crew.bulon.asleep, 'Perno y Bulón, despiertos');
  assert.ok(crew.pico.mode !== 'sleep' && !crew.pico.asleep, 'Pico nunca (ni Tuerca: no tiene siesta)');
  const e = events.find(x => x.type === 'cast-sleep');
  assert.ok(e && e.awake.includes('perno') && e.awake.includes('bulon'), 'los que no se duermen');
  assert.ok(events.some(x => x.type === 'cast-nap' && x.who === 'chaveta'));
  // Dormido: de pie, con los ojos cerrados (no desmayado), y salen las Z.
  const K = crew.chaveta, x0 = K.x;
  frames(m, 60);
  assert.equal(K.x, x0, 'no se mueve');
  assert.ok(cast.sleepers().length >= 1, 'las Z salen de él');
  // Uno de los despiertos dice que no se duerme (el menos leal: el liberado).
  until(m, () => said.some(c => /_desvelado$/.test(c)), 400);
  assert.deepEqual(said.filter(c => /_desvelado$/.test(c)), ['bulon_desvelado']);
  // Al despertarse los robots, se despierta.
  m.bus.ram[0x47] = 0xFF;
  frames(m, 5);
  assert.ok(!K.asleep, 'se despertó');
});

test('Al revisar el mueble que tiene una tarjeta sale su cartel (en vez de "Nothing here."); queda en el bolsillo', () => {
  const { m, an, cast, F, ram, events } = freeGame({ tuerca: false });
  enter(m, cast);
  frames(m, 60);
  const ag = an.agentState(), info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(x => x.floor === ag.row && x.cat && x.type !== 2);
  assert.ok(k >= 0, 'un mueble en el piso del agente');
  const f = info.furniture[k];
  ram[0x4F5A + 6 * k] = 0xFF;                             // vacío (sin nada)
  F.spots.set(cast.room.number, [{ who: 'tuerca', k }]);
  walkTo(m, an, 8 * f.col + 4 * f.w);
  const nothing = an.mem.nothing;
  m.joy2 = JOY.UP;
  until(m, () => events.some(e => e.type === 'freedom-card'), 300);
  frames(m, 20);
  const want = cardBytes('tuerca');
  assert.ok(events.some(e => e.type === 'freedom-card' && e.who === 'tuerca'), 'la encontró');
  // El juego invirtió los caracteres al dibujar el cartel (como con las claves).
  let same = 0;
  for (let i = 0; i < 144; i++) if (ram[0x5000 + i] === (want[i] ^ 0xFF)) same++;
  assert.equal(same, 144, 'el dibujo de la tarjeta en los caracteres del cartel');
  assert.ok(F.held.has('tuerca'));
  assert.equal(an.mem.nothing, nothing, 'no cuenta como "nada"');
  m.joy2 = 0;
  frames(m, 30);
  assert.equal(ram[0x4F5A + 6 * k], 0xF0, 'el mueble quedó revisado');
  assert.ok(!(F.spots.get(cast.room.number) || []).length, 'ya no está en el mueble');
});

test('Las tarjetas se esconden en nueve salas distintas de la torre, en muebles vacíos', () => {
  const { m, cast, F, events } = freeGame();
  enter(m, cast);
  const e = events.find(x => x.type === 'freedom-hidden');
  assert.ok(e, 'se escondieron');
  const rooms = Object.values(e.rooms);
  assert.equal(rooms.length, 9);
  assert.equal(new Set(rooms).size, 9, 'en salas distintas');
  assert.equal(F.rooms.size + [...F.spots.values()].flat().length, 9);
});

test('LIBERAR en la terminal carga la tarjeta: queda libre (sin lealtad ni miedo) y lo festeja al verlo', () => {
  const { m, cast, term, F, events } = freeGame({ terminal: true, chaveta: true });
  enter(m, cast);
  F.give('chaveta');
  term.open();
  const settle = () => { let k = 0; while ((term.out.length || term.waiting) && k++ < 900) m.runFrame(); };
  settle();
  assert.match(term.screenText(), /TARJETAS DE LIBERAR: 1 \(USÁ LIBERAR\)/, 'el aviso al abrir (entero)');
  // Los renglones del aviso no se parten: cada uno entra en la pantalla (con las nueve tarjetas, también).
  for (const w of CARD_WHO) F.give(w);
  for (const fn of term.extra.banner) for (const row of fn()) assert.ok(row.length <= COLS, `"${row}" (${row.length})`);
  for (const w of CARD_WHO) if (w !== 'chaveta') F.held.delete(w);
  term.type('LIBERAR\n'); settle();
  assert.match(term.screenText(), /TARJETAS DE LIBERAR: CHAVETA/);
  term.type('LIBERAR PICO\n'); settle();
  assert.match(term.screenText(), /NO TENÉS LA TARJETA DE PICO/);
  term.type('LIBERAR CHAVETA\n'); settle();
  assert.match(term.screenText(), /CHAVETA QUEDÓ LIBRE/);
  assert.ok(gang.isFree(cast.gang, 'chaveta'));
  assert.equal(cast.gang.loyalty.chaveta, 0);
  assert.equal(cast.gang.fear.chaveta, 0);
  term.type('ESTADO\n'); settle();
  assert.match(term.screenText(), /LIBRES: CHAVETA/);
  // Ya libre: un premio no le sube la lealtad.
  gang.reward(cast.gang, 'chaveta', 0.5);
  assert.equal(cast.gang.loyalty.chaveta, 0);
  term.close();                                            // (la terminal se abrió a mano, sin la rutina del juego)
  until(m, () => events.some(e => e.type === 'freedom-cheer' && e.who === 'chaveta'), 600);
  assert.ok(events.some(e => e.type === 'freedom-cheer' && e.who === 'chaveta'), 'lo festeja en la sala');
  assert.ok(VOICE.categories.chaveta_libre && VOICE.categories.chaveta_libre.length);
});

test('Un liberado desarma un robot del juego: lo frena, se deshace en pedazos y deja de funcionar (y sigue así al volver)', () => {
  const { m, an, cast, F, ram, events, crew } = freeGame({ tuerca: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  const n0 = robotCount(ram);
  assert.ok(n0 >= 1, 'hay robots');
  gang.free(cast.gang, 'tuerca');
  const k = until(m, () => events.some(e => e.type === 'freedom-disarm'), 3000);
  assert.ok(k >= 0, 'desarmó un robot');
  const e = events.find(x => x.type === 'freedom-disarm');
  assert.equal(e.by, 'tuerca');
  assert.equal(robotCount(ram), n0 - 1, 'uno menos en la lista de robots de la sala');
  assert.equal(cast.robots().length, n0 - 1);
  // Los pedazos caen al piso y quedan ahí.
  frames(m, 100);
  assert.ok((F.wrecks.get(cast.room.number) || []).length === 1, 'los pedazos en el piso');
  // Los demás robots siguen funcionando: se mueven.
  // (van y vienen: mirarlos sólo al principio y al final podía dar el mismo lugar)
  if (n0 > 1) {
    const seen = new Set();
    for (let i = 0; i < 120; i++) { m.runFrame(); seen.add(cast.robots().map(r => r.x).join()); }
    assert.ok(seen.size > 1, 'el otro sigue andando');
  }
  // Al salir y volver a entrar, el juego vuelve a armar los robots ($A6BD); el desarmado sigue desarmado.
  const room = m.expansion.current;
  const inits = [];
  m.addHook(0xA6BD, () => inits.push(m.cpu.x));
  m.joy2 = JOY.LEFT;
  until(m, () => m.expansion.current !== room, 900);
  m.joy2 = 0; frames(m, 20);
  m.joy2 = JOY.RIGHT;
  until(m, () => m.expansion.current === room && cast.room, 900);
  frames(m, 40); m.joy2 = 0;
  assert.ok(inits.length >= n0, 'el juego volvió a armar los robots');
  assert.equal(robotCount(ram), n0 - 1, 'sigue desarmado');
  assert.ok((F.wrecks.get(cast.room.number) || []).length === 1, 'y los pedazos siguen ahí');
  let wreck = 0;
  const px = F.wrecks.get(cast.room.number)[0];
  for (const p of px) if (m.frontFrame[(p.y + 35) * W + p.x + 32] === p.c) wreck++;
  assert.ok(wreck > px.length / 2, `se ven (${wreck} de ${px.length})`);
});

test('El robot desarmado se ve desarmado: mientras lo desarman le asoman cables y saltan tornillos; después, cabeza, cuerpo y pata con su dibujo, unidos por cables', () => {
  const { m, cast, F, events } = freeGame({ tuerca: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  const img = () => m.frontFrame, at = (x, y) => img()[(y + 35) * W + x + 32];
  gang.free(cast.gang, 'tuerca');
  // Desarmándolo: le asoman los cables por el cuello (se ven) y le saltan tornillos.
  const working = () => { const M = F.missions.get('tuerca'); return M && M.phase === 'work' ? M : null; };
  assert.ok(until(m, () => working() && working().t >= 30, 3000) >= 0, 'lo está desarmando');
  m.runFrame();
  const M = working(), wire = F.workPixels(M.orig);
  assert.ok(wire.length >= 12, `los cables que asoman (${wire.length} píxeles)`);
  assert.ok(new Set(wire.map(p => p.c)).size >= 2, 'de colores');
  const seen = wire.filter(p => at(p.x, p.y) === p.c).length;
  assert.ok(seen >= wire.length * 0.6, `se ven (${seen} de ${wire.length})`);
  assert.ok(F.bits.some(b => b.orig === M.orig), 'le saltan tornillos');
  // Al terminar: se parte en la cabeza, el cuerpo y la pata (cada una con su dibujo), con los tornillos y los cables
  // del cuello a la cabeza.
  assert.ok(until(m, () => events.some(e => e.type === 'freedom-disarm'), 600) >= 0, 'lo desarmó');
  const C = F.crumbles[0];
  const parts = C.parts.filter(p => p.kind !== 'tornillo');
  assert.deepEqual(parts.map(p => p.kind), PARTS.map(P => P.kind));
  assert.deepEqual(parts.map(p => p.h), PARTS.map(P => P.r1 - P.r0 + 1), 'cada parte, con sus filas del dibujo');
  assert.equal(C.parts.filter(p => p.kind === 'tornillo').length, SCREWS);
  assert.equal(C.cables.length, CABLES.length);
  for (const K of C.cables) assert.ok(K.a.part.kind === 'cuerpo' && K.b.part.kind === 'cabeza', 'del cuello a la cabeza');
  // El robot no desaparece: en el cuadro siguiente sus partes están donde estaba (con su dibujo).
  m.runFrame();
  let ok = 0, all = 0;
  for (const p of parts) for (const q of p.pts) { all++; if (at(Math.round(p.x) + q.dx, Math.round(p.y) + q.dy) === q.c) ok++; }
  assert.ok(ok >= all * 0.6, `se ve el robot, partido (${ok} de ${all})`);
  // La cabeza salta (con los cables estirados, que se ven) y todo cae al piso.
  const head = parts[0], y0 = head.y;
  frames(m, 8);
  assert.ok(head.y < y0 - 4, 'la cabeza salta');
  const cab = F.cablePixels(C), vis = cab.filter(p => at(p.x, p.y) === p.c).length;
  assert.ok(cab.length >= 10 && vis >= cab.length * 0.5, `los cables se ven (${vis} de ${cab.length})`);
  frames(m, 100);
  const px = F.wrecks.get(cast.room.number)[0];
  assert.deepEqual(px.parts.map(p => p.kind), PARTS.map(P => P.kind));
  assert.equal(new Set(px.parts.map(p => p.y + p.h)).size, 1, 'las tres en el piso');
  assert.ok(px.cables.some(K => !K.cut), 'por lo menos un cable sigue uniendo la cabeza con el cuerpo');
  assert.ok(px.wires >= 8, `los cables, en el piso (${px.wires} píxeles)`);
  assert.equal(px.ends.length, 2 * px.cables.filter(K => K.cut).length, 'los cortados: dos puntas peladas cada uno');
  assert.equal(px.screws, SCREWS);
});

test('Al desarmar el último robot de la sala se apaga su zumbido (no queda un ruido trabado); al volver, tampoco suena', () => {
  const { m, cast, ram, events } = freeGame({ tuerca: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  const gate = r => m.sid.regs[r] & 1, env = i => m.sid.voices[i].env;
  assert.ok(robotCount(ram) >= 2 && gate(0x04), 'con robots, la voz 1 zumba ($9244)');
  gang.free(cast.gang, 'tuerca');
  assert.ok(until(m, () => events.some(e => e.type === 'freedom-disarm'), 3000) >= 0, 'desarmó uno');
  frames(m, 60);
  assert.ok(robotCount(ram) >= 1 && gate(0x04) && env(0) > 0, 'mientras queden robots, el zumbido sigue');
  assert.ok(until(m, () => robotCount(ram) === 0, 4000) >= 0, 'desarmó todos');
  frames(m, 90);
  // (Antes la voz 1 quedaba con la compuerta abierta: el juego ya no pasa por el zumbido y nadie la cerraba.)
  assert.equal(gate(0x04), 0, 'la compuerta del zumbido, cerrada');
  assert.equal(gate(0x0B), 0, 'y la del disparo');
  assert.equal(env(0), 0, 'el zumbido se apagó');
  assert.equal(env(1), 0);
  // Al salir y volver a entrar el juego arma los robots y Freedom los saca: tampoco queda el zumbido.
  const room = m.expansion.current;
  m.joy2 = JOY.LEFT;
  until(m, () => m.expansion.current !== room, 900);
  m.joy2 = 0; frames(m, 20);
  m.joy2 = JOY.RIGHT;
  until(m, () => m.expansion.current === room && cast.room, 900);
  frames(m, 40); m.joy2 = 0;
  frames(m, 90);
  assert.equal(robotCount(ram), 0, 'siguen desarmados');
  assert.equal(gate(0x04), 0, 'sin zumbido al volver');
  assert.equal(env(0), 0);
});

// Lo que se va diciendo, con el cuadro en que empieza.
function heard(m, an) {
  const out = [];
  m.addHook(HOOKS.roomLoop, () => {
    const cat = an.talk && an.talk.cat;
    if (cat && (!out.length || out[out.length - 1].cat !== cat)) out.push({ cat, f: m.framesDone });
  });
  return out;
}

test('Al salir a desarmar lo avisan ("¡Voy a desarmar los robots!"): antes de desarmar, una vez por sala', () => {
  const { m, an, cast, ram, events } = freeGame({ tuerca: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  const said = heard(m, an);
  gang.free(cast.gang, 'tuerca');
  let first = -1;
  const k = until(m, () => {
    if (first < 0 && events.some(e => e.type === 'freedom-disarm')) first = m.framesDone;
    return robotCount(ram) === 0;
  }, 6000);
  assert.ok(k >= 0, 'desarmó los dos');
  frames(m, 200);
  const va = said.filter(s => s.cat === 'tuerca_va_desarmar');
  assert.equal(va.length, 1, `una vez (aunque desarme dos): ${said.map(s => s.cat)}`);
  assert.ok(va[0].f < first, 'lo dice antes de desarmar el primero');
  const mission = events.findIndex(e => e.type === 'freedom-mission' && e.who === 'tuerca');
  assert.ok(mission >= 0);
  assert.ok(VOICE.categories.tuerca_va_desarmar.some(u => /voy a desarmar los robots/i.test(u.text)));
});

test('Los que perdieron toda la lealtad también se rebelan; los que sólo dudan, no', () => {
  const { m, cast, F, events } = freeGame({ chaveta: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  cast.gang.loyalty.chaveta = 0.25;                        // traidor (ayuda a escondidas), pero no rebelde
  assert.ok(!F.rebel('chaveta'));
  frames(m, 200);
  assert.ok(!events.some(e => e.type === 'freedom-mission'), 'sin misiones');
  cast.gang.loyalty.chaveta = REBEL / 2;                   // perdió toda la lealtad
  assert.ok(F.rebel('chaveta'));
  const k = until(m, () => events.some(e => e.type === 'freedom-mission' && e.who === 'chaveta'), 300);
  assert.ok(k >= 0, 'sale a una misión');
});

test('Le tiran tuercas a Nabla: cada una lo aturde; con tres se apaga un rato', () => {
  const { m, an, cast, F, events } = freeGame({ tuerca: true, nabla: true, kind: 'C0:1' });
  enter(m, cast);
  noRobots(m);
  frames(m, 60);
  const N = cast.nabla, T = cast.tuerca;
  N.nextAttack = Infinity;
  N.x = T.x + 60; N.y = T.y - 40;
  gang.free(cast.gang, 'tuerca');
  const k = until(m, () => events.some(e => e.type === 'freedom-hit'), 900);
  assert.ok(k >= 0, 'le pegó');
  assert.ok(events.some(e => e.type === 'freedom-throw' && e.who === 'tuerca'), 'la tiró Tuerca');
  assert.ok(N.stunUntil > an.frame, 'aturdido');
  const x = N.x;
  frames(m, 30);
  assert.equal(N.x, x, 'aturdido no se mueve');
  // Dos golpes más: se apaga.
  for (let i = 1; i < HITS; i++) F.hitNabla('tuerca');
  until(m, () => N.asleep, 100);
  assert.ok(N.asleep && N.knockedUntil > 0, 'apagado');
  assert.ok(events.some(e => e.type === 'freedom-knockout'));
  N.knockedUntil = 1;
  frames(m, 3);
  assert.ok(!N.asleep, 'se le pasa');
});

test('Defienden al agente: si Nabla le apunta, el liberado más cerca le tira una tuerca y le corta el disparo', () => {
  const { m, an, cast, events } = freeGame({ chaveta: true, nabla: true, kind: 'C0:1' });
  enter(m, cast);
  noRobots(m);
  frames(m, 60);
  const N = cast.nabla, K = cast.crew.chaveta;
  N.nextAttack = Infinity;
  N.x = K.x + 50; N.y = K.y - 40;
  gang.free(cast.gang, 'chaveta');
  frames(m, 2);
  assert.ok(cast.attack('agent'), 'Nabla le apunta al agente');
  const k = until(m, () => events.some(e => e.type === 'freedom-defend'), ATTACK.charge + 5);
  assert.ok(k >= 0, 'le cortó el disparo');
  assert.ok(!N.beam, 'sin rayo');
  frames(m, 40);
  assert.ok(!events.some(e => e.type === 'cast-hit'), 'no le dio al agente');
});

test('Pico liberado vuela hasta un robot y lo desarma a picotazos', () => {
  const { m, an, cast, crew, ram, events } = freeGame({ pico: true, kind: 'C0:2' });
  enter(m, cast);
  frames(m, 30);
  const said = heard(m, an);
  const n0 = robotCount(ram);
  gang.free(cast.gang, 'pico');
  let pecking = false;
  const k = until(m, () => { pecking = pecking || !!crew.pico.pecking; return events.some(e => e.type === 'freedom-disarm'); }, 3000);
  assert.ok(k >= 0, 'lo desarmó');
  assert.ok(pecking, 'a picotazos');
  assert.equal(events.find(e => e.type === 'freedom-disarm').by, 'pico');
  assert.equal(robotCount(ram), n0 - 1);
  assert.ok(said.some(s => s.cat === 'pico_va_desarmar'), `avisa que va a desarmar: ${said.map(s => s.cat)}`);
});

test('Centinela liberado: la banda verde, no llama a Nabla, no se duerme con la siesta y desarma robots de un manotazo', () => {
  const { m, an, cast, ram, events } = freeGame({ centinela: true, kind: 'C0:2' });
  enter(m, cast);
  until(m, () => an.active, 300);
  frames(m, 60);
  const said = heard(m, an);
  gang.free(cast.gang, 'centinela');
  const freedAt = m.framesDone;
  assert.ok(an.freed());
  assert.ok(!an.callNabla('tuerca'), 'no llama a Nabla');
  siesta(m, an);
  frames(m, 30);
  assert.ok(!an.active.asleep, 'no se duerme');
  const k = until(m, () => events.some(e => e.type === 'freedom-disarm'), 3000);
  assert.ok(k >= 0, 'desarmó un robot');
  assert.equal(events.find(e => e.type === 'freedom-disarm').by, 'centinela');
  assert.ok(robotCount(ram) >= 0);
  // Avisa al salir y, cuando le da el manotazo, "fuera de servicio" (no antes).
  frames(m, 400);
  const cats = said.map(s => s.cat), va = cats.indexOf('centinela_va_desarmar'), done = cats.indexOf('centinela_desarma');
  assert.ok(va >= 0, `avisa que va a desarmar: ${cats}`);
  assert.ok(done < 0 || done > va, 'lo de "fuera de servicio" va después');
  // (Solo en la sala: antes esas frases se perdían, porque la cola de la banda no corre sin nadie más.)
  assert.ok(!said.some(s => s.f > freedAt && /^(ordena_|no_saldras)/.test(s.cat)), `liberado no les ordena nada a los robots: ${cats}`);
});

test('Centinela pega con todo el cuerpo (no señala): toma envión para atrás, se tira, le arranca la cabeza con la pinza y la suelta', () => {
  const { m, an, cast, F, ram, events } = freeGame({ centinela: true, kind: 'C0:2' });
  enter(m, cast);
  until(m, () => an.active, 300);
  frames(m, 60);
  const n0 = robotCount(ram);
  const log = [];
  m.addHook(HOOKS.roomLoop, () => {
    const a = an.active, S = an.strikeInfo();
    if (!a || !S) return;
    const C = F.crumbles[0], head = C && C.parts.find(p => p.kind === 'cabeza');
    log.push({ ...S, dx: a.dx, dy: a.dy, x: a.x, y: a.y, near: a.pose && (a.nearRight ? a.pose.right : a.pose.left), robots: robotCount(ram),
      head: head && { x: head.x + Math.round(head.w / 2), y: head.y + 2 } });
  });
  gang.free(cast.gang, 'centinela');
  assert.ok(until(m, () => events.some(e => e.type === 'freedom-disarm'), 3000) >= 0, 'desarmó un robot');
  frames(m, STRIKE_END);
  assert.ok(events.some(e => e.type === 'android-strike'), 'el golpe');
  assert.ok(!an.strikeInfo(), 'terminó');
  const at = s => log.find(e => e.s === s);
  const dir = log[0].dir;
  // Quieto en su lugar: lo que se mueve es el dibujo.
  assert.equal(new Set(log.map(e => `${e.x},${e.y}`)).size, 1, 'no se mueve de su lugar');
  // Apunta: la pinza levantada (no estirada) y se echa para atrás y para arriba.
  for (const e of log.filter(e => e.phase === 'apunta')) assert.ok(['half', 'up'].includes(e.near), `apunta con la pinza arriba (${e.near})`);
  const back = at(STRIKE.aim - 1);
  assert.ok(back.dx * dir <= -2 && back.dy <= -3, `toma envión para atrás y arriba (${back.dx}, ${back.dy})`);
  // La embestida: en 3 cuadros se tira hacia el robot; en el último, el golpe (el robot sale de la lista).
  const hit = at(STRIKE_HIT);
  assert.ok((hit.dx - back.dx) * dir >= 5, `se tira hacia el robot (${back.dx} -> ${hit.dx})`);
  assert.equal(hit.near, 'out', 'con la pinza adelante');
  assert.ok(log.filter(e => e.s < STRIKE_HIT).every(e => e.robots === n0), 'antes del golpe, el robot sigue');
  assert.equal(hit.robots, n0 - 1, 'en el golpe se desarma');
  // La cabeza en la pinza: la sigue mientras tira para atrás; después la suelta.
  const held = log.filter(e => e.holding && e.head && e.claw);
  assert.ok(held.length >= STRIKE.hold + STRIKE.pull - 2, `la tiene agarrada (${held.length} cuadros)`);
  for (const e of held) assert.ok(Math.abs(e.head.x - e.claw.x) <= 1 && Math.abs(e.head.y - e.claw.y) <= 1, `la cabeza en la pinza (${JSON.stringify(e)})`);
  const pulled = held[held.length - 1].head.x - held[0].head.x;
  assert.ok(pulled * dir <= -6, `la arranca: tira para atrás (${pulled})`);
  // El brazo estirado (la pose de señalar) sólo mientras pega y la tiene agarrada.
  for (const e of log) if (e.near === 'out') assert.ok(['embestida', 'impacto', 'tiron'].includes(e.phase), `${e.s}: ${e.phase}`);
  // Y cae al piso, separada del cuerpo, con los cables.
  frames(m, 100);
  const px = F.wrecks.get(cast.room.number)[0], [cabeza, cuerpo] = px.parts;
  assert.equal(cabeza.y + cabeza.h, cuerpo.y + cuerpo.h, 'la cabeza, en el piso');
  assert.ok(px.wires >= 8, 'con los cables');
});

test('Las frases nuevas: cada liberado tiene las suyas (libre, va a desarmar, desarma, ataca a Nabla) y los que no se duermen, la suya', () => {
  for (const w of CARD_WHO) for (const kind of ['libre', 'va_desarmar', 'desarma', 'ataca_nabla']) {
    assert.ok(VOICE.categories[`${w}_${kind}`] && VOICE.categories[`${w}_${kind}`].length >= 2, `${w}_${kind}`);
  }
  // Lo que pidió el usuario: al empezar, "voy a desarmar los robots" (o casi).
  for (const w of CARD_WHO) for (const u of VOICE.categories[`${w}_va_desarmar`]) assert.match(u.text, /desarmar/i, `${w}: ${u.text}`);
  for (const w of ['centinela', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']) assert.ok(VOICE.categories[`${w}_desvelado`], w);
  for (const c of ['tuerca_tarjeta_libre', 'tuerca_tarjeta_mia', 'centinela_tarjeta', 'centinela_tarjeta_mia', 'nabla_traicion', 'nabla_apagado']) {
    assert.ok(VOICE.categories[c] && VOICE.categories[c].length >= 2, c);
  }
  assert.ok(WORK > 0 && HITS === 3);
});
