// Tuerca y Nabla (src/game/cast.js), con Centinela, en partidas reales de la torre ampliada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, HOOKS, wrap, canShow, CLEF_ROWS, CLEF_SMALL_ROWS } from '../src/game/android.js';
import { voiceFor } from '../src/game/android-mood.js';
import {
  installCast, PROGRAMS, PROGRAM_TABLE, PREFIX, NABLA_MASK, NABLA_W, NABLA_H, TUERCA_ART, TUERCA_H, jumpEase,
  ATTACK, REPROGRAM_RANGE, HURT, GLITCH_FRAMES, HOSTS, HOST_MIX, HOST_MIN, HOST_WEIGHT,
} from '../src/game/cast.js';
import { installCrew } from '../src/game/crew.js';
import { AIM } from '../src/game/hands.js';
import { PAL } from '../src/graphics/vic2.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const W = PAL.VISIBLE_W;

// Partida con una sala nueva a la derecha del ascensor del arranque (con dos robots y lugar para Centinela); Tuerca y
// Nabla viven en esa sala si se pide.
function castGame({ tuerca = true, nabla = true, centinela = true, robots = 2, deadly = false, presented = true } = {}) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: !deadly });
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
// Hasta que hable `who` (devuelve lo que dijo; los ruiditos sin palabras no cuentan).
function untilSays(m, an, who, max = 1500) {
  for (let k = 0; k < max; k++) { m.runFrame(); if (an.talk && an.talk.who === who && !an.talk.sfx) return an.talk; }
  return null;
}

// La torre recién armada, con todos los personajes, sin tocar nada (games: cuántas partidas van; cambia la semilla).
function freshTower(games = 0) {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true });
  const st = installExpansion(m, {});
  st.games = games;
  const an = installAndroid(m, {});
  const cast = installCast(m, an, {});
  installCrew(m, an, cast, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const special = r => an.roomInfo(r).furniture.some(f => [0x15, 0x18, 0x19, 0x1A].includes(f.type));
  const rooms = st.rooms.filter(r => !special(r));
  const who = num => HOSTS.filter(w => (w === 'centinela' ? an.hosts : cast.hosts[w]).has(num));
  return { st, an, cast, rooms, who };
}

test('Los personajes, al azar y espaciados: en casi la mitad de las salas no hay nadie, en las otras casi siempre uno solo', () => {
  const { st, an, rooms, who } = freshTower();
  const count = rooms.map(r => who(r.number).length);
  const hist = k => count.filter(c => c === k).length;
  assert.equal(hist(5), 1, 'la barra completa, en una sola sala');
  assert.ok(count.every(c => c <= 2 || c === 5), 'si no es la barra, como mucho dos');
  // (De las otras: sin nadie, con uno y con dos, como dice HOST_MIX; con los que faltaban, algo menos vacías.)
  const rest = rooms.length - 1;
  assert.ok(Math.abs(hist(0) - rest * HOST_MIX[0]) <= HOSTS.length * HOST_MIN, `sin nadie: ${hist(0)} de ${rest}`);
  assert.ok(hist(1) > hist(2), `con uno: ${hist(1)}; con dos: ${hist(2)}`);
  assert.ok(count.reduce((a, b) => a + b, 0) / rooms.length < 1, 'menos de uno por sala, en promedio');
  for (const w of HOSTS) {
    const mine = rooms.filter(r => who(r.number).includes(w));
    assert.ok(mine.length >= HOST_MIN, `${w}: ${mine.length} salas`);
    if (w === 'centinela') assert.ok(mine.every(r => an.roomInfo(r).data.robots.length <= 3), 'Centinela: hasta 3 robots');
    if (w === 'nabla') assert.ok(mine.every(r => an.roomInfo(r).data.robots.length > 0), 'Nabla: donde hay robots');
  }
  assert.ok(st.rooms.filter(r => !rooms.includes(r)).every(r => !who(r.number).length), 'nadie en la sala de Elvin ni en las de claves');
  // Cada partida, otro reparto.
  const again = freshTower(5);
  const map = x => x.rooms.map(r => x.who(r.number).join('+')).join();
  assert.notEqual(map(again), map({ rooms, who }), 'otra partida, otro reparto');
  assert.ok(HOST_WEIGHT.centinela > HOST_WEIGHT.nabla && HOST_WEIGHT.tuerca > HOST_WEIGHT.pico, 'Centinela y Tuerca, más seguido');
});

test('Dibujos propios: Tuerca mide la mitad que el agente; Nabla es un triángulo invertido con un ojo en el medio', () => {
  assert.ok(TUERCA_ART.every(r => r.length === 7), '7 columnas de píxeles dobles');
  assert.equal(TUERCA_H, 16);
  assert.equal(TUERCA_ART[0].indexOf('a'), 3, 'la lucecita de la antena, arriba al medio');
  assert.ok(TUERCA_ART.some(r => r.includes('n')), 'una tuerca en el pecho');
  // Nabla: ancho arriba, una punta abajo, simétrico, con borde alrededor y relleno negro.
  assert.equal(NABLA_MASK.length, NABLA_H);
  assert.equal(NABLA_MASK[0].filter(Boolean).length, NABLA_W, 'arriba, todo el ancho');
  assert.equal(NABLA_MASK[NABLA_H - 1].filter(Boolean).length, 1, 'abajo, la punta');
  for (const row of NABLA_MASK) assert.deepEqual(row, row.slice().reverse(), 'simétrico');
  for (let y = 1; y < NABLA_H; y++) assert.ok(NABLA_MASK[y].filter(Boolean).length <= NABLA_MASK[y - 1].filter(Boolean).length);
  assert.equal(NABLA_MASK[7][11], 2, 'el ojo va en el medio del relleno');

  const { m, an, cast } = castGame();
  enter(m, cast);
  frames(m, 60);
  const T = cast.tuerca, N = cast.nabla, f = m.frontFrame;
  assert.ok(T && N, 'los dos en la sala');
  // Tuerca en la imagen: píxeles de su color en su lugar (si no está escondido detrás de un mueble).
  T.hidden = null; T.mode = 'idle';
  frames(m, 1);
  const box = (x0, y0, w, h) => { let k = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (f[(y + 35) * W + x + 32] === cast.colors.b) k++; return k; };
  assert.ok(box(Math.round(cast.tuerca.x) - 7, Math.round(cast.tuerca.y) - 15, 14, 16) >= 10, 'el cuerpo naranja de Tuerca');
  // Nabla: el relleno negro y el iris (rojo o claro) en el centro del ojo.
  const nx = Math.round(N.x) - 11, ny = Math.round(N.y + N.sink) - 10;
  let black = 0;
  for (let y = 0; y < NABLA_H; y++) for (let x = 0; x < NABLA_W; x++) if (f[(ny + y + 35 + Math.round(Math.sin((an.frame + N.phase) / 24))) * W + nx + x + 32] === 0) black++;
  assert.ok(black >= 40, `relleno negro (${black})`);
});

test('Tuerca no vuela: camina por las plataformas y salta entre ellas con arcos que no atraviesan ningún piso', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  enter(m, cast);
  const nav = cast.nav, solid = cast.info.grid.solid;
  assert.ok(nav.segs.length >= 4 && nav.jumps.some(j => j.length), 'plataformas y saltos');
  // Ningún salto pasa por adentro de una plataforma (el cuerpo de 14 x 16).
  for (const [a, list] of nav.jumps.entries()) for (const J of list) {
    const A = nav.segs[a], B = nav.segs[J.to], hh = (A.y + B.y) / 2 - J.top;
    for (let i = 1; i < 24; i++) {
      const p = i / 24, x = Math.round(J.xa + (J.xb - J.xa) * jumpEase(p, J.k)), y = Math.round(A.y + (B.y - A.y) * p - 4 * hh * p * (1 - p));
      for (let r = Math.floor((y - 15) / 8); r <= Math.floor(y / 8); r++) for (let c = Math.floor((x - 6) / 8); c <= Math.floor((x + 6) / 8); c++) {
        assert.ok(!solid[r][c], `salto ${a}->${J.to}: el cuerpo toca la fila ${r}, columna ${c}`);
      }
    }
  }
  assert.ok(nav.jumps.some((list, a) => list.some(J => nav.segs[J.to].y < nav.segs[a].y)), 'puede subir de piso (por el hueco de un ascensor)');
  // Lo mando a una plataforma a la que hay que saltar: llega, y en todo momento está parado en un piso o saltando.
  const T = cast.tuerca;
  const J = nav.jumps[T.seg][0] || nav.jumps.flat()[0];
  if (!nav.jumps[T.seg].length) { const s = nav.segs.find(x => nav.jumps[x.id].length); T.seg = s.id; T.x = s.x0; T.y = s.y; }
  const target = nav.jumps[T.seg][0];
  assert.ok(cast.goTo(target.to, nav.segs[target.to].x0 + 2, 1), 'hay camino');
  let jumped = false;
  for (let k = 0; k < 600; k++) {
    T.decided = an.frame;                                       // que no cambie de idea durante la prueba
    m.runFrame();
    if (T.jump) { jumped = true; continue; }
    const s = nav.segs[T.seg];
    assert.equal(Math.round(T.y), s.y, 'parado sobre su plataforma');
    assert.ok(T.x >= s.x0 - 0.01 && T.x <= s.x1 + 0.01, 'dentro de la plataforma');
    if (jumped && T.seg === target.to) break;
  }
  assert.ok(jumped, 'saltó');
  assert.equal(T.seg, target.to, 'llegó a la otra plataforma');
  void J;
});

test('Nabla flota despacio, como la esfera, y su ojo sigue al agente', () => {
  const { m, an, cast } = castGame({ tuerca: false, centinela: false });
  enter(m, cast);
  const N = cast.nabla;
  N.nextReprogram = Infinity;                                   // que no mire a un robot para reprogramarlo
  let px = N.x, py = N.y, fastest = 0, moved = 0;
  for (let k = 0; k < 400; k++) {
    m.runFrame();
    fastest = Math.max(fastest, Math.hypot(N.x - px, N.y - py));
    moved += Math.hypot(N.x - px, N.y - py);
    px = N.x; py = N.y;
  }
  assert.ok(fastest <= 0.45, `a lo sumo 0,4 píxeles por cuadro (${fastest.toFixed(2)})`);
  assert.ok(moved > 10, 'pero se mueve');
  for (const side of [-1, 1]) {
    N.lookAt = null;
    const near = () => placeAgent(m, Math.max(20, Math.min(290, N.x + side * 80)), 24);   // (sin salir de la sala)
    for (let k = 0; k < 40; k++) { near(); m.runFrame(); }
    // Hablando aparta la mirada (como las personas al empezar a hablar): se mira cuando termina.
    // (si en el medio se pone a decir otra frase, se espera de nuevo)
    for (let tries = 0; tries < 4; tries++) {
      for (let k = 0; k < 600 && an.talk && an.talk.who === 'nabla'; k++) { near(); m.runFrame(); }
      for (let k = 0; k < 30; k++) { near(); m.runFrame(); }
      if (!(an.talk && an.talk.who === 'nabla')) break;
    }
    assert.equal(Math.sign(N.look[0]), side, `mira hacia el agente (${side})`);
  }
});

test('Nabla se acerca al robot (el rayo sólo llega cerca) y le cambia el programa ($55/$56/$57, con un comienzo de $2212); el juego sigue', () => {
  const { m, cast, events, ram } = castGame({ tuerca: false, centinela: false });
  enter(m, cast);
  const N = cast.nabla;
  N.nextAttack = Infinity;                                      // sin ataques en esta prueba
  const list = cast.robots();
  assert.ok(list.length >= 1, 'hay robots');
  const r = list[0];
  ram[0x47] = 0xFF;                                             // los robots ya se mueven
  assert.ok(cast.reprogram(r.sprite, 'cazar'), 'sale a buscarlo');
  let e = null;
  for (let k = 0; k < 2000 && !e; k++) { m.runFrame(); e = events.find(x => x.type === 'cast-reprogram'); }
  assert.ok(e, 'reprogramó');
  assert.ok(e.distance <= REPROGRAM_RANGE + 16, 'de cerca (' + e.distance + ' píxeles)');
  const hunters = PROGRAMS.cazar.map(i => ram[PROGRAM_TABLE + i]);
  assert.ok(hunters.includes(e.entry), 'un programa de cazador de la tabla del juego');
  assert.equal(cast.programs.get(r.X), e.entry);
  // Muchos cambios seguidos: el bucle de la sala sigue y los robots siguen en la sala.
  let loops = 0;
  m.addHook(0x724C, () => loops++);
  for (let k = 0; k < 20; k++) {
    for (const x of cast.robots()) { ram[0x55 + x.X] = ram[PROGRAM_TABLE + (k * 7 + x.k) % 32]; ram[0x56 + x.X] = 1; ram[0x57 + x.X] = 0xFF; }
    frames(m, 150);
  }
  assert.ok(loops >= 2900, `el bucle de la sala sigue (${loops})`);
  for (const x of cast.robots()) assert.ok(x.x >= 0 && x.x <= 320 && x.y >= 0 && x.y <= 200, 'robot dentro de la sala');
  assert.ok(cast.robots().length >= 1);
});

test('Tuerca le da pistas al agente: nombra el mueble que tiene una pieza, con su voz y su nombre en el subtítulo', () => {
  const { m, an, cast, ram } = castGame({ nabla: false, centinela: false });
  enter(m, cast);
  const info = an.roomInfo(cast.room);
  const k = info.furniture.findIndex(f => f.cat && ![0x02, 0x15, 0x18, 0x19, 0x1A].includes(f.type));
  assert.ok(k >= 0, 'un mueble con nombre');
  ram[0x0400 + info.data.furnitureOffset + 4 * k + 3] = 7;      // la pieza 7 en ese mueble
  const name = VOICE.objectNames[info.furniture[k].cat.slice('mueble_'.length)];
  frames(m, 2);
  while (an.talk) m.runFrame();
  cast.pending = [];
  assert.ok(cast.hint(), 'tiene algo para decir');
  // (si el mueble está lejos, primero lo lleva hasta ahí: "¡Vení! ¡Seguime!")
  let t = null;
  for (let k = 0; k < 2500 && !t; k++) { m.runFrame(); if (an.talk && an.talk.who === 'tuerca' && /^pista/.test(an.talk.cat)) t = an.talk; }
  assert.ok(t, 'Tuerca habla');
  assert.ok(t.text.includes(name) && /pieza/.test(t.text), t.text);
  assert.ok(t.rows[0].startsWith('TUERCA: '), 'con su nombre');
  assert.ok(t.voice.tremolo, 'su voz (temblorosa)');
  assert.ok(t.rows.length <= 2, 'entra en el borde de abajo');
});

// Un mueble con nombre y lugar al costado, y dónde poner a Tuerca (en la misma plataforma, lejos) para que lo lleve.
function errandSetup() {
  const g = castGame({ nabla: false, centinela: false });
  const { m, an, cast, ram } = g;
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const info = an.roomInfo(cast.room), nav = cast.nav, T = cast.tuerca;
  let pick = null;
  info.furniture.forEach((f, k) => {
    if (pick || !f.cat || [0x02, 0x15, 0x18, 0x19, 0x1A].includes(f.type)) return;
    const seg = nav.segs.find(sg => nav.furnitureOn[sg.id].some(x => x.col === f.col && x.row === f.row));
    if (!seg) return;
    const l = 8 * f.col - 9, r = 8 * (f.col + f.w) + 9;
    if (l >= seg.x0 && l - seg.x0 >= 45) pick = { f, k, seg, spot: l, from: seg.x0 };
    else if (r <= seg.x1 && seg.x1 - r >= 45) pick = { f, k, seg, spot: r, from: seg.x1 };
  });
  assert.ok(pick, 'un mueble con lugar al costado');
  ram[0x0400 + info.data.furnitureOffset + 4 * pick.k + 3] = 7;                    // la tarjeta: la pieza 7
  frames(m, 2);
  while (an.talk) m.runFrame();
  cast.pending = [];
  cast.visit.hinted = new Set(info.furniture.filter(x => x !== pick.f).map(x => x.row * 40 + x.col));
  T.nextHint = Infinity;
  const other = nav.segs.find(sg => sg.y !== pick.seg.y && sg.x1 - sg.x0 > 30);   // el agente, en otro piso
  placeAgent(m, (other.x0 + other.x1) / 2, other.row);
  Object.assign(T, { seg: pick.seg.id, x: pick.from, y: pick.seg.y, route: [], goalSeg: pick.seg.id, goalX: pick.from, jump: null,
    nextJump: null, anticip: 0, take: null, hidden: null, mode: 'idle' });
  return { ...g, T, pick, name: VOICE.objectNames[pick.f.cat.slice('mueble_'.length)] };
}

test('Tuerca va hasta el mueble de la tarjeta (una pieza) y lo señala con la manito (flota sola, sin brazo)', () => {
  const { m, an, cast, events, T, pick, name } = errandSetup();
  const { f, spot } = pick;
  assert.ok(cast.hint(), 'tiene algo para decir');
  assert.ok(T.errand && T.mode === 'lleva', 'sale a mostrárselo');
  assert.equal(events.find(e => e.type === 'cast-errand').obj, f.cat);
  // "¡Vení! ¡Seguime!", camina hasta el costado del mueble y ahí lo señala.
  let seguime = false, k = 0;
  while (!events.some(e => e.type === 'cast-point') && k++ < 700) {
    m.runFrame();
    seguime = seguime || (an.talk && an.talk.cat === 'tuerca_seguime');
  }
  assert.ok(seguime, 'le dice que lo siga');
  assert.ok(events.find(e => e.type === 'cast-point').there, 'llegó');
  assert.ok(Math.abs(T.x - spot) < 2 && T.seg === pick.seg.id, `al lado del mueble (${T.x} / ${spot})`);
  m.runFrame();
  const fx = 8 * f.col + 4 * f.w, fy = 8 * f.row + 4, side = Math.sign(fx - T.x);
  assert.equal(T.arms, side > 0 ? 'aimR' : 'aimL', 'el brazo hacia el mueble');
  assert.equal(T.face, side, 'mirando al mueble');
  // La manito: flota sola (sin brazo, separada del cuerpo) y la punta del dedo queda más cerca del mueble que Tuerca;
  // en la imagen, del color de las manos de Tuerca y con su borde oscuro.
  for (let i = 0; i < 20; i++) m.runFrame();                                    // (ya salió volando del hombro)
  const h = T.handTip;
  assert.ok(h && Math.hypot(h.x - fx, h.y - fy) < Math.hypot(T.x - fx, T.y - 11 - fy) - 6, `el dedo apunta al mueble (${JSON.stringify(h)}; Tuerca en ${T.x}, ${T.y}; el mueble en ${fx}, ${fy})`);
  const img = m.frontFrame, at = (x, y) => img[(35 + y) * W + 32 + x];
  // (Del color de las manos o, si atrás hay algo de ese mismo color, como un mueble gris, de otro: blanco o gris claro.)
  assert.ok([cast.colors.s, 1, 15].includes(h.fill), `el color de la manito (${h.fill})`);
  assert.equal(at(h.x, h.y), h.fill, 'la punta del dedo, del color de la manito');
  let edge = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (at(h.x + x, h.y + y) === cast.colors.H) edge++;
  assert.ok(edge >= 3, `con el borde oscuro (${edge} píxeles)`);
  // Entre el hombro y la mano hay aire: sin brazo.
  const sh = h.shoulder, n = Math.ceil(Math.hypot(h.x - sh.x, h.y - sh.y));
  let gap = 0;
  for (let i = 1; i < n; i++) {
    const c = at(Math.round(sh.x + (h.x - sh.x) * i / n), Math.round(sh.y + (h.y - sh.y) * i / n));
    if (c !== cast.colors.s && c !== cast.colors.H) gap++;
  }
  assert.ok(gap >= 1, `la mano flota separada del cuerpo (${gap} píxeles de aire)`);
  // Y le dice la pista señalando, quieto (no se va hasta terminar).
  let t = null; k = 0;
  while (!t && k++ < 900) { m.runFrame(); if (an.talk && an.talk.who === 'tuerca' && an.talk.cat === 'pista') t = an.talk; }
  assert.ok(t && t.text.includes(name), 'la pista: ' + (t && t.text));
  const x0 = T.x;
  let pointing = 0;
  for (let i = 0; i < 90; i++) { m.runFrame(); if (T.arms === 'aimR' || T.arms === 'aimL') pointing++; }
  assert.ok(pointing > 80 && Math.abs(T.x - x0) < 1, `señala mientras habla (${pointing}), quieto`);
  assert.ok(events.some(e => e.type === 'cast-hint'));
});

test('Si camina para el otro lado mientras señala, la manito sigue del lado de lo que señala', () => {
  const { m, an, cast, T } = errandSetup();
  for (const dir of [1, -1]) {
    // Quieta en su lugar (sin irse a ayudar al agente, que está en otro piso), señalando.
    Object.assign(T, { route: [], goalSeg: T.seg, goalX: T.x, jump: null, nextJump: null, anticip: 0, mode: 'idle', pointStay: an.frame + 1000 });
    cast.pointAt(T.x + 90 * dir, T.y - 11, 200);
    frames(m, 12);                                                                // (ya salió volando del hombro)
    // Sale caminando para el otro lado (sigue al agente, por ejemplo): mira para allá, pero la mano no se da vuelta.
    T.face = -dir;
    m.runFrame();
    assert.equal(T.face, -dir, 'mira para el otro lado');
    assert.equal(T.arms, dir > 0 ? 'aimR' : 'aimL', `la mano del lado de lo que señala (${dir})`);
    assert.ok(Math.sign(T.handTip.x - T.x) === dir && Math.abs(T.handTip.x - T.x) >= 6, `el dedo, del lado de lo que señala (${dir}: ${T.handTip.x} / ${T.x})`);
    T.point = 0;
    frames(m, 3);
  }
});

test('Si se asusta en el camino (se esconde), deja el mandado y la pista queda para otra vez', () => {
  const { m, cast, T, pick } = errandSetup();
  assert.ok(cast.hint() && T.errand, 'sale a mostrárselo');
  frames(m, 20);
  cast.kit.hide(T, { x: T.x + 20, y: T.y - 8 });
  frames(m, 2);
  assert.ok(!T.errand, 'deja el mandado');
  assert.ok(!cast.visit.hinted.has(pick.f.row * 40 + pick.f.col), 'el mueble queda para otra pista');
});

// Pedido del usuario: "cuando algún objeto se terminó de buscar y desapareció los robots asuman que ese objeto ya se
// juntó, o sea que no está más y no pueden señalarlo o hablar de ese objeto". (Lo que se acuerdan de él, sí: "había".)
test('Un mueble que ya se revisó y desapareció ya no está: Tuerca no lo lleva, no lo señala y no habla de él', () => {
  const { m, an, cast, events, T, pick, name, ram } = errandSetup();
  const info = an.roomInfo(cast.room), at = 0x0400 + info.data.furnitureOffset + 4 * pick.k + 3, f = pick.f;
  const fx = 8 * f.col + 4 * f.w, fy = 8 * f.row + 4;
  // Las frases que hablan del mueble como si estuviera: las pistas, qué es (y para qué sirve), "¿todavía revisando...?".
  const KIND = new Map(VOICE.objectTemplates.map(t => [`ot-${t.id}+`, t.kind]));
  const asIfThere = u => /^pista|_objeto$/.test(u.cat) || String(u.id).startsWith('desc-')
    || an.PRESENT_KINDS.has([...KIND].find(([p]) => String(u.id).startsWith(p))?.[1]);
  // Sale a mostrárselo y, en el camino, el agente lo termina de revisar: el juego le pone $F0 y lo borra.
  assert.ok(cast.hint() && T.errand, 'sale a mostrárselo');
  frames(m, 20);
  ram[at] = 0xF0;
  m.runFrame();                                                                  // (el contenido se lee una vez por cuadro)
  assert.ok(an.isGone(f), 'ya no está');
  const said = [];
  for (let k = 0; k < 600; k++) { m.runFrame(); if (an.talk && an.talk.who === 'tuerca' && !said.includes(an.talk)) said.push(an.talk); }
  assert.ok(!T.errand, 'deja el mandado');
  assert.ok(!events.some(e => e.type === 'cast-point' || e.type === 'cast-hint'), 'no lo señala ni da la pista');
  assert.ok(!said.some(u => asIfThere(u) && u.text.includes(name)), `no habla de él como si estuviera (${said.map(u => u.text).join(' / ')})`);
  // Las frases: ni la pista ni qué es; lo que había adentro, sí (ya se juntó).
  assert.equal(an.objectLineFor('pista_pieza', f), null, 'la pista');
  assert.equal(an.objectLineFor('que_es', f, 'tuerca'), null, 'qué es');
  assert.deepEqual(an.describe('tuerca', f), [], 'de qué color y para qué sirve');
  assert.ok(an.objectLineFor('tenia_pieza', f, 'tuerca'), 'lo que había adentro, sí');
  ram[at] = 7;
  m.runFrame();
  assert.ok(an.objectLineFor('pista_pieza', f) && an.describe('tuerca', f).length, 'mientras está, sí');

  // Lo está señalando (quieto, con la estrellita) y se borra: baja la mano (la retirada del gesto) y sin la estrellita.
  Object.assign(T, { route: [], goalSeg: T.seg, goalX: T.x, jump: null, nextJump: null, anticip: 0, mode: 'idle' });
  cast.pointAt(fx, fy, 300, true, f);
  T.pointStay = an.frame + 300;
  frames(m, 20);
  assert.ok(an.frame < T.point && T.pointAt.f === f && T.pointAt.star, 'lo señala');
  ram[at] = 0xF0;
  m.runFrame();
  assert.ok(T.point <= an.frame + AIM.back && !T.pointAt.f && !T.pointAt.star && !T.pointStay, 'baja la mano');
  frames(m, AIM.back + 1);
  assert.ok(an.frame >= T.point, 'ya no señala');
  // Y a un mueble que ya no está no lo señala.
  cast.pointAt(fx, fy, 300, true, f);
  assert.ok(an.frame >= T.point, 'no lo señala');

  // Lo que iba a decir de él (esperando su turno) y se borra antes: no lo dice. Y si ya no está, ni lo piensa.
  ram[at] = 7;
  m.runFrame();
  while (an.talk) m.runFrame();
  cast.pending = [];
  const utt = an.describe('tuerca', f)[0];
  assert.ok(cast.kit.queue('tuerca', utt, { delay: 40, about: f }), 'lo va a decir');
  ram[at] = 0xF0;
  let heard = false;
  for (let k = 0; k < 150; k++) { m.runFrame(); if (an.talk && an.talk.text === utt.text) heard = true; }
  assert.ok(!heard, 'no lo dice');
  assert.ok(!cast.pending.some(q => q.about === f), 'se olvida');
  assert.equal(cast.kit.queue('tuerca', utt, { about: f }), false, 'ni lo piensa');

  // Y el que el agente está revisando ahora (la pose de revisar, $3F = $0F), tampoco: ya lo sabe y, cuando termine, se
  // borra.
  ram[at] = 7;
  m.runFrame();
  cast.visit.hinted.delete(f.row * 40 + f.col);
  const pose = ram[0x3F], n = events.length;
  an.lastSearch = f;
  ram[0x3F] = 0x0F;
  assert.ok(an.beingSearched(f), 'lo está revisando');
  cast.hint();
  assert.ok(!T.errand && !events.slice(n).some(e => e.type === 'cast-errand'), 'no se lo muestra');
  assert.ok(!cast.pending.some(q => q.about === f || (q.utt && String(q.utt.text).includes(name))), 'ni se lo dice');
  ram[0x3F] = pose;
  assert.ok(!an.beingSearched(f), 'ya no lo revisa');
});

test('Escena: Centinela le ordena a Tuerca que ataque; Tuerca no quiere, hablan por turnos y "avanza" lo acerca al agente', () => {
  const { m, an, cast } = castGame({ nabla: false });
  an.callNabla = () => false;                                   // sin llamar a Nabla (eso se prueba aparte)
  enter(m, cast);
  cast.visit.sceneAt = -1;                                      // sin la escena que elige sola al entrar
  cast.tuerca.nextHint = Infinity;
  frames(m, 1);
  if (cast.scene) cast.scene = null;
  assert.ok(an.active, 'Centinela está');
  const T = cast.tuerca, s = cast.nav.segs.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
  placeAgent(m, s.x0 + 10, s.row);
  T.seg = s.id; T.x = s.x1; T.y = s.y; T.route = []; T.goalSeg = s.id; T.goalX = s.x1; T.jump = null;
  frames(m, 2);
  while (an.talk || an.script) m.runFrame();
  assert.ok(cast.playScene('orden', 0), 'empieza la escena');
  const lines = VOICE.castScenes.orden[0];
  const said = [];
  let advanced = null;
  for (let k = 0; k < 4000 && cast.scene; k++) {
    const before = an.talk;
    m.runFrame();
    if (an.talk && an.talk !== before && an.talk.cat === 'e-orden') {
      said.push(an.talk.who);
      if (an.talk.text === lines.find(l => l.act === 'avanza').text) advanced = { x: T.x, frame: an.frame };
    }
    if (advanced && an.frame === advanced.frame + 120) advanced.after = T.x;
  }
  assert.deepEqual(said, lines.map(l => l.who), 'cada renglón lo dice quien corresponde, en orden');
  assert.ok(said.includes('tuerca') && said.includes('centinela'));
  assert.ok(advanced && advanced.after !== undefined, 'llegó a "avanza"');
  const agentX = an.agentState().x;
  assert.ok(Math.abs(advanced.after - agentX) < Math.abs(advanced.x - agentX) - 8, 'se acercó al agente (despacito)');
  assert.ok(Math.abs(advanced.after - agentX) >= 14, 'pero sin tocarlo');
});

test('Tres voces distintas: Centinela (Raúl), Tuerca (Sabina, aguda y temblorosa) y Nabla (Raúl grave y metálico)', () => {
  const lines = JSON.parse(JSON.stringify(VOICE.castScenes));
  for (const scenes of Object.values(lines)) for (const s of scenes) for (const l of s) {
    assert.ok(VOICE.clips[l.clip], `grabación de "${l.text}"`);
    // con la banda (src/game/crew.js) y la barra de Bulón (src/game/barra.js)
    assert.ok(['centinela', 'tuerca', 'nabla', 'pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno'].includes(l.who), l.who);
  }
  const rand = () => 0.99;
  const t = voiceFor('neutral', 'tuerca_pista', rand, 'tuerca'), n = voiceFor('neutral', 'nabla_frase', rand, 'nabla');
  const c = voiceFor('neutral', 'vigilar', rand, 'centinela');
  assert.ok(t.tremolo && !n.tremolo, 'Tuerca tiembla');
  assert.ok(n.ring && !t.ring && !c.ring, 'Nabla suena metálico (modulación en anillo)');
  assert.ok(t.pitch > c.pitch && n.pitch < c.pitch + 0.01, 'Tuerca más aguda');
  // Nabla habla poco: frases de una a cinco palabras.
  for (const cat of Object.keys(VOICE.categories).filter(k => k.startsWith('nabla_'))) {
    for (const e of VOICE.categories[cat]) assert.ok(e.text.split(' ').length <= 5, `"${e.text}"`);
  }
  for (const s of VOICE.castScenes.mando) for (const l of s) if (l.who === 'nabla') assert.ok(l.text.split(' ').length <= 4, l.text);
});

test('Nabla quiere reprogramar a Tuerca y Tuerca se planta: vapor chiquito, chispas, y ningún robot cambia', () => {
  const { m, an, cast, events } = castGame({ centinela: false });
  enter(m, cast);
  while (an.talk) m.runFrame();
  cast.pending = [];
  assert.ok(cast.playScene('nabla_tuerca', 0), 'empieza');
  let beam = false, puffs = 0, sparks = 0, angry = false;
  for (let k = 0; k < 3000 && cast.scene; k++) {
    m.runFrame();
    if (cast.nabla.beam && cast.nabla.beam.kind === 'tuerca') beam = true;
    if (cast.tuerca.mood === 'enojado') angry = true;
    puffs = Math.max(puffs, an.fx.puffs.filter(p => p.small).length);
    sparks = Math.max(sparks, an.fx.sparks.length);
  }
  assert.ok(beam, 'el rayo va hacia Tuerca');
  assert.ok(angry, 'Tuerca se enoja (la única vez)');
  assert.ok(puffs >= 1, 'echa vapor chiquito');
  assert.ok(sparks >= 1, 'el rayo rebota en chispas');
  assert.ok(!events.some(e => e.type === 'cast-reprogram'), 'no reprogramó a nadie');
});

test('Contento, Tuerca suelta claves de sol más chiquitas; Nabla enojado echa vapor oscuro', () => {
  const { m, an, cast } = castGame({ centinela: false });
  enter(m, cast);
  cast.tuerca.hidden = null; cast.tuerca.mode = 'idle';
  an.happen('piece');
  let small = 0, dark = 0;
  for (let k = 0; k < 120; k++) {
    m.runFrame();
    small = Math.max(small, an.fx.notes.filter(n => n.small).length);
    dark = Math.max(dark, an.fx.puffs.filter(p => p.dark).length);
  }
  assert.equal(cast.tuerca.mood, 'contento');
  assert.ok(small >= 1, 'claves de sol chiquitas');
  assert.ok(dark >= 1, 'vapor oscuro de Nabla');
});

test('Siesta: Nabla se duerme (ojo cerrado, "Z") y Tuerca, que no se duerme, aprovecha para hablar', () => {
  const { m, an, cast, ram } = castGame({ centinela: false });
  cast.mem.presented = cast.mem.met = true;                     // ya se conocen
  enter(m, cast);
  while (an.talk) m.runFrame();
  cast.pending = [];
  for (const fn of m.hooks.get(HOOKS.snooze)) fn(m);           // siesta aceptada en la terminal
  ram[0x47] = 0x40;
  const said = [];
  for (let k = 0; k < 400; k++) {
    m.runFrame();
    if (ram[0x47] === 0xFF) ram[0x47] = 0x40;                  // que dure
    if (an.talk && an.talk.who === 'tuerca' && said[said.length - 1] !== an.talk.text) said.push(an.talk.text);
  }
  assert.ok(cast.nabla.asleep, 'Nabla dormido');
  assert.ok(cast.nabla.lid > 0.9, 'el ojo cerrado');
  assert.equal(cast.sleepers().length, 1, 'le salen "Z"');
  assert.ok(said.some(s => VOICE.categories.tuerca_siesta.some(e => e.text === s)), `Tuerca: ${said.join(' / ')}`);
  assert.ok(!cast.nabla.beam, 'dormido no reprograma');
  ram[0x47] = 0xFF;
  frames(m, 5);
  assert.ok(!cast.nabla.asleep, 'se despierta con los robots');
  assert.ok(an.frame < cast.nabla.angryUntil, 'y enojado');
});

test('Sin Centinela en la sala, Tuerca y Nabla hablan igual (voz y subtítulo) y el canal se libera', () => {
  const { m, an, cast } = castGame({ centinela: false });
  enter(m, cast);
  assert.ok(!an.active, 'Centinela no está');
  const t = untilSays(m, an, 'nabla', 600) || untilSays(m, an, 'tuerca', 2000);
  assert.ok(t, 'alguno habla');
  m.runFrame();
  const f = m.frontFrame;
  let lit = 0;
  for (let y = 240; y < 262; y++) for (let x = 0; x < W; x++) if (f[y * W + x] === (t.who === 'tuerca' ? 13 : 10)) lit++;
  assert.ok(lit > 20, 'subtítulo con su color');
  let k = 0; while (an.talk === t && k++ < 1000) m.runFrame();
  assert.notEqual(an.talk, t, 'termina la frase');
});

test('Los subtítulos de los tres entran en dos renglones (con el nombre de quien habla) y con las letras del juego', () => {
  for (const scenes of Object.values(VOICE.castScenes)) for (const s of scenes) for (const l of s) {
    const text = PREFIX[l.who] + l.text;
    assert.ok(wrap(text).length <= 2, text);
    assert.ok([...text.toUpperCase()].every(canShow), text);
  }
  for (const [cat, list] of Object.entries(VOICE.categories)) {
    const who = cat.startsWith('tuerca_') ? 'tuerca' : cat.startsWith('nabla_') ? 'nabla' : null;
    if (!who) continue;
    for (const e of list) assert.ok(wrap(PREFIX[who] + e.text).length <= 2, e.text);
  }
  for (const t of VOICE.objectTemplates.filter(x => x.who === 'tuerca')) {
    for (const name of Object.values(VOICE.objectNames)) assert.ok(wrap(PREFIX.tuerca + t.text.replace('{obj}', name)).length <= 2, t.text);
  }
});

test('Tuerca no le habla al agente antes de presentarse: se sorprende ("¿Un humano?") y después "Psst... ¡Psst! Acá abajo."', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  enter(m, cast);
  const first = untilSays(m, an, 'tuerca', 1500);
  assert.ok(first, 'habla');
  assert.ok(VOICE.categories.tuerca_desconocido.some(e => e.text === first.text), `primero se sorprende: "${first.text}"`);
  assert.ok(!cast.mem.met, 'todavía no le habló al agente');
  let k = 0; while (an.talk === first && k++ < 600) m.runFrame();
  const next = untilSays(m, an, 'tuerca', 1500);
  assert.equal(next && next.text, VOICE.castScenes.presentacion_tuerca[0][0].text);
  assert.ok(cast.mem.presented && cast.mem.met);
});

test('Al salir de la sala se van y se callan; en salas sin ellos no hay nadie', () => {
  const { m, an, cast } = castGame();
  enter(m, cast);
  assert.ok(cast.tuerca && cast.nabla);
  for (const fn of m.hooks.get(HOOKS.roomSwitch)) fn(m);
  assert.equal(cast.room, null);
  assert.equal(cast.tuerca, null);
  assert.ok(!an.talk, 'nadie habla');
  assert.ok(!an.castLock);
  const empty = castGame({ tuerca: false, nabla: false });
  enter(empty.m, empty.cast);
  assert.ok(!empty.cast.tuerca && !empty.cast.nabla);
  assert.ok(!empty.an.castLock, 'Centinela habla como siempre');
});

// Un lugar del mismo piso del agente (o del más cercano), lejos de x (para esquivar).
function farSpot(cast, an, x) {
  const ag = an.agentState();
  const segs = cast.nav.segs.slice().sort((a, b) => Math.abs(a.row - ag.row) - Math.abs(b.row - ag.row));
  for (const s of segs) for (const sx of [s.x0, s.x1]) if (Math.abs(sx - x) > 50) return { x: sx, row: s.row };
  return null;
}

test('Nabla ataca al agente con aviso ("!", el ojo que se carga y la mira): si se mueve lo esquiva; si no, le da (y titila)', () => {
  const { m, an, cast, events, ram } = castGame({ tuerca: false, centinela: false });
  enter(m, cast);
  const N = cast.nabla;
  N.nextAttack = N.nextReprogram = Infinity;
  ram[0x47] = 0xFF;
  // 1) Se mueve durante el aviso: lo esquiva.
  assert.ok(cast.attack('agent'), 'empieza');
  assert.ok(an.fx.emotes.some(e => e.text === '!'), 'el "!" de alerta arriba de Nabla');
  const aim = N.beam.aim;
  frames(m, 10);
  const spot = farSpot(cast, an, aim.x);
  for (let k = 0; k < ATTACK.end && !events.some(e => e.type === 'cast-miss' || e.type === 'cast-hit'); k++) {
    placeAgent(m, spot.x, spot.row);
    m.runFrame();
  }
  assert.ok(events.some(e => e.type === 'cast-miss'), 'lo esquivó');
  frames(m, ATTACK.end);
  // 2) Se queda quieto: le da. Con "los robots no matan" no se muere, pero titila como cuando lo toca un robot.
  const before = [0x28, 0x29, 0x2A].map(r => m.vic.regs[r]);
  assert.ok(cast.attack('agent'));
  let flashed = false;
  for (let k = 0; k < ATTACK.end && !events.some(e => e.type === 'cast-hit'); k++) m.runFrame();
  const hit = events.find(e => e.type === 'cast-hit');
  assert.ok(hit && !hit.lethal, 'le dio, sin matarlo');
  for (let k = 0; k < 20; k++) { m.runFrame(); if ([0x28, 0x29, 0x2A].some((r, i) => m.vic.regs[r] !== before[i])) flashed = true; }
  assert.ok(flashed, 'el agente titila');
  frames(m, 40);
  assert.deepEqual([0x28, 0x29, 0x2A].map(r => m.vic.regs[r]), before, 'y vuelve a sus colores');
  assert.equal(ram[0x43], 0, 'vivo');
});

test('Con "los robots no matan" apagado, el rayo de Nabla mata como el choque con un robot ($9517 -> $95C0)', () => {
  const { m, cast, events, ram } = castGame({ tuerca: false, centinela: false, deadly: true });
  enter(m, cast);
  const N = cast.nabla;
  N.nextAttack = N.nextReprogram = Infinity;
  ram[0x47] = 0xFF;
  assert.ok(cast.attack('agent'));
  let dead = false;
  for (let k = 0; k < ATTACK.end + 20 && !dead; k++) { m.runFrame(); dead = ram[0x43] === 1; }
  assert.ok(events.some(e => e.type === 'cast-hit' && e.lethal), 'le dio');
  assert.ok(dead, 'murió como cuando lo toca un robot ($43 = 1)');
});

test('Si Tuerca ayuda al agente y está cerca, Nabla le dispara: titila y se desintegra como el agente, se rearma, se marea y llora', () => {
  const { m, an, cast, events, ram } = castGame({ centinela: false });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const T = cast.tuerca, N = cast.nabla;
  N.nextAttack = N.nextReprogram = Infinity;
  ram[0x47] = 0xFF;
  cast.visit.enter = an.frame - 400;
  cast.visit.sceneAt = -1;
  while (an.talk) m.runFrame();
  // Tuerca en la plataforma más cerca de Nabla, recién ayudó al agente.
  const dist = s => Math.hypot(Math.max(s.x0, Math.min(s.x1, N.x)) - N.x, s.y - 8 - N.y);
  const s = cast.nav.segs.reduce((a, b) => (dist(b) < dist(a) ? b : a));
  Object.assign(T, { seg: s.id, x: Math.max(s.x0, Math.min(s.x1, N.x)), y: s.y, route: [], goalSeg: s.id, jump: null, hidden: null, mode: 'help' });
  T.goalX = T.x;
  T.decided = an.frame + 1e6;                                     // que se quede ahí
  let hurt = false;
  for (let k = 0; k < 400 && !hurt; k++) { T.helpedAt = an.frame; m.runFrame(); hurt = !!T.hurt; }
  assert.ok(events.some(e => e.type === 'cast-attack' && e.target === 'tuerca'), 'Nabla le apunta');
  assert.ok(hurt, 'le dio');
  // Titila (los colores del agente electrocutado) y se desintegra: menos píxeles a la mitad.
  const count = () => {
    const f = m.frontFrame;
    let n = 0;
    for (let y = -16; y <= 2; y++) for (let x = -9; x <= 9; x++) {
      const c = f[(Math.round(T.y) + y + 35) * W + Math.round(T.x) + x + 32];
      if (c === 15 || c === 12 || c === 1 || c === 11) n++;
    }
    return n;
  };
  frames(m, 6);
  const solid = count();
  while (T.hurt && T.hurt.t < HURT.electro + 40) m.runFrame();
  const dissolved = count();
  assert.ok(dissolved < solid * 0.7, 'se desintegra (' + solid + ' -> ' + dissolved + ' píxeles)');
  // Mareado y después llorando: lágrimas que caen.
  let tears = 0, line = null;
  while (T.hurt) {
    m.runFrame();
    tears = Math.max(tears, an.fx.drops.filter(d => d.kind === 'tear').length);
    if (an.talk && an.talk.who === 'tuerca') line = line || an.talk.text;
  }
  assert.ok(tears >= 3, 'lágrimas');
  assert.ok(VOICE.categories.tuerca_llora.some(e => e.text === line), 'llora: "' + line + '"');
  assert.equal(T.mode, 'hide', 'y se va a esconder de Nabla');
  assert.ok(cast.mem.zapped >= 1, 'se acuerda');
});

test('El rayo de un robot que le pasa por encima también lastima a Tuerca (y se queja)', () => {
  const { m, an, cast, ram } = castGame({ nabla: false, centinela: false });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const T = cast.tuerca, regs = m.vic.regs;
  // El rayo (sprite 0, dibujo $14, ensanchado) a la altura de Tuerca.
  const sx = Math.round(T.x) + 24 - 12, sy = Math.round(T.y) + 51 - 10;
  m.vic.write(0x15, regs[0x15] | 1);
  m.vic.write(0x00, sx & 0xFF);
  m.vic.write(0x10, (regs[0x10] & ~1) | (sx > 255 ? 1 : 0));
  m.vic.write(0x01, sy);
  m.vic.write(0x1D, regs[0x1D] | 1);
  ram[0x43F8] = 0x14;
  assert.ok(cast.robotZapHits(), 'lo toca');
  m.vic.write(0x15, regs[0x15] & ~1);
  assert.ok(!cast.robotZapHits(), 'sin rayo, nada');
  while (an.talk) m.runFrame();
  assert.ok(cast.hurtTuerca('robot'));
  let said = null;
  while (T.hurt) { m.runFrame(); if (an.talk && an.talk.who === 'tuerca') said = said || an.talk.text; }
  assert.ok(VOICE.categories.tuerca_robot_rayo.some(e => e.text === said), '"' + said + '"');
});

test('Nabla reprograma a Centinela: amable con el agente y con la banda de todos los colores; después "?", "#@$%!" y furioso', () => {
  const { m, an, cast } = castGame({ tuerca: false });
  enter(m, cast);
  assert.ok(an.active, 'Centinela está');
  cast.nabla.nextAttack = cast.nabla.nextReprogram = Infinity;
  frames(m, 2);
  while (an.talk || an.script) m.runFrame();
  assert.ok(cast.glitchCentinela(), 'lo reprogramó');
  assert.ok(an.forced && an.moodName === 'contento', 'contento a la fuerza');
  const lines = VOICE.castScenes.reprogramado.flat().filter(l => l.who === 'centinela').map(l => l.text)
    .concat(VOICE.categories.reprogramado.map(e => e.text));
  const bands = new Set(), signs = new Set();
  let friendly = null;
  for (let k = 0; k < GLITCH_FRAMES + 200; k++) {
    m.runFrame();
    if (an.forced) bands.add(m.vic.regs[0x2E] & 15);
    if (an.talk && an.talk.who === 'centinela' && lines.includes(an.talk.text)) friendly = friendly || an.talk.text;
    for (const e of an.fx.emotes) signs.add(e.text);
  }
  assert.ok(friendly, 'dijo algo amable');
  assert.ok(bands.size >= 4, 'la banda cambia de color (' + [...bands] + ')');
  assert.ok(!an.forced, 'se le pasó');
  assert.ok(signs.has('?') && signs.has('#@$%!'), 'no entiende y después insulta (' + [...signs] + ')');
  assert.ok(['furioso', 'enojado'].includes(an.moodName), 'enojado (' + an.moodName + ')');
  assert.equal(cast.mem.glitched, 1, 'se acuerdan');
});

test('Las claves de sol son más chiquitas: la de Centinela de 4 x 7 y la de Tuerca de 3 x 6', () => {
  assert.equal(CLEF_ROWS.length, 7);
  assert.ok(CLEF_ROWS.every(r => r.length === 4));
  assert.equal(CLEF_SMALL_ROWS.length, 6);
  assert.ok(CLEF_SMALL_ROWS.every(r => r.length === 3));
});

test('Escenas con renglones opcionales: sin Tuerca en la sala, la escena sigue sin su renglón', () => {
  const { m, an, cast } = castGame({ tuerca: false });
  enter(m, cast);
  cast.visit.sceneAt = -1;
  cast.nabla.nextAttack = cast.nabla.nextReprogram = Infinity;
  frames(m, 1);
  if (cast.scene) cast.scene = null;
  while (an.talk || an.script) m.runFrame();
  assert.ok(cast.playScene('erra', 0), 'empieza');
  const said = [];
  for (let k = 0; k < 3000 && cast.scene; k++) {
    const before = an.talk;
    m.runFrame();
    if (an.talk && an.talk !== before && an.talk.cat === 'e-erra') said.push(an.talk.who);
  }
  assert.deepEqual(said, VOICE.castScenes.erra[0].filter(l => !l.opt).map(l => l.who));
});

test('Símbolos de historieta: con miedo le saltan gotitas de sudor y corriendo levanta polvo', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const T = cast.tuerca;
  T.mood = 'miedo'; T.moodUntil = an.frame + 200;
  let sweat = 0;
  for (let k = 0; k < 60; k++) { m.runFrame(); sweat = Math.max(sweat, an.fx.drops.filter(d => d.kind === 'sweat').length); }
  assert.ok(sweat >= 1, 'gotitas de sudor');
  // En la plataforma más larga, de una punta a la otra, corriendo.
  const s = cast.nav.segs.reduce((x, y) => (y.x1 - y.x0 > x.x1 - x.x0 ? y : x));
  Object.assign(T, { seg: s.id, x: s.x0, y: s.y, jump: null, hidden: null, route: [], goalSeg: s.id, goalX: s.x0 });
  T.decided = an.frame + 1e6;
  assert.ok(cast.goTo(s.id, s.x1, 1.4));
  let dust = 0;
  for (let k = 0; k < 40; k++) { m.runFrame(); dust = Math.max(dust, an.fx.puffs.filter(p => p.dust).length); }
  assert.ok(dust >= 1, 'polvo');
});

test('Escondido, el mueble lo tapa sólo donde tiene dibujo (es transparente en los huecos) y se asoma por arriba o por los costados', () => {
  const { m, an, cast } = castGame({ nabla: false, centinela: false });
  cast.mem.presented = cast.mem.met = true;
  enter(m, cast);
  const T = cast.tuerca;
  T.nextHint = Infinity;
  cast.visit.sceneAt = -1;
  frames(m, 2);
  // Una plataforma con muebles: Tuerca en una punta, y algo que le da miedo en la otra.
  const segs = cast.nav.segs.filter(x => cast.nav.furnitureOn[x.id].length);
  assert.ok(segs.length, 'hay muebles donde pararse');
  const styles = new Set();
  for (const s of segs) {
    Object.assign(T, { seg: s.id, x: s.x0, y: s.y, jump: null, hidden: null, route: [], goalSeg: s.id, goalX: s.x0, mode: 'idle' });
    T.decided = an.frame + 1e6;
    for (const from of [{ x: s.x0 - 60, y: s.y }, { x: s.x1 + 60, y: s.y }]) {
      cast.hideTuerca(from);
      let k = 0;
      while (!T.hidden && k++ < 600 && T.hideBehind) m.runFrame();
      if (!T.hidden) continue;
      styles.add(T.hidden.style);
      const H = T.hidden, f = H.f, x0 = 8 * f.col, x1 = 8 * (f.col + f.w), y0 = 8 * f.row, y1 = 8 * (f.row + f.h);
      // Durante un ciclo de asomarse: los píxeles del mueble nunca quedan tapados por Tuerca; asomado se lo ve más.
      let least = Infinity, most = 0;
      for (let t = 0; t < 160; t++) {
        Object.assign(an.fx, { puffs: [], drops: [], notes: [], sparks: [], emotes: [] });   // sólo el dibujo de Tuerca
        m.runFrame();
        const fr = m.frontFrame, raw = m.vic.frame, bg = m.vic.regs[0x21] & 15;
        for (let y = Math.max(y0, Math.round(T.y) - 40); y < y1; y++) for (let x = x0; x < x1; x++) {
          const i = (y + 35) * W + x + 32;
          if (raw[i] !== bg) assert.equal(fr[i], raw[i], `el mueble tapa a Tuerca (${x}, ${y})`);
        }
        let shown = 0;
        for (let y = Math.round(T.y) - 40; y <= Math.round(T.y); y++) for (let x = Math.round(T.x) - 20; x <= Math.round(T.x) + 20; x++) {
          const i = (y + 35) * W + x + 32;
          if (y >= 0 && x >= 0 && fr[i] !== raw[i]) shown++;
        }
        least = Math.min(least, shown); most = Math.max(most, shown);
      }
      assert.ok(most > least + 8, `se asoma (${H.style}: ${least} -> ${most} píxeles a la vista)`);
      T.hidden = null; T.hideBehind = null; T.mode = 'idle';
    }
  }
  assert.ok(styles.size >= 1, 'se escondió');
  assert.ok([...styles].every(x => ['top', 'left', 'right'].includes(x)), [...styles].join(', '));
});

test('Sin Centinela, las combinaciones de teclas (el perdón y el antojo) las dice otro de la sala, con su voz', () => {
  const { m, an, cast } = castGame({ centinela: false, nabla: false });
  cast.mem.met = true; cast.mem.presented = true;                                     // (ya se presentó)
  enter(m, cast);
  frames(m, 90);
  // (Como en la de Centinela: se buscan probando, no se escriben.)
  const hits = [];
  for (let i = 0; i < 1000; i++) {
    const code = String(i).padStart(3, '0');
    m.framesDone += 200;
    let said = false;
    for (const ch of code) said = an.typed(ch) || said;
    if (said) hits.push(code);
  }
  assert.equal(hits.length, 2, `dos combinaciones: ${hits}`);
  cast.pending.length = 0;
  const heard = [];
  for (const code of hits) {
    m.framesDone += 200;
    for (const ch of code) an.typed(ch);
    for (let k = 0; k < 600 && !heard.some(t => t.code === code); k++) {
      m.runFrame();
      const t = an.talk;
      if (t && t.who === 'tuerca' && /_codigo_/.test(t.cat || '') && !heard.some(h => h.talk === t)) heard.push({ talk: t, code, cat: t.cat, text: t.text, style: t.voice.style });
    }
  }
  const perdon = heard.find(t => t.cat === 'tuerca_codigo_perdon'), rico = heard.find(t => t.cat === 'tuerca_codigo_rico');
  assert.ok(perdon && rico, `los dijo Tuerca: ${heard.map(t => t.cat)}`);
  assert.match(perdon.text, /perdón, perdón, los amo/i);
  assert.equal(perdon.style, 'tierno');
  assert.match(rico.text, /qué ricoooo/i);
  assert.equal(rico.style, 'antojo');
});
