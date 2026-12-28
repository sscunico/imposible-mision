// La barra de Bulón (src/game/barra.js): cinco diablitos con su color, su sombrero y su forma de ser, que andan juntos o
// de a uno, con su dinámica de grupo; agachar la cabeza cuando les saltan por arriba; la torre; Remache y Pico, enemigos
// íntimos; y Centinela, que los calla a gritos si hablan mucho.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, wrap, canShow } from '../src/game/android.js';
import { SPEAKERS } from '../src/game/android-mood.js';
import { installCast, PREFIX } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { LOOKS, devilColors, devilHeadSpot, headDrop } from '../src/game/devil-art.js';
import { DEVILS } from '../src/game/barra.js';
import * as gang from '../src/game/gang.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };
import LINES from '../tools/android/lines.json' with { type: 'json' };

const { BARRA } = gang;
const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };

// Una sala (la de siempre, a la derecha del ascensor del arranque) con los que se pidan (who: tuerca, nabla, pico,
// chaveta y los de la barra); los demás no están.
function game({ centinela = true, who = [], kind = 'C0:2', index = null } = {}) {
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
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (who.includes(k)) cast.hosts[k].add(number); }
  if (!centinela) an.hosts.delete(number); else an.hosts.add(number);
  an.mem.introduced = true;
  an.firstRoomHost = centinela;
  cast.mem.presented = cast.mem.met = true;
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
  cast.visit.sceneAt = -1;                                     // sin las escenas de la familia (se prueban aparte)
  return { m, st, an, cast, crew, events, ram: m.bus.ram };
}
function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}
// Quieto en (seg, x), sin pensar ni mirar (para que la prueba mande).
function hold(an, K, s, x) {
  Object.assign(K, { seg: s.id, x, y: s.y, route: [], goalSeg: s.id, goalX: x, jump: null, anticip: 0, nextJump: null, hidden: null,
    hideBehind: null, mode: 'post', post: { seg: s.id, x }, urge: -1e9, distracted: false, visit: null, cover: null,
    task: null, chase: null, climb: null, ride: null, rider: null, onto: null, nextThink: an.frame + 1e6,
    nextFollow: an.frame + 1e6, nextSchem: an.frame + 1e6, reported: true, saw: true, sawAt: an.frame + 1e6, face: 1, mood: 'neutral',
    moodUntil: 0, cackleUntil: 0, hop: null, squash: 0 });
}
const longest = cast => cast.nav.segs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
const until = (m, events, pred, max = 900) => { for (let k = 0; k < max; k++) { const e = events.find(pred); if (e) return e; m.runFrame(); } return events.find(pred) || null; };

test('La barra de Bulón: cinco diablitos (uno manda, una es mujer), cada uno con su color, su sombrero, su voz y las mismas variables de la pandilla', () => {
  assert.deepEqual(BARRA, ['bulon', 'clavija', 'remache', 'tornillo', 'perno']);
  assert.equal(gang.ROLES.bulon, 'cabecilla', 'Bulón es el que manda');
  // Cada uno con su sombrero y su color de piel (distinto del de Chaveta), en cualquier fondo.
  const hats = BARRA.map(w => LOOKS[w].hat);
  assert.ok(hats.every(Boolean) && new Set(hats).size === 5, `sombreros: ${hats}`);
  assert.equal(LOOKS.chaveta.hat, null, 'Chaveta, sin sombrero');
  for (const bg of [0, 2, 4, 5, 6, 11, 12, 14]) {
    const skins = [...BARRA, 'chaveta'].map(w => devilColors(w, bg).H);
    assert.equal(new Set(skins).size, 6, `fondo ${bg}: ${skins}`);
    for (const w of BARRA) assert.notEqual(devilColors(w, bg).H, bg);
  }
  assert.ok(LOOKS.clavija.lashes && LOOKS.clavija.dress, 'Clavija: pestañas y vestido');
  // Las voces: Clavija con la de mujer (Sabina); los demás con la de Raul, cada uno con su tono y su forma de hablar.
  assert.equal(LINES.speakers.clavija.voice, 'Sabina');
  for (const w of ['bulon', 'remache', 'tornillo', 'perno']) assert.equal(LINES.speakers[w].voice, 'Raul', w);
  assert.equal(new Set(BARRA.map(w => LINES.speakers[w].pitch)).size, 5, 'cada uno con su tono');
  for (const w of BARRA) { assert.ok(SPEAKERS[w] && PREFIX[w] && DEVILS[w], w); }
  assert.ok(SPEAKERS.perno.stutter && SPEAKERS.remache.roughness && SPEAKERS.tornillo.laugh, 'Perno tartamudea, Remache áspero, Tornillo con risita');
  // Las mismas variables sociales que los demás.
  const g = gang.createGang();
  for (const w of BARRA) for (const k of ['loyalty', 'fear', 'status', 'hurts', 'lastHurt', 'offenses', 'lastOffense', 'silenced']) assert.ok(w in g[k], `${k}.${w}`);
  assert.ok(BARRA.every(w => gang.MEMBERS.includes(w)));
  assert.equal(gang.leaderOf(g, BARRA), 'bulon');
  assert.equal(gang.leaderOf(g, ['remache', 'tornillo', 'perno']), 'remache', 'sin Bulón ni Clavija, el de más rango');
  // Sus frases, grabadas, en dos renglones con su nombre.
  for (const w of BARRA) {
    for (const c of ['ve', 'alarma', 'insulta', 'seguro', 'huye', 'tuerca', ...(w === 'bulon' ? [] : ['va']), 'buchonea', 'jefe', 'cerca', 'salto', 'abajo', 'arriba', 'cae', 'risa', 'aguanta', 'protesta', 'se_va', 'golpe', 'callado', 'ayuda', 'llama', 'viene']) {
      const list = VOICE.categories[`${w}_${c}`];
      assert.ok(list && list.length, `${w}_${c}`);
      for (const e of list) { assert.ok(VOICE.clips[e.clip], e.text); assert.ok(wrap(PREFIX[w] + e.text).length <= 2 && canShow(e.text), e.text); }
    }
  }
  for (const k of ['barra_jefe', 'barra_nabla', 'barra_pico', 'barra_desafio', 'barra_golpe']) {
    for (const l of VOICE.castScenes[k].flat()) { assert.ok(VOICE.clips[l.clip], l.text); assert.ok(wrap(PREFIX[l.who] + l.text).length <= 2, l.text); }
  }
});

test('La barra completa está en una sola sala (sin nadie más) y cada uno, suelto, en alguna otra; en la mayoría no están', () => {
  // (Recién armada la torre, sin tocar ninguna sala.)
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true });
  const st = installExpansion(m, {});
  const an = installAndroid(m, {});
  const cast = installCast(m, an, {});
  installCrew(m, an, cast, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const count = st.rooms.map(r => BARRA.filter(w => cast.hosts[w].has(r.number)).length);
  assert.equal(count.filter(k => k === 5).length, 1, 'la barra completa, en una sola sala');
  const full = st.rooms[count.indexOf(5)].number;
  assert.ok(!an.hosts.has(full) && ['tuerca', 'nabla', 'pico', 'chaveta'].every(w => !cast.hosts[w].has(full)), 'sin nadie más');
  for (const w of BARRA) assert.ok([...cast.hosts[w]].some(x => x !== full), `${w}, suelto en otra sala`);
  assert.ok(count.filter(k => k === 0).length > count.length * 0.7, `no están en ${count.filter(k => k === 0).length} de ${count.length}`);
});

test('Agachan la cabeza: si les saltan por arriba, Tuerca y los diablitos bajan la cabeza (metida entre los hombros) y los pies no se mueven', () => {
  const { m, an, cast, crew } = game({ centinela: false, who: ['tuerca', 'bulon', 'chaveta'] });
  const s = longest(cast), T = cast.tuerca, Bu = crew.bulon, K = crew.chaveta;
  cast.visit.tuercaSaw = true; T.take = null;                              // (ya lo saludó: no salta de contento)
  const xs = [s.x0 + 20, Math.round((s.x0 + s.x1) / 2), s.x1 - 20];
  const freezeT = () => Object.assign(T, { seg: s.id, x: xs[0], y: s.y, route: [], goalSeg: s.id, goalX: xs[0], jump: null, hidden: null, hideBehind: null,
    mode: 'idle', decided: an.frame + 1e6, nextHint: Infinity, breath: 0, breathAt: an.frame + 1e6, hop: null, mood: 'neutral', moodUntil: 0 });
  const freeze = () => { freezeT(); hold(an, Bu, s, xs[1]); hold(an, K, s, xs[2]); };
  // El agente, en otra plataforma (que no los asuste).
  const far = cast.nav.segs.find(q => !q.lift && q.id !== s.id && Math.abs(q.y - s.y) > 20);
  placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  // Las filas que ocupa (en las columnas del medio, donde está la cabeza): lo que se dibujó encima de la imagen del VIC-II
  // (así los robots, que se mueven, no cuentan).
  // (sólo hasta 8 filas arriba del dibujo: más arriba flotan los signos; en Tuerca, desde el borde de la cabeza, porque la
  // antena se bambolea)
  const span = (only, x) => {
    const f = m.frontFrame, raw = m.vic.frame;
    let top = null, bottom = null;
    for (let y = s.y - 23; y <= s.y; y++) for (let xx = x - 3; xx <= x + 3; xx++) {
      const i = (y + 35) * 384 + xx + 32;
      if (f[i] !== raw[i] && (only === null || f[i] === only || y >= s.y - 1)) { if (top === null) top = y; bottom = y; }
    }
    return { top, bottom };
  };
  freeze();
  frames(m, 2);
  const only = [cast.colors.H, null, null];
  const before = xs.map((x, i) => span(only[i], x));
  for (const w of ['tuerca', 'bulon', 'chaveta']) cast.extra.duck[w](40);
  frames(m, 8);
  freeze(); T.duckUntil = an.frame + 30; Bu.duckUntil = an.frame + 30; K.duckUntil = an.frame + 30;
  frames(m, 1);
  const after = xs.map((x, i) => span(only[i], x));
  ['Tuerca', 'Bulón', 'Chaveta'].forEach((name, i) => {
    assert.ok(after[i].top - before[i].top >= 2, `${name}: la cabeza baja (de ${before[i].top} a ${after[i].top})`);
    assert.equal(after[i].bottom, before[i].bottom, `${name}: los pies en el mismo lugar`);
  });
  assert.equal(cast.kit.tuercaBox(T).head, 3, 'Tuerca: 3 píxeles');
  assert.equal(headDrop(Bu, an.frame), 3, 'Bulón: 3 píxeles');
  // El loro se para donde quedó la cabeza de Tuerca (más abajo).
  assert.equal(cast.kit.tuercaPerch(T, true).y, cast.kit.tuercaBox(T).top + 1 + 3);
});

test('El agente le salta por arriba a Remache: agacha la cabeza y, como no se la aguanta, le hace un gesto de enojo', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['remache'] });
  const s = longest(cast), Rm = crew.remache, mid = Math.round((s.x0 + s.x1) / 2);
  hold(an, Rm, s, mid);
  placeAgent(m, mid - 40, s.row);
  frames(m, 5);
  events.length = 0;
  let ducked = false, lowest = 0;
  m.joy2 = JOY.RIGHT | JOY.FIRE;
  for (let i = 0; i < 70; i++) {
    if (i > 2) m.joy2 = JOY.RIGHT;
    m.runFrame();
    Object.assign(Rm, { x: mid, goalX: mid, route: [] });
    if (an.frame < (Rm.duckUntil || 0)) { ducked = true; lowest = Math.max(lowest, headDrop(Rm, an.frame)); }
  }
  m.joy2 = 0;
  frames(m, 30);
  assert.ok(ducked && lowest >= 2, `se agachó (la cabeza bajó ${lowest})`);
  const j = events.find(e => e.type === 'gang-jumped' && e.who === 'remache');
  assert.ok(j && j.by === 'agente' && j.angry, 'le saltaron por arriba y se enojó');
  assert.ok(an.fx.emotes.some(e => e.text === '#@$%!') || Rm.fistUntil > an.frame - 40, 'el gesto de enojo');
});

test('El rango: Tornillo salta por arriba de otro de la barra, que agacha la cabeza (Remache se enoja; Perno, no)', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['tornillo', 'remache', 'perno'] });
  const s = longest(cast), To = crew.tornillo, Rm = crew.remache, Pe = crew.perno, mid = Math.round((s.x0 + s.x1) / 2);
  hold(an, To, s, mid - 30); hold(an, Rm, s, mid); hold(an, Pe, s, mid + 60);
  frames(m, 2);
  assert.ok(crew.barraApi.leapfrog(To), 'salta');
  let low = 0;
  for (let i = 0; i < 60; i++) { m.runFrame(); low = Math.max(low, headDrop(Rm, an.frame)); Object.assign(Rm, { x: mid, goalX: mid, route: [] }); }
  assert.ok(low >= 2, 'Remache agachó la cabeza');
  assert.ok(To.x > mid + 8, `pasó del otro lado (${To.x})`);
  const j = until(m, events, e => e.type === 'gang-jumped' && e.who === 'remache', 120);
  assert.ok(j && j.by === 'tornillo' && j.angry, 'Remache, enojado');
  // Ahora por arriba de Perno (no se enoja: se asusta). Remache, lejos (que no lo elija a él).
  hold(an, Rm, s, s.x0 + 6); hold(an, To, s, mid + 30); hold(an, Pe, s, mid + 60);
  frames(m, 2);
  To.nextThink = an.frame + 1e6;
  assert.ok(crew.barraApi.leapfrog(To));
  const j2 = until(m, events, e => e.type === 'gang-jumped' && e.who === 'perno', 200);
  assert.ok(j2 && j2.by === 'tornillo' && !j2.angry, 'Perno se agachó y no se enojó');
});

test('La torre: Tornillo se sube a la cabeza de Perno (los pies sobre el bombín) y desde ahí llega a una plataforma a la que no se llega caminando', () => {
  // Arriba de la cabeza, para mirar.
  {
    const { m, an, cast, crew, events } = game({ centinela: false, who: ['tornillo', 'perno'] });
    const s = longest(cast), To = crew.tornillo, Pe = crew.perno, mid = Math.round((s.x0 + s.x1) / 2);
    hold(an, To, s, mid - 20); hold(an, Pe, s, mid);
    frames(m, 2);
    assert.ok(crew.barraApi.tryBoost(To, null, 'mira'), 'se sube');
    const st = until(m, events, e => e.type === 'barra-stack', 300);
    assert.ok(st && st.who === 'tornillo' && st.on === 'perno');
    frames(m, 3);
    assert.equal(To.ride, 'perno');
    const sp = devilHeadSpot(Pe, an.frame);
    assert.equal(To.y, sp.y, 'parado arriba de la cabeza (del bombín)');
    // Abajo de sus pies, el bombín dibujado.
    const C = crew.barraApi.colors().perno, f = m.frontFrame;
    const under = [-1, 0, 1].map(dx => f[(To.y + 1 + 35) * 384 + Math.round(To.x) + dx + 32]);
    assert.ok(under.some(c => c === C.hat || c === C.band), `el bombín abajo de los pies (${under})`);
    // Perno, con el peso: la cabeza un poco más abajo y los brazos arriba.
    assert.equal(headDrop(Pe, an.frame), 1);
    frames(m, 260);
    assert.ok(!To.ride, 'después se baja');
  }
  // Para llegar más alto (la sala 58: de la plataforma 6 no se llega a la 2 caminando ni saltando).
  {
    const { m, an, cast, crew, events } = game({ centinela: false, who: ['tornillo', 'perno'], index: 58 });
    const S = cast.nav.segs[6], T2 = cast.nav.segs[2], To = crew.tornillo, Pe = crew.perno;
    assert.equal(cast.kit.route(S.id, T2.id), null, 'no se llega caminando');
    hold(an, To, S, Math.round(S.x0 + 40)); hold(an, Pe, S, Math.round(S.x0 + 70));
    frames(m, 2);
    assert.ok(crew.barraApi.tryTower(To, T2, 'agente'), 'arman la torre');
    assert.ok(until(m, events, e => e.type === 'barra-stack', 900), 'se sube a la cabeza');
    const r = until(m, events, e => e.type === 'barra-reach', 300);
    assert.ok(r && r.who === 'tornillo' && r.from === 'perno', 'salta desde la cabeza de Perno');
    let k = 0; while ((To.jump || To.seg !== T2.id) && k++ < 200) m.runFrame();
    assert.equal(To.seg, T2.id, 'llegó a la plataforma de arriba');
    assert.equal(To.y, T2.y);
    assert.ok(!Pe.rider && Pe.mode !== 'base', 'Perno quedó libre');
  }
});

test('Cuando te ven se enojan y enseguida uno corre a avisarle al jefe (Perno, el más obediente) y los demás se ponen a salvo', () => {
  const { m, an, cast, crew, events } = game({ who: BARRA });
  const s = cast.nav.segs[crew.bulon.seg];
  for (const w of BARRA) { const K = crew[w]; hold(an, K, cast.nav.segs[K.seg], K.x); K.saw = false; K.sawAt = -1e9; }
  const ax = Math.abs(s.x0 - crew.bulon.x) > Math.abs(s.x1 - crew.bulon.x) ? s.x0 + 6 : s.x1 - 6;
  const t0 = an.frame;
  placeAgent(m, ax, s.row);
  const o = until(m, events, e => e.type === 'barra-order', 60);
  assert.ok(o && o.leader === 'bulon' && o.runner === 'perno', `órdenes: ${JSON.stringify(o)}`);
  assert.ok(an.frame - t0 <= 6, `enseguida (${an.frame - t0} cuadros)`);
  // Se enojaron (el "!" y la cara de enojo) y todos los demás fueron a ponerse a salvo, en el acto.
  assert.ok(an.fx.emotes.some(e => e.text === '!'), 'el "!"');
  const covers = events.filter(e => e.type === 'barra-cover');
  assert.deepEqual(covers.map(e => e.who).sort(), ['bulon', 'clavija', 'remache', 'tornillo'], 'los demás, a cubierto');
  assert.ok(covers.every(e => ['jefe', 'mueble', 'lejos'].includes(e.kind)), covers.map(e => e.kind).join(' '));
  const said = events.filter(e => e.type === 'android-talk' && e.who !== 'centinela').map(e => e.cat);
  frames(m, 1);
  // Se alejan (o se esconden): a los 200 cuadros, ninguno quedó cerca del agente.
  const d0 = Object.fromEntries(['bulon', 'clavija', 'remache', 'tornillo'].map(w => [w, Math.abs(crew[w].x - ax) + Math.abs(crew[w].y - s.y)]));
  frames(m, 200);
  for (const w of ['bulon', 'clavija', 'remache', 'tornillo']) {
    const K = crew[w], d = Math.abs(K.x - ax) + Math.abs(K.y - s.y);
    assert.ok(K.hidden || K.mode === 'hide' || d > d0[w] || d > 60, `${w} se puso a salvo (${Math.round(d0[w])} -> ${Math.round(d)}, ${K.mode})`);
  }
  const rep = until(m, events, e => e.type === 'crew-report' && e.by === 'perno', 900);
  assert.ok(rep && rep.to === 'centinela', 'Perno le avisó a Centinela');
  frames(m, 5);
  assert.ok(events.some(e => e.type === 'barra-cover' && e.who === 'perno'), 'y después Perno también se pone a salvo');
  void said;
});

test('De guardia: aparecen separados y escondidos; con el tiempo se buscan para charlar (distraídos, no vigilan); si un jefe los ve charlando, los reta y vuelven a sus puestos', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: [...BARRA, 'nabla'] });
  const N = cast.nabla;
  N.x = 400; N.y = 400; N.asleep = true;                                              // (Nabla, lejos y dormido por ahora)
  // Separados (cada uno en su puesto, lejos de los otros) y escondidos detrás de un mueble (los que tienen uno).
  const here = BARRA.filter(w => crew[w]);
  assert.equal(here.length, 5);
  for (let i = 0; i < here.length; i++) for (let j = i + 1; j < here.length; j++) {
    const a = crew[here[i]], b = crew[here[j]];
    assert.ok(a.seg !== b.seg || Math.abs(a.x - b.x) >= 20, `${here[i]} y ${here[j]}, separados`);
  }
  // (escondidos detrás de un mueble los que tienen uno que los tape; los demás, parados de guardia)
  assert.ok(here.every(w => crew[w].mode === 'hide' || crew[w].mode === 'post'), `de guardia: ${here.map(w => w + ':' + crew[w].mode)}`);
  assert.ok(here.filter(w => crew[w].hidden).length >= 3, `escondidos: ${here.filter(w => crew[w].hidden)}`);
  assert.ok(here.every(w => crew[w].post), 'cada uno con su puesto');
  // El agente, lejos de todos.
  const far = cast.nav.segs.filter(q => !q.lift).sort((a, b) => Math.min(...here.map(w => Math.hypot(crew[w].x - (a.x0 + a.x1) / 2, crew[w].y - a.y)))
    - Math.min(...here.map(w => Math.hypot(crew[w].x - (b.x0 + b.x1) / 2, crew[w].y - b.y)))).pop();
  placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  frames(m, 5);
  for (const w of here) { crew[w].saw = true; crew[w].sawAt = an.frame + 1e6; crew[w].urge = -1e9; }
  // Ganas de charlar: Tornillo va a buscar a otro y charlan.
  crew.tornillo.urge = 1.2;
  const v = until(m, events, e => e.type === 'barra-visit' && e.who === 'tornillo', 100);
  assert.ok(v, 'Tornillo va a buscar a alguien');
  const ch = until(m, events, e => e.type === 'barra-chat', 1500);
  assert.ok(ch && ch.who.includes('tornillo') && ch.who.includes(v.to), `charlan: ${ch && ch.who}`);
  const T = crew.tornillo, O = crew[v.to];
  assert.ok(T.distracted && O.distracted && !O.hidden, 'distraídos (y el otro salió de su escondite)');
  // Distraídos no vigilan: el agente en su plataforma, a 60 píxeles, y no lo ven.
  const s = cast.nav.segs[T.seg];
  const ax = [T.x + 60, T.x - 60].find(x => x >= s.x0 + 4 && x <= s.x1 - 4) ?? (T.x < (s.x0 + s.x1) / 2 ? s.x1 - 4 : s.x0 + 4);
  T.saw = false; O.saw = false;
  placeAgent(m, ax, s.row);
  frames(m, 40);
  assert.ok(!events.some(e => e.type === 'barra-saw'), 'charlando, no lo vieron');
  placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  frames(m, 5);
  T.saw = true; T.sawAt = an.frame + 1e6; O.saw = true; O.sawAt = an.frame + 1e6;
  // Nabla los ve charlando: los reta, y vuelven a sus puestos (con un poco menos de lealtad).
  const C = crew.barraApi.chats()[0];
  assert.ok(C && C.members.length >= 2, 'siguen charlando');
  C.until = an.frame + 2000;
  const l0 = Object.fromEntries(C.members.map(w => [w, cast.gang.loyalty[w]]));
  N.asleep = false; N.x = T.x; N.y = T.y - 50;
  const sc = until(m, events, e => e.type === 'barra-scold', 60);
  assert.ok(sc && sc.by === 'nabla', 'los reta');
  for (const w of sc.who) assert.ok(Math.abs(cast.gang.loyalty[w] - (l0[w] - gang.DROP.reto)) < 1e-9, `${w}: menos leal`);
  assert.ok(until(m, events, e => e.type === 'android-talk' && e.cat === 'nabla_reta_charla', 600), '"Distracción detectada. A sus puestos."');
  N.x = 400; N.y = 400; N.asleep = true;
  let k = 0; while (sc.who.some(w => !(crew[w].mode === 'hide' || crew[w].mode === 'post') || crew[w].moving) && k++ < 900) m.runFrame();
  for (const w of sc.who) {
    const K = crew[w];
    assert.ok(K.mode === 'hide' || K.mode === 'post', `${w} volvió a su puesto (${K.mode})`);
    assert.ok(K.seg === K.post.seg && Math.abs(K.x - K.post.x) <= 3, `${w} en su puesto`);
    assert.ok(!K.distracted, `${w}, otra vez atento`);
  }
});

test('Sentirse seguros: a salvo, te insultan; si te acercás más que su distancia de huida, se escapan ("¡Mamááá!"); con un jefe al lado, se agrandan', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['remache', 'perno', 'nabla'] });
  const s = longest(cast), Rm = crew.remache, Pe = crew.perno, mid = Math.round((s.x0 + s.x1) / 2);
  const away = cast.nav.segs.filter(q => !q.lift && q.id !== s.id).sort((a, b) => Math.abs(b.y - s.y) - Math.abs(a.y - s.y))[0];
  placeAgent(m, (away.x0 + away.x1) / 2, away.row);                                // (el agente, lejos)
  frames(m, 5);
  // Cada uno con su distancia de huida: Perno, el más miedoso, la más grande; Remache, el más guapo, la más chica.
  const flight = crew.barraApi.flightOf;
  hold(an, Rm, s, mid - 60); hold(an, Pe, s, mid + 60);
  cast.nabla.x = 400; cast.nabla.y = 400;                                           // (Nabla, lejos por ahora)
  assert.ok(flight(Pe) > flight(Rm), `Perno ${flight(Pe)} > Remache ${flight(Rm)}`);
  // Con un jefe al lado (Nabla arriba de la cabeza), la distancia se achica a la mitad.
  const far = flight(Rm);
  cast.nabla.x = Rm.x; cast.nabla.y = Rm.y - 40;
  assert.ok(flight(Rm) <= far * 0.5 + 0.01, 'con el jefe al lado se agranda');
  assert.ok(crew.barraApi.safety(Rm, cast.kit.agentPos()) > 0.5);
  cast.nabla.x = 400; cast.nabla.y = 400; cast.nabla.asleep = true;              // (Nabla dormido: que no lo cuide)
  let k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
  hold(an, Rm, s, mid - 60); hold(an, Pe, s, mid + 60);
  // A salvo (los dos quietos, a 60 píxeles del agente): Remache insulta; Perno se escapa.
  const f = an.frame;
  for (const K of [Rm, Pe]) { K.cover = { kind: 'lejos', spot: { seg: s.id, x: K.x, y: s.y }, since: f, calmAt: f + 5000, nextTaunt: f + 5, retarget: f + 1e6, fledAt: -1e9 }; K.mode = 'cover'; }
  placeAgent(m, mid, s.row);
  const fl = until(m, events, e => e.type === 'barra-flee', 60);
  assert.ok(fl && fl.who === 'perno', 'Perno se escapa');
  const tt = until(m, events, e => e.type === 'barra-taunt' && e.who === 'remache', 300);
  assert.ok(tt, 'Remache, más guapo, se queda e insulta');
  assert.ok(!events.some(e => e.type === 'barra-flee' && e.who === 'remache'), 'Remache no se escapó');
  const talk = until(m, events, e => e.type === 'android-talk' && e.who === 'remache', 400);
  assert.ok(talk && /remache_(insulta|seguro)/.test(talk.cat), talk && talk.cat);
  // Si se le acerca a Remache, también se va.
  placeAgent(m, Rm.x + 20, s.row);
  assert.ok(until(m, events, e => e.type === 'barra-flee' && e.who === 'remache', 120), 'de cerca, Remache también huye');
});

test('Le hacen bullying a Tuerca: lo rodean, lo insultan, Remache lo empuja, Tornillo lo imita; Tuerca llora, se esconde y le baja la lealtad. Si llega el agente, se escapan', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['tuerca', 'remache', 'tornillo', 'perno'] });
  const s = longest(cast), T = cast.tuerca, mid = Math.round((s.x0 + s.x1) / 2);
  cast.visit.tuercaSaw = true; T.take = null;
  const far = cast.nav.segs.filter(q => !q.lift && q.id !== s.id).sort((a, b) => Math.hypot((b.x0 + b.x1) / 2 - mid, b.y - s.y) - Math.hypot((a.x0 + a.x1) / 2 - mid, a.y - s.y))[0];
  placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  Object.assign(T, { seg: s.id, x: mid, y: s.y, route: [], goalSeg: s.id, goalX: mid, hidden: null, hideBehind: null, mode: 'idle', decided: an.frame + 1e6, nextHint: Infinity });
  ['remache', 'tornillo', 'perno'].forEach((w, i) => hold(an, crew[w], s, mid - 50 + 30 * i + (i > 0 ? 40 : 0)));
  frames(m, 3);
  const l0 = cast.gang.loyalty.tuerca;
  crew.barra.nextBully = 0;                                                          // (sin esperar)
  assert.ok(crew.barraApi.bully(), 'empieza');
  const b = events.find(e => e.type === 'barra-bully');
  assert.equal(b.who[0], 'remache', 'lo encabeza Remache');
  const sh = until(m, events, e => e.type === 'barra-shove', 1200);
  assert.ok(sh && sh.by === 'remache', 'Remache lo empuja');
  const end = until(m, events, e => e.type === 'barra-bully-end', 1500);
  assert.ok(end && end.why === 'lloró', `terminó: ${end && end.why}`);
  const said = events.filter(e => e.type === 'android-talk').map(e => e.cat);
  for (const c of ['remache_tuerca', 'tornillo_tuerca', 'perno_tuerca', 'tuerca_molestan']) assert.ok(said.includes(c), `${c} (${said})`);
  assert.ok(Math.abs(cast.gang.loyalty.tuerca - (l0 - gang.DROP.acoso)) < 1e-9, 'a Tuerca le baja la lealtad');
  assert.equal(T.mood, 'triste');
  frames(m, 60);
  assert.equal(T.mode, 'hide', 'se esconde');
  // Otra vez, pero llega el agente: los cobardes se escapan y Tuerca respira.
  Object.assign(T, { hidden: null, hideBehind: null, mode: 'idle', route: [], goalSeg: T.seg, goalX: T.x, decided: an.frame + 1e6 });
  for (const w of ['remache', 'tornillo', 'perno']) { const K = crew[w]; hold(an, K, cast.nav.segs[K.seg], K.x); }
  crew.barra.nextBully = 0;
  events.length = 0;
  assert.ok(crew.barraApi.bully());
  let k = 0; while (!events.some(e => e.type === 'android-talk' && /_tuerca$/.test(e.cat)) && k++ < 900) m.runFrame();
  placeAgent(m, T.x + 10, cast.nav.segs[T.seg].row);
  const e2 = until(m, events, e => e.type === 'barra-bully-end', 200);
  assert.ok(e2 && e2.why === 'agente', 'llegó el agente: se escapan');
  assert.ok(events.some(e => e.type === 'barra-cover'), 'a ponerse a salvo');
  assert.ok(until(m, events, e => e.type === 'android-talk' && e.cat === 'tuerca_alivio', 400), 'Tuerca: "¡Uf! Se fueron... gracias."');
});

test('Clavija, más femenina, coquetea con todos y los convence: los de la barra se ponen colorados y la siguen; Centinela, nervioso, la perdona o reta a Bulón; Tuerca le dice dónde está el agente; Nabla, casi nunca', () => {
  assert.ok(LOOKS.clavija.blush && LOOKS.clavija.mole && LOOKS.clavija.earrings && LOOKS.clavija.lashes && LOOKS.clavija.sway, 'rubor, lunar, aros, pestañas y la cadera');
  // Con la barra y Centinela.
  {
    const { m, an, cast, crew, events } = game({ who: ['clavija', 'bulon', 'remache'] });
    const s = longest(cast), C = crew.clavija, Rm = crew.remache, mid = Math.round((s.x0 + s.x1) / 2);
    for (const w of ['clavija', 'bulon', 'remache']) hold(an, crew[w], s, mid + { clavija: -40, bulon: 50, remache: 0 }[w]);
    frames(m, 2);
    // Los aros, dibujados al costado de la cabeza.
    const Ccol = crew.barraApi.colors().clavija, top = Math.round(C.y) - 15, left = Math.round(C.x) - 7;
    assert.equal(m.frontFrame[(top + 5 + 35) * 384 + left - 1 + 32], Ccol.ring, 'el aro');
    // A Remache: va hasta él, guiña un ojo, tira un beso (corazones) y lo convence.
    let k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
    assert.ok(crew.barraApi.flirt('remache', true), 'va a coquetearle');
    const p1 = until(m, events, e => e.type === 'barra-persuade' && e.to === 'remache', 900);
    assert.ok(p1 && p1.ok, 'lo convenció');
    assert.ok(Rm.blushUntil > an.frame && Rm.smitten > an.frame, 'colorado, y la sigue');
    assert.ok(C.winkUntil > 0 && C.kissUntil > 0, 'el guiño y el beso');
    assert.ok(events.some(e => e.type === 'barra-flirt' && e.to === 'remache'));
    // A Centinela (lo convence): nervioso, le pide que rete a Bulón, y Bulón queda mal.
    k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
    const b0 = cast.gang.status.bulon, c0 = cast.gang.status.clavija;
    crew.barra.leader = 'bulon';
    crew.barraApi.persuade('centinela', true);
    const fx = until(m, events, e => e.type === 'barra-persuade-effect', 1500);
    assert.ok(fx && fx.effect === 'reta_bulon', 'Centinela reta a Bulón');
    assert.ok(cast.gang.status.bulon < b0 && cast.gang.status.clavija > c0, 'Bulón baja; Clavija sube');
    const cats = events.filter(e => e.type === 'android-talk' && e.who === 'centinela').map(e => e.cat);
    assert.ok(cats.includes('centinela_clavija') && cats.includes('centinela_reta_bulon'), `${cats}`);
    // Si la iba a castigar (Centinela iba a la terminal a llamar a Nabla por ella), la perdona.
    k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
    an.active.call = { who: 'clavija', phase: 'go', cell: an.active.cell, until: an.frame + 2000, t: { col: 1, row: 1 } };
    crew.barraApi.persuade('centinela', true);
    const pd = until(m, events, e => e.type === 'barra-pardon', 900);
    assert.ok(pd && pd.by === 'centinela', 'la perdona');
    assert.ok(!an.active.call, 'ya no va a la terminal');
  }
  // Con Nabla: casi nunca; si lo convence, los ojos de corazón.
  {
    const { m, an, cast, crew, events } = game({ centinela: false, who: ['clavija', 'nabla'] });
    hold(an, crew.clavija, cast.nav.segs[crew.clavija.seg], crew.clavija.x);
    let k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
    crew.barraApi.persuade('nabla', false);
    assert.ok(until(m, events, e => e.type === 'android-talk' && e.cat === 'nabla_clavija_no', 900), '"Belleza: irrelevante."');
    crew.barraApi.persuade('nabla', true);
    assert.ok(cast.nabla.charmedUntil > an.frame, 'los ojos de corazón');
    assert.ok(until(m, events, e => e.type === 'android-talk' && e.cat === 'nabla_clavija', 900));
  }
  // Con Tuerca: colorado, le dice dónde está el agente; ella corre a contárselo al jefe.
  {
    const { m, an, cast, crew, events } = game({ who: ['clavija', 'tuerca'] });
    cast.visit.tuercaSaw = true;
    hold(an, crew.clavija, cast.nav.segs[crew.clavija.seg], crew.clavija.x);
    let k = 0; while ((an.talk || cast.pending.length) && k++ < 3000) m.runFrame();
    crew.barraApi.persuade('tuerca', true);
    assert.ok(cast.tuerca.blushUntil > an.frame, 'Tuerca colorado');
    assert.ok(until(m, events, e => e.type === 'android-talk' && e.cat === 'tuerca_clavija', 900), 'Tuerca, nervioso, se lo dice');
    const rep = until(m, events, e => e.type === 'crew-report' && e.by === 'clavija', 1500);
    assert.ok(rep, 'Clavija buchonea lo que le sacó a Tuerca');
  }
});

test('Clavija le discute a Bulón; si ya tiene más rango (Bulón quedó mal), se queda con el mando y Perno la sigue a ella', () => {
  // Sin rango suficiente: Bulón se impone (y Clavija junta rango para la próxima).
  {
    const { m, an, cast, crew, events } = game({ centinela: false, who: ['bulon', 'clavija'] });
    for (const w of ['bulon', 'clavija']) hold(an, crew[w], cast.nav.segs[crew[w].seg], crew[w].x);
    const c0 = cast.gang.status.clavija;
    assert.ok(crew.barraApi.tryChallenge());
    assert.equal(cast.scene.kind, 'barra_desafio');
    let k = 0; while (cast.scene && k++ < 3000) m.runFrame();
    assert.equal(crew.barra.leader, 'bulon', 'sigue mandando Bulón');
    assert.ok(cast.gang.status.clavija > c0, 'Clavija juntó rango');
    assert.ok(!events.some(e => e.type === 'barra-leader'));
  }
  // Con más rango: el golpe.
  {
    const { m, an, cast, crew, events } = game({ centinela: false, who: ['bulon', 'clavija', 'perno'] });
    for (const w of ['bulon', 'clavija', 'perno']) hold(an, crew[w], cast.nav.segs[crew[w].seg], crew[w].x);
    cast.gang.status.bulon = 0.6;                                          // (lo golpearon y lo callaron)
    assert.ok(crew.barraApi.tryChallenge());
    assert.equal(cast.scene.kind, 'barra_golpe');
    const lead = until(m, events, e => e.type === 'barra-leader' && e.coup, 900);
    assert.ok(lead && lead.who === 'clavija' && lead.was === 'bulon', 'Clavija se queda con el mando');
    const perno = until(m, events, e => e.type === 'android-talk' && e.who === 'perno', 2000);
    assert.ok(perno && /Clavija/.test(perno.text), `Perno la sigue: "${perno && perno.text}"`);
    let k = 0; while (cast.scene && k++ < 3000) m.runFrame();
    frames(m, 40);
    assert.equal(crew.barra.leader, 'clavija');
    assert.ok(cast.gang.status.clavija > cast.gang.status.bulon);
  }
});

test('La conformidad: Perno se va pareciendo al que manda (también en la lealtad) y le copia la risa', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['bulon', 'perno'] });
  for (const w of ['bulon', 'perno']) hold(an, crew[w], cast.nav.segs[crew[w].seg], crew[w].x);
  cast.gang.loyalty.bulon = 0.2;
  cast.gang.loyalty.perno = 0.8;
  frames(m, 900);
  assert.ok(cast.gang.loyalty.perno < 0.6, `la lealtad de Perno bajó (${cast.gang.loyalty.perno.toFixed(2)})`);
  assert.equal(gang.stance(cast.gang, 'perno'), 'duda', 'ya duda, como su jefe');
  events.length = 0;
  crew.bulon.cackleUntil = 0;
  assert.ok(crew.barraApi && crew.bulon);
  // Bulón se ríe: Perno también, enseguida.
  crew.bulon.cackleUntil = an.frame + 70;
  const l = until(m, events, e => e.type === 'crew-laugh' && e.who === 'perno', 80);
  assert.ok(l, 'Perno le copia la risa');
});

test('Remache y Pico, enemigos íntimos: Pico le roba la gorra y se la tira de vuelta, se le para en la cabeza; si lastiman a uno, el otro se preocupa', () => {
  const { m, an, cast, crew, events } = game({ centinela: false, who: ['remache', 'pico'] });
  const P = crew.pico, Rm = crew.remache, s = cast.nav.segs[Rm.seg];
  Object.assign(P, { snitched: true, snitchedAt: an.frame + 1e6 });           // (ya avisó: no se va a buscar al jefe)
  let k = 0; while (P.mode !== 'perch' && k++ < 900) m.runFrame();
  hold(an, Rm, s, Math.round((s.x0 + s.x1) / 2));
  // La gorra.
  assert.ok(crew.prank(true), 'va a robársela');
  const st = until(m, events, e => e.type === 'barra-cap-stolen', 900);
  assert.ok(st, 'se la robó');
  assert.ok(Rm.capOff && P.cap, 'Remache sin gorra; Pico con la gorra en el pico');
  assert.ok(until(m, events, e => e.type === 'barra-chase', 200), 'Remache lo corre');
  k = 0; while ((P.mode !== 'perch' || !P.perch) && k++ < 900) m.runFrame();
  P.cap.at = an.frame - 500;                                              // (ya pasó un rato)
  const back = until(m, events, e => e.type === 'barra-cap-back', 1500);
  assert.ok(back && !Rm.capOff && !P.cap, 'se la devolvió: le cayó en la cabeza');
  // Arriba de la cabeza de Remache.
  k = 0; while ((P.mode !== 'perch' || !P.perch) && k++ < 900) m.runFrame();
  hold(an, Rm, cast.nav.segs[Rm.seg], Rm.x);
  assert.ok(crew.prank(false));
  assert.ok(until(m, events, e => e.type === 'barra-pico-head', 900), 'se le paró en la cabeza');
  for (let i = 0; i < 20; i++) {
    m.runFrame();
    if (P.mode !== 'devil') break;
    const sp = devilHeadSpot(Rm, an.frame);
    assert.equal(P.y, sp.y, 'las patas arriba de la gorra');
  }
  k = 0; while (P.mode === 'devil' && k++ < 400) m.runFrame();
  assert.notEqual(P.mode, 'devil', 'después se va (Remache salta y manotea)');
  // Si lastiman a uno, el otro se preocupa.
  frames(m, 60);
  hold(an, Rm, cast.nav.segs[Rm.seg], Rm.x);
  assert.ok(cast.hurtMember('pico', 'centinela'));
  const c1 = until(m, events, e => e.type === 'barra-concern' && e.who === 'remache', 300);
  assert.ok(c1, 'Remache se preocupa por Pico');
  frames(m, 300);
  hold(an, Rm, cast.nav.segs[Rm.seg], Rm.x);
  k = 0; while (P.mode === 'fly' && k++ < 600) m.runFrame();
  assert.ok(cast.hurtMember('remache', 'nabla'));
  const c2 = until(m, events, e => e.type === 'barra-concern' && e.who === 'pico', 300);
  assert.ok(c2, 'Pico se preocupa por Remache');
  const said = events.filter(e => e.type === 'android-talk').map(e => e.cat);
  assert.ok(said.includes('remache_preocupado') || said.includes('pico_preocupado'), `${said}`);
});

test('Se buchonean el uno al otro con Centinela: él reta al buchoneado (le baja un poco la lealtad)', () => {
  const { m, an, cast, crew, events } = game({ who: ['remache', 'pico'] });
  const P = crew.pico, Rm = crew.remache;
  let k = 0; while ((an.talk || cast.pending.length || P.mode !== 'perch') && k++ < 2000) m.runFrame();
  hold(an, Rm, cast.nav.segs[Rm.seg], Rm.x);
  Object.assign(P, { mode: 'sleep', until: an.frame + 1e6 });
  const l0 = cast.gang.loyalty.pico;
  assert.ok(crew.rivalSnitch(), 'Remache buchonea al loro dormido');
  const e1 = until(m, events, e => e.type === 'barra-snitch' && e.by === 'remache', 1500);
  assert.ok(e1, 'Centinela reta a Pico');
  assert.ok(Math.abs(cast.gang.loyalty.pico - (l0 - gang.DROP.reto)) < 1e-9, 'a Pico le baja la lealtad');
  assert.notEqual(P.mode, 'sleep', 'lo despertaron');
  // Y Pico a Remache.
  k = 0; while ((an.talk || cast.pending.length) && k++ < 2000) m.runFrame();
  Object.assign(P, { mode: 'perch' });
  hold(an, Rm, cast.nav.segs[Rm.seg], Rm.x);
  const r0 = cast.gang.loyalty.remache;
  assert.ok(crew.rivalSnitch());
  const e2 = until(m, events, e => e.type === 'barra-snitch' && e.by === 'pico', 1500);
  assert.ok(e2, 'Centinela reta a Remache');
  assert.ok(cast.gang.loyalty.remache < r0 + 0.001, 'a Remache le baja la lealtad');
});

test('Si hablan mucho, Centinela los calla a gritos: se asustan, bajan la cabeza, quedan tristes y sin charlar un rato, y les baja la lealtad', () => {
  const { m, an, cast, crew, events } = game({ who: ['tornillo', 'perno'] });
  cast.SHUSH.hear = 1000;                                                 // (que los oiga desde cualquier lado)
  for (const w of ['tornillo', 'perno']) hold(an, crew[w], cast.nav.segs[crew[w].seg], crew[w].x);
  let k = 0; while ((an.talk || cast.pending.length || an.script) && k++ < 3000) m.runFrame();
  // Tornillo charla de más (cuatro chistes en veinte segundos).
  const l0 = cast.gang.loyalty.tornillo;
  for (let i = 0; i < 4; i++) cast.kit.noteTalk('tornillo');
  const sh = until(m, events, e => e.type === 'gang-shush', 60);
  assert.ok(sh && sh.who.length === 1 && sh.who[0] === 'tornillo' && !sh.group, 'lo calla a él');
  assert.ok(cast.kit.muted('tornillo'), 'callado');
  assert.equal(cast.kit.queue('tornillo', an.pickFrom('tornillo_chiste'), { chat: true }), false, 'no puede charlar');
  const said = until(m, events, e => e.type === 'gang-silenced', 600);
  assert.ok(said, 'se lo dijo');
  const talk = events.filter(e => e.type === 'android-talk' && e.who === 'centinela').pop();
  assert.equal(talk.cat, 'centinela_calla_tornillo', `a los gritos: "${talk.text}"`);
  assert.ok(Math.abs(cast.gang.loyalty.tornillo - (l0 - gang.DROP.grito)) < 1e-9, 'le bajó la lealtad');
  assert.ok(crew.tornillo.duckUntil > an.frame - 5, 'bajó la cabeza del susto');
  assert.ok(an.fx.emotes.some(e => e.text === '...'), 'los puntos suspensivos');
  frames(m, 120);
  assert.equal(crew.tornillo.mood, 'triste', 'quedó triste');
  // Varios charlando entre todos: "¡Silencio, todos!".
  cast.chat.lastShout = -1e9; cast.chat.muted = {};
  for (let i = 0; i < 3; i++) { cast.kit.noteTalk('tornillo'); cast.kit.noteTalk('perno'); }
  const sh2 = until(m, events, e => e.type === 'gang-shush' && e.group, 60);
  assert.ok(sh2 && sh2.who.includes('tornillo') && sh2.who.includes('perno'), 'los calla a todos');
  const s2 = until(m, events, e => e.type === 'gang-silenced' && e.group, 600);
  assert.ok(s2);
  const t2 = events.filter(e => e.type === 'android-talk' && e.who === 'centinela').pop();
  assert.equal(t2.cat, 'centinela_calla_todos');
});
