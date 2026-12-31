// Centinela, el androide de la banda azul (src/game/android.js), en partidas reales de la torre ampliada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, wrap, voiceBank, canShow, BLOCKS, SPRITE, HOOKS, CENTINELA_SHARE } from '../src/game/android.js';
import {
  composeFrame, spriteBytes, POSES, ARM_ANIMS, createArm, stepArm, between, HOVER,
} from '../src/game/android-art.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };
import { opusReady } from '../src/audio/opus.js';

await opusReady;                  // las voces están en Opus: el decodificador (WebAssembly) se prepara una vez

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const BIT = 1 << SPRITE;
const agentX = m => (m.bus.ram[0x2C] + ((m.bus.ram[0x32] & 2) ? 256 : 0)) - 12;
const agentRow = ram => Math.round((ram[0x8DCD + ram[0x3F]] + ram[0x2D] - 0x32) / 8);

// Partida con una sala nueva con lugar para el androide (hasta 3 robots) a la derecha del ascensor del arranque.
function hostGame({ mods = {}, flags = {} } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true, ...mods });
  const events = [];
  const st = installExpansion(m, {});
  const an = installAndroid(m, { onEvent: e => events.push(e), flags });
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0' && r.room.robots.length <= 3);
  an.hosts.add(st.rooms[ni].number);                    // (Centinela vive en pocas salas, al azar: en ésta sí)
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  const pristine = BLOCKS.map(b => m.bus.ram.slice(b, b + 64));
  return { m, st, an, room: st.rooms[ni], events, pristine, ram: m.bus.ram };
}

function enter(m, an) {
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!an.active && k++ < 900) m.runFrame();
  m.joy2 = 0;
}
const quiet = (m, an) => { let k = 0; while ((an.talk || an.script) && k++ < 1500) m.runFrame(); };
const die = (m, why) => { m.bus.ram[0x43] = why; for (const fn of m.hooks.get(HOOKS.death)) fn(m); m.bus.ram[0x43] = 0; };

test('El dibujo se arma por partes: cabeza según hacia dónde mira, 12 poses de brazos (el izquierdo es el espejo) y la llama', () => {
  const poses = Object.keys(POSES);
  assert.ok(poses.length >= 12, `${poses.length} poses`);
  for (const face of ['right', 'front', 'left', 'back']) for (const pose of poses) {
    const f = composeFrame({ face, left: pose, right: pose });
    assert.equal(f.length, 21);
    for (const row of f) { assert.equal(row.length, 12); assert.match(row, /^[.abc]+$/); }
    assert.ok((f[10] + f[11]).includes('b'), 'la banda azul (las pinzas pueden taparla en parte)');
    // Con los dos brazos en la misma pose queda simétrico alrededor de la columna 6 (salvo el visor).
    f.forEach((row, r) => {
      if (r === 4) return;
      const s = row.slice(1);
      assert.equal(row[0], '.');
      assert.equal(s, [...s].reverse().join(''), `${face}/${pose}, fila ${r}`);
    });
  }
  assert.notEqual(composeFrame({ face: 'right' })[4], composeFrame({ face: 'left' })[4], 'el visor mira hacia un lado o al otro');
  assert.ok(!composeFrame({ face: 'back' })[4].includes('b'), 'de espaldas no se ve el visor');
  assert.ok(!composeFrame({ face: 'front', visor: 'off' })[4].includes('b'), 'parpadea');
  const up = composeFrame({ right: 'up' }), down = composeFrame({ right: 'down' });
  assert.ok([1, 2, 3, 4, 5].some(r => up[r][11] !== '.' || up[r][10] !== '.'), 'brazo arriba');
  assert.ok([1, 2, 3, 4, 5].every(r => down[r][11] === '.' && down[r][10] === '.'), 'brazo colgando');
  const flame = o => composeFrame(o).slice(17).join('').replace(/\./g, '').length;
  assert.ok(flame({ flame: 'up' }) > flame({ flame: 'idle' }) && flame({ flame: 'idle' }) > flame({ flame: 'down' }), 'la llama crece al subir');
  const bytes = spriteBytes(composeFrame({}));
  assert.equal(bytes.length, 64);
  assert.equal((bytes[0 * 3 + 1] >> 2) & 3, 3, 'la punta de la antena usa el color $D026');
});

test('Los brazos se animan con tablas de poses y demoras, y pasan por poses intermedias', () => {
  for (const [name, anim] of Object.entries(ARM_ANIMS)) for (const side of ['near', 'far']) {
    for (const [pose, n] of anim[side]) { assert.ok(POSES[pose], `${name}: ${pose}`); assert.ok(n >= 1); }
  }
  assert.deepEqual(between('down', 'up'), ['out', 'out', 'half', 'half']);
  assert.deepEqual(between('fist', 'fist2'), []);
  const idle = createArm('idle', 'near'), seen = [];
  for (let i = 0; i < 200; i++) seen.push(stepArm(idle, 'idle'));
  assert.ok(new Set(seen).size >= 2, 'se balancea');
  const arm = createArm('idle', 'near'), went = [];
  for (let i = 0; i < 6; i++) went.push(stepArm(arm, 'scared'));
  assert.deepEqual(went.slice(0, 4), ['out', 'out', 'half', 'half'], 'de colgando a manos arriba pasa por el medio');
  assert.ok(['up', 'wave'].includes(went[4]));
  for (let i = 0; i < 64; i++) assert.ok(Math.abs(HOVER[(i + 1) & 63] - HOVER[i]) <= 0.25, 'flota suave (tabla de senos)');
});

test('Casi 400 frases sueltas y más de 40 escenas, todas con su voz y con letras que el subtítulo sabe escribir', () => {
  const lines = Object.values(VOICE.categories).flat();
  assert.ok(lines.length >= 350, `${lines.length} frases`);
  const scenes = Object.values(VOICE.dialogues).flat();
  assert.ok(scenes.length >= 40, `${scenes.length} escenas`);
  assert.ok(scenes.every(s => s.length >= 2), 'cada escena tiene varias frases');
  const all = [...lines, ...scenes.flat(), ...VOICE.templates.filter(t => t.one).map(t => t.one),
    ...VOICE.templates.map(t => ({ text: t.text.replace('{n}', '99'), clip: t.a || t.b }))];
  for (const l of all) {
    assert.ok(VOICE.clips[l.clip], `voz de "${l.text}"`);
    const rows = wrap(l.text);
    assert.ok(rows.length <= 2 && rows.every(r => r.length <= 40), l.text);
    assert.ok(canShow(l.text), `letras de "${l.text}"`);
  }
  assert.equal(VOICE.numbers.length, 100);
  for (const id of VOICE.numbers) assert.ok(VOICE.clips[id].samples > 0);
  for (const n of [1, 21, 31, 41, 51, 61, 71, 81, 91]) assert.ok(VOICE.clips[VOICE.numbersFem[n]] && VOICE.clips[VOICE.numbersMasc[n]], `una/un ${n}`);
  for (const cat of ['entrada', 'vigilar', 'quieto', 'camina', 'corre', 'salta', 'cae', 'muere_robot', 'muere_caida',
    'ascensor', 'revisa', 'pieza', 'nada', 'siesta', 'reinicio', 'terminal', 'robot_cerca', 'sale', 'salida', 'tarjeta']) {
    assert.ok(VOICE.categories[cat] && VOICE.categories[cat].length, cat);
  }
  for (const kind of ['presentacion', 'charla', 'enojado', 'contento', 'asustado', 'muerte', 'pieza', 'salida']) {
    assert.ok(VOICE.dialogues[kind] && VOICE.dialogues[kind].length, kind);
  }
  assert.equal(VOICE.categories.vigilar[0].text, 'No podés salir de acá.');
  // Habla él: muchas frases en primera persona (yo, me, mi, mis).
  const mine = lines.filter(l => /(^|[^a-záéíóúñ])(yo|me|mi|mis)([^a-záéíóúñ]|$)/i.test(l.text)).length;
  assert.ok(mine >= 120, `${mine} frases en primera persona`);
});

test('Las plantillas dicen el número con su voz ("una"/"un" según la palabra; la frase propia cuando es 1)', () => {
  const bank = voiceBank();
  const t = id => VOICE.templates.find(x => x.id === id);
  const a = bank.template(t('piezas'), 7), b = bank.template(t('piezas'), 23);
  assert.equal(a.text, 'Mis registros: 7 piezas encontradas.');
  assert.notDeepEqual(a.samples, b.samples, 'el número suena distinto');
  assert.equal(bank.template(t('faltan'), 1).text, 'Te falta una sola pieza. No me gusta nada.');
  assert.equal(bank.template(t('faltan'), 12).text, 'Te faltan 12 piezas. Las cuento yo.');
  assert.ok(bank.template(t('faltan'), 21).clips.includes(VOICE.numbersFem[21]), 'veintiuna piezas');
  assert.ok(bank.template(t('muebles'), 21).clips.includes(VOICE.numbersMasc[21]), 'veintiún muebles');
  assert.ok(bank.template(t('sala'), 21).clips.includes(VOICE.numbers[21]), 'la sala veintiuno');
  const line = bank.line(VOICE.categories.salta[0]);
  assert.ok(line.samples.length > VOICE.rate / 2);
});

// La torre recién armada, sin tocar nada (games: cuántas partidas van; la semilla cambia con eso, como en cada partida).
function freshTower(games = 0) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true });
  const st = installExpansion(m, {});
  st.games = games;
  const an = installAndroid(m, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  return { m, st, an };
}

test('Aparece en pocas salas, al azar: una de cada cuatro de donde le queda libre su sprite (hasta 3 robots); cada partida, otras', () => {
  const { st, an } = freshTower();
  const special = r => an.roomInfo(r).furniture.some(f => [0x15, 0x18, 0x19, 0x1A].includes(f.type));
  const can = st.rooms.filter(r => an.roomInfo(r).data.robots.length <= 3 && !special(r));
  assert.equal(an.hosts.size, Math.ceil(can.length * CENTINELA_SHARE), `${an.hosts.size} salas de ${can.length}`);
  assert.ok(an.hosts.size < 25, 'pocas');
  for (const num of an.hosts) assert.ok(can.some(r => r.number === num), `la sala ${num} puede tenerlo`);
  assert.ok([...an.hosts].some(n => st.rooms[n].original) && [...an.hosts].some(n => !st.rooms[n].original), 'originales y nuevas');
  const other = freshTower(3).an.hosts;
  assert.notDeepEqual([...other].sort(), [...an.hosts].sort(), 'otra partida, otras salas');
});

test('Al entrar aparece en una esquina vigilando y se queda ahí unos segundos', () => {
  const { m, an } = hostGame();
  enter(m, an);
  assert.ok(an.active);
  const c = an.active.cell % 40, at = [an.active.x, an.active.y];
  assert.ok(c <= 3 || c >= 33, `en una esquina (columna ${c})`);
  frames(m, 100);
  assert.equal(an.active.mode, 'corner');
  assert.deepEqual([an.active.x, an.active.y], at, 'vigila sin moverse');
  assert.ok(m.vic.regs[0x15] & BIT, 'sprite encendido');
  assert.ok(m.vic.regs[0x1C] & BIT, 'multicolor, como los robots');
  assert.ok(BLOCKS.some(b => m.bus.ram[0x43F8 + SPRITE] === (b >> 6 & 0xFF)), 'usa sus bloques');
});

test('Cambia de cuadro sin cortes: lo dibuja en el borde de abajo, en el bloque que no se ve, y después cambia el puntero', () => {
  const { m, an, ram } = hostGame();
  const rasters = [];
  m.addHook(HOOKS.roomLoop, () => { if (an.active) rasters.push(m.vic.raster); });
  enter(m, an);
  frames(m, 150);
  assert.ok(rasters.length >= 100);
  assert.ok(rasters.every(r => r >= 251), `con el haz fuera de la imagen (líneas ${Math.min(...rasters)}-${Math.max(...rasters)})`);
  const ptrs = new Set();
  for (let i = 0; i < 250; i++) { m.runFrame(); ptrs.add(ram[0x43F8 + SPRITE]); }
  assert.deepEqual([...ptrs].sort(), BLOCKS.map(b => (b >> 6) & 0xFF).sort(), 'alterna entre los dos bloques');
  const p = an.active.pose, shown = BLOCKS.find(b => ((b >> 6) & 0xFF) === ram[0x43F8 + SPRITE]);
  const expected = spriteBytes(composeFrame({ ...p, tick: (an.frame >> 2) & 1 }));
  assert.deepEqual([...ram.slice(shown, shown + 64)], [...expected], 'el bloque que se ve tiene el cuadro de su pose');
});

test('Si el agente se queda quieto, se le acerca por su piso, gesticula al hablarle y se mueve suave', () => {
  const { m, an, events, ram } = hostGame();
  enter(m, an);
  const xs = [], ys = [], anims = new Set();
  for (let i = 0; i < 700; i++) { m.runFrame(); xs.push(an.active.x); ys.push(an.active.y); anims.add(an.active.pose.anim); }
  const a = an.active, dist = Math.abs((a.x - 12) - agentX(m)) / 8;
  assert.ok(dist <= 8, `cerca del agente (${dist.toFixed(1)} caracteres)`);
  assert.ok(a.grid.floor[a.cell], 'sobre un piso');
  assert.equal(Math.floor(a.cell / 40) + 3, agentRow(ram), 'en el piso del agente');
  const talks = events.filter(e => e.type === 'android-talk');
  assert.ok(talks.length >= 1, 'habló');
  assert.ok(anims.has('talk'), `gesticula al hablar (${[...anims]})`);
  // Movimiento suave: posiciones con fracción, la velocidad cambia de a poco (acelera y frena).
  assert.ok(xs.some(x => x !== Math.round(x)) || ys.some(y => y !== Math.round(y)), 'subpíxeles');
  for (let i = 2; i < xs.length; i++) {
    const v0 = [xs[i - 1] - xs[i - 2], ys[i - 1] - ys[i - 2]], v1 = [xs[i] - xs[i - 1], ys[i] - ys[i - 1]];
    assert.ok(Math.abs(v1[0] - v0[0]) <= 0.21 && Math.abs(v1[1] - v0[1]) <= 0.21, `sin tirones (cuadro ${i})`);
    assert.ok(Math.hypot(...v1) <= 2.5);
  }
});

test('Reacciona a lo que hace el jugador y lo recuerda: salto, mueble revisado, pieza', () => {
  const { m, an, room } = hostGame();
  enter(m, an);
  frames(m, 60);
  quiet(m, an);
  frames(m, 100);
  m.joy2 = JOY.RIGHT; frames(m, 20); m.joy2 = JOY.RIGHT | JOY.FIRE; frames(m, 3); m.joy2 = JOY.RIGHT; frames(m, 40); m.joy2 = 0;
  assert.equal(an.mem.jumps, 1, 'contó el salto');
  let k = 0; while (!an.spoken.some(id => String(id).startsWith('salta')) && k++ < 700) m.runFrame();
  assert.ok(an.spoken.some(id => String(id).startsWith('salta')), `comentó el salto (${an.spoken})`);
  // Lo que pasa en el juego queda en su memoria aunque él no esté mirando.
  for (const fn of m.hooks.get(HOOKS.search)) fn(m);
  for (const fn of m.hooks.get(HOOKS.piece)) fn(m);
  assert.equal(an.mem.searches, 1);
  assert.deepEqual(an.mem.pieces.map(p => p.room), [room.number], 'recuerda en qué sala encontró la pieza');
  assert.ok(an.mem.rooms.has(room.number), 'recuerda las salas visitadas');
});

test('Escenas: la primera vez se presenta con varias frases seguidas, en orden; una muerte corta la escena', () => {
  const { m, an } = hostGame();
  enter(m, an);
  let k = 0, at = -1;
  while (k++ < 2000 && (at < 0 || an.spoken.length < at + 3)) { m.runFrame(); at = an.spoken.findIndex(id => String(id).startsWith('d-presentacion-')); }
  assert.ok(at >= 0, `se presentó (${an.spoken})`);
  const j = String(an.spoken[at]).split('-')[2];
  assert.deepEqual(an.spoken.slice(at, at + 3), [0, 1, 2].map(i => `d-presentacion-${j}-${i}`), 'en orden');
  quiet(m, an);
  an.scene('charla');
  assert.ok(an.talk && an.script && an.script.lines.length >= 1, 'empieza una charla');
  k = 0; while (an.talk && k++ < 600) m.runFrame();
  die(m, 1);
  frames(m, 20);
  assert.equal(an.script, null, 'la muerte corta la charla');
  assert.equal(an.talk && an.talk.cat, 'risa', 'y se ríe');
});

test('No choca: el agente lo atraviesa sin morir aunque los robots maten', () => {
  const { m, an, ram } = hostGame({ mods: { noRobotDeath: false } });
  enter(m, an);
  // Se lo pone justo delante del agente y el agente camina a través.
  const a = an.active;
  a.path = []; a.retreatUntil = 1e9; a.vx = a.vy = 0;
  a.x = 8 * Math.round((agentX(m) + 12) / 8) + 24; a.y = 8 * (agentRow(ram) - 3) + 52;
  a.cell = ((a.y - 52) / 8) * 40 + (a.x - 24) / 8;
  m.joy2 = JOY.RIGHT; frames(m, 60); m.joy2 = 0; frames(m, 10);
  assert.equal(ram[0x43], 0, 'no murió');
  assert.equal(m.vic.noCollide & BIT, BIT);
});

test('Al salir de la sala se repone todo: bloques $4400-$447F, puntero y colisiones', () => {
  const { m, an, ram, pristine } = hostGame();
  enter(m, an);
  frames(m, 100);
  const pointer = an.active.pointer;
  m.joy2 = JOY.LEFT; let k = 0; while (an.active && k++ < 1500) m.runFrame(); m.joy2 = 0;
  assert.equal(an.active, null, 'salió de la sala');
  BLOCKS.forEach((b, i) => assert.deepEqual([...ram.slice(b, b + 64)], [...pristine[i]], `bloque $${b.toString(16)}`));
  assert.equal(ram[0x43F8 + SPRITE], pointer);
  assert.equal(m.vic.noCollide, 0);
  frames(m, 200);
  assert.equal(an.active, null, 'en el pasillo no está');
});

test('Sin la torre ampliada no hay androide', () => {
  const m = bootSnapshot(0);
  assert.throws(() => installAndroid(m, {}), /torre ampliada/);
});

test('Se ríe cuando el agente se muere: rebota (sin dar vueltas), se agarra la panza, voz aguda; después lo comenta y lo recuerda', () => {
  const { m, an, room } = hostGame();
  enter(m, an);
  frames(m, 60);
  quiet(m, an);
  const before = an.spoken.length;
  die(m, 1);                                         // un robot lo mató: el juego llega a $95DA con $43 = 1
  assert.equal(an.mem.deaths.length, 1);
  assert.equal(an.mem.deaths[0].room, room.number, 'recuerda dónde');
  assert.ok(an.mood.alegria > 0.5, 'se pone contento');
  const faces = new Set(), arms = new Set(), dys = [];
  for (let i = 0; i < 80; i++) { m.runFrame(); faces.add(an.active.pose.face); arms.add(an.active.pose.left).add(an.active.pose.right); dys.push(an.active.dy); }
  assert.equal(an.moodName, 'risa');
  assert.ok(!faces.has('back'), `ya no da vueltas (${[...faces]})`);
  assert.ok(Math.min(...dys) <= -2, `rebota de risa (${Math.min(...dys)})`);
  assert.ok(arms.has('belly') || arms.has('belly2'), `se agarra la panza (${[...arms]})`);
  assert.ok(an.spoken.slice(before).some(id => String(id).startsWith('risa')), `se ríe (${an.spoken})`);
  assert.ok(an.talk === null || an.talk.voice.pitch > 1, 'riéndose, la voz sube');
  let k = 0; while (an.spoken.length < before + 2 && k++ < 900) m.runFrame();
  assert.ok(an.spoken.slice(before + 1).some(id => /^(muere|d-muerte)/.test(String(id))), `comenta la muerte (${an.spoken.slice(before)})`);
  // Una segunda muerte en la misma sala: lo recuerda.
  die(m, 2);
  assert.equal(an.mem.deaths.filter(d => d.room === room.number).length, 2);
  assert.deepEqual(an.queue.slice(0, 2).map(q => q.cat), ['risa', 'misma_sala'], 'primero se ríe y después lo de la misma sala');
});

test('Enojado, cada tanto le agarra una rabieta: se agacha, salta y da un pisotón en el aire con los puños (vapor, "#@$%!" y polvo)', () => {
  const { m, an, events } = hostGame();
  enter(m, an);
  frames(m, 60);
  quiet(m, an);
  an.forced = { mood: 'enojado', until: an.frame + 1e6, glitch: false };
  const a = an.active;
  a.nextTantrum = an.frame + 5;
  // El flotado (HOVER, de -1,5 a 1,5) se suma a la rabieta: con la fase al azar, el agachado (2 píxeles) podía quedar
  // en 0,5. Con la fase fija, lo más agachado cae arriba de la onda (los cuadros 9 a 13 desde acá).
  a.phase = (5 - an.frame) & 63;
  const dys = [], arms = new Set(), faces = new Set();
  let grawlix = false, puffs = 0;
  for (let i = 0; i < 60; i++) {
    m.runFrame();
    if (a.tantrum) { dys.push(a.dy); arms.add(a.pose.left).add(a.pose.right); }
    faces.add(a.pose.face);
    grawlix = grawlix || an.fx.emotes.some(e => e.text === '#@$%!');
    puffs = Math.max(puffs, an.fx.puffs.length);
  }
  assert.ok(events.some(e => e.type === 'android-tantrum'), 'la rabieta');
  assert.ok(Math.max(...dys) >= 2 && Math.min(...dys) <= -4, `se agacha y salta (${dys})`);
  assert.ok(arms.has('fist') || arms.has('fist2'), `los puños (${[...arms]})`);
  assert.ok(grawlix, 'el "#@$%!" de las historietas');
  assert.ok(puffs >= 4, `vapor de los dos lados (${puffs})`);
  assert.ok(!faces.has('back'), 'sin vueltas');
  assert.ok(!a.tantrum && a.nextTantrum > an.frame, 'termina y espera un rato para la próxima');
});

// La siesta de una terminal en la sala de Centinela: se apaga de golpe, deja de volar y se cae.
function napNow(m, an, ram) {
  for (const fn of m.hooks.get(0xA0E2)) fn(m);          // el juego acepta la siesta en la terminal de esta sala
  ram[0x47] = 0x40;
  frames(m, 2);
}
const asleepFrames = (m, ram, n) => { for (let i = 0; i < n; i++) { ram[0x47] = 0x40; m.runFrame(); } };

test('Con la siesta, Centinela se apaga: no habla, deja de volar, se cae hasta una repisa (rebota) y a veces ronca', () => {
  const { m, an, ram, events } = hostGame();
  enter(m, an);
  frames(m, 200);
  quiet(m, an);
  const a = an.active;
  const y0 = a.y, said = an.spoken.length;
  napNow(m, an, ram);
  assert.equal(a.asleep, true, 'se durmió');
  assert.equal(a.mode, 'sleep');
  assert.equal(an.spoken.length, said, 'no dice nada: se apaga de golpe');
  assert.equal(an.talk, null);
  let k = 0; while (!a.fall.landed && k++ < 400) asleepFrames(m, ram, 1);
  assert.ok(a.fall.landed, 'cayó hasta apoyarse');
  assert.ok(a.y > y0, `quedó más abajo (${y0} -> ${a.y})`);
  assert.equal(a.pose.flame, 'off', 'llama apagada: no vuela');
  assert.equal(a.pose.visor, 'off', 'visor apagado');
  assert.equal(a.pose.anim, 'sleep', 'brazos caídos');
  // Apoyado sobre una fila de plataforma (o el piso de la sala), con la base justo encima.
  const R = (a.y - 7 - 52) / 8 + 3;
  assert.ok(Number.isInteger(R), `fila de apoyo ${R}`);
  const c0 = Math.floor((a.x - 24) / 8);
  assert.ok([0, 1, 2].some(d => a.grid.solid[R] && a.grid.solid[R][c0 + d]) || R === 24, 'hay una repisa abajo');
  // Dormido: quieto, callado y roncando cada tanto (sin subtítulo).
  const at = [a.x, a.y];
  asleepFrames(m, ram, 1500);
  assert.deepEqual([a.x, a.y], at, 'no se mueve');
  assert.equal(an.spoken.length, said, 'dormido no habla');
  assert.ok(an.snores >= 1, `ronca (${an.snores} ronquidos en 30 segundos)`);
  assert.ok(events.some(e => e.type === 'android-snore'));
  assert.ok(events.some(e => e.type === 'android-landed'));
});

test('Una caída de alto rebota en la repisa (cada vez menos) y, si lo sostiene sólo el borde, se resbala y sigue cayendo', () => {
  const { m, an, ram, events } = hostGame();
  enter(m, an);
  frames(m, 200);
  quiet(m, an);
  const a = an.active;
  napNow(m, an, ram);
  // Arriba de todo de la sala, sobre las columnas con la repisa más baja: la caída es larga.
  let best = 1, bestR = 0;
  for (let c = 1; c <= 36; c++) {
    let R = 4;
    while (R < 24 && ![0, 1, 2].some(d => a.grid.solid[R][c + d])) R++;
    if (R > bestR) { bestR = R; best = c; }
  }
  a.x = 8 * best + 24; a.y = 60;
  a.fall = { vy: 0.3, vx: 0, bounces: 0, landed: false };
  const ys = [];
  let k = 0; while (!a.fall.landed && k++ < 600) { asleepFrames(m, ram, 1); ys.push(a.y); }
  assert.ok(a.fall.landed);
  assert.ok(a.fall.bounces >= 1, `rebotó ${a.fall.bounces} veces`);
  assert.ok(events.some(e => e.type === 'android-bounce'));
  // Después de cada rebote sube un poco y vuelve a bajar.
  let ups = 0;
  for (let i = 1; i < ys.length; i++) if (ys[i] < ys[i - 1]) ups++;
  assert.ok(ups >= 2, 'sube con el rebote');
});

test('Al despertarse queda enojado un rato (más largo con cada siesta, furioso desde la tercera), vuelve a volar y se acuerda', () => {
  const { m, an, ram, room, events } = hostGame();
  enter(m, an);
  frames(m, 200);
  quiet(m, an);
  const a = an.active;
  napNow(m, an, ram);
  asleepFrames(m, ram, 200);
  const lying = a.y;
  ram[0x47] = 0xFF;                                     // los robots se despiertan
  frames(m, 2);
  assert.equal(a.asleep, false, 'se despertó');
  assert.match(String(an.spoken.at(-1)), /^(despierta|d-siesta|trampa_claves)/, `lo dice (${an.spoken.at(-1)})`);
  assert.ok(['enojado', 'furioso'].includes(an.moodName), `se despierta enojado (${an.moodName})`);
  assert.equal(an.mem.naps.length, 1);
  assert.equal(an.mem.naps[0].room, room.number, 'se acuerda de en qué sala');
  assert.deepEqual(events.filter(e => e.type === 'android-wake').map(e => e.naps), [1]);
  frames(m, 100);
  assert.notEqual(a.pose.flame, 'off', 'vuelve a prender la llama');
  assert.ok(a.y < lying, 'vuelve a volar');
  // Sigue enojado 25 segundos aunque pasen cosas que lo pondrían contento; después se le pasa.
  an.happen('nothing'); an.happen('nothing');
  frames(m, 50 * 20);
  assert.ok(['enojado', 'furioso'].includes(an.moodName), `todavía enojado (${an.moodName})`);
  frames(m, 50 * 8);
  assert.ok(an.frame >= an.mood.grudgeUntil, 'a los 25 segundos se le pasa');
  // Segunda y tercera siesta: el enojo dura más; desde la tercera, furioso. Lleva la cuenta.
  for (const n of [2, 3]) {
    quiet(m, an);
    napNow(m, an, ram);
    asleepFrames(m, ram, 100);
    ram[0x47] = 0xFF;
    frames(m, 2);
    assert.equal(an.mem.naps.length, n);
    assert.ok(Math.abs(an.mood.grudgeUntil - an.frame - 50 * (25 + 10 * (n - 1))) <= 3, `enojo de ${25 + 10 * (n - 1)} s`);
  }
  assert.equal(an.moodName, 'furioso', 'a la tercera, furioso');
  // Con siestas en la memoria, ver al agente en una terminal lo pone en guardia.
  an.queue = [];
  an.happen('terminal');
  assert.equal(an.queue[0].cat, 'terminal_amenaza');
});

test('Las frases de la siesta: se despierta, otra siesta, rencor, amenaza en la terminal, se acuerda y escenas', () => {
  for (const cat of ['despierta', 'otra_siesta', 'rencor', 'terminal_amenaza', 'recuerda_siesta']) {
    assert.ok(VOICE.categories[cat].length >= 5, cat);
  }
  assert.equal(VOICE.categories.se_duerme, undefined, 'dormido ya no habla');
  assert.ok(VOICE.dialogues.siesta.length >= 3);
  for (const id of ['veces_siesta', 'sala_siesta']) assert.ok(VOICE.templates.some(t => t.id === id), id);
});

test('Se da cuenta de las ayudas activadas (robots sin daño, tiempo infinito, terminales sin clave, salida abierta) y se burla', () => {
  const none = hostGame();
  assert.deepEqual(none.an.cheats, []);
  assert.equal(none.an.cheatLine(), null);
  const { m, an } = hostGame({ flags: { noRobotDeath: true, infiniteTime: true, freeCodes: true, exitOpen: true } });
  assert.deepEqual(an.cheats, ['trampa_robots', 'trampa_tiempo', 'trampa_claves', 'trampa_puerta']);
  const cats = new Set();
  for (let i = 0; i < 60; i++) cats.add(an.cheatLine().cat);
  for (const c of [...an.cheats, 'trampa_varias']) assert.ok(cats.has(c), `se burla de ${c}`);
  for (const c of [...an.cheats, 'trampa_varias', 'trampa_caida']) assert.ok(VOICE.categories[c].length >= 4, c);
  // Lo primero que dice al volver a verlo (después de presentarse) es una burla de las ayudas.
  an.mem.introduced = true;
  enter(m, an);
  let k = 0; while (!an.spoken.length && k++ < 400) { an.queue = []; m.runFrame(); }
  assert.match(String(an.spoken[0]), /^trampa_/, `se burla (${an.spoken[0]})`);
});

test('Si el jugador va ganando se enoja: lo enfrenta, sacude los puños y la voz suena más grave', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;                             // ya se presentó (al presentarse está tranquilo)
  enter(m, an);
  frames(m, 200);
  for (let i = 0; i < 3; i++) { m.bus.ram[0xD6]++; for (const fn of m.hooks.get(HOOKS.piece)) fn(m); }
  frames(m, 2);
  assert.ok(['enojado', 'furioso'].includes(an.moodName), `humor: ${an.moodName}`);
  frames(m, 300);
  const a = an.active;
  assert.equal(a.mode, 'confront');
  const xs = new Set(), arms = new Set();
  for (let i = 0; i < 60; i++) { m.runFrame(); xs.add(a.dx); arms.add(a.pose.left).add(a.pose.right); }
  assert.ok(xs.size > 1, 'vibra');
  assert.ok(arms.has('fist') || arms.has('fist2') || an.moodName === 'furioso', `puños (${[...arms]})`);
  let k = 0; while (!an.talk && k++ < 600) m.runFrame();
  assert.ok(an.talk.voice.pitch < 1, 'voz más grave');
  assert.ok(an.talk.voice.gain > 1, 'más áspera');
  assert.ok(an.talk.audio.length > 0);
});

test('Muy cerca de la salida se asusta: huye, tiembla, levanta las manos y la voz sale aguda y temblorosa', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;                             // ya se presentó (al presentarse está tranquilo)
  enter(m, an);
  frames(m, 200);
  an.mood.miedo = 0.95;
  frames(m, 40);
  assert.equal(an.moodName, 'asustado');
  const a = an.active, startDist = Math.abs((a.x - 12) - agentX(m));
  frames(m, 200);
  assert.equal(a.mode, 'flee');
  assert.ok(Math.abs((a.x - 12) - agentX(m)) >= Math.min(startDist, 90), 'se aleja o se queda lejos');
  const ds = new Set(), arms = new Set();
  for (let i = 0; i < 300; i++) { an.mood.miedo = 0.95; m.runFrame(); ds.add(`${a.dx},${a.dy}`); arms.add(a.pose.left).add(a.pose.right); }
  assert.ok(ds.size > 2, 'tiembla');
  assert.ok(['up', 'wave', 'cover'].some(p => arms.has(p)), `manos arriba o tapándose (${[...arms]})`);
  let k = 0; while (!an.talk && k++ < 900) { an.mood.miedo = 0.95; m.runFrame(); }
  assert.ok(an.talk, 'habla');
  assert.ok(an.talk.voice.pitch > 1 && an.talk.voice.tremolo, 'voz aguda y temblorosa');
});

test('Sabe qué mueble tiene el agente al lado (tabla de muebles del juego) y lo comenta: "¡Dejá ese inodoro!"', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;                             // ya se presentó: no empieza con la escena de presentación
  enter(m, an);
  frames(m, 120);
  quiet(m, an);
  const a = an.active;
  assert.ok(a.furniture.length >= 4, `${a.furniture.length} muebles`);
  for (const f of a.furniture) {
    assert.ok(f.w >= 1 && f.h >= 1 && Number.isInteger(f.h), 'tamaño de la tabla del juego');
    if (f.type !== 0x02) assert.match(String(f.cat), /^mueble_/);
  }
  // El agente frente al inodoro (en su piso) revisándolo: sabe cuál es y lo comenta.
  const ram = m.bus.ram;
  const target = a.furniture.find(f => f.cat === 'mueble_inodoro') || a.furniture.find(f => f.cat);
  placeAgent(m, (target.x0 + target.x1) / 2, target.floor);
  assert.equal(an.furnitureAt(), target, `sabe cuál es (agente en x ${agentX(m)}, fila ${agentRow(ram)})`);
  an.queue = [];
  for (const fn of m.hooks.get(HOOKS.search)) fn(m);   // el juego empieza a revisar el mueble
  assert.deepEqual(an.queue.map(q => q.cat), [target.cat], 'lo va a comentar');
  assert.ok(a.furnitureSaid.has(target), 'una vez por visita');
  an.queue = [];
  for (const fn of m.hooks.get(HOOKS.search)) fn(m);
  assert.deepEqual(an.queue.map(q => q.cat), ['revisa'], 'la segunda vez, lo de siempre');
  // Y lo dice con su voz.
  // (el agente quedó puesto a mano: si cae al lado de un robot, eso también lo comenta; acá sólo cuenta el mueble)
  const said = () => an.spoken.some(id => String(id).startsWith(target.cat));
  let j = 0;
  while (!said() && j++ < 600) {
    an.queue = an.queue.filter(q => q.cat === target.cat);
    if (!an.queue.length && !an.talk) an.queue.push({ cat: target.cat, p: 5, age: 0 });
    m.runFrame();
  }
  assert.ok(said(), `dijo algo del mueble (${an.spoken.slice(-4)})`);
});

// Pedido del usuario: "cuando algún objeto se terminó de buscar y desapareció los robots asuman que ese objeto ya se
// juntó, o sea que no está más y no pueden señalarlo o hablar de ese objeto".
test('Un mueble que ya se revisó y desapareció: Centinela no lo comenta como si estuviera, aunque lo haya pensado antes', () => {
  const { m, an, room } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 120);
  quiet(m, an);
  const a = an.active, ram = m.bus.ram;
  const target = a.furniture.find(f => f.cat === 'mueble_inodoro') || a.furniture.find(f => /^mueble_/.test(f.cat));
  const info = an.roomInfo(room);
  const at = (room.original ? room.addr : 0x0400) + info.data.furnitureOffset + 4 * a.furniture.indexOf(target) + 3;
  placeAgent(m, (target.x0 + target.x1) / 2, target.floor);
  an.queue = [];
  for (const fn of m.hooks.get(HOOKS.search)) fn(m);   // empieza a revisarlo: lo va a comentar
  assert.deepEqual(an.queue.map(q => q.cat), [target.cat], 'lo va a comentar');
  assert.equal(an.queue[0].data.f, target, 'sabe de qué mueble habla');
  // Lo termina de revisar antes de que le toque hablar: el juego le pone $F0 y lo borra.
  ram[at] = 0xF0;
  const gone = an.frame;
  m.runFrame();
  assert.ok(an.isGone(target), 'ya no está');
  // (sólo eso: lo demás que pasa en la sala, como el agente puesto a mano en el aire, acá no cuenta)
  for (let j = 0; j < 600 && an.queue.some(q => q.cat === target.cat); j++) {
    an.queue = an.queue.filter(q => q.cat === target.cat);
    m.runFrame();
  }
  assert.ok(an.cool.get(target.cat) >= gone, `le tocó el turno (${an.cool.get(target.cat)} / ${gone})`);
  frames(m, 200);
  assert.ok(!an.spoken.some(id => String(id).startsWith(target.cat)), `no lo dijo (${an.spoken.slice(-4)})`);
  assert.ok(!an.queue.some(q => q.cat === 'objeto_info'), 'ni de qué color es');
  // Ni "¿todavía revisando...?" ni qué es; lo que había adentro, sí (ya se juntó).
  assert.equal(an.objectLineFor('revisando', target), null, 'revisando');
  assert.equal(an.objectLineFor('que_es', target, 'centinela'), null, 'qué es');
  assert.deepEqual(an.describe('centinela', target), [], 'de qué color y para qué sirve');
  assert.ok(an.objectLineFor('tenia_pieza', target, 'centinela'), 'lo que tenía, sí');
});

// Pone al agente en un lugar (x como la mide el androide, y el piso donde pisa).
function placeAgent(m, x, floor) {
  const ram = m.bus.ram, ax = Math.round(x) + 12;
  ram[0x2C] = ax & 0xFF;
  ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
  ram[0x2D] = (floor * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
}

test('Cerca de la terminal: avisa; si ya lo durmieron, ruega ("¡Perdón, perdón, los amo!") para que no la use', () => {
  for (const cat of ['terminal_miedo', 'terminal_cerca', 'no_saldras', 'ordena_disparar', 'ordena_atrapar']) {
    assert.ok(VOICE.categories[cat].length >= 4, cat);
  }
  assert.ok(VOICE.categories.terminal_miedo.some(e => e.text === '¡Perdón, perdón, los amo!'), 'la frase pedida');
  assert.ok(VOICE.categories.asustado.some(e => e.text === '¡Perdón, perdón, los amo!'), 'también asustado');
  for (const k of ['cama', 'comoda', 'golosinas', 'escritorio', 'chimenea', 'sillon', 'banera', 'lavatorio', 'inodoro',
    'velador', 'sofa', 'archivero', 'tele', 'biblioteca', 'compu', 'heladera', 'mesita', 'aparato', 'otro']) {
    assert.ok(VOICE.categories['mueble_' + k].length >= 3, 'mueble_' + k);
  }
  const { m, an } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 120);
  quiet(m, an);
  const a = an.active, ram = m.bus.ram;
  const term = a.furniture.find(f => f.type === 0x02);
  assert.ok(term, 'la sala tiene terminal');
  // Se lo pone al agente al lado de la terminal (en su piso) y se mira qué quiere decir Centinela.
  const reacts = [];
  const sayNear = () => {
    an.queue = []; a.terminalTalk = -1e9;
    ram[0x2C] = (term.x0 + 4 + 12) & 0xFF; ram[0x32] = (ram[0x32] & ~2) | ((term.x0 + 16) > 255 ? 2 : 0);
    const want = term.floor;
    // fila del agente: ajusta $2D para que los pies queden en el piso de la terminal
    ram[0x2D] = (want * 8 + 0x32 - ram[0x8DCD + ram[0x3F]]) & 0xFF;
    m.runFrame();
    reacts.push(an.queue.map(q => q.cat));
  };
  sayNear();
  assert.ok(reacts[0].includes('terminal_cerca'), `sin siestas, avisa (${reacts[0]})`);
  an.mem.naps.push({ room: a.room.number, frame: m.framesDone });
  sayNear();
  assert.ok(reacts[1].includes('terminal_miedo'), `con siestas, ruega (${reacts[1]})`);
});

test('Les ordena a los robots que disparen si el agente está cerca, y lo amenaza si se va por una puerta', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 120);
  quiet(m, an);
  const a = an.active, vic = m.vic.regs;
  // Un robot de la sala: el agente en su piso, a 50 píxeles.
  let robot = null;
  for (let s = 4; s < 7; s++) if (vic[0x15] & (1 << s)) robot = s;
  assert.ok(robot !== null, 'la sala tiene robots');
  const rx = vic[2 * robot] + ((vic[0x10] >> robot) & 1 ? 256 : 0) - 12, rf = Math.round((vic[2 * robot + 1] - 31) / 8);
  const queued = new Set();
  for (let i = 0; i < 3; i++) {
    an.queue = []; a.orderAt = -1e9;
    placeAgent(m, rx > 160 ? rx - 50 : rx + 50, rf);
    m.runFrame();
    an.queue.forEach(q => queued.add(q.cat));
  }
  assert.ok(queued.has('ordena_disparar'), `le ordena disparar (${[...queued]})`);
  // Caminando hacia la puerta de la izquierda.
  const exits = new Set();
  for (let i = 0; i < 6; i++) {
    an.queue = []; a.exitTalk = -1e9;
    placeAgent(m, 30, agentRow(m.bus.ram)); m.runFrame();
    placeAgent(m, 20, agentRow(m.bus.ram)); m.runFrame();
    an.queue.forEach(q => exits.add(q.cat));
  }
  assert.ok(exits.has('no_saldras') || exits.has('sale'), `lo amenaza al irse (${[...exits]})`);
});

test('Enojado le sale humo por las orejas (más y más oscuro furioso); contento, claves de sol que flotan', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 150);
  quiet(m, an);
  const grays = new Set([11, 12, 15]);
  // Enojado (un rencor largo lo deja así).
  an.mood.grudgeUntil = an.frame + 5000; an.mood.grudgeFury = false;
  frames(m, 40);
  assert.equal(an.moodName, 'enojado');
  assert.ok(an.fx.puffs.length >= 3, `${an.fx.puffs.length} bocanadas de humo`);
  assert.ok(an.fx.puffs.some(p => p.vx < 0) && an.fx.puffs.some(p => p.vx > 0), 'de las dos orejas (cada una se abre para su lado)');
  assert.ok(an.fx.drawn.length > 0 && an.fx.drawn.every(([, , c]) => grays.has(c)), 'humo gris en la imagen');
  for (const [x, y, c] of an.fx.drawn.slice(0, 10)) assert.equal(m.frontFrame[y * 384 + x], c);
  const calm = an.fx.puffs.length;
  an.mood.grudgeFury = true;
  frames(m, 40);
  assert.equal(an.moodName, 'furioso');
  assert.ok(an.fx.puffs.length > calm, `furioso: más humo (${an.fx.puffs.length})`);
  // Contento: claves de sol que suben.
  an.mood.grudgeUntil = -1; an.mood.ira = 0; an.mood.miedo = 0; an.mood.alegria = 0.95;
  frames(m, 160);
  assert.equal(an.moodName, 'contento');
  assert.ok(an.fx.notes.length >= 1, 'claves de sol');
  const note = an.fx.notes.reduce((p, q) => (p.age < q.age ? p : q)), y0 = note.y;   // la más nueva
  frames(m, 10);
  assert.ok(note.y < y0, 'suben');
  assert.ok(an.fx.drawn.some(([, , c]) => c === 0 || c === 1), 'se dibujan (negras sobre lo claro, blancas sobre lo oscuro)');
  // Tranquilo: el humo se termina.
  an.mood.alegria = 0.15;
  frames(m, 120);
  assert.equal(an.fx.puffs.length, 0);
});

test('Hay dos combinaciones de teclas (el perdón y el antojo) que, sin nadie más, sólo funcionan con él en la sala', () => {
  const { m, an, ram } = hostGame();
  const find = () => {
    const hits = [];
    for (let i = 0; i < 1000; i++) {
      const code = String(i).padStart(3, '0');
      m.framesDone += 200;
      let said = false;
      for (const ch of code) said = an.typed(ch) || said;
      if (said) { hits.push(code); an.talk = null; }
    }
    return hits;
  };
  assert.deepEqual(find(), [], 'sin él en la sala no pasa nada');
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 100);
  quiet(m, an);
  const hits = find();
  assert.equal(hits.length, 2, `dos combinaciones: ${hits}`);
  const said = code => { m.framesDone += 200; for (const ch of code) an.typed(ch); return an.talk; };
  const perdon = hits.map(said).find(t => t && t.cat === 'codigo_perdon');
  assert.ok(perdon, 'una es el perdón');
  assert.match(perdon.text, /perdón, perdón, los amo/i);
  assert.equal(perdon.voice.style, 'tierno');
  an.talk = null;
  const rico = hits.map(said).find(t => t && t.cat === 'codigo_rico');
  assert.ok(rico, 'la otra, el antojo');
  assert.match(rico.text, /qué ricoooo/i);
  assert.equal(rico.voice.style, 'antojo');
  // Dormido no puede hablar.
  an.talk = null;
  for (const fn of m.hooks.get(0xA0E2)) fn(m);
  ram[0x47] = 0x40;
  frames(m, 3);
  m.framesDone += 200;
  let any = false;
  for (const code of hits) { m.framesDone += 200; for (const ch of code) any = an.typed(ch) || any; }
  assert.equal(any, false);
});

test('Mientras el agente revisa un mueble habla de ese mueble, y al terminar comenta qué salió, con su nombre', () => {
  assert.equal(Object.keys(VOICE.objects).length, 19, 'el nombre de cada mueble');
  for (const kind of ['revisando', 'vacio', 'pieza']) {
    assert.ok(VOICE.objectTemplates.filter(t => t.kind === kind).length >= 3, kind);
  }
  for (const [k, list] of Object.entries(VOICE.categories)) if (k.startsWith('mueble_')) assert.ok(list.length >= 6, `${k}: ${list.length}`);
  // La frase se arma con lo de antes, el nombre y lo de después (como los números).
  const bank = voiceBank(VOICE);
  const t = VOICE.objectTemplates.find(x => x.id === 'telodije');
  const line = bank.object(t, 'heladera');
  assert.equal(line.text, 'No había nada en la heladera. Te lo dije.');
  assert.equal(line.clips.length, 3);
  const { m, an } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 120);
  quiet(m, an);
  const a = an.active, ram = m.bus.ram;
  const target = a.furniture.find(f => f.cat === 'mueble_inodoro') || a.furniture.find(f => f.cat);
  const name = VOICE.objectNames[target.cat.slice(7)];
  // Revisa un rato largo: además de lo del principio, otra cosa sobre el mismo mueble.
  // (en cuanto habla del mueble, basta: seguir teletransportando al agente lo hacía caer debajo del piso de abajo, y con
  // el sprite 3 en $E9 la espera del haz del juego, $85FD, no termina nunca)
  const mid = new Set();
  for (let trial = 0; trial < 8 && !mid.has('objeto') && !mid.has(target.cat); trial++) {
    a.searching = null; a.furnitureSaid.delete(target);
    placeAgent(m, (target.x0 + target.x1) / 2, target.floor);
    an.queue = [];
    for (const fn of m.hooks.get(HOOKS.search)) fn(m);
    assert.ok(a.searching && a.searching.f === target, 'sabe qué mueble está revisando');
    for (let i = 0; i < 140; i++) { an.queue = []; placeAgent(m, (target.x0 + target.x1) / 2, target.floor); m.runFrame(); if (a.searching && a.searching.mid) break; }
    // el comentario de la mitad quedó en la cola en el último cuadro
    an.queue.forEach(q => mid.add(q.cat));
    if (a.searching) a.searching.mid = true;
  }
  assert.ok(mid.has('objeto') || mid.has(target.cat), `a mitad de la revisión habla del mueble (${[...mid]})`);
  // Termina sin nada o con una pieza: lo dice con el nombre del mueble.
  const said = [];
  for (let trial = 0; trial < 12; trial++) {
    a.searching = { f: target, frame: an.frame, mid: true };
    an.queue = [];
    for (const fn of m.hooks.get(trial % 2 ? HOOKS.piece : HOOKS.nothing)) fn(m);
    const q = an.queue.find(x => x.cat === 'objeto');
    if (q) {
      an.queue = [q];
      const before = an.spoken.length;
      let k = 0; while (an.spoken.length === before && k++ < 400) { an.queue = an.queue.filter(x => x.cat === 'objeto'); m.runFrame(); }
      if (an.talk && an.talk.cat === 'objeto') said.push(an.talk.text);
      quiet(m, an);
    }
  }
  assert.ok(said.length >= 2, `dijo ${said.length} frases con el mueble`);
  for (const text of said) assert.ok(text.includes(name), `"${text}" nombra ${name}`);
});

test('Muy enojado (furioso) tira chispas; enojado sólo humo', () => {
  const { m, an } = hostGame();
  an.mem.introduced = true;
  enter(m, an);
  frames(m, 150);
  quiet(m, an);
  an.mood.grudgeUntil = an.frame + 5000; an.mood.grudgeFury = false;
  frames(m, 30);
  assert.equal(an.moodName, 'enojado');
  assert.equal(an.fx.sparks.length, 0, 'enojado no tira chispas');
  an.mood.grudgeFury = true;
  frames(m, 20);
  assert.equal(an.moodName, 'furioso');
  assert.ok(an.fx.sparks.length >= 10, `${an.fx.sparks.length} chispas`);
  const sparkColors = new Set([1, 7, 8, 10]);
  assert.ok(an.fx.drawnSparks.length > 5 && an.fx.drawnSparks.every(([, , c]) => sparkColors.has(c)), 'se ven (blanco, amarillo, naranja, rojo)');
  // (dos chispas en el mismo píxel: se ve la última que se dibujó)
  const lastAt = new Map(an.fx.drawnSparks.map(([x, y, c]) => [y * 384 + x, c]));
  for (const [x, y] of an.fx.drawnSparks.slice(0, 5)) assert.equal(m.frontFrame[y * 384 + x], lastAt.get(y * 384 + x));
  // Caen y se apagan.
  const s = an.fx.sparks[0], vy = s.vy;
  frames(m, 1);
  assert.ok(s.vy > vy, 'la gravedad las tira para abajo');
  an.mood.grudgeUntil = -1; an.mood.ira = 0.1;
  frames(m, 40);
  assert.equal(an.fx.sparks.length, 0, 'tranquilo, no quedan chispas');
});
