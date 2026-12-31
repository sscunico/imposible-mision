// La mente de los tres personajes (src/game/mind.js): memoria del agente, mirada, lo que ven (robots y muebles), y que
// sigan vivos mientras el agente revisa un mueble. También los ruiditos (ZzFX) y las voces con lo que sienten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion, rng } from '../src/game/expansion.js';
import { installAndroid, HOOKS, wrap, canShow, composeFrame } from '../src/game/android.js';
import { voiceFor } from '../src/game/android-mood.js';
import { installCast, PREFIX, PROGRAMS, PROGRAM_TABLE } from '../src/game/cast.js';
import {
  createMemory, remember, meet, recall, tell, knows, createGaze, stepGaze, lookAt, BLINK_EVERY, dominantColor, genderOf,
} from '../src/game/mind.js';
import { zzfxSamples } from '../src/audio/zzfx.js';
import { makeSfx, SFX, SFX_RATE } from '../src/game/robot-sfx.js';
import { PAL } from '../src/graphics/vic2.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };
import { opusReady } from '../src/audio/opus.js';

await opusReady;                  // las voces están en Opus: el decodificador (WebAssembly) se prepara una vez

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const W = PAL.VISIBLE_W;

// La misma partida de tests/cast.test.mjs: una sala nueva a la derecha del ascensor del arranque.
function castGame({ tuerca = true, nabla = true, centinela = true, robots = 2, presented = true } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const events = [];
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent: e => events.push(e) });
  const cast = installCast(m, an, { onEvent: e => events.push(e) });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0' && r.room.robots.length === robots);
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const number = st.rooms[ni].number;
  cast.hosts.tuerca.delete(number); cast.hosts.nabla.delete(number);
  if (tuerca) cast.hosts.tuerca.add(number);
  if (nabla) cast.hosts.nabla.add(number);
  if (!centinela) an.hosts.delete(number); else an.hosts.add(number);       // (Centinela, en pocas salas al azar)
  // Las primeras palabras de la partida (Centinela se presenta antes que nadie) se prueban aparte: acá ya se presentó y,
  // si la prueba lo saca de la sala, no aparece igual en la primera.
  an.mem.introduced = presented;
  an.firstRoomHost = centinela;
  return { m, st, an, cast, room: st.rooms[ni], events, ram: m.bus.ram };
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
// Hasta que `who` diga algo de la categoría (o de alguna de las categorías) pedidas.
function untilCat(m, an, cats, max = 1500) {
  for (let k = 0; k < max; k++) {
    m.runFrame();
    const t = an.talk;
    if (t && !t.sfx && cats.some(c => (t.cat || '').startsWith(c) || String(t.id).startsWith(c))) return t;
  }
  return null;
}

test('Memoria: al empezar no lo conoce; en otra sala lo reconoce y se acuerda de lo que le vio hacer (una vez cada cosa)', () => {
  const mem = createMemory();
  assert.equal(knows(mem, 'nabla'), false, 'nadie lo conoce al empezar');
  const a = meet(mem, 'nabla', 5, 100);
  assert.ok(a.first && a.meetings === 1, 'la primera vez es un desconocido');
  assert.ok(!meet(mem, 'nabla', 5, 200).again, 'en la misma sala no es otro encuentro');
  const b = meet(mem, 'nabla', 9, 900);
  assert.ok(!b.first && b.again && b.meetings === 2, 'en otra sala lo reconoce');
  // Lo que hizo, con quién lo vio: se acuerda de lo más memorable primero, y de cada cosa una sola vez.
  remember(mem, 'revisa', { room: 5, frame: 110, obj: 'heladera', key: 1 }, ['nabla', 'camara']);
  remember(mem, 'nada', { room: 5, frame: 150, obj: 'heladera', key: 1 }, ['nabla', 'camara']);
  remember(mem, 'muere', { room: 5, frame: 300, why: 1 }, ['nabla', 'camara']);
  remember(mem, 'pieza', { room: 7, frame: 400, obj: 'cama', key: 2 }, ['camara']);
  assert.equal(mem.deeds.filter(d => d.key === 1).length, 1, '"no había nada" reemplaza al "lo revisó"');
  assert.equal(recall(mem, 'nabla').kind, 'muere', 'primero la muerte');
  assert.equal(recall(mem, 'nabla').kind, 'nada');
  assert.equal(recall(mem, 'nabla'), null, 'la pieza de la sala 7 no la vio');
  // Centinela lo ve todo por las cámaras: lo de antes de conocerlo (la anagnórisis: "así que vos sos el que...").
  const cam = recall(mem, 'centinela', { onlyCamera: true, kinds: ['pieza'] });
  assert.equal(cam.obj, 'cama');
  // Lo que el jefe registró, los otros lo saben sin haberlo visto.
  assert.equal(tell(mem, 'centinela', 'tuerca'), false, 'el jefe todavía no lo conoce');
  meet(mem, 'centinela', 7, 500);
  assert.ok(tell(mem, 'centinela', 'tuerca'));
  const c = meet(mem, 'tuerca', 7, 520);
  assert.ok(c.first && c.heard, 'Tuerca lo ve por primera vez, pero ya le pasaron la cara');
});

test('Mirada: los ojos saltan de una cosa a otra y se quedan un rato; parpadean como la gente (más hablando, menos concentrados)', () => {
  const rate = mode => {
    const g = createGaze(rng(7), 0);
    let blinks = 0, was = 0;
    for (let f = 0; f < 3000 * 4; f++) {
      stepGaze(g, f, [{ key: 'a', dir: [0.2, 0], w: 1 }], mode);
      if (g.closure >= 0.5 && was < 0.5) blinks++;
      was = g.closure;
    }
    return blinks / 4;                                           // por minuto (3000 cuadros)
  };
  const idle = rate('idle'), talk = rate('talk'), focus = rate('focus');
  assert.ok(idle >= 11 && idle <= 24, `en reposo unas 17 por minuto (${idle})`);
  assert.ok(talk > idle && talk <= 35, `hablando, más (${talk})`);
  assert.ok(focus <= 8, `concentrado, pocas (${focus})`);
  assert.equal(Math.round(3000 / BLINK_EVERY.idle), 17);
  // Un salto grande de la mirada: llega en pocos cuadros (sacada) y casi siempre parpadea.
  let fast = 0, blinked = 0;
  for (let s = 1; s <= 40; s++) {
    const g = createGaze(rng(s), 0);
    for (let f = 0; f < 25; f++) stepGaze(g, f, [{ key: 'izq', dir: [-1, 0], w: 1 }], 'listen');
    const before = g.blinks;
    lookAt(g, 25, 'der', [1, 0], 100);
    let f = 25, closed = false;
    for (; f < 29; f++) { stepGaze(g, f, [{ key: 'der', dir: [1, 0], w: 1 }], 'listen'); closed = closed || g.closure > 0; }
    if (g.x > 0.8) fast++;
    if (g.blinks > before && closed) blinked++;
  }
  assert.ok(fast >= 38, `sacada: en 4 cuadros llega (${fast}/40)`);
  assert.ok(blinked >= 28, `con un parpadeo (${blinked}/40)`);
  // Sostiene la mirada: escuchando, entre 60 y 160 cuadros en cada cosa.
  const g = createGaze(rng(3), 0), holds = [];
  let last = null, since = 0;
  for (let f = 0; f < 5000; f++) {
    stepGaze(g, f, [{ key: 'a', dir: [-1, 0], w: 1 }, { key: 'b', dir: [1, 0], w: 1 }], 'listen');
    if (g.key !== last) { if (last !== null) holds.push(f - since); last = g.key; since = f; }
  }
  assert.ok(holds.length >= 10 && holds.every(h => h >= 60), `fijaciones largas (${Math.min(...holds)} a ${Math.max(...holds)})`);
});

test('Centinela no reconoce al agente al empezar: lo escanea y se presenta; en otra sala lo piensa ("...") y lo reconoce ("!")', () => {
  const { m, an, cast } = castGame({ tuerca: false, nabla: false, presented: false });
  assert.equal(knows(an.mind, 'centinela'), false);
  // Las presentaciones son de alguien que no lo conoce.
  for (const s of VOICE.dialogues.presentacion) assert.ok(s.some(l => /registr|identific|escane|¿quién|visitante|forma de vida/i.test(l.text)), s[0].text);
  enter(m, cast);
  const t = untilCat(m, an, ['d-presentacion'], 600);
  assert.ok(t, 'se presenta');
  assert.ok(an.fx.emotes.some(e => e.text === '?') || an.active.scanUntil > an.frame, 'lo escanea ("?" y la pupila que barre el visor)');
  assert.ok(knows(an.mind, 'centinela') && knows(an.mind, 'centinela'));
  assert.ok(an.mind.who.nabla.heard && an.mind.who.tuerca.heard, 'les pasa la cara a los otros dos');
  // Otra sala (para la memoria): la primera vez que lo vuelve a ver, lo piensa y lo reconoce.
  let k = 0; while ((an.talk || an.script) && k++ < 2000) m.runFrame();
  an.mind.who.centinela.lastRoom = -1;
  an.active.greeted = false;
  an.queue = [];
  const said = untilCat(m, an, ['reconoce'], 400);
  assert.ok(said, 'lo reconoce');
  assert.ok(VOICE.categories.reconoce.some(e => e.text === said.text));
  assert.ok(said.audio.length > VOICE.clips[VOICE.categories.reconoce.find(e => e.text === said.text).clip].samples * 0.8, 'con la campanita de la idea antes');
});

test('El visor de Centinela tiene pupila: mira primero con los ojos y después gira la cabeza (parpadeando)', () => {
  // El dibujo: la pupila (c) en el visor, el visor entrecerrado y bien abierto.
  const row = o => composeFrame(o)[4];
  assert.equal(row({ face: 'front', eye: -1 })[4], 'c', 'mira a la izquierda');
  assert.equal(row({ face: 'front', eye: 1 })[8], 'c', 'mira a la derecha');
  assert.ok(row({ face: 'front', lid: 'squint' }).split('b').length < row({ face: 'front' }).split('b').length, 'entrecerrado');
  assert.ok(composeFrame({ face: 'front', eye: 0, lid: 'wide' })[3].includes('b'), 'bien abierto: el ojo más alto');
  const { m, an, cast } = castGame({ tuerca: false, nabla: false });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 200);
  const a = an.active;
  an.forced = { mood: 'neutral', until: an.frame + 1e6, glitch: false };      // tranquilo: sin saltitos ni rabietas
  Object.assign(a, { hop: null, nextHop: Infinity, tantrum: null, nextTantrum: Infinity });
  // Quieto en su celda, con el agente a la derecha; después el agente pasa a la izquierda: primero salta la pupila y
  // unos cuadros después gira la cabeza.
  const pin = s => {
    a.path = []; a.decided = an.frame; a.vx = a.vy = 0;
    a.x = 8 * (a.cell % 40) + 24; a.y = 8 * Math.floor(a.cell / 40) + 52;
    placeAgent(m, (a.x - 12) + s * 90, Math.floor(a.cell / 40) + 3);
  };
  for (let k = 0; k < 40; k++) { pin(1); m.runFrame(); }
  assert.equal(a.pose.face, 'right', 'mira al agente, a la derecha');
  let eyeAt = -1, faceAt = -1;
  for (let k = 0; k < 60 && faceAt < 0; k++) {
    pin(-1); m.runFrame();
    if (eyeAt < 0 && a.pose.eye !== null && a.pose.eye < 0) eyeAt = k;
    if (a.pose.face === 'left') faceAt = k;
  }
  assert.ok(eyeAt >= 0 && faceAt > eyeAt, `los ojos llevan a la cabeza (pupila ${eyeAt}, cabeza ${faceAt})`);
});

test('Objetos: saben qué es cada mueble, de qué color es (el de su dibujo) y para qué sirve, cada uno a su manera', () => {
  const { m, an, cast } = castGame({ tuerca: false, nabla: false, centinela: false });
  enter(m, cast);
  frames(m, 5);
  const furniture = an.roomInfo(cast.room).furniture.filter(f => an.objectFacts(f));
  assert.ok(furniture.length >= 3, 'muebles con nombre');
  for (const f of furniture) {
    const o = an.objectFacts(f);
    assert.equal(o.color, dominantColor(m.vic.frame, f, m.vic.regs[0x21] & 15, W), 'el color que más tiene');
    assert.notEqual(o.color, m.vic.regs[0x21] & 15, 'no el fondo');
    assert.equal(o.gender, genderOf(o.name));
    const color = VOICE.objectInfo.colors[o.color][o.gender];
    // Tuerca: qué es y de qué color; después para qué sirve.
    const [t1, t2] = an.describe('tuerca', f);
    assert.ok(t1.text.includes(o.name) && t1.text.includes(color), t1.text);
    assert.equal(t2.text, o.use.tuerca.text);
    // Nabla, como un escáner: "Objeto: heladera. Color: blanco." y "Función: enfriar."
    const [n1, n2] = an.describe('nabla', f);
    assert.ok(n1.text.includes(VOICE.objectBareNames[o.key]) && n1.text.includes('Color: ' + VOICE.objectInfo.colors[o.color].m), n1.text);
    assert.ok(n2.text.startsWith('Función:'), n2.text);
    // Centinela (que ya lo nombró): el color y para qué sirve, juntos.
    const [c1] = an.describe('centinela', f, { name: false });
    assert.ok(c1.text.includes(color) && c1.text.includes(o.use.centinela.text), c1.text);
    for (const [who, u] of [['tuerca', t1], ['tuerca', t2], ['nabla', n1], ['nabla', n2], ['centinela', c1]]) {
      assert.ok(wrap(PREFIX[who] + u.text).length <= 2 && canShow(u.text), u.text);
      assert.ok(u.samples.length > 0);
    }
  }
  // Todas las frases (los 19 muebles, los 16 colores) tienen su grabación.
  for (const [k, by] of Object.entries(VOICE.objectInfo.uses)) for (const who of ['centinela', 'tuerca', 'nabla']) assert.ok(VOICE.clips[by[who].clip], k + who);
  for (const who of ['centinela', 'tuerca', 'nabla']) assert.equal(VOICE.objectInfo.colorLines[who].length, 16);
});

test('Distinguen al agente de los robots: el humano es el intruso; cada robot tiene su programa (y cambia si Nabla lo reprograma)', () => {
  const { m, an, cast, ram } = castGame({ tuerca: true, nabla: true });
  enter(m, cast);
  frames(m, 40);
  const ents = cast.entities();
  assert.equal(ents.filter(e => e.kind === 'humano').length, 1, 'un humano');
  const robots = ents.filter(e => e.kind === 'robot');
  assert.ok(robots.length >= 1 && robots.every(r => ['caza', 'dispara', 'patrulla', 'vigila', 'otro'].includes(r.program)), JSON.stringify(robots));
  assert.ok(ents.some(e => e.kind === 'tuerca') && ents.some(e => e.kind === 'nabla'));
  // Lo que dice Tuerca de cada clase de robot.
  for (const k of ['caza', 'dispara', 'patrulla', 'vigila']) assert.ok(VOICE.categories['tuerca_robot_' + k].length >= 1, k);
  // Nabla le pone un programa de cazar: ahora es de los que cazan.
  const r = cast.robots()[0];
  const N = cast.nabla;
  N.nextAttack = Infinity; N.x = r.x + 30; N.y = r.y;
  cast.reprogram(r.sprite, 'cazar');
  let k = 0; while (!cast.robots().find(x => x.sprite === r.sprite && x.kind === 'caza') && k++ < 900) m.runFrame();
  assert.equal(cast.robots().find(x => x.sprite === r.sprite).kind, 'caza');
  assert.ok(PROGRAMS.cazar.map(i => ram[PROGRAM_TABLE + i]).includes(cast.programs.get(r.X)), 'un programa de cazar');
  // Nabla escanea: la mira roja para el humano.
  k = 0; while (N.beam && k++ < 200) m.runFrame();
  N.scan = null;
  assert.ok(cast.scan('agent'));
  frames(m, 2);
  let red = 0;
  for (let y = 0; y < 200; y++) for (let x = 0; x < 320; x++) if (m.frontFrame[(y + 35) * W + x + 32] === 2) red++;
  assert.ok(red >= 8, 'la mira del escaneo');
});

test('Mientras el agente revisa un mueble el juego sigue moviendo a los robots, y los tres personajes siguen vivos', () => {
  const { m, an, cast } = castGame();
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 120);
  const ag = an.agentState();
  const f = an.roomInfo(cast.room).furniture.find(x => x.floor === ag.row && x.cat && x.type !== 2);
  assert.ok(f, 'un mueble en el piso del agente');
  const target = 8 * f.col + 4 * f.w;
  for (let t = 0; t < 400 && Math.abs(an.agentState().x - target) >= 3; t++) { m.joy2 = an.agentState().x < target ? JOY.RIGHT : JOY.LEFT; m.runFrame(); }
  m.joy2 = 0; frames(m, 5);
  let loops = 0;
  m.addHook(HOOKS.roomLoop, () => { loops++; });
  const searches = [];
  m.addHook(HOOKS.search, () => searches.push(an.frame));
  m.joy2 = JOY.UP;
  frames(m, 20);
  assert.ok(searches.length, 'empezó a revisar');
  const f0 = an.frame, l0 = loops;
  const pos = () => [an.active && an.active.x, an.active && an.active.y, cast.nabla && cast.nabla.gaze.x, cast.tuerca && cast.tuerca.x,
    cast.tuerca && cast.tuerca.gaze.x, ...[4, 5].map(s => m.vic.regs[2 * s])].join(',');
  const seen = new Set();
  for (let k = 0; k < 150; k++) { m.runFrame(); seen.add(pos()); }
  m.joy2 = 0;
  assert.equal(loops - l0, 0, 'el bucle de la sala no corre mientras revisa');
  assert.ok(an.frame - f0 >= 145, `pero ellos sí (${an.frame - f0} cuadros)`);
  assert.ok(seen.size > 20, `se mueven y miran (${seen.size} posiciones distintas)`);
  assert.ok(an.mind.deeds.some(d => ['revisa', 'nada', 'pieza', 'clave'].includes(d.kind) && d.obj === f.cat.slice(7)
    && d.by.has('camara')), 'y lo anotan en su memoria');
});

test('Tuerca: la primera vez, la doble toma ("!" y ojos grandes) y "¿Un humano?"; después lo reconoce o se acuerda de algo', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  enter(m, cast);
  const T = cast.tuerca;
  let k = 0; while (!T.take && k++ < 400) m.runFrame();
  assert.ok(T.take, 'la doble toma');
  let wide = false, bang = false;
  for (k = 0; k < 80; k++) { m.runFrame(); wide = wide || T.wide > 0; bang = bang || an.fx.emotes.some(e => e.text === '!'); }
  assert.ok(wide && bang, 'ojos grandes y "!"');
  const t = untilCat(m, an, ['tuerca_desconocido'], 600);
  assert.ok(t, '"¿Un humano?"');
  // Otra visita: ya lo conoce.
  cast.mem.presented = cast.mem.met = true;
  an.mind.who.tuerca.lastRoom = -1;
  cast.visit.tuercaSaw = false;
  cast.pending = [];
  // (si la presentación de Tuerca ya empezó, primero la termina: tres frases)
  const again = untilCat(m, an, ['tuerca_reconoce', 'tuerca_recuerdo', 'tuerca_recuerda'], 1000);
  assert.ok(again, 'lo reconoce');
});

test('Nabla: la primera vez lo escanea y no lo tiene registrado (o el jefe ya se lo describió); después lo reconoce', () => {
  const { m, an, cast } = castGame({ tuerca: false, centinela: false });
  enter(m, cast);
  const N = cast.nabla;
  N.nextAttack = N.nextReprogram = Infinity;
  let scanned = false, k = 0;
  for (; k < 200 && !scanned; k++) { m.runFrame(); scanned = !!(N.scan && N.scan.kind === 'agent'); }
  assert.ok(scanned, 'lo escanea');
  const t = untilCat(m, an, ['nabla_desconocido'], 400);
  assert.ok(t, '"Humano. No registrado."');
  const clip = VOICE.clips[VOICE.categories.nabla_desconocido.find(e => e.text === t.text).clip];
  assert.ok(t.audio.length > clip.samples, 'con un "¿bip?" antes');
  while (an.talk) m.runFrame();
  an.mind.who.nabla.lastRoom = -1;
  cast.visit.seen = false;
  const again = untilCat(m, an, ['nabla_reconoce', 'nabla_ve', 'nabla_recuerd'], 400);
  assert.ok(again, 'lo reconoce');
});

test('Más vida: cejas con miedo, la antena se bambolea al frenar, se agacha antes de saltar; la voz cambia con lo que sienten', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const T = cast.tuerca;
  frames(m, 60);
  // Cejas preocupadas con miedo: píxeles oscuros arriba de los ojos (filas 2 y 3 de la cabeza).
  T.mood = 'miedo'; T.moodUntil = an.frame + 300; T.hidden = null; T.mode = 'idle';
  frames(m, 2);
  const top = Math.round(T.y) - 15, left = Math.round(T.x) - 7, f = m.frontFrame;
  let brow = 0;
  for (const y of [top + 2, top + 3]) for (let x = left + 2; x < left + 12; x++) if (f[(y + 35) * W + x + 32] === cast.colors.H) brow++;
  assert.ok(brow >= 4, `cejas (${brow})`);
  // La antena: corre y frena de golpe; la punta sigue de largo.
  const s = cast.nav.segs.reduce((x, y) => (y.x1 - y.x0 > x.x1 - x.x0 ? y : x));
  Object.assign(T, { seg: s.id, x: s.x0, y: s.y, jump: null, hidden: null, route: [], goalSeg: s.id, goalX: s.x0, mood: 'neutral' });
  T.decided = an.frame + 1e6;
  cast.goTo(s.id, s.x0 + 40, 1.4);
  let sway = 0;
  for (let k = 0; k < 60; k++) { m.runFrame(); sway = Math.max(sway, Math.abs(T.ant.x)); }
  assert.ok(sway >= 0.6, `la antena se bambolea (${sway.toFixed(2)})`);
  // Antes de saltar, se agacha.
  const J = cast.nav.jumps[T.seg][0] || cast.nav.jumps.flat()[0];
  if (J) {
    if (!cast.nav.jumps[T.seg].length) { const s2 = cast.nav.segs.find(x => cast.nav.jumps[x.id].length); Object.assign(T, { seg: s2.id, x: s2.x0, y: s2.y }); }
    const jj = cast.nav.jumps[T.seg][0];
    cast.goTo(jj.to, cast.nav.segs[jj.to].x0 + 2, 1);
    let squat = false;
    for (let k = 0; k < 400 && !T.jump; k++) { T.decided = an.frame; m.runFrame(); squat = squat || T.anticip > 0; }
    assert.ok(squat, 'se agacha antes de saltar');
  }
  // Las voces: Tuerca llorando se arrastra y baja; con miedo se apura y tiembla; Nabla enojado, más metálico.
  const r = () => 0.99;
  const llora = voiceFor('neutral', 'tuerca_llora', r, 'tuerca', 'llora'), miedo = voiceFor('neutral', 'x', r, 'tuerca', 'miedo');
  const base = voiceFor('neutral', 'x', r, 'tuerca');
  assert.ok(llora.tempo < base.tempo && llora.rhythm === 'drag', 'llorando, lento');
  assert.ok(miedo.tempo > base.tempo && miedo.pitch > base.pitch, 'con miedo, rápido y agudo');
  assert.ok(voiceFor('neutral', 'x', r, 'nabla', 'enojado').ring[1] > voiceFor('neutral', 'x', r, 'nabla').ring[1]);
  assert.equal(voiceFor('neutral', 'aparte', r, 'tuerca').style, 'susurro', 'el aparte, en voz baja');
});

test('Escenas nuevas: a la tercera que erra, el jefe dice la excusa ("¡De cálculo!"); las primeras lágrimas; el jefe presenta al intruso', () => {
  for (const k of ['chisme', 'chisme_tuerca', 'error_tres', 'lagrimas', 'retruco']) assert.ok(VOICE.castScenes[k] && VOICE.castScenes[k].length, k);
  assert.ok(VOICE.castScenes.chisme_tuerca[0].some(l => l.style === 'aparte'), 'un aparte de teatro');
  const { m, an, cast, events } = castGame({ tuerca: false });
  an.mem.introduced = true;
  enter(m, cast);
  frames(m, 60);
  const N = cast.nabla;
  N.nextAttack = N.nextReprogram = Infinity;
  cast.scene = null; cast.pending = []; an.stopTalk();
  cast.mem.misses = 2;
  // Un tiro que esquiva (lo corremos lejos de la mira).
  assert.ok(cast.attack('agent'));
  const aim = N.beam.aim;
  for (let k = 0; k < 80 && !events.some(e => e.type === 'cast-miss'); k++) {
    placeAgent(m, aim.x > 160 ? 40 : 280, Math.round((an.agentState().row)));
    m.runFrame();
  }
  if (events.some(e => e.type === 'cast-miss')) {
    assert.equal(cast.scene && cast.scene.kind, 'error_tres', 'a la tercera, la escena de la excusa');
    assert.ok(an.mind.deeds.some(d => d.kind === 'esquiva' && d.why === 'nabla'), 'y se acuerdan de que lo esquivó');
  }
});

test('Sonidos con ZzFX: los mismos con la misma semilla, a 16 kHz como las voces; un "bip-bip" antes de reconocerlo', () => {
  const a = makeSfx(rng(1)), b = makeSfx(rng(1));
  assert.equal(SFX_RATE, VOICE.rate, 'a la frecuencia de las voces');
  assert.deepEqual(Object.keys(a).sort(), Object.keys(SFX).sort());
  for (const k of Object.keys(a)) {
    assert.deepEqual([...a[k]], [...b[k]], k);
    assert.ok(a[k].length > 600 && a[k].every(v => Math.abs(v) <= 0.95), k);
    assert.ok(a[k].some(v => Math.abs(v) > 0.1), `${k}: se oye`);
  }
  // El generador de ZzFX: una onda de la frecuencia pedida.
  const x = zzfxSamples([1, 0, 1000, 0, 0.1, 0], { sampleRate: 8000 });
  let cross = 0; for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) cross++;
  assert.ok(Math.abs(cross / 2 / (x.length / 8000) - 1000) < 60, `1000 Hz (${(cross / 2 / (x.length / 8000)).toFixed(0)})`);
});
