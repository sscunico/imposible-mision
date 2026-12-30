// El amor de Tuerca por Clavija (src/game/amor.js): el flechazo, el cortejo tímido, la declaración y el no, el rescate
// (queda como héroe), el sí, los celos (Remache, Tuerca, Clavija, Chaveta), el líder que guía a los demás, la charla con
// el agente y las emociones con los ojitos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, wrap, canShow } from '../src/game/android.js';
import { SPEAKERS, SPEAKER_MOODS, voiceFor } from '../src/game/android-mood.js';
import { installCast, PREFIX } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installFreedom } from '../src/game/freedom.js';
import { installKeys } from '../src/game/keys.js';
import { installTalk, REACH, TALK_WHO } from '../src/game/talk.js';
import { drawDevil, devilColors } from '../src/game/devil-art.js';
import { AMOR, STAGES, COURTING, GAIN, AMOR_QUESTIONS, LOVE_MOODS, FOLLOWERS } from '../src/game/amor.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

const W = PAL.VISIBLE_W;
const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const until = (m, pred, max = 1500) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };
const untilEvent = (m, events, pred, max = 1500) => { for (let k = 0; k < max; k++) { const e = events.find(pred); if (e) return e; m.runFrame(); } return events.find(pred) || null; };
const longest = cast => cast.nav.segs.filter(s => !s.lift).reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}
// Un diablito quieto en (seg, x), sin pensar (para que la prueba mande); lo de la historia (K.amor) igual lo mueve.
function hold(an, K, s, x) {
  Object.assign(K, { seg: s.id, x, y: s.y, route: [], goalSeg: s.id, goalX: x, jump: null, anticip: 0, nextJump: null, hidden: null,
    hideBehind: null, mode: 'post', post: { seg: s.id, x }, urge: -1e9, distracted: false, visit: null, cover: null,
    task: null, chase: null, climb: null, ride: null, rider: null, onto: null, nextThink: an.frame + 1e6,
    nextFollow: an.frame + 1e6, nextSchem: an.frame + 1e6, reported: true, saw: true, sawAt: an.frame + 1e6, face: 1, mood: 'neutral',
    moodUntil: 0, cackleUntil: 0, hop: null, squash: 0, flirt: null, amor: null });
}
const placeT = (T, s, x) => Object.assign(T, { seg: s.id, x, y: s.y, route: [], goalSeg: s.id, goalX: x, jump: null, anticip: 0,
  hidden: null, hideBehind: null, mode: 'idle', take: null, act: null, errand: null, mood: 'neutral', moodUntil: 0, amor: null });

// Una sala con los que se pidan (who); Tuerca y Clavija en la plataforma más larga, a 40 píxeles; el agente, en otra.
// La historia avanza sólo cuando la prueba lo pide (cast.amor.visit.next = Infinity).
function loveGame({ who = ['tuerca', 'clavija'], centinela = false, kind = 'C0:2', apart = 40 } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const onEvent = e => events.push(e);
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent });
  const cast = installCast(m, an, { onEvent });
  const crew = installCrew(m, an, cast, { onEvent });
  installFreedom(m, an, cast, crew, { onEvent });
  installKeys(m, an, cast, crew, { onEvent });
  const T = installTalk(m, an, cast, crew, { onEvent });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && `${r.cls}:${r.room.robots.length}` === kind);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  for (const k of Object.keys(cast.hosts)) { cast.hosts[k].delete(number); if (who.includes(k)) cast.hosts[k].add(number); }
  if (centinela) an.hosts.add(number); else an.hosts.delete(number);
  an.mem.introduced = true;
  an.firstRoomHost = centinela;
  cast.mem.presented = cast.mem.met = true;
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
  cast.visit.sceneAt = -1;                                // sin las escenas de la familia
  cast.visit.tuercaSaw = true;                            // (ya vio al agente)
  T.nextAsk = Infinity; T.nextInit = Infinity;            // que nadie pregunte ni se acerque solo
  const A = cast.amor;
  A.visit.next = Infinity;
  const s = longest(cast), mid = Math.round((s.x0 + s.x1) / 2);
  if (cast.tuerca) placeT(cast.tuerca, s, mid - apart / 2);
  for (const [i, x] of who.filter(x => crew[x] && x !== 'chaveta').entries()) hold(an, crew[x], s, x === 'clavija' ? mid + apart / 2 : s.x0 + 10 + 14 * i);
  if (crew.chaveta && who.includes('chaveta')) hold(an, crew.chaveta, s, s.x1 - 12);
  const far = cast.nav.segs.find(q => !q.lift && q.id !== s.id && Math.abs(q.y - s.y) > 20);
  if (far) placeAgent(m, (far.x0 + far.x1) / 2, far.row);
  return { m, st, an, cast, crew, T, A, events, seg: s, number };
}
// Que no haya escena ni nadie hablando.
const quiet = (m, an, cast) => until(m, () => !cast.scene && !an.busy() && an.frame - an.lastEnd > 12, 1500);

// ======================= el guion =======================
test('El guion: cada paso de la historia con su escena (varias versiones), grabada y en dos renglones; todo lo que hacen existe', () => {
  const kinds = new Set([...COURTING, ...Object.keys(GAIN)]);
  assert.deepEqual(STAGES, ['nada', 'cortejo', 'rechazo', 'heroe', 'novios']);
  for (const k of kinds) {
    const list = VOICE.castScenes[k];
    assert.ok(list && list.length >= 2, `${k}: varias versiones`);
    for (const l of list.flat()) {
      assert.ok(VOICE.clips[l.clip] && VOICE.clips[l.clip].samples > 0, `voz de "${l.text}"`);
      assert.ok(wrap(PREFIX[l.who] + l.text).length <= 2 && canShow(l.text), l.text);
    }
  }
  const { cast } = loveGame();
  for (const k of kinds) for (const l of VOICE.castScenes[k].flat()) if (l.act) assert.ok(cast.extra.acts[l.act], `${k}: ${l.act}`);
  // El sí: una versión para después de declararse y otra para cuando nunca se animó.
  assert.equal(VOICE.castScenes.amor_si.length, 2);
  // La declaración siempre termina en el no y el corazón roto; en el rescate se planta antes de que Nabla dispare, y
  // después viene el beso.
  for (const s of VOICE.castScenes.amor_declara) assert.ok(s.some(l => l.act === 'amor_rechazo') && s.some(l => l.act === 'amor_desamor'));
  for (const s of VOICE.castScenes.amor_rescate_nabla) {
    const d = s.findIndex(l => l.act === 'tuerca_defiende'), a = s.findIndex(l => l.act === 'nabla_apunta_clavija'), b = s.findIndex(l => l.act === 'clavija_beso');
    assert.ok(d >= 0 && a > d + 1 && b > a, 'se planta, Nabla dispara, el beso');
  }
  // Tímido: le cuesta decir lo que siente (tartamudea en el flechazo y al declararse); valiente, habla firme.
  const stutters = text => /(^|[^\p{L}])(\p{L}{1,2})-\2/iu.test(text);
  for (const k of ['amor_flechazo', 'amor_declara']) for (const s of VOICE.castScenes[k]) {
    assert.ok(s.some(l => l.who === 'tuerca' && stutters(l.text)), `${k}: se traba (${s.map(l => l.text).join(' / ')})`);
  }
  for (const l of Object.values(VOICE.castScenes).flat(2)) if (l.act === 'tuerca_valiente') assert.ok(!stutters(l.text), l.text);
  // Las frases sueltas que dice cada uno en el momento y las de la charla, grabadas.
  const cats = ['tuerca_amor_defiende', 'tuerca_amor_pillado', 'tuerca_amor_celoso', 'tuerca_amor_coqueteo', 'tuerca_amor_ay', 'tuerca_amor_tarde',
    'tuerca_amor_guia_llego', 'tuerca_amor_guia_agente', 'tuerca_amor_guia_nada', 'tuerca_amor_mancha', 'clavija_amor_mancha',
    'remache_amor_celoso', 'remache_amor_donde', ...FOLLOWERS.map(w => `${w}_amor_equipo`),
    ...['quien', 'animo_si', 'animo_miedo', 'consuelo', 'valiente', 'heroe', 'novios', 'equipo'].map(x => `tuerca_t_amor_${x}`),
    ...['cortejo', 'rechazo', 'heroe', 'novios', 'quiere', 'oportunidad', 'oportunidad_rechazo'].map(x => `clavija_t_amor_${x}`),
    'remache_t_amor_celos', 'remache_t_amor_celos_novios', 'pico_t_amor_cortejo', 'pico_t_amor_heroe', 'pico_t_amor_novios'];
  for (const [w, q] of Object.entries(AMOR_QUESTIONS)) cats.push(`${w}_q_${q.id}`, ...[...q.answers.map(a => a[0]), 'nada'].map(a => `${w}_qr_${q.id}_${a}`));
  for (const cat of cats) {
    const list = VOICE.categories[cat];
    assert.ok(list && list.length >= 3, cat);
    const w = Object.keys(PREFIX).find(x => cat.startsWith(x + '_'));
    for (const e of list) assert.ok(VOICE.clips[e.clip] && wrap(PREFIX[w] + e.text).length <= 2 && canShow(e.text), e.text);
  }
});

test('Las voces con lo que sienten: tímido, bajito y trabándose más que nunca; valiente, firme (sin temblor ni trabarse)', () => {
  for (const f of LOVE_MOODS) assert.ok(SPEAKER_MOODS.tuerca[f], `tuerca.${f}`);
  for (const f of ['enamorado', 'timido', 'celoso']) assert.ok(SPEAKER_MOODS.clavija[f], `clavija.${f}`);
  assert.ok(SPEAKER_MOODS.remache.celoso && SPEAKER_MOODS.remache.desamor && SPEAKER_MOODS.chaveta.celoso);
  const v = f => voiceFor('neutral', 'x', () => 0.99, 'tuerca', f);
  assert.ok(v('timido').stutter[1] > SPEAKERS.tuerca.stutter[1] && v('timido').gain < 1, 'tímido');
  assert.equal(v('valiente').stutter[1], 0, 'valiente: no se traba');
  assert.equal(v('valiente').tremolo[1], 0, 'valiente: no le tiembla la voz');
  assert.ok(v('desamor').tempo < 1 && v('enamorado').vibrato, 'roto, lento; enamorado, cantado');
});

test('Tuerca y Clavija se cruzan en varias salas (fuera de la de la barra completa)', () => {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true });
  const st = installExpansion(m, {});
  const an = installAndroid(m, {});
  const cast = installCast(m, an, {});
  installCrew(m, an, cast, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const both = [...cast.hosts.tuerca].filter(x => cast.hosts.clavija.has(x));
  assert.ok(both.length >= AMOR.rooms, `${both.length} salas juntos`);
  const full = st.rooms.find(r => ['bulon', 'clavija', 'remache', 'tornillo', 'perno'].every(w => cast.hosts[w].has(r.number)));
  assert.ok(full && !cast.hosts.tuerca.has(full.number), 'en la de la barra completa, no (la barra sola)');
});

// ======================= la historia =======================
test('El flechazo: la ve y se le prende la lucecita (enamorado, colorado); después, cerca de ella, tímido: la espía de reojo y si ella lo mira baja la vista', () => {
  const { m, an, cast, crew, A, events } = loveGame();
  const T = cast.tuerca, C = crew.clavija;
  assert.equal(A.stage, 'nada');
  assert.equal(cast.amorKit.nextBeat(), 'amor_flechazo');
  quiet(m, an, cast);
  assert.ok(A.begin('amor_flechazo'), 'empieza');
  assert.equal(A.stage, 'cortejo');
  assert.ok(until(m, () => T.mood === 'enamorado', 300) >= 0, 'enamorado');
  frames(m, 60);
  assert.equal(T.mood, 'enamorado', 'cerca de ella le dura (no lo pisa lo tímido)');
  assert.ok(T.blushUntil > an.frame, 'colorado');
  assert.ok(until(m, () => !cast.scene, 3000) >= 0, 'termina la escena');
  assert.ok(until(m, () => T.mood === 'timido', 900) >= 0, 'tímido cerca de ella');
  // Las miradas cortitas: la mira un momento y vuelve a bajar la vista.
  let peeks = 0, was = false;
  for (let k = 0; k < 420; k++) { m.runFrame(); const p = an.frame < (T.peekUntil || 0); if (p && !was) peeks++; was = p; }
  assert.ok(peeks >= 2, `la mira de reojo (${peeks} veces)`);
  // ¡Pillado! Ella lo mira justo cuando él la mira: baja la vista de golpe, colorado, con una gotita.
  T.mood = 'timido'; T.moodUntil = an.frame + 200; T.peekUntil = an.frame + 20; T.nextPeek = an.frame + 1000; T.blushUntil = 0;
  C.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 60, roll: false };
  frames(m, 2);
  assert.ok(events.some(e => e.type === 'amor-mirada' && e.mutua), 'se miraron');
  assert.ok(an.frame >= T.peekUntil && T.blushUntil > an.frame, 'bajó la vista, colorado');
  assert.ok(an.fx.drops.some(d => d.kind === 'sweat'), 'la gotita');
});

test('El cortejo: cada gesto (regalo, poema, canción...) le gana un poco el corazón, pero sin un gran gesto no pasa de caerle bien', () => {
  const { m, an, cast, A } = loveGame();
  A.stage = 'cortejo';
  const seen = new Set(), love = [A.love];
  let declare = null;
  for (let i = 0; i < 14; i++) {
    quiet(m, an, cast);
    const k = cast.amorKit.nextBeat();
    assert.ok(COURTING.includes(k) || k === 'amor_declara', k);
    if (k === 'amor_declara' && declare === null) declare = i;
    const g = COURTING.includes(k) ? k : COURTING[i % COURTING.length];   // (sigue cortejándola, para ver el tope)
    assert.ok(A.begin(g), g);
    seen.add(g); love.push(A.love);
    A.visit.did.clear();
    cast.scene = null; an.castLock = false;                      // (la escena se corta: sólo cuenta lo que deja)
  }
  assert.ok(seen.size >= 4, `variado: ${[...seen]}`);
  assert.ok(declare !== null && declare >= 2, `junta coraje de a poco y se anima a declararse (al paso ${declare})`);
  assert.ok(love.every((v, i) => i === 0 || v >= love[i - 1]) && love[3] > love[0], 'cada gesto suma');
  assert.ok(Math.abs(A.love - AMOR.cap) < 1e-9, `le cae bien, nada más: ${A.love}`);
});

test('La declaración: se le declara (trabándose), ella le dice que no y a él se le parte el corazón: llora y se esconde', () => {
  const { m, an, cast, A, events } = loveGame();
  const T = cast.tuerca;
  Object.assign(A, { stage: 'cortejo', tries: 3, courage: 0.5 });
  quiet(m, an, cast);
  assert.equal(cast.amorKit.nextBeat(), 'amor_declara');
  assert.ok(A.begin('amor_declara'));
  assert.ok(untilEvent(m, events, e => e.type === 'amor-rechazo', 3000), 'le dijo que no');
  assert.equal(A.stage, 'rechazo');
  assert.ok(A.broken, 'el corazón que se parte');
  let tears = false;
  for (let k = 0; k < 120; k++) { m.runFrame(); if (an.fx.drops.some(d => d.kind === 'tear')) tears = true; }
  assert.equal(T.mood, 'desamor');
  assert.ok(tears, 'llora');
  assert.ok(until(m, () => !cast.scene, 3000) >= 0);
  assert.ok(until(m, () => T.mode === 'hide' || !!T.hidden, 900) >= 0, 'se esconde a llorar');
  assert.ok(A.courage < 0.5, 'le bajó el coraje');
  assert.equal(cast.amorKit.nextBeat(), 'amor_triste', 'el momento oscuro');
});

test('El rescate: Nabla le apunta a Clavija y Tuerca se planta delante; el rayo le da a él (aguanta), Nabla retrocede, ella le da un beso y queda como héroe', () => {
  const { m, an, cast, crew, A, events } = loveGame({ who: ['tuerca', 'clavija', 'nabla'] });
  const T = cast.tuerca, C = crew.clavija;
  Object.assign(A, { stage: 'rechazo', tries: 3, declared: 1, courage: 0.6, sadUntil: 0, sinceNo: 3 });
  assert.ok(until(m, () => cast.nabla && !cast.nabla.arrive && !cast.nabla.beam && !cast.nabla.asleep && !cast.scene && !an.busy(), 1500) >= 0, 'Nabla está');
  placeT(T, crew.clavija.seg === T.seg ? cast.nav.segs[T.seg] : cast.nav.segs[C.seg], C.x - 40);
  assert.equal(cast.amorKit.nextBeat(), 'amor_rescate_nabla');
  assert.ok(A.begin('amor_rescate_nabla'), 'empieza');
  assert.ok(untilEvent(m, events, e => e.type === 'amor-heroe', 4000), 'el héroe');
  assert.ok(events.some(e => e.type === 'amor-escudo' || e.type === 'cast-attack'), 'Nabla disparó');
  assert.ok(!T.hurt && (C.faintUntil || 0) <= an.frame, 'ni él ni ella lastimados');
  assert.ok(untilEvent(m, events, e => e.type === 'amor-beso', 3000), 'el beso');
  assert.equal(A.stage, 'heroe');
  assert.ok(A.love >= AMOR.cap + AMOR.heroGain - 1e-9, `cariño ${A.love}`);
  assert.ok(cast.nabla.respectUntil > an.frame, 'Nabla retrocede (y los deja en paz un rato)');
  for (const n of cast.hosts.clavija) assert.ok(cast.hosts.tuerca.has(n), 'ahora va a las salas de ella');
  assert.equal(crew.barraApi.bully(), false, 'la barra ya no lo molesta');
});

test('Si Nabla castiga a Clavija por su cuenta y Tuerca tiene coraje, corre a ponerse delante del rayo', () => {
  const { m, an, cast, crew, A, events } = loveGame({ who: ['tuerca', 'clavija', 'nabla'] });
  const T = cast.tuerca, C = crew.clavija;
  Object.assign(A, { stage: 'cortejo', courage: 0.7 });
  assert.ok(until(m, () => cast.nabla && !cast.nabla.arrive && !cast.nabla.beam && !cast.nabla.asleep && !cast.scene, 1500) >= 0);
  assert.ok(cast.attack('clavija'), 'Nabla le apunta');
  frames(m, 2);
  assert.ok(T.amor && T.amor.kind === 'defiende', 'corre a defenderla');
  assert.equal(T.mood, 'valiente');
  assert.ok(untilEvent(m, events, e => e.type === 'amor-escudo', 200), 'se tira delante');
  assert.equal(A.stage, 'heroe');
  assert.ok((C.faintUntil || 0) <= an.frame, 'ella, sana');
  until(m, () => !cast.nabla.beam, 120);
  assert.equal(cast.attack('clavija'), false, 'Nabla retrocede: por un rato no los castiga');
  assert.equal(cast.attack('tuerca'), false);
  assert.ok(until(m, () => !!cast.scene && cast.scene.kind === 'amor_heroe', 900) >= 0, 'lo que se dicen después');
});

test('El sí: ya enamorada, es ella la que baja la vista; se ponen de novios (los dos con ojos de corazón), festejan y ella le coquetea sólo a él', () => {
  const { m, an, cast, crew, A, events } = loveGame();
  const T = cast.tuerca, C = crew.clavija;
  Object.assign(A, { stage: 'heroe', declared: 1, love: 0.8, courage: 0.8 });
  quiet(m, an, cast);
  assert.equal(cast.amorKit.nextBeat(), 'amor_si');
  assert.ok(A.begin('amor_si'));
  assert.equal(cast.scene.j, 0, 'la versión de después de declararse');
  assert.ok(until(m, () => C.mood === 'timido', 2500) >= 0, 'ella, tímida');
  assert.ok(untilEvent(m, events, e => e.type === 'amor-novios', 3000), 'novios');
  assert.equal(A.stage, 'novios');
  assert.equal(T.mood, 'enamorado');
  assert.equal(C.mood, 'enamorado');
  assert.equal(cast.amorKit.flirtOnly(), 'tuerca');
  assert.ok(until(m, () => !cast.scene, 3000) >= 0);
  assert.ok(until(m, () => !!T.emote && T.emote.kind === 'festejo', 200) >= 0, 'festejan');
  // Sin declararse nunca: la otra versión.
  A.declared = 0; A.stage = 'heroe';
  until(m, () => !T.emote && !C.emote, 900);
  quiet(m, an, cast);
  assert.ok(A.begin('amor_si'));
  assert.equal(cast.scene.j, 1);
});

test('Los celos de Remache: lo mira feo y lo corre por la sala; con coraje, Tuerca se le planta y Remache se va triste', () => {
  const { m, an, cast, crew, A, events } = loveGame({ who: ['tuerca', 'clavija', 'remache'] });
  const T = cast.tuerca, Rm = crew.remache;
  Object.assign(A, { stage: 'cortejo', tries: 2, courage: 0.2 });
  quiet(m, an, cast);
  assert.ok(A.begin('amor_celos_remache'));
  assert.ok(until(m, () => !!Rm.amor && Rm.amor.kind === 'persigue', 2000) >= 0, 'lo corre');
  assert.equal(Rm.mood, 'celoso');
  assert.ok(Rm.eyeAt && Rm.eyeAt.who === 'tuerca', 'lo mira feo');
  assert.ok(T.amor && T.amor.kind === 'huye', 'Tuerca se escapa');
  const caught = until(m, () => events.some(e => e.type === 'amor-empujon') || (!Rm.amor && !!T.hidden), 1500);
  assert.ok(caught >= 0, 'lo alcanza (un empujón) o Tuerca se esconde');
  assert.ok(until(m, () => !cast.scene, 3000) >= 0);
  A.courage = 0.6;
  quiet(m, an, cast);
  assert.ok(A.begin('amor_planta'));
  assert.ok(until(m, () => !!T.amor && T.amor.kind === 'planta', 900) >= 0, 'se planta');
  assert.equal(T.mood, 'valiente');
  assert.ok(until(m, () => !cast.scene, 3000) >= 0);
  assert.equal(Rm.mood, 'triste');
});

test('El líder: el héroe les habla a todos y los guía en fila; los que lo siguen se van pasando del lado del agente', () => {
  const who = ['tuerca', 'clavija', 'bulon', 'perno', 'tornillo'];
  const { m, an, cast, crew, A, events } = loveGame({ who });
  const T = cast.tuerca;
  Object.assign(A, { stage: 'heroe', love: 0.6, courage: 0.8 });
  // (la lealtad de cada uno justo antes de que los guíe: mientras habla, la barra la mueve)
  let before = null;
  const act = cast.extra.acts.tuerca_guia;
  cast.extra.acts.tuerca_guia = () => { before = { ...cast.gang.loyalty }; act(); };
  quiet(m, an, cast);
  assert.equal(cast.amorKit.nextBeat(), 'amor_lider');
  assert.ok(A.begin('amor_lider'));
  const lid = untilEvent(m, events, e => e.type === 'amor-lider', 5000);
  assert.ok(lid, 'los guía');
  assert.ok(T.amor && T.amor.kind === 'guia');
  assert.ok(lid.followers.length >= 3, `lo siguen: ${lid.followers}`);
  for (const w of lid.followers) {
    assert.ok(crew[w].amor && crew[w].amor.kind === 'sigue', `${w} lo sigue`);
    if (w in before) assert.ok(cast.gang.loyalty[w] <= Math.max(0, before[w] - AMOR.leadDrop) + 1e-9, `${w}, menos leal a la familia`);
  }
  assert.ok(untilEvent(m, events, e => e.type === 'amor-guia', 3000), 'llegaron');
  assert.ok(A.led >= 1);
});

// ======================= la charla y el coqueteo =======================
test('La charla: tímido, sólo cuenta que le gusta Clavija si el agente le pregunta; después le pide consejo y lo que le dice le da coraje', () => {
  const { m, an, cast, crew, T: talk, A, events } = loveGame();
  assert.ok(!talk.topics('tuerca').includes('amor_quien'), 'sin el flechazo, nada');
  A.stage = 'cortejo';
  assert.ok(talk.topics('tuerca').includes('amor_quien'));
  assert.ok(!talk.topics('tuerca').includes('amor_animo'), 'todavía no le contó');
  assert.notEqual(talk.questionOf('tuerca').id, 'consejo');
  assert.ok(talk.topics('clavija').includes('amor_tuerca'));
  // Le pregunta de verdad, en la charla.
  const was = JSON.parse(JSON.stringify(REACH));
  for (const w of TALK_WHO) REACH[w] = { x: 400, y: 300 };
  try {
    quiet(m, an, cast);
    assert.ok(until(m, () => talk.candidate() === 'tuerca', 600) >= 0, 'Tuerca está para charlar');
    assert.ok(talk.open());
    const i = talk.menu.options.findIndex(o => o.topic && o.topic.id === 'amor_quien');
    assert.ok(i >= 0 && i < 2, 'arriba de todo');
    assert.ok(talk.choose(i));
    const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'tuerca', 900);
    assert.ok(r && VOICE.categories.tuerca_t_amor_quien.some(e => e.text === r.text), r && r.text);
  } finally { for (const w of TALK_WHO) REACH[w] = was[w]; }
  assert.ok(A.confided, 'le contó');
  assert.ok(talk.topics('tuerca').includes('amor_animo'));
  assert.equal(talk.questionOf('tuerca').id, 'consejo', 'ahora le pide consejo');
  const c0 = A.courage;
  cast.amorKit.answer('tuerca', 'consejo', 'valiente')();
  assert.ok(A.courage > c0, 'más coraje');
  const c1 = A.courage;
  cast.amorKit.answer('tuerca', 'consejo', 'valiente')();
  assert.equal(A.courage, c1, 'una vez por sala');
  cast.amorKit.answer('tuerca', 'consejo', 'regalo')();
  assert.equal(cast.amorKit.nextBeat(), 'amor_regalo', 'le hace caso: un regalo');
  // Clavija, ya interesada: ¿Tuerca habla de mí? "De otra" la pone celosa (y viene la escena de los celos).
  Object.assign(A, { stage: 'heroe', love: 0.5, led: 1 });
  assert.equal(talk.questionOf('clavija').id, 'habla');
  cast.amorKit.answer('clavija', 'habla', 'otra')();
  assert.equal(crew.clavija.mood, 'celoso');
  assert.ok(A.jealousPending);
  assert.equal(cast.amorKit.nextBeat(), 'amor_celosa');
});

test('El coqueteo de Clavija: si le coquetea a otro, Tuerca se pone celoso; ya enamorada, el coqueteo con Tuerca es de verdad (no le saca nada)', () => {
  const { m, an, cast, crew, A, events } = loveGame({ who: ['tuerca', 'clavija', 'tornillo'] });
  const T = cast.tuerca, C = crew.clavija;
  A.stage = 'cortejo';
  assert.ok(crew.barraApi.persuade('tornillo', true));
  assert.equal(T.mood, 'celoso');
  assert.ok(events.some(e => e.type === 'amor-celos' && e.who === 'tuerca'));
  frames(m, 30);
  assert.ok(an.fx.puffs.length > 0, 'echa vapor');
  A.stage = 'heroe';
  T.mood = 'neutral'; T.moodUntil = 0;
  assert.ok(crew.barraApi.persuade('tuerca', true));
  const e = events.filter(x => x.type === 'barra-persuade').pop();
  assert.equal(e.effect, 'amor', 'de verdad');
  assert.equal(T.mood, 'enamorado');
  frames(m, 120);
  assert.notEqual(C.mode, 'report', 'no corre a contarle nada al jefe');
});

// ======================= los ojitos =======================
test('Los ojitos de los diablitos: enamorada, corazones; tímida, el párpado a media asta; celosa, de reojo; sin quererlo, los ojos en blanco', () => {
  const { an, crew } = loveGame();
  const C = crew.clavija, bg = 0, col = devilColors('clavija', bg);
  const size = W * 300, f = (an.frame | 31) + 1;                    // (un cuadro con el corazón rojo)
  const draw = (mood, extra = {}) => {
    Object.assign(C, { mood, gaze: null, arms: 'hips', eyeAt: null, winkUntil: 0, blushUntil: 0, smitten: 0, browUntil: 0, ...extra });
    const fr = new Uint8Array(size).fill(bg);
    drawDevil(fr, C, col, { f, OX: 32, OY: 35, W, base: new Uint8Array(size).fill(bg), bg, peek: 0 });
    const n = { eye: 0, red: 0, dark: 0 };
    for (let y = Math.round(C.y) - 30; y <= Math.round(C.y); y++) for (let x = Math.round(C.x) - 12; x <= Math.round(C.x) + 12; x++) {
      const c = fr[(y + 35) * W + x + 32];
      if (c === col.e) n.eye++;
      if (c === 2) n.red++;
    }
    return n;
  };
  const base = draw('neutral');
  assert.ok(draw('enamorado').red >= base.red + 6, 'ojos de corazón');
  assert.ok(draw('neutral', { smitten: f + 100 }).red >= base.red + 6, 'flechado (smitten), también');
  assert.ok(draw('timido').eye < base.eye, 'tímida: el párpado baja');
  assert.ok(draw('celoso', { eyeAt: { who: 'tuerca', x: C.x + 40, until: f + 10 } }).eye < base.eye, 'celosa: entrecerrados');
  assert.ok(draw('neutral', { eyeAt: { who: 'tuerca', x: C.x + 40, until: f + 10, roll: true } }).eye > base.eye, 'los ojos en blanco');
});

test('Los ojitos de Tuerca: enamorado, corazones (y colorado); tímido, la mirada al piso; con el corazón roto, caídos', () => {
  const { m, an, cast, A } = loveGame({ apart: 200 });
  const T = cast.tuerca, s = cast.nav.segs[T.seg];
  A.stage = 'nada';                                                   // (que lo de la historia no le cambie el humor)
  const shot = mood => {
    placeT(T, s, T.x);
    Object.assign(T, { mood, moodUntil: an.frame + 500, decided: an.frame + 1e6, nextPeek: Infinity, peekUntil: 0, blushUntil: 0, loveUntil: 0, hop: null });
    Object.assign(an.fx, { puffs: [], drops: [], notes: [], sparks: [], emotes: [] });
    while (((an.frame + 1) >> 3) & 1 || ((an.frame + 1) >> 4) & 1) m.runFrame();
    m.runFrame();
    const fr = m.frontFrame, raw = m.vic.frame, n = { white: 0, red: 0, pink: 0 };
    for (let y = Math.round(T.y) - 30; y <= Math.round(T.y) - 4; y++) for (let x = Math.round(T.x) - 10; x <= Math.round(T.x) + 10; x++) {
      const i = (y + 35) * W + x + 32;
      if (fr[i] === raw[i]) continue;
      if (fr[i] === 1) n.white++;
      if (fr[i] === 2) n.red++;
      if (fr[i] === 10) n.pink++;
    }
    return n;
  };
  const base = shot('neutral');
  const love = shot('enamorado');
  assert.ok(love.red + love.pink >= base.red + base.pink + 8, `corazones y cachetes: ${JSON.stringify(love)} / ${JSON.stringify(base)}`);
  assert.ok(love.white < base.white, 'el blanco de los ojos, con el corazón adentro');
  assert.ok(shot('timido').white < base.white, 'tímido: el párpado a media asta');
  assert.ok(shot('desamor').white < base.white, 'roto: caídos');
});
