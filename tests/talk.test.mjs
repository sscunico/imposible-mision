// La charla con los personajes (src/game/talk.js): con quién se puede hablar, el menú de temas, lo que dice el agente
// (sólo el subtítulo) y lo que contesta el otro (con su voz), lo que cambia según lo que se dice (la lealtad, la tregua
// de Nabla, la promesa de Pico, la pista de Tuerca), las preguntas que hacen ellos (y qué pasa si no se contestan), el
// menú con teclado, joystick y clic, y que todas las frases estén grabadas y entren en los subtítulos y en el menú.
// Partidas reales desde la imagen de arranque.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, wrap, canShow } from '../src/game/android.js';
import { installCast, PREFIX } from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { installFreedom } from '../src/game/freedom.js';
import { installKeys } from '../src/game/keys.js';
import { toScreenText } from '../src/game/font.js';
import { BARRA, free } from '../src/game/gang.js';
import {
  installTalk, REACH, ASK, QUESTIONS, QUIZ, BARRA_TALK, TALK_WHO, TALK_NAMES, MAX_OPTIONS, MENU, TRUCE, AGENT_LINE,
  HELPERS, DONDE, DONDE_BACK, STORY_Q, STORY_LEVELS, SECRET_AFTER, MOVERS,
} from '../src/game/talk.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const until = (m, pred, max = 1500) => { for (let k = 0; k < max; k++) { if (pred()) return k; m.runFrame(); } return pred() ? max : -1; };
const untilEvent = (m, events, pred, max = 1500) => { for (let k = 0; k < max; k++) { const e = events.find(pred); if (e) return e; m.runFrame(); } return events.find(pred) || null; };
const W = PAL.VISIBLE_W;
const fits = (text, rows = 2, width = 40) => { const r = wrap(text, width); return r.length <= rows && r.every(x => x.length <= width); };

// La sala de siempre (a la derecha del ascensor del arranque), con los que se pidan; Centinela, sólo si se pide.
function talkGame({ centinela = false, tuerca = false, nabla = false, pico = false, chaveta = false, barra = [], kind = 'C0:2', before = null } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const onEvent = e => events.push(e);
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent });
  const cast = installCast(m, an, { onEvent });
  const crew = installCrew(m, an, cast, { onEvent });
  const F = installFreedom(m, an, cast, crew, { onEvent });
  const K = installKeys(m, an, cast, crew, { onEvent });
  const T = installTalk(m, an, cast, crew, { onEvent });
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
  if (centinela) an.hosts.add(number); else an.hosts.delete(number);
  an.mem.introduced = true;
  an.firstRoomHost = centinela;
  cast.mem.presented = cast.mem.met = true;               // (las presentaciones se prueban aparte)
  if (before) before({ m, an, cast, crew });
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!cast.room && k++ < 900) m.runFrame();
  frames(m, 30);
  m.joy2 = 0;
  cast.visit.sceneAt = -1;                                // sin las escenas de la familia (se prueban aparte)
  T.nextAsk = Infinity;                                   // que nadie pregunte solo (las preguntas se piden: askNow)
  T.nextInit = Infinity;                                  // ni se acerque solo a hablarle (se pide: startInit)
  return { m, st, an, cast, crew, F, K, T, events, number, ram: m.bus.ram };
}
// Que se le pueda hablar desde cualquier lado de la sala (lo que se prueba no es la distancia); al terminar, como era.
function farReach(fn) {
  const was = JSON.parse(JSON.stringify(REACH));
  for (const w of TALK_WHO) REACH[w] = { x: 400, y: 300 };
  try { return fn(); } finally { for (const w of TALK_WHO) REACH[w] = was[w]; }
}
// Espera a que el menú vuelva a abrirse (después de la respuesta) o a que termine la charla.
const waitMenu = (m, T, max = 900) => until(m, () => T.active || !T.conv, max);
// Abre una charla nueva con who (cerrando la que haya) y elige el tema id: devuelve lo que contestó (talk-reply).
function talkAbout(m, T, events, who, id, max = 600) {
  until(m, () => T.active || (!T.conv && !T.turn), 900);
  if (T.active) T.key('close');
  assert.ok(until(m, () => T.candidate() === who, 400) >= 0, `${who} está para charlar`);
  assert.ok(T.open());
  const n = events.length;
  assert.ok(T.choose(pick(T, id)));
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === who && events.indexOf(e) >= n, max);
  assert.ok(r, `${who} contestó sobre "${id}"`);
  return r;
}
// Que nadie esté hablando ni tenga algo para decir (como espera la charla antes de preguntar sola).
const silence = (m, an, cast) => until(m, () => !an.busy() && !cast.pending.length && an.frame - an.lastEnd > 15, 1200);
const pick = (T, id) => { const i = T.menu.options.findIndex(o => (o.topic ? o.topic.id : o.id) === id); assert.ok(i >= 0, `está "${id}"`); return i; };
const placeAgent = (m, x, floor) => {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
};

// ======================= las frases =======================
const DIRS = ['arriba_izq', 'arriba_der', 'arriba_aca', 'abajo_izq', 'abajo_der', 'abajo_aca', 'piso_izq', 'piso_der'];
// Todas las categorías que usa la charla: las que están escritas en src/game/talk.js y las que se arman (los temas de la
// barra, las preguntas, las despedidas, los "nos miran" y para qué lado queda la llave o la puerta).
function talkCategories() {
  const src = readFileSync(new URL('../src/game/talk.js', import.meta.url), 'utf8');
  const who = TALK_WHO.join('|');
  const cats = new Set([...src.matchAll(new RegExp(`'((?:${who})_[a-z_]*[a-z])'`, 'g'))].map(x => x[1]));
  for (const w of TALK_WHO) cats.add(`${w}_t_chau`);
  for (const w of ['pico', 'chaveta', ...BARRA]) cats.add(`${w}_t_vigilado`);
  for (const w of BARRA) {
    for (const x of ['si', 'no', 'nose']) cats.add(`${w}_t_llave_${x}`);
    for (const [id] of BARRA_TALK[w]) cats.add(`${w}_t_${id}`);
  }
  for (const [k, q] of Object.entries(QUESTIONS)) {
    const w = k.split('_')[0];                              // (centinela_libre: la pregunta de Centinela liberado)
    if (q.quiz) {
      QUIZ.forEach((_, n) => cats.add(`${w}_q_${q.id}_${n}`));
      for (const a of ['bien', 'mal', 'nada']) cats.add(`${w}_qr_${q.id}_${a}`);
    } else {
      cats.add(`${w}_q_${q.id}`);
      for (const [a] of [...q.answers, ['nada']]) cats.add(`${w}_qr_${q.id}_${a}`);
    }
  }
  for (const d of DIRS) { cats.add(`tuerca_dir_llave_${d}`); cats.add(`tuerca_dir_puerta_${d}`); cats.add(`centinela_dir_puerta_${d}`); }
  cats.add('pico_promesa'); cats.add('chaveta_promesa');
  // Cómo salir y dónde está cada cosa (los que ayudan), y los que no ayudan; la iniciativa; la historia.
  const HELP = ['salir_lista', 'salir_abierta', 'salir_cards', 'salir_pieces', 'salir_falta_mucho', 'salir_falta_mitad',
    'salir_falta_casi', 'salir_llaves', 'dir_aca', ...DIRS.map(d => 'dir_' + d), ...DONDE.map(([id]) => 'donde_' + id), 'donde_nada',
    'acerca', 'acerca_dato', 'acerca_nada', 'muestra', 'muestra_algo', 'muestra_vacio'];
  for (const w of HELPERS) for (const c of HELP) cats.add(`${w}_${c}`);
  for (const w of HELPERS.filter(x => x !== 'centinela')) for (const a of ['salir', 'donde']) for (const s of ['no', 'duda']) cats.add(`${w}_t_${a}_${s}`);
  for (const w of ['centinela', 'nabla']) { cats.add(`${w}_t_salir`); cats.add(`${w}_t_donde`); }
  for (const w of TALK_WHO) {
    for (let n = 1; n <= STORY_LEVELS; n++) cats.add(`${w}_historia_${n}`);
    cats.add(`${w}_historia_fin`); cats.add(`${w}_t_rayo`);
    if (w !== 'nabla') cats.add(`${w}_t_elvin`);
  }
  return [...cats].sort();
}
const whoOf = cat => TALK_WHO.find(w => cat.startsWith(w + '_'));

test('Las frases de la charla: todas grabadas, con más de una versión, y con el nombre adelante entran en dos renglones', () => {
  const cats = talkCategories();
  assert.ok(cats.length > 150, `${cats.length} categorías`);
  for (const cat of cats) {
    const list = VOICE.categories[cat];
    assert.ok(list && list.length >= 2, `${cat}: ${list ? list.length : 0} frases`);
    const who = whoOf(cat);
    for (const e of list) {
      const clip = VOICE.clips[e.clip];
      assert.ok(clip && clip.samples > 1000 && clip.data.length > 100, `${cat}: "${e.text}" grabada`);
      assert.ok(canShow(e.text), `${cat}: "${e.text}" (letras que la fuente no tiene)`);
      assert.ok(fits(PREFIX[who] + e.text), `${cat}: "${PREFIX[who]}${e.text}" no entra en dos renglones`);
    }
  }
  // Las preguntas van arriba del menú de respuestas: con el nombre, en tres renglones de 36.
  for (const cat of cats.filter(c => /_q_/.test(c))) {
    for (const e of VOICE.categories[cat]) assert.ok(fits(PREFIX[whoOf(cat)] + e.text, 3, 36), `${cat}: "${e.text}"`);
  }
  // Los temas de Tuerca y de los de la barra: lo que contestan es distinto de lo que dicen solos.
  assert.notDeepEqual(VOICE.categories.tuerca_t_nabla.map(e => e.text), VOICE.categories.tuerca_pista.map(e => e.text));
});

test('Lo que dice el agente: entra en el menú (sin cortarse) y en el subtítulo "AGENTE: ..." (dos renglones)', () => {
  const src = readFileSync(new URL('../src/game/talk.js', import.meta.url), 'utf8');
  const texts = [
    ...[...src.matchAll(/\btext: '([^']+)'/g)].map(x => x[1]),
    ...Object.values(BARRA_TALK).flat().map(([, t]) => t),
    ...Object.values(QUESTIONS).flatMap(q => (q.answers || []).map(([, t]) => t)),
    ...QUIZ.flatMap(q => [q.ok, ...q.bad]),
    ...Object.values(TALK_NAMES).map(n => `Chau, ${n}.`),
  ];
  assert.ok(texts.length > 70, `${texts.length} frases del agente`);
  for (const t of texts) {
    assert.ok(canShow(t), `"${t}" (letras que la fuente no tiene)`);
    assert.ok(toScreenText(t).length <= MENU.chars, `"${t}": ${t.length} letras (el menú corta en ${MENU.chars})`);
    assert.ok(fits('AGENTE: ' + t), `"AGENTE: ${t}" no entra en dos renglones`);
  }
  // Cada cuenta de Nabla tiene una sola respuesta buena, distinta de las malas.
  for (const q of QUIZ) assert.ok(!q.bad.includes(q.ok) && new Set(q.bad).size === q.bad.length, q.ok);
  assert.equal(QUIZ.length, Object.keys(VOICE.categories).filter(c => /^nabla_q_cuenta_\d+$/.test(c)).length, 'una cuenta por pregunta grabada');
});

// ======================= la charla =======================
test('Con Tuerca cerca aparece el globito; lejos no hay con quién hablar', () => {
  const { m, T, events } = talkGame({ tuerca: true });
  const was = { ...REACH.tuerca };
  try {
    REACH.tuerca = { x: -1, y: -1 };
    frames(m, 5);
    assert.equal(T.candidate(), null);
    assert.equal(T.cue, null, 'sin globito');
    assert.equal(T.open(), false);
    assert.ok(events.some(e => e.type === 'talk-nobody'));
    REACH.tuerca = { x: 400, y: 300 };
    assert.ok(until(m, () => T.cue && T.cue.who === 'tuerca', 300) >= 0, 'el globito, arriba de Tuerca');
    assert.equal(T.candidate(), 'tuerca');
  } finally { REACH.tuerca = was; }
});

test('La charla con Tuerca: el menú (temas y "Chau"), el agente lo dice en el subtítulo, Tuerca contesta y el menú vuelve', () => farReach(() => {
  const { m, an, cast, T, events } = talkGame({ tuerca: true });
  assert.ok(until(m, () => T.candidate() === 'tuerca', 300) >= 0, 'Tuerca está para charlar');
  assert.equal(T.open(), true);
  assert.ok(T.active, 'el menú está abierto (el juego se para)');
  assert.equal(T.menu.kind, 'topics');
  assert.equal(T.menu.who, 'tuerca');
  assert.deepEqual(T.menu.title, ['TUERCA']);
  const opts = T.menu.options;
  assert.ok(opts.length >= 3 && opts.length <= MAX_OPTIONS + 1, `${opts.length} opciones`);
  assert.equal(opts.at(-1).text, 'Chau, Tuerca.', 'la última, despedirse');
  assert.ok(opts.slice(0, -1).some(o => o.topic.id === 'llave'), 'con las llaves escondidas, pregunta por ellas');
  assert.ok(events.some(e => e.type === 'talk-open' && e.who === 'tuerca'));
  const loyal0 = cast.gang.loyalty.tuerca;
  // Elige "¿Cómo andás, Tuerca?" (si no está entre las primeras, "¿Te puedo decir amigo?").
  const all = T.topics('tuerca');
  assert.ok(all.includes('como') && all.includes('nabla') && all.includes('puerta'), all.join(' '));
  const id = T.menu.options.some(o => o.topic.id === 'como') ? 'como' : 'amigo';
  const text = T.menu.options[pick(T, id)].text;
  assert.ok(T.choose(pick(T, id)));
  assert.equal(T.active, false);
  assert.equal(an.talk.cat, 'agente', 'primero habla el agente');
  assert.ok(an.talk.rows[0].startsWith('AGENTE: '), an.talk.rows[0]);
  assert.equal(an.talk.audio.length, 0, 'sin voz (en el juego original el agente no habla)');
  assert.ok(an.talk.until - an.frame >= AGENT_LINE.base, 'se lee un rato');
  assert.deepEqual(T.log.at(-1), { who: 'agente', text });
  frames(m, 3);
  assert.ok(an.talkHold > an.frame, 'mientras charlan, los demás esperan');
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'tuerca', 600);
  assert.ok(r, 'contestó');
  assert.match(r.cat, id === 'como' ? /^tuerca_t_como_(miedo|bien|mal)$/ : /^tuerca_t_amigo_(si|duda)$/);
  assert.equal(an.talk.who, 'tuerca');
  assert.ok(an.talk.rows[0].startsWith(PREFIX.tuerca), 'con su nombre en el subtítulo');
  assert.ok(an.talk.samples && an.talk.samples.length > 1000, 'con su voz');
  assert.ok(cast.gang.loyalty.tuerca < loyal0, `lo trataron bien: más cerca del agente (${loyal0} -> ${cast.gang.loyalty.tuerca})`);
  // Terminó de contestar: el menú vuelve, con lo que todavía no se habló primero.
  assert.ok(waitMenu(m, T) >= 0 && T.active, 'el menú volvió');
  assert.equal(T.conv.turns, 1);
  assert.ok(!T.menu.options.slice(0, MAX_OPTIONS - 1).some(o => o.topic.id === id), 'lo ya hablado, al final (o afuera)');
  T.key('close');
  assert.equal(T.active, false);
  assert.equal(T.conv, null);
  const end = events.findLast(e => e.type === 'talk-end');
  assert.deepEqual([end.who, end.reason, end.turns], ['tuerca', 'cerró', 1]);
}));

test('Tuerca y las llaves: la de esta sala la señala (con la frase del mueble); si no, dice para qué lado queda', () => farReach(() => {
  const { m, an, cast, K, T, events } = talkGame({ tuerca: true });
  // Una llave verde en un mueble de esta sala.
  const info = an.roomInfo(cast.room), k = info.furniture.findIndex(f => f.cat && f.type !== 2);
  assert.ok(k >= 0, 'hay un mueble');
  const f = info.furniture[k];
  K.spots.set(cast.room.number, [{ color: 'verde', k }]);
  const r = talkAbout(m, T, events, 'tuerca', 'llave');
  assert.ok(/verde/i.test(r.text), `nombra el color: "${r.text}"`);
  assert.ok(cast.tuerca.pointAt && cast.tuerca.point > an.frame, 'señala el mueble');
  assert.deepEqual([cast.tuerca.pointAt.f.col, cast.tuerca.pointAt.f.row], [f.col, f.row]);
  assert.ok(cast.visit.hints >= 1, 'cuenta como pista');
  assert.ok(waitMenu(m, T) >= 0 && T.active);
  assert.ok(T.topics('tuerca').includes('gracias'), 'ahora se le puede agradecer');
  // Sin llave en esta sala: para qué lado queda la más cercana.
  K.spots.delete(cast.room.number);
  const r2 = talkAbout(m, T, events, 'tuerca', 'llave');
  assert.match(r2.cat, /^tuerca_dir_llave_(arriba|abajo|piso)_(izq|der|aca)$/);
  assert.equal(r2.cat, an.keysHint().cat, 'para el lado de la llave más cercana');
  // Y la puerta: si está en esta sala, la señala; si no, para qué lado queda.
  const r3 = talkAbout(m, T, events, 'tuerca', 'puerta');
  assert.equal(r3.cat, an.doorHere() ? 'tuerca_t_puerta_aca' : an.keysHint('puerta').cat);
}));

test('La pregunta de Tuerca: "H: CONTESTAR", el menú de respuestas y lo que pasa; si no se contesta, se ofende', () => farReach(() => {
  const { m, an, cast, T, events } = talkGame({ tuerca: true });
  assert.ok(until(m, () => T.candidate() === 'tuerca', 300) >= 0);
  silence(m, an, cast);
  assert.ok(T.askNow('tuerca'));
  const asked = untilEvent(m, events, e => e.type === 'talk-ask', 400);
  assert.ok(asked && asked.who === 'tuerca' && asked.id === 'amigos', 'preguntó');
  assert.ok(VOICE.categories.tuerca_q_amigos.some(e => e.text === asked.text));
  assert.equal(T.ask.state, 'asked');
  assert.ok(an.fx.emotes.some(e => e.text === '?'), 'un "?" arriba');
  m.runFrame();
  assert.ok(an.talkHold > an.frame, 'mientras espera la respuesta, los demás no hablan');
  // La tecla de hablar abre las respuestas (con la pregunta arriba, con su nombre).
  assert.ok(T.open());
  assert.equal(T.menu.kind, 'answers');
  assert.ok(T.menu.title[0].startsWith('TUERCA: '), T.menu.title[0]);
  assert.deepEqual(T.menu.options.map(o => o.text), QUESTIONS.tuerca.answers.map(([, t]) => t));
  // Cerrar el menú no la contesta: sigue en pie.
  T.key('close');
  assert.equal(T.ask.state, 'asked');
  T.open();
  const loyal0 = cast.gang.loyalty.tuerca;
  T.key(1);                                                // "¡Claro que sí!"
  const a = events.find(e => e.type === 'talk-answer');
  assert.deepEqual([a.who, a.answer], ['tuerca', 'si']);
  const r = untilEvent(m, events, e => e.type === 'talk-reply', 600);
  assert.equal(r.cat, 'tuerca_qr_amigos_si');
  assert.ok(cast.gang.loyalty.tuerca <= loyal0 - 0.079, `amigos: más cerca del agente (${loyal0} -> ${cast.gang.loyalty.tuerca})`);
  until(m, () => !T.ask && !T.turn, 600);
  assert.equal(T.ask, null);
  // Otra vez, sin contestar: se ofende cuando se termina el tiempo.
  silence(m, an, cast);
  events.length = 0;
  assert.ok(T.askNow('tuerca'));
  assert.ok(untilEvent(m, events, e => e.type === 'talk-ask', 400));
  const t0 = an.frame;
  const nada = untilEvent(m, events, e => e.type === 'talk-answer' && e.answer === 'nada', ASK.window + 400);
  assert.ok(nada, 'no contestó');
  assert.ok(an.frame - t0 >= ASK.window, `esperó ${an.frame - t0} cuadros (por lo menos ${ASK.window})`);
  const r2 = untilEvent(m, events, e => e.type === 'talk-reply', 400);
  assert.equal(r2.cat, 'tuerca_qr_amigos_nada');
}));

test('Nabla toma examen: la respuesta buena da una tregua; la mala lo enoja', () => farReach(() => {
  const { m, an, cast, T, events } = talkGame({ nabla: true });
  assert.ok(until(m, () => cast.nabla && !cast.nabla.arrive && !cast.nabla.beam && !cast.nabla.asleep, 900) >= 0, 'Nabla llegó');
  cast.truceUntil = an.frame + 5000;                       // (que no ataque mientras se prueba)
  assert.ok(until(m, () => T.candidate() === 'nabla', 300) >= 0);
  silence(m, an, cast);
  assert.ok(T.askNow('nabla', 0));                         // siete por ocho
  assert.ok(untilEvent(m, events, e => e.type === 'talk-ask' && e.who === 'nabla', 400), 'preguntó');
  assert.ok(VOICE.categories.nabla_q_cuenta_0.some(e => e.text === T.ask.text));
  T.open();
  assert.deepEqual(T.menu.options.map(o => o.text).sort(), [QUIZ[0].ok, ...QUIZ[0].bad].sort(), 'la buena y las dos malas');
  cast.truceUntil = an.frame + 200;                        // (la tregua de la prueba se termina enseguida)
  T.choose(pick(T, 'bien'));
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'nabla', 600);
  assert.equal(r.cat, 'nabla_qr_cuenta_bien');
  assert.ok(events.some(e => e.type === 'talk-truce'));
  assert.ok(cast.truceUntil >= an.frame + TRUCE - 60, 'tregua');
  assert.equal(T.mem.quizOk, 1);
  until(m, () => !T.ask && !T.turn, 600);
  // La mala: se enoja (y ataca).
  silence(m, an, cast);
  events.length = 0;
  assert.ok(T.askNow('nabla', 4));                         // nueve por nueve
  assert.ok(untilEvent(m, events, e => e.type === 'talk-ask' && e.who === 'nabla', 400), 'preguntó otra');
  assert.equal(T.ask.quiz, 4);
  T.open();
  T.choose(pick(T, 'mal'));
  const r2 = untilEvent(m, events, e => e.type === 'talk-reply' && e.cat === 'nabla_qr_cuenta_mal', 600);
  assert.ok(r2, 'error');
  assert.ok(cast.nabla.angryUntil > an.frame, 'enojado');
  assert.equal(T.mem.quizOk, 1);
}));

test('Pico: con una galletita promete no avisar, y cuando ve al agente se hace el distraído en vez de delatarlo', () => farReach(() => {
  // (mientras el agente entra a la sala, Pico no lo delata: lo que se prueba es la promesa de la charla)
  const { m, an, cast, crew, T, events } = talkGame({ pico: true, before: ({ crew: c }) => { c.mem.quietUntil = 1e9; } });
  const P = crew.pico;
  assert.ok(P, 'Pico está');
  P.snitched = true;
  crew.mem.quietUntil = 0;
  // Leal: sin galletita, no promete nada.
  const r0 = talkAbout(m, T, events, 'pico', 'shh');
  assert.equal(r0.cat, 'pico_t_shh_leal');
  assert.ok(!events.some(e => e.type === 'talk-promise'));
  const r = talkAbout(m, T, events, 'pico', 'galleta');
  assert.equal(r.cat, 'pico_t_galleta');
  assert.ok(T.mem.bribed.has('pico'));
  assert.ok(waitMenu(m, T) >= 0 && T.active, 'sigue la charla');
  const n = events.length;
  T.choose(pick(T, 'shh'));
  const r2 = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'pico' && events.indexOf(e) >= n, 600);
  assert.equal(r2.cat, 'pico_t_shh_duda', 'leal, pero con la galletita, un rato');
  const p = events.find(e => e.type === 'talk-promise');
  assert.ok(p && p.who === 'pico' && p.frames === 1800);
  assert.ok(crew.mem.quietUntil > an.frame + 1500);
  waitMenu(m, T);
  if (T.active) T.key('close');
  // Lo ve en su plataforma: "¡Pico no vio nada!".
  let sp = null, ax = null;
  for (const s of cast.crew.perches()) {
    if (!s.f) continue;
    const seg = cast.kit.segAt(s.x, s.floor);
    ax = seg && [s.x + 50, s.x - 50, s.x + 35, s.x - 35].find(v => v >= seg.x0 + 4 && v <= seg.x1 - 4);
    if (ax !== undefined && ax !== null) { sp = s; break; }
  }
  assert.ok(sp, 'un mueble para posarse');
  Object.assign(P, { x: sp.x, y: sp.y, perch: sp, mode: 'perch', fly: null, hunger: 0, sleepy: 0, snitched: false, bathedAt: 1e9 });
  events.length = 0;
  placeAgent(m, ax, Math.round((sp.floor + 1) / 8));
  const prom = untilEvent(m, events, e => e.type === 'crew-promise' || e.type === 'crew-saw', 200);
  assert.ok(prom, 'lo vio');
  assert.equal(prom.type, 'crew-promise', 'cumple la promesa');
  assert.ok(!events.some(e => e.type === 'crew-saw'), 'no lo delata');
}));

test('Delante del jefe, el que ya no es leal no puede charlar ("¡Shh! ¡Nos miran!") y la charla se corta', () => farReach(() => {
  const { m, an, cast, crew, T, events } = talkGame({ pico: true, before: ({ crew: c }) => { c.mem.quietUntil = 1e9; } });
  crew.pico.snitched = true;
  crew.mem.quietUntil = 0;
  cast.gang.loyalty.pico = 0.45;                           // duda
  cast.kit.watched = who => (who === 'pico' ? 'nabla' : null);
  assert.ok(until(m, () => T.candidate() === 'pico', 400) >= 0);
  until(m, () => !an.busy(), 600);
  T.open();
  T.choose(pick(T, 'lindo'));
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'pico', 600);
  assert.equal(r.cat, 'pico_t_vigilado');
  const end = untilEvent(m, events, e => e.type === 'talk-end', 400);
  assert.ok(end && end.reason === 'fin', 'se terminó la charla');
  assert.equal(T.active, false);
}));

test('Los de la barra: sus temas, las llaves y "Chau"; lo que contestan es de cada uno', () => farReach(() => {
  const { m, an, T, events } = talkGame({ barra: ['tornillo'] });
  assert.ok(until(m, () => T.candidate() === 'tornillo', 900) >= 0, 'Tornillo está para charlar');
  until(m, () => !an.busy(), 600);
  T.open();
  const ids = T.menu.options.map(o => o.topic.id);
  assert.deepEqual(ids.slice(0, 4), ['llave', ...BARRA_TALK.tornillo.map(([id]) => id)], 'primero lo suyo');
  assert.ok(['salir', 'donde', 'historia'].every(id => ids.includes(id)), 'y lo que se le pregunta a todos');
  assert.equal(ids.at(-1), 'chau');
  assert.equal(T.menu.options.at(-1).text, 'Chau, Tornillo.');
  T.choose(pick(T, 'chiste'));
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'tornillo', 600);
  assert.equal(r.cat, 'tornillo_t_chiste');
  assert.ok(an.talk.rows[0].startsWith(PREFIX.tornillo));
  // "Chau": se despide y se termina.
  assert.ok(waitMenu(m, T) >= 0 && T.active);
  T.choose(pick(T, 'chau'));
  const bye = untilEvent(m, events, e => e.type === 'talk-reply' && e.cat === 'tornillo_t_chau', 600);
  assert.ok(bye, 'se despidió');
  const end = untilEvent(m, events, e => e.type === 'talk-end', 400);
  assert.deepEqual([end.reason, end.turns], ['fin', 2]);
}));

test('El menú: arriba y abajo dan la vuelta, los números eligen, el joystick sólo al apretar y el clic elige o cierra', () => farReach(() => {
  const { m, an, T, events } = talkGame({ tuerca: true });
  assert.ok(until(m, () => T.candidate() === 'tuerca', 300) >= 0);
  T.open();
  const n = T.menu.options.length;
  T.key('up');
  assert.equal(T.menu.sel, n - 1, 'de la primera, arriba: la última');
  T.key('down');
  assert.equal(T.menu.sel, 0);
  assert.equal(T.key('x'), false, 'lo que no es del menú no hace nada');
  // El joystick: el primer cuadro sólo mira cómo está; después, al apretar (mantenido no repite).
  T.joy(JOY.DOWN);
  assert.equal(T.menu.sel, 0, 'ya estaba apretado al abrir');
  T.joy(0); T.joy(JOY.DOWN);
  assert.equal(T.menu.sel, 1);
  T.joy(JOY.DOWN);
  assert.equal(T.menu.sel, 1, 'mantenido no repite');
  T.joy(0); T.joy(JOY.UP);
  assert.equal(T.menu.sel, 0);
  // El dibujo: la caja azul de borde celeste; la opción elegida, en video inverso.
  const src = Uint8Array.from(m.frontFrame);
  const img = T.frame(src);
  assert.deepEqual(src, Uint8Array.from(m.frontFrame), 'sobre una copia');
  const b = T.menu.box;
  assert.ok(b && b.rows.length === n);
  assert.equal(img[b.y0 * W + b.x0], MENU.ink, 'el borde');
  assert.equal(img[(b.y0 + 2) * W + b.x0 + 2], MENU.bg, 'el fondo');
  assert.equal(img[(b.rows[0] - 2) * W + b.x0 + 4], MENU.ink, 'la elegida, pintada');
  assert.equal(img[(b.rows[1] - 2) * W + b.x0 + 4], MENU.bg, 'las otras, no');
  // Un clic afuera cierra; en una opción, la elige ("Chau").
  assert.ok(T.click(b.x1 + 5, b.y1 + 5));
  assert.equal(T.active, false);
  assert.ok(events.some(e => e.type === 'talk-end' && e.reason === 'cerró'));
  until(m, () => T.candidate() === 'tuerca', 300);
  T.open();
  T.frame(m.frontFrame);
  const b2 = T.menu.box;
  T.click(b2.x0 + 30, b2.rows[n - 1] + 3);
  const said = events.findLast(e => e.type === 'talk-say');
  assert.equal(said.topic, 'chau');
  // Con un número, directo.
  until(m, () => !T.conv, 900);
  until(m, () => T.candidate() === 'tuerca', 300);
  T.open();
  assert.ok(T.key(2));
  assert.equal(T.menu, null);
  assert.ok(an.talk && an.talk.cat === 'agente');
  // Apretar la tecla de hablar mientras alguien habla saltea la frase.
  assert.ok(T.open());
  assert.equal(an.talk, null, 'salteó lo que decía el agente');
}));

test('Si el agente se va de la sala con el menú abierto, la charla se termina; una partida nueva olvida todo', () => farReach(() => {
  const { m, cast, T } = talkGame({ tuerca: true });
  assert.ok(until(m, () => T.candidate() === 'tuerca', 300) >= 0);
  T.mem.quizOk = 2;
  T.mem.bribed.add('pico');
  T.open();
  assert.ok(T.active && T.conv);
  const room = cast.room;
  m.joy2 = JOY.LEFT;
  until(m, () => cast.room !== room, 900);
  m.joy2 = 0;
  assert.notEqual(cast.room, room, 'salió');
  assert.equal(T.active, false);
  assert.equal(T.menu, null);
  assert.equal(T.conv, null);
  assert.equal(T.mem.quizOk, 2, 'lo que pasó en la partida no se olvida al cambiar de sala');
  m.cpu.pc = 0x38D2;                                       // la inicialización del juego
  frames(m, 2);
  assert.equal(T.mem.quizOk, 0);
  assert.equal(T.mem.bribed.size, 0);
}));

// ======================= cómo salir, dónde está, liberado, iniciativa, historia =======================
const catsOf = r => r.lines.map(l => l.cat);

test('"¿Cómo salgo?" y "¿Dónde está...?": el leal se niega, el que duda contesta vago, el que ya no es leal ayuda; Nabla nunca', () => {
  const { T, cast } = talkGame({ tuerca: true });
  const g = cast.gang;
  g.loyalty.tuerca = 0.8;
  assert.deepEqual(catsOf(T.exitReply('tuerca')), ['tuerca_t_salir_no']);
  assert.deepEqual(catsOf(T.whereReply('tuerca', 'pieza')), ['tuerca_t_donde_no']);
  g.loyalty.tuerca = 0.4;
  assert.deepEqual(catsOf(T.exitReply('tuerca')), ['tuerca_t_salir_duda']);
  assert.deepEqual(catsOf(T.whereReply('tuerca', 'terminal')), ['tuerca_t_donde_duda']);
  g.loyalty.tuerca = 0.1;
  const out = catsOf(T.exitReply('tuerca'));
  assert.ok(out.length >= 2 && out.every(c => c.startsWith('tuerca_salir_')), `ayuda a salir: ${out}`);
  assert.ok(out.some(c => c.startsWith('tuerca_salir_falta_')), 'dice cuánto falta');
  const where = catsOf(T.whereReply('tuerca', 'terminal'));
  assert.ok(where[0] === 'tuerca_donde_terminal' || where[0] === 'tuerca_donde_nada', `dónde: ${where}`);
  if (where[0] === 'tuerca_donde_terminal') assert.ok(where.length >= 2 && where.slice(1).every(c => c.startsWith('tuerca_dir_')), 'y para qué lado');
  assert.deepEqual(catsOf(T.whereReply('tuerca', 'elvin')), ['tuerca_donde_elvin']);
  // Nabla no ayuda nunca; Centinela, sólo liberado.
  assert.deepEqual(catsOf(T.exitReply('nabla')), ['nabla_t_salir']);
  assert.deepEqual(catsOf(T.whereReply('nabla', 'pieza')), ['nabla_t_donde']);
  assert.deepEqual(catsOf(T.exitReply('centinela')), ['centinela_t_salir']);
  free(g, 'centinela');
  const c = catsOf(T.exitReply('centinela'));
  assert.ok(c.length >= 2 && c.every(x => /^(libre_)?centinela_salir_/.test(x)), `Centinela liberado ayuda: ${c}`);
});

test('El menú "¿Dónde está...?": sólo lo que tiene sentido, "Nada, olvidate" vuelve, y elegir pregunta', () => farReach(() => {
  const { m, T, cast, events } = talkGame({ tuerca: true });
  cast.gang.loyalty.tuerca = 0.1;
  assert.ok(until(m, () => T.candidate() === 'tuerca', 400) >= 0);
  assert.ok(T.open());
  assert.ok(T.choose(pick(T, 'donde')));
  assert.equal(T.menu.kind, 'donde');
  const ids = T.menu.options.map(o => o.id);
  assert.equal(ids.at(-1), 'volver');
  assert.deepEqual(ids.slice(0, -1), T.dondeOptions());
  assert.ok(ids.includes('pieza') && ids.includes('elvin'));
  assert.ok(T.menu.options.every(o => fits(o.text, 1, 34)), 'cada opción entra en el menú');
  assert.ok(T.choose(ids.length - 1));
  assert.equal(T.menu.kind, 'topics', 'volvió al primer menú');
  assert.ok(T.choose(pick(T, 'donde')));
  const n = events.length;
  assert.ok(T.choose(T.menu.options.findIndex(o => o.id === 'elvin')));
  const r = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'tuerca' && events.indexOf(e) >= n, 600);
  assert.ok(r && r.cat === 'tuerca_donde_elvin', 'contestó dónde está Elvin');
  assert.ok(events.some(e => e.type === 'talk-help' && e.what === 'elvin'));
}));

test('Centinela liberado: ya no amenaza, cambia sus frases por las de liberado y ofrece ayuda en vez de "rendite"', () => {
  const { an, T, cast } = talkGame({ centinela: true });
  const before = T.topics('centinela');
  assert.ok(!before.includes('ayuda'));
  assert.equal(an.freeCat('vigilar'), 'vigilar');
  free(cast.gang, 'centinela');
  assert.ok(an.freed());
  assert.equal(an.freeCat('vigilar'), 'libre_vigilar');
  assert.equal(an.freeCat('ordena_disparar'), null, 'no da órdenes de disparar');
  assert.equal(an.freeCat('no_saldras'), null);
  const after = T.topics('centinela');
  assert.ok(after.includes('ayuda') && after.includes('salir') && after.includes('donde'), `temas: ${after}`);
  assert.ok(!after.includes('rendite'));
  assert.ok(T.helpful('centinela'));
  assert.equal(T.helpful('nabla'), false);
  for (const [cat, list] of Object.entries(VOICE.categories)) if (cat.startsWith('libre_')) assert.ok(list.length >= 2, `${cat} tiene versiones`);
});

test('La iniciativa: Tuerca se acerca a mostrarle un mueble, lo comenta y después vuelve a lo suyo', () => farReach(() => {
  const { m, T, cast, events } = talkGame({ tuerca: true });
  assert.ok(until(m, () => T.startInit('tuerca', 'muestra'), 300) >= 0, 'pudo salir a mostrar algo');
  const start = events.findLast(e => e.type === 'talk-init');
  assert.equal(start.who, 'tuerca');
  assert.equal(start.kind, 'muestra');
  assert.ok(start.obj, 'eligió un mueble');
  const n = events.indexOf(start);
  const said = untilEvent(m, events, e => e.type === 'talk-reply' && e.who === 'tuerca' && events.indexOf(e) > n, 1500);
  assert.ok(said, 'dijo algo del mueble');
  const end = untilEvent(m, events, e => e.type === 'talk-init-end' && e.who === 'tuerca', 1500);
  assert.ok(end, 'terminó');
  assert.equal(T.init, null);
  assert.ok(!cast.tuerca.mission, 'volvió a lo suyo');
}));

test('"¿Por qué estás acá?": cada vez cuenta un poco más, y después se puede preguntar por la noche del rayo', () => farReach(() => {
  const { m, T, events } = talkGame({ tuerca: true });
  const got = [];
  for (let i = 0; i <= STORY_LEVELS; i++) got.push(talkAbout(m, T, events, 'tuerca', 'historia').cat);
  assert.deepEqual(got, ['tuerca_historia_1', 'tuerca_historia_2', 'tuerca_historia_3', 'tuerca_historia_fin']);
  assert.ok(T.mem.clues.has('rayo'), 'nombró la noche del rayo');
  assert.ok(T.topics('tuerca').includes('rayo'));
  assert.equal(talkAbout(m, T, events, 'tuerca', 'rayo').cat, 'tuerca_t_rayo');
  assert.deepEqual([...T.mem.rayo], ['tuerca']);
}));

test('Con cuatro versiones de la noche del rayo, Nabla suelta su secreto (una vez, en tres partes)', () => farReach(() => {
  const { m, T, events } = talkGame({ nabla: true });
  T.mem.rayo.add('tuerca');
  assert.ok(!T.topics('nabla').includes('secreto'), 'con una sola versión, todavía no');
  for (const w of ['pico', 'chaveta', 'bulon']) T.mem.rayo.add(w);
  assert.ok(T.mem.rayo.size >= SECRET_AFTER);
  assert.ok(T.topics('nabla').includes('secreto'));
  talkAbout(m, T, events, 'nabla', 'secreto');
  assert.ok(events.some(e => e.type === 'talk-secret'));
  assert.ok(until(m, () => events.filter(e => e.type === 'talk-reply' && e.cat.startsWith('nabla_t_secreto_')).length >= 3, 1500) >= 0, 'lo cuenta en tres partes');
  assert.ok(!T.topics('nabla').includes('secreto'), 'una sola vez');
}));
