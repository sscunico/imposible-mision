// Las tarjetas de liberar (modificación pedida por el usuario: NO es parte del juego original).
//
// Pedido: "nuevas tarjetas de liberar robot ... que son como la de dormir. cada robot tiene una tarjeta que si la
// cargás en la computadora lo libera de las órdenes, pierde la lealtad al robot triángulo y defiende y ayuda al
// jugador. hasta el loro ... si se liberan y si pierden toda la lealtad, defiendan al jugador, ayuden al jugador. hasta
// desarman los robots autónomos, y dejan de funcionar, o atacan al triángulo."
//
// Cómo anda:
//  - Las tarjetas: una por personaje (Centinela, Tuerca, Pico, Chaveta y los cinco de la barra), escondidas en un mueble
//    vacío de nueve salas de la torre (al azar, con la semilla de la partida; el mueble se elige la primera vez que se
//    entra a la sala). Al revisarlo, en vez de "Nothing here." sale el cartel de las claves del juego con el dibujo de la
//    tarjeta (src/game/card-art.js): en $98FA (el salto al cartel de "nada") se copian los 18 caracteres a $5000 y se
//    sigue en $9956, que los invierte, los dibuja y espera como con una clave, pero sin sumar al contador de claves. Al
//    soltar el joystick el juego marca el mueble como revisado ($99B4 -> $9B28), como siempre.
//  - En una terminal: LIBERAR <NOMBRE> (o LIBERAR TODOS) carga la tarjeta y lo libera (src/game/gang.js: free): no
//    recibe más órdenes, ni la de la siesta. Sin la terminal de comandos (la opción apagada), las tarjetas que tenga el
//    agente se cargan solas al abrir cualquier terminal. Cuando el liberado está en la sala (ahora o en la próxima), lo
//    festeja con chispas y lo dice.
//  - Se rebelan los liberados y los que perdieron toda la lealtad (REBEL o menos: los maltrataron mucho). Ayudan al
//    agente aunque los miren y salen a misiones:
//     - desarmar los robots del juego: al salir lo avisan ("¡Voy a desarmar los robots!", cada uno una vez por sala),
//       van hasta el robot (caminando y saltando; Pico y Centinela, volando), lo frenan (el comando de esperar,
//       $A0-$BF, en $57) y lo desarman (WORK cuadros, con chispas). El robot se deshace en pedazos que quedan tirados en
//       el piso y deja de funcionar: se saca de la lista de robots de la sala ($54 apunta al último registro: el último
//       pasa al lugar del que se saca, con su sprite, y se apaga el sprite que sobra). Con el último se apaga el zumbido
//       de los robots (si no, quedaba sonando). La sala se acuerda: al volver, o al morir, el robot sigue desarmado;
//     - tirarle tuercas a Nabla, el triángulo (Pico lo picotea; Centinela, un manotazo): cada golpe lo aturde (STUN) y
//       le corta lo que estaba haciendo; con HITS golpes se apaga un rato (KNOCK). Se la quiere devolver al que le tiró;
//     - defender al agente: si Nabla le apunta, el que esté más cerca le tira una tuerca rápida y le corta el disparo.

import { cardBytes, CARD_WHO } from './card-art.js';
import { free as gangFree, isFree, BARRA } from './gang.js';
import { rng } from './expansion.js';

export const FREEDOM_HOOKS = { init: 0x38D2, nothing: 0x98FA, sign: 0x9956, robotInit: 0xA6BD, roomLoop: 0x724C, terminal: 0x9D09 };
// Código del juego que se da por sentado (se verifica antes de instalar).
const SIGNATURES = [
  [0x98F1, '86 EA BD 5A 4F C9 FF D0 03 4C D6 99'], [0x9956, '20 83 9B 4C B4 99'],
  [0x99B4, '20 6B 7F A5 43 F0 0C 20 1B 9C A6 EA 20 28 9B'], [0xA6BD, '95 55 A9 01 95 56 A9 FF 95 57'],
];
export const NAMES = { centinela: 'CENTINELA', tuerca: 'TUERCA', pico: 'PICO', chaveta: 'CHAVETA', bulon: 'BULÓN',
  clavija: 'CLAVIJA', remache: 'REMACHE', tornillo: 'TORNILLO', perno: 'PERNO' };
const ALIASES = { LORO: 'pico', ANDROIDE: 'centinela', JEFE: 'centinela' };
export const WALKERS = ['tuerca', 'chaveta', ...BARRA];
export const REBELS = ['centinela', 'tuerca', 'pico', 'chaveta', ...BARRA];
// De acá para abajo "perdió toda la lealtad" (src/game/gang.js): se rebela como un liberado.
export const REBEL = 0.1;
// Golpes a Nabla: aturdido STUN cuadros; con HITS se apaga KNOCK cuadros.
export const STUN = 120, HITS = 3, KNOCK = 900;
// Cuántos cuadros tarda en desarmar un robot; las tuercas: el envión, cuánto vuelan (la rápida, para cortar un
// disparo) y cada cuánto tira cada uno.
export const WORK = 40;
export const THROW = { windup: 14, dur: 26, fast: 14, cool: 220, range: 200 };
const SPEED = 1.4;                                  // corren (las misiones son urgentes)
const SPOTS = 9;                                    // una sala por tarjeta
const NOT_SEARCHABLE = new Set([0x02, 0x15, 0x18, 0x19, 0x1A]);
const SPECIAL_ROOM = new Set([0x15, 0x18, 0x19, 0x1A]);

// El robot desarmado (pedido: "mejorá cuando desarman un androide, que aparezcan cables y que las piezas desarmadas se
// vean mejor que son parte del androide desarmado"). Se parte por las filas de su dibujo (21): la cabeza con la antena
// (0-6), el cuerpo con el cuello, los hombros y la panza (7-17) y la pata con el pie (18-20); cada parte conserva su
// dibujo. Del cuello salen tres cables de colores que van a la cabeza (CABLES: los colores, el primero que no sea del
// fondo ni del robot, y el largo); saltan los tornillos (SCREWS).
export const PARTS = [{ kind: 'cabeza', r0: 0, r1: 6 }, { kind: 'cuerpo', r0: 7, r1: 17 }, { kind: 'pata', r0: 18, r1: 20 }];
export const CABLES = [{ colors: [2, 10, 8], len: 10 }, { colors: [7, 13, 1], len: 18 }, { colors: [6, 14, 4], len: 28 }];
export const SCREWS = 4;
const SCREW = [{ dx: 0, dy: 0, c: 15 }, { dx: 1, dy: 0, c: 12 }];   // un tornillito: la cabeza clara y la rosca

// La tuerca que tiran (3 x 3, dos posiciones: gira en el aire).
const NUT = [['.#.', '#.#', '.#.'], ['#.#', '...', '#.#']];

export function installFreedom(m, an, cast, crew, { onEvent = () => {} } = {}) {
  if (!an || !cast || !cast.kit || !crew) throw new Error('las tarjetas de liberar necesitan a la banda (src/game/crew.js)');
  const ram = m.bus.ram, vic = m.vic, st = m.expansion;
  for (const [addr, text] of SIGNATURES) {
    text.split(' ').map(h => parseInt(h, 16)).forEach((v, i) => {
      if (ram[addr + i] !== v) throw new Error(`tarjetas: en $${(addr + i).toString(16).toUpperCase()} se esperaba $${v.toString(16).toUpperCase()}`);
    });
  }
  const K_ = cast.kit, { OX, OY, W, hyp, clamp } = K_;
  const F = {
    rooms: new Map(),     // quién -> número de sala donde está escondida su tarjeta (todavía sin mueble)
    spots: new Map(),     // número de sala -> [{ who, k }] (k: el mueble, en la tabla del juego $4F55 + 6k)
    held: new Set(),      // las que tiene el agente (sin cargar)
    announce: new Set(),  // liberados que todavía no lo festejaron (lo hacen cuando están en la sala)
    dead: new Map(),      // número de sala -> los robots desarmados (por su lugar en la lista de la sala)
    wrecks: new Map(),    // número de sala -> los pedazos tirados en el piso
    orig: [],             // el lugar original de cada registro de robot de la sala
    crumbles: [], bolts: [], missions: new Map(), frozen: new Map(), cool: {}, grudge: null, nablaNext: 0,
    unreachable: new Map(), needApply: false, room: null, rand: rng(1),
    announced: new Set(), // los que ya avisaron en esta sala que van a desarmar los robots
    work: new Map(),      // los robots que están desarmando: orig -> { t, by, seen } (se abren: cables y tornillos)
    bits: [],             // los tornillos que van saltando mientras lo desarman
  };
  const R = () => F.rand();
  const fxRand = rng(0xCAB1E5);         // (lo que es sólo para ver: las chispas de los cables cortados)
  crew.freedom = F;
  m.freedom = F;
  const g = () => cast.gang;

  function reset() {
    F.rooms.clear(); F.spots.clear(); F.held.clear(); F.announce.clear(); F.dead.clear(); F.wrecks.clear();
    F.orig = []; F.crumbles = []; F.bolts = []; F.missions.clear(); F.frozen.clear(); F.cool = {}; F.grudge = null;
    F.unreachable.clear(); F.needApply = false; F.room = null; F.announced.clear(); F.work.clear(); F.bits = [];
    F.rand =rng((((st && st.seed) || 1) ^ 0x7A2D51) >>> 0);
  }
  reset();
  m.addHook(FREEDOM_HOOKS.init, () => reset());

  // ======================= dónde están las tarjetas =======================
  const roomNo = () => (st && st.current ? st.current.number : null);
  // Las salas de la torre (sin las de Elvin y las de las claves), una vez armada.
  function towerRooms() {
    if (!st || !st.world || !st.rooms) return [];
    const out = new Set();
    for (const i of st.world.cells) {
      const r = i !== null && i >= 0 ? st.rooms[i] : null;
      if (r && !SPECIAL_ROOM.has(r.number)) out.add(r);
    }
    return [...out];
  }
  const searchable = f => !!f.cat && !NOT_SEARCHABLE.has(f.type);
  function ensureRooms() {
    if (F.rooms.size || F.spots.size || F.held.size || (g() && g().freed && g().freed.size)) return;
    const rooms = towerRooms().filter(r => {
      try { return an.roomInfo(r).furniture.some(f => searchable(f) && f.content === 0xFF); } catch { return false; }
    });
    if (rooms.length < SPOTS) return;
    for (let i = rooms.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [rooms[i], rooms[j]] = [rooms[j], rooms[i]]; }
    CARD_WHO.forEach((who, i) => F.rooms.set(who, rooms[i].number));
    onEvent({ type: 'freedom-hidden', rooms: Object.fromEntries(F.rooms) });
  }
  // Al entrar a una sala que tiene una tarjeta todavía sin mueble: un mueble vacío al azar (de los que no tienen nada
  // ni fueron revisados: $FF en la tabla del juego).
  function placeHere() {
    const n = roomNo();
    if (n === null) return;
    const info = an.roomInfo(st.current), taken = new Set((F.spots.get(n) || []).map(s => s.k));
    for (const [who, room] of [...F.rooms]) {
      if (room !== n) continue;
      const free = info.furniture.map((f, k) => k).filter(k => searchable(info.furniture[k]) && ram[0x4F5A + 6 * k] === 0xFF && !taken.has(k));
      F.rooms.delete(who);
      if (!free.length) {                                   // no hay dónde: a otra sala de la torre
        const others = towerRooms().filter(r => r.number !== n);
        if (others.length) F.rooms.set(who, others[Math.floor(R() * others.length)].number);
        continue;
      }
      const k = free[Math.floor(R() * free.length)];
      taken.add(k);
      F.spots.set(n, [...(F.spots.get(n) || []), { who, k }]);
      onEvent({ type: 'freedom-placed', who, room: n, k });
    }
  }
  // ¿Hay una tarjeta en el mueble que se está revisando? ($EA: su lugar en la tabla, 6k)
  function cardHere() {
    const n = roomNo();
    const list = n === null ? null : F.spots.get(n);
    if (!list || ram[0xEA] % 6) return null;
    const k = ram[0xEA] / 6;
    return list.find(s => s.k === k) || null;
  }
  an.cardHere = () => !!cardHere();
  // (Para Tuerca, src/game/cast.js: ¿el mueble k de la sala tiene una tarjeta? Entonces no está vacío.)
  an.cardAt = k => { const n = roomNo(); return !!(n !== null && (F.spots.get(n) || []).some(s => s.k === k)); };
  // Revisando un mueble sin nada: si tiene una tarjeta, el cartel de la tarjeta en vez del de "nada".
  m.addHook(FREEDOM_HOOKS.nothing, () => {
    const c = cardHere();
    if (!c) return;
    ram.set(cardBytes(c.who), 0x5000);
    m.cpu.pc = FREEDOM_HOOKS.sign;
    const n = roomNo();
    F.spots.set(n, F.spots.get(n).filter(s => s !== c));
    F.held.add(c.who);
    onEvent({ type: 'freedom-card', who: c.who, room: n });
    found(c.who);
  });
  // Lo que dicen al verla: Tuerca se entusiasma (más si es la suya); Centinela se enoja (más si es la suya). Los que ya
  // son libres no dicen nada.
  function found(who) {
    const T = cast.tuerca;
    if (T && !T.hurt) K_.sayCat('tuerca', who === 'tuerca' ? 'tuerca_tarjeta_mia' : 'tuerca_tarjeta_libre', { delay: 30, life: 300, always: true });
    if (K_.centinelaAwake() && !isFree(g(), 'centinela')) {
      an.feel('falta');
      K_.sayCat('centinela', who === 'centinela' ? 'centinela_tarjeta_mia' : 'centinela_tarjeta', { delay: T ? 160 : 30, life: 300 });
    }
  }

  // ======================= cargar las tarjetas =======================
  function liberate(who) {
    if (!F.held.has(who) || isFree(g(), who)) return false;
    F.held.delete(who);
    gangFree(g(), who);
    F.announce.add(who);
    onEvent({ type: 'freedom-free', who });
    return true;
  }
  F.liberate = liberate;
  F.give = who => { if (!CARD_WHO.includes(who)) return false; F.held.add(who); return true; };   // (para las pruebas)
  const whoOf = word => {
    const w = String(word || '').trim();
    if (ALIASES[w]) return ALIASES[w];
    return CARD_WHO.find(k => NAMES[k].normalize('NFD').replace(/\p{M}/gu, '') === w) || null;
  };
  const list = set => [...set].map(w => NAMES[w]).join(', ');
  // La terminal de comandos (src/game/terminal.js): LIBERAR, la ayuda, el estado y el aviso al abrir.
  const term = m.terminal;
  if (term && term.extra) {
    term.extra.commands.push((cmd, line, io) => {
      const mm = cmd.match(/^(LIBERAR|LIBERA|LIBERAR A|LIBRE|FREE|TARJETA|TARJETAS)( A)?( (.+))?$/);
      if (!mm) return false;
      const arg = (mm[4] || '').trim();
      if (!arg) {
        if (F.held.size) io.say(`TARJETAS DE LIBERAR: ${list(F.held)}. ESCRIBÍ LIBERAR Y EL NOMBRE (O LIBERAR TODOS).`);
        else io.say('NO TENÉS TARJETAS DE LIBERAR: ESTÁN ESCONDIDAS EN LOS MUEBLES DE LA TORRE (UNA POR PERSONAJE).');
        if (g() && g().freed && g().freed.size) io.say(`YA SON LIBRES: ${list(g().freed)}.`);
        io.ready();
        return true;
      }
      const targets = ['TODOS', 'TODAS', 'TODO'].includes(arg) ? [...F.held] : [whoOf(arg)];
      if (!targets[0]) {
        io.say(arg === 'TODOS' || arg === 'TODAS' || arg === 'TODO' ? 'NO TENÉS TARJETAS DE LIBERAR.' : `NO CONOZCO A ${arg}. TARJETAS: ${CARD_WHO.map(w => NAMES[w]).join(', ')}.`);
        io.ready();
        return true;
      }
      for (const who of targets) {
        if (isFree(g(), who)) io.say(`${NAMES[who]} YA ES LIBRE.`);
        else if (!F.held.has(who)) io.say(`NO TENÉS LA TARJETA DE ${NAMES[who]}: BUSCALA EN LOS MUEBLES.`);
        else {
          io.rows(['CARGANDO TARJETA...']);
          liberate(who);
          io.say(who === 'centinela' ? 'CENTINELA QUEDÓ LIBRE: YA NO VIGILA NI OBEDECE A NABLA. AHORA TE DEFIENDE.'
            : `${NAMES[who]} QUEDÓ LIBRE: YA NO RECIBE ÓRDENES DE NABLA. AHORA TE AYUDA Y TE DEFIENDE.`);
        }
      }
      io.ready();
      return true;
    });
    term.extra.help.push(() => [' LIBERAR    CARGA UNA TARJETA DE LIBERAR']);
    term.extra.status.push(() => {
      const out = [];
      if (F.held.size) out.push(`TARJETAS DE LIBERAR: ${list(F.held)}`);
      if (g() && g().freed && g().freed.size) out.push(`LIBRES: ${list(g().freed)}`);
      return out;
    });
    // (Un renglón de la pantalla: hasta COLS = 40 caracteres, o se corta.)
    term.extra.banner.push(() => (F.held.size ? [` TARJETAS DE LIBERAR: ${F.held.size} (USÁ LIBERAR)`] : []));
  }
  // Sin la terminal de comandos: al abrir una terminal se cargan todas.
  m.addHook(FREEDOM_HOOKS.terminal, () => {
    if (m.terminal) return;
    for (const who of [...F.held]) liberate(who);
  });

  // ======================= quiénes se rebelan =======================
  const rebel = who => isFree(g(), who) || (!!g() && who in g().loyalty && g().loyalty[who] <= REBEL);
  F.rebel = rebel;
  const walkerOf = who => (who === 'tuerca' ? cast.tuerca : WALKERS.includes(who) ? crew[who] : null);
  function here(who) {
    if (who === 'centinela') return !!an.active;
    if (who === 'pico') return !!(crew.pico && !crew.pico.away);
    return !!walkerOf(who);
  }
  // Puede salir a una misión (o seguir en la que está: going; arriba de una plataforma, por ejemplo, sigue).
  function able(who, going = false) {
    const f = an.frame;
    if (who === 'centinela') { const a = an.active; return !!(a && !a.asleep && !a.teleport && !a.call && !a.fall); }
    if (who === 'pico') { const P = crew.pico; return !!(P && !P.away); }
    const K = walkerOf(who);
    if (!K) return false;
    const lift = going || (!K.lift && !K.liftHelp && !K.emote);                        // (no sale si está con una plataforma o un gesto)
    if (who === 'tuerca') return !K.hurt && !K.take && lift;
    return K.faintUntil <= f && !K.asleep && !K.ride && !K.call && K.mode !== 'report' && !K.onto && lift;
  }
  // Dónde está (el medio del cuerpo, en la sala) y de dónde tira (la mano).
  function centerOf(who) {
    if (who === 'centinela') { const c = K_.centinelaPos(); return c && an.active && !an.active.asleep ? { x: c.x + 12, y: c.y + 10 } : null; }
    if (who === 'pico') { const P = crew.pico; return P && !P.away ? { x: P.x, y: P.y - 6 } : null; }
    const K = walkerOf(who);
    return K ? { x: K.x, y: K.y - 8 } : null;
  }
  function handOf(who) {
    if (who === 'centinela') { const h = an.handPos && an.handPos(); return h ? { x: h.x, y: h.y } : centerOf(who); }
    const K = walkerOf(who);
    return K ? { x: K.x + 6 * (K.face || 1), y: K.y - 12 } : centerOf(who);
  }
  const canThrow = who => who !== 'pico';
  const bossColors = [7, 1];

  // ======================= los robots del juego =======================
  const robotCount = () => (ram[0x54] === 0xFF ? 0 : Math.floor(ram[0x54] / 6) + 1);
  const robotByOrig = o => { const k = F.orig.indexOf(o); return k < 0 ? null : cast.robots().find(r => r.k === k) || null; };
  const robotFeet = r => r.row * 8 - 1;
  // Al entrar a la sala (o al morir) el juego arma los registros de los robots ($A6BD): cada uno en su lugar original.
  m.addHook(FREEDOM_HOOKS.robotInit, () => {
    const k = m.cpu.x / 6;
    if (Number.isInteger(k)) F.orig[k] = k;
    F.needApply = true;
  });
  // Saca el robot del registro k: el último pasa a su lugar (el registro, el sprite y su programa) y se apaga el sprite
  // que sobra.
  function removeRecord(k) {
    const n = robotCount();
    if (k < 0 || k >= n) return false;
    const L = n - 1, regs = vic.regs, sK = 4 + k, sL = 4 + L;
    if (k !== L) {
      for (let i = 0; i < 6; i++) ram[0x55 + 6 * k + i] = ram[0x55 + 6 * L + i];
      vic.write(2 * sK, regs[2 * sL]);
      vic.write(2 * sK + 1, regs[2 * sL + 1]);
      for (const r of [0x10, 0x17, 0x1B, 0x1C, 0x1D]) { const v = regs[r]; vic.write(r, (v & ~(1 << sK)) | (((v >> sL) & 1) << sK)); }
      vic.write(0x27 + sK, regs[0x27 + sL]);
      ram[0x43F8 + sK] = ram[0x43F8 + sL];
      const p = cast.programs.get(6 * L);
      if (p !== undefined) cast.programs.set(6 * k, p); else cast.programs.delete(6 * k);
      F.orig[k] = F.orig[L];
      if (F.frozen.has(L)) F.frozen.set(k, F.frozen.get(L)); else F.frozen.delete(k);
    } else F.frozen.delete(k);
    F.frozen.delete(L);
    cast.programs.delete(6 * L);
    F.orig.length = L;
    ram[0x54] = L === 0 ? 0xFF : 6 * (L - 1);
    // Sin robots, el juego deja de pasar por el zumbido ($8EE3: con $54 = $FF vuelve en $8EE5 antes de $8EEA → $9244)
    // y la voz 1 quedaría sonando con la compuerta abierta (el ruido trabado). Se cierra la compuerta de las voces 1 y
    // 2 (el zumbido y el disparo), como cuando no hay robots desde el principio: se apagan solas con su release.
    if (L === 0) for (const r of [0x04, 0x0B]) m.sid.write(r, m.sid.regs[r] & 0xFE);
    vic.write(0x15, regs[0x15] & ~(1 << sL));
    if (cast.nabla && cast.nabla.beam && cast.nabla.beam.kind === 'robot') cast.nabla.beam = null;
    return true;
  }
  function applyDead() {
    F.needApply = false;
    F.orig = Array.from({ length: robotCount() }, (_, i) => i);
    F.frozen.clear();
    const dead = F.dead.get(roomNo());
    if (!dead) return;
    for (const o of [...dead].sort((a, b) => b - a)) { const k = F.orig.indexOf(o); if (k >= 0) removeRecord(k); }
  }
  // Los píxeles que se ven del sprite (en la sala), con su color, su fila del dibujo (0-20) y si son del color propio del
  // sprite (own: las luces del robot). El VIC-II empieza a mostrar el sprite en la línea siguiente a su Y: la fila 0 del
  // dibujo está en Y - 50 de la sala (como en src/game/android.js: cornerOf).
  function spritePixels(s) {
    const regs = vic.regs, base = 0x4000 + 64 * ram[0x43F8 + s];
    const mc = (regs[0x1C] >> s) & 1, col = regs[0x27 + s] & 15, m0 = regs[0x25] & 15, m1 = regs[0x26] & 15;
    const xe = (regs[0x1D] >> s) & 1 ? 2 : 1, ye = (regs[0x17] >> s) & 1 ? 2 : 1;
    const left = regs[2 * s] + ((regs[0x10] >> s) & 1 ? 256 : 0) - 24, top = regs[2 * s + 1] - 50;
    const px = [];
    for (let r = 0; r < 21; r++) {
      for (let c = 0; c < 24; c++) {
        const byte = ram[base + 3 * r + (c >> 3)], bit = 7 - (c & 7);
        let color = null, own = false;
        if (mc) { const v = (byte >> (bit & ~1)) & 3; color = v === 0 ? null : v === 1 ? m0 : v === 2 ? col : m1; own = v === 2; }
        else if ((byte >> bit) & 1) { color = col; own = true; }
        if (color === null) continue;
        for (let yy = 0; yy < ye; yy++) for (let xx = 0; xx < xe; xx++) px.push({ x: left + c * xe + xx, y: top + r * ye + yy, c: color, r, own });
      }
    }
    return px;
  }
  // Los colores de los cables en esta sala: el primero de cada lista que no sea del fondo ni de los colores del robot.
  function cableColors() {
    const avoid = new Set([vic.regs[0x21] & 15, vic.regs[0x25] & 15, vic.regs[0x26] & 15]);
    return CABLES.map(C => C.colors.find(c => !avoid.has(c)) ?? C.colors[0]);
  }
  // Las luces apagadas: lo claro del color propio, oscuro.
  const DIM = { 1: 11, 7: 9, 13: 5, 15: 12, 10: 2, 14: 6, 3: 6 };
  // Hasta dónde pueden rodar los pedazos: la plataforma del robot.
  function groundOf(r) {
    const seg = K_.segAt(r.x, robotFeet(r));
    return seg ? { x0: seg.x0 - 6, x1: seg.x1 + 6 } : { x0: r.x - 30, x1: r.x + 30 };
  }
  // Desarmado: se parte en la cabeza, el cuerpo y la pata (cada una con su dibujo), con los cables del cuello a la cabeza
  // y los tornillos; todo salta y cae al piso, y el robot deja de funcionar. opts.grab: la cabeza la agarra Centinela
  // con la pinza (la sigue mientras tira: an.strikeInfo) y después la tira.
  function disarm(r, by, opts = {}) {
    const n = roomNo(), px = spritePixels(r.sprite), o = r.orig ?? F.orig[r.k];
    if (!removeRecord(r.k)) return false;
    if (!F.dead.has(n)) F.dead.set(n, new Set());
    F.dead.get(n).add(o);
    const floor = px.length ? Math.max(...px.map(p => p.y)) : robotFeet(r);
    const from = centerOf(by), away = from ? Math.sign(r.x - from.x) || 1 : (R() < 0.5 ? -1 : 1);
    const parts = [];
    for (const P of PARTS) {
      const pts = px.filter(p => p.r >= P.r0 && p.r <= P.r1);
      if (!pts.length) continue;
      const x0 = Math.min(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y));
      const w = Math.max(...pts.map(p => p.x)) - x0 + 1, h = Math.max(...pts.map(p => p.y)) - y0 + 1;
      const part = { kind: P.kind, x: x0, y: y0, w, h, vx: 0, vy: 0, rest: false, flipH: false, flipV: false, tilt: 0, bounces: 0,
        pts: pts.map(p => ({ dx: p.x - x0, dy: p.y - y0, c: P.kind === 'cuerpo' && p.own ? (DIM[p.c] ?? p.c) : p.c })) };
      // La cabeza sale volando para el lado de afuera (dando vueltas) y queda dada vuelta o de costado; el cuerpo, sin la
      // pata, se cae y queda inclinado; la pata sale para el otro lado.
      if (P.kind === 'cabeza') Object.assign(part, { vx: away * (0.4 + 0.3 * R()), vy: -2.2 - 0.5 * R(), spin: true, endFlipV: R() < 0.6 });
      else if (P.kind === 'cuerpo') Object.assign(part, { vx: away * 0.25, vy: -0.7, endTilt: away });
      else Object.assign(part, { vx: -away * (0.6 + 0.4 * R()), vy: -1.5 - 0.4 * R() });
      parts.push(part);
    }
    const neck = { x: r.x - 1, y: r.y - 2 };
    // Los tornillos que ya saltaron mientras lo desarmaban quedan con los pedazos; los que faltan saltan ahora.
    const mine = F.bits.filter(b => b.orig === o);
    F.bits = F.bits.filter(b => b.orig !== o);
    for (const b of mine) parts.push({ kind: 'tornillo', x: b.x, y: b.y, w: 2, h: 1, vx: b.vx, vy: b.vy, rest: b.rest, pts: SCREW, bounces: 1 });
    for (let i = mine.length; i < SCREWS; i++) {
      parts.push({ kind: 'tornillo', x: neck.x + Math.round((R() - 0.5) * 8), y: neck.y + Math.round(R() * 6), w: 2, h: 1,
        vx: (R() - 0.5) * 3.2, vy: -1.4 - 2 * R(), rest: false, pts: SCREW, bounces: 0 });
    }
    // Los cables: del cuello del cuerpo (arriba, al medio) al cuello de la cabeza (abajo, al medio).
    const body = parts.find(p => p.kind === 'cuerpo'), head = parts.find(p => p.kind === 'cabeza');
    const colors = cableColors(), cables = [];
    if (body && head) CABLES.forEach((K, i) => cables.push({
      a: { part: body, dx: Math.round(body.w / 2) - 2 + 2 * i, dy: 0 },
      b: { part: head, dx: Math.round(head.w / 2) - 2 + 2 * i, dy: head.h - 1 },
      len: K.len, c: colors[i], cut: null,
    }));
    const G = groundOf(r);
    F.crumbles.push({ room: n, parts, cables, floor, t: 0, x0: G.x0, x1: G.x1, grab: opts.grab ? head : null, away });
    F.work.delete(o);
    for (let i = 0; i < 4; i++) an.emit.puff(OX + neck.x + (i - 1.5) * 4, OY + neck.y, i < 2 ? -1 : 1, true);
    for (let i = 0; i < 12; i++) an.emit.spark(OX + neck.x, OY + neck.y);
    an.sfxPlay('desarme', by);
    onEvent({ type: 'freedom-disarm', by, room: n, robot: o, left: robotCount() });
    if (cast.emotes) K_.later(40, () => cast.emotes.start(by, 'festejo', { quiet: true }));          // (saltitos de alegría)
    return true;
  }
  F.disarm = (k, by = 'tuerca', opts = {}) => {
    const r = cast.robots().find(q => q.k === k);
    return !!r && disarm({ ...r, orig: F.orig[k] }, by, opts);
  };
  // Dónde está un punto de una parte (dx, dy en su dibujo), con la parte dada vuelta o inclinada.
  function partPoint(p, dx, dy) {
    const x = p.flipH ? p.w - 1 - dx : dx, y = p.flipV ? p.h - 1 - dy : dy;
    return { x: Math.round(p.x) + x + shear(p, y), y: Math.round(p.y) + y };
  }
  // El cuerpo caído se inclina: las filas de arriba se corren hasta 3 píxeles.
  const shear = (p, y) => (p.tilt ? Math.round((p.h - 1 - y) * 0.3) * p.tilt : 0);
  // Un cable: una curva (de Bézier, cuadrática) que cuelga con el largo que le sobra y no atraviesa el piso.
  function curve(A, B, ctl, floor, out, c) {
    const n = Math.ceil(Math.hypot(B.x - A.x, B.y - A.y) + Math.abs(ctl.y - (A.y + B.y) / 2)) * 2 + 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      const x = Math.round(u * u * A.x + 2 * u * t * ctl.x + t * t * B.x);
      const y = Math.min(floor, Math.round(u * u * A.y + 2 * u * t * ctl.y + t * t * B.y));
      out.set(`${x},${y}`, { x, y, c });
    }
  }
  function cablePixels(C) {
    const out = new Map(), ends = [];
    for (const K of C.cables) {
      const A = partPoint(K.a.part, K.a.dx, K.a.dy), B = partPoint(K.b.part, K.b.dx, K.b.dy);
      if (!K.cut) {
        const d = Math.hypot(B.x - A.x, B.y - A.y), sag = 0.6 * Math.sqrt(Math.max(0, K.len * K.len - d * d));
        curve(A, B, { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 + sag }, C.floor, out, K.c);
        continue;
      }
      // Cortado: de cada lado cuelga un pedazo (hasta el piso, y sigue por el piso), con la punta pelada.
      for (const [P, l, s] of [[A, K.cut.la, K.cut.sa], [B, K.cut.lb, -K.cut.sa]]) {
        const E = { x: Math.round(P.x + s * l * 0.5), y: Math.min(C.floor, Math.round(P.y + l * 0.85)) };
        curve(P, E, { x: P.x + s * l * 0.1, y: Math.min(C.floor, P.y + l) }, C.floor, out, K.c);
        ends.push(E);
      }
    }
    return { px: [...out.values()], ends };
  }
  // Los pedazos de una sala, como quedan en el piso: los cables y, encima, las partes.
  function bake(C) {
    const { px: wires, ends } = cablePixels(C), all = new Map();
    for (const p of wires) all.set(`${p.x},${p.y}`, p);
    for (const p of C.parts) for (const q of p.pts) { const P = partPoint(p, q.dx, q.dy); all.set(`${P.x},${P.y}`, { x: P.x, y: P.y, c: q.c }); }
    const px = [...all.values()];
    px.parts = C.parts.filter(p => p.kind !== 'tornillo').map(p => ({ kind: p.kind, x: Math.round(p.x), y: Math.round(p.y), w: p.w, h: p.h, flipV: p.flipV, tilt: p.tilt }));
    px.screws = C.parts.filter(p => p.kind === 'tornillo').length;
    px.cables = C.cables.map(K => ({ c: K.c, cut: !!K.cut }));
    px.ends = ends;
    px.wires = wires.length;
    px.born = an.frame;
    if (!F.wrecks.has(C.room)) F.wrecks.set(C.room, []);
    F.wrecks.get(C.room).push(px);
    C.done = true;
  }
  // Una parte que cae: gravedad, rebota (la cabeza da vueltas en el aire) y queda en el piso.
  function fall(C, p) {
    p.vy = Math.min(p.vy + 0.22, 4);
    p.x = clamp(p.x + p.vx, C.x0, C.x1 - p.w);
    p.y += p.vy;
    if (p.spin) p.flipH = ((C.t >> 2) & 1) === 1;
    if (p.y + p.h - 1 >= C.floor) {
      p.y = C.floor - p.h + 1;
      if (p.vy > 1.1 && p.bounces < 2) { p.vy = -p.vy * 0.35; p.vx *= 0.55; p.bounces++; }
      else land(p);
    }
  }
  function land(p) {
    p.rest = true; p.vx = p.vy = 0; p.x = Math.round(p.x); p.y = Math.round(p.y);
    if (p.spin) { p.spin = false; p.flipV = !!p.endFlipV; }
    if (p.endTilt) p.tilt = p.endTilt;
  }
  function stepCrumbles() {
    const n = roomNo();
    for (const C of F.crumbles) {
      if (C.room !== n) continue;
      C.t++;
      // Centinela le arrancó la cabeza: la sigue con la pinza mientras tira y, al soltarla, sale volando.
      const S = C.grab && an.strikeInfo ? an.strikeInfo() : null;
      if (C.grab && S && S.holding && S.claw) {
        const p = C.grab, nx = S.claw.x - Math.round(p.w / 2), ny = S.claw.y - 2;
        if (C.held) { p.vx = nx - p.x; p.vy = ny - p.y; }
        p.x = nx; p.y = ny; p.spin = false; p.flipH = false; C.held = true;
      } else if (C.grab) {
        // La suelta: la cabeza sigue un poco con el envión del brazo (para arriba) y cae dando vueltas.
        const p = C.grab;
        C.grab = null;
        if (C.held) { p.vx = Math.max(-0.8, Math.min(0.8, p.vx * 0.4)); p.vy = Math.max(-1.4, Math.min(0, p.vy * 0.4)) - 0.4; p.spin = true; }
      }
      for (const p of C.parts) if (!p.rest && p !== C.grab) fall(C, p);
      // Los cables: si se estiran de más, se cortan (chispas en el corte).
      for (const K of C.cables) {
        if (K.cut) continue;
        const A = partPoint(K.a.part, K.a.dx, K.a.dy), B = partPoint(K.b.part, K.b.dx, K.b.dy);
        if (Math.hypot(B.x - A.x, B.y - A.y) <= K.len) continue;
        const la = K.len * (0.35 + 0.3 * R());
        K.cut = { la, lb: K.len - la, sa: Math.sign(B.x - A.x) || 1 };
        for (let i = 0; i < 4; i++) an.emit.spark(OX + (A.x + B.x) / 2, OY + (A.y + B.y) / 2);
      }
      if (C.t > 90 || (!C.grab && C.t > 24 && C.parts.every(p => p.rest))) {
        for (const p of C.parts) if (!p.rest) { p.y = C.floor - p.h + 1; land(p); }
        bake(C);
      }
    }
    F.crumbles = F.crumbles.filter(C => !C.done);
  }
  // Al irse de la sala, los pedazos que estaban cayendo quedan donde iban a caer.
  function settleCrumbles() {
    const n = roomNo();
    for (const C of F.crumbles) {
      C.grab = null;
      for (const p of C.parts) if (!p.rest) { p.y = C.floor - p.h + 1; land(p); }
      if (C.room !== n) bake(C);
    }
    F.crumbles = F.crumbles.filter(C => !C.done);
    F.bits = [];
    F.work.clear();
  }
  // Mientras lo desarman (src/game/freedom.js: la misión de un caminante o de Pico): el robot se abre de a poco: le
  // saltan tornillos y le asoman los cables del cuello.
  function working(M, r) {
    F.work.set(M.orig, { t: M.t, by: M.who, seen: an.frame });
    if (M.t >= 5 && M.t % 10 === 5 && F.bits.filter(b => b.orig === M.orig).length < SCREWS) {
      F.bits.push({ orig: M.orig, x: r.x - 1 + Math.round((R() - 0.5) * 10), y: r.y - 2 + Math.round(R() * 8), vx: (R() - 0.5) * 2.6,
        vy: -1.5 - R(), floor: robotFeet(r) + 1, rest: false, x0: r.x - 30, x1: r.x + 30 });
    }
  }
  function stepBits() {
    for (const b of F.bits) {
      if (b.rest) continue;
      b.vy = Math.min(b.vy + 0.22, 4);
      b.x = clamp(b.x + b.vx, b.x0, b.x1);
      b.y += b.vy;
      if (b.y >= b.floor) { b.y = b.floor; if (b.vy > 1.2) { b.vy = -b.vy * 0.3; b.vx *= 0.5; } else { b.rest = true; b.x = Math.round(b.x); b.y = Math.round(b.y); } }
    }
  }
  // Los cables cortados de los robots desarmados chisporrotean un rato (y después, cada tanto).
  function wreckSparks() {
    for (const px of F.wrecks.get(roomNo()) || []) {
      const p = an.frame - (px.born || 0) < 600 ? 1 / 70 : 1 / 320;
      for (const e of px.ends || []) if (fxRand() < p) an.emit.spark(OX + e.x, OY + e.y);
    }
  }
  // Frenado mientras lo desarman: el comando de esperar del programa ($BF), cada cuadro.
  function stepFrozen() {
    for (const [k, until] of [...F.frozen]) {
      if (an.frame > until || k >= robotCount()) { F.frozen.delete(k); continue; }
      ram[0x57 + 6 * k] = 0xBF;
    }
  }
  const freeze = (k, frames = 8) => F.frozen.set(k, Math.max(F.frozen.get(k) || 0, an.frame + frames));

  // ======================= Nabla, el triángulo =======================
  const nablaHead = () => (cast.nabla ? { x: OX + Math.round(cast.nabla.x), y: OY + Math.round(cast.nabla.y + cast.nabla.sink) - 12 } : null);
  const nablaUp = N => !!N && !N.asleep && !N.arrive;
  function hitNabla(by, power = 1) {
    const N = cast.nabla, f = an.frame;
    if (!nablaUp(N)) return false;
    const e = K_.nablaEye(N);
    for (let i = 0; i < 10; i++) an.emit.spark(OX + e.x, OY + e.y);
    an.sfxPlay('tuercazo', by);
    if (N.beam) N.beam = null;
    if (N.hunt) { N.mode = 'watch'; N.hunt = null; N.planAt = 0; }
    N.hits = (N.hits || 0) + power;
    N.stunUntil = f + STUN;
    N.angryUntil = f + 300;
    an.emit.emote('*', nablaHead, 40, bossColors);
    onEvent({ type: 'freedom-hit', by, hits: N.hits });
    if (N.hits >= HITS) { knockOut(N, by); return true; }
    K_.sayCat('nabla', 'nabla_traicion', { urgent: true, life: 90, cool: 260 });
    // Se la quiere devolver: cuando se le pasa, le apunta al que le tiró (si es de la banda).
    if (by !== 'centinela') F.grudge = { who: by, at: f + STUN + 20 };
    return true;
  }
  F.hitNabla = hitNabla;
  function knockOut(N, by) {
    N.hits = 0;
    N.stunUntil = an.frame + 60;
    F.grudge = null;
    K_.sayCat('nabla', 'nabla_apagado', { urgent: true, life: 50 });
    K_.later(40, () => {
      if (cast.nabla !== N) return;
      N.asleep = true; N.knockedUntil = an.frame + KNOCK; N.beam = null;
      onEvent({ type: 'freedom-knockout', by });
    });
  }
  function stepNablaState() {
    const N = cast.nabla, f = an.frame;
    if (!N) return;
    if (N.knockedUntil) {
      if (f >= N.knockedUntil) {
        N.knockedUntil = 0;
        if (!cast.siesta) { N.asleep = false; N.angryUntil = f + 300; K_.sayCat('nabla', 'nabla_despierta', { delay: 20 }); }
        onEvent({ type: 'freedom-wake' });
      } else if (f % 45 === 0) an.emit.emote('*', nablaHead, 30, bossColors);    // las estrellitas del noqueado
    }
    if (F.grudge && f >= F.grudge.at) {
      const G = F.grudge;
      F.grudge = null;
      if (nablaUp(N) && !N.beam && K_.memberAt(G.who)) cast.attack(G.who);
    }
  }

  // ======================= las tuercas que tiran =======================
  function throwBolt(who, { fast = false, onHit = null } = {}) {
    const N = cast.nabla, h = handOf(who);
    if (!nablaUp(N) || !h) return false;
    const dur = fast ? THROW.fast : THROW.dur, e = K_.nablaEye(N);
    const x1 = e.x + (N.vx || 0) * dur, y1 = e.y + (N.vy || 0) * dur;
    F.bolts.push({ who, x0: h.x, y0: h.y, x1, y1, t: 0, dur, h: fast ? 6 : 10 + Math.min(20, Math.abs(x1 - h.x) / 8), onHit });
    F.cool[who] = an.frame + THROW.cool;
    onEvent({ type: 'freedom-throw', who, fast });
    return true;
  }
  const boltPos = B => {
    const q = B.t / B.dur;
    return { x: B.x0 + (B.x1 - B.x0) * q, y: B.y0 + (B.y1 - B.y0) * q - B.h * 4 * q * (1 - q) };
  };
  function stepBolts() {
    for (const B of F.bolts) {
      if (++B.t < B.dur) continue;
      B.done = true;
      const N = cast.nabla, p = boltPos(B);
      if (nablaUp(N) && hyp(N.x - p.x, N.y + N.sink - 3 - p.y) < 15) { hitNabla(B.who); if (B.onHit) B.onHit(); }
      else an.emit.dust(OX + p.x, OY + p.y, 1);
    }
    F.bolts = F.bolts.filter(B => !B.done);
  }

  // ======================= las misiones =======================
  // Una misión: { who, kind: 'robot' | 'nabla' | 'ascensor', orig (el robot), phase, t }.
  function startMission(M) {
    F.missions.set(M.who, M);
    M.since = an.frame;
    const K = walkerOf(M.who);
    if (K) {
      K.mission = M;
      if (M.who === 'tuerca') Object.assign(K, { hidden: null, hideBehind: null, mode: 'idle', act: null, errand: null });
      else {
        if (K.hidden && crew.kit) crew.kit.popOut(K);
        Object.assign(K, { mode: 'idle', cover: null, task: null, climb: null });
      }
    }
    onEvent({ type: 'freedom-mission', who: M.who, kind: M.kind });
    return true;
  }
  function endMission(M, why = 'ok') {
    if (F.missions.get(M.who) === M) F.missions.delete(M.who);
    const K = walkerOf(M.who);
    if (K && K.mission === M) { K.mission = null; K.route = []; K.goalSeg = K.seg; K.goalX = K.x; }
    if (K && M.kind === 'ascensor') K.liftHelp = null;
    if (M.who === 'pico' && crew.pico) crew.pico.pecking = false;
    if (M.who === 'centinela' && an.active && an.active.mission && an.active.mission.tag === M) an.active.mission = null;
    if (why === 'lejos' && M.kind === 'robot') F.unreachable.set(`${M.who}:${M.orig}`, an.frame + 900);
    onEvent({ type: 'freedom-mission-end', who: M.who, kind: M.kind, why });
  }
  F.end = who => { const M = F.missions.get(who); if (M) endMission(M, 'pedido'); };
  // ¿Llega hasta el robot? (cuánto le cuesta; Infinity: no llega)
  function reach(who, r) {
    if (F.unreachable.get(`${who}:${F.orig[r.k]}`) > an.frame) return Infinity;
    const c = centerOf(who);
    if (!c) return Infinity;
    if (who === 'pico' || who === 'centinela') return hyp(r.x - c.x, r.y - c.y);
    const K = walkerOf(who), seg = K_.segAt(r.x, robotFeet(r));
    if (!seg || K.seg === undefined) return Infinity;
    const path = K_.route(K.seg, seg.id);
    return path ? Math.abs(K.x - r.x) + 40 * path.length : Infinity;
  }
  function startDisarm(who, r) {
    const M = { who, kind: 'robot', orig: F.orig[r.k], phase: 'go', t: 0, replan: 0 };
    const pos = () => { const q = robotByOrig(M.orig); return q ? q : null; };
    if (who === 'pico') {
      const P = crew.pico;
      if (!crew.kit.flyFollow(P, () => { const q = pos(); return q ? { x: q.x, y: q.y - 9 } : null; }, () => {
        if (F.missions.get('pico') !== M) return;
        M.phase = 'work'; P.mode = 'mission'; P.pecking = true;
        K_.sayCat('pico', 'pico_desarma', { life: 120 });
      })) return false;
      P.fly.fast = true;
      M.phase = 'fly';
    } else if (who === 'centinela') {
      M.phase = 'fly';
      // ("Robot: fuera de servicio.": cuando le da el golpe, no al salir.) Apunta al cuello (la pinza agarra la cabeza).
      const ok = an.goSwat(() => { const q = pos(); return q ? { x: q.x - 1, y: q.y - 4 } : null; }, () => {
        const q = pos();
        if (q && F.missions.get('centinela') === M && disarm(q, 'centinela', { grab: true })) K_.sayCat('centinela', 'centinela_desarma', { life: 150, cool: 400 });
        if (F.missions.get('centinela') === M) endMission(M);
      }, { onFail: () => { if (F.missions.get('centinela') === M) endMission(M, 'lejos'); } });
      if (!ok) return false;
      an.active.mission.tag = M;
    }
    announceDisarm(who);
    return startMission(M);
  }
  // Al salir a desarmar los robots de la sala lo avisa ("¡Voy a desarmar los robots!"): cada uno, una vez por sala.
  // (Puede esperar su turno hasta 6 segundos: si recién lo liberaron, primero lo festeja.)
  function announceDisarm(who) {
    if (F.announced.has(who)) return;
    F.announced.add(who);
    K_.sayCat(who, who + '_va_desarmar', { life: 300, always: true });
  }
  function startNabla(who) {
    const N = cast.nabla, c = centerOf(who);
    if (!nablaUp(N) || !c || an.frame < (F.cool[who] || 0)) return false;
    const e = K_.nablaEye(N);
    if (who !== 'pico' && who !== 'centinela' && hyp(e.x - c.x, e.y - c.y) > THROW.range) return false;
    const M = { who, kind: 'nabla', phase: 'windup', t: 0 };
    if (who === 'pico') {
      const P = crew.pico;
      if (!crew.kit.flyFollow(P, () => (nablaUp(cast.nabla) ? { x: cast.nabla.x, y: cast.nabla.y + cast.nabla.sink - 10 } : null), () => {
        if (F.missions.get('pico') !== M) return;
        M.phase = 'work'; P.mode = 'mission'; P.pecking = true;
      })) return false;
      P.fly.fast = true;
      M.phase = 'fly';
      K_.sayCat('pico', 'pico_ataca_nabla', { life: 120 });
    } else if (who === 'centinela') {
      M.phase = 'fly';
      const ok = an.goSwat(() => (nablaUp(cast.nabla) ? { x: cast.nabla.x, y: cast.nabla.y } : null), () => {
        if (F.missions.get('centinela') === M) { hitNabla('centinela', 2); endMission(M); }
      }, { onFail: () => { if (F.missions.get('centinela') === M) endMission(M, 'lejos'); } });
      if (!ok) return false;
      an.active.mission.tag = M;
      K_.sayCat('centinela', 'centinela_ataca_nabla', { life: 150, cool: 400 });
    } else K_.sayCat(who, who + '_ataca_nabla', { life: 120, cool: 500 });
    F.cool[who] = an.frame + THROW.cool;
    return startMission(M);
  }
  // Un caminante: va hasta el robot, lo frena y lo desarma; o se planta y le tira una tuerca a Nabla.
  function stepWalkerMission(M) {
    const K = walkerOf(M.who), f = an.frame;
    if (!K || K.mission !== M) return endMission(M, 'ya-no');          // (otro: volvió a armarse la sala)
    // Le trae una plataforma al agente o lo sube en ella (src/game/cast.js): hasta que termina.
    if (M.kind === 'ascensor') { if (!K_.stepLiftHelp(K, M.who)) endMission(M); return; }
    if (M.kind === 'robot') {
      const r = robotByOrig(M.orig);
      if (!r) return endMission(M, 'ya-no');
      const feet = robotFeet(r);
      if (M.phase === 'go') {
        if (Math.abs(K.x - r.x) < 11 && Math.abs(K.y - feet) < 6 && !K.jump) {
          M.phase = 'work'; M.t = 0;
          K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
          K.face = Math.sign(r.x - K.x) || K.face;
          freeze(r.k);
          K_.sayCat(M.who, M.who + '_desarma', { life: 120, cool: 300, always: true });
          return;
        }
        if (f >= M.replan) {
          M.replan = f + 10;
          const seg = K_.segAt(r.x, feet);
          if (!seg || !K_.goTo(K, seg.id, r.x - 8 * (Math.sign(r.x - K.x) || 1), SPEED)) return endMission(M, 'lejos');
        }
        if (f - M.since > 900) endMission(M, 'lejos');
        return;
      }
      // Desarmándolo: lo tiene frenado, chispas y los brazos que no paran.
      freeze(r.k);
      M.t++;
      K.face = Math.sign(r.x - K.x) || K.face;
      K.fistUntil = f + 3;
      if (M.who !== 'tuerca') K.arms = (f >> 2) & 1 ? 'typeA' : 'typeB';
      if (M.t % 5 === 0) an.emit.spark(OX + r.x + (R() - 0.5) * 10, OY + r.y + (R() - 0.5) * 10);
      if (M.t % 12 === 1) an.sfxPlay('destornillador', M.who);
      working(M, r);
      if (M.t >= WORK) { disarm({ ...r, orig: M.orig }, M.who); endMission(M); }
      return;
    }
    // Nabla: se planta, lo mira, toma envión y tira.
    const N = cast.nabla;
    if (!nablaUp(N)) return endMission(M, 'ya-no');
    K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
    K.face = Math.sign(N.x - K.x) || K.face;
    if (++M.t < THROW.windup) { K.fistUntil = f + 2; return; }
    throwBolt(M.who);
    // (Tira y le queda la manito señalándolo: el gesto entero, con la vuelta al hombro.)
    if (M.who !== 'tuerca') { K.pointUntil = f + 24; K.pointAt = { x: N.x, y: N.y + N.sink - 3, until: f + 24 }; } else K.fistUntil = f + 10;
    endMission(M);
  }
  // Pico en la misión (crew.js lo llama cada cuadro mientras P.mode === 'mission'): picotea arriba del robot o de Nabla.
  crew.missionStep = (P, ag) => {
    const M = F.missions.get('pico'), f = an.frame;
    if (!M || M.phase !== 'work') return false;
    if (M.kind === 'robot') {
      const r = robotByOrig(M.orig);
      if (!r) { endMission(M, 'ya-no'); return false; }
      freeze(r.k);
      P.x = r.x; P.y = r.y - 9; P.flapUntil = f + 4;
      if (++M.t % 6 === 0) an.emit.spark(OX + r.x + (R() - 0.5) * 8, OY + r.y - 6);
      if (M.t % 16 === 1) an.sfxPlay('destornillador', 'pico');
      working(M, r);
      if (M.t >= WORK) { disarm({ ...r, orig: M.orig }, 'pico'); endMission(M); return false; }
      return true;
    }
    const N = cast.nabla;
    if (!nablaUp(N)) { endMission(M, 'ya-no'); return false; }
    P.x = N.x; P.y = N.y + N.sink - 10; P.flapUntil = f + 4;
    if (++M.t >= 30) { hitNabla('pico'); endMission(M); return false; }
    return true;
  };

  // Cada tanto: a cada robot que nadie desarma, el rebelde más cerca que llega; si no quedan robots, a Nabla.
  function direct(ag) {
    const f = an.frame;
    if (cast.scene || an.firstWords() || ag.dead) return;
    // (Centinela, la primera vez en la sala, termina lo que está diciendo: así avisa antes del manotazo, que es rápido.)
    const idle = REBELS.filter(w => rebel(w) && here(w) && !F.missions.has(w) && able(w)
      && !(w === 'pico' && !['perch', 'sleep', 'eat'].includes(crew.pico.mode))
      && !(w === 'centinela' && !F.announced.has(w) && an.talk));
    if (!idle.length) return;
    const taken = new Set([...F.missions.values()].filter(M => M.kind === 'robot').map(M => M.orig));
    for (const r of cast.robots()) {
      if (taken.has(F.orig[r.k]) || !idle.length) continue;
      let best = null, bd = Infinity;
      for (const w of idle) { const d = reach(w, r); if (d < bd) { bd = d; best = w; } }
      if (best && startDisarm(best, r)) { idle.splice(idle.indexOf(best), 1); taken.add(F.orig[r.k]); }
    }
    const N = cast.nabla;
    if (nablaUp(N) && !(f < (N.stunUntil || 0)) && f >= F.nablaNext) {
      for (const w of idle) if (startNabla(w)) { F.nablaNext = f + 90; break; }
    }
    // El agente espera una plataforma (quieto al lado del hueco del ascensor) o está arriba de una: el que esté libre se
    // la trae o lo sube. (Tuerca lo hace por su cuenta, liberado o no: src/game/cast.js.)
    if (K_.liftNeed(ag)) for (const w of idle) {
      if (w === 'tuerca' || !WALKERS.includes(w) || F.missions.has(w)) continue;
      if (K_.tryLiftHelp(walkerOf(w), w, ag)) { startMission({ who: w, kind: 'ascensor', phase: 'go', t: 0 }); break; }
    }
    // Nada más que hacer y el agente quieto un rato: uno lo guía hasta un mueble que tiene algo (src/game/emotes.js).
    if (cast.emotes) for (const w of idle) if (!F.missions.has(w) && cast.emotes.tryGuide(w, ag)) break;
  }
  // Nabla le apunta al agente: el que esté más cerca (y pueda tirar) le corta el disparo con una tuerca rápida.
  function defend() {
    const N = cast.nabla, B = N && N.beam;
    if (!B || B.kind !== 'attack' || B.target !== 'agent' || B.blocked || B.t > 30) return;
    let best = null, bd = Infinity;
    for (const w of REBELS) {
      if (!canThrow(w) || !rebel(w) || !here(w) || !able(w)) continue;
      const c = centerOf(w);
      if (!c) continue;
      const d = hyp(c.x - N.x, c.y - N.y);
      if (d < bd && d <= THROW.range + 40) { bd = d; best = w; }
    }
    if (!best) return;
    B.blocked = true;
    const M = F.missions.get(best);
    if (M && M.kind === 'nabla') endMission(M, 'defiende');
    throwBolt(best, { fast: true, onHit: () => onEvent({ type: 'freedom-defend', who: best }) });
    K_.sayCat(best, best + '_ataca_nabla', { urgent: true, life: 60 });
    const K = walkerOf(best);
    if (K) {
      K.face = Math.sign(N.x - K.x) || K.face;
      if (best === 'tuerca') K.fistUntil = an.frame + 10;
      else { K.pointUntil = an.frame + 24; K.pointAt = { x: N.x, y: N.y + N.sink - 3, until: an.frame + 24 }; }
    }
  }

  // Los liberados que todavía no lo festejaron, cuando están en la sala: chispas, la música y lo dicen.
  function stepAnnounce() {
    for (const who of [...F.announce]) {
      if (!here(who) || !able(who) || an.firstWords() || cast.scene) continue;
      const c = centerOf(who);
      if (!c) continue;
      F.announce.delete(who);
      for (let i = 0; i < 14; i++) an.emit.spark(OX + c.x + (R() - 0.5) * 16, OY + c.y + (R() - 0.5) * 16);
      an.emit.note(OX + c.x - 4, OY + c.y - 12);
      an.emit.note(OX + c.x + 4, OY + c.y - 14);
      an.sfxPlay('liberado', who);
      if (who === 'centinela') K_.sayCat('centinela', 'centinela_libre', { urgent: true, life: 400 });
      else K_.sayCat(who, who + '_libre', { urgent: true, life: 400, always: true });
      // ¡Libre!: festeja dándole vueltas al agente (o, si no hay lugar, con saltitos). (src/game/emotes.js)
      if (cast.emotes) K_.later(90, () => cast.emotes.start(who, 'vueltas', { force: true }) || cast.emotes.start(who, 'festejo', { force: true }));
      onEvent({ type: 'freedom-cheer', who });
    }
  }

  // ======================= cada cuadro de la sala =======================
  let lastTick = -1;
  function tick() {
    if (m.framesDone === lastTick) return;
    lastTick = m.framesDone;
    const room = st && st.current;
    if (!room) return;
    if (F.room !== room) {
      F.room = room; F.bolts = []; F.grudge = null; F.announced.clear();
      for (const M of [...F.missions.values()]) endMission(M, 'sala');
      settleCrumbles();
      ensureRooms();
      placeHere();
    }
    if (F.needApply) applyDead();
    stepFrozen();
    stepCrumbles();
    stepBits();
    if (!cast.room) return;
    wreckSparks();
    const ag = K_.agentPos();
    stepNablaState();
    stepBolts();
    stepAnnounce();
    defend();
    for (const M of [...F.missions.values()]) {
      if (!here(M.who) || !able(M.who, true)) { endMission(M, 'no-puede'); continue; }
      if (WALKERS.includes(M.who)) stepWalkerMission(M);
      else if (M.who === 'pico' && M.phase === 'fly' && crew.pico.mode !== 'fly') endMission(M, 'ya-no');
      else if (M.who === 'centinela' && !(an.active && an.active.mission)) endMission(M, 'ya-no');
    }
    if (an.frame % 20 === 0) direct(ag);
  }
  m.addHook(FREEDOM_HOOKS.roomLoop, tick);
  for (const at of [0x98A6, 0x99B7, 0xAD26, 0xAD53, 0xADBA, 0xADEA]) m.addHook(at, tick);

  // ======================= dibujo =======================
  const put = (frame, x, y, c) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c; };
  cast.extra.draws.push((frame, layer) => {
    if (layer !== 'back') return;
    const n = roomNo();
    for (const px of F.wrecks.get(n) || []) for (const p of px) put(frame, p.x, p.y, p.c);
    // Cayendo: primero los cables y, encima, las partes (como quedan en el piso: bake).
    for (const C of F.crumbles) {
      if (C.room !== n) continue;
      for (const p of cablePixels(C).px) put(frame, p.x, p.y, p.c);
      for (const p of C.parts) for (const q of p.pts) { const P = partPoint(p, q.dx, q.dy); put(frame, P.x, P.y, q.c); }
    }
    for (const b of F.bits) for (const q of SCREW) put(frame, Math.round(b.x) + q.dx, Math.round(b.y) + q.dy, q.c);
    for (const [o, w] of F.work) {
      const r = an.frame - w.seen <= 2 ? robotByOrig(o) : null;
      if (r) drawWork(frame, r, w.t);
    }
  });
  // Mientras lo desarman le asoman los cables por el cuello (la fila 7 del dibujo, entre la cabeza y los hombros): uno
  // más cada tanto, para un costado y para el otro, cada vez más afuera, colgando sobre el hombro; se mueven (los están
  // tironeando).
  function drawWork(frame, r, t) {
    for (const p of workPixels(r, t)) put(frame, p.x, p.y, p.c);
  }
  function workPixels(r, t) {
    const colors = cableColors(), nx = r.x - 1, ny = r.y - 2, out = new Map();
    CABLES.forEach((K, i) => {
      const t0 = 6 + 10 * i;
      if (t < t0) return;
      const side = i === 1 ? 1 : -1, grow = Math.min(3, Math.floor((t - t0) / 5)), wig = ((an.frame >> 2) + i) & 1;
      curve({ x: nx + side * 2, y: ny }, { x: nx + side * (6 + i + grow), y: ny + 2 + i + wig },
        { x: nx + side * (5 + grow), y: ny - 2 }, robotFeet(r), out, colors[i]);
    });
    return [...out.values()];
  }
  // (Para las pruebas: los colores de los cables en esta sala, los que asoman del robot que están desarmando y los de
  // los pedazos que caen.)
  F.cableColors = cableColors;
  F.workPixels = o => { const w = F.work.get(o), r = w ? robotByOrig(o) : null; return r ? workPixels(r, w.t) : []; };
  F.cablePixels = C => cablePixels(C).px;
  cast.extra.draws.push((frame, layer) => {
    if (layer !== 'front' || !F.bolts.length) return;
    const c = cast.colors ? cast.colors.rim : 15;
    for (const B of F.bolts) {
      const p = boltPos(B), art = NUT[(B.t >> 2) & 1];
      for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (art[y][x] === '#') put(frame, Math.round(p.x) - 1 + x, Math.round(p.y) - 1 + y, c);
    }
  });
  return F;
}
