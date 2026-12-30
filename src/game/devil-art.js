// Los diablitos (modificación pedida por el usuario: NO es parte del juego original): Chaveta (src/game/crew.js) y la
// barra de Bulón (src/game/barra.js). Todos tienen el mismo cuerpo de diablito (7 columnas de píxeles dobles, 14 x 16,
// sin cuernos ni tridente: la barbita, las orejas en punta, los ojos de gato, la cola con punta de flecha); a cada uno
// lo distinguen el color de la piel, el sombrero y la cara (las cejas de siempre, la boca, el bigote, las pestañas).
//
// Agacharse (le saltan por arriba): baja la cabeza, metida entre los hombros (hasta 3 píxeles), cierra los ojos y se
// tapa con los brazos; los pies no se mueven. Con otro parado arriba de la cabeza (la torre), la cabeza baja un píxel
// por el peso.
//
// Señalar ("¡ese, jefe!"): con una manito que flota sola, sin brazo, como Tuerca (src/game/hands.js): la mirada primero,
// la anticipación (se agacha un píxel), el golpe que se pasa y se asienta (el cuerpo se inclina hacia allá y el otro
// brazo se va para atrás), los toquecitos y, si se sabe cuándo termina (pointUntil), la vuelta al hombro.

import { aimPose, handKind, drawHand, AIM } from './hands.js';

export const DEVIL_ART = [
  '.......',
  '.......',
  '.HHHHH.',
  'HHHHHHH',
  'HHHHHHH',
  'HHHHHHH',
  'HHHHHHH',
  '.HHHHH.',
  '..HgH..',
  '.bbgbb.',
  '.bbbbb.',
  '.bbbbb.',
  '.bbbbb.',
  '..HHH..',
];
export const DEVIL_W = 14, DEVIL_H = 16;
export const HEAD_ROWS = 9;                 // las filas 0 a 8 son la cabeza (con la barbita); de la 9 para abajo, el cuerpo
// Brazos (columna, fila de píxeles dobles), del color de la piel.
export const ARMS = {
  down: [[0, 10], [0, 11], [6, 10], [6, 11]],
  rub: [[1, 10], [2, 10], [4, 10], [5, 10]],                        // se frota las manos (está tramando algo)
  up: [[0, 9], [-1, 8], [-1, 7], [6, 9], [7, 8], [7, 7]],           // ¡drama!
  // ¡Ese, jefe!: la mano que señala flota sola (drawDevil, src/game/hands.js); queda el otro brazo (en el golpe del
  // gesto, un poco para atrás: pointRb, pointLb).
  pointR: [[0, 10], [0, 11]],
  pointL: [[6, 10], [6, 11]],
  pointRb: [[0, 10], [-1, 11]],
  pointLb: [[6, 10], [7, 11]],
  crossed: [[1, 10], [2, 11], [4, 11], [5, 10]],                    // de guardia
  forehead: [[0, 9], [1, 8], [2, 7], [6, 10], [6, 11]],             // la mano en la frente (se desmaya)
  // La risa malvada: los puños arriba y abiertos, en dos tiempos (los sacude de contento).
  cackleA: [[0, 9], [-1, 8], [-1, 7], [6, 9], [7, 8], [7, 7]],
  cackleB: [[0, 9], [-1, 9], [-2, 8], [6, 9], [7, 9], [8, 8]],
  // Tecleando en la terminal: las dos manos adelante, una arriba y la otra abajo.
  typeA: [[1, 10], [2, 9], [5, 10], [4, 10]],
  typeB: [[1, 10], [2, 10], [5, 10], [4, 9]],
  // La reverencia exagerada: un brazo cruzado sobre la panza y el otro abierto para atrás.
  bow: [[1, 11], [2, 11], [3, 11], [7, 9], [8, 8]],
  // El puño en alto, sacudiéndolo (enojado porque le saltaron por arriba).
  fistA: [[0, 10], [0, 11], [6, 9], [7, 8], [7, 7]],
  fistB: [[0, 10], [0, 11], [6, 9], [7, 9], [8, 8]],
  // Las manos en la cintura (el que manda, la sobradora).
  hips: [[0, 9], [-1, 10], [0, 11], [6, 9], [7, 10], [6, 11]],
  // Agachado: los brazos doblados arriba de la cabeza (que ya está baja), para taparse.
  cover: [[0, 9], [-1, 8], [-1, 7], [0, 6], [1, 5], [6, 9], [7, 8], [7, 7], [6, 6], [5, 5]],
  // Con otro arriba de la cabeza: las manos arriba, sosteniéndole los pies.
  hold: [[0, 9], [-1, 8], [-1, 7], [0, 6], [6, 9], [7, 8], [7, 7], [6, 6]],
  // Tira un beso: una mano a la boca (y la otra en la cintura).
  kiss: [[0, 9], [-1, 10], [0, 11], [6, 9], [6, 8], [5, 7]],
};
export const LEGS = { stand: [[2, 14], [4, 14], [2, 15], [4, 15]], walkA: [[1, 14], [5, 14], [1, 15], [5, 15]],
  walkB: [[2, 14], [4, 14], [3, 15]], jumpUp: [[2, 14], [4, 14]], jumpDown: [[1, 15], [5, 15]], squash: [[1, 15], [2, 15], [4, 15], [5, 15]] };

// Cómo es cada uno.
//  hat: el sombrero; top: la fila de arriba de todo (la del sombrero; 2 sin sombrero: la de la cabeza). Ahí se para el
//  que se le sube arriba.
//  brows: las cejas de siempre: 'malo' (la punta de adentro abajo), 'llano' (derechas y gruesas: el que manda),
//  'una' (una más alta que la otra: la sobradora), 'enojado' (fruncidas y gruesas), 'arriba' (bien arriba, de
//  payaso), 'preocupado' (la punta de adentro arriba).
//  mouth: 'diablo' (la sonrisa con dientes), 'bigote', 'labios', 'dientes' (apretados, de pesado), 'sonrisa' (abierta
//  de oreja a oreja), 'chica' (temblorosa).
export const LOOKS = {
  chaveta: { hat: null, top: 2, goatee: true, brows: 'malo', mouth: 'diablo' },
  bulon: { hat: 'galera', top: -5, goatee: true, brows: 'llano', mouth: 'bigote' },
  clavija: { hat: 'mono', top: -1, goatee: false, brows: 'una', mouth: 'labios', lashes: true, dress: true, blush: true, mole: true,
    earrings: true, sway: true },
  remache: { hat: 'gorra', top: -1, goatee: false, brows: 'enojado', mouth: 'dientes' },
  tornillo: { hat: 'helice', top: -3, goatee: false, brows: 'arriba', mouth: 'sonrisa' },
  perno: { hat: 'bombin', top: -2, goatee: false, brows: 'preocupado', mouth: 'chica' },
};
// Los colores de cada uno (el primero de cada lista que no sea el del fondo de la sala ni el de la piel). Los de la piel
// están elegidos para que, en cualquier fondo, los seis queden de colores distintos.
//  H la piel, b la panza (en Clavija, el vestido), g la barbita y el bigote, e los ojos, k las pezuñas; el sombrero:
//  hat, band (la cinta de la galera, el nudo del moño, el botón de la gorra, las rayas del gorrito), shine (el brillo
//  de la galera), s3 (la tercera raya del gorrito), prop (la hélice), lips (los labios).
const PALETTE = {
  chaveta: { H: [2, 9, 11], b: [10, 8, 9, 15], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], blush: [10, 8, 1] },
  bulon: { H: [4, 6, 11], b: [14, 15, 12], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], hat: [0, 11, 9], band: [2, 10, 7], shine: [11, 12, 15], blush: [10, 2, 1] },
  clavija: { H: [10, 7, 15], b: [4, 6, 14], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], hat: [1, 7, 13], band: [2, 4, 6], lips: [2, 4, 0],
    blush: [2, 4, 8], ring: [7, 1, 13] },
  remache: { H: [8, 9, 7], b: [7, 15, 10], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], hat: [6, 14, 11], band: [1, 14, 3], blush: [2, 10, 1] },
  tornillo: { H: [5, 13, 3], b: [13, 7, 15], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], hat: [2, 10, 8], band: [7, 1, 13], s3: [6, 14, 4], prop: [12, 15, 1], blush: [10, 2, 1] },
  perno: { H: [14, 3, 6], b: [1, 15, 13], g: [0, 11, 9], e: [7, 1, 13], k: [0, 11, 9], hat: [9, 11, 0], band: [0, 11, 12], blush: [10, 2, 1] },
};
export function devilColors(who, bg) {
  const P = PALETTE[who] || PALETTE.chaveta;
  const H = P.H.find(k => k !== bg) ?? P.H[0];
  const out = { H };
  for (const [k, list] of Object.entries(P)) if (k !== 'H') out[k] = list.find(c => c !== bg && c !== H) ?? list[0];
  return out;
}

// Cuánto baja la cabeza: agachado (le saltan por arriba), de a un píxel por cuadro hasta 3; con otro arriba, 1 más.
// Dormido (la siesta): cabecea despacio (1 o 2 píxeles).
export function headDrop(K, f) {
  const duck = f < (K.duckUntil || 0) ? Math.min(3, 1 + ((f - (K.duckAt ?? f)) >> 1)) : 0;
  const nod = K.asleep ? 1 + (((f + (K.tail || 0) * 17) % 96) < 48 ? 1 : 0) : 0;
  return duck + nod + (K.rider ? 1 : 0);
}
// Dónde se dibuja en este cuadro: la esquina de arriba a la izquierda del dibujo (con el salto, la risa, el temblor y
// lo que se asoma de su escondite; peek, de 0 a 1) y cuánto baja la cabeza, en coordenadas de la sala.
export function devilBox(K, f, peek = 0) {
  const cackling = f < (K.cackleUntil || 0);
  let dy = 0;
  if (K.hop) dy = -Math.round((K.hop.h || 6) * 4 * (K.hop.t / K.hop.dur) * (1 - K.hop.t / K.hop.dur));
  if (K.squash || K.anticip || (K.aimSide && f - (K.aimFrom || 0) < AIM.wind)) dy += 1;   // (y antes de señalar)
  if (f < (K.bowUntil || 0)) dy += 3;                                                   // la reverencia, de teatro
  if (cackling && !K.hop) dy -= (f >> 2) & 1;                                           // salta de la risa
  const sway = (LOOKS[K.who] || {}).sway && K.moving && !K.hop ? ((f >> 3) & 1 ? 1 : -1) : 0;  // mueve la cadera
  const wobble = K.rider && K.moving ? ((f >> 2) & 1) : sway;                            // camina con otro arriba
  const shake = K.mood === 'contento' && !K.hop ? (f & 2 ? 1 : 0) : K.mood === 'miedo' ? (f & 2 ? 1 : -1) : cackling ? (f >> 1) & 1 : wobble;
  const H2 = K.hidden;
  return {
    left: Math.round(K.x) - 7 + shake + (H2 && H2.style !== 'top' ? Math.round(peek * H2.out) : 0),
    top: Math.round(K.y) - 15 + dy - (H2 && H2.style === 'top' ? Math.round(peek * H2.out) : 0),
    head: headDrop(K, f),
  };
}
export const hatTop = K => { const L = LOOKS[K.who] || LOOKS.chaveta; return L.hat && !K.capOff ? L.top : 2; };
// Arriba de todo (de la cabeza o del sombrero): ahí se para el que se le sube (y, en Remache, el loro). y es la fila de
// los pies del que se sube.
export function devilHeadSpot(K, f, peek = 0) {
  const b = devilBox(K, f, peek);
  return { x: b.left + 7, y: b.top + b.head + hatTop(K) - 1 };
}

// Los sombreros: [fila, primera columna, última columna, color] relativos a la esquina del dibujo (sin la cabeza baja).
function hatRows(L, K, C, f, face) {
  const h = C.hat, b = C.band;
  switch (L.hat) {
    case 'galera':                                                                      // la galera de Bulón
      return [[-5, 3, 10, h], [-4, 3, 10, h], [-3, 3, 10, h], [-2, 3, 10, h], [-1, 3, 10, b], [0, 3, 10, h], [1, 0, 13, h],
        [-5, 4, 4, C.shine], [-4, 4, 4, C.shine], [-3, 4, 4, C.shine]];
    case 'mono':                                                                        // el moño de Clavija
      return [[-1, 3, 4, h], [-1, 9, 10, h], [0, 3, 5, h], [0, 6, 7, b], [0, 8, 10, h], [1, 3, 4, h], [1, 9, 10, h]];
    case 'gorra': {                                                                     // la gorra de Remache, con visera
      const visor = face > 0 ? [2, 12, 15, h] : [2, -2, 1, h];
      return [[-1, 6, 7, b], [0, 3, 10, h], [1, 2, 11, h], [2, 2, 11, h], visor];
    }
    case 'helice': {                                                                    // el gorrito con hélice de Tornillo
      const spin = K.moving || K.mood === 'contento' || K.hop || K.jump ? f >> 1 : f >> 3;
      const blade = [[2, 11], [4, 9], [6, 7], [4, 9]][spin & 3];
      return [[-3, blade[0], blade[1], C.prop], [-2, 6, 7, C.g], [-1, 4, 5, h], [-1, 6, 7, b], [-1, 8, 9, C.s3],
        [0, 3, 4, b], [0, 5, 6, C.s3], [0, 7, 8, h], [0, 9, 10, b], [1, 2, 3, h], [1, 4, 5, b], [1, 6, 7, C.s3], [1, 8, 9, h], [1, 10, 11, b]];
    }
    case 'bombin':                                                                      // el bombín de Perno
      return [[-2, 5, 8, h], [-1, 4, 9, h], [0, 3, 10, b], [1, 1, 12, h]];
    default: return [];
  }
}

// Dibuja a un diablito en la imagen (frame, con el borde: W de ancho y la sala en OX, OY). env: { f, OX, OY, W, base (la
// imagen del VIC-II, sin lo que se dibuja encima: el mueble que lo tapa), bg (el color del fondo), peek, talking }.
export function drawDevil(frame, K, C, env) {
  const { f, OX, OY, W, base, bg } = env;
  const L = LOOKS[K.who] || LOOKS.chaveta;
  // (Dormido por la siesta también cuenta como desmayado, pero duerme parado: ojos cerrados y cabeceando.)
  const asleep = !!K.asleep, fainted = (K.faintUntil || 0) > f && !asleep, cackling = f < (K.cackleUntil || 0);
  const H2 = K.hidden;
  const ducking = f < (K.duckUntil || 0);
  // Señalando (pointR, pointL): desde cuándo (para las fases del gesto) y hacia dónde; el cuerpo (menos las patas) se
  // inclina un píxel para allá.
  const pointing = !fainted && !ducking && !(f < (K.fistUntil || 0)) && !K.rider && (K.arms === 'pointR' || K.arms === 'pointL');
  const pSide = pointing ? (K.arms === 'pointR' ? 1 : -1) : 0;
  if (pSide !== (K.aimSide || 0)) { K.aimSide = pSide; K.aimFrom = f; }
  const aim = pSide ? { side: pSide, ...aimPose(f - K.aimFrom, f < (K.pointUntil || 0) ? K.pointUntil - f : Infinity) } : null;
  const { left: feetLeft, top, head: hd } = devilBox(K, f, env.peek || 0);
  const left = feetLeft + (aim ? aim.lean * pSide : 0);
  const fx0 = H2 ? 8 * H2.f.col : 0, fx1 = H2 ? 8 * (H2.f.col + H2.f.w) : 0, fy0 = H2 ? 8 * H2.f.row : 0, fy1 = H2 ? 8 * (H2.f.row + H2.f.h) : 0;
  const raw = (x, y, c) => {
    if (x < 0 || x >= 320 || y < 0 || y >= 200) return;
    const i = (y + OY) * W + x + OX;
    if (H2 && x >= fx0 && x < fx1 && y >= fy0 && y < fy1 && base[i] !== bg) return;     // el mueble, adelante
    frame[i] = c;
  };
  const hatOn = !!L.hat && !K.capOff;
  const drawHat = (ox, oy) => { if (hatOn) for (const [r, c0, c1, c] of hatRows(L, K, C, f, K.face || 1)) for (let x = c0; x <= c1; x++) raw(ox + x, oy + r, c); };
  const skinOf = ch => (ch === 'g' ? (L.goatee ? C.g : null) : ch === 'b' ? C.b : C.H);
  // Desmayado (o herido): tirado en el piso (el dibujo acostado), con la cola caída; el sombrero, al lado.
  if (fainted) {
    const x0 = Math.round(K.x), y0 = Math.round(K.y);
    for (let r = 0; r < DEVIL_ART.length; r++) for (let c = 0; c < 7; c++) {
      const ch = DEVIL_ART[r][c];
      if (ch === '.') continue;
      raw(x0 - 8 + r, y0 - 13 + c, skinOf(ch) ?? (r === 8 ? C.H : C.b));
    }
    for (let i = 1; i <= 5; i++) raw(x0 + 6 + i, y0 - 9 + (i >> 1), C.H);
    raw(x0 + 12, y0 - 8, C.H); raw(x0 + 12, y0 - 6, C.H);
    raw(x0 - 4, y0 - 10, 0); raw(x0 - 4, y0 - 8, 0);                                    // ojos en cruz
    if (hatOn) drawHat(x0 - 26, y0 - 1);
    return;
  }
  const dbl = (c, r, k) => { const l = r >= 14 ? feetLeft : left; raw(l + 2 * c, top + r, k); raw(l + 2 * c + 1, top + r, k); };
  // La cola, atrás del cuerpo: sale de la cintura del lado de atrás y se mueve como un látigo (riéndose, más rápido);
  // termina en una punta de flecha.
  const side = K.face > 0 ? -1 : 1, speed = cackling ? 2.2 : asleep ? 12 : 5, bx = left + (side < 0 ? 3 : 10), by = top + 12;
  let tx = bx, ty = by;
  for (let i = 1; i <= 7; i++) {
    tx = bx + side * i;
    ty = by - Math.round(i * 0.8 + Math.sin(f / speed + i * 0.8 + (K.tail || 0)) * (0.6 + i * 0.25));
    raw(tx, ty, C.H);
  }
  for (const [ax, ay] of [[0, -2], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]]) raw(tx + ax, ty + ay - 1, C.H);
  // El cuerpo y, encima, la cabeza (agachado, más abajo: metida entre los hombros).
  for (let r = HEAD_ROWS; r < DEVIL_ART.length; r++) for (let c = 0; c < 7; c++) {
    const ch = DEVIL_ART[r][c];
    if (ch !== '.') dbl(c, r, skinOf(ch) ?? C.b);
  }
  if (L.dress) for (const y of [top + 11, top + 12]) { raw(left + 1, y, C.b); raw(left + 12, y, C.b); }   // la pollera
  const T = top + hd;                                                                   // la cabeza
  for (let r = 0; r < HEAD_ROWS; r++) for (let c = 0; c < 7; c++) {
    const ch = DEVIL_ART[r][c];
    if (ch !== '.') dbl(c, T - top + r, skinOf(ch) ?? C.H);
  }
  if (L.goatee) raw(left + 7, T + 10, C.g);                                            // la punta de la barbita
  // Las orejas en punta.
  raw(left - 1, T + 4, C.H); raw(left - 2, T + 3, C.H); raw(left + 14, T + 4, C.H); raw(left + 15, T + 3, C.H);
  // Los ojos: amarillos, con la pupila finita (una raya negra, de gato) hacia donde mira; riéndose, los entrecierra (el
  // ojo de malo); agachado, los aprieta. Las cejas, las de cada uno; con miedo o drama, preocupadas; enojado, fruncidas.
  // (Señalando, la mirada va primero a lo que señala y cada tanto al que escucha.)
  const g = K.gaze, closed = ducking || asleep || (!!g && g.closure >= 0.5);
  // Mirando a alguien a propósito (eyeAt, src/game/amor.js): la pupila va hacia él; revoleando los ojos (roll), arriba.
  const at = !asleep && K.eyeAt && f < K.eyeAt.until && Number.isFinite(K.eyeAt.x) ? K.eyeAt : null;
  const lx = aim && aim.look === 'blanco' ? pSide : at ? (Math.abs(at.x - K.x) < 3 ? 0 : Math.sign(at.x - K.x))
    : g ? (Math.abs(g.ex) < 0.34 ? 0 : Math.sign(g.ex)) : 0;
  const worried = !asleep && ['miedo', 'drama', 'triste', 'desamor', 'timido'].includes(K.mood);
  const brows = asleep ? 'llano' : f < (K.browUntil || 0) ? 'arriba' : worried ? 'preocupado'
    : K.mood === 'enojado' || K.mood === 'celoso' ? 'enojado' : L.brows;
  const wink = f < (K.winkUntil || 0);
  // Lo que sienten, con los ojitos (src/game/amor.js): enamorados (o flechados por Clavija, smitten), un corazoncito que
  // late; tímidos, celosos o con el corazón roto, el párpado a media asta (tímido y roto, la mirada al piso; celoso, de
  // reojo hacia el que mira).
  const love = !asleep && !cackling && (K.mood === 'enamorado' || f < (K.smitten || 0));
  const half = !asleep && !cackling && ['timido', 'celoso', 'desamor'].includes(K.mood);
  const roll = !!(at && at.roll) && !cackling;
  for (const [ex, inner, k] of [[left + 3, 1, 0], [left + 10, -1, 1]]) {
    const ey = T + 4;
    if (closed || (wink && k === 1)) { for (let x = -1; x <= 1; x++) raw(ex + x, ey + 1 - (wink && !closed && x === 0 ? 1 : 0), 0); }
    else if (love) {
      const hc = (f >> 4) & 1 ? 10 : 2;
      for (let x = -1; x <= 1; x++) { raw(ex + x, ey, x ? hc : C.e); raw(ex + x, ey + 1, x ? C.e : hc); }
    } else if (half) {
      for (let x = -1; x <= 1; x++) raw(ex + x, ey + 1, C.e);
      raw(ex + (K.mood === 'celoso' || at ? lx : 0), ey + 1, 0);
    } else {
      const rows = cackling ? [ey + 1] : [ey, ey + 1];
      for (const y of rows) { for (let x = -1; x <= 1; x++) raw(ex + x, y, C.e); if (!roll || y === ey) raw(ex + (roll ? 0 : lx), y, 0); }
    }
    const b0 = (cackling ? ey : ey - 1) - 1;
    if (brows === 'malo') { raw(ex - inner, b0, 0); raw(ex, b0, 0); raw(ex + inner, b0 + 1, 0); }
    else if (brows === 'preocupado') { raw(ex - inner, b0 + 1, 0); raw(ex, b0, 0); raw(ex + inner, b0, 0); }
    else if (brows === 'enojado') { raw(ex - inner, b0 - 1, 0); raw(ex, b0, 0); raw(ex + inner, b0 + 1, 0); raw(ex, b0 - 1, 0); raw(ex + inner, b0, 0); }
    else if (brows === 'arriba') { raw(ex - 1, b0 - 1, 0); raw(ex, b0 - 2, 0); raw(ex + 1, b0 - 1, 0); }
    else if (brows === 'una') { const up = k === 0 ? 1 : 0; raw(ex - 1, b0 - up, 0); raw(ex, b0 - up - (up ? 1 : 0), 0); raw(ex + 1, b0 - up, 0); }
    else { raw(ex - 1, b0, 0); raw(ex, b0, 0); raw(ex + 1, b0, 0); raw(ex - 1, b0 - 1, 0); raw(ex, b0 - 1, 0); raw(ex + 1, b0 - 1, 0); }   // 'llano'
    // Las pestañas: dos píxeles en la punta de afuera de cada ojo.
    if (L.lashes && !closed) { const o = ex - 2 * inner; raw(o, ey, 0); raw(o - inner, ey - 1, 0); raw(ex - inner, ey - 1, 0); raw(o - inner, ey - 2, 0); }
  }
  const blushing = L.blush || f < (K.blushUntil || 0) || K.mood === 'timido' || K.mood === 'enamorado';
  if (blushing && C.blush !== undefined) for (const x of [left + 1, left + 2, left + 11, left + 12]) raw(x, T + 6, C.blush);
  if (L.mole) raw(left + 10, T + 8, 0);
  if (L.earrings) { raw(left - 1, T + 5, C.ring); raw(left - 1, T + 6, C.ring); raw(left + 14, T + 5, C.ring); raw(left + 14, T + 6, C.ring); }
  // La boca: hablando o contento, más abierta; riéndose, la boca grande que se abre y se cierra ("¡JA-JA!"); con miedo,
  // temblando.
  const my = T + 7, talking = !asleep && !!env.talking && (f & 4);
  const open = asleep ? false : cackling ? (f >> 2) & 1 : K.mood === 'contento' || talking;
  if (worried || L.mouth === 'chica') {
    for (let x = 5; x < 9; x++) raw(left + x, my + ((x + (f >> 2)) & 1), 0);
    if (talking) { raw(left + 6, my + 1, 0); raw(left + 7, my + 1, 0); }
  } else if (L.mouth === 'bigote') {                                                    // el bigote del que manda
    for (let x = 4; x < 10; x++) raw(left + x, my - 1, C.g);
    raw(left + 3, my, C.g); raw(left + 10, my, C.g);
    if (open) { raw(left + 6, my + 1, 0); raw(left + 7, my + 1, 0); } else { raw(left + 6, my, 0); raw(left + 7, my, 0); }
  } else if (L.mouth === 'labios' && f < (K.kissUntil || 0)) {                         // el beso: la boca redonda
    raw(left + 6, my - 1, C.lips); raw(left + 7, my - 1, C.lips); raw(left + 5, my, C.lips); raw(left + 8, my, C.lips);
    raw(left + 6, my, 0); raw(left + 7, my, 0); raw(left + 6, my + 1, C.lips); raw(left + 7, my + 1, C.lips);
  } else if (L.mouth === 'labios') {                                                    // los labios pintados
    for (let x = 5; x < 9; x++) raw(left + x, my, C.lips);
    raw(left + 4, my - 1, C.lips); raw(left + 9, my - 1, C.lips);                        // la media sonrisa sobradora
    if (open) { raw(left + 6, my + 1, 0); raw(left + 7, my + 1, 0); }
  } else if (L.mouth === 'dientes') {                                                   // los dientes apretados
    for (let x = 4; x < 10; x++) { raw(left + x, my, 1); raw(left + x, my + 1, 0); }
    raw(left + 3, my + 1, 0); raw(left + 10, my + 1, 0);
    if (open) for (let x = 4; x < 10; x += 2) raw(left + x, my, 0);
  } else {                                                                              // 'diablo' y 'sonrisa'
    const wide = L.mouth === 'sonrisa';
    raw(left + 3, my - 1, 0); raw(left + 10, my - 1, 0);
    for (let x = 4; x < 10; x++) { raw(left + x, my, 1); raw(left + x, my + 1, open || wide ? 0 : (x & 1) ? 0 : 1); }
    if (open || wide) for (let x = 4; x < 10; x++) { raw(left + x, my + 2, 0); if (cackling) raw(left + x, my + 1, 0); }
    if (wide) { raw(left + 2, my - 2, 0); raw(left + 11, my - 2, 0); }                  // de oreja a oreja
  }
  drawHat(left, T);
  // Brazos (de la piel) y patas (con pezuñas oscuras). Agachado se tapa la cabeza; enojado, sacude el puño; con otro
  // arriba, lo sostiene.
  const arms = ducking ? ARMS.cover : f < (K.fistUntil || 0) ? ((f >> 2) & 1 ? ARMS.fistA : ARMS.fistB)
    : K.rider ? ARMS.hold : ARMS[aim && aim.back ? K.arms + 'b' : K.arms] || ARMS.down;
  for (const [c, r] of arms) dbl(c, r, C.H);
  // Señalando: la manito que flota (del color de la piel, con borde oscuro), desde el hombro hacia lo que señala
  // (K.pointAt: { x, y, until }, en la sala, mientras dure; si no, para adelante).
  if (aim) {
    const X = rx => (pSide > 0 ? left + rx : left + 13 - rx), sy = top + 10;
    const tg = K.pointAt && K.pointAt.until > f && Math.sign(K.pointAt.x - K.x) !== -pSide ? K.pointAt : { x: K.x + 100 * pSide, y: sy };
    const kind = handKind(Math.atan2(tg.y - sy, Math.max(4, Math.abs(tg.x - X(12)))));
    const under = (x, y) => (x < 0 || x >= 320 || y < 0 || y >= 200 ? null : base[(y + OY) * W + x + OX]);
    const tip = drawHand({ put: raw, X, top, shoulder: [14, 9], kind, dist: aim.dist, bob: aim.phase === 'sostiene' ? Math.round(Math.sin(f / 9)) : 0,
      fill: C.H, alt: bg === 1 ? 15 : 1, edge: 0, under, clip: [0, 320] });
    K.handTip = { x: tip.x, y: tip.y, kind, shoulder: { x: X(13), y: top + 10 }, phase: aim.phase, dist: aim.dist, fill: tip.fill };
  }
  for (const [c, r] of LEGS[K.legs] || LEGS.stand) dbl(c, r, r >= 15 ? C.k : C.H);
}
