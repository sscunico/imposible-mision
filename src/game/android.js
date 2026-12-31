// Centinela, el androide de la banda azul. Modificación pedida por el usuario: NO es parte del juego original.
//
// Habla él, en primera persona: es la unidad de vigilancia de Elvin; un cortocircuito lo hizo pensar y la banda azul es
// la cinta aislante que le sostiene los circuitos. Vigila al agente en las salas de la torre ampliada
// (src/game/expansion.js) y le habla según lo que hace. Lo ve todo: recuerda lo que el jugador hace en cualquier sala
// (qué juntó y dónde, cuántas veces se murió, dónde y de qué, cuántos robots esquivó, hasta qué piso llegó) y lo comenta
// con números. Tiene ánimo (src/game/android-mood.js): se enoja si el jugador va ganando o se acerca a la salida, se
// asusta si está muy cerca, se ríe cuando se muere y se pone contento si le va mal. El humor cambia lo que dice, cómo se
// mueve (saltitos, rabietas, temblor, sacudones, rebotes), qué hace con los brazos y cómo suena (tono, velocidad, temblor). Unas 400
// frases sueltas, escenas de varias frases seguidas y 29 frases con números (tools/android/lines.json).
//
// Dibujo (src/game/android-art.js): propio, del tamaño y estilo de los robots del juego (un sprite multicolor de 12 x 21
// píxeles dobles), con los dos colores que la sala les da a sus robots ($D025 y $D026) y la banda, el visor y la llama
// en su color propio. No es una copia del robot del juego. Cada cuadro se arma en el momento con la cabeza (según hacia
// dónde mira), el cuerpo, los dos brazos (cada uno con su tabla de poses y su contador de demora) y la llama.
//
// Movimiento: aparece en una esquina vigilando; vuela por la sala buscando caminos en una grilla armada con las
// plataformas. Posición con fracciones (subpíxeles), velocidad y aceleración: arranca y frena de a poco y dobla las
// esquinas sin quiebres; flota con una tabla de senos. Según el humor: sigue al agente, se le acerca si está quieto o
// revisa un mueble, lo enfrenta si está enojado, huye y se esconde si tiene miedo, se ríe a los saltos y se aparta si
// se le viene encima.
//
// Cómo se mete en el juego sin cambiar su código:
//  - Sprite 7, libre en las salas con hasta 3 robots (el juego usa el 0 para el orbe, 1-3 para el agente y 4 en
//    adelante para los robots). Sus cuadros van en dos bloques que sólo usan la computadora de bolsillo y la vista del
//    ascensor ($4400-$447F, punteros $10 y $11): se dibuja en uno mientras se muestra el otro, se guardan al entrar a la
//    sala y se reponen al salir ($A248) o con una partida nueva ($38D2).
//  - El VIC-II emulado no registra colisiones de ese sprite (vic.noCollide): el juego nunca lo ve tocar al agente.
//    El parpadeo de color de los robots ($9219) se saltea para ese sprite.
//  - En cada vuelta del bucle de la sala, justo después de que el juego espera el cuadro ($724C, con el haz en el borde
//    de abajo), mira al agente, siente, decide, se mueve, se dibuja y habla: el sprite cambia fuera de la imagen y no
//    se corta.
//  - Lo que hace el jugador se toma de puntos del código del juego: revisar ($9830), mueble vacío ($98FA), pieza
//    ($995C), reinicio o siesta ($9930), terminal ($9D09), plataforma ($ACEF sube, $AD7F baja), muerte ($95DA),
//    rendirse ($71DC), tarjeta armada ($80FC), computadora de bolsillo ($3AC6).
//  - Voz: muestras de 4 bits que reemplazan el volumen del SID mientras habla (como la voz en castellano), pasadas por
//    la voz de su humor al empezar cada frase; si Elvin está hablando (timer B del CIA2), espera.
//  - Subtítulo: se dibuja con las letras del juego de caracteres B sobre la imagen terminada, en el borde de abajo,
//    con un color según el humor.
//  - La mente (src/game/mind.js): al empezar la partida no conoce al agente (lo escanea y se presenta); en otra sala lo
//    piensa ("...") y lo reconoce ("!"), y se acuerda de lo que le vio hacer. Tiene una pupila en el visor que salta hacia
//    lo que mira (los ojos llevan a la cabeza), parpadea como la gente y dice de qué color es cada mueble y para qué
//    sirve. También vive mientras el agente revisa un mueble (HOOKS.searchFrames).

import VOICE from '../data/android-voice.json' with { type: 'json' };
import { decodeAdpcm } from '../audio/adpcm.js';
import { decodeOpus, opusAvailable, opusFailure } from '../audio/opus.js';
import { CPU_HZ } from '../machine/c64.js';
import { glyphFor, canShow } from './font.js';
import { rng, HOOKS as TOWER } from './expansion.js';
import { parseRoom } from './room-format.js';
import { PAL } from '../graphics/vic2.js';
import {
  createMood, feel, settle, exitPressure, dominant, voiceFor, shiftVoice, shiftVoiceSteps, envelope, SUBTITLE, snore, holdGrudge, cubicAt,
} from './android-mood.js';
import { composeFrame, spriteBytes, createArm, stepArm, HOVER, STRIKE, STRIKE_HIT, STRIKE_END, strikePhase, strikeArms, clawCell } from './android-art.js';
import {
  createMemory, remember, meet, recall, tell, createGaze, stepGaze, blink as blinkGaze, lookAt as lookAtGaze, createIdle,
  dominantColor, genderOf, register, observe, hadInside, contentKind, witness,
} from './mind.js';
import { makeSfx, prefixSfx } from './robot-sfx.js';

export { composeFrame, spriteBytes };

export const HOOKS = {
  init: 0x38D2, roomLoop: 0x724C, roomSwitch: 0xA248, robotColor: 0x9219,
  search: 0x9830, nothing: 0x98FA, piece: 0x995C, code: 0x9930, death: 0x95DA, giveUp: 0x71DC,
  liftUp: 0xACEF, liftDown: 0xAD7F, terminal: 0x9D09, card: 0x80FC, pocket: 0x3AC6, snooze: 0xA0E2,
  // Mientras el agente revisa un mueble el juego no pasa por el bucle de la sala: espera cada cuadro en su propio bucle
  // ($98A3, la barra de revisar; $99B4, el resultado, mientras sigue empujando arriba). Los robots del juego se mueven
  // igual (los mueve la interrupción de cada cuadro, $82E7 -> $8ECA); los personajes también, desde estos dos puntos.
  searchFrames: [0x98A6, 0x99B7],
  // En las plataformas móviles tampoco pasa por el bucle de la sala: el ascensor sube ($ACEF) o baja ($AD7F) de a
  // escalones y en cada uno espera dos cuadros ($AD23 y $AD50 al subir; $ADB7 y $ADE7 al bajar). Sin esto, todos se
  // quedaban quietos mientras el agente viajaba. $AD53 y $ADEA también son la vuelta de un bucle de dibujo que da varias
  // vueltas en el mismo cuadro: el tick corre una sola vez por cuadro.
  liftFrames: [0xAD26, 0xAD53, 0xADBA, 0xADEA],
};
// Código del juego que se da por sentado (se verifica antes de instalar).
const SIGNATURES = [
  [0x7249, '20 6B 7F A5 7E'], [0x7F6B, 'A9 01 18 65 E0'], [0xA248, 'A9 00 85 47'], [0x9217, 'A0 03 99 2B D0 88 10 FA'],
  [0xA68B, 'A9 C0 8D FC 43 8D FD 43 8D FE 43 8D FF 43'], [0x9830, '8A 48 20 BB 9B E6 3F'], [0x98FA, '4C D6 99'],
  [0x995C, 'E6 D6 20 3A 9C'], [0x992C, '68 E9 FC AA BD 24 9B'], [0x95DA, 'A5 43 10 03'], [0x71DC, '4C C0 95'],
  [0xACEF, 'E6 83 88'], [0xAD7F, 'E6 83 88'], [0x9D09, '20 6B 7F AD 11 D0'], [0x80FC, 'E6 D8'],
  [0x3AC6, '20 6B 7F AD 10 D0'], [0xA21A, '0D 00'], [0xA0E2, 'A9 40 85 47'],
  [0x98A3, '20 6B 7F A5 43 F0 07'], [0x99B4, '20 6B 7F A5 43 F0 0C'],
  [0xAD23, '20 6B 7F A5 E6'], [0xAD50, '20 6B 7F 20 4E AC'], [0xADB7, '20 6B 7F A5 E6'], [0xADE7, '20 6B 7F A0 02'],
];

export const SPRITE = 7;
const BIT = 1 << SPRITE;
// En qué parte de las salas donde puede estar aparece en cada partida (sin los otros personajes; con ellos lo reparte
// src/game/cast.js). Nunca en la sala de Elvin ni en los cuartos de claves (los muebles de la máquina y de las claves).
export const CENTINELA_SHARE = 0.25;
const SPECIAL_ROOM = new Set([0x15, 0x18, 0x19, 0x1A]);
// Bloques de datos de sprite prestados (banco del VIC-II en $4000): punteros $10 y $11. Se dibuja en uno mientras el
// VIC-II muestra el otro.
export const BLOCKS = [0x4400, 0x4440];
const POINTER = 0x43F8 + SPRITE;
const SNOOZES = 0x3439, RESETS = 0x3446;   // contadores del panel (dígitos del juego A: '0' = $80)
const FACE = { right: 0, front: 1, left: 2, back: 3 };   // orden de una vuelta: derecha, frente, izquierda, espaldas
const FACES = ['right', 'front', 'left', 'back'];
const RAINBOW = [2, 8, 7, 5, 3, 14, 4, 10];   // la banda de Centinela reprogramado
// Las claves de sol que le salen contento: la de Centinela (4 x 7) y la de Tuerca (3 x 6).
export const CLEF_ROWS = ['..#.', '.#.#', '..#.', '.##.', '#.##', '.##.', '.#..'];
export const CLEF_SMALL_ROWS = ['.#.', '#.#', '.##', '##.', '#.#', '.#.'];

// Colores de la banda que no se confunden con el fondo ni con los colores de los robots de la sala.
function roomColors(bg, a, c) {
  const avoid = [bg, a, c];
  const first = list => list.find(k => !avoid.includes(k)) ?? list[0];
  const band = first([6, 14, 1, 3, 15]);
  return { band, red: first([2, 10, 8]), hot: first([10, 7, 2]), white: first([1, 15, 7]), green: first([13, 5, 7]),
    sleep: first([11, 12, 9]) };
}

// ---------- subtítulos ----------
// Las letras son las de src/game/font.js (las del juego más las que faltan dibujadas igual).
export { canShow };

// Parte el texto en renglones de hasta `width` caracteres.
export function wrap(text, width = 40) {
  const lines = [''];
  for (const w of text.toUpperCase().split(' ')) {
    const cur = lines[lines.length - 1];
    if (!cur) lines[lines.length - 1] = w;
    else if (cur.length + 1 + w.length <= width) lines[lines.length - 1] = cur + ' ' + w;
    else lines.push(w);
  }
  return lines;
}

// ---------- voz ----------
const GAP = 0.09;   // segundos de silencio entre las partes de una frase con número

// Las grabaciones, decodificadas cuando se usan (de -1 a 1): Opus a 16 kHz (src/audio/opus.js) o, las de antes, ADPCM
// de 4 bits (src/audio/adpcm.js) o 16 niveles. Quedan en memoria las últimas (hasta CACHE_SAMPLES muestras: unos 16 MB),
// no todas: decodificadas, las casi 12.000 grabaciones ocuparían 1,8 GB.
const CACHE_SAMPLES = 4e6;
let warnedOpus = false;
export function voiceBank(voice = VOICE) {
  const cache = new Map();
  let cached = 0;
  const samples = id => {
    let s = cache.get(id);
    if (s) { cache.delete(id); cache.set(id, s); return s; }
    const c = voice.clips[id];
    // Si el decodificador de Opus todavía no está (se prepara al cargar la página, en milisegundos), esa frase sale
    // sin voz, sólo con el subtítulo, y no queda guardada.
    if (voice.codec === 'opus' && !opusAvailable()) {
      if (!warnedOpus) { warnedOpus = true; console.warn(`voz sin decodificar (${id}): ${opusFailure() ? opusFailure().message : 'el decodificador de Opus todavía no estaba listo'}`); }
      return new Float32Array(c.samples);
    }
    const bytes = typeof Buffer !== 'undefined' ? Buffer.from(c.data, 'base64') : Uint8Array.from(atob(c.data), ch => ch.charCodeAt(0));
    if (voice.codec === 'opus') s = decodeOpus(bytes, c.samples, voice.skip);
    else if (voice.codec === 'adpcm') s = decodeAdpcm(bytes, c.samples, c.i || 0);
    else {
      s = new Float32Array(c.samples);
      for (let i = 0; i < c.samples; i++) s[i] = (((i & 1) ? bytes[i >> 1] & 0x0F : bytes[i >> 1] >> 4) - 7.5) / 7.5;
    }
    cache.set(id, s);
    cached += s.length;
    while (cached > CACHE_SAMPLES && cache.size > 1) {
      const [old, o] = cache.entries().next().value;
      cache.delete(old);
      cached -= o.length;
    }
    return s;
  };
  const join = ids => {
    const parts = ids.map(samples), gap = Math.round(GAP * voice.rate);
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0) + gap * (parts.length + 1));
    let at = gap;
    for (const p of parts) { out.set(p, at); at += p.length + gap; }
    return out;
  };
  // El número: "una"/"veintiuna" si va con una palabra femenina, "un"/"veintiún" con una masculina, si no "uno".
  const number = (t, n) => (t.fem && voice.numbersFem && voice.numbersFem[n])
    || (t.masc && voice.numbersMasc && voice.numbersMasc[n]) || voice.numbers[n];
  return {
    rate: voice.rate,
    line: entry => ({ text: entry.text, samples: join([entry.clip]) }),
    template: (t, n) => {
      if (n === 1 && t.one) return { text: t.one.text, samples: join([t.one.clip]), clips: [t.one.clip] };
      const ids = [];
      if (t.a) ids.push(t.a);
      ids.push(number(t, n));
      if (t.b) ids.push(t.b);
      return { text: t.text.replace('{n}', String(n)), samples: join(ids), clips: ids };
    },
    // Una frase con el nombre de un mueble ("No había nada en {obj}."): lo de antes, el nombre y lo de después. Con
    // {nom}, el nombre sin artículo ("Objeto: heladera.", como habla Nabla).
    object: (t, key, who = t.who || 'centinela') => {
      const ids = [];
      if (t.a) ids.push(t.a);
      if (t.bare) ids.push(voice.objectsBare[who][key]);
      else ids.push((voice.objectsBy && voice.objectsBy[who] && voice.objectsBy[who][key]) || voice.objects[key]);
      if (t.b) ids.push(t.b);
      const text = t.bare ? t.text.replace('{nom}', voice.objectBareNames[key]) : t.text.replace('{obj}', voice.objectNames[key]);
      return { text, samples: join(ids), clips: ids };
    },
    // Varias partes seguidas en una sola frase (cada una con su texto y sus grabaciones).
    compose: parts => {
      const ids = parts.flatMap(p => p.clips || [p.clip]);
      return { text: parts.map(p => p.text).join(' '), samples: join(ids), clips: ids };
    },
  };
}

// ---------- grilla de movimiento ----------
// Celda (c, r): esquina de arriba a la izquierda del sprite en caracteres; ocupa 3 columnas y 3 filas.
// Píxeles del sprite: x = 8c + 24, y = 8r + 52 (los objetos parados en el piso F terminan en la línea 8F + 51).
const cellX = c => 8 * c + 24, cellY = r => 8 * r + 52;

export function roomGrid(room) {
  const solid = Array.from({ length: 25 }, () => new Uint8Array(40));
  for (const p of room.platforms) for (let c = p.col; c <= p.col + p.len && c < 40; c++) if (p.row < 25) solid[p.row][c] = 1;
  for (const d of room.doors) if (d.row + 5 < 25) solid[d.row + 5][d.col] = 1;
  const valid = new Uint8Array(40 * 25), floor = new Uint8Array(40 * 25);
  for (let r = 1; r <= 21; r++) for (let c = 1; c <= 36; c++) {
    let ok = true;
    for (let y = r; y <= r + 2 && ok; y++) for (let x = c; x <= c + 2; x++) if (solid[y][x]) { ok = false; break; }
    if (!ok) continue;
    valid[r * 40 + c] = 1;
    if (r + 3 <= 24 && (solid[r + 3][c] || solid[r + 3][c + 1] || solid[r + 3][c + 2])) floor[r * 40 + c] = 1;
  }
  // Camino más corto (de a una celda en 4 direcciones) hasta la primera celda que cumpla `goal`.
  const path = (from, goal) => {
    const prev = new Int16Array(40 * 25).fill(-1);
    const q = [from]; prev[from] = from;
    for (let i = 0; i < q.length; i++) {
      const k = q[i];
      if (goal(k)) {
        const out = [];
        for (let x = k; x !== from; x = prev[x]) out.push(x);
        return out.reverse();
      }
      for (const n of [k - 1, k + 1, k - 40, k + 40]) if (n >= 0 && n < 1000 && valid[n] && prev[n] < 0) { prev[n] = k; q.push(n); }
    }
    return null;
  };
  return { solid, valid, floor, path };
}

// Velocidad máxima (píxeles por cuadro) según lo que está haciendo; los robots del juego andan a 1 o 2.
const SPEED = { patrol: 1, approach: 1.2, corner: 1.5, follow: 2, confront: 2, evade: 2.2, flee: 2.4, call: 1.8, mission: 2.2 };

// ---------- el androide ----------
// Qué es cada mueble (su tipo en la tabla $232C del juego: 5 bytes por tipo, con los caracteres y el ancho) para que
// Centinela lo comente; los que no se distinguen bien en el dibujo van como "aparato" u "otro". La terminal ($02) va
// aparte; las baldosas y la terminal de los cuartos de claves y la máquina de Elvin no se comentan.
export const FURNITURE_CAT = {
  0x00: 'mueble_otro', 0x01: 'mueble_aparato', 0x03: 'mueble_aparato', 0x04: 'mueble_cama', 0x05: 'mueble_comoda',
  0x06: 'mueble_mesita', 0x07: 'mueble_golosinas', 0x08: 'mueble_escritorio', 0x09: 'mueble_aparato',
  0x0A: 'mueble_chimenea', 0x0B: 'mueble_sillon', 0x0C: 'mueble_banera', 0x0D: 'mueble_lavatorio', 0x0E: 'mueble_otro',
  0x0F: 'mueble_inodoro', 0x10: 'mueble_velador', 0x11: 'mueble_sofa', 0x12: 'mueble_archivero', 0x13: 'mueble_tele',
  0x14: 'mueble_biblioteca', 0x16: 'mueble_compu', 0x17: 'mueble_heladera',
};
export const TERMINAL_TYPE = 0x02;
const FURNITURE_TABLE = 0x232C;

// Ayudas que el jugador puede tener activadas (Opciones) y la categoría de burlas de cada una.
export const CHEATS = [
  ['noRobotDeath', 'trampa_robots'], ['infiniteTime', 'trampa_tiempo'], ['freeCodes', 'trampa_claves'],
  ['exitOpen', 'trampa_puerta'],
];

// flags: las ayudas activas ({ noRobotDeath, infiniteTime, freeCodes, exitOpen }); Centinela se da cuenta y se burla.
export function installAndroid(m, { voice = VOICE, onEvent = () => {}, flags = {} } = {}) {
  const st = m.expansion;
  if (!st) throw new Error('el androide necesita la torre ampliada');
  const ram = m.bus.ram, vic = m.vic;
  for (const [addr, text] of SIGNATURES) {
    text.split(' ').map(h => parseInt(h, 16)).forEach((v, i) => {
      if (ram[addr + i] !== v) throw new Error(`androide: en $${(addr + i).toString(16).toUpperCase()} se esperaba $${v.toString(16).toUpperCase()}`);
    });
  }
  const bank = voiceBank(voice);
  const frameCache = new Map();
  const frameBytes = key => {
    let b = frameCache.get(key);
    if (!b) {
      const [face, left, right, flame, tick, visor, eye = '', lid = 'open'] = key.split('|');
      b = spriteBytes(composeFrame({ face, left, right, flame, tick: +tick, visor, eye: eye === '' ? null : +eye, lid }));
      frameCache.set(key, b);
    }
    return b;
  };
  // Salas donde puede estar: las que dejan libre el sprite 7 (hasta 3 robots), sin la de Elvin ni los cuartos de claves.
  // En cada partida, al azar, en CENTINELA_SHARE de ellas (pedido del usuario: que no aparezca tanto): se elige cuando el
  // juego termina de armar la torre (afterMap de src/game/expansion.js), con su semilla. Con los otros personajes,
  // src/game/cast.js los reparte a todos juntos (y vuelve a elegir éstas), para que no se amontonen.
  const robotsOf = st.rooms.map(r => (r.original ? parseRoom(ram, r.addr) : r.room).robots.length);
  function pickHosts() {
    const r = rng(((st.seed || 1) ^ 0xCE471E1A) >>> 0);
    const can = st.rooms.filter((room, i) => robotsOf[i] <= 3 && !roomInfo(room).furniture.some(f => SPECIAL_ROOM.has(f.type)));
    an.hosts = new Set(r.shuffle(can.map(room => room.number)).slice(0, Math.ceil(can.length * CENTINELA_SHARE)));
  }
  const an = {
    hosts: new Set(),
    active: null, talk: null, script: null, spoken: [], said: 0, mem: null, frame: 0, mood: createMood(), moodName: 'neutral',
    listeners: [], castLock: false, forced: null,
    // Quién está mirando en la sala (para la memoria): Centinela acá; Tuerca y Nabla los agrega src/game/cast.js.
    present: { centinela: () => !!(an.active && !an.active.asleep), tuerca: () => false, nabla: () => false },
  };
  m.android = an;
  pickHosts();
  m.addHook(TOWER.afterMap, () => pickHosts());
  // Los ruiditos de los personajes (src/game/robot-sfx.js, con ZzFX): siempre iguales con la misma semilla.
  an.sfx = makeSfx(rng((st.seed || 1) ^ 0x5F0B1E5), bank.rate);

  // ---- memoria: todo lo que hace el jugador, en cualquier sala ----
  function resetMemory() {
    an.mem = {
      start: m.framesDone, pieces: [], codes: { siesta: 0, reinicio: 0 }, nothing: 0, searches: 0, jumps: 0, falls: 0,
      deaths: [], giveUps: 0, lifts: 0, terminals: 0, cards: 0, pocket: 0, rooms: new Set(), walkPx: 0, dodges: 0,
      jumpRobots: 0, maxFloor: 0, lastDeath: m.framesDone, lastSurvive: m.framesDone, pending: [], exitSeen: false,
      exitWasOpen: false, introduced: false, naps: [], napRecalled: 0,
    };
    an.mood = createMood();
    an.moodName = 'neutral';
    an.rand = rng((st.seed || 1) ^ 0xB10E5EED);
    // Lo que los tres recuerdan del agente (src/game/mind.js): al empezar la partida nadie lo conoce.
    an.mind = createMemory();
    // (con la semilla a mano: al cargar una partida guardada se vuelve a armar igual, src/game/savegame.js)
    an.idleSeed = ((st.seed || 1) ^ 0x1D1E) >>> 0;
    an.idle = createIdle(an.idleSeed);
    an.bags = new Map();
    an.cool = new Map();
    an.lastEnd = -1e9;
    an.queue = [];
    an.script = null;
    an.lastRoom = null;
    an.danger = null;
  }
  resetMemory();
  const mem = () => an.mem;
  const roomNumber = () => (st.current ? st.current.number : null);
  const minutes = since => Math.floor((m.framesDone - since) / 50 / 60);
  const worldRow = number => { const c = st.world && number !== null ? st.world.cells.indexOf(number) : -1; return c < 0 ? null : Math.floor(c / 9); };
  const digit = v => (v >= 0x80 && v <= 0x89 ? v - 0x80 : 0);
  const deathsIn = room => an.mem.deaths.filter(d => d.room === room).length;

  // Muebles sin revisar en una sala ya visitada (que no sea la actual).
  function unsearchedRoom() {
    for (const number of an.mem.rooms) {
      if (number === roomNumber()) continue;
      const r = st.rooms[number];
      const bytes = r.original ? ram.subarray(r.addr, r.addr + r.length) : (st.staged === r ? ram.subarray(0x0400, 0x0400 + r.length) : r.bytes);
      const room = parseRoom(bytes, 0);
      if (room.furniture.some(f => ![0x02, 0x15, 0x18, 0x19, 0x1A].includes(f.type) && ![0xF0, 0xFE, 0xFB].includes(f.content))) return number;
    }
    return null;
  }

  function stat(name) {
    const M = an.mem;
    const D = M.deaths;
    switch (name) {
      case 'pieces': return ram[0xD6];
      case 'missing': return 36 - ram[0xD6];
      case 'solved': return ram[0xD8];
      case 'rooms': return M.rooms.size;
      case 'searches': return M.searches;
      case 'jumps': return M.jumps;
      case 'deaths': return D.length;
      case 'snoozes': return digit(ram[SNOOZES]);
      case 'resets': return digit(ram[RESETS]);
      case 'minutes': return minutes(M.start);
      case 'lastPieceRoom': return M.pieces.length ? M.pieces[M.pieces.length - 1].room : null;
      case 'firstPieceRoom': return M.pieces.length > 1 ? M.pieces[0].room : null;
      case 'unsearchedRoom': return unsearchedRoom();
      case 'lastFallRoom': { const d = D.filter(x => x.why === 2).pop(); return d ? d.room : null; }
      case 'lastRobotRoom': { const d = D.filter(x => x.why !== 2).pop(); return d ? d.room : null; }
      case 'lastDeathRoom': return D.length ? D[D.length - 1].room : null;
      case 'room': return roomNumber();
      case 'floor': { const r = worldRow(roomNumber()); return r === null ? null : st.world.rows - r; }
      case 'floorsLeft': { const r = worldRow(roomNumber()); return r === null || r === 0 ? null : r; }
      case 'roomDeaths': return deathsIn(roomNumber());
      case 'robotDeaths': return D.filter(x => x.why !== 2).length;
      case 'fallDeaths': return D.filter(x => x.why === 2).length;
      case 'dodges': return M.dodges;
      case 'maxFloor': return M.maxFloor || null;
      case 'lifts': return M.lifts;
      case 'terminals': return M.terminals;
      case 'nothing': return M.nothing;
      case 'minutesSinceDeath': return minutes(M.lastDeath);
      case 'giveUps': return M.giveUps;
      case 'naps': return M.naps.length;                                              // veces que lo durmieron
      case 'lastNapRoom': return M.naps.length ? M.naps[M.naps.length - 1].room : null;
      default: return null;
    }
  }

  // Rasgos del jugador según lo que hizo (para las frases de "perfil").
  function traits() {
    const M = an.mem, min = Math.max(1, minutes(M.start)), out = [];
    if (M.jumps >= 10 && M.jumps / min >= 3) out.push('perfil_saltarin');
    if (M.deaths.length >= 3) out.push('perfil_temerario');
    if (!M.deaths.length && min >= 8) out.push('perfil_cuidadoso');
    if (M.rooms.size >= 15) out.push('perfil_explorador');
    if (M.searches >= 20 && M.nothing >= 10) out.push('perfil_buscador');
    if (M.walkPx / min >= 4000) out.push('perfil_corredor');
    return out;
  }

  // ---- charla ----
  const engineSpeaking = () => (m.cia2.crb & 1) !== 0;
  // Saca de una bolsa mezclada: no repite hasta haber dicho todas.
  function draw1(key, n) {
    let bag = an.bags.get(key);
    if (!bag || !bag.length) { bag = an.rand.shuffle(Array.from({ length: n }, (_, i) => i)); an.bags.set(key, bag); }
    return bag.pop();
  }
  // Liberado con su tarjeta (src/game/freedom.js) ya no está contra el agente: lo que iba a decir sale de la versión
  // 'libre_' de la categoría (lo cuida, lo felicita, le pide perdón por lo de antes); lo que no tiene versión de
  // liberado y es de vigilante (órdenes, amenazas, burlas por las muertes) no lo dice.
  const FREE_SKIP = new Set(['no_saldras', 'ordena_disparar', 'ordena_atrapar', 'rencor', 'risa', 'terminal_amenaza',
    'enojado', 'furioso', 'trampa_robots', 'trampa_tiempo', 'trampa_claves', 'trampa_puerta', 'trampa_varias',
    'trampa_caida', 'recuerda_siesta', 'otra_siesta', 'reporte', 'centinela_burla', 'centinela_reporta',
    'centinela_llama_nabla', 'centinela_no_colabora', 'centinela_desquite', 'centinela_convocado']);
  function freeCat(cat) {
    if (!freedNow()) return cat;
    const alt = 'libre_' + cat;
    if (voice.categories[alt] && voice.categories[alt].length) return alt;
    return FREE_SKIP.has(cat) || cat.startsWith('centinela_calla') || cat.startsWith('centinela_reta') ? null : cat;
  }
  an.freeCat = freeCat;
  function pick(cat) {
    cat = freeCat(cat);
    if (!cat) return null;
    const list = voice.categories[cat];
    if (!list || !list.length) return null;
    const entry = list[draw1(cat, list.length)];
    return { ...bank.line(entry), cat, id: entry.clip };
  }
  // Una escena: varias frases seguidas. Devuelve la primera; las otras quedan en an.script.
  // (Liberado: las escenas de liberado; las de vigilante, enojado o burlón, no.)
  const FREE_SCENES_SKIP = new Set(['enojado', 'asustado', 'muerte', 'contento', 'siesta']);
  function scene(kind) {
    if (freedNow()) {
      if (voice.dialogues && voice.dialogues['libre_' + kind]) kind = 'libre_' + kind;
      else if (FREE_SCENES_SKIP.has(kind)) return null;
    }
    const list = voice.dialogues && voice.dialogues[kind];
    if (!list || !list.length) return null;
    const lines = list[draw1('d-' + kind, list.length)].map(entry => ({ ...bank.line(entry), cat: 'd-' + kind, id: entry.clip }));
    an.script = lines.length > 1 ? { kind, lines: lines.slice(1) } : null;
    return lines[0];
  }
  // Las frases que hablan de un mueble como si estuviera ahí (ver isGone).
  const PRESENT_KINDS = new Set(['que_es', 'revisando', 'pista_pieza', 'pista_siesta', 'pista_reinicio', 'pista_vacia',
    'pista_llave_roja', 'pista_llave_verde', 'pista_llave_azul']);
  // Una frase con el nombre del mueble: mientras lo revisa ('revisando'), si no había nada ('vacio') o si había una
  // pieza ('pieza'), y las de la memoria y de qué es cada cosa. Sale de una bolsa por tipo, como las frases sueltas.
  // who: de quién son las plantillas (null: cualquiera de ese tipo).
  function objectLine(kind, f, who = null) {
    if ((PRESENT_KINDS.has(kind) || kind === 'muestra') && isGone(f)) return null;   // (ya no está: no se habla de él como si estuviera)
    const key = f && f.cat ? f.cat.slice('mueble_'.length) : null;
    // Centinela liberado: las de liberado ('libre_revisando'...), si hay.
    if ((who === null || who === 'centinela') && freedNow()
      && (voice.objectTemplates || []).some(t => t.kind === 'libre_' + kind && (t.who || 'centinela') === 'centinela')) kind = 'libre_' + kind;
    const list = (voice.objectTemplates || []).filter(t => t.kind === kind && (who === null || (t.who || 'centinela') === who));
    if (!key || !voice.objects || !voice.objects[key] || !list.length) return null;
    const t = list[draw1(`ot-${kind}-${who}`, list.length)];
    return { ...bank.object(t, key, t.who || 'centinela'), cat: 'objeto', id: `ot-${t.id}+${key}` };
  }
  // El mueble que el agente estaba revisando (si todavía está al lado; la revisión termina en este momento).
  function searched() {
    const a = an.active, s = a && a.searching;
    if (!s) return null;
    a.searching = null;
    return an.frame - s.frame < 50 * 30 ? s.f : null;
  }

  // Algo de su memoria, con número. `prefer`: estadísticas que van con su humor.
  const GOOD = ['pieces', 'solved', 'rooms', 'dodges', 'maxFloor', 'floorsLeft', 'minutesSinceDeath', 'searches', 'snoozes', 'resets'];
  const BAD = ['deaths', 'robotDeaths', 'fallDeaths', 'roomDeaths', 'lastDeathRoom', 'lastFallRoom', 'lastRobotRoom', 'nothing', 'giveUps', 'missing', 'minutes'];
  function memoryLine(prefer = null) {
    // (Las plantillas de liberado, 'libre', sólo liberado; las otras, sólo sin liberar.)
    const freed = freedNow();
    const ok = voice.templates.filter(t => { const v = stat(t.stat); return !!t.libre === freed && v !== null && v >= t.min && v <= 99; });
    const pool = prefer ? ok.filter(t => prefer.includes(t.stat)) : ok;
    const list = pool.length ? pool : ok;
    if (!list.length) return null;
    const t = list[an.rand.int(list.length)];
    return { ...bank.template(t, stat(t.stat)), cat: 'memoria', id: t.id };
  }

  // ---- reconocer al agente, acordarse de lo que hizo y decir qué es cada cosa (para los tres) ----
  // Las frases de lo que le vieron hacer: las que nombran el mueble (plantillas con {obj} o {nom}) y las otras.
  const DEED_CAT = {
    centinela: { muere: 'recuerda_muerte', esquiva: 'recuerda_esquiva', salta: 'recuerda_salto', terminal: 'recuerda_terminal' },
    tuerca: { muere: 'tuerca_recuerda_muerte', esquiva: 'tuerca_recuerda_esquiva', salta: 'tuerca_recuerda_salto' },
    nabla: { muere: 'nabla_recuerda_muerte', esquiva: 'nabla_recuerda_esquiva', salta: 'nabla_recuerda_salto' },
  };
  const DEED_OBJ = { revisa: 'recuerda_revisa', pieza: 'recuerda_pieza', nada: 'recuerda_nada', pista: 'recuerda_pista' };
  const hasTemplate = (kind, who) => (voice.objectTemplates || []).some(t => t.kind === kind && (t.who || 'centinela') === who);
  function deedLine(who, d) {
    if (!d) return null;
    if (d.obj && DEED_OBJ[d.kind] && hasTemplate(DEED_OBJ[d.kind], who)) {
      const u = objectLine(DEED_OBJ[d.kind], { cat: 'mueble_' + d.obj }, who);
      return u && { ...u, cat: who === 'centinela' ? 'recuerdo' : `${who}_recuerdo` };
    }
    const cat = DEED_CAT[who] && DEED_CAT[who][d.kind];
    return cat ? pick(cat) : null;
  }
  // Algo que le vio hacer y todavía no le recordó (una vez cada cosa), con la frase de quien lo dice.
  function recallLine(who, opts = {}) {
    const kinds = [...Object.keys(DEED_CAT[who] || {}), ...Object.keys(DEED_OBJ).filter(k => hasTemplate(DEED_OBJ[k], who))];
    return deedLine(who, recall(an.mind, who, { kinds, ...opts }));
  }
  // Un ruidito antes de la frase (src/game/robot-sfx.js): "bip-bip" reconocido, la campanita de la idea...
  const withSfx = (utt, name) => (utt && an.sfx[name] ? { ...utt, samples: prefixSfx(an.sfx[name], utt.samples, 0.05, bank.rate) } : utt);
  // Lo que sabe de un mueble: qué es, de qué color (el que más tiene su dibujo) y para qué sirve.
  function objectFacts(f) {
    const key = objKey(f);
    if (!key || !voice.objectInfo || !voice.objectNames[key]) return null;
    const color = dominantColor(vic.frame, f, vic.regs[0x21] & 15, PAL.VISIBLE_W);
    const name = voice.objectNames[key];
    return { key, name, gender: genderOf(name), color, use: voice.objectInfo.uses[key] };
  }
  // Cómo lo dice cada uno, en dos frases: qué es y de qué color ("¡Mirá, la heladera! ¡Es blanca!"), y para qué sirve
  // ("Sirve para enfriar la comida. ¡Y la pizza!"). Centinela, que ya lo nombró, dice el color y para qué sirve juntos.
  function describe(who, f, { name = true } = {}) {
    if (isGone(f)) return [];
    const o = objectFacts(f);
    if (!o) return [];
    const colorEntry = o.color === null ? null : voice.objectInfo.colorLines[who][o.color][o.gender];
    const useEntry = o.use && o.use[who];
    const cat = who === 'centinela' ? 'objeto' : `${who}_objeto`;
    const id = `desc-${who}-${o.key}-${o.color}`;
    if (!name) {
      const parts = [colorEntry, useEntry].filter(Boolean).map(e => ({ text: e.text, clips: [e.clip] }));
      return parts.length ? [{ ...bank.compose(parts), cat, id }] : [];
    }
    const list = (voice.objectTemplates || []).filter(t => t.kind === 'que_es' && (t.who || 'centinela') === who);
    if (!list.length) return [];
    const head = bank.object(list[draw1(`que-${who}`, list.length)], o.key, who);
    const first = colorEntry ? bank.compose([head, { text: colorEntry.text, clips: [colorEntry.clip] }]) : head;
    return [{ ...first, cat, id }, useEntry && { ...bank.line(useEntry), cat, id: id + '-uso' }].filter(Boolean);
  }
  an.objectFacts = objectFacts;
  an.describe = describe;
  an.recallLine = recallLine;
  an.withSfx = withSfx;
  // who: quién habla (centinela, tuerca o nabla: cada uno con su voz); prefix: su nombre en el subtítulo; hold: cuadros
  // de silencio después de la frase.
  // Las voces ya armadas de las últimas frases (la misma frase con la misma voz sale al instante, sin trabar el juego).
  // Las que tartamudean o se traban (al azar) se arman cada vez.
  const voiceCache = new Map(), NO_AUDIO = new Float32Array(0), NO_ENV = new Float32Array(0);
  // Las primeras palabras de la partida: Centinela todavía no se presentó (o está en medio de la presentación). Mientras
  // tanto sólo habla él, tranquilo (ánimo neutro): no conoce al agente y es el primero que le habla.
  an.firstRoomHost = true;     // ¿está siempre en la primera sala? (las pruebas lo apagan para tenerlo fuera)
  an.firstWords = () => {
    const a = an.active;
    if (!a || a.asleep) return false;
    return !mem().introduced || !!(an.script && an.script.kind === 'presentacion') || !!(an.talk && an.talk.cat === 'd-presentacion');
  };
  // La voz de una frase: al instante, salvo el susurro (lo único pesado), que se arma de a pedazos en los cuadros
  // siguientes (ver shiftVoiceSteps): la frase empieza a sonar cuando está lista, uno o dos cuadros después. El pedazo
  // de cada cuadro es siempre el mismo (no depende de la máquina): todo pasa igual en cualquier computadora.
  function voiceUp(t, utt, v) {
    const key = v.stutter || v.glitch || !utt.id ? null
      : utt.id + '|' + utt.text + '|' + utt.samples.length + '|' + JSON.stringify(v);   // la frase y la voz
    const hit = key && voiceCache.get(key);
    if (hit) { voiceCache.delete(key); voiceCache.set(key, hit); voiceReady(t, hit); return; }
    t.job = { gen: shiftVoiceSteps(utt.samples, bank.rate, v, an.rand, v.whisper ? rng(an.rand.int(1 << 30)) : an.rand), key };
    stepVoice(t);
  }
  function stepVoice(t) {
    const r = t.job.gen.next();
    if (!r.done) return;
    const { key } = t.job;
    t.job = null;
    if (key) { voiceCache.set(key, r.value); if (voiceCache.size > 48) voiceCache.delete(voiceCache.keys().next().value); }
    voiceReady(t, r.value);
  }
  function voiceReady(t, audio) {
    t.audio = audio;
    t.env = envelope(audio, bank.rate);
    t.pan = panOf(t.who);
    t.start = m.cycles;
    t.until = an.frame + Math.ceil(audio.length / bank.rate * 50) + t.hold;
  }
  function speak(utt, who = 'centinela', prefix = null, holdFrames = null) {
    if (!utt) return false;
    // La voz de su humor (tono, velocidad, ritmo, pausas, grito o susurro según la frase...) se calcula una vez, al
    // empezar la frase.
    const v = voiceFor(an.moodName, utt.cat, an.rand, who, utt.feel || null);
    const hold = holdFrames ?? (an.script ? 10 : 40);    // en una escena, la frase siguiente llega enseguida
    an.talk = {
      ...utt, who, voice: v, mood: an.moodName, audio: NO_AUDIO, env: NO_ENV, start: m.cycles, until: an.frame + 1e6, hold,
      job: null, rows: wrap(prefix ? prefix + utt.text : utt.text),
    };
    voiceUp(an.talk, utt, v);
    an.said++;
    an.spoken.push(utt.id);
    onEvent({ type: 'android-talk', text: utt.text, cat: utt.cat, mood: an.moodName, who });
    return true;
  }
  // Un ruidito solo no cuenta como haber hablado (no demora la frase siguiente).
  function stopTalk() {
    if (!an.talk) return;
    const was = an.talk;
    an.talk = null;
    if (was.sfx) return;
    an.lastEnd = an.frame;
  }

  // Una reacción a lo que hizo el jugador (sólo si el androide está en la sala). Prioridad y descanso por tipo.
  const COOLDOWN = { salta: 400, camina: 1000, corre: 900, cae: 300, ascensor: 600, revisa: 500, robot_cerca: 900,
    sale: 600, no_saldras: 600, terminal: 600, terminal_amenaza: 600, terminal_miedo: 500, terminal_cerca: 900,
    ordena_disparar: 450, ordena_atrapar: 400, sortea: 500, salta_robot: 400, espanto: 400, sin_morir: 12000, racha: 1500 };
  const PRIORITY = { risa: 10, muere_robot: 9, muere_caida: 9, muere_varias: 9, misma_sala: 9, rendirse: 9, pieza: 9,
    racha: 9, siesta: 8, reinicio: 8, centinela_libre: 9, centinela_desvelado: 8, centinela_tarjeta: 8, centinela_tarjeta_mia: 8,
    centinela_va_desarmar: 7, centinela_desarma: 7, centinela_ataca_nabla: 7, terminal_miedo: 8, salta_robot: 7, sortea: 7, espanto: 7, terminal_amenaza: 7,
    ordena_atrapar: 7, ordena_disparar: 6, objeto: 6, nada: 6, terminal: 6, cae: 6, revisa: 5, terminal_cerca: 5, no_saldras: 5,
    salta: 5, sale: 5, sin_morir: 4, ascensor: 4, robot_cerca: 4, corre: 3, quieto: 3, camina: 2 };
  const priorityOf = cat => PRIORITY[cat] || (cat.startsWith('mueble_') ? 5 : 1);
  // Guarda hasta 3 reacciones pendientes, de la más importante a la menos; `then` se dice justo después; `data` va con
  // la reacción (el mueble y qué decir de él, para 'objeto').
  function react(cat, then = null, data = null) {
    if (!an.active || an.active.asleep) return;        // dormido no reacciona (pero lo anota igual)
    const cd = COOLDOWN[cat] || 0;
    if (cd && an.frame - (an.cool.get(cat) ?? -1e9) < cd) return;
    if (an.queue.some(q => q.cat === cat)) return;
    const p = priorityOf(cat);
    an.queue.push({ cat, p, age: 0, data });
    if (then) an.queue.push({ cat: then, p: p - 0.5, age: 0 });
    an.queue.sort((x, y) => y.p - x.p);
    an.queue.length = Math.min(an.queue.length, 3);
  }

  // ---- la memoria de los tres (src/game/mind.js): qué hizo el agente y quién lo vio ----
  // Los muebles de la sala actual (esté o no Centinela).
  let furnCache = { room: null, list: [] };
  function roomFurniture() {
    const room = st.current;
    if (!room) return [];
    if (furnCache.room !== room) furnCache = { room, list: roomInfo(room).furniture };
    return furnCache.list;
  }
  function furnitureNear(ag, margin) {
    let best = null, bestD = Infinity;
    for (const f of roomFurniture()) {
      if (f.floor !== ag.row || ag.x < f.x0 - margin || ag.x > f.x1 + margin || isGone(f)) continue;
      const d = Math.abs(ag.x - (f.x0 + f.x1) / 2);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }
  const objKey = f => (f && f.cat ? f.cat.slice('mueble_'.length) : null);
  const fkey = f => f.row * 40 + f.col;
  // Lo que tiene ahora un mueble de la sala actual (los datos de la sala cambian cuando el agente termina de revisarlo).
  // Se lee una vez por cuadro.
  let contents = { frame: -1, room: null, map: null };
  function currentContent(f) {
    if (!st.current) return f.content;
    if (contents.frame !== an.frame || contents.room !== st.current) {
      contents = { frame: an.frame, room: st.current, map: new Map(roomInfo(st.current).furniture.map(x => [x.row * 40 + x.col, x.content])) };
    }
    const c = contents.map.get(f.row * 40 + f.col);
    return c === undefined ? f.content : c;
  }
  an.currentContent = currentContent;
  // ¿Ya no está? Al terminar de revisarlo, el juego le pone $F0 y lo borra de la pantalla ($9B28: caracteres vacíos).
  const isGone = f => !!f && currentContent(f) === 0xF0;
  an.isGone = isGone;
  // Pedido del usuario: "cuando algún objeto se terminó de buscar y desapareció los robots asuman que ese objeto ya se
  // juntó, o sea que no está más y no pueden señalarlo o hablar de ese objeto". Las frases que hablan de un mueble como
  // si estuviera (qué es, "¿todavía revisando...?", las pistas de Tuerca: "en la heladera hay una pieza") no se dicen de
  // uno que ya no está, aunque las hayan pensado antes de que se borrara (las que esperan su turno se olvidan; ver
  // también src/game/cast.js y src/game/crew.js: tampoco lo señalan). Las del recuerdo sí: "había", "te la llevaste".
  an.PRESENT_KINDS = PRESENT_KINDS;
  // ¿El agente está revisando ese mueble ahora? (en la pose de revisar, $3F = $0F, el último que empezó a revisar): no
  // hace falta que se lo muestren, y cuando termine se borra.
  an.beingSearched = f => {
    const s = an.lastSearch;
    return !!(f && s && agent().pose === 0x0F && s.row === f.row && s.col === f.col);
  };
  // Lo vieron los que están en la sala (y siempre las cámaras de Centinela).
  const witnesses = () => [...Object.keys(an.present).filter(w => an.present[w]()), 'camara'];
  function deed(kind, extra = {}, by = witnesses()) {
    return remember(an.mind, kind, { room: roomNumber(), frame: an.frame, ...extra }, by);
  }
  an.deed = deed;
  const onFurniture = (kind, f, extra = {}) => (f && f.cat ? deed(kind, { obj: objKey(f), key: fkey(f), ...extra }) : null);

  // ---- lo que pasa: memoria, ánimo y reacción ----
  function happen(what, extra = {}) {
    const M = mem();
    // Para la memoria de los tres: lo que hizo y quién lo vio. Los que lo ven revisar un mueble no se sorprenden después
    // de que falte lo que tenía.
    if (what === 'search') { const f = furnitureNear(agent(), 8); an.lastSearch = f; an.searchedAt = an.frame; onFurniture('revisa', f); }
    if (['nothing', 'piece', 'code'].includes(what) && an.lastSearch && st.current) {
      for (const w of witnesses()) if (w !== 'camara') witness(an.mind, w, st.current.number, an.lastSearch);
    }
    if (what === 'nothing') onFurniture('nada', an.lastSearch);
    else if (what === 'piece') onFurniture('pieza', an.lastSearch);
    else if (what === 'code') onFurniture('clave', an.lastSearch, { why: extra.kind });
    else if (what === 'terminal') deed('terminal');
    else if (what === 'death') deed('muere', { why: extra.why });
    else if (what === 'jump' && extra.overRobot) deed('salta');
    else if (what === 'dodge') deed('esquiva', { why: 'robot' });
    for (const fn of an.listeners) fn(what, extra);
    switch (what) {
      case 'search': {
        // Sabe qué mueble está revisando: si todavía no lo comentó, dice algo de ese mueble. Mientras lo revisa, sigue
        // atento (perceive) y al terminar comenta lo que salió (nada o una pieza) con el nombre del mueble.
        M.searches++;
        const a = an.active, f = a && !a.asleep ? furnitureAt(a, agent(), 8) : null;
        // Ese mueble ya estaba revisado: se acuerda de lo que tenía (si no lo dijo antes otro de la familia).
        const had = f && f.cat && st.current && contentKind(currentContent(f)) === 'revisado' ? hadInside(an.mind, st.current.number, f) : null;
        if (f && f.cat && (!a.searching || a.searching.f !== f)) a.searching = { f, frame: an.frame, mid: false };
        if (had && an.teniaAt !== an.frame && an.rand() < 0.7) react('objeto', null, { kind: 'tenia_' + had.kind, f });
        else if (f && f.cat) {
          if (!a.furnitureSaid.has(f)) { a.furnitureSaid.add(f); an.lastFurniture = f; react(f.cat, null, { f }); }
          else react('revisa');
        } else react('revisa');
        break;
      }
      case 'nothing': {
        M.nothing++;
        feel(an.mood, 'nothing');
        const f = searched();
        if (f && an.rand() < 0.6) react('objeto', null, { kind: 'vacio', f });
        else react('nada');
        break;
      }
      case 'piece': {
        const last = M.pieces.length ? M.pieces[M.pieces.length - 1] : null;
        M.pieces.push({ room: roomNumber(), frame: m.framesDone });
        feel(an.mood, 'piece');
        const f = searched();
        if (last && m.framesDone - last.frame < 50 * 150) { feel(an.mood, 'racha'); react('racha'); }
        else if (f && an.rand() < 0.45) react('objeto', null, { kind: 'pieza', f });
        else react('pieza');
        break;
      }
      case 'code': M.codes[extra.kind]++; feel(an.mood, 'code'); react(extra.kind); break;
      // Si ya lo durmieron alguna vez, ver al agente en una terminal lo pone en guardia.
      case 'terminal': M.terminals++; react(M.naps.length ? 'terminal_amenaza' : 'terminal'); break;
      case 'lift': M.lifts++; react('ascensor'); break;
      case 'card': M.cards++; feel(an.mood, 'card'); M.pending.push('tarjeta'); break;
      case 'giveUp': M.giveUps++; feel(an.mood, 'giveUp', an.frame); react('risa', 'rendirse'); break;
      case 'death': {
        const room = roomNumber(), before = deathsIn(room);
        M.deaths.push({ why: extra.why, room, frame: m.framesDone });
        M.lastDeath = M.lastSurvive = m.framesDone;
        an.danger = null;
        feel(an.mood, 'death', an.frame);
        let then = before >= 1 ? 'misma_sala' : M.deaths.length >= 2 ? 'muere_varias' : extra.why === 2 ? 'muere_caida' : 'muere_robot';
        // Con los robots sin daño, una caída es todavía más graciosa.
        if (extra.why === 2 && flags.noRobotDeath && an.rand() < 0.5) then = 'trampa_caida';
        react('risa', then);
        break;
      }
      case 'fall': M.falls++; feel(an.mood, 'fall'); react('cae'); break;
      case 'jump':
        M.jumps++;
        if (extra.overRobot) { M.jumpRobots++; feel(an.mood, 'jumpRobot'); react('salta_robot'); } else react('salta');
        break;
      case 'dodge': M.dodges++; feel(an.mood, 'dodge'); react('sortea'); break;
      case 'idle': feel(an.mood, 'idle'); react('quieto'); break;
      case 'rush': feel(an.mood, 'rush'); react('espanto'); break;
      case 'survive': M.lastSurvive = m.framesDone; feel(an.mood, 'survive'); react('sin_morir'); break;
      case 'newFloor': feel(an.mood, 'newFloor'); break;
      case 'exitOpen': feel(an.mood, 'exitOpen'); break;
      default: throw new Error('androide: evento desconocido ' + what);
    }
  }
  an.happen = happen;   // para las pruebas

  // ---- las ayudas del jugador: se da cuenta y se burla ----
  an.cheats = CHEATS.filter(([flag]) => flags[flag]).map(([, cat]) => cat);
  function cheatLine() {
    const c = an.cheats;
    if (!c.length) return null;
    if (c.length >= 2 && an.rand() < 0.3) return pick('trampa_varias');
    return pick(c[an.rand.int(c.length)]);
  }
  an.cheatLine = cheatLine;

  // Las combinaciones de tres números (pedido del usuario): una, "¡Perdón, perdón, los amo!"; otra, "¡Qué ricoooo!".
  // Las dice Centinela si está despierto en la sala; si no, el primero de los otros que esté (an.codeSpeaker, en
  // src/game/cast.js), con su voz. (Van por su valor, no escritas: que no se lean en el código.)
  let typedKeys = '', typedAt = -1e9;
  const keysValue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  const CODES = [
    { value: 7900, cat: 'codigo_perdon', old: /^¡?perdón, perdón, los amo/i },
    { value: 8893, cat: 'codigo_rico' },
  ];
  an.typed = ch => {
    if (!/^[0-9]$/.test(ch)) return false;
    if (m.framesDone - typedAt > 150) typedKeys = '';
    typedAt = m.framesDone;
    typedKeys = (typedKeys + ch).slice(-3);
    const code = typedKeys.length === 3 && CODES.find(c => c.value === keysValue(typedKeys));
    if (!code) return false;
    typedKeys = '';
    const a = an.active;
    if (!a || a.asleep) return !!(an.codeSpeaker && an.codeSpeaker(code.cat));
    let utt = pick(code.cat);
    // (sin la categoría propia, la frase de siempre, de donde esté)
    const old = !utt && code.old && Object.values(voice.categories).flat().find(e => code.old.test(e.text));
    if (old) utt = { ...bank.line(old), cat: code.cat, id: old.clip };
    if (!utt) return false;
    stopTalk();
    an.script = null;
    an.queue = [];
    speak(utt);
    return true;
  };
  an.scene = kind => speak(scene(kind));

  // ---- lo que hace el jugador (ganchos en el código del juego) ----
  let giveUpFrame = -1e9;
  m.addHook(HOOKS.search, () => happen('search'));
  // (Si el mueble tenía una tarjeta de liberar, src/game/freedom.js, no es "nada": sale el cartel de la tarjeta.)
  // (Un mueble con una tarjeta de liberar, src/game/freedom.js, o con una llave, src/game/keys.js, no está vacío.)
  m.addHook(HOOKS.nothing, () => { if (!(an.cardHere && an.cardHere()) && !(an.keyHere && an.keyHere())) happen('nothing'); });
  m.addHook(HOOKS.piece, () => happen('piece'));
  m.addHook(HOOKS.code, () => happen('code', { kind: m.cpu.x === 0 ? 'reinicio' : 'siesta' }));   // X: $FC=0, $FD=1 ($A21A)
  m.addHook(HOOKS.terminal, () => happen('terminal'));
  m.addHook(HOOKS.liftUp, () => happen('lift'));
  m.addHook(HOOKS.liftDown, () => happen('lift'));
  m.addHook(HOOKS.giveUp, () => { giveUpFrame = m.framesDone; });
  m.addHook(HOOKS.death, () => {
    const why = ram[0x43];
    if (why === 0 || why >= 0x80) return;
    if (m.framesDone - giveUpFrame < 10) happen('giveUp'); else happen('death', { why });
  });
  m.addHook(HOOKS.card, () => happen('card'));
  m.addHook(HOOKS.pocket, () => { mem().pocket++; });

  // ---- sprite ----
  const REGS = [0x0E, 0x0F, 0x2E];
  const BITREGS = [0x10, 0x15, 0x17, 0x1B, 0x1C, 0x1D];
  // Lo que se sabe de una sala: sus datos, la grilla de movimiento y los muebles (con su tamaño, de la tabla del juego).
  function roomInfo(room) {
    const data = room.original ? parseRoom(ram, room.addr)
      : parseRoom(st.staged === room ? ram.subarray(0x0400, 0x0400 + room.length) : room.bytes, 0);
    const furniture = data.furniture.map(f => {
      const b = FURNITURE_TABLE + 5 * f.type, w = ram[b + 3] + 1, h = (ram[b + 2] + 1) / w;
      return { ...f, w, h, floor: f.row + h, x0: 8 * f.col, x1: 8 * (f.col + w), cat: FURNITURE_CAT[f.type] || null };
    });
    return { data, grid: roomGrid(data), furniture };
  }
  // opts.overlay: la sala no le deja libre el sprite 7 (tiene 4 robots): se dibuja aparte, sobre la imagen terminada.
  // opts.cell: dónde aparece (si no, en una esquina); opts.teleport: aparece teletransportado (lo trajo el loro).
  function activate(room, opts = {}) {
    const info = roomInfo(room), data = info.data, grid = info.grid;
    const a = {
      room, grid, overlay: !!opts.overlay, teleport: opts.teleport ? { t: 0, seed: an.rand.int(1 << 30) } : null,
      summoned: !!opts.teleport, cookie: null,
      blocks: opts.overlay ? null : BLOCKS.map(b => ram.slice(b, b + 64)), pointer: ram[POINTER],
      regs: REGS.map(r => vic.regs[r]), bits: BITREGS.map(r => vic.regs[r] & BIT),
      colors: roomColors(vic.regs[0x21] & 15, vic.regs[0x25] & 15, vic.regs[0x26] & 15),
      mode: 'corner', path: [], pause: 0, face: FACE.right, hop: null, nextHop: an.frame + 200, tantrum: null,
      nextTantrum: an.frame + 120, decided: 0,
      enter: an.frame, talkRun: 0, retreatUntil: 0, greeted: false, rushCheck: 0, dx: 0, dy: 0,
      vx: 0, vy: 0, moving: false, phase: an.rand.int(64), gaze: createGaze(rng(((st.seed || 1) ^ 0x6A2E ^ (room.number << 8)) >>> 0), an.frame), turnAt: null,
      scanUntil: 0, thinkUntil: 0, recall: null,
      arms: { near: createArm('watch', 'near'), far: createArm('watch', 'far', 40) }, nearRight: true,
      buffer: 1, shown: null, pose: null,
      // Los muebles de la sala con su tamaño (de la tabla del juego), el piso donde están y qué son.
      furniture: info.furniture,
      furnitureSaid: new Set(), nearSince: null, exitTalk: -1e9, orderAt: -1e9, terminalTalk: -1e9, jumpRow: null, searching: null,
    };
    if (!a.overlay) vic.noCollide |= BIT;
    // Aparece en una esquina, lo más lejos posible del agente (prefiere arriba: vigila desde lo alto).
    const ag = agent();
    let best = null, bestScore = -1;
    for (let r = 1; r <= 21; r++) for (let c = 1; c <= 36; c++) {
      const k = r * 40 + c;
      if (!grid.valid[k]) continue;
      const corner = Math.min(c - 1, 36 - c) <= 2 && (r <= 3 || grid.floor[k]);
      if (!corner) continue;
      const score = Math.abs(8 * c + 12 - ag.x) + Math.abs(8 * r - 8 * ag.row) * 0.5 + (r <= 3 ? 60 : 0);
      if (score > bestScore) { bestScore = score; best = k; }
    }
    if (best === null) best = grid.valid.findIndex(v => v);
    a.corner = best;
    if (opts.cell !== undefined && opts.cell >= 0 && grid.valid[opts.cell]) best = opts.cell;
    a.cell = best;
    a.x = cellX(best % 40); a.y = cellY(Math.floor(best / 40));
    an.active = a;
    an.said = 0;
    an.queue = [];
    an.script = null;
    onEvent({ type: 'android-here', room: room.number });
  }

  function deactivate() {
    const a = an.active;
    if (!a) return;
    stopTalk();
    an.script = null;
    if (!a.overlay) {
      BLOCKS.forEach((b, k) => ram.set(a.blocks[k], b));
      ram[POINTER] = a.pointer;
      REGS.forEach((r, k) => vic.write(r, a.regs[k]));
      BITREGS.forEach((r, k) => vic.write(r, (vic.regs[r] & ~BIT) | a.bits[k]));
      vic.noCollide &= ~BIT;
    }
    an.active = null;
    an.fx = newFx();
  }

  // ---- humo por las orejas (enojado) y claves de sol que flotan (contento) ----
  // Partículas dibujadas sobre la imagen terminada (como los subtítulos), en coordenadas de la imagen. Las orejas son
  // los costados de la cabeza (columnas 6 y 19 del sprite, fila 4); el humo sale de cada una alternando, sube y se
  // abre, crece y se oscurece hasta desaparecer (furioso: más seguido y más oscuro). Contento, cada tanto aparece una
  // clave de sol arriba de la cabeza que sube meciéndose. Furioso, además, tira chispas: salen de la cabeza y de la
  // banda para cualquier lado, caen con la gravedad y se apagan (de blanco a amarillo, naranja y rojo).
  function newFx() {
    return { puffs: [], notes: [], sparks: [], drops: [], emotes: [], nextPuff: 0, nextNote: 0, nextSpark: 0, side: 0, drawn: [] };
  }
  an.fx = newFx();
  // Bocanada de vapor (side: -1 izquierda, 1 derecha), clave de sol y chispas: también las usan los otros personajes
  // (src/game/cast.js), en coordenadas de la imagen. small: las de Tuerca, más chiquitas todavía.
  function puff(x, y, side, dark = false, small = false) {
    an.fx.puffs.push({ x, y, vx: side * (0.2 + 0.2 * an.rand()), vy: -(0.35 + 0.3 * an.rand()), age: 0,
      life: small ? 18 : dark ? 34 : 26, dark, small });
  }
  function note(x, y, small = false) { an.fx.notes.push({ x, y, age: 0, life: small ? 64 : 80, phase: an.rand() * 6.28, small }); }
  function spark(x, y) {
    const ang = an.rand() * Math.PI * 2, sp = 1.2 + 1.4 * an.rand();
    an.fx.sparks.push({ x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 0.8, age: 0, life: 8 + an.rand.int(8) });
  }
  // Símbolos de historieta (Mort Walker, "The Lexicon of Comicana", y el manga):
  //  - drop: una gota que cae con la gravedad (lágrimas; 'sweat': las gotitas de sudor de los nervios, "plewds");
  //  - dust: nubecita de polvo detrás de quien sale corriendo ("briffits");
  //  - emote: signos arriba de la cabeza ("!" alerta, "?" desconcierto, "#@$%!" insultos, "grawlix"), que siguen a quien
  //    los tiene (pos: función que da el punto de abajo al medio, en la imagen, o null si ya no está).
  function drop(x, y, vx, vy, { kind = 'tear', floor = 1e9, life = 40 } = {}) {
    an.fx.drops.push({ x, y, vx, vy, kind, floor, life, age: 0 });
  }
  function dust(x, y, side) {
    an.fx.puffs.push({ x, y, vx: side * (0.3 + 0.2 * an.rand()), vy: -0.12, age: 0, life: 14, dust: true, small: true });
  }
  function emote(text, pos, life = 40, colors = [7]) {
    an.fx.emotes = an.fx.emotes.filter(e => e.pos !== pos);
    an.fx.emotes.push({ text, pos, life, colors, age: 0 });
  }
  an.emit = { puff, note, spark, drop, dust, emote };
  // Cada cuadro de la sala: mueve todas las partículas (las de Centinela y las de los otros), esté él o no.
  function stepFx() {
    const F = an.fx;
    for (const s of F.sparks) { s.px = s.x; s.py = s.y; s.x += s.vx; s.y += s.vy; s.vy += 0.15; s.age++; }
    F.sparks = F.sparks.filter(s => s.age < s.life).slice(-60);
    for (const p of F.puffs) { p.x += p.vx; p.y += p.vy; p.vx *= 0.97; p.vy *= 0.99; p.age++; }
    for (const n of F.notes) { n.y -= n.small ? 0.25 : 0.3; n.age++; }
    for (const d of F.drops) {
      d.x += d.vx; d.y += d.vy; d.age++;
      // Las plumas caen despacio, hamacándose; lo demás, con la gravedad.
      if (d.kind === 'feather') { d.vy = Math.min(0.45, d.vy + 0.02); d.vx = 0.5 * Math.sin(d.age / 7); }
      else if (d.kind === 'heart') { d.vy = Math.max(-0.45, d.vy - 0.01); d.vx = d.vx * 0.94 + 0.12 * Math.sin(d.age / 5); }
      else { d.vy += 0.12; d.vx *= 0.98; }
    }
    for (const e of F.emotes) e.age++;
    F.puffs = F.puffs.filter(p => p.age < p.life).slice(-48);
    F.notes = F.notes.filter(n => n.age < n.life).slice(-10);
    F.drops = F.drops.filter(d => d.age < d.life && d.y < d.floor).slice(-60);
    F.emotes = F.emotes.filter(e => e.age < e.life);
  }
  // Las de Centinela, según su humor (fx, fy: la esquina del sprite en la imagen).
  function updateFx(fx, fy, mood) {
    const F = an.fx, f = an.frame;
    if (mood === 'furioso' && f >= F.nextSpark) {
      for (let k = 0; k < 4; k++) {
        const ang = an.rand() * Math.PI * 2, sp = 1.6 + 1.6 * an.rand();
        F.sparks.push({ x: fx + 6 + an.rand.int(14), y: fy + 2 + an.rand.int(12), vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp - 0.8, age: 0, life: 10 + an.rand.int(10) });
      }
      F.nextSpark = f + 2;
    }
    if ((mood === 'enojado' || mood === 'furioso') && f >= F.nextPuff) {
      const fury = mood === 'furioso';
      F.side ^= 1;
      puff(fx + (F.side ? 20 : 4), fy + 4, F.side ? 1 : -1, fury);
      F.nextPuff = f + (fury ? 3 : 8);
    }
    if ((mood === 'contento' || mood === 'risa') && f >= F.nextNote) {
      note(fx + 9 + an.rand.int(7) - 3, fy - 2);
      F.nextNote = f + 30 + an.rand.int(30);
    }
  }
  const shape = rows => rows.map(r => [...r].map(c => c === '#'));
  // Chiquitos: el vapor pasa de un punto a una crucecita y a un bollito de 4 x 4; la clave de sol mide 4 x 7 (la de
  // Tuerca, 3 x 6, y su vapor no pasa de la crucecita).
  const PUFF = [shape(['#']), shape(['.#.', '###', '.#.']), shape(['.##.', '####', '####', '.##.'])];
  const CLEF = shape(CLEF_ROWS);
  const CLEF_SMALL = shape(CLEF_SMALL_ROWS);
  const DOT = shape(['#']), SPARK_FLASH = shape(['.#.', '###', '.#.']), SWEAT = shape(['.#.', '###', '.#.']);
  const HEART = shape(['#.#', '###', '.#.']);
  // Letras de 3 x 5 para los signos de arriba de la cabeza.
  const SIGNS = {
    '!': shape(['##', '##', '##', '##', '..', '##']), '?': shape(['###', '..#', '.##', '.#.', '...', '.#.']),
    '#': shape(['#.#', '###', '#.#', '###', '#.#', '...']), '@': shape(['.##', '#.#', '###', '#..', '.##', '...']),
    '$': shape(['.##', '##.', '.#.', '.##', '##.', '...']), '%': shape(['#.#', '..#', '.#.', '#..', '#.#', '...']),
    '.': shape(['..', '..', '..', '..', '..', '##']),                                  // "..." pensando
    // "JAJA": la carcajada de historieta del diablito (src/game/crew.js).
    'J': shape(['..#', '..#', '..#', '#.#', '.#.', '...']), 'A': shape(['.#.', '#.#', '###', '#.#', '#.#', '...']),
  };
  function drawFx(frame) {
    const F = an.fx;
    F.drawn = [];
    if (!F.puffs.length && !F.notes.length && !F.sparks.length && !F.drops.length && !F.emotes.length) return;
    const W = PAL.VISIBLE_W, H = PAL.VISIBLE_H;
    // color: un número, o null para que contraste con lo que hay atrás (negro sobre lo claro, blanco sobre lo oscuro).
    const DARK = new Set([0, 2, 4, 6, 9, 11]);
    F.drawnSparks = [];
    const plot = (s, x0, y0, color, log = F.drawn) => {
      for (let r = 0; r < s.length; r++) for (let c = 0; c < s[r].length; c++) {
        const x = x0 + c, y = y0 + r;
        if (!s[r][c] || x < 0 || x >= W || y < 0 || y >= H) continue;
        const k = color ?? (DARK.has(frame[y * W + x]) ? 1 : 0);
        frame[y * W + x] = k;
        if (log.length < 64) log.push([x, y, k]);
      }
    };
    for (const p of F.puffs) {
      const t = p.age / p.life, s = PUFF[t < 0.3 ? 0 : t < 0.65 || p.small ? 1 : 2];
      const color = p.dust ? (t < 0.5 ? 12 : 11) : p.dark ? (t < 0.4 ? 12 : 11) : (t < 0.4 ? 15 : t < 0.75 ? 12 : 11);
      plot(s, Math.round(p.x) - (s[0].length >> 1), Math.round(p.y) - (s.length >> 1), color);
    }
    // Gotas: lágrimas celestes de dos píxeles; el sudor, una gotita de 3 x 3 que se va volando.
    for (const d of F.drops) {
      if (d.kind === 'sweat') plot(SWEAT, Math.round(d.x) - 1, Math.round(d.y) - 1, d.age < d.life / 2 ? 1 : 14);
      else if (d.kind === 'crumb') plot(DOT, Math.round(d.x), Math.round(d.y), d.age & 4 ? 7 : 8);   // migas del loro
      else if (d.kind === 'splash') plot(DOT, Math.round(d.x), Math.round(d.y), d.age & 2 ? 1 : 14); // el baño del loro
      else if (d.kind === 'feather') { plot(DOT, Math.round(d.x), Math.round(d.y), (d.age >> 3) & 1 ? 13 : 6); plot(DOT, Math.round(d.x) + 1, Math.round(d.y) - 1, 13); }   // plumas
      else if (d.kind === 'heart') plot(HEART, Math.round(d.x) - 1, Math.round(d.y) - 1, (d.age >> 3) & 1 ? 10 : 2);          // corazones
      else { plot(DOT, Math.round(d.x), Math.round(d.y), 14); plot(DOT, Math.round(d.x), Math.round(d.y) - 1, 14); }
    }
    // Signos arriba de la cabeza, con un borde negro para que se lean sobre cualquier fondo.
    for (const e of F.emotes) {
      const p = e.pos();
      if (!p) continue;
      const glyphs = [...e.text].map(ch => SIGNS[ch]).filter(Boolean);
      const width = glyphs.reduce((a, g) => a + g[0].length + 1, -1);
      let x = Math.round(p.x) - (width >> 1);
      const y = Math.round(p.y) - 6 - (e.age < 4 ? 4 - e.age : 0);           // aparece con un saltito
      glyphs.forEach((g, i) => {
        const color = e.colors[(i + (e.age >> 2)) % e.colors.length];
        for (let r = -1; r <= g.length; r++) for (let c = -1; c <= g[0].length; c++) {
          const on = r >= 0 && r < g.length && c >= 0 && c < g[0].length && g[r][c];
          const near = !on && [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dy, dx]) => g[r + dy] && g[r + dy][c + dx]);
          if (on) plot(DOT, x + c, y + r, color); else if (near) plot(DOT, x + c, y + r, 0);
        }
        x += g[0].length + 1;
      });
    }
    for (const n of F.notes) {
      const s = n.small ? CLEF_SMALL : CLEF, sway = n.small ? 1.5 : 2;
      plot(s, Math.round(n.x + sway * Math.sin(n.phase + n.age / 8)) - (s[0].length >> 1), Math.round(n.y) - s.length + 1, null);
    }
    // Chispas: un punto con su estela (la posición anterior), del color de su edad; al nacer, una crucecita blanca.
    const SPARK = [1, 7, 7, 8, 10];
    for (const s of F.sparks) {
      const t = s.age / s.life, k = SPARK[Math.min(SPARK.length - 1, Math.floor(t * SPARK.length))];
      if (s.age <= 1) plot(SPARK_FLASH, Math.round(s.x) - 1, Math.round(s.y) - 1, 1, F.drawnSparks);
      const px = s.px ?? s.x, py = s.py ?? s.y;
      plot(DOT, Math.round(px), Math.round(py), t < 0.5 ? 7 : 8, F.drawnSparks);
      plot(DOT, Math.round((px + s.x) / 2), Math.round((py + s.y) / 2), t < 0.5 ? 1 : 7, F.drawnSparks);
      plot(DOT, Math.round(s.x), Math.round(s.y), k, F.drawnSparks);
    }
  }

  // Qué hacen los brazos: según el humor, si habla, si se mueve o si vigila desde la esquina.
  function armAnim() {
    const a = an.active, mood = an.moodName, talking = !!an.talk;
    if (a.asleep) return 'sleep';
    if (a.tantrum) return 'tantrum';                     // la rabieta: los dos puños, arriba y abajo
    if (a.cookie) return 'show';                         // le muestra la galletita al loro, con el brazo en alto
    if (a.call && a.call.phase !== 'go') return 'typing'; // tecleando en la terminal
    if (an.frame < (a.swatUntil || 0)) return 'swat';    // se la agarra con el loro: un manotazo
    if (a.cheer || a.orbit) return 'happy';              // festejando, dando vueltas (an.emote)
    if (a.guide && a.guide.phase === 'wait') return (an.frame >> 4) & 1 ? 'happy' : 'show';   // "¡Por acá!"
    if (mood === 'risa') return 'laugh';
    if (mood === 'furioso') return 'furious';
    if (mood === 'asustado') return a.moving || (an.frame >> 7) & 1 ? 'scared' : 'cover';
    if (mood === 'enojado') return talking ? 'angry' : 'angryIdle';
    if (mood === 'contento') return talking ? 'happy' : a.moving ? 'move' : 'happyIdle';
    if (talking) return 'talk';
    if (a.moving) return 'move';
    if (a.mode === 'corner') return 'watch';
    return 'idle';
  }

  // El saltito de contento (dy en cada cuadro): sube rápido y baja más despacio.
  const HOP_DY = [-1, -2, -3, -4, -4, -5, -5, -5, -4, -4, -3, -2, -2, -1, -1, 0];
  // La rabieta (enojado o furioso, cada tanto; antes daba vueltas): se agacha (8 cuadros), toma impulso para arriba (8) y
  // baja de golpe a dar un pisotón en el aire (4): ahí le sale vapor de los dos lados de la cabeza, el "#@$%!" de las
  // historietas (los insultos, "grawlix") y polvo abajo de la llama; después se sacude con los puños en alto (16), cada
  // vez menos. Furioso, además tira chispas.
  const TANTRUM = { crouch: 8, rise: 16, slam: 20, end: 36 };
  function startTantrum(a, fury) {
    a.tantrum = { t: 0, fury };
    a.nextTantrum = an.frame + (fury ? 170 : 280) + an.rand.int(200);
    onEvent({ type: 'android-tantrum', fury });
  }
  function stepTantrum(a) {
    const T = a.tantrum, t = T.t++;
    let dx = 0, dy = 0;
    if (t < TANTRUM.crouch) dy = 1 + (t >> 2);                                               // se agacha
    else if (t < TANTRUM.rise) dy = -Math.round((t - TANTRUM.crouch + 1) * 6 / (TANTRUM.rise - TANTRUM.crouch));   // sube
    else if (t < TANTRUM.slam) dy = 3 - (t - TANTRUM.rise);                                  // ¡pum!
    else dx = ((t >> 1) & 1 ? 1 : -1) * (t < TANTRUM.slam + 8 ? 2 : 1);                    // se sacude
    if (t === TANTRUM.rise) {
      const fx = Math.round(a.x) + 8, fy = Math.round(a.y) - 16;                             // la esquina del sprite
      for (const side of [-1, 1]) for (let k = 0; k < 2; k++) an.emit.puff(fx + 12 + side * (8 + 2 * k), fy + 4 - k, side, T.fury);
      an.emit.emote('#@$%!', an.headPos, 50, [2, 7, 8]);
      for (const side of [-1, 1]) an.emit.dust(fx + 12 + side * 4, fy + 22, side);
      if (T.fury) for (let k = 0; k < 5; k++) an.emit.spark(fx + 12, fy + 10);
      an.sfxPlay('pisoton', 'centinela');
    }
    if (T.t >= TANTRUM.end) a.tantrum = null;
    return { dx, dy };
  }

  // Dibuja: efectos del humor (saltitos, rabieta, temblor, sacudón, rebote), brazos, visor, llama y color de la banda.
  // El cuadro nuevo se escribe en el bloque que no se ve y después se cambia el puntero.
  function draw(ag) {
    const a = an.active, f = an.frame, mood = an.moodName, C = a.colors;
    let dx = 0, dy = HOVER[(f + a.phase) & 63];                                              // flota
    if (mood === 'asustado') { dx = an.rand.int(3) - 1; dy = an.rand.int(3) - 1; }          // tiembla
    else if (mood === 'furioso') dx = (f & 1) ? 2 : -2;                                     // se sacude fuerte
    else if (mood === 'enojado' && !a.moving) dx = (f & 2) ? 1 : -1;                        // vibra quieto
    else if (mood === 'risa') dy = -Math.round(Math.abs(Math.sin(f / 4)) * 3);              // rebota de risa
    else if (mood === 'contento') dy = 2 * HOVER[(2 * f + a.phase) & 63] - 1;               // flota más, contento
    // Dormido (siesta): no flota (la caída la mueve slump); apoyado en la repisa, respira (sube y baja un píxel).
    if (a.asleep) { dx = 0; dy = a.fall && a.fall.landed && ((f + a.phase) % 90) < 40 ? -1 : 0; a.hop = null; a.tantrum = null; }
    // Contento: cada tanto, un saltito de alegría (ya no da vueltas).
    else if (mood === 'contento' && !a.hop && f >= a.nextHop) { a.hop = { t: 0 }; a.nextHop = f + 220 + an.rand.int(200); }
    // Festejando (an.emote): tres saltitos seguidos, con notas.
    if (a.cheer && !a.hop && !a.asleep) {
      if (a.cheer.n-- > 0) { a.hop = { t: 0 }; quietNote(Math.round(a.x) + 20, Math.round(a.y) - 22); }
      else a.cheer = null;
    }
    if (a.hop) { dy += HOP_DY[a.hop.t]; if (++a.hop.t >= HOP_DY.length) a.hop = null; }
    // Enojado o furioso: cada tanto, la rabieta (más seguido furioso).
    if (!a.asleep && (mood === 'enojado' || mood === 'furioso') && !a.tantrum && f >= a.nextTantrum && !a.cookie
      && !(a.call && a.call.phase !== 'go') && !(an.forced && an.forced.glitch)) startTantrum(a, mood === 'furioso');
    if (a.tantrum) { const o = stepTantrum(a); dx += o.dx; dy += o.dy; }
    if (a.asleep) a.strike = null;
    const S = a.strike;
    if (S) { const o = strikeOffset(a); dx = o.x; dy = o.y; a.hop = null; a.tantrum = null; }   // el golpe: todo el cuerpo
    a.dx = dx; a.dy = dy;
    // Brazos: el "cercano" es el del lado del agente (o hacia donde va); cambia de lado con un margen. En el golpe, el
    // del lado del blanco (el que pega), con las poses del golpe (src/game/android-art.js: strikeArms).
    const toward = a.moving ? a.vx : ag.x - (a.x - 12);
    if (S) a.nearRight = S.dir > 0;
    else if (Math.abs(toward) > (a.moving ? 0.3 : 16)) a.nearRight = toward > 0;
    let anim = armAnim(), near, far;
    if (S) {
      const A = strikeArms(S.s);
      anim = 'strike';
      for (const [arm, pose] of [[a.arms.near, A.near], [a.arms.far, A.far]]) { arm.pose = pose; arm.anim = 'strike'; arm.via = []; }
      near = A.near; far = A.far;
    } else { near = stepArm(a.arms.near, anim); far = stepArm(a.arms.far, anim); }
    const [left, right] = a.nearRight ? [far, near] : [near, far];
    // Visor: hablando, se apaga entre sílaba y sílaba; parpadea con la mirada (src/game/mind.js).
    let visor = 'on';
    const talking = an.talk && !an.talk.snore && (an.talk.who || 'centinela') === 'centinela';
    if (talking) {
      const i = Math.floor((m.cycles - an.talk.start) / CPU_HZ * bank.rate / Math.round(0.02 * bank.rate));
      if (i >= 0 && i < an.talk.env.length && an.talk.env[i] < 1.6) visor = 'dim';
    }
    const G = a.gaze;
    if ((G && G.closure >= 0.5) || a.asleep) visor = 'off';
    // La pupila: hacia donde mira (cinco lugares); escaneando, barre el visor de punta a punta (como un escáner).
    // Enojado o desconfiado entrecierra el visor; asustado, sorprendido (el agente encima) o reprogramado, lo abre grande.
    let eye = null, lid = 'open';
    if (!a.asleep && G) {
      eye = a.scanUntil > f ? Math.round(2 * Math.sin(f / 7)) / 2 : Math.round(Math.max(-1, Math.min(1, G.ex)) * 2) / 2;
      if (an.forced && an.forced.glitch) lid = 'wide';
      else if (mood === 'enojado' || mood === 'furioso') lid = 'squint';
      else if (mood === 'asustado' || a.mode === 'evade') lid = 'wide';
    }
    if (S) { eye = S.dir; lid = strikeArms(S.s).lid; }             // en el golpe, el ojo clavado en el blanco
    // Llama: más grande al subir, chica al bajar; apagada dormido (no vuela). Cambia cada 4 cuadros.
    const flame = a.asleep ? 'off' : a.vy > 0.25 ? 'down' : a.vy < -0.25 ? 'up' : 'idle';
    const key = `${FACES[a.face]}|${left}|${right}|${flame}|${(f >> 2) & 1}|${visor}|${eye === null ? '' : eye}|${lid}`;
    a.pose = { face: FACES[a.face], left, right, flame, visor, anim, eye, lid };
    const x = Math.round(a.x + dx), y = Math.round(a.y + dy);
    updateFx(x + 8, y - 16, a.asleep ? 'dormido' : mood);       // humo o música (en la imagen: sprite + (8, -16))
    let band = C.band;
    if (mood === 'furioso') band = (f & 2) ? C.red : C.hot;
    else if (mood === 'enojado') band = (f & 8) ? C.red : C.band;
    else if (mood === 'asustado') band = (f & 2) ? C.white : C.band;
    else if (mood === 'contento' || mood === 'risa') band = (f & 16) ? C.green : C.band;
    if (a.asleep) band = C.sleep;                                                         // apagado: gris
    else if (freedNow()) band = C.green;                                                  // liberado: verde
    else if (an.forced && an.forced.glitch) band = RAINBOW[(f >> 2) % RAINBOW.length];   // reprogramado: arco iris
    // Teletransportándose (o sin sprite libre): se dibuja aparte, sobre la imagen terminada (drawOverlay).
    if (a.teleport && ++a.teleport.t >= TELEPORT.end) a.teleport = null;
    a.ov = { rows: composeFrame({ ...a.pose, tick: (f >> 2) & 1 }), x, y, band };
    const hidden = !!(a.overlay || (a.teleport && a.teleport.t < TELEPORT.solid));
    // Lo que se ve en este cuadro: este bucle corre en el borde de abajo, cuando el VIC-II ya dibujó la imagen con lo
    // que escribimos el cuadro anterior; lo que se dibuja encima (el loro en el hombro, la galletita en la mano, la luz
    // del teletransporte) va con eso, para moverse junto con él. Dibujado aparte (sin sprite), es lo de ahora.
    const now = { x, y, hidden, nearRight: a.nearRight, left, right };
    a.vis = a.overlay ? now : (a.wrote || now);
    a.wrote = now;
    if (a.overlay) return;
    if (key !== a.shown) {
      a.buffer ^= 1;
      ram.set(frameBytes(key), BLOCKS[a.buffer]);
      ram[POINTER] = (BLOCKS[a.buffer] >> 6) & 0xFF;
      a.shown = key;
    }
    vic.write(0x0E, x & 0xFF);
    vic.write(0x0F, y & 0xFF);
    vic.write(0x10, (vic.regs[0x10] & ~BIT) | (x > 255 ? BIT : 0));
    vic.write(0x17, vic.regs[0x17] & ~BIT);
    vic.write(0x1D, vic.regs[0x1D] & ~BIT);
    vic.write(0x1C, vic.regs[0x1C] | BIT);
    vic.write(0x1B, vic.regs[0x1B] & ~BIT);
    vic.write(0x2E, band);
    vic.write(0x15, hidden ? vic.regs[0x15] & ~BIT : vic.regs[0x15] | BIT);
  }

  // ---- aparecer teletransportado (lo trajo el loro) y dibujarse sin sprite ----
  // La llegada (en cuadros): 0-19 una columna de luz que titila y chispas que suben; 20-54 el cuerpo se arma de a
  // píxeles adentro de la luz, con una línea de escaneo; 55-69 un destello en anillo y ya está entero (desde el 55 se
  // ve el sprite de verdad, si tiene uno libre).
  const TELEPORT = { beam: 20, solid: 55, end: 70 };
  const tpHash = (x, y, s) => { let h = (x * 73856093) ^ (y * 19349663) ^ (s * 83492791); h = Math.imul(h ^ (h >>> 13), 0x5BD1E995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  function drawOverlay(frame) {
    const a = an.active;
    if (!a || !a.ov || !(a.overlay || a.teleport || (a.vis && a.vis.hidden))) return;
    const W = PAL.VISIBLE_W, H = PAL.VISIBLE_H, { rows, band } = a.ov, { x, y } = a.vis || a.ov;
    const left = x + 8, top = y - 15, T = a.teleport, t = T ? T.t : TELEPORT.end;   // donde lo mostraría el sprite
    const put = (px, py, c) => { if (px >= 0 && px < W && py >= 0 && py < H) frame[py * W + px] = c; };
    const colorOf = { a: vic.regs[0x25] & 15, b: band, c: vic.regs[0x26] & 15 };
    // El cuerpo: con sprite libre, sólo mientras se arma; sin sprite, siempre (multicolor: cada punto, dos píxeles).
    if (a.overlay || (a.vis ? a.vis.hidden : t < TELEPORT.solid)) {
      const shown = t >= TELEPORT.solid ? 1 : Math.max(0, (t - TELEPORT.beam) / (TELEPORT.solid - TELEPORT.beam));
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === '.') return;
        for (const dx of [0, 1]) {
          const px = left + 2 * c + dx, py = top + r;
          if (shown < 1 && tpHash(px, py, T ? T.seed + (t >> 2) : 0) >= shown) continue;
          put(px, py, shown < 1 && (t + r) % 6 < 2 ? 1 : colorOf[ch]);
        }
      }));
    }
    if (!T) return;
    // La columna de luz y las chispas que suben; la línea de escaneo; el destello.
    const fade = t < TELEPORT.beam ? t / TELEPORT.beam : t < TELEPORT.solid ? 1 - (t - TELEPORT.beam) / (TELEPORT.solid - TELEPORT.beam) * 0.7 : 0;
    for (let px = left - 2; px < left + 26; px += 2) {
      if (tpHash(px, t >> 1, T.seed) > fade) continue;
      const c = [1, 3, 14][(px + t) % 3];
      for (let py = top - 40; py < top + 24; py += 1) if ((py + t) % 3) put(px, py, c);
    }
    for (let k = 0; k < 10; k++) {
      const sx = left + Math.floor(tpHash(k, T.seed, 7) * 28) - 2, sy = top + 24 - ((t * 2 + k * 11) % 64);
      put(sx, sy, (t + k) & 1 ? 1 : 7);
    }
    if (t >= TELEPORT.beam && t < TELEPORT.solid) {
      const sy = top + Math.round((t - TELEPORT.beam) / (TELEPORT.solid - TELEPORT.beam) * 22);
      for (let px = left - 4; px < left + 28; px++) put(px, sy, 1);
    }
    if (t >= TELEPORT.solid) {
      const rad = (t - TELEPORT.solid) * 1.6 + 4, cx = left + 12, cy = top + 10;
      for (let k = 0; k < 40; k++) {
        const ang = k / 40 * Math.PI * 2;
        put(Math.round(cx + rad * Math.cos(ang)), Math.round(cy + rad * 0.8 * Math.sin(ang)), t - TELEPORT.solid < 6 ? 1 : 3);
      }
    }
  }
  m.overlays.push(frame => drawOverlay(frame));
  // Lo fueron a buscar: el loro por una puerta, o Chaveta lo llamó desde una terminal. Aparece al lado de ese lugar
  // (spot: { col, row } de la sala). Si ya lo llamaron, viene igual (no se reinicia la espera).
  an.summon = (spot, delay = 750, by = 'pico') => {
    if (an.active || !st.current) return false;
    if (an.summoning && an.summoning.room === st.current) return true;
    an.summoning = { room: st.current, at: an.frame + delay, door: spot, by };
    return true;
  };
  function summonIn(room, S) {
    an.summoning = null;
    const g = roomInfo(room).grid, d = S.door;
    let cell = -1, bd = Infinity;
    if (d) for (let k = 0; k < 1000; k++) {
      if (!g.valid[k]) continue;
      const dist = Math.abs((k % 40) - Math.min(36, Math.max(1, d.col - 1))) + Math.abs(Math.floor(k / 40) - Math.max(1, d.row - 1));
      if (dist < bd) { bd = dist; cell = k; }
    }
    activate(room, { overlay: robotsOf[room.number] > 3, cell, teleport: true });
    an.sfxPlay('teletransporte', 'centinela');
    an.active.calledBy = S.by || 'pico';
    onEvent({ type: 'android-summoned', room: room.number, overlay: an.active.overlay, by: an.active.calledBy });
  }

  // ---- la galletita (premio para el loro que lo avisó) ----
  // La esquina del sprite como se ve en este cuadro (a.vis), en coordenadas de la sala. El VIC-II empieza a mostrar
  // el sprite en la línea siguiente a su Y: la primera fila del dibujo está en Y - 50 (la sala empieza en la línea 51).
  function cornerOf() {
    const a = an.active;
    if (!a) return null;
    const v = a.vis || { x: Math.round(a.x + (a.dx || 0)), y: Math.round(a.y + (a.dy || 0)), nearRight: a.nearRight };
    return { left: v.x + 8 - 32, top: v.y - 15 - 35, nearRight: v.nearRight };
  }
  // Dónde apoya las patas el loro (la fila de las patas): en el hombro del brazo "lejano" (los hombros son la fila 8 del
  // dibujo, de la columna 2 a la 4 o de la 8 a la 10 con la articulación del brazo; cada punto del sprite multicolor son
  // dos píxeles), o arriba de la pinza del brazo levantado (fila 2, columnas 10-11 o 1-2), donde está la galletita.
  an.shoulderPos = () => { const c = cornerOf(); return c && { x: c.left + (c.nearRight ? 7 : 19), y: c.top + 7, right: !c.nearRight }; };
  an.handPos = () => { const c = cornerOf(); return c && { x: c.left + (c.nearRight ? 22 : 4), y: c.top + 1, right: c.nearRight }; };
  // La pinza del brazo cercano como se ve en este cuadro (la pose de a.vis), en la sala.
  an.clawPos = () => {
    const a = an.active, c = cornerOf();
    if (!c) return null;
    const v = a.vis || {}, k = clawCell((c.nearRight ? v.right : v.left) || 'down'), col = c.nearRight ? k.c : 12 - k.c;
    return { x: Math.round(c.left + 2 * col + 1), y: Math.round(c.top + k.r), right: c.nearRight };
  };
  // El golpe en curso (o null): la fase, el cuadro, el lado, si todavía tiene agarrado lo que golpeó (desde el golpe
  // hasta el final del tirón) y dónde está la pinza.
  an.strikeInfo = () => {
    const a = an.active, S = a && a.strike;
    if (!S) return null;
    const P = strikePhase(S.s);
    return { phase: P.phase, s: S.s, dir: S.dir, holding: S.s >= STRIKE_HIT && S.s < STRIKE_HIT + 1 + STRIKE.hold + STRIKE.pull, claw: an.clawPos() };
  };
  // ---- no colaboran (la pandilla, src/game/cast.js): va a una terminal y llama a Nabla ----
  // Vuela hasta la terminal de seguridad más cercana (la celda de enfrente), teclea, suena el timbre y dice "Señor
  // Nabla, lo necesito. Hay un traidor."; Nabla llega a los 10 segundos a castigar al que no colaboró.
  an.callNabla = who => {
    const a = an.active;
    if (!a || a.asleep || a.call || a.teleport || freedNow()) return false;      // (liberado: ya no llama a nadie)
    const g = a.grid;
    let best = null, bd = Infinity;
    for (const t of roomInfo(a.room).furniture) {
      if (t.type !== TERMINAL_TYPE) continue;
      for (let c = t.col - 1; c <= t.col + 1; c++) {
        const k = t.row * 40 + c;
        if (c < 1 || c > 36 || !g.valid[k] || !g.floor[k]) continue;
        const d = Math.abs(cellX(c) - a.x) + Math.abs(cellY(t.row) - a.y);
        if (d < bd) { bd = d; best = { t, cell: k }; }
      }
    }
    if (!best) return false;
    a.call = { ...best, who, phase: 'go', until: an.frame + 900 };
    a.decided = -1e9;
    onEvent({ type: 'android-call-start', who });
    return true;
  };
  function stepCall() {
    const a = an.active, C = a.call, f = an.frame;
    if (!C) return;
    if (f > C.until) { a.call = null; return; }
    if (C.phase === 'go') {
      if (a.cell === C.cell && !a.moving && !a.path.length) {
        C.phase = 'type'; C.at = f + 100; C.until = f + 400;
        an.sfxPlay('tecleo', 'centinela');
        onEvent({ type: 'android-typing', who: C.who });
      }
      return;
    }
    if (C.phase === 'type') {
      if (f % 25 === 0) an.sfxPlay('tecleo', 'centinela');
      if (f >= C.at) {
        C.phase = 'ring'; C.at = f + 70;
        an.sfxPlay('llamada', 'centinela');
        an.queue.unshift({ cat: 'centinela_llama_nabla', p: 9.5, age: 0 });
      }
      return;
    }
    if (f >= C.at) {
      a.call = null;
      if (an.onNablaCall) an.onNablaCall({ col: C.t.col, row: C.t.row }, C.who);
      onEvent({ type: 'android-call', who: C.who });
    }
  }
  // ---- liberado (src/game/freedom.js) ----
  function freedNow() { return !!(an.gang && an.gang.freed && an.gang.freed.has('centinela')); }
  an.freed = freedNow;
  // Lo mandan a golpear algo que se mueve (pos: dónde está, en la sala): vuela hasta al lado y, al llegar, el golpe con
  // todo el cuerpo (src/game/android-art.js: STRIKE); cuando la pinza llega, onHit. Si no llega (no hay camino, o se le
  // pasa el tiempo, o lo que iba a golpear ya no está), onFail.
  an.goSwat = (pos, onHit, { until = 700, onFail = null } = {}) => {
    const a = an.active;
    if (!a || a.asleep || a.call || a.teleport || a.mission) return false;
    a.mission = { pos, onHit, onFail, until: an.frame + until, hitAt: null };
    a.decided = -1e9;
    return true;
  };
  // Lo llaman para que vaya hasta un lugar (sin golpe): la charla (src/game/talk.js), para hablarle al agente de cerca o
  // mostrarle un mueble. Al llegar (a menos de near píxeles), onArrive.
  an.goNear = (pos, onArrive, { until = 600, onFail = null, near = 26 } = {}) => {
    const a = an.active;
    if (!a || a.asleep || a.call || a.teleport || a.mission || a.strike) return false;
    a.mission = { pos, onHit: onArrive, onFail, until: an.frame + until, hitAt: null, near, talk: true };
    a.decided = -1e9;
    return true;
  };
  function stepMission() {
    const a = an.active, M = a.mission, f = an.frame;
    if (!M || a.strike) return;
    const p = M.pos();
    if (!p || f > M.until) { a.mission = null; a.decided = -1e9; if (M.onFail) M.onFail(); return; }
    const cx = a.x - 12, cy = a.y - 41;
    if (M.near) {                                                // (ir hasta ahí, sin golpe)
      if (Math.hypot(p.x - cx, p.y - cy) < M.near) { a.mission = null; a.decided = -1e9; if (M.onHit) M.onHit(); }
      return;
    }
    if (Math.hypot(p.x - cx, p.y - cy) < 22) startStrike(a, M, p);
  }
  // El golpe: se queda quieto (el que se mueve es el dibujo: strikeOffset), mirando al blanco.
  function startStrike(a, M, p) {
    const dir = Math.sign(p.x - (a.x - 12)) || (a.nearRight ? 1 : -1);
    a.strike = { s: -1, dir, M, H: null };
    a.vx = a.vy = 0; a.path = []; a.moving = false;
    a.face = dir > 0 ? FACE.right : FACE.left;
    a.nearRight = dir > 0;
    onEvent({ type: 'android-strike', dir });
  }
  function stepStrike() {
    const a = an.active, S = a.strike;
    if (!S) return;
    S.s++;
    if (S.s === STRIKE.aim) {                       // la embestida: una nubecita atrás (sale disparado)
      const v = a.vis || { x: Math.round(a.x), y: Math.round(a.y) };
      an.emit.dust(v.x + 8 + 12 - 9 * S.dir, v.y - 15 + 12, -S.dir);
    }
    if (S.s === STRIKE_HIT) {
      const M = S.M;
      if (a.mission === M) {
        a.mission = null; a.decided = -1e9;
        if (M.pos()) { if (M.onHit) M.onHit(); } else if (M.onFail) M.onFail();
      }
    }
    if (S.s >= STRIKE_END) { a.strike = null; a.decided = -1e9; }
  }
  // Cuánto se corre el dibujo en el golpe. H: dónde tiene que estar el cuerpo para que la pinza (estirada: a 10,5
  // píxeles del medio, una fila arriba) llegue justo al blanco en el cuadro del golpe; se sigue al blanco hasta ahí.
  // La anticipación va para atrás (por lo menos 2 píxeles) y 3 arriba; la embestida, rápida (30%, 75%, 100%); en el
  // impacto se pasa 1 o 2 píxeles (vibra); el tirón vuelve 11 píxeles para atrás y 2 para arriba; y se asienta.
  const ease = p => p * p * (3 - 2 * p);
  const mix = (A, B, k) => ({ x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k });
  function strikeOffset(a) {
    const S = a.strike, dir = S.dir, { phase, i, n } = strikePhase(S.s);
    if (S.s <= STRIKE_HIT || !S.H) {
      const p = S.M && S.M.pos ? S.M.pos() : null;
      if (p) S.H = { x: Math.max(-18, Math.min(18, p.x - dir * 10.5 - (a.x - 12))), y: Math.max(-16, Math.min(16, p.y - (a.y - 41) + 1)) };
      else if (!S.H) S.H = { x: dir * 4, y: 0 };
    }
    const H = S.H, O = { x: 0, y: 0 };
    const back = { x: dir * Math.min(dir * H.x - 7, -2), y: Math.min(H.y, 0) - 3 };
    const pull = { x: H.x - dir * 11, y: H.y - 2 };
    let o;
    if (phase === 'apunta') o = mix(O, back, ease((i + 1) / n));
    else if (phase === 'embestida') o = mix(back, H, [0.3, 0.75, 1][i] ?? 1);
    else if (phase === 'impacto') o = { x: H.x + dir * (i & 1 ? 1 : 2), y: H.y + (i < 2 ? 1 : 0) };
    else if (phase === 'tiron') o = mix({ x: H.x + dir, y: H.y }, pull, ease((i + 1) / n));
    else if (phase === 'asienta') o = mix(pull, O, ease((i + 1) / n));
    else o = O;
    return { x: Math.round(o.x), y: Math.round(o.y) };
  }
  // Se la agarra con el loro: un manotazo con el brazo del hombro donde está (src/game/crew.js).
  an.swat = () => { const a = an.active; if (!a) return false; a.swatUntil = an.frame + 30; feel(an.mood, 'soplo', an.frame); return true; };
  an.giveCookie = () => {
    const a = an.active;
    if (!a || a.asleep || a.cookie) return false;
    a.cookie = { t: 0, bites: 0 };
    speak(pick('centinela_galleta'));
    return true;
  };
  an.biteCookie = () => {
    const a = an.active;
    if (!a || !a.cookie) return false;
    an.sfxPlay('mordisco', 'pico');
    if (++a.cookie.bites >= 3) a.cookie = null;
    return true;
  };
  // La galletita en la mano (apoyada en la pinza) o en el pico del loro (a.cookie.held: el punto de abajo, en el medio):
  // redonda, marrón, con chispas de chocolate; cada mordisco le saca un pedazo.
  const COOKIE = ['.###.', '#####', '##.##', '#####', '.###.'];
  m.overlays.push(frame => {
    const a = an.active, h = a && a.cookie ? ((a.cookie.held && a.cookie.held()) || an.handPos()) : null;
    if (!h) return;
    const W = PAL.VISIBLE_W, bites = a.cookie.bites;
    COOKIE.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '.' || (bites >= 1 && c >= 3 && r <= 1) || (bites >= 2 && c >= 2 && r >= 3)) return;
      const px = h.x - 2 + c + 32, py = h.y - 4 + r + 35;
      frame[py * W + px] = (r + c) % 3 === 0 ? 0 : 9;
    }));
  });

  // ---- el agente ----
  function agent() {
    const ax = ram[0x2C] + ((ram[0x32] & 0x02) ? 256 : 0);
    const feet = ram[0x8DCD + ram[0x3F]] + ram[0x2D];
    const pose = ram[0x3F];
    return {
      x: ax - 12, row: Math.round((feet - 0x32) / 8), pose, falling: ram[0x41] !== 0,
      jumping: pose >= 0x10 && pose <= 0x1B, standing: pose === 0x0E, dead: ram[0x43] !== 0,
    };
  }
  const seen = { x: null, idle: 0, walk: 0, jumping: false, falling: false, idleSaid: false };
  // Dónde están Tuerca y Nabla (los pone src/game/cast.js), para mirarlos.
  an.where = { tuerca: () => null, nabla: () => null };

  // ---- la mirada de Centinela (src/game/mind.js): a qué mira la pupila del visor ----
  // Sobre todo al agente (es el que vigila); a quien habla, si habla otro; de reojo, a sus robots y a los otros dos.
  // Pensando quién es el agente, mira para otro lado; escaneándolo, la pupila barre el visor de punta a punta.
  function centinelaGaze(ag) {
    const a = an.active, me = a.x - 12, out = [];
    const dir = x => [Math.max(-1, Math.min(1, (x - me) / 48)), 0];
    const t = an.talk, other = t && t.who && t.who !== 'centinela' && !t.sfx ? an.where[t.who]() : null;
    if (a.thinkUntil > an.frame) out.push({ key: 'lejos', dir: [Math.sign(me - ag.x) || 1, 0], w: 50 });
    if (other) out.push({ key: t.who, dir: dir(other.x), w: 8 });
    if (!ag.dead) out.push({ key: 'agente', dir: dir(ag.x), w: a.searching || (t && t.who === 'centinela') ? 6 : 4 });
    for (let s = 4; s < 7; s++) {
      if (!(vic.regs[0x15] & (1 << s))) continue;
      out.push({ key: 'robot' + s, dir: dir(vic.regs[2 * s] + ((vic.regs[0x10] >> s) & 1 ? 256 : 0) - 12), w: 0.8 });
    }
    for (const who of ['tuerca', 'nabla']) { const p = an.where[who](); if (p) out.push({ key: who, dir: dir(p.x), w: 0.7 }); }
    const mode = an.moodName === 'asustado' ? 'scared' : t && t.who === 'centinela' && !t.sfx ? 'talk' : other ? 'listen'
      : a.searching || a.scanUntil > an.frame ? 'focus' : 'idle';
    stepGaze(a.gaze, an.frame, out, mode, an.idle(an.frame / 40, 1));
  }

  // Robots de la sala en el mismo piso que el agente y a menos de `px` píxeles.
  function robotsNear(ag, px) {
    const room = st.current, n = room ? robotsOf[room.number] : 0;
    let near = false;
    for (let s = 4; s < 4 + n; s++) {
      if (!(vic.regs[0x15] & (1 << s))) continue;
      const rx = vic.regs[2 * s] + ((vic.regs[0x10] >> s) & 1 ? 256 : 0) - 12, rf = Math.round((vic.regs[2 * s + 1] - 31) / 8);
      if (rf === ag.row && Math.abs(rx - ag.x) < px) near = true;
    }
    return near;
  }

  // Percepción: lo que hace el agente cuadro a cuadro.
  function perceive(ag) {
    const M = mem();
    const dx = seen.x === null ? 0 : ag.x - seen.x;
    if (Math.abs(dx) > 0 && Math.abs(dx) < 8) M.walkPx += Math.abs(dx);
    if (ag.jumping && !seen.jumping) happen('jump', { overRobot: robotsNear(ag, 40) });
    if (seen.falling && !ag.falling && !ag.dead) happen('fall');
    if (dx !== 0 && !ag.jumping && !ag.falling) {
      if (seen.idle > 100) react('camina');
      seen.walk++; seen.idle = 0; seen.idleSaid = false;
      if (seen.walk === 150) react('corre');
    } else if (ag.standing && !ag.falling) {
      seen.idle++; seen.walk = 0;
      if (seen.idle >= 260 && !seen.idleSaid) { seen.idleSaid = true; happen('idle'); }
    }
    // Robots: cerca es peligro; si pasa el peligro y sigue vivo, lo esquivó.
    if (!ag.dead && robotsNear(ag, 20)) {
      // Con los robots sin daño, a veces se burla en vez de avisar del peligro.
      if (!an.danger) react(flags.noRobotDeath && an.rand() < 0.4 ? 'trampa_robots' : 'robot_cerca');
      an.danger = { frame: an.frame };
    }
    else if (an.danger && an.frame - an.danger.frame > 60) { an.danger = null; if (!ag.dead) happen('dodge'); }
    const a = an.active;
    if (a && !a.asleep && !ag.dead) {
      // (Liberado con su tarjeta, src/game/freedom.js, ya no le ordena nada a los robots ni lo amenaza.)
      const freed = freedNow();
      // Yendo hacia una puerta (contra una pared, caminando hacia ella): lo amenaza para que no se vaya.
      if (dx && ((ag.x < 24 && dx < 0) || (ag.x > 300 && dx > 0)) && an.frame - a.exitTalk > 600) {
        a.exitTalk = an.frame;
        react(!freed && an.rand() < 0.6 ? 'no_saldras' : 'sale');
      }
      // Un robot en su piso, cerca pero sin tocarlo: le ordena disparar.
      if (!freed && robotsNear(ag, 90) && !robotsNear(ag, 20) && an.frame - a.orderAt > 450) { a.orderAt = an.frame; react('ordena_disparar'); }
      // Cayó (de un salto o de una plataforma) en un piso donde hay un robot: le ordena atraparlo.
      const landed = (seen.jumping && !ag.jumping && !ag.falling) || (seen.falling && !ag.falling);
      if (!freed && landed && robotsNear(ag, 160)) { a.orderAt = an.frame; react('ordena_atrapar'); }
      // Revisando un mueble: si sigue un rato (dos segundos y medio), otra cosa sobre ese mueble; si se va, terminó.
      const s = a.searching;
      if (s) {
        if (furnitureAt(a, ag, 8) !== s.f) a.searching = null;
        else if (!s.mid && an.frame - s.frame > 125) {
          s.mid = true;
          if (an.rand() < 0.5) react('objeto', null, { kind: 'revisando', f: s.f });
          else { an.cool.delete(s.f.cat); an.queue = an.queue.filter(q => q.cat !== s.f.cat); react(s.f.cat); }
        }
      }
      // Cerca de un mueble: sabe cuál es. La terminal le da miedo (si ya lo durmieron, ruega); los demás, una vez cada
      // uno por visita, si el agente se queda al lado un momento.
      const f = furnitureAt(a, ag, 16);
      if (f && f.type === TERMINAL_TYPE) {
        if (an.frame - a.terminalTalk > 500) { a.terminalTalk = an.frame; react(M.naps.length ? 'terminal_miedo' : 'terminal_cerca'); }
      } else if (f && f.cat && !a.furnitureSaid.has(f) && furnitureAt(a, ag, 4) === f) {
        if (a.nearSince === null || a.nearSince.f !== f) a.nearSince = { f, frame: an.frame };
        else if (an.frame - a.nearSince.frame >= 25 && an.frame - (an.lastFurnitureAt ?? -1e9) > 300) {
          a.furnitureSaid.add(f);
          an.lastFurniture = f;
          an.lastFurnitureAt = an.frame;
          react(f.cat, null, { f });
        }
      } else a.nearSince = null;
    }
    // Mucho tiempo sin morir.
    if (m.framesDone - M.lastDeath > 50 * 60 * 4 && m.framesDone - M.lastSurvive > 50 * 60 * 4) happen('survive');
    seen.x = ag.x; seen.jumping = ag.jumping; seen.falling = ag.falling;
  }

  // El mueble que el agente tiene al lado (en su piso, a menos de `margin` píxeles de sus bordes): el más cercano.
  function furnitureAt(a, ag, margin) {
    let best = null, bestD = Infinity;
    for (const f of a.furniture) {
      if (f.floor !== ag.row || ag.x < f.x0 - margin || ag.x > f.x1 + margin || isGone(f)) continue;   // el revisado ya no está
      const d = Math.abs(ag.x - (f.x0 + f.x1) / 2);
      if (d < bestD) { bestD = d; best = f; }
    }
    return best;
  }
  an.furnitureAt = () => (an.active ? furnitureAt(an.active, agent(), 8) : null);   // para las pruebas

  // ---- decisiones y movimiento ----
  // ---- los gestos (src/game/emotes.js): festejo (tres saltitos), vueltas (volando alrededor del agente: dos vueltas
  // en óvalo, pasándole por arriba y por adelante) y guiar (liberado: vuela hasta el mueble que tiene algo, lo llama y lo
  // espera; cuando llega, opts.onArrive). Devuelve si empezó. ----
  const EMOTE_WAIT = 900, ORBIT = { rx: 30, ry: 8, up: 8, speed: 0.075, turns: 2, near: 80 };
  // (Las notas de los gestos, sin sortear: que no cambien el azar de lo demás.)
  // (el contador va en an: se guarda con la partida, src/game/savegame.js)
  an.noteSeq = 0;
  const quietNote = (x, y, small = false) => an.fx.notes.push({ x, y, age: 0, life: small ? 60 : 70, phase: (an.noteSeq++ * 2.4) % 6.28, small });
  an.quietNote = quietNote;
  const orbitAt = (cx, base, th) => ({ x: cx + ORBIT.rx * Math.cos(th), y: base - ORBIT.up - ORBIT.ry * Math.sin(th) });
  const validAt = (a, x, y) => {
    const c = Math.round((x - 24) / 8), r = Math.round((y - 52) / 8);
    return c >= 1 && c <= 36 && r >= 1 && r <= 21 && !!a.grid.valid[r * 40 + c];
  };
  an.emote = (kind, opts = {}) => {
    const a = an.active;
    if (!a || a.asleep || a.strike || a.mission || a.call || a.teleport || a.fall || a.tantrum || a.cookie) return false;
    if (a.cheer || a.orbit || a.guide) return false;
    if (kind === 'festejo') { a.cheer = { n: 3 }; return true; }
    const ag = agent();
    if (ag.dead) return false;
    if (kind === 'vueltas') {
      const cx = ag.x + 12, base = 8 * ag.row + 28;
      if (Math.abs(a.x - cx) > ORBIT.near || Math.abs(a.y - base) > 30) return false;   // (lejos: no)
      for (let k = 0; k < 8; k++) { const p = orbitAt(cx, base, k * Math.PI / 4); if (!validAt(a, p.x, p.y)) return false; }
      a.orbit = { th: Math.atan2(-(a.y - base + ORBIT.up) / ORBIT.ry, (a.x - cx) / ORBIT.rx), left: ORBIT.turns * 2 * Math.PI, near: false };
      a.path = [];
      return true;
    }
    if (kind === 'guia') {
      const T = opts.target;
      if (!T || !T.f) return false;
      a.guide = { phase: 'go', fx: T.fx, floor: T.f.floor, f: T.f, onArrive: opts.onArrive || null, onDone: opts.onDone || null, until: 0 };
      a.path = []; a.decided = -1e9;
      return true;
    }
    return false;
  };
  an.emoting = () => !!(an.active && (an.active.cheer || an.active.orbit || an.active.guide));
  function stepOrbit(a, ag) {
    const O = a.orbit, cx = ag.x + 12, base = 8 * ag.row + 28;
    const p = orbitAt(cx, base, O.th), ex = p.x - a.x, ey = p.y - a.y, d = Math.hypot(ex, ey);
    if (!O.near && d > 2) {
      const sp = Math.min(2.4, d);
      a.vx = ex / d * sp; a.vy = ey / d * sp;
    } else {
      O.near = true;
      O.th += ORBIT.speed; O.left -= ORBIT.speed;
      const q = orbitAt(cx, base, O.th);
      a.vx = q.x - a.x; a.vy = q.y - a.y;
      if (an.frame % 20 === 0) quietNote(Math.round(a.x) + 20, Math.round(a.y) - 22);
    }
    a.x += a.vx; a.y += a.vy;
    a.moving = true;
    if (Math.abs(a.vx) > 0.2) a.face = a.vx > 0 ? FACE.right : FACE.left;
    if (O.left <= 0 || ag.dead || ag.falling || !validAt(a, a.x, a.y)) {
      a.orbit = null; a.vx = a.vy = 0;
      a.cell = nearestCell(a); a.path = []; a.decided = -1e9;
      onEvent({ type: 'emote-end', who: 'centinela', kind: 'vueltas' });
    }
    return true;
  }
  // Guiando: ya en el mueble, ¿llegó el agente? (o se cansó de esperarlo)
  function stepEmote(ag) {
    const a = an.active, G = a.guide;
    if (!G || G.phase !== 'wait') return;
    const near = !ag.dead && ag.row === G.floor && Math.abs(ag.x - G.fx) < 40;
    if (near || an.frame > G.until || (an.isGone && an.isGone(G.f))) {
      a.guide = null;
      if (near && G.onArrive) G.onArrive();
      if (G.onDone) G.onDone(near ? 'ok' : 'no vino');
      onEvent({ type: 'emote-end', who: 'centinela', kind: 'guia', why: near ? 'ok' : 'no vino' });
    }
  }
  function decide(ag) {
    const a = an.active, g = a.grid, mood = an.moodName;
    if (a.asleep) { a.mode = 'sleep'; a.path = []; return; }     // dormido por la siesta: no va a ningún lado
    if (a.strike) { a.mode = 'mission'; a.path = []; return; }   // pegando: no se mueve (se mueve el dibujo)
    // Liberado, en una misión (src/game/freedom.js): vuela hasta al lado de lo que tiene que golpear (un robot, Nabla).
    if (a.mission) {
      if (a.orbit || a.guide) { const G = a.guide; a.orbit = null; a.guide = null; if (G && G.onDone) G.onDone('mision'); }
      a.mode = 'mission';
      const p = a.mission.pos();
      if (!p) { a.mission = null; a.path = []; return; }
      const goal = k => g.valid[k] && Math.abs(8 * (k % 40) + 12 - p.x) <= 14 && Math.abs(8 * Math.floor(k / 40) + 11 - p.y) <= 12;
      a.path = goal(a.cell) ? [] : g.path(a.cell, goal) || [];
      if (!a.path.length && !goal(a.cell)) { const M = a.mission; a.mission = null; if (M.onFail) M.onFail(); }
      return;
    }
    // Los gestos (an.emote): dando vueltas alrededor del agente (las mueve move); guiándolo, vuela hasta el mueble
    // (al piso del mueble, encima) y ahí lo espera.
    if (a.orbit) { a.mode = 'orbit'; a.path = []; return; }
    if (a.guide) {
      const G = a.guide;
      a.mode = 'guide';
      const goal = k => g.floor[k] && Math.floor(k / 40) + 3 === G.floor && Math.abs(8 * (k % 40) + 12 - G.fx) <= 12;
      if (G.phase === 'go') {
        if (goal(a.cell) && !a.path.length) { G.phase = 'wait'; G.until = an.frame + EMOTE_WAIT; }
        else if (!a.path.length) {
          a.path = g.path(a.cell, goal) || [];
          if (!a.path.length) { a.guide = null; if (G.onDone) G.onDone('lejos'); }
        }
      } else a.path = [];
      return;
    }
    // Va a una terminal a llamar a Nabla (alguien no colabora): eso primero; ahí, quieto, teclea.
    if (a.call) {
      a.mode = 'call';
      if (a.call.phase === 'go' && a.cell !== a.call.cell) {
        a.path = g.path(a.cell, k => k === a.call.cell) || [];
        if (!a.path.length) a.call = null;                       // no llega: se queda con las ganas
      } else a.path = [];
      return;
    }
    const myC = a.cell % 40, myR = Math.floor(a.cell / 40);
    const dist = Math.abs(8 * myC + 12 - ag.x);
    const agentFloor = ag.row;
    const myFloor = g.floor[a.cell] ? myR + 3 : null;
    const sameFloor = myFloor === agentFloor;
    const onAgentFloor = k => g.floor[k] && Math.floor(k / 40) + 3 === agentFloor;
    const colDist = k => Math.abs(8 * (k % 40) + 12 - ag.x) / 8;
    let mode;
    if (mood === 'risa') mode = 'laugh';
    else if (ag.dead) mode = 'corner';
    else if (mood === 'asustado') mode = 'flee';
    else if (sameFloor && dist < 28) {
      mode = 'evade';
      if (an.frame - a.rushCheck > 300) { a.rushCheck = an.frame; happen('rush'); }
    }
    else if (an.frame - a.enter < 150 || an.frame < a.retreatUntil) mode = 'corner';
    else if (mood === 'enojado' || mood === 'furioso') mode = 'confront';
    else if (seen.idle > 150 || ag.pose === 0x0F || mood === 'contento') mode = 'approach';
    else if (!sameFloor || dist > 120) mode = 'follow';
    else mode = 'patrol';
    a.mode = mode;
    let goal = null;
    if (mode === 'laugh') { a.path = []; return; }
    if (mode === 'corner') goal = k => k === a.corner;
    else if (mode === 'flee') goal = k => colDist(k) >= 12 && Math.floor(k / 40) <= Math.max(3, Math.floor(a.cell / 40));
    else if (mode === 'evade') goal = k => onAgentFloor(k) && colDist(k) >= 7 && Math.sign(8 * (k % 40) + 12 - ag.x) === Math.sign(8 * myC + 12 - ag.x || 1);
    else if (mode === 'confront') goal = k => onAgentFloor(k) && colDist(k) >= 3 && colDist(k) <= 5;
    else if (mode === 'approach') goal = k => onAgentFloor(k) && colDist(k) >= 4 && colDist(k) <= (mood === 'contento' ? 8 : 6);
    else if (mode === 'follow') goal = k => onAgentFloor(k) && colDist(k) >= 6 && colDist(k) <= 11;
    if (mode === 'patrol') {
      // Como los robots: se desliza por su piso de un lado al otro, con pausas y giros.
      if (!a.path.length && a.pause <= 0) {
        const dir = an.rand() < 0.5 ? -1 : 1, len = 3 + an.rand.int(8);
        const target = myR * 40 + Math.max(1, Math.min(36, myC + dir * len));
        const ok = k => g.floor[k] && Math.floor(k / 40) === myR && Math.abs(k % 40 - myC) <= len && Math.sign(k % 40 - myC) === dir;
        const p = g.floor[target] ? g.path(a.cell, k => k === target) : null;
        a.path = p || g.path(a.cell, k => ok(k) && k !== a.cell) || [];
        a.pause = 20 + an.rand.int(60);
      }
      return;
    }
    if (goal && !goal(a.cell)) {
      a.path = g.path(a.cell, goal) || (mode === 'flee' ? g.path(a.cell, k => colDist(k) >= 8) : null)
        || g.path(a.cell, k => g.floor[k] && colDist(k) >= 4 && colDist(k) <= 12) || [];
    } else a.path = [];
  }

  // Vuela hacia la celda siguiente del camino con posición de subpíxeles: acelera de a poco hasta su velocidad,
  // dobla las esquinas antes de llegar al centro de la celda (sin quiebres) y frena al acercarse a la última.
  function move(ag) {
    const a = an.active;
    if (a.strike) { a.vx = a.vy = 0; a.moving = false; a.face = a.strike.dir > 0 ? FACE.right : FACE.left; return false; }
    if (a.orbit && !a.mission) return stepOrbit(a, ag);
    if (a.pause > 0 && !a.path.length) a.pause--;
    const max = SPEED[a.mode] || 1.2, acc = max >= 2 ? 0.16 : 0.09;
    while (a.path.length > 1 && Math.abs(cellX(a.path[0] % 40) - a.x) <= 2 && Math.abs(cellY(Math.floor(a.path[0] / 40)) - a.y) <= 2) {
      a.cell = a.path.shift();
    }
    const target = a.path.length ? a.path[0] : a.cell;
    const tx = cellX(target % 40), ty = cellY(Math.floor(target / 40));
    const ex = tx - a.x, ey = ty - a.y, d = Math.hypot(ex, ey);
    const last = a.path.length <= 1;
    const want = last ? Math.min(max, 0.14 * d) : max;
    const wx = d > 0.01 ? ex / d * want : 0, wy = d > 0.01 ? ey / d * want : 0;
    a.vx += Math.max(-acc, Math.min(acc, wx - a.vx));
    a.vy += Math.max(-acc, Math.min(acc, wy - a.vy));
    a.x += a.vx; a.y += a.vy;
    if (last && Math.hypot(tx - a.x, ty - a.y) < 0.15 && Math.hypot(a.vx, a.vy) < 0.1) {
      a.x = tx; a.y = ty; a.vx = a.vy = 0;
      if (a.path.length) a.cell = a.path.shift();
    }
    a.moving = Math.hypot(a.vx, a.vy) > 0.3;
    if (!a.tantrum) {                                        // (en la rabieta no se da vuelta)
      if (Math.abs(a.vx) > 0.3) { a.face = a.vx > 0 ? FACE.right : FACE.left; a.turnAt = null; }
      else if (!a.moving) {
        // Quieto: mira al agente. Los ojos llevan a la cabeza: primero salta la pupila y, unos cuadros después, gira
        // la cabeza parpadeando (como en los dibujos animados).
        const dd = Math.sign(ag.x - (a.x - 12));
        const want = dd > 0 ? FACE.right : dd < 0 ? FACE.left : a.face;
        if (want !== a.face && (a.face === FACE.right || a.face === FACE.left)) {
          if (a.turnAt === null) {
            a.turnAt = an.frame + 6;
            if (a.gaze) lookAtGaze(a.gaze, an.frame, 'agente', [dd, 0], 40);    // primero la mirada
          } else if (an.frame >= a.turnAt) { a.face = want; a.turnAt = null; if (a.gaze) blinkGaze(a.gaze, an.frame); }
        } else { if (want !== a.face) a.face = want; a.turnAt = null; }
        if (an.moodName === 'asustado' && an.frame % 64 < 8) a.face = FACE.back;   // asustado: a veces le da la espalda
      }
    }
    return a.moving;
  }

  // ---- la siesta: se apaga, se cae (rebota en la repisa) y ronca ----
  // Cuánto baja el dibujo apoyado: sin la llama, la base (fila 16 del sprite) queda sobre la repisa.
  const REST = 7;
  // La repisa (o el piso) que tiene abajo: la primera fila de plataforma debajo de sus pies, entre las columnas que
  // ocupa. Devuelve la altura del sprite apoyado ahí y de qué lado lo sostiene (si lo sostiene sólo un borde, se cae
  // por ese costado).
  function groundBelow(a) {
    const solid = a.grid.solid;
    const c0 = Math.max(0, Math.floor((a.x - 24) / 8)), c1 = Math.min(39, Math.floor((a.x - 24 + 23) / 8));
    const r0 = Math.max(0, Math.floor((a.y - REST - 52) / 8) + 3);
    for (let R = r0; R <= 24; R++) {
      let n = 0, side = 0;
      for (let c = c0; c <= c1; c++) if (solid[R] && solid[R][c]) { n++; side += c - (c0 + c1) / 2; }
      if (n) return { y: cellY(R - 3) + REST, n, side };
    }
    return { y: cellY(21) + REST, n: 3, side: 0 };
  }
  // Cayendo: la gravedad lo baja (sin llama no vuela) hasta la repisa de abajo, donde rebota cada vez menos; si lo
  // sostiene sólo el borde, el rebote lo tira para el costado y sigue cayendo hasta la repisa siguiente.
  function slump() {
    const a = an.active, F = a.fall;
    if (!F || F.landed) return;
    F.vy = Math.min(F.vy + 0.25, 5);
    a.y += F.vy;
    a.x = Math.max(cellX(1), Math.min(cellX(36), a.x + F.vx));
    F.vx *= 0.97;
    const g = groundBelow(a);
    if (a.y < g.y) return;
    a.y = g.y;
    const edge = g.n === 1 && Math.abs(F.vx) < 0.4;
    if (edge) F.vx = g.side > 0 ? -0.9 : 0.9;                  // en el borde: se resbala para el lado libre
    if (F.vy > 1.2 && F.bounces < 4) {
      F.vy = -F.vy * 0.4;
      F.bounces++;
      onEvent({ type: 'android-bounce', bounces: F.bounces });
    } else if (edge) F.vy = -0.5;
    else { F.vy = 0; F.vx = 0; F.landed = true; onEvent({ type: 'android-landed' }); }
  }
  // La celda de la grilla más cerca de donde quedó (para volver a volar desde ahí).
  function nearestCell(a) {
    let best = a.cell, bd = Infinity;
    for (let k = 0; k < 1000; k++) {
      if (!a.grid.valid[k]) continue;
      const d = (cellX(k % 40) - a.x) ** 2 + (cellY(Math.floor(k / 40)) - a.y + REST) ** 2 - (a.grid.floor[k] ? 30 : 0);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // Ronca cada tanto (no siempre): un ronquido de un par de segundos, sin subtítulo.
  function snoring() {
    const a = an.active;
    if (!a.fall || !a.fall.landed || an.talk || engineSpeaking() || an.frame < a.snoreAt) return;
    a.snoreAt = an.frame + 150 + an.rand.int(250);
    if (an.rand() < 0.35) return;
    const audio = snore(bank.rate, an.rand);
    an.talk = { text: '', rows: [], cat: 'ronquido', id: 'ronquido', snore: true, voice: {}, mood: an.moodName, audio, pan: panOf(),
      env: envelope(audio, bank.rate), start: m.cycles, until: an.frame + Math.ceil(audio.length / bank.rate * 50) + 10 };
    an.snores = (an.snores || 0) + 1;
    onEvent({ type: 'android-snore' });
  }

  // ¿Sigue enojado por la última siesta?
  const grudging = () => an.frame < (an.mood.grudgeUntil ?? -1);

  // ---- hablar ----
  function chatter(ag, exitLevel) {
    const a = an.active, mood = an.moodName;
    if (an.talk && an.frame >= an.talk.until) stopTalk();
    if (a.asleep) { snoring(); return; }                     // dormido no puede hablar; a veces ronca
    // Teletransportándose no habla; al llegar (lo trajo el loro), lo primero: "¡A ver, a ver! ¿Dónde está ese intruso?".
    if (a.teleport) return;
    if (a.summoned && !a.summonSaid && !an.talk && !engineSpeaking()) {
      a.summonSaid = true;
      feel(an.mood, 'soplo', an.frame);
      a.enter = an.frame - 20;                               // el saludo (o la presentación) viene enseguida
      speak(pick('centinela_convocado'));
      return;
    }
    // En una escena con Tuerca o Nabla (o si alguno de ellos tiene algo que decir) espera su turno.
    if (an.castLock) return;
    // Mientras el agente charla con alguien (src/game/talk.js), no lo interrumpe.
    if (an.frame < (an.talkHold || 0)) return;
    if (an.forced && an.forced.glitch) {
      if (!an.talk && !engineSpeaking() && an.frame - an.lastEnd > 150) speak(pick('reprogramado'));
      return;
    }
    // Las reacciones esperan mientras él habla; callado, las que no dijo en unos segundos se olvidan. Antes de
    // presentarse (las primeras palabras de la partida) no reacciona a nada: lo primero que dice es quién es.
    if (!mem().introduced && !a.greeted) an.queue = [];
    if (!an.talk) an.queue = an.queue.filter(q => ++q.age <= 150);
    if (an.talk || engineSpeaking()) return;
    // Pensando quién es (la primera vez que lo vuelve a ver): mira para otro lado, "...", y lo reconoce ("!").
    if (a.recall) {
      if (an.frame < a.recall.at) return;
      const r = a.recall;
      a.recall = null;
      an.emit.emote('!', an.headPos, 40, [7, 1]);
      if (speak(r.utt)) return;
    }
    // Una escena sigue con su frase siguiente; una reacción importante (muerte, pieza, salto sobre un robot) la corta.
    if (an.script) {
      if (an.queue.length && an.queue[0].p >= 7) an.script = null;
      else {
        if (an.frame - an.lastEnd < 8) return;
        const utt = an.script.lines.shift();
        if (!an.script.lines.length) an.script = null;
        speak(utt);
        return;
      }
    }
    if (ag.dead && !an.queue.length) return;
    const gap = an.queue.length && an.queue[0].p >= 8 ? 15 : an.queue.length ? 45 : 90;
    if (an.frame - an.lastEnd < gap) return;
    let utt = null;
    const M = mem();
    if (an.queue.length) {
      const { cat, data } = an.queue.shift();
      an.cool.set(cat, an.frame);
      const dice = an.rand();
      // Lo que iba a decir de un mueble como si estuviera, y el mueble ya no está (lo revisó y el juego lo borró): no lo
      // dice. (Lo que había adentro o que lo revisó para nada, sí: 'vacio', 'pieza', 'falta_', 'tenia_'.)
      const stale = !!(data && data.f && isGone(data.f))
        && (cat.startsWith('mueble_') || cat === 'objeto_info' || (cat === 'objeto' && PRESENT_KINDS.has(data.kind)));
      const about = (data && data.f) || an.lastFurniture;
      if (stale) utt = null;
      else if (cat === 'objeto') utt = objectLine(data.kind, data.f, 'centinela');
      // De qué color es el mueble del que habló y para qué sirve ("Es rojo. Sirve para sentarse...").
      else if (cat === 'objeto_info') utt = describe('centinela', data.f, { name: false })[0] || null;
      else if (cat.startsWith('mueble_') && about && dice < 0.45) {
        utt = pick(cat);
        an.queue.push({ cat: 'objeto_info', p: 5.5, age: 0, data: { f: about } });
        an.queue.sort((x, y) => y.p - x.p);
      }
      else if (cat === 'pieza') utt = dice < 0.3 ? scene('pieza') : dice < 0.6 ? memoryLine(['pieces', 'missing', 'lastPieceRoom']) : null;
      // Después de reírse por una muerte: a veces una escena, a veces la cuenta (cuántas, en esta sala, de qué).
      else if (['muere_robot', 'muere_caida', 'muere_varias', 'misma_sala'].includes(cat) && dice < 0.3) utt = scene('muerte');
      else if (cat === 'misma_sala' && dice < 0.6) utt = memoryLine(['roomDeaths']);
      else if (cat === 'muere_varias' && dice < 0.6) utt = memoryLine(['deaths', 'robotDeaths', 'fallDeaths']);
      if (!stale) utt = utt || pick(cat);
    } else if (!a.greeted && an.frame - a.enter >= 45) {
      // Al entrar: la primera vez no lo conoce: lo escanea y se presenta (y si las cámaras ya lo habían visto hacer
      // algo, une la cara con eso). La primera vez que lo vuelve a ver, lo piensa un momento y lo reconoce; después, lo
      // que pasó mientras no estaba, la salida, un piso nuevo, una sala conocida, algo que le vio hacer; si no, un
      // saludo según el humor o algo de su memoria.
      a.greeted = true;
      const meeting = meet(an.mind, 'centinela', roomNumber(), an.frame);
      if (!M.introduced) {
        M.introduced = true;
        an.mood = createMood();                              // se presenta tranquilo: ánimo neutro
        an.moodName = 'neutral';
        an.queue = [];
        utt = scene('presentacion');
        a.scanUntil = an.frame + 150;
        // Guarda la cara en el registro de Elvin, que comparten los tres: Tuerca y Nabla lo van a reconocer por eso.
        tell(an.mind, 'centinela', 'tuerca');
        tell(an.mind, 'centinela', 'nabla');
        an.emit.emote('?', an.headPos, 60, [7, 1]);
        const cam = recall(an.mind, 'centinela', { onlyCamera: true, kinds: ['revisa', 'nada', 'pieza'] });
        const camLine = cam && objectLine('camara', { cat: 'mueble_' + cam.obj }, 'centinela');
        if (camLine && an.script) an.script.lines.push({ ...camLine, cat: 'recuerdo' });
      } else if (meeting.meetings === 2 && meeting.again) {
        a.recall = { at: an.frame + 50, utt: withSfx(pick('reconoce'), 'idea') };
        a.thinkUntil = an.frame + 50;
        an.emit.emote('...', an.headPos, 50, [7]);
        onEvent({ type: 'android-recognize', who: 'centinela' });
      }
      // Un soplo de la banda que todavía no le llegó (el loro o Chaveta lo vieron en otra sala): "Me contó un pajarito".
      else if (an.mind.reports.length) {
        an.mind.reports = [];
        feel(an.mood, 'soplo', an.frame);
        utt = pick('centinela_pajarito');
        onEvent({ type: 'android-report', who: 'centinela' });
      }
      else if (st.world && st.world.exitOpen && !M.exitSeen) { M.exitSeen = true; utt = an.rand() < 0.5 ? scene('salida') : pick('salida'); }
      else if (meeting.again && an.rand() < 0.3 && (utt = recallLine('centinela'))) { /* algo que le vio hacer */ }
      else if (exitLevel === 'muy_cerca') utt = pick('muy_cerca_salida');
      else if (exitLevel === 'cerca') utt = pick('cerca_salida');
      else if (M.pending.length) utt = pick(M.pending.shift());
      // Se acuerda de la última siesta que le dieron (una vez por siesta, al encontrarlo en otra sala).
      // La primera vez que lo vuelve a ver: ya revisó la configuración y se burla de las ayudas que tiene activadas.
      else if (an.cheats.length && !M.cheatMocked) { M.cheatMocked = true; utt = cheatLine(); }
      else if (M.naps.length > M.napRecalled && an.rand() < 0.6) {
        M.napRecalled = M.naps.length;
        utt = an.rand() < 0.6 ? pick('recuerda_siesta') : memoryLine(['naps', 'lastNapRoom']);
      }
      else if (a.newFloor) utt = pick('progreso_piso');
      else if (a.returning && an.rand() < 0.5) utt = pick('vuelve');
      else if (mood === 'enojado' || mood === 'furioso' || mood === 'asustado' || mood === 'risa') utt = pick(mood);
      else if (mood === 'contento') utt = an.rand() < 0.5 ? pick('contento') : memoryLine(BAD);
      else utt = an.rand() < 0.5 ? memoryLine() || pick('entrada') : pick('entrada');
    } else if (an.frame - an.lastEnd > (grudging() ? 250 : 600) + an.rand.int(300) && an.frame - a.enter > 90) {
      // Callado un rato: algo según el humor (a veces una escena), su memoria o cómo juega el jugador. Recién
      // despertado de una siesta, el rencor: lo dice más seguido.
      const dice = an.rand();
      if (grudging()) utt = dice < 0.55 ? pick('rencor') : dice < 0.8 ? memoryLine(['naps', 'lastNapRoom']) : pick(mood);
      else if (mood === 'furioso') utt = pick(dice < 0.7 ? 'furioso' : 'enojado');
      else if (mood === 'enojado') utt = dice < 0.25 ? scene('enojado') : exitLevel === 'cerca' && dice < 0.5 ? pick('cerca_salida') : dice < 0.7 ? pick('enojado') : memoryLine(GOOD);
      else if (mood === 'asustado') utt = dice < 0.3 ? scene('asustado') : pick(exitLevel === 'muy_cerca' && dice < 0.6 ? 'muy_cerca_salida' : 'asustado');
      else if (mood === 'contento') utt = dice < 0.25 ? scene('contento') : dice < 0.6 ? pick('contento') : memoryLine(BAD);
      else if (mood === 'risa') utt = pick('risa');
      else {
        const tr = traits();
        if (an.cheats.length && dice >= 0.85) utt = cheatLine();            // cada tanto, las ayudas
        else if (dice < 0.3) utt = scene('charla');
        else if (dice < 0.42) utt = recallLine('centinela');                // algo que le vio hacer (una vez cada cosa)
        else if (dice < 0.6) utt = memoryLine();
        else if (dice < 0.75 && tr.length) utt = pick(tr[an.rand.int(tr.length)]);
      }
      utt = utt || pick('vigilar');
    }
    if (speak(utt)) {
      a.talkRun++;
      if (a.talkRun >= 3 && !an.script && mood !== 'enojado' && mood !== 'furioso') { a.talkRun = 0; a.retreatUntil = an.frame + 400; }
    }
  }

  // La voz que suena. Con las voces claras (m.voiceHD, lo normal): por un canal aparte del SID (src/audio/sid6581.js,
  // voiceHook), a 16 kHz, con las muestras de en medio interpoladas, del lado de la pantalla donde está el que habla;
  // el sonido del juego baja un poco mientras tanto. Como en el C64 (m.voiceHD === false): por el volumen del SID
  // ($D418, como la voz de Elvin), en 16 niveles (encadenado con la voz en castellano, si está).
  const hd = () => m.voiceHD !== false;
  const prevVolume = m.sid.volumeHook;
  m.sid.volumeHook = () => {
    const t = an.talk;
    if (t && !hd() && !engineSpeaking()) {
      const i = Math.floor((m.cycles - t.start) / CPU_HZ * bank.rate);
      if (i >= 0 && i < t.audio.length) {
        const y = 1.6 * t.audio[i];
        return Math.round(7.5 + 7.4 * (y > 1 ? 1 : y < -1 ? -1 : y));
      }
    }
    return prevVolume ? prevVolume() : null;
  };
  const prevVoice = m.sid.voiceHook;
  m.sid.voiceHook = () => {
    const t = an.talk;
    if (t && hd() && !engineSpeaking() && t.audio.length) {
      const p = (m.cycles - t.start) / CPU_HZ * bank.rate;
      if (p >= 0 && p < t.audio.length - 1) { m.sid.voicePan = t.pan || 0; return cubicAt(t.audio, p); }
    }
    return prevVoice ? prevVoice() : null;
  };
  // Dónde está cada uno (x en la sala, de 0 a 320; src/game/cast.js agrega a los demás) y su lugar en el estéreo
  // (hasta el 60 % para cada lado: los de las puntas no suenan de un solo parlante).
  an.speakerX = who => (who === 'centinela' && an.active ? an.active.x - 12 : null);
  function panOf(who = 'centinela') {
    const x = an.speakerX(who);
    return x === null || x === undefined ? 0 : 0.6 * Math.max(-1, Math.min(1, (x - 160) / 160));
  }

  m.overlays.push(frame => drawFx(frame));

  // Subtítulo en el borde de abajo, con las letras del juego y el color de su humor.
  const glyph = ch => glyphFor(ram, ch);
  m.overlays.push(frame => {
    const t = an.talk;
    // Tuerca y Nabla hablan también en las salas sin Centinela.
    if (!t || (!an.active && (t.who || 'centinela') === 'centinela')) return;
    // (el agente, en la charla de src/game/talk.js: blanco)
    const OWN = { tuerca: 13, nabla: 10, pico: 7, chaveta: 3, bulon: 4, clavija: 10, remache: 8, tornillo: 5, perno: 14, agente: 1 };
    const W = PAL.VISIBLE_W, color = OWN[t.who] ?? SUBTITLE[t.mood] ?? 14;
    // Uno o dos renglones, cada 11 filas; tres (unas pocas frases largas con el nombre adelante), pegados como las
    // letras del C64 (cada 8, desde la fila 236), para que el último entre en lo que se ve con el borde fino (hasta la 260).
    t.rows.forEach((text, k) => {
      const y0 = t.rows.length <= 2 ? 240 + k * 11 : 236 + k * 8, x0 = Math.floor((W - text.length * 8) / 2);
      [...text].forEach((ch, i) => {
        const g = glyph(ch);
        if (!g) return;
        for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) if (g[r] & (0x80 >> b)) frame[(y0 + r) * W + x0 + i * 8 + b] = color;
      });
    });
  });

  // ---- ganchos de la sala ----
  m.addHook(HOOKS.init, () => { deactivate(); stopTalk(); resetMemory(); an.sleepRoom = null; an.fx = newFx(); an.forced = null; });
  // Al salir de la sala se callan todos (también Tuerca o Nabla) y se borran el humo y la música.
  // La siesta dura mientras el agente está en la sala: al volver, los robots arrancan de nuevo (y $47 cuenta otra vez
  // desde la entrada, que no es una siesta).
  m.addHook(HOOKS.roomSwitch, () => { deactivate(); stopTalk(); an.castLock = false; an.fx = newFx(); an.sleepRoom = null; an.forced = null; an.summoning = null; });
  // Siesta aceptada en una terminal ($A0E2: $47 = $40): Centinela también es una máquina de Elvin y se duerme en esa
  // sala hasta que los robots se despiertan ($47 = $FF).
  m.addHook(HOOKS.snooze, () => { an.sleepRoom = st.current; });
  m.addHook(HOOKS.robotColor, () => { if (an.active && !an.active.overlay && m.cpu.y === SPRITE - 4) m.cpu.pc = HOOKS.robotColor + 3; });
  // Cada cuadro de la sala: en el bucle de la sala y en los dos bucles de revisar un mueble (HOOKS.searchFrames).
  let lastTick = -1;
  function tick() {
    if (m.framesDone === lastTick) return;                   // una vez por cuadro (ver HOOKS.liftFrames)
    lastTick = m.framesDone;
    an.frame++;
    if (an.talk && an.talk.job) stepVoice(an.talk);         // una voz que se está armando (el susurro)
    const room = st.current;
    if (!room) return;
    stepFx();
    // La frase que terminó (de quien sea) libera el canal, aunque Centinela no esté en la sala.
    if (an.talk && an.frame >= an.talk.until) stopTalk();
    const M = mem();
    // Sala nueva: memoria de salas y del piso más alto.
    let returning = false, newFloor = false;
    if (an.lastRoom !== room) {
      an.lastRoom = room;
      returning = M.rooms.has(room.number);
      M.rooms.add(room.number);
      const row = worldRow(room.number), floor = row === null ? 0 : st.world.rows - row;
      if (floor > M.maxFloor) { if (M.maxFloor) { newFloor = true; happen('newFloor'); } M.maxFloor = floor; }
      // El registro de Elvin: lo que tiene cada mueble de la sala antes de que el agente toque nada.
      register(an.mind, room.number, roomInfo(room).furniture);
    }
    if (st.world && st.world.exitOpen && !M.exitWasOpen) { M.exitWasOpen = true; happen('exitOpen'); }
    // Ánimo: vuelve de a poco a lo normal (también con el tiempo que pasó fuera de las salas); la salida lo enoja o
    // lo asusta.
    settle(an.mood, Math.max(1, m.framesDone - (an.settled ?? m.framesDone)));
    an.settled = m.framesDone;
    const progress = Math.max(ram[0xD8] / 9, ram[0xD6] / 36);
    const exitLevel = exitPressure(an.mood, { exitOpen: !!(st.world && st.world.exitOpen), floorsLeft: worldRow(room.number), progress });
    an.moodName = dominant(an.mood, an.frame);
    // Las primeras palabras de la partida: tranquilo.
    if (an.firstWords()) an.moodName = 'neutral';
    // Reprogramado por Nabla (src/game/cast.js): contento a la fuerza mientras dure (se le pasa solo si nadie lo vuelve).
    if (an.forced) { if (an.frame < an.forced.until) an.moodName = an.forced.mood; else if (an.frame > an.forced.until + 30) an.forced = null; }
    // Liberado con su tarjeta (src/game/freedom.js): ya no se enoja con el agente (ni se ríe si se muere).
    if (freedNow() && !an.forced && ['enojado', 'furioso', 'asustado'].includes(an.moodName)) an.moodName = 'contento';
    if (freedNow() && !an.forced && an.moodName === 'risa') an.moodName = 'neutral';
    const ag = agent();
    // Lo fue a buscar el loro: a los 15 segundos aparece en esta sala, teletransportado (sin sprite libre, dibujado
    // aparte). Si el agente se fue antes, no viene (el loro ya le contó: lo sabe en la sala siguiente).
    if (an.summoning && !an.active) {
      if (an.summoning.room !== room) an.summoning = null;
      else if (an.frame >= an.summoning.at && !ag.dead) summonIn(room, an.summoning);
    }
    if (!an.active && !an.hosts.has(room.number) && !M.introduced && an.firstRoomHost) {
      activate(room, { overlay: robotsOf[room.number] > 3 });
      an.active.returning = returning;
      an.active.newFloor = newFloor;
    }
    if (!an.active && an.hosts.has(room.number)) {
      activate(room);
      an.active.returning = returning;
      an.active.newFloor = newFloor;
    }
    perceive(ag);
    if (!an.active) { an.queue = []; return; }
    // Mira los muebles cada tanto: si falta algo que no vio llevarse (estaba dormido), lo descubre y se enoja.
    if (!an.active.asleep && an.frame % 25 === 0) {
      const gone = observe(an.mind, 'centinela', room.number, roomInfo(room).furniture);
      if (gone.length && an.active.greeted) {
        feel(an.mood, 'falta', an.frame);
        react('objeto', null, { kind: 'falta_' + gone[0].was, f: gone[0].f });
        onEvent({ type: 'android-missing', who: 'centinela', obj: gone[0].obj, was: gone[0].was });
      }
    }
    // Siesta: se apaga de golpe (no habla más: corta la frase que estaba diciendo), deja de volar y se cae hasta una
    // repisa; ronca cada tanto. Cuando los robots vuelven a moverse se despierta enojado (un rato largo, más largo con
    // cada siesta), lo dice y vuelve a volar. Se acuerda de cada siesta: cuántas y en qué sala.
    // Liberado con su tarjeta (src/game/freedom.js) ya no obedece la siesta: se queda despierto y lo dice una vez.
    const siesta = !!an.sleepRoom && an.sleepRoom === room && ram[0x47] !== 0xFF;
    const freed = !!(an.gang && an.gang.freed && an.gang.freed.has('centinela'));
    const asleep = siesta && !freed;
    if (siesta && freed && !an.active.asleep && an.active.siestaSeen !== an.sleepRoom) {
      an.active.siestaSeen = an.sleepRoom;
      react('centinela_desvelado');
    }
    if (asleep !== !!an.active.asleep) {
      const a = an.active;
      a.asleep = asleep;
      an.queue = [];
      an.script = null;
      stopTalk();
      if (asleep) {
        a.path = []; a.mode = 'sleep'; a.vx = a.vy = 0;
        a.fall = { vy: 0.3, vx: 0, bounces: 0, landed: false };
        a.snoreAt = an.frame + 100 + an.rand.int(100);
        M.naps.push({ room: room.number, frame: m.framesDone });
        onEvent({ type: 'android-sleep', naps: M.naps.length });
      } else {
        an.sleepRoom = null;
        a.fall = null;
        a.cell = nearestCell(a);
        a.path = [];
        a.decided = -1e9;
        feel(an.mood, 'snoozed');
        holdGrudge(an.mood, M.naps.length, an.frame);
        an.moodName = dominant(an.mood, an.frame);
        const naps = M.naps.length, dice = an.rand();
        let utt;
        if (flags.freeCodes && dice < 0.25) utt = pick('trampa_claves');      // siestas sin clave: se queja
        else if (naps === 1) utt = dice < 0.6 ? scene('siesta') : pick('despierta');
        else utt = dice < 0.45 ? pick('otra_siesta') : dice < 0.75 ? memoryLine(['naps']) : pick('despierta');
        speak(utt || pick('despierta'));
        onEvent({ type: 'android-wake', naps, mood: an.moodName });
      }
    }
    if (an.active.asleep) { slump(); draw(ag); chatter(ag, exitLevel); return; }
    if (an.frame - an.active.decided >= 20 || !an.active.path.length && an.active.mode !== 'patrol') {
      an.active.decided = an.frame;
      decide(ag);
    }
    move(ag);
    stepCall();
    stepMission();
    stepEmote(ag);
    stepStrike();
    centinelaGaze(ag);
    draw(ag);
    chatter(ag, exitLevel);
  }
  m.addHook(HOOKS.roomLoop, tick);
  for (const at of [...HOOKS.searchFrames, ...HOOKS.liftFrames]) m.addHook(at, tick);

  // ---- para los otros personajes (src/game/cast.js): el turno para hablar, las frases y lo que se sabe de la sala ----
  an.bank = bank;
  an.voice = voice;
  an.busy = () => !!an.talk || engineSpeaking();
  an.say = (utt, who = 'centinela', prefix = null, hold = null) => (!utt || an.busy() || (who !== 'centinela' && an.firstWords())
    ? false : speak(utt, who, prefix, hold));
  // Un ruidito solo (src/game/robot-sfx.js), sin subtítulo, si el canal está libre: suena como la voz de quien lo hace.
  an.sfxPlay = (name, who = 'centinela') => {
    const audio = an.sfx[name];
    if (!audio || an.busy() || (who !== 'centinela' && an.firstWords())) return false;
    an.talk = { text: '', rows: [], cat: 'sfx', id: 'sfx-' + name, sfx: true, who, voice: {}, mood: an.moodName, audio, pan: panOf(who),
      env: envelope(audio, bank.rate), start: m.cycles, until: an.frame + Math.ceil(audio.length / bank.rate * 50) + 2 };
    return true;
  };
  an.pickFrom = cat => pick(cat);
  // Una reacción suya desde afuera (src/game/cast.js, cuando está solo en la sala): ¿quedó para decir?
  an.react = cat => { react(cat); return an.queue.some(q => q.cat === cat); };
  an.objectLineFor = (kind, f, who = null) => objectLine(kind, f, who);
  an.agentState = agent;
  an.roomInfo = roomInfo;
  an.robotsNear = (ag, px) => robotsNear(ag, px);
  an.stopTalk = stopTalk;
  an.feel = what => feel(an.mood, what, an.frame);
  // Nabla le cambia el programa: contento y amable con el agente durante `frames` cuadros; unreprogram lo devuelve, furioso.
  an.reprogram = (frames, mood = 'contento') => {
    if (!an.active || an.active.asleep) return false;
    stopTalk();
    an.queue = [];
    an.script = null;
    an.forced = { mood, until: an.frame + frames, glitch: true };
    an.moodName = mood;
    return true;
  };
  an.unreprogram = () => {
    if (!an.forced) return false;
    an.forced = null;
    feel(an.mood, 'glitched', an.frame);
    an.moodName = dominant(an.mood, an.frame);
    return true;
  };
  // Dónde está su cabeza en la imagen (para los signos de arriba).
  an.headPos = () => {
    const a = an.active;
    if (!a) return null;
    const v = a.vis || { x: Math.round(a.x + (a.dx || 0)), y: Math.round(a.y + (a.dy || 0)) };
    return { x: v.x + 20, y: v.y - 17 };
  };

  return an;
}
