// Tuerca y Nabla, los otros dos personajes de la torre ampliada. Modificación pedida por el usuario: NO son parte del
// juego original. Viven con Centinela (src/game/android.js) y comparten con él el canal de voz (una voz por vez, con el
// volumen del SID), los subtítulos (cada uno con su nombre y su color) y los efectos (vapor, claves de sol, chispas,
// gotas, polvo y signos arriba de la cabeza).
//
// Los personajes (armados después de leer sobre teatro, cine, dibujitos e historias de mafia; ver README). La familia
// de Elvin: Elvin, el Padrino; Nabla, su segundo y el más inteligente; Centinela, el capo de la sala; abajo, Tuerca y
// la banda (src/game/crew.js: Pico, el loro, y Chaveta, el chupamedias).
//  - Centinela, el capo: el Capitano de la commedia dell'arte, fanfarrón que se jacta y en el fondo es inseguro. Le
//    obedece a Nabla ("Sí, señor Nabla") y le reporta todo; manda a Tuerca y se lleva el mérito ("Esto va en el reporte").
//  - Tuerca, el androide chiquito: el sirviente de dos amos (Goldoni). Estatus bajo (Keith Johnstone, "Impro"): se
//    mueve todo el tiempo, tartamudea, pide perdón, baja la vista cuando el jefe habla y se esconde detrás de los
//    muebles. Obedece a Centinela de palabra y ayuda al agente a escondidas: le dice qué mueble tiene una pieza o una
//    clave, cuáles están vacíos, por qué puerta salir, le avisa de los robots y de los disparos de Nabla, y cerca de una
//    terminal le susurra que la use. Ayudar le cuesta: si Nabla lo ve cerca del agente, le dispara a él.
//  - Nabla, el triángulo: el segundo de Elvin y el más inteligente de todos; le da las órdenes a Centinela. Estatus
//    alto en todo lo que hace: quieto, lento, nunca retrocede, mira fijo, habla con una o dos palabras, se adelanta a lo
//    que va a hacer el agente y nunca admite un error ("Disparo de advertencia."). Le dispara al agente y les cambia
//    el programa a los robots (y, como correctivo, a Centinela).
//
// Dibujo (propio): sobre la imagen terminada (C64.overlays), en coordenadas de la sala: X = imagen - 32 (el borde
// izquierdo de la columna 0) e Y = imagen - 35 (el borde de arriba de la fila 0; los pies de quien está parado en la
// plataforma de la fila F quedan en 8F - 1).
//  - Tuerca: 7 x 16 píxeles dobles (14 x 16, la mitad de alto que el agente), como un sprite multicolor: cabeza de
//    tuerca gris con dos ojos grandes que miran (al agente, a Nabla; al piso cuando el jefe le habla), antena con una
//    lucecita, cuerpo naranja con una tuerca amarilla en el pecho, bracitos y patas cortas. No vuela: camina por las
//    plataformas y salta entre ellas (con un arco que no atraviesa ningún piso). Con miedo tiembla (con las rayitas de
//    temblor de las historietas) y le saltan gotitas de sudor; se esconde detrás de un mueble (asoma la antena y, cada
//    tanto, los ojos); corriendo levanta polvo. Herido (por Nabla o por el rayo de un robot) hace lo mismo que el agente
//    cuando lo toca un robot: queda duro, titila (gris claro y gris, blanco y gris oscuro) y se desintegra de a
//    píxeles; con el chiste de los dibujitos de la electrocución que muestra los "huesos" (acá, el engranaje y el chip).
//    Después se rearma chamuscado, queda mareado (estrellitas, ojos en cruz) y llora a mares (lágrimas que saltan de
//    los ojos y caen hasta el piso).
//  - Nabla: un triángulo negro invertido de 23 x 21 píxeles con el borde gris y un ojo robótico grande en el medio
//    (anillo, lente, iris rojo, pupila y brillo; el iris sigue al agente). Tiene un párpado mecánico: parpadea despacio,
//    se entrecierra si el agente se acerca y queda cerrado en la siesta. Flota despacio, como la esfera del juego, por
//    el aire de la sala (la misma grilla que usa Centinela, sin tocar las plataformas). Enojado, la venita del manga y
//    vapor oscuro.
//
// El ataque de Nabla (anticipación, como en la animación clásica y en los juegos de los 80): "!" arriba (la alerta de
// los juegos de espías), el ojo se carga y una mira láser marca dónde va a disparar, un segundo antes; el rayo va al
// lugar donde estaba el agente: si se movió, lo esquiva. Si le da y la opción "los robots no matan" está apagada,
// muere como cuando lo toca un robot (la rutina de colisión del juego, $9517, salta a la de la muerte, $95C0); si no,
// el agente titila como en esa muerte, pero sigue.
//
// La mente (src/game/mind.js): al empezar la partida no conocen al agente (Tuerca hace la doble toma de los dibujitos,
// Nabla lo escanea con la mira roja: "Humano. No registrado."); en otra sala lo reconocen y se acuerdan de lo que le
// vieron hacer. Distinguen al humano de los robots y a cada robot por su programa (Tuerca avisa cuál caza, cuál dispara,
// cuál patrulla); cuentan qué es cada mueble, de qué color y para qué sirve. Los ojos saltan de una cosa a otra y
// parpadean como la gente; Tuerca tiene cejas, una antena que se bambolea, respira y se agacha antes de saltar; Nabla
// enfoca como un lente. Siguen vivos mientras el agente revisa un mueble (CAST_HOOKS.searchFrames).
//
// Reprogramar a los robots: el robot k (sprite 4 + k) tiene un registro de 6 bytes en $55 + 6k: $55 el puntero a su
// programa (bytes en $2112-$2211, leídos en $8F02), $56 la velocidad y el estado, $57 el comando actual ($FF: leer el
// siguiente), $58/$59 dónde está en la pantalla y $5A la fracción. $2212 tiene los 32 comienzos de programa. Nabla se
// acerca al robot (el rayo sólo llega cerca) y le cambia el programa como lo arma el juego al entrar a la sala ($A6BD):
// $55 = comienzo nuevo, $56 = 1, $57 = $FF; el robot sigue desde donde está con el programa nuevo (cazar al agente,
// dispararle cuando lo ve...). Ver reverse-engineering/rooms.md.

import { rng, HOOKS as TOWER } from './expansion.js';
import { PAL } from '../graphics/vic2.js';
import { CPU_HZ } from '../machine/c64.js';
import { meet, tell, knows, createGaze, stepGaze, lookAt, blink as blinkGaze, observe, hadInside, contentKind } from './mind.js';
import { createGang, hurt as gangHurt, witness, calm as gangCalm, stance, response, silence, isFree, obeysSiesta, WATCH, MEMBERS, BARRA } from './gang.js';
import { aimPose, handKind, drawHand, AIM } from './hands.js';
import { installLifts, rowAt as liftRowAt, stops as liftStops, PLATFORM_GAP } from './lifts.js';
import { installEmotes } from './emotes.js';
import { AMOR } from './amor.js';

export const CAST_HOOKS = {
  init: 0x38D2, roomLoop: 0x724C, roomSwitch: 0xA248, robotInit: 0xA6BD, terminal: 0x9D09, pocket: 0x3AC6,
  collision: 0x9517, robotDeath: 0x95C0,
  // Los dos bucles de revisar un mueble y los del ascensor (ver HOOKS.searchFrames y HOOKS.liftFrames en
  // src/game/android.js): también viven ahí.
  searchFrames: [0x98A6, 0x99B7],
  liftFrames: [0xAD26, 0xAD53, 0xADBA, 0xADEA],
};
const SIGNATURES = [[0xA6BD, '95 55 A9 01 95 56 A9 FF 95 57'], [0x8F02, 'B4 55 F6 55 B9 12 21 95 57'],
  [0x9510, 'AD 15 D0 29 F1 F0 16'], [0x951A, 'A6 47 E0 FF'], [0x95C0, 'A9 01 85 43 A9 00 85 47']];
// $9517 lee los choques de sprites (LDA $D01E) o, con "los robots no matan" (src/game/mods.js), LDA #$00 / NOP.
const COLLISION_READ = ['AD 1E D0', 'A9 00 EA'];
export const PROGRAM_TABLE = 0x2212;
// Los 32 programas de robot del juego ($2212), según lo que hacen (decodificados del intérprete de $8F02): números de
// la tabla.
export const PROGRAMS = {
  cazar: [10, 15, 18, 19, 20, 5, 17],          // si lo ve, lo persigue (y le dispara); o va derecho hacia el agente
  disparar: [2, 3, 4, 6, 7, 8, 9, 14],         // dispara (quieto, patrullando o al azar)
  patrullar: [11, 12, 13, 21, 22, 23, 24, 26, 27],
  vigilar: [25, 29],
};
// Cómo los nombra Tuerca cuando le avisa al agente qué robot es cuál (lo que hace su programa).
export const ROBOT_KIND = { cazar: 'caza', disparar: 'dispara', patrullar: 'patrulla', vigilar: 'vigila' };
const W = PAL.VISIBLE_W;
const OX = 32, OY = 35;                         // la sala en la imagen: la columna 0 y la fila 0 de la pantalla de texto
export const PREFIX = { centinela: 'CENTINELA: ', tuerca: 'TUERCA: ', nabla: 'NABLA: ', pico: 'PICO: ', chaveta: 'CHAVETA: ',
  bulon: 'BULÓN: ', clavija: 'CLAVIJA: ', remache: 'REMACHE: ', tornillo: 'TORNILLO: ', perno: 'PERNO: ' };
const SPECIAL_ROOM = new Set([0x15, 0x18, 0x19, 0x1A]);   // la máquina de Elvin y los cuartos de claves
// En qué salas está cada uno (pickHosts): de las salas de la torre, sin nadie, con uno y con dos; cuánto sale cada uno; y
// en cuántas salas está cada uno por lo menos.
export const HOSTS = ['centinela', 'tuerca', 'nabla', 'pico', 'chaveta', ...BARRA];
export const HOST_MIX = [0.45, 0.42, 0.13];
export const HOST_WEIGHT = { centinela: 5, tuerca: 4, nabla: 2, pico: 2, chaveta: 2, bulon: 1, clavija: 1, remache: 1, tornillo: 1, perno: 1 };
export const HOST_MIN = 2;
const NOT_SEARCHABLE = new Set([0x02, 0x15, 0x18, 0x19, 0x1A]);
const TERMINAL = 0x02;
const EMPTY = 0xFF, SEARCHED = 0xF0, SNOOZE = 0xFD, RESET = 0xFC;

// Alcances (píxeles, desde el ojo de Nabla) y tiempos (cuadros).
export const ATTACK_RANGE = 90, REPROGRAM_RANGE = 64;
export const ATTACK = { charge: 50, fire: 14, end: 70 };            // el ataque: aviso y carga, disparo, final
const CHARGE = 12, HIT = 24, BEAM_END = 40, TUERCA_END = 52;         // el rayo que reprograma
// Tuerca herido: hasta cuándo titila, se desintegra, se rearma, está mareado y llora.
export const HURT = { electro: 48, dissolve: 96, reassemble: 120, dizzy: 180, cry: 380 };
export const GLITCH_FRAMES = 650;                                   // Centinela reprogramado (13 segundos)

// ---------- Tuerca ----------
// 7 columnas de píxeles dobles; 'a' la lucecita de la antena, 's' la antena y el cuello, 'h' la cabeza, 'H' su borde,
// 'b' el cuerpo, 'B' su sombra, 'n' la tuerca del pecho y 'o' su agujero. Los ojos, la boca, los brazos y las patas van
// aparte.
export const TUERCA_ART = [
  '...a...',
  '...s...',
  '.HhhhH.',
  'HhhhhhH',
  'HhhhhhH',
  'HhhhhhH',
  'HhhhhhH',
  'HhhhhhH',
  '.HhhhH.',
  '..sss..',
  '.bnnnb.',
  '.bnonb.',
  '.bnnnb.',
  '.BbbbB.',
];
export const TUERCA_H = 16, TUERCA_W = 14;
// Brazos y patas: (columna doble, fila); los brazos pueden salir del ancho del cuerpo.
const ARMS = {
  down: [[0, 11], [0, 12], [6, 11], [6, 12]],
  up: [[0, 10], [-1, 9], [-1, 8], [6, 10], [7, 9], [7, 8]],
  pointR: [[0, 11], [0, 12], [6, 11], [7, 11]],
  pointL: [[6, 11], [6, 12], [0, 11], [-1, 11]],
  aimR: [[0, 11], [0, 12]],                                         // señalando: esa mano flota sola (drawAim)
  aimL: [[6, 11], [6, 12]],
  aimRb: [[0, 11], [-1, 12]],                                       // ... y el otro brazo, un poco para atrás (el golpe)
  aimLb: [[6, 11], [7, 12]],
  flailA: [[0, 10], [-1, 9], [-1, 8], [6, 11], [6, 12]],
  flailB: [[6, 10], [7, 9], [7, 8], [0, 11], [0, 12]],
  stiff: [[-1, 10], [0, 10], [6, 10], [7, 10]],                    // electrocutado: los brazos duros, para afuera
  // Tímido (src/game/amor.js): las manitos juntas adelante, frotándose; valiente: los brazos en jarra.
  shy: [[0, 11], [1, 12], [5, 12], [6, 11]],
  shyB: [[0, 11], [1, 12], [2, 12], [4, 12], [5, 12], [6, 11]],
  hero: [[0, 10], [-1, 11], [0, 12], [6, 10], [7, 11], [6, 12]],
};
// Señalar (drawAim): una manito que flota sola, sin brazo (como en los dibujitos), con el dedo índice estirado hacia lo
// que señala; la dibuja y la anima src/game/hands.js (la mirada primero, la anticipación, el golpe que se pasa y se
// asienta, el sostén con toquecitos y la retirada; el cuerpo se agacha y se inclina).
const LEGS = {
  stand: [[1, 14], [5, 14], [1, 15], [2, 15], [4, 15], [5, 15]],
  walkA: [[1, 14], [5, 14], [0, 15], [1, 15], [5, 15], [6, 15]],
  walkB: [[2, 14], [4, 14], [2, 15], [3, 15], [4, 15]],
  jumpUp: [[2, 14], [4, 14], [2, 15], [4, 15]],
  jumpDown: [[1, 14], [5, 14], [0, 15], [6, 15]],
  squash: [[0, 15], [1, 15], [2, 15], [4, 15], [5, 15], [6, 15]],
};
// Herido: los colores de la cabeza y del cuerpo, como los del agente cuando lo toca un robot ($D028-$D02A).
const PALETTES = [[15, 12], [12, 15], [1, 11], [11, 1]];
const GEAR = ['.#.#.', '#####', '##.##', '#####', '.#.#.'];        // lo que muestran los "rayos X"
const SOOT = [[3, 3], [9, 4], [6, 2], [4, 11], [10, 12], [2, 13], [8, 6]];   // chamuscado
const STAR = ['.#.', '###', '.#.'];                                 // estrellitas del mareo

// ---------- Nabla ----------
export const NABLA_W = 23, NABLA_H = 21;
const ECX = 11, ECY = 7, ER = 5.5;               // el ojo: centro y radio
const NABLA_CLOSE = 26;                          // más cerca que esto, el agente "se le viene encima"
// Máscara del triángulo: 0 afuera, 1 borde, 2 relleno negro, 3 bisel (la línea de abajo del borde de arriba).
export const NABLA_MASK = (() => {
  const inside = (x, y) => y >= 0 && y < NABLA_H && x >= 0 && x < NABLA_W && Math.abs(x - ECX) <= 11.5 * (1 - y / NABLA_H) + 0.25;
  return Array.from({ length: NABLA_H }, (_, y) => Array.from({ length: NABLA_W }, (_, x) => {
    if (!inside(x, y)) return 0;
    if (y === 0 || !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y + 1)) return 1;
    return y === 1 ? 3 : 2;
  }));
})();
const VEIN = ['.#.#.', '##.##', '.....', '##.##', '.#.#.'];         // la venita de enojo del manga

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hyp = Math.hypot;
export const jumpEase = (p, k = 1) => 1 - (1 - p) ** k;
// Un número de 0 a 1 que depende del píxel y del momento (para desintegrarse de a píxeles, titilando).
const hash2 = (x, y, s) => {
  let h = (x * 73856093) ^ (y * 19349663) ^ (s * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5BD1E995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

// Plataformas por donde puede caminar Tuerca (los pisos fijos de la sala, sin las paredes ni las puertas) y los saltos
// posibles entre ellas: un arco desde la punta de una hasta la otra que no atraviesa ninguna plataforma.
export function buildNav(info) {
  const solid = info.grid.solid;
  const segs = [];
  for (let r = 3; r <= 24; r++) {
    let c = 1;
    while (c <= 38) {
      const free = k => solid[r][k] && !solid[r - 1][k] && !solid[r - 2][k];
      if (!free(c)) { c++; continue; }
      let c1 = c;
      while (c1 + 1 <= 38 && free(c1 + 1)) c1++;
      if (c1 > c) segs.push({ id: segs.length, row: r, c0: c, c1, x0: 8 * c + 7, x1: 8 * (c1 + 1) - 7, y: 8 * r - 1 });
      c = c1 + 1;
    }
  }
  // ¿El cuerpo de Tuerca (14 x 16) pasa por el arco sin tocar una plataforma?
  const blocked = (x, y) => {
    for (let r = Math.floor((y - 15) / 8); r <= Math.floor(y / 8); r++) {
      if (r < 0 || r > 24) return true;
      for (let c = Math.floor((x - 6) / 8); c <= Math.floor((x + 6) / 8); c++) if (c < 0 || c > 39 || solid[r][c]) return true;
    }
    return false;
  };
  // El arco: la altura sube y baja como una parábola; de costado avanza parejo (k = 1) o casi todo al principio
  // (k = 2 o 3: primero se mete en el hueco del ascensor y después sube, para no atravesar el piso de arriba).
  const arcClear = (xa, ya, xb, yb, top, k) => {
    const hh = (ya + yb) / 2 - top;
    for (let i = 1; i < 24; i++) {
      const p = i / 24, x = xa + (xb - xa) * jumpEase(p, k), y = ya + (yb - ya) * p - 4 * hh * p * (1 - p);
      if (blocked(Math.round(x), Math.round(y))) return false;
    }
    return true;
  };
  const jumps = segs.map(() => []);
  for (const A of segs) for (const B of segs) {
    if (A === B || A.y - B.y > 50 || B.y - A.y > 100) continue;
    const cands = [];
    if (B.x1 > A.x1) cands.push([A.x1, clamp(A.x1 + 22, B.x0, B.x1)]);
    if (B.x0 < A.x0) cands.push([A.x0, clamp(A.x0 - 22, B.x0, B.x1)]);
    for (const [xa, xb] of cands) {
      const dist = Math.abs(xb - xa);
      if (dist < 6 || dist > 76) continue;
      const found = [10, 20, 32].flatMap(h => [1, 2, 3].map(k => ({ h, k })))
        .find(({ h, k }) => Math.min(A.y, B.y) - h >= 18 && arcClear(xa, A.y, xb, B.y, Math.min(A.y, B.y) - h, k));
      if (!found) continue;
      const top = Math.min(A.y, B.y) - found.h;
      jumps[A.id].push({ to: B.id, xa, xb, top, k: found.k, dur: Math.round(16 + dist / 3 + (Math.max(A.y, B.y) - top) / 5) });
    }
  }
  const furnitureOn = segs.map(s => info.furniture.filter(f => f.floor === s.row && 8 * f.col >= 8 * s.c0 - 4 && 8 * (f.col + f.w) <= 8 * (s.c1 + 1) + 4));
  // Un salto desde cualquier lugar (por ejemplo, desde arriba de la cabeza de otro, para llegar más alto): el arco más
  // bajo que pasa sin tocar ninguna plataforma, o null.
  const arc = (xa, ya, xb, yb, hs = [10, 20, 32]) => {
    const dist = Math.abs(xb - xa);
    for (const h of hs) for (const k of [1, 2, 3]) {
      const top = Math.min(ya, yb) - h;
      if (top >= 18 && arcClear(xa, ya, xb, yb, top, k)) return { xa, xb, top, k, dur: Math.round(16 + dist / 3 + (Math.max(ya, yb) - top) / 5) };
    }
    return null;
  };
  return { segs, jumps, furnitureOn, arc };
}

export function installCast(m, an, { onEvent = () => {} } = {}) {
  const st = m.expansion;
  if (!st || !an) throw new Error('Tuerca y Nabla necesitan la torre ampliada y a Centinela');
  const ram = m.bus.ram, vic = m.vic;
  const bytesAt = (addr, text) => text.split(' ').every((h, i) => ram[addr + i] === parseInt(h, 16));
  for (const [addr, text] of SIGNATURES) {
    if (!bytesAt(addr, text)) throw new Error(`Tuerca y Nabla: en $${addr.toString(16).toUpperCase()} se esperaba ${text}`);
  }
  if (!COLLISION_READ.some(t => bytesAt(CAST_HOOKS.collision, t))) throw new Error('Tuerca y Nabla: $9517 no es la lectura de los choques');
  const voice = an.voice, bank = an.bank;
  const cast = {
    hosts: { tuerca: new Set(), nabla: new Set() }, room: null, info: null, nav: null, tuerca: null, nabla: null,
    scene: null, pending: [], rings: [], programs: new Map(), away: false, mem: null, visit: null, siesta: false,
    reprogrammed: 0, rand: rng(0xC0FFEE), kill: null, flash: null, glitch: null, after: [], zapRows: new Map(),
    // Lo que agregan otros personajes (la banda, src/game/crew.js): quién está, qué hacen en las escenas, su cuadro, su
    // dibujo, sus escenas, al entrar y al salir de una sala, y quiénes duermen.
    extra: { present: {}, acts: {}, steps: [], draws: [], scenes: [], enter: [], leave: [], sleepers: [], here: [],
      // La pandilla (src/game/gang.js): dónde está cada miembro de la banda, cómo se lastima, cómo se va, cómo se agacha
      // y cómo se enoja (los pone src/game/crew.js; Tuerca está acá).
      memberAt: {}, hurt: {}, exit: {}, duck: {}, gesture: {}, scare: {},
      // lo que siente (feel: 'miedo', 'triste'...), quiénes están saltando (para que el de abajo se agache), a quién le
      // molesta que le salten por arriba los de la banda (grumpy) y avisos: lastimaron a uno, Centinela calló a otros.
      feel: {}, jumpers: [], grumpy: null, onHurt: [], onSilenced: [] },
    gang: createGang(), ducks: {}, nablaCall: null,
    // La charla de los de abajo (la que cuenta Centinela para callarlos a gritos) y a quiénes calló.
    chat: { log: [], muted: {}, lastShout: -1e9 },
  };
  m.cast = cast;
  // Las plataformas móviles (src/game/lifts.js): los que caminan suben y bajan en ellas y ayudan al agente con ellas.
  const lifts = m.lifts || installLifts(m, { onEvent });
  cast.lifts = lifts;

  // ---- en qué salas está cada uno ----
  // Todos al azar y espaciados (pedido del usuario: "reparti todos los personajes aleatoriamente, que no aparezcan
  // tantos"): de las salas de la torre, en HOST_MIX[0] no hay nadie, en HOST_MIX[1] hay uno solo y en el resto, dos. Quién
  // va en cada una sale al azar con HOST_WEIGHT (Centinela y Tuerca, más seguido) y cada uno está en HOST_MIN salas por
  // lo menos. La barra de Bulón completa (src/game/barra.js), en una sola sala, sin nadie más (y cada uno de ellos,
  // suelto, en alguna otra). Ninguno en la sala de Elvin ni en los cuartos de claves; Centinela, sólo donde le queda libre
  // su sprite (hasta 3 robots), y Nabla, sólo donde hay robots (para tener a quién mandar). Se elige cuando el juego
  // termina de armar la torre (afterMap de src/game/expansion.js), con la semilla de esa partida: cada partida, otro
  // reparto. Centinela queda en an.hosts (src/game/android.js).
  function pickHosts() {
    const r = rng(((st.seed || 1) ^ 0x7E57CA57) >>> 0);
    const rooms = [];
    st.rooms.forEach(room => {
      const info = an.roomInfo(room);
      if (info.furniture.some(f => SPECIAL_ROOM.has(f.type))) return;
      const n = info.data.robots.length;
      rooms.push({ number: room.number, who: [], fits: w => (w === 'centinela' ? n <= 3 : w === 'nabla' ? n > 0 : true) });
    });
    r.shuffle(rooms);
    const [barra, ...rest] = rooms;
    if (barra) barra.who.push(...BARRA);
    // Uno al azar (según HOST_WEIGHT) de los que pueden estar en la sala y todavía no están.
    const add = room => {
      const pool = HOSTS.filter(w => room.fits(w) && !room.who.includes(w));
      let x = r() * pool.reduce((s, w) => s + HOST_WEIGHT[w], 0);
      const w = pool.find(q => (x -= HOST_WEIGHT[q]) < 0) || pool[pool.length - 1];
      if (w) room.who.push(w);
    };
    rest.forEach((room, i) => {
      const q = i / rest.length, n = q < HOST_MIX[0] ? 0 : q < HOST_MIX[0] + HOST_MIX[1] ? 1 : 2;
      for (let k = 0; k < n; k++) add(room);
    });
    // Los que salieron poco: a salas vacías (si no hay, a las que tienen uno solo).
    for (const w of HOSTS) {
      for (let have = rooms.filter(x => x.who.includes(w)).length; have < HOST_MIN; have++) {
        const can = size => rest.filter(x => x.who.length === size && x.fits(w));
        const pool = can(0).length ? can(0) : can(1).filter(x => !x.who.includes(w));
        if (!pool.length) break;
        pool[r.int(pool.length)].who.push(w);
      }
    }
    // Tuerca está enamorado de Clavija (src/game/amor.js): se cruzan en AMOR.rooms salas por lo menos, sin pasar de dos
    // por sala. Él va donde ella anda sola; si no alcanza, ella va donde él anda solo; y si todavía falta, uno ocupa el
    // lugar de otro que sale de sobra. (Después del rescate, él va también a las demás salas de ella, la de la barra
    // incluida.)
    const has = (x, w) => x.who.includes(w), times = w => rooms.filter(x => has(x, w)).length;
    const both = () => rest.filter(x => has(x, 'tuerca') && has(x, 'clavija')).length;
    for (const x of rest) if (x.who.length === 1 && has(x, 'clavija')) x.who.push('tuerca');
    for (const x of r.shuffle(rest.filter(q => q.who.length === 1 && has(q, 'tuerca')))) if (both() < AMOR.rooms) x.who.push('clavija');
    for (const x of r.shuffle(rest.filter(q => q.who.length === 2 && has(q, 'tuerca') !== has(q, 'clavija')))) {
      if (both() >= AMOR.rooms) break;
      const k = x.who.findIndex(w => w !== 'tuerca' && w !== 'clavija');
      if (times(x.who[k]) > HOST_MIN) x.who[k] = has(x, 'tuerca') ? 'clavija' : 'tuerca';
    }
    for (const w of HOSTS) if (w !== 'centinela') cast.hosts[w] = new Set();
    an.hosts = new Set();
    for (const room of rooms) for (const w of room.who) (w === 'centinela' ? an.hosts : cast.hosts[w]).add(room.number);
  }
  // Lo que recuerdan entre salas: si ya se conocen, qué escenas hicieron, cuántas veces Nabla le dio a Tuerca, al
  // agente o le erró, cuántas veces reprogramó al jefe.
  function resetMemory() {
    cast.mem = { presented: false, met: false, metNabla: false, combos: new Set(), lastScene: -1e9, cool: new Map(),
      bags: new Map(), scenes: 0, hints: 0, zapped: 0, glitched: 0, hits: 0, misses: 0 };
    cast.rand = rng(((st.seed || 1) ^ 0x5CE7E5) >>> 0);
    cast.pending = [];
    cast.scene = null;
  }
  resetMemory();
  pickHosts();
  const ready = (key, frames) => an.frame - (cast.mem.cool.get(key) ?? -1e9) >= frames;
  const mark = key => cast.mem.cool.set(key, an.frame);
  // Una de una bolsa mezclada (no repite hasta usarlas todas).
  function draw1(key, n) {
    let bag = cast.mem.bags.get(key);
    if (!bag || !bag.length) { bag = cast.rand.shuffle(Array.from({ length: n }, (_, i) => i)); cast.mem.bags.set(key, bag); }
    return bag.pop();
  }
  const lineOf = (cat, i) => {
    const e = voice.categories[cat] && voice.categories[cat][i];
    return e ? { ...bank.line(e), cat, id: e.clip } : null;
  };
  // Una de las frases que dicen lo mismo que la i: las categorías se duplicaron agregando al final una tanda en el
  // mismo orden (la i, la i + step, la i + 2·step...), así que se elige al azar entre las que hay.
  const lineLike = (cat, i, step) => {
    const n = voice.categories[cat] ? voice.categories[cat].length : 0;
    return lineOf(cat, i + step * cast.rand.int(Math.max(1, Math.ceil((n - i) / step))));
  };
  // Lo que pasa unos cuadros después (por ejemplo, los insultos después del "?").
  function later(frames, fn) { cast.after.push({ at: an.frame + frames, fn }); }
  function stepLater() {
    const due = cast.after.filter(x => an.frame >= x.at);
    if (!due.length) return;
    cast.after = cast.after.filter(x => an.frame < x.at);
    for (const x of due) x.fn();
  }

  // ---- quién está y dónde ----
  function agentPos() {
    const ag = an.agentState();
    const feet = ram[0x8DCD + ram[0x3F]] + ram[0x2D] - 52;      // la última fila de los pies, en la sala
    return { ...ag, cx: ag.x, feet, cy: feet - 15 };
  }
  const centinelaAwake = () => !!(an.active && !an.active.asleep);
  const centinelaPos = () => {
    const a = an.active;
    return a ? { x: a.x - 12 + (a.dx || 0), y: a.y - 41 + (a.dy || 0) } : null;
  };
  // Quién está (y despierto): Centinela, Tuerca y Nabla acá; los de la banda (src/game/crew.js) se agregan en
  // cast.extra.present.
  const present = who => (who === 'centinela' ? centinelaAwake() : who === 'tuerca' ? !!cast.tuerca
    : who === 'nabla' ? !!(cast.nabla && !cast.nabla.asleep) : !!(cast.extra.present[who] && cast.extra.present[who]()));
  const nablaEye = N => ({ x: N.x, y: N.y + N.sink - 3 });
  const tuercaCenter = T => ({ x: T.x, y: T.y - 8 });
  // Arriba de la cabeza, en la imagen (para los signos).
  const nablaHead = () => (cast.nabla ? { x: OX + Math.round(cast.nabla.x), y: OY + Math.round(cast.nabla.y + cast.nabla.sink) - 12 } : null);
  const tuercaHead = () => (cast.tuerca ? { x: OX + Math.round(cast.tuerca.x), y: OY + Math.round(cast.tuerca.y) - 18 } : null);
  // Qué hace cada comienzo de programa de la tabla $2212 (cazar, disparar, patrullar, vigilar).
  const entryKind = new Map();
  for (const [intent, list] of Object.entries(PROGRAMS)) {
    for (const i of list) if (!entryKind.has(ram[PROGRAM_TABLE + i])) entryKind.set(ram[PROGRAM_TABLE + i], ROBOT_KIND[intent]);
  }
  // Los robots de la sala (sprites 4 a 7; el 7 es de Centinela si está): su registro, su sprite, dónde están y qué hace
  // su programa ('caza', 'dispara', 'patrulla', 'vigila' u 'otro'; cambia si Nabla lo reprograma).
  function robots() {
    if (ram[0x54] === 0xFF) return [];
    const n = Math.floor(ram[0x54] / 6) + 1, regs = vic.regs, out = [];
    for (let k = 0; k < Math.min(n, 4); k++) {
      const s = 4 + k;
      if ((s === 7 && an.active) || !(regs[0x15] & (1 << s))) continue;
      const sx = regs[2 * s] + ((regs[0x10] >> s) & 1 ? 256 : 0), sy = regs[2 * s + 1];
      out.push({ k, X: 6 * k, sprite: s, x: sx - 12, y: sy - 41, row: Math.round((sy - 31) / 8),
        kind: entryKind.get(cast.programs.get(6 * k)) || 'otro' });
    }
    return out;
  }
  cast.robots = robots;
  // Lo que ve cada uno en la sala, sin confundirse: el agente es un humano (el intruso); los robots son máquinas de
  // Elvin, cada una con su programa; y están ellos tres.
  cast.entities = () => {
    const ag = agentPos(), out = [];
    if (!ag.dead) out.push({ kind: 'humano', x: ag.cx, y: ag.cy });
    for (const r of robots()) out.push({ kind: 'robot', program: r.kind, sprite: r.sprite, x: r.x, y: r.y });
    if (centinelaAwake()) out.push({ kind: 'centinela', ...centinelaPos() });
    if (cast.tuerca) out.push({ kind: 'tuerca', ...tuercaCenter(cast.tuerca) });
    if (cast.nabla) out.push({ kind: 'nabla', x: cast.nabla.x, y: cast.nabla.y });
    return out;
  };
  const robotPos = sprite => robots().find(r => r.sprite === sprite) || null;
  function nearestRobot(N) {
    let best = null, bd = Infinity;
    for (const r of robots()) { const d = hyp(r.x - N.x, r.y - N.y); if (d < bd) { bd = d; best = r; } }
    return best;
  }

  // ---- hablar ----
  // Lo que Tuerca o Nabla (o Centinela, en las charlas con ellos) tienen para decir: espera su turno. Mientras haya algo
  // por decir, Centinela no empieza otra frase (castLock).
  // life: cuánto puede esperar su turno (una frase larga de Centinela dura hasta 6 segundos); los avisos urgentes, poco.
  // ¿Quedan frases de cuando lo vieron por primera vez sin decir? (van antes que las escenas y los ataques)
  const firstLines = () => cast.pending.some(q => q.keep);
  // chat: es charla (si Centinela lo calló, no la dice); urgent: va primero; about: el mueble del que habla como si
  // estuviera ahí (qué es, la pista): si se borra antes de que le toque (el agente lo revisó), no lo dice.
  function queue(who, utt, { delay = 0, life = 400, then = null, keep = false, chat = false, urgent = false, about = null } = {}) {
    if (!utt || (chat && muted(who))) return false;
    if (about && an.isGone(about)) return false;
    const q = { who, utt, at: an.frame + delay, until: an.frame + delay + life, then, keep, chat, about };
    if (urgent) cast.pending.unshift(q); else cast.pending.push(q);
    return true;
  }
  const sayCat = (who, cat, opts = {}) => {
    if (opts.cool && !ready(cat, opts.cool)) return false;
    if (cast.emotes && cast.emotes.away(who)) return false;                            // (escapado: afuera de la sala)
    // Tuerca no le habla al agente por su cuenta antes de presentarse (con el jefe en la sala lo presentan las escenas
    // o se anima con una pista en voz baja).
    if (who === 'tuerca' && !cast.mem.met && !centinelaAwake() && !opts.always) return false;
    // Centinela solo en la sala: esta cola no corre (tick la vacía si no hay nadie más), así que lo dice con sus propias
    // reacciones (src/game/android.js). Si no, sus frases de liberado se perdían.
    if (who === 'centinela' && !anyone()) {
      if (!an.react || !an.react(cat)) return false;
      if (opts.cool) mark(cat);
      return true;
    }
    const utt = an.pickFrom(cat);
    if (!utt) return false;
    if (opts.cool) mark(cat);
    return queue(who, utt, opts);
  };
  // Lo que siente cada uno, para la voz (src/game/android-mood.js, SPEAKER_MOODS): Tuerca con miedo, contento, enojado
  // o llorando; Nabla enojado.
  function feelOf(who) {
    const T = cast.tuerca, N = cast.nabla;
    // (En las escenas de amor, los de la banda con lo que sienten: src/game/amor.js.)
    const ex = cast.extra.voiceFeel && cast.extra.voiceFeel(who);
    if (ex) return ex;
    if (who === 'tuerca' && T) return T.hurt ? (T.hurt.t >= HURT.dizzy ? 'llora' : null) : T.mood !== 'neutral' ? T.mood : null;
    if (who === 'nabla' && N) return an.frame < N.angryUntil ? 'enojado' : null;
    return null;
  }
  // Tuerca y Nabla, con su nombre en el subtítulo; Centinela, sin nombre (salvo en las escenas).
  const say = (utt, who, hold, scene = false) => an.say({ ...utt, feel: utt.feel || feelOf(who) }, who,
    scene || who !== 'centinela' ? PREFIX[who] : null, hold);
  // Las que siguen esperando: no vencidas, de alguien que está y, si hablan de un mueble, que el mueble siga ahí (el
  // revisado ya se juntó: nada de "en la heladera hay una pieza").
  const waiting = p => an.frame <= p.until && present(p.who) && !(p.about && an.isGone(p.about));
  function stepPending() {
    // Mientras Centinela dice sus primeras palabras de la partida, los demás no hablan: las frases de cuando lo ven por
    // primera vez (keep) esperan sin vencerse; las otras se vencen como siempre (no se juntan comentarios viejos).
    if (an.firstWords()) {
      for (const q of cast.pending) if (q.keep) { q.at++; q.until++; }
      cast.pending = cast.pending.filter(waiting);
      an.castLock = false;
      return;
    }
    cast.pending = cast.pending.filter(waiting);
    const due = cast.pending.find(p => p.keep && an.frame >= p.at) || cast.pending.find(p => an.frame >= p.at);
    an.castLock = !!cast.scene || !!due;
    // (mientras el agente charla con alguien, src/game/talk.js, nadie lo interrumpe)
    if (!due || cast.scene || an.busy() || an.frame - an.lastEnd < 12 || an.frame < (an.talkHold || 0)) return;
    if (say(due.chat ? { ...due.utt, chat: true } : due.utt, due.who, 25)) {
      cast.pending.splice(cast.pending.indexOf(due), 1);
      if (due.chat) noteTalk(due.who);
      if (due.then) due.then();
    }
  }

  // ---- escenas entre ellos (tools/android/lines.json, castScenes) ----
  // Un renglón opcional (opt) se dice sólo si está quien habla y los que pide (need); si no, se saltea.
  // Centinela liberado con su tarjeta (src/game/freedom.js) ya no es de la familia: en las escenas de la familia no está
  // (ni sus renglones opcionales); en las suyas ('libre_...') sí.
  const freedC = () => isFree(cast.gang, 'centinela');
  const inScene = (who, kind) => present(who) && !(who === 'centinela' && freedC() && !String(kind).startsWith('libre'));
  const lineOk = (l, kind = cast.scene && cast.scene.kind) => inScene(l.who, kind) && (!l.need || l.need.every(w => inScene(w, kind)));
  // force: una escena pedida a mano (cast.playScene) no espera las frases de cuando lo vieron por primera vez.
  function startScene(kind, index = null, force = false) {
    const list = voice.castScenes && voice.castScenes[kind];
    if (!list || !list.length || cast.scene || an.firstWords() || (firstLines() && !force)) return false;
    // (las de la familia en las que Centinela tiene que hablar, con Centinela liberado, no van)
    if (freedC() && !kind.startsWith('libre') && list.some(ls => ls.some(l => l.who === 'centinela' && !l.opt))) return false;
    if (an.frame < (an.talkHold || 0) && !force) return false;                 // (charlando con el agente: src/game/talk.js)
    const j = index ?? draw1('s-' + kind, list.length);
    const lines = list[j];
    if (!lines.every(l => l.opt || inScene(l.who, kind))) return false;
    cast.scene = { kind, j, lines, i: 0 };
    an.castLock = true;
    cast.mem.scenes++;
    cast.mem.lastScene = an.frame;
    if (cast.visit) cast.visit.scene = true;
    if (lines.some(l => l.who === 'tuerca' && (!l.opt || present('tuerca')))) cast.mem.met = true;
    if (kind === 'presentacion_tuerca') cast.mem.presented = true;
    // Nabla va acercándose a lo que tiene que reprogramar en la escena; dispara cuando le toca su renglón.
    const N = cast.nabla;
    if (N && !N.asleep && !N.beam) {
      if (lines.some(l => l.act === 'reprograma')) { const r = nearestRobot(N); if (r) beginHunt(N, { kind: 'robot', sprite: r.sprite }, 'cazar', true); }
      else if (lines.some(l => l.act === 'reprograma_tuerca') && cast.tuerca) beginHunt(N, { kind: 'tuerca' }, null, true);
    }
    onEvent({ type: 'cast-scene', kind, index: j });
    return true;
  }
  cast.playScene = (kind, index = null) => startScene(kind, index, true);
  function endScene(done) {
    const S = cast.scene;
    cast.scene = null;
    an.castLock = false;
    const N = cast.nabla;
    if (N && N.hunt && N.hunt.hold) endHunt(N);
    if (!S || !done) return;
    cast.mem.lastScene = an.frame;
    // El jefe le reporta a Elvin (a veces): Tuerca no colabora, o lo bien que salió lo de Nabla.
    const blame = ['orden', 'pillado', 'herido'].includes(S.kind), boast = ['mando', 'trio'].includes(S.kind);
    if (!centinelaAwake() || (!blame && !boast) || cast.rand() > (blame ? 0.45 : 0.3)) return;
    queue('centinela', lineLike('reporte', blame ? 1 : 2, 4), { delay: 30 });
  }
  function stepScene(ag) {
    const S = cast.scene;
    if (!S) return;
    // Se corta si el agente muere o si falta alguien (se fue, se durmió).
    if (ag.dead || !S.lines.slice(S.i).every(l => l.opt || inScene(l.who, S.kind))) { endScene(false); return; }
    if (an.busy() || an.frame - an.lastEnd < 10) return;
    while (S.i < S.lines.length && S.lines[S.i].opt && !lineOk(S.lines[S.i])) S.i++;
    if (S.i >= S.lines.length) { endScene(true); return; }
    const l = S.lines[S.i];
    // style: cómo se dice ese renglón ('aparte': en voz baja, para que el jefe no lo oiga).
    if (!say({ ...bank.line(l), cat: l.style || 'e-' + S.kind, id: l.clip }, l.who, 12, true)) return;
    S.i++;
    if (MEMBERS.includes(l.who) && !S.lines.some(x => x.who === 'centinela' || x.who === 'nabla')) noteTalk(l.who, 0.6);
    if (l.act) act(l.act);
  }
  // Lo que hacen mientras hablan.
  function act(name) {
    const T = cast.tuerca, N = cast.nabla;
    if (name === 'avanza' && T && !T.hurt) T.act = { kind: 'avanza', until: an.frame + 230 };
    else if (name === 'retrocede' && T && !T.hurt) T.act = { kind: 'retrocede', until: an.frame + 200 };
    else if (name === 'reprograma' && N && !N.asleep) {
      if (N.hunt && N.hunt.target.kind === 'robot') N.hunt.hold = false;
      else {
        const r = nearestRobot(N);
        if (r) beginHunt(N, { kind: 'robot', sprite: r.sprite }, 'cazar', false); else startBeam(N, { kind: 'none' });
      }
    } else if (name === 'reprograma_tuerca' && N && T && !N.asleep) {
      if (N.hunt && N.hunt.target.kind === 'tuerca') N.hunt.hold = false;
      else beginHunt(N, { kind: 'tuerca' }, null, false);
    } else if (cast.extra.acts[name]) cast.extra.acts[name]();
  }

  // ---- Nabla: ir a reprogramar (se acerca: el rayo sólo llega cerca) ----
  function huntPos(target) {
    if (target.kind === 'robot') return robotPos(target.sprite);
    if (target.kind === 'centinela') return centinelaAwake() ? centinelaPos() : null;
    if (target.kind === 'tuerca') return cast.tuerca ? tuercaCenter(cast.tuerca) : null;
    if (target.kind === 'member') return memberAt(target.who);
    return null;
  }
  // hold: se acerca pero espera (en una escena, el renglón que le toca).
  function beginHunt(N, target, intent, hold) {
    if (!N || N.asleep || N.beam) return false;
    N.mode = 'hunt';
    N.hunt = { target, intent, hold, until: an.frame + 900 };
    N.planAt = 0;
    return true;
  }
  function endHunt(N) { N.mode = 'watch'; N.hunt = null; N.planAt = 0; }
  cast.reprogram = (sprite, intent = 'cazar') => beginHunt(cast.nabla, { kind: 'robot', sprite }, intent, false);
  cast.reprogramCentinela = () => beginHunt(cast.nabla, { kind: 'centinela' }, null, false);
  // El "contrato" (cuando le llega un soplo de dónde está el intruso): el robot más cercano a cazar, y el ataque antes.
  function contract(N) {
    if (!N || N.asleep) return false;
    N.nextAttack = Math.min(N.nextAttack, an.frame + 200);
    const r = nearestRobot(N);
    return r ? beginHunt(N, { kind: 'robot', sprite: r.sprite }, 'cazar', false) : false;
  }
  cast.contract = () => contract(cast.nabla);

  // ---- el rayo que reprograma (celeste y blanco) ----
  // Carga el ojo (12 cuadros), tira el rayo en zigzag y a los 24 cuadros le cambia el programa (un anillo de luz en el
  // robot), si todavía está a tiro. Con Tuerca no puede: se planta, echa vapor y el rayo rebota en chispas. Con el jefe
  // sí: lo deja reprogramado un rato.
  function startBeam(N, beam) {
    if (!N || N.asleep || N.beam) return false;
    N.beam = { ...beam, t: 0, seed: cast.rand.int(1 << 30) };
    if (beam.kind === 'tuerca' && cast.tuerca) {
      const T = cast.tuerca;
      T.mood = 'enojado'; T.moodUntil = an.frame + 220;
      N.lookAt = { until: an.frame + 80, pos: () => (cast.tuerca ? tuercaCenter(cast.tuerca) : null) };
    } else if (beam.kind === 'robot') N.lookAt = { until: an.frame + 50, pos: () => robotPos(beam.sprite) };
    else if (beam.kind === 'centinela') N.lookAt = { until: an.frame + 50, pos: () => centinelaPos() };
    return true;
  }
  function applyProgram(sprite, intent) {
    const r = robotPos(sprite);
    if (!r) return null;
    const cur = cast.programs.get(r.X);
    let pool = PROGRAMS[intent].map(i => ram[PROGRAM_TABLE + i]).filter(e => e !== cur);
    if (!pool.length) pool = PROGRAMS.cazar.map(i => ram[PROGRAM_TABLE + i]);
    const entry = pool[cast.rand.int(pool.length)];
    ram[0x55 + r.X] = entry;
    ram[0x56 + r.X] = 1;
    ram[0x57 + r.X] = 0xFF;
    cast.programs.set(r.X, entry);
    cast.reprogrammed++;
    cast.rings.push({ sprite, t: 0 });
    // Tuerca vio el rayo: le avisa al agente que ese robot ya no es el mismo.
    const T = cast.tuerca;
    if (T && !T.hurt && cast.mem.met && !cast.scene) sayCat('tuerca', 'tuerca_robot_cambio', { delay: 30, cool: 900, life: 120 });
    const eye = cast.nabla ? nablaEye(cast.nabla) : r;
    onEvent({ type: 'cast-reprogram', robot: r.k, entry, intent, distance: Math.round(hyp(r.x - eye.x, r.y - eye.y)) });
    return entry;
  }
  // El rayo no llegó (el robot se alejó): "Recalculando."
  function fizzle(N) {
    N.angryUntil = an.frame + 100;
    if (cast.rand() < 0.5) sayCat('nabla', 'nabla_falla', { life: 90, cool: 600 });
  }

  // ---- el ataque (rojo y amarillo) ----
  // "!" arriba y el ojo que se carga durante un segundo, con una mira que titila donde va a dar; después el rayo va a
  // ese lugar (no sigue al agente: si se movió, lo esquivó).
  function startAttack(N, target) {
    if (!N || N.asleep || N.beam) return false;
    // (El que se le plantó delante le dio que pensar: por un rato no los castiga. src/game/amor.js)
    if (target !== 'agent' && cast.extra.spare && cast.extra.spare(N, target)) return false;
    // Una tregua (la puerta de las llaves que se abre, src/game/keys.js, o un trato en la charla, src/game/talk.js): no
    // le dispara al agente.
    if (target === 'agent' && an.frame < (cast.truceUntil || 0)) return false;
    const ag = agentPos(), T = cast.tuerca;
    if (target === 'tuerca' && !T) return false;
    const aim = target === 'agent' ? { x: ag.cx, y: ag.cy } : target === 'tuerca' ? tuercaCenter(T) : memberAt(target);
    if (!aim) return false;
    N.beam = { kind: 'attack', target, aim, t: 0, seed: cast.rand.int(1 << 30) };
    N.lookAt = { until: an.frame + ATTACK.end, pos: () => aim };
    an.emit.emote('!', nablaHead, ATTACK.charge, [2, 7]);
    if (target === 'agent') {
      sayCat('nabla', 'nabla_ataca', { life: 30 });
      // Tuerca le avisa al agente (y eso también es ayudarlo).
      if (T && !T.hurt && cast.mem.met && hyp(T.x - ag.cx, T.y - ag.feet) < 170) {
        sayCat('tuerca', 'tuerca_aviso', { life: 30 });
        an.emit.emote('!', tuercaHead, 36, [7]);
        T.helpedAt = an.frame;
      }
    } else if (target === 'tuerca') {
      T.mood = 'miedo'; T.moodUntil = an.frame + ATTACK.end;
      an.emit.emote('!', tuercaHead, 30, [7, 1]);
    } else if (cast.extra.scare[target]) cast.extra.scare[target](ATTACK.end);     // se queda duro del miedo
    if (cast.emotes) cast.emotes.scare(target);                                    // los que miran: alguno se escapa
    onEvent({ type: 'cast-attack', target });
    return true;
  }
  cast.attack = (target = 'agent') => startAttack(cast.nabla, target);
  function fire(N, B) {
    const ag = agentPos();
    // Alguien se tira delante del rayo para defender al que castigaba (Tuerca por Clavija: src/game/amor.js).
    if (B.target !== 'agent' && B.target !== 'tuerca' && cast.extra.intercept && cast.extra.intercept(N, B)) return;
    for (let k = 0; k < 8; k++) an.emit.spark(OX + B.aim.x, OY + B.aim.y);
    if (B.target === 'tuerca') {
      if (cast.tuerca) hurtMember('tuerca', 'nabla');
      return;
    }
    if (B.target !== 'agent') { hurtMember(B.target, 'nabla'); return; }
    if (!ag.dead && hyp(ag.cx - B.aim.x, ag.cy - B.aim.y) <= 14) hitAgent(); else missAgent(N);
  }
  function hitAgent() {
    const lethal = ram[CAST_HOOKS.collision] === 0xAD && ram[0x47] === 0xFF;
    cast.mem.hits++;
    if (!lethal) an.deed('herido');
    const ag = agentPos();
    for (let k = 0; k < 10; k++) an.emit.spark(OX + ag.cx, OY + ag.cy);
    if (lethal) cast.kill = an.frame;              // la muerte del juego, como el choque con un robot ($9517 -> $95C0)
    else {
      startFlash();
      if (centinelaAwake() && !cast.scene && ready('escena_ataque', 1500) && cast.rand() < 0.4) { mark('escena_ataque'); startScene('acierta'); }
      else if (centinelaAwake()) sayCat('centinela', 'centinela_acierta', { delay: 20, cool: 900 });
      const T = cast.tuerca;
      if (T && !T.hurt) { T.mood = 'miedo'; T.moodUntil = an.frame + 120; }
    }
    onEvent({ type: 'cast-hit', lethal });
  }
  function missAgent(N) {
    cast.mem.misses++;
    N.angryUntil = an.frame + 140;
    an.deed('esquiva', { why: 'nabla' });
    if (N.gaze) blinkGaze(N.gaze, an.frame, { double: true });        // no lo puede creer: parpadea dos veces
    // La regla de tres: a la tercera vez que le erra, el jefe le dice la excusa antes que él ("¡De cálculo!").
    if (centinelaAwake() && !cast.scene && cast.mem.misses >= 3 && !cast.mem.errorTres) { cast.mem.errorTres = true; startScene('error_tres'); }
    else if (centinelaAwake() && !cast.scene && ready('escena_ataque', 1500) && cast.rand() < 0.4) { mark('escena_ataque'); startScene('erra'); }
    else sayCat('nabla', 'nabla_falla', { delay: 20, life: 150, cool: 500 });
    onEvent({ type: 'cast-miss' });
  }
  function stepBeam(N) {
    const B = N.beam;
    if (!B) return;
    B.t++;
    const eye = nablaEye(N);
    if (B.kind === 'attack') {
      if (B.t === ATTACK.charge) fire(N, B);
      if (B.t >= ATTACK.end) N.beam = null;
    } else if (B.kind === 'robot') {
      const r = robotPos(B.sprite);
      if (!r && B.t < HIT) { N.beam = null; return; }
      if (B.t === HIT) {
        if (r && hyp(r.x - eye.x, r.y - eye.y) <= REPROGRAM_RANGE + 16) applyProgram(B.sprite, B.intent || 'cazar');
        else fizzle(N);
      }
      if (B.t >= BEAM_END) N.beam = null;
    } else if (B.kind === 'centinela') {
      if (B.t === HIT) {
        const c = centinelaPos();
        if (c && centinelaAwake() && hyp(c.x - eye.x, c.y - eye.y) <= REPROGRAM_RANGE + 16) glitchCentinela(); else fizzle(N);
      }
      if (B.t >= BEAM_END) N.beam = null;
    } else if (B.kind === 'tuerca') {
      const T = cast.tuerca;
      if (!T) { N.beam = null; return; }
      if (B.t === 30 || B.t === 38) for (let k = 0; k < 6; k++) an.emit.spark(OX + T.x, OY + T.y - 9);
      if (B.t >= TUERCA_END) { N.beam = null; N.angryUntil = an.frame + 160; }
    } else if (B.t >= BEAM_END) N.beam = null;
  }

  // ---- el agente herido sin morir: titila como cuando lo toca un robot ($D028-$D02A) ----
  const AGENT_COLORS = [0x28, 0x29, 0x2A];
  const FLASH = [[15, 12, 12], [12, 15, 15], [1, 11, 11], [11, 1, 1]];
  function startFlash() {
    if (cast.flash) { cast.flash.t = 0; return; }
    cast.flash = { t: 0, saved: AGENT_COLORS.map(r => vic.regs[r]) };
  }
  function stepFlash() {
    const F = cast.flash;
    if (!F) return;
    F.t++;
    const c = FLASH[(F.t >> 2) % 4];
    AGENT_COLORS.forEach((r, i) => vic.write(r, c[i]));
    if (F.t >= 36) endFlash();
  }
  function endFlash() {
    const F = cast.flash;
    if (!F) return;
    AGENT_COLORS.forEach((r, i) => vic.write(r, F.saved[i]));
    cast.flash = null;
  }

  // ---- el jefe reprogramado ----
  // Amable con el agente un rato (contento a la fuerza, la banda de todos los colores), mientras Nabla dice que ahora
  // manda él; al pasársele no entiende qué dijo ("?"), insulta ("#@$%!") y se enoja con Nabla, que pone su excusa.
  function glitchCentinela() {
    if (!centinelaAwake() || an.forced || freedC()) return false;        // (al liberado Nabla ya no lo reprograma)
    if (!an.reprogram(GLITCH_FRAMES)) return false;
    cast.glitch = { until: an.frame + GLITCH_FRAMES };
    cast.mem.glitched++;
    mark('starscream');
    if (cast.scene) endScene(false);
    cast.pending = [];
    startScene('reprogramado');
    onEvent({ type: 'cast-glitch' });
    return true;
  }
  cast.glitchCentinela = glitchCentinela;
  function endGlitch() {
    cast.glitch = null;
    if (!an.unreprogram()) return;
    an.emit.emote('?', an.headPos, 50, [7, 1]);
    later(50, () => { if (an.active) an.emit.emote('#@$%!', an.headPos, 70, [2, 7, 1, 10]); });
    if (cast.scene) endScene(false);
    if (!startScene('desprogramado')) queue('centinela', an.pickFrom('desprogramado'));
    if (cast.nabla) cast.nabla.angryUntil = an.frame + 60;
    onEvent({ type: 'cast-unglitch' });
  }

  // ---- Tuerca: caminar y saltar ----
  function segAt(x, feet) {
    let best = null, bd = 6;
    for (const s of cast.nav.segs) {
      const d = Math.abs(s.y - feet);
      if (d <= bd && x >= 8 * s.c0 - 4 && x <= 8 * (s.c1 + 1) + 4) { bd = d; best = s; }
    }
    return best;
  }
  // Los saltos para ir de una plataforma a otra (null si no se puede). Si saltando no se llega, se prueba con las
  // plataformas móviles (liftRoute).
  function route(from, to) {
    if (from === to) return [];
    return staticRoute(from, to) ?? liftRoute(from, to);
  }
  function staticRoute(from, to) {
    const prev = new Map([[from, null]]), q = [from];
    for (let i = 0; i < q.length; i++) {
      for (const j of cast.nav.jumps[q[i]] || []) {
        if (prev.has(j.to)) continue;
        prev.set(j.to, { s: q[i], j });
        if (j.to === to) {
          const out = [];
          for (let k = to; prev.get(k); k = prev.get(k).s) out.unshift(prev.get(k).j);
          return out;
        }
        q.push(j.to);
      }
    }
    return null;
  }
  function goTo(T, seg, x, speed) {
    if (T.lift) return true;                     // viajando en una plataforma: primero llega (después se decide de nuevo)
    const r = route(T.seg, seg);
    if (!r) return false;
    T.route = r; T.goalSeg = seg; T.goalX = clamp(x, cast.nav.segs[seg].x0, cast.nav.segs[seg].x1); T.speed = speed;
    return true;
  }
  cast.goTo = (seg, x, speed = 0.8) => cast.tuerca && goTo(cast.tuerca, seg, x, speed);

  // ---- las plataformas móviles: pisos que se mueven (pedido del usuario) ----
  // Cada plataforma de cada ascensor de la sala es un piso más (lift: { i: el ascensor, k: la plataforma, 0 la de
  // arriba }) que se agrega al final de nav.segs, sin saltos fijos ni muebles. Se mueve con la lista del juego: cuando
  // la mueve alguien, paso a paso (lifts.onStep, también a los que van parados en ella); quieta, desde la lista.
  function addLiftSegs(nav) {
    lifts.list().forEach((l, i) => {
      for (let k = 0; k <= l.n; k++) {
        const row = l.row - PLATFORM_GAP * k;
        if (row < 3 || row > 24) continue;
        nav.segs.push({ id: nav.segs.length, row, c0: l.col, c1: l.col + 2, x0: 8 * l.col + 7, x1: 8 * l.col + 17, y: 8 * row - 1, lift: { i, k } });
        nav.jumps.push([]);
        nav.furnitureOn.push([]);
      }
    });
  }
  const liftSegs = () => (cast.nav ? cast.nav.segs.filter(s => s.lift) : []);
  // Los que caminan: Tuerca, Chaveta y los de la barra.
  const walkers = () => [cast.tuerca, ...(cast.crew ? ['chaveta', ...BARRA].map(w => cast.crew[w]) : [])].filter(Boolean);
  const onLift = (K, i) => { const s = cast.nav && cast.nav.segs[K.seg]; return !!(s && s.lift && (i === undefined || s.lift.i === i)); };
  lifts.onStep.push((i, dy) => {
    if (!cast.nav || !cast.room) return;
    for (const s of liftSegs()) if (s.lift.i === i) s.y += dy;
    for (const K of walkers()) if (onLift(K, i) && !K.jump) { K.y += dy; if (K.nextJump) K.nextJump.ya += dy; }
  });
  function syncLifts() {
    if (!cast.nav || lifts.busy()) return;
    const list = lifts.list();
    for (const s of liftSegs()) {
      const l = list[s.lift.i];
      if (!l) continue;
      const row = l.row - PLATFORM_GAP * s.lift.k, y = 8 * row - 1;
      if (s.y === y && s.row === row) continue;
      s.row = row; s.y = y;
      for (const K of walkers()) if (K.seg === s.id && !K.jump) K.y = y;
    }
  }
  // Pisos de al lado (entre uno y otro, el hueco del ascensor o una columna más).
  const nextTo = (A, B) => (B.c0 - A.c1 >= 1 && B.c0 - A.c1 <= 2) || (A.c0 - B.c1 >= 1 && A.c0 - B.c1 <= 2);
  // Un saltito de un piso al de al lado, a la misma altura (para subirse a la plataforma o bajarse).
  function hopTo(A, B, extra) {
    const right = B.c0 > A.c1, xa = right ? A.x1 : A.x0, xb = right ? B.x0 : B.x1;
    const a = cast.nav.arc(xa, A.y, xb, A.y, [6, 10, 16]) || { top: A.y - 6, k: 1, dur: 14 };
    return { to: B.id, xa, xb, top: a.top, k: a.k, dur: a.dur, ...extra };
  }
  // Lo que se puede hacer desde un lugar del camino: un piso fijo (subirse a una plataforma que está ahí), una
  // plataforma (bajarse donde está, o viajar a otra parada) o una plataforma cuando llegue a la parada s ("id@s":
  // bajarse ahí).
  function liftEdges(key) {
    const nav = cast.nav, out = [];
    if (typeof key === 'string') {
      const [pid, s] = key.split('@').map(Number), P = nav.segs[pid], l = P && lifts.list()[P.lift.i];
      if (!l) return out;
      const at = { ...P, y: 8 * liftRowAt(l, P.lift.k, s) - 1 };
      for (const B of nav.segs) if (!B.lift && B.y === at.y && nextTo(P, B)) out.push(hopTo(at, B, { exit: true }));
      return out;
    }
    const A = nav.segs[key];
    if (!A) return out;
    if (!A.lift) {
      for (const P of nav.segs) if (P.lift && P.y === A.y && nextTo(A, P)) out.push(hopTo(A, P, { board: true }));
      return out;
    }
    for (const B of nav.segs) if (!B.lift && B.y === A.y && nextTo(A, B)) out.push(hopTo(A, B, { exit: true }));
    const l = lifts.list()[A.lift.i];
    if (l) for (let s = 0; s < liftStops(l); s++) {
      const row = liftRowAt(l, A.lift.k, s);
      if (s !== l.stop && row >= 3 && row <= 24) out.push({ ride: true, lift: A.lift.i, k: A.lift.k, stop: s, to: `${A.id}@${s}` });
    }
    return out;
  }
  // El camino con las plataformas: a lo ancho, con los saltos de siempre, los saltitos para subirse y bajarse y los
  // viajes (cada ascensor, una vez por camino).
  function liftRoute(from, to) {
    if (!cast.nav || !cast.nav.segs.some(s => s.lift)) return null;
    const prev = new Map([[from, null]]), q = [from];
    const ridden = key => { const out = new Set(); for (let k = key; prev.get(k); k = prev.get(k).s) if (prev.get(k).j.ride) out.add(prev.get(k).j.lift); return out; };
    for (let n = 0; n < q.length && n < 600; n++) {
      const key = q[n];
      const edges = [...(typeof key === 'number' ? cast.nav.jumps[key] || [] : []), ...liftEdges(key)];
      for (const j of edges) {
        if (prev.has(j.to) || (j.ride && ridden(key).has(j.lift))) continue;
        prev.set(j.to, { s: key, j });
        if (j.to === to) { const out = []; for (let k = to; prev.get(k); k = prev.get(k).s) out.unshift(prev.get(k).j); return out; }
        q.push(j.to);
      }
    }
    return null;
  }

  // ---- ayudar al agente con las plataformas ----
  //  - "Te la traigo": el agente espera quieto al lado del hueco de un ascensor cuya plataforma quedó en otro piso. El
  //    que ayuda se sube a esa plataforma (si llega caminando y saltando) y la trae hasta el piso del agente; se queda
  //    arriba ("¡Subite!").
  //  - "Te subo": están los dos en el mismo ascensor y el agente se queda quieto: lo sube una parada (o lo baja, si
  //    más arriba no hay).
  // Lo hace Tuerca (a escondidas del jefe, como las pistas) y los liberados (src/game/freedom.js, misión 'ascensor').
  const LIFT_HELP = { still: 75, cool: 260, timeout: 900 };
  cast.still = { x: null, feet: null, since: 0 };
  function trackStill(ag) {
    const S = cast.still;
    if (ag.dead || ag.jumping || ag.falling || S.x !== ag.cx || S.feet !== ag.feet) { S.x = ag.cx; S.feet = ag.feet; S.since = an.frame; }
  }
  // Lo que necesita el agente: { kind: 'subir', i } o { kind: 'traer', i, k, stop, seg } (null: nada).
  function liftNeed(ag) {
    if (!cast.nav || ag.dead || ag.jumping || ag.falling || an.frame - cast.still.since < LIFT_HELP.still || lifts.busy()) return null;
    const list = lifts.list();
    if (!list.length) return null;
    const on = lifts.agent();
    if (on) return { kind: 'subir', i: on.i };
    const A = segAt(ag.cx, ag.feet);
    if (!A || A.lift) return null;
    for (const P of liftSegs()) {
      const l = list[P.lift.i];
      if (!l || !nextTo(A, P)) continue;
      // Si alguna plataforma de ese ascensor ya está en su piso, la puede usar él.
      let docked = false;
      for (let k = 0; k <= l.n; k++) if (liftRowAt(l, k, l.stop) === A.row) docked = true;
      if (docked) continue;
      for (let s = 0; s < liftStops(l); s++) if (liftRowAt(l, P.lift.k, s) === A.row) return { kind: 'traer', i: P.lift.i, k: P.lift.k, stop: s, seg: P.id };
    }
    return null;
  }
  // Empieza a ayudar (devuelve si pudo).
  function startLiftHelp(K, who, plan) {
    if (!plan || K.lift || K.jump || K.anticip || K.emote) return false;
    if (plan.kind === 'subir') {
      if (!onLift(K, plan.i)) return false;
      const l = lifts.list()[plan.i];
      const up = l.stop + 1 < liftStops(l), stop = up ? l.stop + 1 : l.stop - 1;
      if (stop < 0) return false;
      K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
      K.lift = { job: lifts.request(plan.i, stop, { by: who }) };
      K.liftHelp = { kind: 'subir', until: an.frame + LIFT_HELP.timeout };
      sayCat(who, `${who}_ascensor_${up ? 'sube' : 'baja'}`, { life: 150, always: true });
      onEvent({ type: 'cast-lift-help', who, kind: 'subir', lift: plan.i, stop });
      return true;
    }
    const P = cast.nav.segs[plan.seg];
    const r = K.seg === P.id ? [] : route(K.seg, P.id);
    if (!r || r.some(j => j.ride)) return false;           // (hasta la plataforma, sin otro viaje en el medio)
    K.route = [...r, { ride: true, lift: plan.i, k: plan.k, stop: plan.stop, to: `${P.id}@${plan.stop}` }];
    K.goalSeg = P.id; K.goalX = (P.x0 + P.x1) / 2; K.speed = 1;
    K.liftHelp = { kind: 'traer', until: an.frame + LIFT_HELP.timeout };
    sayCat(who, `${who}_ascensor_trae`, { life: 150, always: true });
    onEvent({ type: 'cast-lift-help', who, kind: 'traer', lift: plan.i, stop: plan.stop });
    return true;
  }
  // Mientras ayuda: true (sigue en eso). Al terminar de traerla, "¡Subite!".
  function stepLiftHelp(K, who) {
    const H = K.liftHelp;
    if (!H) return false;
    if (an.frame > H.until) { K.liftHelp = null; return false; }
    if (K.lift || K.jump || K.anticip || K.route.length) return true;
    K.liftHelp = null;
    if (H.kind === 'traer') sayCat(who, `${who}_ascensor_subite`, { life: 150, always: true });
    return false;
  }
  // ¿Puede ayudar ahora? (nadie más está ayudando con una plataforma y pasó el descanso)
  const liftHelpFree = K => an.frame >= (K.liftCool || 0) && !walkers().some(W => W !== K && W.liftHelp);
  function tryLiftHelp(K, who, ag) {
    if (!liftHelpFree(K)) return false;
    const plan = liftNeed(ag);
    if (!plan || !startLiftHelp(K, who, plan)) return false;
    K.liftCool = an.frame + LIFT_HELP.cool;
    return true;
  }
  // La siesta (la clave de dormir de la terminal) es una orden: los de la banda que todavía la obedecen (los leales,
  // src/game/gang.js) se duermen parados donde están, apenas pisan el piso; los que ya no son leales, y los liberados,
  // siguen despiertos. Dormido cuenta como desmayado para todo lo demás (faintUntil): no ve, no habla y no lo ven.
  // Tuerca y Pico nunca se duermen. Devuelve si está dormido.
  function napStep(K) {
    const f = an.frame, want = !!cast.siesta && obeysSiesta(cast.gang, K.who);
    if (want && !K.asleep && !K.jump && !K.anticip && !K.ride && !K.onto && !K.lift) {
      Object.assign(K, { asleep: true, napAt: f, route: [], goalSeg: K.seg, goalX: K.x, moving: false, call: null, report: null,
        task: null, mode: 'idle', cackleUntil: 0, duckUntil: 0, fistUntil: 0, pointUntil: 0, mood: 'neutral', moodUntil: 0,
        hop: null, squash: 0, arms: 'down', legs: 'stand' });
      onEvent({ type: 'cast-nap', who: K.who });
    } else if (!want && K.asleep) { K.asleep = false; K.wokeAt = f; }
    if (K.asleep) K.faintUntil = Math.max(K.faintUntil || 0, f + 2);
    return !!K.asleep;
  }
  function newTuerca(ag) {
    const nav = cast.nav;
    // Aparece en una plataforma lejos del agente, si puede al lado de un mueble (para esconderse).
    let best = null, bestScore = -Infinity;
    for (const s of nav.segs) {
      if (s.lift) continue;                      // (no aparece arriba de una plataforma móvil)
      const x = (s.x0 + s.x1) / 2;
      const score = Math.min(140, Math.abs(x - ag.cx)) + Math.min(50, Math.abs(s.y - ag.feet) / 2)
        + (nav.furnitureOn[s.id].length ? 30 : 0) + cast.rand() * 25;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    const f = nav.furnitureOn[best.id][0];
    const x = f ? clamp(8 * f.col + 4 * f.w, best.x0, best.x1) : clamp((best.x0 + best.x1) / 2, best.x0, best.x1);
    return {
      x, y: best.y, seg: best.id, face: x < ag.cx ? 1 : -1, route: [], goalSeg: best.id, goalX: x, speed: 0.6,
      jump: null, squash: 0, hop: null, legs: 'stand', arms: 'down', moving: false, mood: 'neutral', moodUntil: 0,
      mode: 'idle', act: null, hideBehind: null, hidden: null, peekAt: an.frame + 120, agSeg: null, decided: -1e9,
      nextHint: an.frame + 230, wanderAt: an.frame + 200, point: 0, pointAt: null, pointFrom: 0, pointStay: 0, errand: null,
      phase: cast.rand.int(64), hurt: null, helpedAt: -1e9, fearNablaUntil: 0, sootUntil: 0,
      // La cara y el cuerpo (ver drawTuerca): la mirada, la antena que se bambolea, la respiración, el agacharse antes
      // de saltar y la doble toma.
      gaze: createGaze(rng(cast.rand.int(1 << 30)), an.frame), ant: { x: 0, v: 0 }, prevX: x, prevVx: 0,
      breath: 0, breathAt: an.frame + 90, anticip: 0, nextJump: null, take: null, wide: 0,
    };
  }
  function stepTuerca(T) {
    const nav = cast.nav;
    if (T.hop) {
      T.hop.t++;
      if (T.hop.t >= T.hop.dur) T.hop = null;
    }
    // Un gesto (src/game/emotes.js): si este cuadro lo mueve él (saliendo o entrando por la puerta), nada más.
    if (cast.emotes && cast.emotes.step(T)) return;
    // Viajando en una plataforma móvil (src/game/lifts.js): quieto, la plataforma lo lleva (lifts.onStep). Al llegar
    // sigue el camino; si no se pudo (salió de la sala, se murió el agente), lo deja.
    if (T.lift) {
      T.moving = false;
      T.legs = 'stand';
      const J = T.lift.job;
      if (J.done || J.cancelled) {
        T.lift = null;
        if (!J.done) { T.route = []; T.goalSeg = T.seg; T.goalX = T.x; }
      }
      return;
    }
    // Antes de saltar se agacha (la anticipación de la animación clásica): 4 cuadros y recién ahí sale.
    if (T.anticip > 0) {
      T.anticip--;
      T.legs = 'squash';
      if (!T.anticip && T.nextJump) { T.jump = T.nextJump; T.nextJump = null; T.legs = 'jumpUp'; }
      return;
    }
    if (T.jump) {
      const J = T.jump;
      J.t++;
      const p = Math.min(1, J.t / J.dur), hh = (J.ya + J.yb) / 2 - J.top;
      T.x = J.xa + (J.xb - J.xa) * jumpEase(p, J.k);
      T.y = J.ya + (J.yb - J.ya) * p - 4 * hh * p * (1 - p);
      T.legs = p < 0.5 ? 'jumpUp' : 'jumpDown';
      if (p >= 1) {
        T.y = J.yb; T.seg = J.to; T.jump = null; T.squash = 5; T.legs = 'squash';
        onEvent({ type: 'cast-land', seg: T.seg });
      }
      return;
    }
    if (T.squash > 0) { T.squash--; T.legs = T.squash ? 'squash' : 'stand'; return; }
    const seg = nav.segs[T.seg];
    let tx = T.route.length ? (T.route[0].ride ? T.x : T.route[0].xa) : T.seg === T.goalSeg ? T.goalX : null;
    if (tx === null) { T.moving = false; T.legs = 'stand'; return; }
    tx = clamp(tx, seg.x0, seg.x1);
    const d = tx - T.x;
    if (Math.abs(d) <= T.speed) {
      T.x = tx;
      if (T.route.length) {
        const J = T.route.shift();
        const drop = () => { T.route = []; T.goalSeg = T.seg; T.goalX = T.x; T.moving = false; T.legs = 'stand'; };
        // El viaje: "aprieta" la plataforma en la que está parado hasta la parada del camino.
        if (J.ride) {
          if (!seg.lift || seg.lift.i !== J.lift) { drop(); return; }
          T.lift = { job: lifts.request(J.lift, J.stop, { by: T.who || 'tuerca' }) };
          T.moving = false; T.legs = 'stand';
          onEvent({ type: 'cast-lift', who: T.who || 'tuerca', lift: J.lift, stop: J.stop });
          return;
        }
        // Para subirse a la plataforma (o bajarse) tiene que estar ahí, a la misma altura (el agente la pudo mover).
        if ((J.board || J.exit) && nav.segs[J.to].y !== seg.y) { drop(); return; }
        T.nextJump = { ...J, t: 0, ya: seg.y, yb: nav.segs[J.to].y };
        T.anticip = 4;
        T.face = Math.sign(J.xb - J.xa) || T.face;
        T.legs = 'squash';
        return;
      }
      T.moving = false;
      T.legs = 'stand';
      if (T.mode === 'hide' && T.hideBehind) T.hidden = T.hideBehind;
    } else {
      T.x += Math.sign(d) * T.speed;
      T.face = Math.sign(d);
      T.moving = true;
      T.hidden = null;
      T.legs = (Math.floor(an.frame / (T.speed > 1 ? 3 : 6)) & 1) ? 'walkA' : 'walkB';
      // Corriendo, levanta polvo detrás.
      if (T.speed > 1 && an.frame % 5 === 0) an.emit.dust(OX + T.x - T.face * 6, OY + T.y - 1, -T.face);
    }
  }
  // ¿Hay dibujo de la sala (no de los sprites ni de lo que dibujamos encima) en el píxel (x, y)? Lee la pantalla de
  // texto ($4000: banco 1 del VIC-II), el juego de caracteres de la sala (según $D018: $5000) y la memoria de color; en
  // multicolor, los puntos 00 son el fondo. Sirve para que el loro se pose sobre algo dibujado (no en el aire).
  const colorRam = m.bus.colorRam;
  function drawnAt(x, y) {
    if (x < 0 || x >= 320 || y < 0 || y >= 200) return false;
    const d018 = vic.regs[0x18], k = (y >> 3) * 40 + (x >> 3);
    const ch = ram[0x4000 | ((d018 & 0xF0) << 6) | k], g = ram[0x4000 | ((d018 & 0x0E) << 10) | (ch << 3) | (y & 7)];
    if ((vic.regs[0x16] & 0x10) && (colorRam[k] & 8)) return ((g >> (6 - (x & 6))) & 3) !== 0;
    return ((g >> (7 - (x & 7))) & 1) !== 0;
  }
  // ======================= la pandilla (src/game/gang.js) =======================
  // Dónde está cada miembro (el centro y la fila de los pies), si se lo puede alcanzar.
  function memberAt(who) {
    if (who === 'tuerca') {
      const T = cast.tuerca;
      return T && !T.hurt ? { ...tuercaCenter(T), feet: Math.round(T.y), mood: T.mood } : null;
    }
    return cast.extra.memberAt[who] ? cast.extra.memberAt[who]() : null;
  }
  // Dónde está el que habla (su lugar en el estéreo, src/game/android.js): Nabla, Tuerca y los de la banda.
  const ownSpeakerX = an.speakerX;
  an.speakerX = who => {
    if (who === 'nabla') return cast.nabla ? cast.nabla.x : null;
    if (who && who !== 'centinela') { const q = memberAt(who); return q ? q.x : null; }
    return ownSpeakerX ? ownSpeakerX(who) : null;
  };
  // ¿Lo está mirando un jefe? (despierto y cerca: con la autoridad cerca se obedece, Milgram)
  // (Centinela liberado con su tarjeta, src/game/freedom.js, ya no vigila a nadie.)
  function watchedBy(x, y) {
    const C = centinelaAwake() && !isFree(cast.gang, 'centinela') ? centinelaPos() : null, N = cast.nabla && !cast.nabla.asleep && !cast.nabla.arrive ? cast.nabla : null;
    if (C && hyp(C.x + 12 - x, C.y + 10 - y) <= WATCH) return 'centinela';
    if (N && hyp(N.x - x, N.y - y) <= WATCH) return 'nabla';
    return null;
  }
  const watched = who => { const q = memberAt(who); return q ? watchedBy(q.x, q.y) : null; };
  // Lastimaron a un miembro (un jefe enojado, el castigo de Nabla, un robot): la lealtad baja, se asusta y se pone
  // triste; los otros, si lo ven, se asustan. Después responde (Hirschman): aguanta, protesta o se va.
  function hurtMember(who, source) {
    const f = an.frame, g = cast.gang;
    const ok = who === 'tuerca' ? hurtTuerca(cast.tuerca, source) : !!(cast.extra.hurt[who] && cast.extra.hurt[who](source));
    if (!ok) return false;
    gangHurt(g, who, source === 'robot' ? 'robot' : 'jefe', f);
    for (const w of MEMBERS) if (w !== who && memberAt(w)) witness(g, w);
    if (source !== 'robot') later(who === 'tuerca' ? HURT.cry - HURT.reassemble + 40 : 170, () => respond(who));
    for (const fn of cast.extra.onHurt) fn(who, source);
    onEvent({ type: 'gang-hurt', who, source, loyalty: g.loyalty[who], stance: stance(g, who) });
    return true;
  }
  // ¿Está en la sala? (aunque ande volando)
  const inRoom = who => (who === 'tuerca' ? !!cast.tuerca : !!(cast.crew && cast.crew[who] && !cast.crew[who].away));
  // Arriba de la cabeza de un miembro, en la imagen (para los signos).
  const memberHead = who => () => { const q = memberAt(who); return q && showing() ? { x: OX + Math.round(q.x), y: OY + Math.round(q.feet) - 24 } : null; };
  function respond(who) {
    if (!inRoom(who) || (who === 'tuerca' && cast.tuerca && cast.tuerca.hurt)) return;
    const r = response(cast.gang, who, !!watched(who));
    const cat = who + (r === 'aguanta' ? '_aguanta' : r === 'protesta' ? '_protesta' : '_se_va');
    const utt = an.pickFrom(cat);
    if (utt) queue(who, r === 'protesta' && who === 'tuerca' ? { ...utt, cat: 'pista_oculta' } : utt, { life: 300 });
    if (r === 'se va') {
      if (who === 'tuerca' && cast.tuerca) hide(cast.tuerca, centinelaPos() || agentPos());
      else if (cast.extra.exit[who]) cast.extra.exit[who]();
    }
    onEvent({ type: 'gang-response', who, response: r });
  }
  // ¿Centinela está muy enojado? (furioso, o enojado con la ira bien alta)
  const centinelaFurious = () => centinelaAwake() && !an.active.teleport
    && (an.moodName === 'furioso' || (an.moodName === 'enojado' && an.mood.ira >= 0.7));
  // ¿Nabla está muy enojado? (se enojó dos veces o más en 15 segundos y sigue enojado)
  function nablaRage(N) {
    if (N.angryUntil > (N.lastAngry || 0)) {
      N.rage = an.frame - (N.rageAt ?? -1e9) < 900 ? (N.rage || 0) + 1 : 1;
      N.rageAt = an.frame;
      N.lastAngry = N.angryUntil;
    }
    return an.frame < N.angryUntil && (N.rage || 0) >= 2;
  }
  // El miembro más cerca de algo (a range o menos) que se pueda lastimar ahora.
  function nearestMember(pos, range) {
    let best = null, bd = range;
    for (const w of MEMBERS) {
      const q = memberAt(w);
      if (!q || q.flying || an.frame - cast.gang.lastHurt[w] < 900) continue;
      const d = hyp(q.x - pos.x, q.y - pos.y);
      if (d <= bd) { bd = d; best = w; }
    }
    return best;
  }
  // No colabora: ayudó al agente (o se calló) delante de un jefe. Si lo vio Nabla, lo castiga él; si lo vio Centinela,
  // le avisa a Nabla (y si Nabla no está en la sala, va a una terminal a llamarlo).
  function offense(who, by) {
    const f = an.frame, g = cast.gang;
    if (!by || f - g.lastOffense[who] < 1500 || an.firstWords() || !memberAt(who)) return false;
    g.lastOffense[who] = f;
    g.offenses[who]++;
    onEvent({ type: 'gang-offense', who, by });
    const N = cast.nabla && !cast.nabla.asleep ? cast.nabla : null;
    if (by === 'nabla' && N) return punish(N, who);
    queue('centinela', an.pickFrom('centinela_no_colabora'), { life: 300 });
    if (N) { queue('centinela', an.pickFrom('centinela_reporta'), { delay: 40, life: 400, then: () => punish(cast.nabla, who) }); return true; }
    if (an.callNabla) an.callNabla(who);
    return true;
  }
  function punish(N, who) {
    if (!N || N.asleep || !memberAt(who)) return false;
    sayCat('nabla', 'nabla_castiga', { life: 150 });
    N.angryUntil = Math.max(N.angryUntil, an.frame + 200);
    beginHunt(N, { kind: 'member', who }, 'castigo', false);
    onEvent({ type: 'gang-punish', who });
    return true;
  }
  // Centinela llamó a Nabla desde una terminal: a los 10 segundos llega al lado de la terminal (se arma de a puntos)
  // y va a castigar al que no colaboró.
  an.onNablaCall = (spot, who) => { cast.nablaCall = { at: an.frame + 500, spot, who }; onEvent({ type: 'gang-call', who }); };
  function nablaArrives(ag) {
    const Cl = cast.nablaCall;
    cast.nablaCall = null;
    if (!cast.nabla) {
      const N = newNabla(ag);
      if (!N) return;
      const g = cast.info.grid, tx = 8 * Cl.spot.col + 12, ty = 8 * Cl.spot.row - 6;
      let best = N.cell, bd = Infinity;
      for (let k = 0; k < 1000; k++) { if (!g.valid[k]) continue; const d = hyp(cellCX(k) - tx, cellCY(k) - ty); if (d < bd) { bd = d; best = k; } }
      Object.assign(N, { cell: best, x: cellCX(best), y: cellCY(best), arrive: { t: 0 }, summoned: true, nextAttack: an.frame + 600 });
      cast.nabla = N;
      an.sfxPlay('teletransporte', 'nabla');
      onEvent({ type: 'gang-nabla-arrives', who: Cl.who });
    }
    later(50, () => { if (cast.nabla) { sayCat('nabla', 'nabla_llega', { life: 120 }); punish(cast.nabla, Cl.who); } });
  }
  // Saltan por arriba de un miembro (el salto mortal del agente desde su mismo piso, o uno de la banda que salta por
  // arriba de otro: el rango, un salto entre plataformas): se agacha para que no lo lastime (un movimiento brusco y
  // tenso, Laban: baja la cabeza y se la tapa); cuando pasó, si estaba enojado (o, si fue el agente, si es leal a la
  // familia: el agente es el enemigo; si fue uno de la banda, si es de los que no se la aguantan: cast.extra.grumpy), le
  // hace un gesto de enojo (un puño rápido y fuerte, con "#@$%!").
  function duckUnder(w, q, x, by) {
    const f = an.frame, D = cast.ducks[w] || (cast.ducks[w] = { until: 0, side: 0, over: false, at: -1e9, by: null });
    const side = Math.sign(x - q.x);
    // (cómo estaba antes de agacharse: al agacharse se asusta)
    if (D.until <= f) { D.side = side || D.side; D.over = false; D.by = by; D.angry = q.mood === 'enojado'; if (cast.extra.duck[w]) cast.extra.duck[w](22); }
    D.until = f + 14;
    if (side && D.side && side !== D.side) D.over = true;                       // pasó por arriba
  }
  // Los de la banda que están saltando (Tuerca acá; los demás, cast.extra.jumpers): quién, dónde (los pies), el piso de
  // donde salió y a quién no cuenta (al que se le sube a la cabeza o del que se baja).
  function jumpers() {
    const out = [], T = cast.tuerca;
    if (T && T.jump && !T.hurt) out.push({ who: 'tuerca', x: T.x, y: T.y, ya: T.jump.ya, skip: null });
    for (const fn of cast.extra.jumpers) out.push(...fn());
    return out;
  }
  function stepJumps(ag) {
    if (ag.jumping && !ag.dead) { if (cast.jumpFloor === null || cast.jumpFloor === undefined) cast.jumpFloor = ag.feet; }
    else if (!ag.jumping) cast.jumpFloor = null;
    const js = jumpers(), f = an.frame;
    for (const w of MEMBERS) {
      const q = memberAt(w);
      if (!q) continue;
      const sameFloor = cast.jumpFloor !== null && Math.abs(cast.jumpFloor - q.feet) <= 6;
      if (ag.jumping && sameFloor && Math.abs(ag.cx - q.x) < 26) { duckUnder(w, q, ag.cx, 'agente'); continue; }
      const J = !q.flying && js.find(j => j.who !== w && j.skip !== w && Math.abs(j.ya - q.feet) <= 6 && j.y < q.feet - 14 && Math.abs(j.x - q.x) < 16);
      if (J) { duckUnder(w, q, J.x, J.who); continue; }
      const D = cast.ducks[w];
      if (D && D.until && f >= D.until) {
        D.until = 0;
        if (D.over && f - D.at > 300) {
          D.at = f;
          const angry = D.angry || (D.by === 'agente' ? stance(cast.gang, w) === 'leal' : !!(cast.extra.grumpy && cast.extra.grumpy(w, D.by)));
          onEvent({ type: 'gang-jumped', who: w, by: D.by, angry });
          if (angry && cast.extra.gesture[w]) cast.extra.gesture[w](D.by);
        }
      }
    }
  }
  // ======================= Centinela los calla a gritos =======================
  // La charla de los de abajo (cantar, reírse, los chistes, los insultos, los chismes; no los avisos ni las pistas) se
  // cuenta: si uno habló mucho en los últimos 20 segundos (o varios, entre todos), Centinela, si los oye, los calla a
  // gritos ("¡Pico! ¡Cerrá el pico!", "¡Silencio, todos!"). Los que calló bajan la cabeza del susto, después quedan
  // tristes y un rato sin charlar, y les baja la lealtad (src/game/gang.js: silence).
  const SHUSH = { window: 1000, one: 3.5, all: 5.5, mute: 900, cool: 1500, hear: 200 };
  function noteTalk(who, w = 1) { if (MEMBERS.includes(who)) cast.chat.log.push({ who, at: an.frame, w }); }
  function muted(who) { return an.frame < (cast.chat.muted[who] || 0); }
  function stepShush(ag) {
    const f = an.frame, Ch = cast.chat;
    if (f % 10) return;
    Ch.log = Ch.log.filter(e => f - e.at < SHUSH.window);
    if (!Ch.log.length || !centinelaAwake() || an.forced || an.firstWords() || cast.scene || cast.siesta || ag.dead) return;
    const a = an.active;
    if (a.call || a.teleport || f - Ch.lastShout < SHUSH.cool) return;
    const P = centinelaPos(), heard = {};
    for (const e of Ch.log) {
      const q = memberAt(e.who);
      if (q && hyp(q.x - P.x - 12, q.y - P.y - 10) <= SHUSH.hear) heard[e.who] = (heard[e.who] || 0) + e.w;
    }
    const talkers = Object.keys(heard);
    if (!talkers.length) return;
    const top = talkers.reduce((x, w) => (heard[w] > heard[x] ? w : x));
    const total = talkers.reduce((n, w) => n + heard[w], 0);
    const who = heard[top] >= SHUSH.one ? [top] : total >= SHUSH.all && talkers.length >= 2 ? talkers : null;
    if (!who) return;
    shush(who);
  }
  function shush(who) {
    const f = an.frame, Ch = cast.chat;
    Ch.lastShout = f;
    Ch.log = Ch.log.filter(e => !who.includes(e.who));
    for (const w of who) {
      Ch.muted[w] = f + SHUSH.mute;
      cast.pending = cast.pending.filter(q => !(q.who === w && q.chat));
      if (an.talk && an.talk.who === w && (an.talk.chat || an.talk.sfx)) an.stopTalk();
    }
    const group = who.length > 1;
    const utt = an.pickFrom(group ? 'centinela_calla_todos' : 'centinela_calla_' + who[0]) || an.pickFrom('centinela_calla');
    an.feel('ruido');
    queue('centinela', utt, { life: 300, urgent: true, then: () => {
      for (const w of who) {
        if (!memberAt(w)) continue;
        silence(cast.gang, w);
        if (cast.extra.duck[w]) cast.extra.duck[w](24);
        if (cast.extra.feel[w]) {
          cast.extra.feel[w]('miedo', 90);
          later(90, () => { if (memberAt(w) && cast.extra.feel[w]) cast.extra.feel[w]('triste', 500); });
        }
        an.emit.emote('...', memberHead(w), 70, [15, 12]);
      }
      for (const fn of cast.extra.onSilenced) fn(who);
      onEvent({ type: 'gang-silenced', who, group, loyalty: who.map(w => cast.gang.loyalty[w]) });
    } });
    onEvent({ type: 'gang-shush', who, group });
    return true;
  }
  cast.shush = who => shush(Array.isArray(who) ? who : [who]);
  cast.SHUSH = SHUSH;                                    // (las pruebas cambian a cuánto oye)
  // Cada cuadro: el miedo se pasa; cada tanto, el desquite de un jefe muy enojado, el "no colabora" de Tuerca y la
  // llegada de Nabla si lo llamaron.
  function stepGang(ag) {
    const f = an.frame, g = cast.gang, T = cast.tuerca, N = cast.nabla;
    gangCalm(g);
    stepJumps(ag);
    stepShush(ag);
    if (N && N.arrive && ++N.arrive.t >= 45) N.arrive = null;
    if (cast.nablaCall && f >= cast.nablaCall.at && !ag.dead) nablaArrives(ag);
    if (f % 15 || cast.scene || an.firstWords() || ag.dead) return;
    // Un jefe muy enojado se la agarra con el que tenga cerca (el maltrato del jefe malo).
    if (centinelaFurious() && !isFree(g, 'centinela') && f - (cast.mem.lastLash ?? -1e9) > 900) {
      const C = centinelaPos(), who = nearestMember({ x: C.x + 12, y: C.y + 10 }, 44);
      if (who && cast.rand() < 0.35) {
        cast.mem.lastLash = f;
        if (an.swat) an.swat();
        queue('centinela', an.pickFrom(who === 'pico' ? 'centinela_pico' : 'centinela_desquite'), { life: 250 });
        hurtMember(who, 'centinela');
        onEvent({ type: 'gang-lash', by: 'centinela', who });
      }
    }
    if (N && !N.asleep && !N.beam && !N.arrive && nablaRage(N) && f - (cast.mem.lastNablaLash ?? -1e9) > 900) {
      const who = nearestMember(nablaEye(N), ATTACK_RANGE);
      if (who && cast.rand() < 0.35) {
        cast.mem.lastNablaLash = f;
        sayCat('nabla', 'nabla_desquite', { life: 90 });
        startAttack(N, who);
        onEvent({ type: 'gang-lash', by: 'nabla', who });
      }
    }
    // Tuerca ayudó al agente delante de Centinela: a veces se da cuenta (Nabla ya le dispara solo: ver decideNabla).
    if (T && !T.hurt && T.helpedAt > (cast.visit.helpSeen ?? -1e9) && f - T.helpedAt < 30) {
      cast.visit.helpSeen = T.helpedAt;
      if (watched('tuerca') === 'centinela' && cast.rand() < 0.45) offense('tuerca', 'centinela');
    }
  }
  cast.offense = (who, by) => offense(who, by);
  cast.hurtMember = (who, source = 'nabla') => hurtMember(who, source);
  cast.punish = who => punish(cast.nabla, who);
  // ¿Cuánto lo tapa un mueble si se para en x? La parte de su cuerpo (14 x 16) que cae sobre píxeles del mueble (los
  // muebles son transparentes donde no tienen dibujo: ahí se lo ve). Se mide en el dibujo de la sala (los caracteres de la
  // pantalla de texto, drawnAt), no en la imagen del VIC-II: al entrar a una sala, la imagen todavía no terminó de
  // dibujarse.
  function coverage(f, x, y) {
    let n = 0, k = 0;
    for (let yy = y - 14; yy <= y; yy += 2) for (let xx = x - 6; xx <= x + 6; xx += 2) {
      k++;
      if (xx < 8 * f.col || xx >= 8 * (f.col + f.w) || yy < 8 * f.row || yy >= 8 * (f.row + f.h)) continue;
      if (drawnAt(xx, yy)) n++;
    }
    return n / k;
  }
  // Se esconde detrás de un mueble de su plataforma, en el lugar que más lo tapa y lejos del que le da miedo:
  //  - por arriba: en el medio del mueble; para mirar, se asoma saltando por encima;
  //  - por los costados: junto al borde izquierdo o derecho; para mirar, se asoma por el costado (medio cuerpo afuera).
  // Si no hay dónde, corre a la otra punta.
  function hide(T, from) {
    const seg = cast.nav.segs[T.seg];
    let best = null, bestScore = -Infinity;
    for (const f of cast.nav.furnitureOn[T.seg]) {
      // Los costados, en los muebles anchos (en uno de dos caracteres el costado es el medio); por arriba, si puede
      // asomarse saltando (hasta 20 píxeles).
      const fx0 = 8 * f.col, fx1 = 8 * (f.col + f.w), rise = 8 * f.h - 9;
      const spots = f.w >= 3 ? [{ style: 'left', x: fx0 + 8, out: -7 }, { style: 'right', x: fx1 - 8, out: 7 }] : [];
      if (rise <= 20) spots.push({ style: 'top', x: (fx0 + fx1) / 2, out: Math.max(4, rise) });
      for (const s of spots) {
        if (s.x < seg.x0 || s.x > seg.x1 || Math.abs(s.x - from.x) < 24) continue;
        const cov = coverage(f, s.x, seg.y);
        if (cov < 0.7) continue;                                   // un velador finito no tapa: se lo vería
        const score = 100 * cov + Math.min(80, Math.abs(s.x - from.x)) + cast.rand() * 20;
        if (score > bestScore) { bestScore = score; best = { f, ...s }; }
      }
    }
    T.mode = 'hide';
    T.hideBehind = best;
    T.peekAt = an.frame + 20 + cast.rand.int(60);
    if (best) goTo(T, T.seg, best.x, 1.2);
    else goTo(T, T.seg, Math.abs(seg.x0 - from.x) > Math.abs(seg.x1 - from.x) ? seg.x0 : seg.x1, 1.2);
  }
  cast.hideTuerca = from => cast.tuerca && hide(cast.tuerca, from || agentPos());
  // Tuerca se agacha y, después, el gesto de enojo.
  cast.extra.duck.tuerca = frames => {
    const T = cast.tuerca;
    if (!T || T.hurt) return;
    if (an.frame >= (T.duckUntil || 0)) T.duckAt = an.frame;
    T.duckUntil = an.frame + frames; T.mood = 'miedo'; T.moodUntil = an.frame + frames + 10;
  };
  cast.extra.feel.tuerca = (mood, frames) => { const T = cast.tuerca; if (T && !T.hurt) { T.mood = mood; T.moodUntil = an.frame + frames; } };
  cast.extra.gesture.tuerca = () => {
    const T = cast.tuerca;
    if (!T || T.hurt) return;
    T.fistUntil = an.frame + 40; T.mood = 'enojado'; T.moodUntil = an.frame + 120;
    an.emit.emote('#@$%!', tuercaHead, 50, [2, 7]);
    sayCat('tuerca', 'tuerca_salto', { life: 150, cool: 300 });
  };
  // Cuánto está asomado (0 escondido, 1 asomado): cada 150 cuadros sale de a poco, mira un rato y vuelve.
  const PEEK = { cycle: 150, move: 8, hold: 34 };
  function peekAmount(T) {
    const t = ((an.frame - T.peekAt) % PEEK.cycle + PEEK.cycle) % PEEK.cycle;
    const start = PEEK.cycle - (2 * PEEK.move + PEEK.hold);
    if (t < start) return 0;
    const u = t - start;
    if (u < PEEK.move) return u / PEEK.move;
    if (u < PEEK.move + PEEK.hold) return 1;
    return Math.max(0, 1 - (u - PEEK.move - PEEK.hold) / PEEK.move);
  }
  cast.peekAmount = () => (cast.tuerca && cast.tuerca.hidden ? peekAmount(cast.tuerca) : 0);
  function wander(T) {
    T.mode = 'idle';
    T.hideBehind = null;
    if (an.frame < T.wanderAt) return;
    T.wanderAt = an.frame + 160 + cast.rand.int(200);
    const jumps = cast.nav.jumps[T.seg];
    if (jumps.length && cast.rand() < 0.3) { const j = jumps[cast.rand.int(jumps.length)]; goTo(T, j.to, j.xb, 0.6); return; }
    const seg = cast.nav.segs[T.seg];
    goTo(T, T.seg, seg.x0 + cast.rand() * (seg.x1 - seg.x0), 0.5);
  }
  function decideTuerca(T, ag) {
    if (T.mission) return;                       // liberado, en una misión (src/game/freedom.js): la maneja la misión
    if (T.lift) return;                          // viajando en una plataforma: primero llega
    if (T.emote) return;                         // en un gesto (src/game/emotes.js): festejando, escapado...
    const C = centinelaPos(), awake = centinelaAwake(), N = cast.nabla;
    const agSeg = !ag.dead && !ag.jumping && !ag.falling ? segAt(ag.cx, ag.feet) : null;
    if (agSeg) T.agSeg = agSeg.id;
    if (T.act && an.frame > T.act.until) T.act = null;
    if (T.act) {
      T.hidden = null;
      T.mode = T.act.kind;
      const side = Math.sign(T.x - ag.cx) || 1;
      if (T.act.kind === 'avanza') {
        // Hace como que ataca: va hacia el agente, despacito, y se para a dos pasos.
        if (!(T.agSeg !== null && goTo(T, T.agSeg, ag.cx + side * 22, 0.45))) goTo(T, T.seg, ag.cx + side * 22, 0.45);
      } else {
        const seg = cast.nav.segs[T.seg];
        goTo(T, T.seg, Math.abs(seg.x0 - ag.cx) > Math.abs(seg.x1 - ag.cx) ? seg.x0 : seg.x1, 1.3);
      }
      return;
    }
    // El amor (src/game/amor.js): acercarse a Clavija, seguirla, escaparse de Remache, defenderla, guiar a los demás...
    // (Sin coraje, el miedo al jefe puede más: el plan se deja y sigue lo de abajo.)
    if (cast.extra.tuercaPlan && cast.extra.tuercaPlan(T, ag)) return;
    // Miedo: el jefe despierto cerca, o Nabla encima (y más lejos si ya le disparó).
    if (awake && C && hyp(C.x - T.x, C.y - (T.y - 8)) < 64 && !cast.siesta) {
      if (T.mode !== 'hide') hide(T, C);
      return;
    }
    const fearN = N && !N.asleep ? (an.frame < T.fearNablaUntil ? 100 : 46) : 0;
    if (fearN && hyp(N.x - T.x, N.y - (T.y - 8)) < fearN) {
      if (T.mode !== 'hide') hide(T, N);
      return;
    }
    // Escondido del jefe: se queda hasta que se aleja (desde ahí le susurra las pistas al agente).
    if (T.mode === 'hide' && awake && C && hyp(C.x - T.x, C.y - T.y) < 100 && !cast.siesta) return;
    T.hidden = null;
    // Le trae una plataforma o lo sube en ella: sigue en eso. Si no, ¿la necesita? (a escondidas del jefe: lo de arriba
    // ya lo mandó a esconderse si lo estaba mirando).
    if (stepLiftHelp(T, 'tuerca')) { T.mode = 'ascensor'; T.hidden = null; T.hideBehind = null; return; }
    // Lleva al agente hasta un mueble (o se lo está señalando): sigue en eso.
    if (T.errand) { T.mode = 'lleva'; return; }
    if (an.frame < (T.pointStay || 0)) return;
    if (!(awake && C && hyp(C.x - T.x, C.y - T.y) < 100 && !cast.siesta) && tryLiftHelp(T, 'tuerca', ag)) {
      T.mode = 'ascensor'; T.hidden = null; T.hideBehind = null;
      return;
    }
    // Ayuda: se pone cerca del agente (a 30-50 píxeles), del lado contrario a Centinela.
    if (T.agSeg !== null && !ag.dead) {
      const s = cast.nav.segs[T.agSeg];
      const side = awake && C ? Math.sign(ag.cx - C.x) || 1 : Math.sign(T.x - ag.cx) || 1;
      let x = ag.cx + side * 38;
      if (x < s.x0 || x > s.x1) x = ag.cx - side * 38;
      const dx = Math.abs(T.x - ag.cx);
      T.mode = 'help';
      T.hideBehind = null;
      if (T.seg === T.agSeg && dx >= 24 && dx <= 58) { T.goalSeg = T.seg; T.goalX = T.x; T.route = []; return; }
      if (goTo(T, T.agSeg, x, 0.8)) return;
    }
    wander(T);
  }

  // ---- Tuerca herido ----
  // Por Nabla (le dispara por ayudar al agente) o por el rayo de un robot que le pasa por encima.
  function hurtTuerca(T, source) {
    if (!T || T.hurt || T.jump) return false;
    T.hurt = { t: 0, source, scene: false, behind: T.hidden || null };    // si estaba escondido, el mueble lo sigue tapando
    if (source === 'centinela') T.hurt.t = HURT.reassemble;              // un manotazo: no lo electrocuta, lo marea
    T.route = []; T.goalSeg = T.seg; T.goalX = T.x; T.act = null; T.mode = 'hurt'; T.hidden = null; T.hideBehind = null;
    T.anticip = 0; T.nextJump = null; T.take = null;
    T.hop = null; T.mood = 'miedo'; T.moodUntil = an.frame + HURT.cry + 60;
    // Electrocutado no puede hablar: se le corta lo que decía y lo que tenía para decir.
    if (an.talk && an.talk.who === 'tuerca') an.stopTalk();
    cast.pending = cast.pending.filter(p => p.who !== 'tuerca');
    if (cast.scene && cast.scene.lines.some(l => l.who === 'tuerca')) endScene(false);
    cast.mem.zapped++;
    if (source !== 'centinela') for (let k = 0; k < 8; k++) an.emit.spark(OX + T.x, OY + T.y - 8);
    if (source === 'nabla' && centinelaAwake() && !cast.scene && !an.firstWords()) { cast.pending = []; T.hurt.scene = startScene('herido'); }
    else if (source === 'nabla') queue('nabla', an.pickFrom('nabla_traidor'), { delay: 10, life: 90 });
    onEvent({ type: 'cast-tuerca-hurt', source });
    return true;
  }
  cast.hurtTuerca = (source = 'nabla') => hurtMember('tuerca', source);
  function stepHurt(T) {
    const H = T.hurt, f = an.frame;
    H.t++;
    if (H.t < HURT.dissolve && H.t % 6 === 0) an.emit.spark(OX + T.x + cast.rand.int(9) - 4, OY + T.y - 4 - cast.rand.int(10));
    if (H.t === HURT.dissolve || H.t === HURT.dissolve + 8 || H.t === HURT.dissolve + 16) {
      an.emit.puff(OX + T.x + cast.rand.int(5) - 2, OY + T.y - 14, cast.rand() < 0.5 ? -1 : 1, true, true);
    }
    if (H.t === HURT.reassemble) T.sootUntil = f + 420;
    if (H.t === HURT.dizzy) { cast.mem.cried = f; cast.mem.criedRoom = cast.room && cast.room.number; }   // sus primeras lágrimas
    // Llora: la frase (si no la dice en la escena) y las lágrimas, que saltan de los ojos y caen hasta el piso.
    if (H.t === HURT.dizzy && !H.scene) queue('tuerca', an.pickFrom(H.source === 'robot' ? 'tuerca_robot_rayo' : 'tuerca_llora'), { life: 200 });
    if (H.t >= HURT.dizzy && H.t < HURT.cry && H.t % 3 === 0) {
      const top = Math.round(T.y) - 15, left = Math.round(T.x) - 7, side = (H.t / 3) & 1 ? 1 : -1;
      an.emit.drop(OX + left + (side < 0 ? 2 : 11), OY + top + 6, side * (0.3 + 0.4 * cast.rand()), -0.4 - 0.3 * cast.rand(),
        { kind: 'tear', floor: OY + Math.round(T.y) + 1, life: 40 });
    }
    if (H.t >= HURT.cry) {
      T.hurt = null;
      T.mood = 'miedo'; T.moodUntil = f + 150;
      T.fearNablaUntil = f + 1800;
      T.decided = -1e9;
      if (cast.nabla) hide(T, cast.nabla); else T.mode = 'idle';
    }
  }
  // ¿El rayo de un robot (sprite 0 con los dibujos $14-$17, ensanchado) le pasa por encima?
  function zapRows(ptr) {
    let r = cast.zapRows.get(ptr);
    if (!r) {
      let a = 21, b = -1;
      for (let y = 0; y < 21; y++) {
        const base = 0x4000 + ptr * 64 + 3 * y;
        if (ram[base] | ram[base + 1] | ram[base + 2]) { a = Math.min(a, y); b = Math.max(b, y); }
      }
      r = b < 0 ? [8, 12] : [a, b];
      cast.zapRows.set(ptr, r);
    }
    return r;
  }
  function robotZapHits(T) {
    const regs = vic.regs, ptr = ram[0x43F8];
    if (!(regs[0x15] & 1) || ptr < 0x14 || ptr > 0x17) return false;
    const sx = regs[0] + ((regs[0x10] & 1) ? 256 : 0), sy = regs[1];
    const x0 = sx - 24, x1 = x0 + ((regs[0x1D] & 1) ? 48 : 24);
    const [r0, r1] = zapRows(ptr);
    return T.x + 6 >= x0 && T.x - 6 <= x1 && sy - 51 + r1 >= T.y - 15 && sy - 51 + r0 <= T.y;
  }
  cast.robotZapHits = () => !!cast.tuerca && robotZapHits(cast.tuerca);

  // Dibuja a Tuerca en la imagen (frame) según su estado.
  // Dónde se dibuja Tuerca en este cuadro: la esquina de arriba a la izquierda de su dibujo (con el temblor, el salto,
  // la respiración y lo que se asoma de su escondite), en coordenadas de la sala. Lo usan su dibujo y el loro, que se
  // le para arriba de la cabeza.
  // Los brazos de Tuerca en este cuadro (el nombre, de ARMS): duro electrocutado, secándose las lágrimas, arriba de miedo
  // o saltando, agitándolos al avanzar o enojado, el puño, tapándose la cabeza o señalando (aimR, aimL: esa mano flota).
  function tuercaArms(T) {
    const f = an.frame, H = T.hurt, ht = H ? H.t : -1;
    const scared = !H && (T.mood === 'miedo' || T.mode === 'hide' || T.mode === 'retrocede');
    let arms = 'down';
    if (H && ht < HURT.dissolve) arms = 'stiff';
    else if (H && ht >= HURT.dizzy) arms = 'up';                                            // se seca las lágrimas
    else if (H && ht >= HURT.reassemble) arms = 'down';
    else if (T.jump || scared || (T.mood === 'contento' && T.hop)) arms = 'up';
    else if (T.mode === 'avanza') arms = (f >> 3) & 1 ? 'flailA' : 'flailB';
    // (La mano va del lado de lo que señala, aunque camine para el otro: si no, señalaría para cualquier lado.)
    else if (f < T.point) arms = ((T.pointAt && Math.sign(T.pointAt.x - T.x)) || (T.face > 0 ? 1 : -1)) > 0 ? 'aimR' : 'aimL';
    else if (T.mood === 'enojado') arms = (f >> 2) & 1 ? 'flailA' : 'flailB';
    // (src/game/amor.js) tímido, se frota las manitos; valiente, los brazos en jarra.
    else if (T.mood === 'timido' && !T.moving) arms = (f >> 4) & 1 ? 'shy' : 'shyB';
    else if (T.mood === 'valiente' && !T.moving) arms = 'hero';
    if (!H && f < (T.duckUntil || 0)) arms = 'up';                                         // se tapa la cabeza
    else if (!H && f < (T.fistUntil || 0)) arms = (f >> 2) & 1 ? 'flailA' : 'flailB';     // el puño, de enojo
    return arms;
  }
  // Señalando: la pose del gesto (src/game/hands.js) y para qué lado (1 a la derecha, -1 a la izquierda), o null.
  function tuercaAim(T) {
    const arms = tuercaArms(T);
    if (arms !== 'aimR' && arms !== 'aimL') return null;
    return { side: arms === 'aimR' ? 1 : -1, ...aimPose(an.frame - (T.pointFrom || 0), T.point - an.frame) };
  }
  function tuercaBox(T) {
    const f = an.frame, H = T.hurt, ht = H ? H.t : -1;
    const dizzy = !!H && ht >= HURT.reassemble && ht < HURT.dizzy;
    const crying = !!H && ht >= HURT.dizzy;
    const scared = !H && (T.mood === 'miedo' || T.mode === 'hide' || T.mode === 'retrocede');
    let jx = 0, dy = 0;
    if (scared && !T.jump && (f & 2)) jx = 1;                                               // tiembla
    if (dizzy) jx = Math.round(Math.sin(f / 5));                                            // se tambalea
    if (crying) dy = (f >> 3) & 1;                                                          // solloza
    if (T.hop) dy = -Math.round(6 * 4 * (T.hop.t / T.hop.dur) * (1 - T.hop.t / T.hop.dur));
    const aim = !H && !T.hop ? tuercaAim(T) : null;
    if (T.squash || T.anticip || (aim && aim.squash)) dy += 1;                             // se agacha (y antes de señalar)
    if (!H && !T.hop && T.breath > 13) dy -= 1;                                             // respira
    const peek = T.hidden ? peekAmount(T) : 0, H2 = T.hidden || (H && H.behind) || null;
    // Le saltan por arriba: agacha la cabeza (baja de a un píxel por cuadro hasta 3, metida entre los hombros; los pies
    // no se mueven).
    const head = !H && f < (T.duckUntil || 0) ? Math.min(3, 1 + ((f - (T.duckAt ?? f)) >> 1)) : 0;
    return {
      left: Math.round(T.x) - 7 + jx + (T.hidden && H2.style !== 'top' ? Math.round(peek * H2.out) : 0),
      top: Math.round(T.y) - 15 + dy - (T.hidden && H2.style === 'top' ? Math.round(peek * H2.out) : 0),
      head,
    };
  }
  // Arriba de su cabeza, al costado de la antena (la fila 2 del dibujo, columnas 1-2 o 4-5): ahí apoya las patas el loro
  // (el hombro de Tuerca, chiquito y cabezón, tiene 2 píxeles y la cabeza justo encima: ahí no hay dónde pararse).
  function tuercaPerch(T, right) {
    const b = tuercaBox(T);
    return { x: b.left + (right ? 10 : 4), y: b.top + 1 + b.head };
  }
  function drawTuerca(frame, T) {
    const f = an.frame, C = cast.colors, H = T.hurt, ht = H ? H.t : -1;
    const electro = !!H && ht < HURT.dissolve;
    const xray = !!H && ht >= 24 && ht < HURT.electro && (ht & 7) < 2;
    const dizzy = !!H && ht >= HURT.reassemble && ht < HURT.dizzy;
    const crying = !!H && ht >= HURT.dizzy;
    // Desintegrarse: cada vez más píxeles se apagan (titilando), y después vuelven.
    let gone = 0;
    if (H && ht >= HURT.electro && ht < HURT.dissolve) gone = 0.85 * (ht - HURT.electro) / (HURT.dissolve - HURT.electro);
    else if (H && ht >= HURT.dissolve && ht < HURT.reassemble) gone = 0.85 * (1 - (ht - HURT.dissolve) / (HURT.reassemble - HURT.dissolve));
    const pal = electro ? PALETTES[ht < 24 ? (ht >> 3) & 1 : 2 + ((ht >> 2) & 1)] : null;
    const scared = !H && (T.mood === 'miedo' || T.mode === 'hide' || T.mode === 'retrocede');
    // Escondido: el mueble queda adelante y lo tapa donde tiene dibujo (por los huecos se lo ve); cada tanto se asoma
    // saltando por arriba o por el costado.
    const H2 = T.hidden || (H && H.behind) || null;
    const { left: feetLeft, top, head: hd } = tuercaBox(T);
    // Señalando: el cuerpo (todo menos las patas) se inclina un píxel hacia lo que señala.
    const aim = tuercaAim(T);
    const left = feetLeft + (aim ? aim.lean * aim.side : 0);
    const seed = f >> 1, base = vic.frame, bg = vic.regs[0x21] & 15;
    const fx0 = H2 ? 8 * H2.f.col : 0, fx1 = H2 ? 8 * (H2.f.col + H2.f.w) : 0, fy0 = H2 ? 8 * H2.f.row : 0, fy1 = H2 ? 8 * (H2.f.row + H2.f.h) : 0;
    const raw = (x, y, c) => {
      if (x < 0 || x >= 320 || y < 0 || y >= 200) return;
      const i = (y + OY) * W + x + OX;
      if (H2 && x >= fx0 && x < fx1 && y >= fy0 && y < fy1 && base[i] !== bg) return;    // el mueble, adelante
      frame[i] = c;
    };
    const put = (x, y, c) => { if (!gone || hash2(x, y, seed) >= gone) raw(x, y, c); };
    const dbl = (col, row, c, sx = 0) => {
      const l = row >= 14 ? feetLeft : left;                                                // (las patas no se mueven)
      put(l + 2 * col + sx, top + row, c); put(l + 2 * col + 1 + sx, top + row, c);
    };
    // La antena: la lucecita y el palito se corren con el resorte (stepBody).
    const antShift = r => (H ? 0 : r === 0 ? Math.round(T.ant.x) : r === 1 ? Math.round(T.ant.x / 2) : 0);
    // Rayos X (el chiste de los dibujitos con la electrocución): la silueta negra con el engranaje y el chip por dentro.
    if (xray) {
      for (let r = 0; r < TUERCA_ART.length; r++) for (let c = 0; c < 7; c++) if (TUERCA_ART[r][c] !== '.') dbl(c, r, 0);
      for (const [c, r] of [...ARMS.stiff, ...LEGS.stand]) dbl(c, r, 0);
      GEAR.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') put(left + 5 + c, top + 10 + r, 1); }));
      for (let x = 4; x < 10; x++) put(left + x, top + 5, 1);
      put(left + 6, top, 1); put(left + 7, top, 1); put(left + 6, top + 1, 1);
      return;
    }
    // La lucecita: amarilla; con miedo titila en rojo; contento, verde; hablando, blanca con la voz; chamuscada, apagada.
    const talking = an.talk && an.talk.who === 'tuerca' && !an.talk.snore;
    const open = talking && voiceOpen();
    const sooty = f < T.sootUntil;
    let bulb = C.bulb;
    if (sooty) bulb = C.H;
    else if (scared) bulb = (f & 4) ? 2 : C.bulb;
    else if (T.mood === 'contento') bulb = 5;
    else if (T.mood === 'enojado') bulb = (f & 2) ? 2 : 10;
    // (src/game/amor.js) enamorado, late rosa y rojo; valiente, bien encendida; celoso, verde; desamor, apagada.
    else if (T.mood === 'enamorado') bulb = (f >> 3) & 1 ? 2 : 10;
    else if (T.mood === 'valiente') bulb = 7;
    else if (T.mood === 'celoso') bulb = 13;
    else if (T.mood === 'desamor') bulb = 11;
    else if (f < (T.blushUntil || 0) || T.mood === 'timido') bulb = 10;                  // colorado: la lucecita rosa
    else if (open) bulb = 1;
    else if (((f + T.phase) % 120) < 6) bulb = 1;
    // Agachado: primero el cuerpo y encima la cabeza, más abajo (el cuello no se ve: está metida entre los hombros).
    const order = hd ? [9, 10, 11, 12, 13, 0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
    for (const r of order) {
      if (hd && r === 9) continue;
      for (let c = 0; c < 7; c++) {
        const ch = TUERCA_ART[r][c];
        if (ch === '.') continue;
        dbl(c, r + (r <= 8 ? hd : 0), pal ? (r <= 8 ? pal[0] : pal[1]) : ch === 'a' ? bulb : C[ch], antShift(r));
      }
    }
    if (sooty && !pal) for (const [x, y] of SOOT) put(left + x, top + y + (y <= 8 ? hd : 0), C.H);
    // Ojos (de a un píxel): 4 x 3 cada uno (4 x 4, más grandes, sorprendido). Señalando, la mirada va primero a lo que
    // señala (antes que la mano) y cada tanto al que escucha.
    let look = tuercaLook(T);
    if (aim && aim.look === 'blanco') {
      const tg = T.pointAt || { x: T.x + 100 * aim.side, y: T.y - 11 };
      look = [Math.sign(tg.x - T.x) || aim.side, tg.y < T.y - 26 ? -1 : tg.y > T.y - 2 ? 1 : 0];
    }
    const blink = T.gaze.closure >= 0.5 || hd > 0;
    const wide = T.wide > 0 && !H;
    for (const ex of [left + 2, left + 8]) {
      const ey = top + 4 + hd;
      if (pal) { for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) put(ex + x, ey + y, pal[1]); continue; }
      if (dizzy) {                                                                            // ojos en cruz
        for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) put(ex + x, ey + y, 1);
        put(ex, ey, 0); put(ex + 2, ey, 0); put(ex + 1, ey + 1, 0); put(ex, ey + 2, 0); put(ex + 2, ey + 2, 0);
        continue;
      }
      if (crying) { put(ex, ey + 2, 0); put(ex + 1, ey + 1, 0); put(ex + 2, ey + 1, 0); put(ex + 3, ey + 2, 0); continue; }
      if (blink) { for (let x = 0; x < 4; x++) put(ex + x, ey + 1, C.H); continue; }
      if (T.mood === 'contento' && !scared) {                                                 // ojos felices: ^ ^
        put(ex + 1, ey, 0); put(ex + 2, ey, 0); put(ex, ey + 1, 0); put(ex + 3, ey + 1, 0);
        continue;
      }
      // Lo que siente, con los ojitos (src/game/amor.js). (outer: la punta de afuera de cada ojo.)
      const outer = ex === left + 2 ? 0 : 3, feel = scared || wide ? null : T.mood;
      if (feel === 'enamorado') {                                                             // ojos de corazón que laten
        for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) put(ex + x, ey + y, 1);
        const hx = ex + (look[0] > 0 ? 1 : 0), hc = (f >> 4) & 1 ? 2 : 10;
        for (const [dx, dy] of [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]]) put(hx + dx, ey + dy, hc);
        continue;
      }
      if (feel === 'timido') {
        // El párpado a media asta y la mirada al piso; en las miradas cortitas (peekUntil), un momento hacia ella.
        const peek = f < (T.peekUntil || 0), dir = T.peekDir || look[0] || T.face || 1;
        for (let y = peek ? 0 : 1; y < 3; y++) for (let x = 0; x < 4; x++) put(ex + x, ey + y, 1);
        if (!peek) for (let x = 0; x < 4; x++) put(ex + x, ey, C.H);
        const px = peek ? ex + (dir > 0 ? 2 : 0) : ex + 1, py = peek ? ey + 1 : ey + 2;
        put(px, py, 0); put(px + 1, py, 0);
        continue;
      }
      if (feel === 'celoso' || feel === 'valiente') {
        // Celoso, entrecerrados y de reojo hacia el rival; valiente, fijos en lo que enfrenta.
        const dir = T.eyeDir || look[0] || T.face || 1;
        for (let y = 1; y < (feel === 'celoso' ? 2 : 3); y++) for (let x = 0; x < 4; x++) put(ex + x, ey + y, 1);
        for (let x = 0; x < 4; x++) put(ex + x, ey, C.H);
        const px = ex + (dir > 0 ? 2 : 0);
        put(px, ey + 1, 0); put(px + 1, ey + 1, 0);
        continue;
      }
      if (feel === 'desamor') {                                                               // caídos, mirando al piso
        for (let y = 1; y < 3; y++) for (let x = 0; x < 4; x++) put(ex + x, ey + y, 1);
        for (let x = 0; x < 4; x++) put(ex + x, ey, C.H);
        put(ex + outer, ey + 1, C.H);
        put(ex + 1, ey + 2, 0); put(ex + 2, ey + 2, 0);
        continue;
      }
      const down = look[1] > 0;
      for (let y = wide ? -1 : down ? 1 : 0; y < 3; y++) for (let x = 0; x < 4; x++) put(ex + x, ey + y, 1);
      if (scared || wide) put(ex + 1 + (look[0] > 0 ? 1 : 0) + (wide || (f >> 3) & 1 ? 0 : look[0] < 0 ? -1 : 0), ey + (wide ? 0 : 1), 0);  // pupilas chiquitas
      else {
        const px = ex + 1 + look[0], py = down ? ey + 2 : look[1] < 0 ? ey : ey + 1;
        for (let y = py; y < Math.min(ey + 3, py + 2); y++) { put(px, y, 0); put(px + 1, y, 0); }
      }
    }
    // Cejas (cuatro píxeles oscuros arriba de cada ojo; lo que más dice de una cara en las historietas): con miedo o
    // llorando, preocupadas (la punta de adentro más arriba); enojado, fruncidas (la de adentro más abajo);
    // sorprendido, las dos bien arriba.
    // (src/game/amor.js: tímido y con el corazón roto, preocupadas; celoso y valiente, fruncidas.)
    const brow = pal || dizzy ? null : wide ? 'up' : crying || scared || ['triste', 'desamor', 'timido'].includes(T.mood) ? 'worry'
      : ['enojado', 'celoso', 'valiente'].includes(T.mood) ? 'angry' : null;
    if (brow) {
      const ey = top + 4 + hd;
      for (const [ex, innerRight] of [[left + 2, true], [left + 8, false]]) {
        for (let i = 0; i < 4; i++) {
          const inner = innerRight ? i >= 2 : i < 2;
          const y = brow === 'up' ? ey - 2 - (wide ? 1 : 0) : brow === 'worry' ? (inner ? ey - 2 : ey - 1) : (inner ? ey - 1 : ey - 2);
          put(ex + i, y, C.H);
        }
      }
    }
    // Boca: cerrada, abierta con la voz, temblorosa con miedo, una sonrisa, llorando a gritos o la del mareo.
    const my = top + 7 + hd;
    if (pal) { for (let x = 5; x < 9; x++) { put(left + x, my, pal[1]); put(left + x, my + 1, pal[1]); } }
    else if (crying) { for (let x = 5; x < 9; x++) put(left + x, my, 0); put(left + 5, my + 1, 0); put(left + 8, my + 1, 0); put(left + 6, my + ((f >> 2) & 1), 0); }
    else if (dizzy) { put(left + 5, my, 0); put(left + 6, my + 1, 0); put(left + 7, my, 0); put(left + 8, my + 1, 0); }
    else if (open) { for (let x = 5; x < 9; x++) put(left + x, my, 0); put(left + 6, my + 1, 0); put(left + 7, my + 1, 0); }
    else if (scared) { put(left + 5, my, 0); put(left + 7, my, 0); put(left + 6, my + 1, 0); put(left + 8, my + 1, 0); }
    else if (T.mood === 'contento') { put(left + 5, my, 0); put(left + 8, my, 0); put(left + 6, my + 1, 0); put(left + 7, my + 1, 0); }
    else if (T.mood === 'triste' || T.mood === 'desamor') { put(left + 5, my + 1, 0); put(left + 6, my, 0); put(left + 7, my, 0); put(left + 8, my + 1, 0); }
    else if (T.mood === 'enamorado') { put(left + 5, my, 0); put(left + 8, my, 0); put(left + 6, my + 1, 0); put(left + 7, my + 1, 0); }
    else if (T.mood === 'timido') { put(left + 5, my + 1, 0); put(left + 6, my, 0); put(left + 7, my + 1, 0); put(left + 8, my, 0); }   // la boquita nerviosa
    // Colorado (Clavija le coqueteó; tímido o enamorado de ella): los cachetes rosados.
    if ((f < (T.blushUntil || 0) || T.mood === 'timido' || T.mood === 'enamorado') && !pal) for (const x of [left + 1, left + 2, left + 11, left + 12]) put(x, my - 1, 10);
    else for (let x = 5; x < 9; x++) put(left + x, my, C.H);
    // Brazos y patas. Señalando: ese brazo no se dibuja (la mano flota sola) y, en el golpe, el otro se va un poco para
    // atrás.
    const arms = tuercaArms(T);
    T.arms = arms;
    const limb = pal ? pal[1] : C.s;
    for (const [c, r] of ARMS[aim && aim.back ? arms + 'b' : arms]) dbl(c, r, limb);
    for (const [c, r] of LEGS[H ? 'stand' : T.legs] || LEGS.stand) dbl(c, r, pal ? pal[1] : C.H);
    if (aim) drawAim(T, left, top, put, raw, limb, C.H, aim);
    // Las rayitas de temblor de las historietas, a los costados.
    if (scared && !T.hidden && !T.jump && (f >> 2) & 1) {
      for (let y = 5; y < 9; y++) { raw(left - 3, top + y, C.H); raw(left + 16, top + y, C.H); }
    }
    // Mareado: estrellitas que le dan vueltas arriba de la cabeza.
    if (dizzy) {
      for (let k = 0; k < 3; k++) {
        const a = f / 7 + k * 2.094, sx = Math.round(T.x + 8 * Math.cos(a)) - 1, sy = Math.round(top - 4 + 2 * Math.sin(a)) - 1;
        STAR.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') raw(sx + c, sy + r, (k + (f >> 3)) & 1 ? 7 : 1); }));
      }
    }
  }
  // Señalando: la manito (sin brazo) flota al lado del hombro y señala con el dedo lo que muestra (un mueble, la puerta,
  // un robot): para adelante, en diagonal para arriba, para arriba o en diagonal para abajo (lo que más se acerca a la
  // dirección), con un borde que contrasta con lo que tiene atrás. El gesto (src/game/hands.js, aimPose): aparece en el
  // hombro y se echa un poquito para atrás (el cuerpo se agacha), sale rápida y se pasa (el cuerpo se inclina), se
  // asienta, se queda flotando (sube y baja) con toquecitos para adelante ("¡ahí!") y al final vuelve al hombro. Si es
  // un mueble, arriba titila una estrellita.
  function drawAim(T, left, top, put, raw, limb, edge, P) {
    const f = an.frame, s = P.side;
    const X = rx => (s > 0 ? left + rx : left + 13 - rx);                  // (rx: mirando a la derecha)
    const sy = top + 11, tg = T.pointAt || { x: T.x + 100 * s, y: sy };
    const kind = handKind(Math.atan2(tg.y - sy, Math.max(4, Math.abs(tg.x - X(12)))));
    const base = vic.frame, bg = vic.regs[0x21] & 15;
    const under = (x, y) => (x < 0 || x >= 320 || y < 0 || y >= 200 ? null : base[(y + OY) * W + x + OX]);
    const tip = drawHand({ put, X, top, shoulder: [14, 10], kind, dist: P.dist, bob: P.phase === 'sostiene' ? Math.round(Math.sin(f / 9)) : 0,
      fill: limb, alt: bg === 1 ? 15 : 1, edge, under, clip: [0, 320] });
    // (para las pruebas: la punta del dedo, el hombro y la fase del gesto)
    T.handTip = { x: tip.x, y: tip.y, kind, shoulder: { x: X(13), y: top + 11 }, phase: P.phase, dist: P.dist, fill: tip.fill };
    if (tg.star && (f >> 3) & 1) STAR.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') raw(tg.x - 1 + c, tg.y - 6 + r, (f >> 4) & 1 ? 7 : 1); }));
  }
  // Señala algo (en coordenadas de la sala) durante dur cuadros: se da vuelta hacia ahí y le apunta con la manito (si ya
  // estaba señalando, sigue el mismo gesto: no vuelve a empezar). f: el mueble que señala (si se borra, baja la mano; un
  // mueble que ya no está no se señala).
  function pointAt(T, x, y, dur = 150, star = false, f = null) {
    if (!T || T.hurt || (f && an.isGone(f))) return;
    if (an.frame >= T.point) T.pointFrom = an.frame;
    T.face = Math.sign(x - T.x) || T.face;
    T.pointAt = { x, y, star, f };
    T.point = Math.max(T.point, an.frame + dur);
  }
  cast.pointAt = (x, y, dur, star, f) => cast.tuerca && pointAt(cast.tuerca, x, y, dur, star, f);
  // Señalaba un mueble y el mueble ya no está (el agente lo terminó de revisar y el juego lo borró): baja la mano (la
  // retirada del gesto, src/game/hands.js), sin la estrellita, y no se queda esperando ahí.
  function dropGonePoint(T) {
    const P = T.pointAt;
    if (!P || !P.f || an.frame >= T.point || !an.isGone(P.f)) return;
    T.point = Math.min(T.point, an.frame + AIM.back);
    T.pointStay = 0;
    T.pointAt = { ...P, f: null, star: false };
  }
  // Hacia dónde miran sus pupilas: [-1, 0 o 1, -1, 0 o 1], de la mirada (src/game/mind.js).
  function tuercaLook(T) {
    const g = T.gaze;
    return [Math.abs(g.ex) < 0.34 ? 0 : Math.sign(g.ex), g.ey > 0.45 ? 1 : g.ey < -0.45 ? -1 : 0];
  }
  // A qué mira Tuerca: al agente (le cae bien), a quien habla; con miedo, a lo que le da miedo (Nabla cerca, los robots
  // cerca), y los ojos le saltan sin parar; cuando el jefe habla, al piso (no le sostiene la mirada: estatus bajo). En la
  // doble toma: al agente, para otro lado como si nada, y de golpe otra vez al agente.
  function tuercaGaze(T, ag) {
    const c = tuercaCenter(T), f = an.frame, t = an.talk && !an.talk.sfx ? an.talk : null, N = cast.nabla;
    const dir = (x, y) => [clamp((x - c.x) / 40, -1, 1), clamp((y - c.y) / 30, -1, 1)];
    const out = [];
    if (T.take) {
      const away = T.take.t >= 14 && T.take.t < 34;
      out.push(away ? { key: 'nada', dir: [-T.take.dir, 0.3], w: 100 } : { key: 'agente', dir: dir(ag.cx, ag.cy), w: 100 });
    } else if (t && t.who === 'centinela' && centinelaAwake()) {
      out.push({ key: 'piso', dir: [0.6 * (Math.sign(centinelaPos().x - T.x) || 1), 1], w: 30 });
    } else {
      if (t && t.who === 'nabla' && N) out.push({ key: 'nabla', dir: dir(N.x, N.y), w: 10 });
      if (!ag.dead) out.push({ key: 'agente', dir: dir(ag.cx, ag.cy), w: 4 });
      if (N && !N.asleep && (hyp(N.x - T.x, N.y - T.y) < 80 || N.beam?.target === 'tuerca')) out.push({ key: 'nabla', dir: dir(N.x, N.y), w: 6 });
      if (centinelaAwake()) { const C = centinelaPos(); out.push({ key: 'jefe', dir: dir(C.x, C.y), w: 1.5 }); }
      for (const r of robots()) if (hyp(r.x - T.x, r.y - T.y) < 90) out.push({ key: 'robot' + r.sprite, dir: dir(r.x, r.y), w: 2 });
      // Lo que el agente está revisando (curiosidad).
      const s = an.lastSearch;
      if (s && ag.pose === 0x0F) out.push({ key: 'mueble', dir: dir(8 * s.col + 4 * s.w, 8 * s.row + 4 * s.h), w: 3 });
    }
    const scared = T.mood === 'miedo' || T.mode === 'hide' || T.mode === 'retrocede';
    const mode = scared ? 'scared' : t && t.who === 'tuerca' ? 'talk' : t ? 'listen' : 'idle';
    stepGaze(T.gaze, f, out, mode, an.idle(f / 30, 2));
  }
  // El cuerpo vivo: la antena sigue de largo cuando arranca, frena o salta, y vuelve como un resorte (la acción
  // superpuesta de los animadores); quieto, respira (sube un píxel cada tanto, a un ritmo que varía con un ruido suave).
  function stepBody(T) {
    const vx = T.x - T.prevX, acc = vx - T.prevVx, A = T.ant;
    T.prevX = T.x; T.prevVx = vx;
    A.v += -0.22 * A.x - 0.16 * A.v - 1.8 * acc + 0.03 * an.idle(an.frame / 35, 5);
    if (T.jump && T.jump.t === 1) A.v -= 0.5 * (T.face || 1);
    A.x = clamp(A.x + A.v, -3, 3);
    if (!T.moving && !T.jump && !T.hurt && an.frame >= T.breathAt) {
      T.breath = 26;
      T.breathAt = an.frame + 130 + Math.round(50 * (1 + an.idle(an.frame / 90, 6)));
    }
    if (T.breath > 0) T.breath--;
    if (T.wide > 0) T.wide--;
  }
  // ---- Tuerca ve al agente ----
  // La primera vez en la partida no sabe quién es: la doble toma de los dibujitos (Tex Avery): lo mira, mira para otro
  // lado como si nada... y vuelve de golpe, con los ojos grandes, "!", un saltito y un "¿bip?"; después: "¿Un humano?".
  // Si el jefe ya le pasó la cara, lo reconoce por eso. En otra sala lo reconoce contento (un "bip-bip-bip" y un
  // parpadeo lento, de cariño) o se acuerda de algo que le vio hacer.
  function tuercaNotice(T, ag) {
    const V = cast.visit;
    if (V.tuercaSaw || ag.dead || T.jump || T.anticip || cast.scene) return;
    if (hyp(ag.cx - T.x, ag.feet - T.y) > 150 && an.frame - V.enter < 40) return;
    V.tuercaSaw = true;
    // Si ya le habló (en una escena), ya lo conoce.
    if (cast.mem.met && !knows(an.mind, 'tuerca')) meet(an.mind, 'tuerca', null, an.frame);
    const mm = meet(an.mind, 'tuerca', cast.room.number, an.frame);
    V.tuercaFirst = mm.first;
    onEvent({ type: 'cast-recognize', who: 'tuerca', first: mm.first, heard: mm.heard });
    if (mm.first && !mm.heard) {
      T.take = { t: 0, dir: Math.sign(ag.cx - T.x) || 1 };
      T.route = []; T.goalSeg = T.seg; T.goalX = T.x;
      return;
    }
    // Todavía no se presentó y el jefe no está: se presenta él (la escena "presentacion_tuerca").
    if (!cast.mem.presented && !centinelaAwake()) return;
    let utt;
    if (mm.first) utt = an.pickFrom('tuerca_oyo');
    else {
      utt = (cast.rand() < 0.5 && an.recallLine('tuerca')) || an.pickFrom('tuerca_reconoce');
      blinkGaze(T.gaze, an.frame, { slow: true });
      T.mood = 'contento'; T.moodUntil = an.frame + 120;
      if (!T.hidden && cast.rand() < 0.5) T.hop = { t: 0, dur: 14 };
    }
    if (utt) queue('tuerca', { ...an.withSfx(utt, 'alegre'), cat: centinelaAwake() ? 'pista_oculta' : utt.cat });
  }
  function stepTake(T) {
    const K = T.take;
    K.t++;
    if (K.t === 34) {
      T.wide = 70;
      T.hop = { t: 0, dur: 14 };
      an.emit.emote('!', tuercaHead, 36, [7, 1]);
      an.sfxPlay('desconocido', 'tuerca');
    }
    if (K.t >= 66) {
      T.take = null;
      const utt = an.pickFrom('tuerca_desconocido');
      if (utt) queue('tuerca', centinelaAwake() ? { ...utt, cat: 'pista_oculta' } : utt, { life: 200, keep: true });
    }
  }
  // ¿La voz está sonando fuerte en este momento? (la boca o el ojo se mueven con ella)
  function voiceOpen() {
    const t = an.talk;
    if (!t || !t.env) return false;
    const i = Math.floor((m.cycles - t.start) / CPU_HZ * bank.rate / Math.round(0.02 * bank.rate));
    return i >= 0 && i < t.env.length && t.env[i] >= 1.6;
  }

  // ---- Nabla: flotar despacio ----
  const cellCX = k => 8 * (k % 40) + 12, cellCY = k => 8 * Math.floor(k / 40) + 11;
  function newNabla(ag) {
    const g = cast.info.grid, C = centinelaPos();
    let best = null, bestScore = -Infinity;
    for (let k = 0; k < 1000; k++) {
      if (!g.valid[k]) continue;
      const x = cellCX(k), y = cellCY(k);
      const score = Math.min(150, Math.abs(x - ag.cx)) - (y > 120 ? 40 : 0) - (C && hyp(C.x - x, C.y - y) < 40 ? 200 : 0) + cast.rand() * 30;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    if (best === null) return null;
    return {
      cell: best, x: cellCX(best), y: cellCY(best), vx: 0, vy: 0, path: [], planAt: 0, look: [0, 0], lid: 0,
      blinkAt: an.frame + 200, blinkT: 0, squintUntil: 0, angryUntil: 0, asleep: false, sink: 0, beam: null,
      nextReprogram: an.frame + 400 + cast.rand.int(200), nextAttack: an.frame + 300 + cast.rand.int(150), lookAt: null,
      phase: cast.rand.int(100), nextPuff: 0, mode: 'watch', hunt: null,
      // El ojo (src/game/mind.js): mira fijo y salta de blanco en blanco; el párpado mecánico parpadea despacio; al
      // cambiar de blanco enfoca (la pupila se abre y se cierra, como un lente). scan: lo que está escaneando.
      gaze: createGaze(rng(cast.rand.int(1 << 30)), an.frame, { slow: true }), focusT: 99, focusKey: null, pupil: 1.3,
      scan: null, nextScan: an.frame + 500 + cast.rand.int(400),
    };
  }
  // Vigilando: flota a la altura de la cabeza del agente, a 3-6 columnas de él (no lo toca: se queda mirándolo), sin
  // encimarse con Centinela. Yendo a reprogramar: a 3-6 columnas de lo que va a reprogramar.
  function nablaGoal(ag) {
    const C = centinelaPos();
    return k => {
      const dx = Math.abs(cellCX(k) - ag.cx), y = cellCY(k);
      return dx >= 30 && dx <= 48 && y >= ag.feet - 40 && y <= ag.feet - 16 && !(C && hyp(cellCX(k) - C.x, y - C.y) < 30);
    };
  }
  function stepNabla(N, ag) {
    if (N.asleep) { N.sink = Math.min(5, N.sink + 0.08); N.vx = N.vy = 0; return; }
    // Le pegó una tuerca de los liberados (src/game/freedom.js): aturdido, no se mueve y se hunde un poco.
    if (an.frame < (N.stunUntil || 0)) { N.sink = Math.min(3, N.sink + 0.3); N.vx = N.vy = 0; return; }
    N.sink = Math.max(0, N.sink - 0.15);
    const g = cast.info.grid;
    if (an.frame >= N.planAt && !ag.dead) {
      if (N.mode === 'hunt') {
        N.planAt = an.frame + 30;
        const tp = huntPos(N.hunt.target);
        if (tp) {
          const goal = k => { const d = hyp(cellCX(k) - tp.x, cellCY(k) - tp.y); return d >= 24 && d <= 52; };
          N.path = goal(N.cell) ? [] : g.path(N.cell, goal) || [];
        }
      } else {
        N.planAt = an.frame + 50;
        const goal = nablaGoal(ag);
        N.path = goal(N.cell) ? [] : g.path(N.cell, goal) || g.path(N.cell, k => hyp(cellCX(k) - ag.cx, cellCY(k) - ag.cy) < 64
          && hyp(cellCX(k) - ag.cx, cellCY(k) - ag.cy) > 30) || [];
      }
    }
    // Si el agente se le acerca, se queda quieto (no retrocede: estatus alto); cargando o disparando, también.
    const close = N.mode !== 'hunt' && hyp(ag.cx - N.x, ag.cy - N.y) < NABLA_CLOSE;
    while (N.path.length > 1 && hyp(cellCX(N.path[0]) - N.x, cellCY(N.path[0]) - N.y) <= 1.5) N.cell = N.path.shift();
    const target = close || N.beam ? null : N.path.length ? N.path[0] : null;
    const tx = target === null ? N.x : cellCX(target), ty = target === null ? N.y : cellCY(target);
    const ex = tx - N.x, ey = ty - N.y, d = hyp(ex, ey), max = 0.4;
    const want = target === null ? 0 : N.path.length <= 1 ? Math.min(max, 0.08 * d) : max;
    const wx = d > 0.01 ? ex / d * want : 0, wy = d > 0.01 ? ey / d * want : 0;
    N.vx += clamp(wx - N.vx, -0.02, 0.02);
    N.vy += clamp(wy - N.vy, -0.02, 0.02);
    N.x += N.vx; N.y += N.vy;
    if (target !== null && N.path.length === 1 && d < 0.3) { N.cell = N.path.shift(); }
  }
  // Qué hace Nabla (cada cuadro): reprogramar lo que fue a buscar si ya está a tiro; si no, dispararle a Tuerca si
  // ayudó al agente, al agente si está a tiro, o salir a reprogramar (un robot; a veces, el jefe).
  function decideNabla(N, ag) {
    if (N.asleep || N.beam || an.frame < (N.stunUntil || 0)) return;
    const f = an.frame, eye = nablaEye(N), T = cast.tuerca;
    if (N.mode === 'hunt') {
      const tp = huntPos(N.hunt.target);
      if (!tp || f > N.hunt.until) { endHunt(N); return; }
      // Va a castigar a un miembro: le dispara cuando lo tiene a tiro.
      if (N.hunt.target.kind === 'member') {
        if (hyp(tp.x - eye.x, tp.y - eye.y) <= ATTACK_RANGE) { const who = N.hunt.target.who; endHunt(N); startAttack(N, who); }
        return;
      }
      if (!N.hunt.hold && hyp(tp.x - eye.x, tp.y - eye.y) <= REPROGRAM_RANGE) {
        const Hn = N.hunt;
        endHunt(N);
        startBeam(N, { kind: Hn.target.kind, sprite: Hn.target.sprite, intent: Hn.intent || 'cazar' });
        N.nextReprogram = f + 650 + cast.rand.int(400);
        if (Hn.target.kind === 'robot' && !cast.scene) {
          if (cast.rand() < 0.4) sayCat('nabla', 'nabla_reprograma', { cool: 900, life: 60 });
          if (centinelaAwake() && cast.rand() < 0.2) queue('centinela', lineLike('reporte', 2, 4), { delay: 90 });
        }
      }
      return;
    }
    if (cast.scene || ag.dead || ram[0x47] !== 0xFF || f - cast.visit.enter < 200 || an.firstWords() || firstLines()) return;
    if (T && !T.hurt && !T.hidden && !T.jump && cast.mem.met && f - T.helpedAt < 700 && ready('zap_tuerca', 2400)
      && hyp(T.x - eye.x, T.y - 8 - eye.y) <= ATTACK_RANGE) {
      mark('zap_tuerca');
      startAttack(N, 'tuerca');
      return;
    }
    if (f >= N.nextAttack && hyp(ag.cx - eye.x, ag.cy - eye.y) <= ATTACK_RANGE) {
      N.nextAttack = f + 450 + cast.rand.int(350);
      startAttack(N, 'agent');
      return;
    }
    if (f >= N.nextReprogram) {
      if (centinelaAwake() && !an.forced && ready('starscream', 9000) && cast.rand() < 0.25) {
        mark('starscream');
        beginHunt(N, { kind: 'centinela' }, null, false);
        return;
      }
      const r = nearestRobot(N);
      if (r) beginHunt(N, { kind: 'robot', sprite: r.sprite }, cast.rand() < 0.7 ? 'cazar' : 'disparar', false);
      else N.nextReprogram = f + 600;
    }
  }
  // El ojo de Nabla: estatus alto, mira fijo (fijaciones largas, casi no parpadea: "focus"); casi siempre al agente, a
  // Tuerca si ayudó hace poco, de reojo a los robots y, cuando el jefe habla, un poco al jefe. Lo que apunta, caza o
  // escanea lo mira sin soltarlo. Al cambiar de blanco, salta (sacada) y enfoca.
  function stepEye(N, ag) {
    const eye = nablaEye(N), f = an.frame, out = [];
    const dir = (x, y) => [clamp((x - eye.x) / 50, -1, 1), clamp((y - eye.y) / 40, -1, 1)];
    let fixed = null;
    if (N.lookAt && f < N.lookAt.until) fixed = N.lookAt.pos();
    else if (N.mode === 'hunt') fixed = huntPos(N.hunt.target);
    else if (N.scan) fixed = scanCenter(N.scan);
    if (fixed) out.push({ key: N.scan && !N.lookAt ? 'scan' : 'fijo', dir: dir(fixed.x, fixed.y), w: 100 });
    else {
      if (!ag.dead) out.push({ key: 'agente', dir: dir(ag.cx, ag.feet - 24), w: 6 });
      const T = cast.tuerca;
      if (T) out.push({ key: 'tuerca', dir: dir(T.x, T.y - 8), w: f - T.helpedAt < 400 ? 4 : 1 });
      const t = an.talk;
      if (t && !t.sfx && t.who === 'centinela' && centinelaAwake()) { const C = centinelaPos(); out.push({ key: 'jefe', dir: dir(C.x, C.y), w: 3 }); }
      for (const r of robots()) out.push({ key: 'robot' + r.sprite, dir: dir(r.x, r.y), w: 0.6 });
    }
    const G = N.gaze;
    stepGaze(G, f, out, an.talk && an.talk.who === 'nabla' ? 'talk' : 'focus', an.idle(f / 25, 3));
    N.look[0] = G.ex * 1.6;
    N.look[1] = G.ey * 1.4;
    // Enfocar: al cambiar de blanco la pupila se abre y vuelve a cerrarse (10 cuadros), como el lente de una cámara.
    if (G.key !== N.focusKey) { N.focusKey = G.key; N.focusT = 0; }
    N.focusT++;
    const base = N.beam && N.beam.kind === 'attack' && N.beam.t < ATTACK.charge ? 0.8 : f < N.angryUntil ? 1 : 1.3;
    N.pupil = base * (N.focusT < 10 ? 1 + 0.6 * Math.sin(Math.PI * N.focusT / 10) : 1);
    // Párpado: el parpadeo mecánico (lento); entrecerrado si el agente está cerca; cerrado dormido.
    const want = N.asleep ? 1 : f < N.squintUntil ? 0.5 : 0;
    N.lid += (want - N.lid) * 0.2;
    if (!N.asleep && !N.beam) N.lid = Math.max(N.lid, G.closure);
  }
  // ---- Nabla escanea: al agente (lo registra), a un robot o un mueble ----
  // Una mira con esquinas (roja para el humano, celeste para un robot, amarilla para un mueble) y una línea que la
  // recorre de arriba abajo, como los visores de los robots del cine de los 80.
  const SCAN = { agent: 2, robot: 14, object: 7 };
  function scanRect(S) {
    if (S.kind === 'agent') { const ag = agentPos(); return ag.dead ? null : { x0: ag.cx - 9, x1: ag.cx + 9, y0: ag.feet - 41, y1: ag.feet }; }
    if (S.kind === 'robot') { const r = robotPos(S.sprite); return r ? { x0: r.x - 12, x1: r.x + 12, y0: r.y - 10, y1: r.y + 11 } : null; }
    const F = S.f;
    return { x0: 8 * F.col, x1: 8 * (F.col + F.w), y0: 8 * F.row, y1: 8 * (F.row + F.h) };
  }
  function scanCenter(S) { const r = scanRect(S); return r ? { x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 } : null; }
  function startScan(N, S, dur = 50) {
    if (!N || N.asleep || N.beam) return false;
    N.scan = { ...S, t: 0, dur };
    an.sfxPlay(S.kind === 'agent' ? 'escaneo' : 'enfoque', 'nabla');
    onEvent({ type: 'cast-scan', kind: S.kind });
    return true;
  }
  cast.scan = (kind, extra = {}) => startScan(cast.nabla, { kind, ...extra });
  function stepScan(N) {
    const S = N.scan;
    if (!S) return;
    if (++S.t >= S.dur || !scanRect(S)) N.scan = null;
  }
  function drawScan(frame, N) {
    const S = N.scan, r = S && scanRect(S);
    if (!r) return;
    const c = SCAN[S.kind], L = 4;
    const px = (x, y, k) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = k; };
    for (const [x, y, sx, sy] of [[r.x0, r.y0, 1, 1], [r.x1, r.y0, -1, 1], [r.x0, r.y1, 1, -1], [r.x1, r.y1, -1, -1]]) {
      for (let i = 0; i < L; i++) { px(x + sx * i, y, c); px(x, y + sy * i, c); }
    }
    const y = Math.round(r.y0 + (r.y1 - r.y0) * ((S.t % 25) / 25));
    for (let x = r.x0 + 1; x < r.x1; x += 2) px(x, y, c);
  }
  function drawNabla(frame, N) {
    const f = an.frame, C = cast.colors;
    const bob = N.asleep ? 0 : Math.round(Math.sin((f + N.phase) / 24));
    const left = Math.round(N.x) - ECX, top = Math.round(N.y + N.sink) - 10 + bob;
    // Llegando (lo llamó Centinela): cada vez más puntos, con una línea de luz que baja.
    const arriving = N.arrive && N.arrive.t < 45 ? N.arrive.t / 45 : 1;
    const put = (x, y, c) => {
      if (x < 0 || x >= 320 || y < 0 || y >= 200) return;
      if (arriving < 1 && hash2(x, y, f >> 1) >= arriving) return;
      frame[(y + OY) * W + x + OX] = c;
    };
    if (arriving < 1) for (let x = left - 3; x < left + NABLA_W + 3; x++) frame[(Math.min(199, Math.max(0, top + Math.round(arriving * NABLA_H))) + OY) * W + Math.max(0, Math.min(319, x)) + OX] = 1;
    const B = N.beam;
    const aiming = B && B.kind === 'attack' && B.t < ATTACK.charge;
    const charging = B && !aiming && B.t < BEAM_END + 8;
    const angry = f < N.angryUntil;
    const talking = an.talk && an.talk.who === 'nabla' && voiceOpen();
    for (let y = 0; y < NABLA_H; y++) for (let x = 0; x < NABLA_W; x++) {
      const k = NABLA_MASK[y][x];
      if (!k) continue;
      let c = k === 1 ? C.rim : k === 3 ? 11 : 0;
      if (k === 1 && angry && (f >> 3) & 1) c = 2;
      if (k === 1 && charging && (f >> 1) & 1) c = 15;
      if (k === 1 && aiming) c = (f >> 1) & 1 ? 2 : 7;
      put(left + x, top + y, c);
    }
    // El ojo: anillo, lente, iris (rojo; brilla al hablar y al cargar el rayo), pupila y brillo; el párpado lo tapa.
    const ix = ECX + N.look[0], iy = ECY + N.look[1];
    const iris = aiming ? ((f >> 1) & 1 ? 7 : 1) : charging ? ((f >> 1) & 1 ? 7 : 10) : talking ? 10 : angry ? 10 : 2;
    // Clavija lo convenció: los ojos de corazón (el iris rosa y la pupila en forma de corazón).
    const charmed = f < (N.charmedUntil || 0) && !aiming && !charging;
    const hx = Math.round(ix), hy = Math.round(iy);
    const heart = (ax, ay) => [[-1, -1], [1, -1], [-1, 0], [0, 0], [1, 0], [0, 1]].some(([dx, dy]) => ax === hx + dx && ay === hy + dy);
    const open = 1 - N.lid;
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
      const d = hyp(x, y);
      if (d > ER) continue;
      const ax = ECX + x, ay = ECY + y;
      let c;
      if (Math.abs(y) >= open * ER) c = Math.abs(y) - open * ER < 1 ? 12 : 11;                     // párpado
      else if (d > 4.5) c = charging || aiming ? 15 : 12;
      else if (d > 3.6) c = 11;
      else {
        const di = hyp(ax - ix, ay - iy);
        c = charmed ? (heart(ax, ay) ? 2 : di <= 3.1 ? 10 : 11)
          : di <= N.pupil ? 0 : di <= 3.1 ? iris : 11;                                  // apuntando, pupila chiquita; enfocando, se abre
      }
      put(left + ax, top + ay, c);
    }
    if (N.lid < 0.4) put(left + Math.round(ix) - 1, top + Math.round(iy) - 1, 1);             // brillo
    // Enojado: la venita del manga en la punta de arriba a la derecha.
    if (angry && !N.asleep && (f >> 2) % 4 !== 3) {
      VEIN.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') put(left + 18 + c, top - 4 + r, 2); }));
    }
    N.eye = { x: left + ECX, y: top + ECY };
  }

  // ---- llegar a una sala y salir ----
  function activate(room) {
    cast.room = room;
    cast.info = an.roomInfo(room);
    cast.nav = buildNav(cast.info);
    addLiftSegs(cast.nav);
    const bg = vic.regs[0x21] & 15, first = list => list.find(k => k !== bg) ?? list[0];
    cast.colors = { h: first([15, 12, 1]), H: first([11, 0, 12]), s: first([12, 15, 11]), b: first([8, 10, 7]),
      B: first([9, 2, 8]), n: first([7, 1, 13]), o: first([9, 0, 2]), bulb: first([7, 13, 1]), rim: first([12, 15, 11]) };
    const ag = agentPos();
    cast.visit = { enter: an.frame, hinted: new Set(), hints: 0, scene: false, greeted: false, seen: false,
      sceneAt: an.frame + 150, siestaJoke: false, pieceHint: 0, pistaOk: false, recalled: false,
      // La memoria: si lo vieron (y si era la primera vez) en esta visita; los muebles que ya describieron.
      tuercaSaw: false, tuercaFirst: false, nablaFirst: false, described: new Set(), nearF: null,
      goneNear: null, goneSaid: new Set() };
    cast.tuerca = cast.hosts.tuerca.has(room.number) && cast.nav.segs.length ? newTuerca(ag) : null;
    cast.nabla = cast.hosts.nabla.has(room.number) ? newNabla(ag) : null;
    cast.siesta = false;
    cast.rings = [];
    for (const fn of cast.extra.enter) fn(room, ag);
    if (cast.tuerca || cast.nabla) onEvent({ type: 'cast-here', room: room.number, tuerca: !!cast.tuerca, nabla: !!cast.nabla });
  }
  // ¿Hay alguien de la familia en la sala (además de Centinela)?
  const anyone = () => !!(cast.tuerca || cast.nabla || cast.extra.here.some(fn => fn()));
  // Las combinaciones de teclas (src/game/android.js) sin Centinela despierto: la dice el primero que esté en la sala
  // (Tuerca, Pico, Chaveta, los de la barra y, si no hay nadie más, Nabla), con su voz. Devuelve si alguien la dijo.
  an.codeSpeaker = cat => {
    if (!cast.room) return false;
    const f = an.frame, crew = cast.crew || {};
    const up = K => !!K && !K.asleep && !(K.faintUntil > f) && !K.hurt;
    const who = [
      ['tuerca', up(cast.tuerca)],
      ['pico', !!(crew.pico && !crew.pico.away && crew.pico.mode !== 'sleep')],
      ...['chaveta', ...BARRA].map(w => [w, up(crew[w])]),
      ['nabla', !!(cast.nabla && !cast.nabla.asleep && !cast.nabla.arrive)],
    ].find(([w, ok]) => ok && (an.voice.categories[`${w}_${cat}`] || []).length);
    if (!who) return false;
    // (urgente, y espera hasta 15 segundos: si está en medio de una escena, la dice al terminar)
    return sayCat(who[0], `${who[0]}_${cat}`, { life: 900, always: true, urgent: true });
  };
  // Para la memoria y la mirada de los otros (src/game/android.js): quién está mirando y dónde está.
  an.present.tuerca = () => !!(cast.tuerca && !cast.tuerca.hurt);
  an.present.nabla = () => !!(cast.nabla && !cast.nabla.asleep);
  an.where.tuerca = () => (cast.tuerca && showing() ? tuercaCenter(cast.tuerca) : null);
  an.where.nabla = () => (cast.nabla && showing() ? nablaEye(cast.nabla) : null);
  // El mueble que el agente tiene al lado (en su piso), para describirlo.
  function furnitureByAgent(ag) {
    const row = Math.round((ag.feet + 1) / 8);
    let best = null, bd = Infinity;
    for (const fz of cast.info.furniture) {
      if (!fz.cat || fz.floor !== row || ag.cx < 8 * fz.col - 6 || ag.cx > 8 * (fz.col + fz.w) + 6 || an.isGone(fz)) continue;
      const d = Math.abs(ag.cx - (8 * fz.col + 4 * fz.w));
      if (d < bd) { bd = d; best = fz; }
    }
    return best;
  }
  // El mueble que ya no está (revisado y borrado de la pantalla) donde está parado el agente.
  function goneByAgent(ag) {
    if (ag.dead || ag.jumping) return null;                // (hace falta quedarse un rato: pasar saltando no cuenta)
    const row = Math.round((ag.feet + 1) / 8);
    return cast.info.furniture.find(fz => fz.cat && fz.floor === row && ag.cx >= 8 * fz.col - 2 && ag.cx <= 8 * (fz.col + fz.w) + 2
      && an.isGone(fz)) || null;
  }
  // Tuerca le cuenta qué es lo que está mirando: qué es, de qué color y para qué sirve (en dos frases).
  function describeFor(who, fz, quiet = false) {
    const parts = an.describe(who, fz);
    if (!parts.length) return false;
    cast.visit.described.add(fz);
    parts.forEach((u, i) => queue(who, quiet ? { ...u, cat: 'pista_oculta' } : u, { delay: i ? 4 : 0, life: 300, about: fz }));
    return true;
  }
  function deactivate() {
    if (cast.scene) endScene(false);
    if (an.talk && an.talk.who && an.talk.who !== 'centinela') an.stopTalk();
    endFlash();
    cast.room = null; cast.tuerca = null; cast.nabla = null; cast.pending = []; cast.rings = []; cast.after = [];
    cast.kill = null; cast.glitch = null; cast.nablaCall = null; cast.ducks = {}; cast.jumpFloor = null;
    cast.chat = { log: [], muted: {}, lastShout: cast.chat ? cast.chat.lastShout : -1e9 };
    for (const fn of cast.extra.leave) fn();
    an.castLock = false;
  }
  cast.deactivate = deactivate;

  // ---- lo que pasa (los mismos avisos que recibe Centinela) ----
  an.listeners.push((what, extra) => {
    if (!cast.room) return;
    const T = cast.tuerca, N = cast.nabla, f = an.frame, V = cast.visit;
    switch (what) {
      case 'death':
        if (cast.scene) endScene(false);
        cast.pending = [];
        cast.kill = null;
        endFlash();
        if (T && !T.hurt) { T.mood = 'miedo'; T.moodUntil = f + 150; sayCat('tuerca', 'tuerca_muerte', { delay: 70, cool: 400 }); }
        if (N && !N.asleep) sayCat('nabla', 'nabla_muerte', { delay: T ? 160 : 80, cool: 600 });
        break;
      case 'piece':
        if (T && !T.hurt) {
          T.mood = 'contento'; T.moodUntil = f + 220; T.hop = { t: 0, dur: 16 };
          // ¿La encontró donde le dijo Tuerca? Festeja su pista (y si el jefe lo escucha, disimula).
          if (V.pieceHint && f - V.pieceHint < 3000) {
            V.pieceHint = 0;
            if (centinelaAwake() && !cast.scene && !V.pistaOk) { V.pistaOk = true; startScene('pista_ok'); }
            else sayCat('tuerca', 'tuerca_pista_ok', { delay: 50 });
          } else if (!centinelaAwake() || cast.rand() < 0.6) sayCat('tuerca', 'tuerca_pieza', { delay: 60, cool: 300, chat: true });
        }
        if (N && !N.asleep) { N.angryUntil = f + 180; if (cast.rand() < 0.5) sayCat('nabla', 'nabla_pieza', { delay: 130, cool: 900 }); }
        break;
      case 'jump':
        if (T && !T.hurt && extra.overRobot && cast.rand() < 0.6) { T.mood = 'contento'; T.moodUntil = f + 120; sayCat('tuerca', 'tuerca_salto', { delay: 40, cool: 700, chat: true }); }
        break;
      case 'code':
        if (T && !T.hurt) { T.mood = 'contento'; T.moodUntil = f + 150; T.hop = { t: 0, dur: 16 }; }
        break;
      case 'search': {
        // Ese mueble ya estaba revisado: se acuerdan de lo que tenía (Tuerca, para ayudar; si no, Nabla, del registro).
        const sf = an.lastSearch && cast.info.furniture.find(x => x.row === an.lastSearch.row && x.col === an.lastSearch.col);
        const had = sf && contentKind(an.currentContent(sf)) === 'revisado' ? hadInside(an.mind, cast.room.number, sf) : null;
        if (had && !cast.scene) {
          const who = T && !T.hurt && cast.mem.met ? 'tuerca' : N && !N.asleep ? 'nabla' : null;
          const u = who && an.objectLineFor('tenia_' + had.kind, sf, who);
          if (u) { an.teniaAt = f; queue(who, T && T.hidden && who === 'tuerca' ? { ...u, cat: 'pista_oculta' } : u, { delay: 20, life: 200 }); break; }
        }
        // Mientras revisa (ahora los dos siguen vivos, ver searchFrames): Tuerca lo apura o le dice qué es el mueble;
        // Nabla cuenta el tiempo.
        if (T && !T.hurt && cast.mem.met && !cast.scene) {
          const fz = an.lastSearch && cast.info.furniture.find(x => x.row === an.lastSearch.row && x.col === an.lastSearch.col);
          if (fz && fz.cat && !V.described.has(fz) && ready('tuerca_objeto', 700) && cast.rand() < 0.5) { mark('tuerca_objeto'); describeFor('tuerca', fz, !!T.hidden); }
          else sayCat('tuerca', 'tuerca_revisa', { delay: 30, cool: 500, life: 120 });
        }
        if (N && !N.asleep && !cast.scene && cast.rand() < 0.4) sayCat('nabla', 'nabla_revisa', { delay: 70, cool: 900, life: 120 });
        break;
      }
      default:
    }
  });

  // ---- pistas de Tuerca ----
  // Lo que sabe de la sala: qué mueble tiene una pieza o una clave, cuáles están vacíos y por dónde se sale.
  // Los muebles que tienen algo (una pieza, una clave, una llave de colores, una tarjeta de liberar), sin revisar: adonde
  // lo llevan los que lo guían (src/game/emotes.js).
  function goodies() {
    if (!cast.room) return [];
    const info = an.roomInfo(cast.room), kOf = f => info.furniture.indexOf(f);
    return info.furniture.filter(f => f.cat && !NOT_SEARCHABLE.has(f.type) && f.content !== SEARCHED && !an.isGone(f) && !an.beingSearched(f)
      && (f.content < 36 || f.content === SNOOZE || f.content === RESET || !!(an.keyAt && an.keyAt(kOf(f))) || !!(an.cardAt && an.cardAt(kOf(f)))));
  }
  // Los amigos del agente: Tuerca (si ya se conocen), Centinela liberado y los de la banda liberados (o que ya no le
  // son leales: src/game/freedom.js).
  function isFriend(who) {
    if (who === 'tuerca') return !!(cast.tuerca && cast.mem.met);
    if (who === 'centinela') return !!(an.freed && an.freed());
    const F = m.freedom;
    return F && F.rebel ? !!F.rebel(who) : !!(cast.gang && isFree(cast.gang, who));
  }
  function hintLine(ag) {
    const info = an.roomInfo(cast.room), V = cast.visit;
    const key = f => f.row * 40 + f.col;
    // (Ni del que ya revisó, que ya no está, ni del que está revisando ahora: ya lo sabe.)
    const items = info.furniture.filter(f => f.cat && !NOT_SEARCHABLE.has(f.type) && f.content !== SEARCHED && !an.isGone(f)
      && !an.beingSearched(f) && !V.hinted.has(key(f)));
    const near = list => list.sort((a, b) => Math.abs(8 * a.col + 4 * a.w - ag.cx) - Math.abs(8 * b.col + 4 * b.w - ag.cx))[0];
    // Escondido, susurra siempre; si no, a veces.
    const cat = cast.tuerca && cast.tuerca.hidden ? 'pista_oculta' : 'pista';
    const named = (kind, f) => {
      const utt = f && an.objectLineFor(kind, f);
      if (!utt) return null;
      V.hinted.add(key(f));
      return { utt: { ...utt, cat }, f };
    };
    // Las llaves de colores (src/game/keys.js) van primero: el mueble que tiene una ("En la heladera hay una llave
    // roja"). Un mueble con una llave o una tarjeta de liberar (src/game/freedom.js) no está vacío.
    const kOf = f => info.furniture.indexOf(f);
    const keyed = an.keyAt ? near(items.filter(f => an.keyAt(kOf(f)))) : null;
    if (keyed) return named(`pista_llave_${an.keyAt(kOf(keyed))}`, keyed);
    const piece = near(items.filter(f => f.content < 36));
    if (piece) return named('pista_pieza', piece);
    const code = near(items.filter(f => f.content === SNOOZE || f.content === RESET));
    if (code && cast.rand() < 0.8) return named(code.content === SNOOZE ? 'pista_siesta' : 'pista_reinicio', code);
    const hides = f => !!((an.keyAt && an.keyAt(kOf(f))) || (an.cardAt && an.cardAt(kOf(f))));
    const empty = items.filter(f => f.content === EMPTY && !hides(f) && Math.abs(8 * f.col + 4 * f.w - ag.cx) < 90);
    if (empty.length && cast.rand() < 0.6) return named('pista_vacia', near(empty));
    // La puerta de las llaves, si está en esta sala: se la señala (una vez por visita). Si no, a veces, para qué lado
    // queda la próxima llave (o la puerta, si ya tiene las tres).
    const door = an.doorHere ? an.doorHere() : null;
    if (door && !V.keysDoor) {
      V.keysDoor = true;
      const utt = an.pickFrom(door.all ? 'tuerca_puerta_llaves' : 'tuerca_puerta_aca');
      if (utt) return { utt: { ...utt, cat }, point: { x: door.x, y: door.y } };
    }
    const dir = an.keysHint && !V.keysDir ? an.keysHint() : null;
    if (dir && cast.rand() < 0.5) {
      V.keysDir = true;
      const utt = an.pickFrom(dir.cat);
      if (utt) return { utt: { ...utt, cat } };
    }
    const side = doorSide();
    if (side && !V.door && cast.rand() < 0.6) {
      V.door = true;
      const utt = lineLike(`tuerca_puerta_${side}`, cast.rand.int(2), 2);
      return { utt: utt && { ...utt, cat }, door: side };
    }
    const utt = an.pickFrom('tuerca_pista');
    return { utt: utt && (cat === 'pista_oculta' ? { ...utt, cat } : utt) };
  }
  // La puerta para salir: la del lado del ascensor que lleva a la salida de la torre (si la sala tiene dos).
  function doorSide() {
    const doors = cast.info.data.doors;
    const left = doors.some(d => d.col < 20), right = doors.some(d => d.col >= 20);
    if (left !== right) return left ? 'izq' : 'der';
    if (!left) return null;
    const w = st.world, c = w ? w.cells.indexOf(cast.room.number) : -1;
    if (c < 0 || !w.exit) return cast.rand() < 0.5 ? 'izq' : 'der';
    const x = c % 9;
    return Math.abs(x - 1 - w.exit.shaft) < Math.abs(x - w.exit.shaft) ? 'izq' : 'der';
  }
  function giveHint(T, ag) {
    const h = hintLine(ag);
    if (!h || !h.utt) return false;
    // Un mueble lejos: lo lleva hasta ahí y se lo señala; si no, se lo señala desde donde está.
    if (h.f && !T.hidden && startErrand(T, h)) return true;
    sayHint(T, h);
    return true;
  }
  // Lo que señala de una pista: arriba del mueble (con la estrellita), o la puerta.
  function hintTarget(T, h) {
    if (h.f) return { x: 8 * h.f.col + 4 * h.f.w, y: 8 * h.f.row + 4, star: true, f: h.f };
    if (h.point) return { x: h.point.x, y: h.point.y, star: true };
    if (h.door) return { x: h.door === 'izq' ? 0 : 319, y: T.y - 12, star: false };
    return null;
  }
  // Lo lleva hasta el mueble (donde hay una tarjeta del rompecabezas, un código...): "¡Vení! ¡Seguime!", camina hasta el
  // costado del mueble (por la plataforma o saltando) y ahí, señalándolo con el brazo, le dice la pista. Si el jefe o
  // Nabla lo asustan en el camino (se esconde), la pista queda para otra vez.
  const ERRAND = { near: 36, far: 260, timeout: 520, speed: 0.9 };
  function startErrand(T, h) {
    const f = h.f, nav = cast.nav;
    const seg = nav.segs.find(sg => nav.furnitureOn[sg.id].some(x => x.col === f.col && x.row === f.row));   // (otra copia del mueble)
    if (!seg || T.hurt || T.jump || cast.scene) return false;
    if (T.anticip) { T.anticip = 0; T.nextJump = null; T.legs = 'stand'; }              // iba a saltar: mejor no
    const sides = [8 * f.col - 9, 8 * (f.col + f.w) + 9].filter(x => x >= seg.x0 && x <= seg.x1);
    const x = sides.length ? sides.sort((a, b) => Math.abs(a - T.x) - Math.abs(b - T.x))[0] : clamp(8 * f.col + 4 * f.w, seg.x0, seg.x1);
    const d = hyp(x - T.x, seg.y - T.y);
    if (d < ERRAND.near || d > ERRAND.far || !goTo(T, seg.id, x, ERRAND.speed)) return false;
    T.errand = { h, x, seg: seg.id, until: an.frame + ERRAND.timeout };
    T.mode = 'lleva';
    T.hidden = null; T.hideBehind = null;
    sayCat('tuerca', 'tuerca_seguime', { life: 120 });
    onEvent({ type: 'cast-errand', obj: f.cat, x, seg: seg.id });
    return true;
  }
  function stepErrand(T) {
    const E = T.errand;
    if (T.hurt || T.mode === 'hide' || T.act || cast.scene) {
      T.errand = null;
      cast.visit.hinted.delete(E.h.f.row * 40 + E.h.f.col);
      return;
    }
    // El agente lo revisó mientras iban y el mueble ya no está: no hay nada que mostrar (ni que decir).
    if (an.isGone(E.h.f)) { T.errand = null; T.mode = 'idle'; T.pointStay = 0; return; }
    const there = T.seg === E.seg && Math.abs(T.x - E.x) < 1 && !T.route.length && !T.jump && !T.anticip;
    if (!there && an.frame < E.until) return;
    T.errand = null;
    const tg = hintTarget(T, E.h);
    pointAt(T, tg.x, tg.y, 400, true, tg.f);                 // ya lo señala mientras espera su turno para hablar
    T.pointStay = an.frame + 400;
    sayHint(T, E.h, true);
    onEvent({ type: 'cast-point', obj: E.h.f.cat, there });
  }
  function sayHint(T, h, stay = false) {
    const tg = hintTarget(T, h);
    return queue('tuerca', h.utt, {
      about: h.f || null,
      then: () => {
        // Señala el mueble (o la puerta) mientras habla; sin nada para señalar, el brazo para adelante.
        if (tg) pointAt(T, tg.x, tg.y, 160, tg.star, tg.f); else pointAt(T, T.x + 100 * (T.face || 1), T.y - 11, 90);
        T.pointStay = stay ? an.frame + 160 : 0;
        T.helpedAt = an.frame;
        cast.mem.hints++;
        cast.visit.hints++;
        // Tuerca se acuerda de lo que le dijo ("¿Te sirvió lo de la heladera?").
        if (h.f && h.f.cat) an.deed('pista', { obj: h.f.cat.slice('mueble_'.length), key: h.f.row * 40 + h.f.col }, ['tuerca']);
        if (h.f && h.f.content < 36) cast.visit.pieceHint = an.frame;
        onEvent({ type: 'cast-hint', text: h.utt.text });
        // El jefe lo pesca dando pistas (a veces): la escena "pillado".
        const C = centinelaPos();
        if (centinelaAwake() && C && hyp(C.x - T.x, C.y - T.y) < 170 && !cast.visit.scene && cast.rand() < 0.35) {
          cast.visit.sceneAt = -1;
          cast.visit.caught = an.frame + 40;
        }
      },
    });
  }
  cast.hint = () => cast.tuerca && giveHint(cast.tuerca, agentPos());

  // ---- cada cuadro de la sala ----
  m.addHook(CAST_HOOKS.init, () => { deactivate(); resetMemory(); cast.programs.clear(); cast.gang = an.gang = createGang(); });
  // Quién está en cada sala: cuando la torre de esta partida ya está armada (después de src/game/expansion.js y
  // src/game/android.js, que se instalan antes), con su semilla.
  m.addHook(TOWER.afterMap, () => pickHosts());
  m.addHook(CAST_HOOKS.roomSwitch, () => deactivate());
  // El programa con el que arranca cada robot (al entrar a la sala: A = comienzo, X = registro).
  m.addHook(CAST_HOOKS.robotInit, () => { cast.programs.set(m.cpu.x, m.cpu.a); });
  // La pantalla de la terminal (o la computadora de bolsillo) tapa la sala hasta que vuelve el bucle de la sala.
  m.addHook(CAST_HOOKS.terminal, () => { cast.away = true; });
  m.addHook(CAST_HOOKS.pocket, () => { cast.away = true; });
  // El rayo de Nabla le dio al agente: en la próxima revisión de choques del juego, la muerte de cuando lo toca un robot
  // (sólo si la opción "los robots no matan" está apagada: entonces $9517 todavía lee $D01E).
  m.addHook(CAST_HOOKS.collision, () => {
    if (cast.kill === null) return;
    const ok = an.frame - cast.kill <= 8 && ram[CAST_HOOKS.collision] === 0xAD;
    cast.kill = null;
    if (ok) m.cpu.pc = CAST_HOOKS.robotDeath;
  });
  // Cada cuadro de la sala: en el bucle de la sala, en los de revisar un mueble (searchFrames: mientras el agente
  // revisa, los robots del juego se mueven, y ellos también) y en los del ascensor (liftFrames), una vez por cuadro.
  let lastTick = -1;
  function tick() {
    if (m.framesDone === lastTick) return;
    lastTick = m.framesDone;
    const room = st.current;
    if (!room) return;
    cast.away = false;
    if (cast.room !== room) activate(room);
    syncLifts();
    const T = cast.tuerca, N = cast.nabla, V = cast.visit, f = an.frame;
    stepFlash();
    if (!anyone()) { cast.pending = []; an.castLock = false; return; }
    stepLater();
    const ag = agentPos(), awake = centinelaAwake(), C = centinelaPos();
    trackStill(ag);
    if (cast.glitch && f >= cast.glitch.until) endGlitch();
    // La siesta de la terminal: Nabla también es una máquina de Elvin y se duerme; Tuerca no (tiene una pila aparte)
    // y aprovecha: habla tranquilo y le da más pistas al agente.
    const siesta = !!an.sleepRoom && an.sleepRoom === room && ram[0x47] !== 0xFF;
    if (siesta !== cast.siesta) {
      cast.siesta = siesta;
      if (siesta) {
        if (N) { N.asleep = true; N.beam = null; if (N.hunt) endHunt(N); }
        if (cast.scene) endScene(false);
        if (T && !T.hurt) { T.mood = 'contento'; T.moodUntil = f + 200; T.hop = { t: 0, dur: 16 }; sayCat('tuerca', 'tuerca_siesta', { delay: 120 }); }
        V.siestaJoke = f + 420;
        // Chaveta y la barra se duermen si todavía son leales (napStep); el que ya no obedece (el menos leal, o un
        // liberado) se queda despierto y lo dice.
        const sleepless = ['chaveta', ...BARRA].filter(w => present(w) && !obeysSiesta(cast.gang, w))
          .sort((a, b) => (cast.gang.loyalty[a] ?? 1) - (cast.gang.loyalty[b] ?? 1));
        if (sleepless.length) sayCat(sleepless[0], sleepless[0] + '_desvelado', { delay: 70, life: 300 });
        onEvent({ type: 'cast-sleep', nabla: !!N, awake: sleepless });
      } else {
        // (Nabla noqueado por los liberados, src/game/freedom.js, sigue apagado hasta que se le pase.)
        if (N && !(N.knockedUntil > f)) { N.asleep = false; N.angryUntil = f + 220; if (cast.rand() < 0.6) sayCat('nabla', 'nabla_despierta', { delay: 40 }); }
        if (T && !T.hurt) { T.mood = 'miedo'; T.moodUntil = f + 150; }
        onEvent({ type: 'cast-wake', nabla: !!N });
      }
    }
    // Tuerca se ríe bajito de los dormidos (una vez por siesta).
    if (siesta && T && V.siestaJoke && f >= V.siestaJoke) {
      V.siestaJoke = 0;
      if (an.active && an.active.asleep) sayCat('tuerca', 'tuerca_ronca', { chat: true });
      else if (N) sayCat('tuerca', 'tuerca_pizza', { chat: true });
    }
    if (T && !T.hurt && f >= T.moodUntil && T.mood !== 'neutral') T.mood = 'neutral';

    // ---- Tuerca ----
    if (T) { tuercaGaze(T, ag); stepBody(T); }
    if (T && T.hurt) stepHurt(T);
    else if (T) {
      if (T.take) stepTake(T);
      // (duro del miedo, frozenUntil: mientras la barra lo acosa no decide nada: src/game/barra.js)
      else if (!T.jump && !T.anticip && f >= (T.frozenUntil || 0) && (f - T.decided >= 24 || (!T.route.length && T.goalX === T.x && T.mode !== 'help' && T.mode !== 'hide'))) { T.decided = f; decideTuerca(T, ag); }
      stepTuerca(T);
      if (T.errand) stepErrand(T);
      dropGonePoint(T);
      tuercaNotice(T, ag);
      // Contento: claves de sol chiquitas; enojado: vapor chiquito por los costados de la cabeza; con miedo, gotitas de
      // sudor que saltan de la cabeza.
      const hx = OX + T.x, hy = OY + T.y - 15;
      if (T.mood === 'contento' && !T.hidden && f >= (T.nextNote || 0)) { an.emit.note(hx + cast.rand.int(5) - 2, hy - 1, true); T.nextNote = f + 26 + cast.rand.int(20); }
      if (T.mood === 'enojado' && f >= (T.nextPuff || 0)) {
        T.side = -(T.side || 1);
        an.emit.puff(hx + T.side * 8, hy + 4, T.side, false, true);
        T.nextPuff = f + 8;
      }
      if ((T.mood === 'miedo' || T.mode === 'hide') && f % 24 === 0) {
        const side = (f / 24) & 1 ? 1 : -1, top = T.hidden ? OY + 8 * T.hidden.f.row - 4 : hy;
        an.emit.drop(hx + side * 6, top, side * 0.6, -0.9, { kind: 'sweat', life: 18 });
      }
      // El rayo de un robot le pasa por encima: herido.
      if (!T.jump && !T.hidden && ready('robot_zap', 300) && robotZapHits(T)) { mark('robot_zap'); hurtMember('tuerca', 'robot'); }
      if (!T.hurt && !ag.dead && !cast.scene) {
        const sameFloor = Math.abs(ag.feet - T.y) < 4;
        // El agente se le viene encima: "¡No me pises!" y un saltito para atrás.
        if (sameFloor && Math.abs(ag.cx - T.x) < 12 && !T.jump && !ag.jumping && f >= (T.duckUntil || 0) && ready('tuerca_susto', 500)) {
          mark('tuerca_susto');
          sayCat('tuerca', 'tuerca_susto', { life: 60 });
          T.hop = { t: 0, dur: 14 };
          const seg = cast.nav.segs[T.seg];
          goTo(T, T.seg, clamp(T.x + (T.x < ag.cx ? -24 : 24), seg.x0, seg.x1), 1.2);
          T.mood = 'miedo'; T.moodUntil = f + 60;
        }
        // Un robot en el piso del agente, cerca: le avisa; muchas veces, qué hace ese robot (lo distingue por su
        // programa: los que cazan, los que disparan, los que patrullan, los que vigilan).
        const danger = robots().find(r => Math.abs(r.row * 8 - 1 - ag.feet) < 6 && Math.abs(r.x - ag.cx) < 70 && Math.abs(r.x - ag.cx) > 18);
        if (danger && !cast.siesta && ready('tuerca_robot', 650)) {
          mark('tuerca_robot');
          const cat = danger.kind !== 'otro' && cast.mem.met && cast.rand() < 0.65 ? `tuerca_robot_${danger.kind}` : 'tuerca_robot';
          if (sayCat('tuerca', cat, { life: 60, then: () => pointAt(cast.tuerca, danger.x, danger.row * 8 - 12, 100) })) T.helpedAt = f;
        }
        // El agente se queda mirando un mueble: le cuenta qué es, de qué color y para qué sirve (una vez por mueble).
        const fz = !ag.jumping && !ag.falling ? furnitureByAgent(ag) : null;
        if (fz !== (V.nearF && V.nearF.f)) V.nearF = fz ? { f: fz, since: f, will: cast.rand() < 0.55 } : null;
        if (V.nearF && V.nearF.will && f - V.nearF.since >= 60 && cast.mem.met && !V.described.has(fz) && ready('tuerca_objeto', 900)
          && hyp(ag.cx - T.x, ag.feet - T.y) < 150) {
          mark('tuerca_objeto');
          describeFor('tuerca', fz, !!T.hidden || awake);
        }
        // Cerca de la terminal: si el jefe está, primero ruega él; después Tuerca le susurra que la use.
        const term = cast.info.furniture.find(x => x.type === TERMINAL && x.floor === Math.round((ag.feet + 1) / 8)
          && Math.abs(ag.cx - (8 * x.col + 12)) < 28);
        if (term && ready('tuerca_terminal', 900) && (awake || cast.rand() < 0.5)) { mark('tuerca_terminal'); sayCat('tuerca', 'tuerca_terminal', { delay: awake ? 110 : 20, life: 200, then: () => pointAt(cast.tuerca, 8 * term.col + 12, 8 * term.row + 4, 120) }); }
        // El jefe cerca: miedo.
        if (awake && C && hyp(C.x - T.x, C.y - (T.y - 8)) < 64 && ready('tuerca_miedo', 900)) {
          mark('tuerca_miedo'); T.mood = 'miedo'; T.moodUntil = f + 120; sayCat('tuerca', 'tuerca_miedo', { life: 80 });
        }
        // Nabla cerca: le da miedo (y si ya le disparó, se acuerda).
        if (N && !N.asleep && hyp(N.x - T.x, N.y - T.y) < 52 && ready('tuerca_nabla', 2400)) {
          mark('tuerca_nabla'); T.mood = 'miedo'; T.moodUntil = f + 100;
          sayCat('tuerca', cast.mem.zapped ? 'tuerca_recuerda' : 'tuerca_nabla', { life: 90 });
          N.lookAt = { until: f + 70, pos: () => (cast.tuerca ? tuercaCenter(cast.tuerca) : null) };
        }
        // El jefe lo ve al lado del agente: lo reta, y Tuerca se disculpa y se esconde.
        if (awake && C && Math.abs(T.x - ag.cx) < 48 && sameFloor && hyp(C.x - T.x, C.y - T.y) < 150 && ready('centinela_tuerca', 1800) && cast.rand() < 0.02) {
          mark('centinela_tuerca');
          sayCat('centinela', 'centinela_tuerca', { then: () => { sayCat('tuerca', 'tuerca_miedo', { life: 120 }); if (cast.tuerca && !cast.tuerca.hurt) hide(cast.tuerca, centinelaPos() || ag); } });
        }
        // Pistas: lejos del jefe, o en voz baja desde atrás de un mueble.
        const dC = awake && C ? hyp(C.x - T.x, C.y - T.y) : Infinity;
        const safe = cast.siesta || (T.mode === 'hide' ? !!T.hidden && dC > 40 : dC > 90);
        if (f >= T.nextHint && safe) {
          if (!cast.mem.presented && !awake) { if (V.tuercaSaw && !T.take) startScene('presentacion_tuerca'); }
          else if (!V.greeted && cast.mem.met && !awake && cast.rand() < 0.6) { V.greeted = true; sayCat('tuerca', 'tuerca_saludo', { chat: true }); }
          else giveHint(T, ag);
          V.greeted = true;
          T.nextHint = f + (cast.siesta ? 420 + cast.rand.int(200) : 700 + cast.rand.int(400));
        }
      }
    }

    // ---- Nabla ----
    if (N) {
      stepNabla(N, ag);
      stepEye(N, ag);
      stepBeam(N);
      stepScan(N);
      decideNabla(N, ag);
      if (f < N.angryUntil && !N.asleep && f >= N.nextPuff) {
        N.side = -(N.side || 1);
        an.emit.puff(OX + N.x + N.side * 10, OY + N.y - 10, N.side, true);
        N.nextPuff = f + 9;
      }
      if (!N.asleep && !ag.dead && !cast.scene) {
        // Al entrar, antes que nadie, lo escanea (la mira roja: es el humano, no uno de los robots): la primera vez en la
        // partida no figura en sus registros ("Humano. No registrado.", con un "¿bip?"), salvo que el jefe ya le haya
        // pasado la cara ("Centinela te describió. Coincide."); después lo reconoce ("Te recuerdo.", "bip-bip") o se
        // acuerda de algo que le vio hacer.
        if (!V.seen && f - V.enter >= 30) {
          V.seen = true;
          if (cast.mem.metNabla && !knows(an.mind, 'nabla')) meet(an.mind, 'nabla', null, f);
          const mm = meet(an.mind, 'nabla', room.number, f);
          V.nablaFirst = mm.first;
          startScan(N, { kind: 'agent' }, 60);
          let utt;
          if (mm.first) utt = an.withSfx(an.pickFrom(mm.heard ? 'nabla_oyo' : 'nabla_desconocido'), mm.heard ? 'conocido' : 'desconocido');
          else {
            const d = cast.rand() < 0.4 ? an.recallLine('nabla') : null;
            utt = an.withSfx(d || an.pickFrom(cast.rand() < 0.6 ? 'nabla_reconoce' : 'nabla_ve'), 'conocido');
          }
          cast.mem.metNabla = true;
          queue('nabla', utt, { delay: 20, life: 200, keep: true });
          onEvent({ type: 'cast-recognize', who: 'nabla', first: mm.first, heard: mm.heard });
          // Un soplo de la banda que todavía no le llegó al jefe: "Informe recibido." y el contrato.
          if (an.mind.reports.length) { an.mind.reports = []; queue('nabla', an.pickFrom('nabla_soplo'), { delay: 150 }); contract(N); }
        }
        // El más inteligente: se adelanta a lo que vas a hacer ("Predicción: vas a revisar.").
        const nz = furnitureByAgent(ag);
        if (nz !== (V.nNear && V.nNear.f)) V.nNear = nz ? { f: nz, since: f } : null;
        if (V.nNear && f - V.nNear.since === 40 && ready('nabla_plan', 1500) && cast.rand() < 0.35) sayCat('nabla', 'nabla_plan', { cool: 1500, life: 90 });
        // Escanea otras cosas: un robot (la mira celeste: "Unidad propia.") o el mueble que el agente tiene al lado (la
        // amarilla: qué es, de qué color y para qué sirve, en dos frases).
        if (!N.scan && !N.beam && N.mode !== 'hunt' && f >= N.nextScan && f - V.enter > 300) {
          N.nextScan = f + 700 + cast.rand.int(600);
          const fz = furnitureByAgent(ag);
          if (fz && fz.cat && !V.described.has(fz) && cast.rand() < 0.6) {
            if (startScan(N, { kind: 'object', f: fz }, 50)) describeFor('nabla', fz);
          } else {
            const r = nearestRobot(N);
            if (r && startScan(N, { kind: 'robot', sprite: r.sprite }, 40) && cast.rand() < 0.35) sayCat('nabla', 'nabla_robot', { delay: 30, life: 90 });
          }
        }
        // El jefe se acuerda de la vez que lo reprogramó.
        if (!V.recalled && awake && cast.mem.glitched && f - V.enter >= 120) {
          V.recalled = true;
          if (cast.rand() < 0.5) sayCat('centinela', 'centinela_recuerda');
        }
        // El agente se le viene encima: entrecierra el ojo y lo frena con una palabra (no retrocede).
        if (hyp(ag.cx - N.x, ag.cy - N.y) < NABLA_CLOSE) {
          N.squintUntil = f + 60;
          if (ready('nabla_cerca', 600)) { mark('nabla_cerca'); sayCat('nabla', 'nabla_cerca', { life: 150 }); }
        }
        if (f - V.enter > 600 && ready('nabla_frase', 1800) && cast.rand() < 0.004) sayCat('nabla', 'nabla_frase', { cool: 1800, life: 60 });
        // Sin el jefe mirando, el segundo deja ver que quiere su puesto.
        if (!awake && f - V.enter > 500 && ready('nabla_manda', 3000) && cast.rand() < 0.003) sayCat('nabla', 'nabla_manda', { cool: 3000, life: 60 });
        // El jefe le habla y Nabla no contesta (o casi): lo mira, y al jefe le corre una gotita de sudor.
        if (awake && f - V.enter > 400 && ready('centinela_nabla', 2700) && cast.rand() < 0.003) {
          mark('centinela_nabla');
          sayCat('centinela', 'centinela_nabla', {
            then: () => {
              if (!cast.nabla) return;
              cast.nabla.lookAt = { until: an.frame + 120, pos: () => centinelaPos() };
              later(70, () => { const h = an.headPos(); if (h) an.emit.drop(h.x + 8, h.y + 6, 0.4, -0.6, { kind: 'sweat', life: 20 }); });
              if (cast.rand() < 0.5) queue('nabla', lineLike('nabla_frase', 1 + cast.rand.int(2), 5), { delay: 60 });
            },
          });
        }
      }
    }
    // Un reporte para Elvin cada tanto, con el equipo en la sala.
    if (awake && !an.forced && !cast.scene && f - V.enter > 900 && ready('reporte', 3000) && cast.rand() < 0.002) {
      mark('reporte');
      queue('centinela', lineLike('reporte', cast.rand() < 0.5 ? 0 : 3, 4));
    }
    for (const r of cast.rings) r.t++;
    cast.rings = cast.rings.filter(r => r.t < 16);

    // ---- lo que falta en los muebles (lo que no vieron llevarse: estaban heridos, dormidos o no estaban) ----
    if (f % 30 === 0) {
      const furniture = an.roomInfo(room).furniture;
      if (T && !T.hurt) {
        const gone = observe(an.mind, 'tuerca', room.number, furniture);
        const u = gone.length && cast.mem.met && an.objectLineFor('falta_' + gone[0].was, gone[0].f, 'tuerca');
        if (u) queue('tuerca', u, { life: 200 });
      }
      if (N && !N.asleep) {
        const gone = observe(an.mind, 'nabla', room.number, furniture);
        const u = gone.length && an.objectLineFor('falta_' + gone[0].was, gone[0].f, 'nabla');
        if (u) { queue('nabla', u, { life: 200 }); N.angryUntil = f + 120; }
      }
    }

    // ---- donde estaba un mueble que ya no está (lo revisó y el juego lo borró): se acuerdan de qué era y qué tenía ----
    const gz = goneByAgent(ag);
    if (gz !== (V.goneNear && V.goneNear.f)) V.goneNear = gz ? { f: gz, since: f } : null;
    if (V.goneNear && f - V.goneNear.since === 50 && !V.goneSaid.has(gz) && !cast.scene) {
      const had = hadInside(an.mind, room.number, gz);
      const who = !had ? null : T && !T.hurt && cast.mem.met ? 'tuerca' : N && !N.asleep ? 'nabla' : awake ? 'centinela' : null;
      const u = who && an.objectLineFor('tenia_' + had.kind, gz, who);
      if (u) { V.goneSaid.add(gz); queue(who, T && T.hidden && who === 'tuerca' ? { ...u, cat: 'pista_oculta' } : u, { life: 250 }); }
    }

    // ---- la banda (src/game/crew.js) ----
    for (const fn of cast.extra.steps) fn(ag);
    // ---- la pandilla ----
    stepGang(ag);

    // ---- escenas ----
    // (Las escenas esperan a que se digan las frases de cuando lo vieron por primera vez: keep.)
    if (!cast.scene && !ag.dead && !cast.siesta && !an.forced && !(T && T.hurt) && !an.firstWords() && !firstLines()) {
      if (V.caught && f >= V.caught && !an.busy()) { V.caught = 0; startScene('pillado'); }
      else if (V.sceneAt >= 0 && f >= V.sceneAt && !V.scene && !an.script && f - cast.mem.lastScene >= 1500) {
        V.sceneAt = -1;
        const kind = chooseScene();
        if (kind) startScene(kind);
      }
    }
    stepScene(ag);
    stepPending();
  }
  m.addHook(CAST_HOOKS.roomLoop, tick);
  for (const at of [...CAST_HOOKS.searchFrames, ...CAST_HOOKS.liftFrames]) m.addHook(at, tick);
  // Qué escena va con quiénes están en la sala (la primera vez con cada combinación, siempre; después, a veces).
  function chooseScene() {
    const C = centinelaAwake(), T = !!cast.tuerca, N = !!(cast.nabla && !cast.nabla.asleep), M = cast.mem;
    const combo = (C ? 'C' : '') + (T ? 'T' : '') + (N ? 'N' : ''), V = cast.visit;
    // Centinela liberado: sus escenas de liberado (con Tuerca, ahora del mismo lado; con Nabla, que ya no lo manda).
    if (C && freedC()) {
      const kind = { CTN: 'libre_trio', CT: 'libre_tuerca', CN: 'libre_nabla' }[combo];
      if (T && (!V.tuercaSaw || cast.tuerca.take)) { V.sceneAt = an.frame + 60; return null; }
      if (T && !M.presented) return 'presentacion_tuerca';                 // (Tuerca se presenta solo)
      if (!kind) return null;
      const first = !M.combos.has('libre' + combo);
      M.combos.add('libre' + combo);
      return first || cast.rand() < 0.5 ? kind : null;
    }
    // Primero lo tiene que ver (la doble toma) y después se presenta.
    if (T && (!V.tuercaSaw || cast.tuerca.take)) { V.sceneAt = an.frame + 60; return null; }
    if (T && !C && !M.presented) return 'presentacion_tuerca';
    // La primera vez que Nabla o Tuerca ven al agente con el jefe en la sala, el jefe se lo presenta ("Nabla, ese es el
    // intruso del que te hablé"; a Tuerca le ordena vigilarlo, y Tuerca saluda al agente en un aparte).
    if (C && N && V.nablaFirst && !M.chisme && an.mind.who.centinela.meetings >= 2) { M.chisme = true; return 'chisme'; }
    if (C && T && V.tuercaFirst && !M.chismeTuerca) { M.chismeTuerca = true; return 'chisme_tuerca'; }
    // En otra sala, Tuerca se acuerda de sus primeras lágrimas (con Nabla, y el jefe si está).
    if (T && N && M.cried && M.criedRoom !== cast.room.number && !M.tears) { M.tears = true; return 'lagrimas'; }
    // Las escenas de la familia con la banda (src/game/crew.js).
    for (const fn of cast.extra.scenes) { const k = fn(); if (k) return k; }
    const dice = cast.rand();
    const kinds = {
      CTN: dice < 0.35 ? 'trio' : dice < 0.5 ? 'suficiente' : dice < 0.68 ? 'retruco'
        : ['orden', 'mando', 'nabla_tuerca'][cast.rand.int(3)],
      CT: 'orden', CN: 'mando', TN: 'nabla_tuerca',
    };
    const kind = kinds[combo];
    if (!kind) return null;
    const first = !M.combos.has(combo);
    M.combos.add(combo);
    return first || cast.rand() < 0.5 ? kind : null;
  }

  // ---- dibujo ----
  // Se ve mientras se ve la sala (también en la animación de la muerte, aunque el bucle de la sala esté parado); no en la
  // terminal, en la computadora de bolsillo ni en el ascensor.
  const showing = () => cast.room && !cast.away && !(m.terminal && m.terminal.active);
  // Una línea (dash: un punto cada tantos, para la mira).
  function line(frame, x0, y0, x1, y1, c, dash = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 600; n++) {
      if (n % dash === 0 && x0 >= 0 && x0 < 320 && y0 >= 0 && y0 < 200) frame[(y0 + OY) * W + x0 + OX] = c;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function zigzag(frame, x0, y0, x1, y1, seed, colors, thick = false) {
    const n = 7, pts = [[x0, y0]];
    const dx = x1 - x0, dy = y1 - y0, len = hyp(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    let s = seed >>> 0;
    for (let i = 1; i < n; i++) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      const off = ((s >>> 16) % 7) - 3;
      pts.push([x0 + dx * i / n + nx * off, y0 + dy * i / n + ny * off]);
    }
    pts.push([x1, y1]);
    for (let i = 0; i < n; i++) {
      line(frame, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], colors[0]);
      if (thick) line(frame, pts[i][0] + 1, pts[i][1], pts[i + 1][0] + 1, pts[i + 1][1], colors[1]);
    }
  }
  function drawBeam(frame, N) {
    const B = N.beam;
    if (!B || !N.eye) return;
    const e = N.eye;
    if (B.kind === 'attack') {
      // La mira: una línea de puntos roja que titila hasta donde va a disparar; después, el rayo grueso.
      if (B.t < ATTACK.charge) { if ((B.t >> 2) & 1) line(frame, e.x, e.y, B.aim.x, B.aim.y, 2, 3); return; }
      if (B.t >= ATTACK.charge + ATTACK.fire) return;
      const hot = (B.t >> 1) & 1;
      zigzag(frame, e.x, e.y, B.aim.x, B.aim.y, B.seed + (B.t >> 1) * 7919, hot ? [7, 2] : [2, 7], true);
      return;
    }
    if (B.t < CHARGE) return;
    const end = B.kind === 'tuerca' ? TUERCA_END : BEAM_END - 6;
    if (B.t > end) return;
    let tx, ty;
    if (B.kind === 'robot') { const r = robotPos(B.sprite); if (!r) return; tx = r.x; ty = r.y; }
    else if (B.kind === 'centinela') { const c = centinelaPos(); if (!c) return; tx = c.x; ty = c.y; }
    else if (B.kind === 'tuerca' && cast.tuerca) {
      // El rayo no entra: rebota contra Tuerca (se corta antes de tocarlo y tiembla).
      tx = cast.tuerca.x; ty = cast.tuerca.y - 9;
      const k = 0.85 + 0.1 * Math.sin(B.t / 2);
      tx = e.x + (tx - e.x) * k; ty = e.y + (ty - e.y) * k;
    } else return;
    zigzag(frame, e.x, e.y, tx, ty, B.seed + (B.t >> 1) * 7919, [(B.t >> 1) & 1 ? 1 : 3, 3]);
  }
  function drawRings(frame) {
    for (const r of cast.rings) {
      const p = robotPos(r.sprite);
      if (!p) continue;
      const rad = 3 + r.t * 0.8, c = r.t < 5 ? 1 : r.t < 10 ? 3 : 14;
      for (let a = 0; a < 32; a++) {
        const x = Math.round(p.x + rad * Math.cos(a * Math.PI / 16)), y = Math.round(p.y + rad * Math.sin(a * Math.PI / 16));
        if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c;
      }
    }
  }
  m.overlays.push(frame => {
    if (!showing()) return;
    for (const fn of cast.extra.draws) fn(frame, 'under');                             // (los que se esconden detrás de Nabla)
    if (cast.nabla) { drawNabla(frame, cast.nabla); drawBeam(frame, cast.nabla); drawScan(frame, cast.nabla); }
    drawRings(frame);
    for (const fn of cast.extra.draws) fn(frame, 'back');
    if (cast.tuerca) drawTuerca(frame, cast.tuerca);
    for (const fn of cast.extra.draws) fn(frame, 'front');
  });
  // Las "Z" de la siesta (src/game/terminal.js) salen también de Nabla dormido (en coordenadas de la imagen) y de los de
  // la banda que duermen.
  cast.sleepers = () => (showing() ? [
    ...(cast.nabla && cast.nabla.asleep ? [{ x: OX + Math.round(cast.nabla.x) + 4, y: OY + Math.round(cast.nabla.y + cast.nabla.sink) - 10 }] : []),
    ...cast.extra.sleepers.flatMap(fn => fn()),
  ] : []);
  // Lo que usa la banda (src/game/crew.js): caminar y esconderse como Tuerca, hablar por turnos, las escenas y dónde
  // están los demás.
  cast.kit = {
    OX, OY, W, hyp, clamp, hash2, drawnAt, tuercaBox, tuercaPerch, memberAt, watched, watchedBy, hurtMember, offense, agentPos, centinelaPos, centinelaAwake, nablaEye, tuercaCenter, robots, nearestRobot,
    segAt, goTo, route, stepWalker: stepTuerca, hide, peekAmount, coverage, queue, sayCat, say, startScene, ready, mark,
    later, present, furnitureByAgent, describeFor, lineOf, draw1, beginHunt, showing, line, contract, hurtTuerca,
    noteTalk, muted, memberHead, inRoom, respond, arc: (xa, ya, xb, yb, hs) => cast.nav.arc(xa, ya, xb, yb, hs), napStep,
    lifts, liftNeed, startLiftHelp, stepLiftHelp, tryLiftHelp, walkers, onLift, pointAt, goodies, isFriend,
  };
  installEmotes(m, an, cast, { onEvent });
  return cast;
}
