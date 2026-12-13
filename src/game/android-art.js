// Dibujo y animación de Centinela, el androide de la banda azul (modificación; ver src/game/android.js).
//
// Diseño propio (no es el robot del juego): un sprite multicolor de 12 x 21 píxeles dobles, como los robots del juego,
// armado por partes en el momento:
//  - la cabeza según hacia dónde mira (derecha, frente, izquierda, espaldas), con el visor que parpadea y se apaga
//    entre sílaba y sílaba cuando habla;
//  - el cuerpo sin brazos, con la banda azul;
//  - cada brazo en una pose (12 poses dibujadas para el brazo derecho; el izquierdo es su espejo);
//  - la llama de abajo, que se agranda cuando sube y se achica cuando baja.
// Letras de los dibujos: . = transparente, a = $D025 (color 1 de los robots de la sala), b = color propio del sprite
// (banda, visor y llama), c = $D026 (color 2 de los robots de la sala).
//
// Animación como en los juegos de la época (ver reverse-engineering/rooms.md, "Cómo se animaban los sprites"):
// cada brazo sigue una tabla de poses con cuántos cuadros dura cada una (un contador de demora aparte del índice de
// pose); entre poses lejanas se intercalan poses intermedias; el flotar sale de una tabla de senos calculada de antemano.

export const W = 12, H = 21;
const CENTER = 6;                       // el cuerpo es simétrico alrededor de la columna 6: espejo c -> 12 - c

const BODY = [
  '......c.....',
  '......a.....',
  '....aaaaa...',
  '...aaaaaaa..',
  '...aaaaaaa..',   // fila 4: el visor (depende de hacia dónde mira)
  '...aaaaaaa..',
  '....aaaaa...',
  '.....ccc....',   // cuello
  '...ccccccc..',   // hombros
  '....aaaaa...',
  '....bbbbb...',   // la banda azul (cinta aislante)
  '....bbbbb...',
  '....aaaaa...',
  '....aaaaa...',
  '.....ccc....',   // cintura
  '....aaaaa...',
  '...aaaaaaa..',   // base
  '............',   // 17-19: la llama
  '............',
  '............',
  '............',
];
const VISOR_ROW = 4;
// Fila del visor según hacia dónde mira (a la izquierda es el espejo de la derecha).
const VISOR = {
  right: '...aa.bbbb..',
  front: '...abbbbba..',
  back: '...aacccaa..',      // de espaldas: la rejilla de la nuca
};

// Llamas (filas 17-19), en dos tiempos.
export const FLAMES = {
  idle: [['....b.b.b...', '.....b.b....', '............'], ['.....b.b....', '....b.b.b...', '............']],
  up: [['....b.b.b...', '.....bbb....', '......b.....'], ['.....b.b....', '....b.b.b...', '.....b.b....']],
  down: [['.....b.b....', '............', '............'], ['......b.....', '............', '............']],
  // apagada (dormido por la siesta: no vuela)
  off: [['............', '............', '............'], ['............', '............', '............']],
};

// Poses del brazo derecho: [fila, columna, color]. El hombro está en la fila 8, columna 9.
const P = (...cells) => cells.map(([r, c, k]) => ({ r, c, k }));
export const POSES = {
  // colgando
  down: P([8, 10, 'c'], [9, 10, 'c'], [10, 10, 'c'], [11, 10, 'a'], [12, 10, 'c'], [13, 10, 'c'], [14, 9, 'a'], [14, 11, 'a']),
  // colgando, con el antebrazo hacia afuera (balanceo y brazo que queda atrás al moverse)
  swing: P([8, 10, 'c'], [9, 10, 'c'], [10, 10, 'c'], [11, 10, 'a'], [12, 11, 'c'], [13, 11, 'c'], [14, 10, 'a'], [14, 11, 'a']),
  // estirado hacia el costado, a la altura del hombro (señala)
  out: P([8, 10, 'c'], [8, 11, 'c'], [7, 11, 'a'], [9, 11, 'a']),
  // a media altura: la pinza a la altura de la cara
  half: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'a'], [4, 11, 'a']),
  // arriba
  up: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'c'], [4, 11, 'c'], [3, 11, 'c'], [2, 10, 'a'], [2, 11, 'a']),
  // arriba con el antebrazo hacia adentro (con "up" hace temblar la mano)
  wave: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'c'], [4, 10, 'c'], [3, 10, 'c'], [2, 10, 'a'], [1, 10, 'a']),
  // puño cerrado (del color propio: rojo cuando se enoja) arriba de la cabeza, en dos alturas (lo sacude)
  fist: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'c'], [4, 11, 'c'], [3, 10, 'b'], [3, 11, 'b'], [2, 10, 'b'], [2, 11, 'b']),
  fist2: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'c'], [4, 11, 'c'], [3, 11, 'c'], [2, 10, 'b'], [2, 11, 'b'], [1, 10, 'b'], [1, 11, 'b']),
  // agarrándose la panza (risa), en dos alturas
  belly: P([8, 10, 'c'], [9, 10, 'c'], [10, 10, 'c'], [11, 10, 'a'], [12, 9, 'c'], [12, 8, 'c'], [12, 7, 'c'], [11, 7, 'a']),
  belly2: P([8, 10, 'c'], [9, 10, 'c'], [10, 10, 'a'], [11, 9, 'c'], [11, 8, 'c'], [11, 7, 'c'], [10, 7, 'a']),
  // tapándose el visor (miedo): espía entre las pinzas
  cover: P([8, 10, 'c'], [7, 11, 'c'], [6, 10, 'c'], [5, 9, 'c'], [4, 8, 'c'], [4, 7, 'c']),
  // la pinza sobre el visor, como quien mira a lo lejos (vigila)
  visor: P([8, 10, 'c'], [7, 11, 'c'], [6, 11, 'c'], [5, 11, 'c'], [4, 10, 'c'], [3, 9, 'c'], [3, 8, 'c']),
};
// Altura de cada pose: entre dos poses muy distintas se pasa por las intermedias.
const LEVEL = { down: 0, swing: 0, belly: 1, belly2: 1, out: 1, half: 2, visor: 2, cover: 2, fist: 2, fist2: 2, up: 3, wave: 3 };
const BY_LEVEL = ['down', 'out', 'half', 'up'];

// Poses intermedias (dos cuadros cada una) para pasar de una pose a otra.
export function between(from, to) {
  const a = LEVEL[from], b = LEVEL[to], d = Math.sign(b - a), out = [];
  for (let l = a + d; d && l !== b; l += d) out.push(BY_LEVEL[l], BY_LEVEL[l]);
  return out;
}

const put = (rows, r, c, k) => { if (r >= 0 && r < H && c >= 0 && c < W) rows[r][c] = k; };
const mirrorRow = row => [...row].map((_, c, all) => all[2 * CENTER - c] ?? '.').join('');

// Arma un cuadro. face: right | front | left | back; left/right: pose del brazo de cada lado de la pantalla;
// flame: idle | up | down | off;
// tick: tiempo de la llama (0 o 1); visor: on | off | dim.
// eye: hacia dónde mira dentro del visor (-1 a la izquierda de la pantalla, 1 a la derecha; null: sin pupila): la pupila
// es un píxel oscuro (c) en el visor, que salta de un lado al otro (los ojos llevan a la cabeza). lid: open | squint (el
// visor más corto: enojado, desconfiado o apuntando) | wide (el ojo más alto, una fila arriba y otra abajo: sorpresa,
// miedo).
export function composeFrame({ face = 'right', left = 'down', right = 'down', flame = 'idle', tick = 0, visor = 'on',
  eye = null, lid = 'open' } = {}) {
  const rows = BODY.map(r => [...r]);
  const vrow = face === 'left' ? mirrorRow(VISOR.right) : VISOR[face];
  rows[VISOR_ROW] = [...vrow];
  if (face !== 'back') {
    let cells = [...vrow].map((ch, c) => (ch === 'b' ? c : -1)).filter(c => c >= 0);
    if (visor === 'off') cells.forEach(c => { rows[VISOR_ROW][c] = 'c'; });          // parpadeo: el visor se apaga
    else {
      if (lid === 'squint' && cells.length >= 3) { rows[VISOR_ROW][cells[0]] = rows[VISOR_ROW][cells[cells.length - 1]] = 'a'; cells = cells.slice(1, -1); }
      const p = eye === null ? -1 : Math.max(0, Math.min(cells.length - 1, Math.round((eye + 1) / 2 * (cells.length - 1))));
      if (lid === 'wide') {
        for (const c of cells.slice(Math.max(0, p - 1), Math.max(0, p - 1) + 3)) { rows[VISOR_ROW - 1][c] = 'b'; rows[VISOR_ROW + 1][c] = 'b'; }
      }
      if (visor === 'dim') for (const r of [VISOR_ROW - 1, VISOR_ROW, VISOR_ROW + 1]) rows[r] = rows[r].map(ch => (ch === 'b' ? 'a' : ch));
      if (p >= 0) rows[VISOR_ROW][cells[p]] = 'c';
    }
  }
  FLAMES[flame][tick & 1].forEach((row, i) => { rows[17 + i] = [...row]; });
  // left y right son los brazos de cada lado de la pantalla (el de la izquierda es el espejo de la pose).
  for (const { r, c, k } of POSES[left]) put(rows, r, 2 * CENTER - c, k);
  for (const { r, c, k } of POSES[right]) put(rows, r, c, k);
  return rows.map(r => r.join(''));
}

export function spriteBytes(rows) {
  const out = new Uint8Array(64);
  const v = { '.': 0, a: 1, b: 2, c: 3 };
  rows.forEach((row, r) => {
    for (let k = 0; k < W; k++) out[r * 3 + (k >> 2)] |= v[row[k]] << (6 - 2 * (k & 3));
  });
  return out;
}

// ---------- animación de los brazos ----------
// Tablas de poses con su duración en cuadros (a 50 por segundo). `near` es el brazo del lado del agente y `far` el
// otro. Cada tabla da la vuelta sola; los dos brazos llevan su propio contador.
export const ARM_ANIMS = {
  // quieto, tranquilo: los brazos se balancean apenas, cada uno a su tiempo
  idle: { near: [['down', 50], ['swing', 26], ['down', 44], ['swing', 18]], far: [['swing', 22], ['down', 60], ['swing', 30], ['down', 40]] },
  // vigilando desde la esquina: cada tanto se hace sombra con la pinza para mirar al agente
  watch: { near: [['down', 70], ['visor', 90], ['down', 50], ['visor', 40]], far: [['down', 120], ['swing', 30]] },
  // hablando: gesticula con el brazo del lado del agente
  talk: { near: [['out', 12], ['half', 9], ['out', 14], ['down', 12], ['half', 11], ['out', 8]], far: [['down', 34], ['swing', 16]] },
  // contento: saluda con la mano
  happy: { near: [['up', 9], ['half', 9]], far: [['down', 40], ['swing', 20]] },
  happyIdle: { near: [['down', 60], ['swing', 30], ['up', 9], ['half', 9], ['up', 9], ['half', 9]], far: [['swing', 40], ['down', 50]] },
  // enojado: sacude los puños
  angry: { near: [['fist', 6], ['fist2', 6]], far: [['fist2', 6], ['fist', 6]] },
  angryIdle: { near: [['fist', 40], ['fist2', 5], ['fist', 5], ['fist2', 5]], far: [['down', 50], ['fist', 30]] },
  // la rabieta: los dos puños, arriba y abajo, golpeando el aire
  tantrum: { near: [['up', 3], ['fist2', 3], ['fist', 3]], far: [['fist', 3], ['up', 3], ['fist2', 3]] },
  // furioso: agita los brazos sin orden
  furious: { near: [['up', 4], ['half', 3], ['out', 3], ['down', 3], ['wave', 4]], far: [['half', 3], ['up', 5], ['down', 4], ['out', 3]] },
  // asustado: manos arriba, temblando; quieto, se tapa el visor
  scared: { near: [['up', 3], ['wave', 3]], far: [['wave', 3], ['up', 3]] },
  cover: { near: [['cover', 60], ['half', 6], ['cover', 30]], far: [['cover', 50], ['half', 5], ['cover', 40]] },
  // risa: se agarra la panza
  laugh: { near: [['belly', 5], ['belly2', 5]], far: [['belly2', 5], ['belly', 5]] },
  // moviéndose: el brazo de atrás queda colgando hacia afuera
  move: { near: [['down', 100]], far: [['swing', 100]] },
  // dormido (siesta de la terminal): los brazos caídos, uno más flojo que el otro
  sleep: { near: [['down', 200]], far: [['swing', 200]] },
  // le muestra la galletita al loro: el brazo en alto, quieto
  show: { near: [['up', 200]], far: [['down', 200]] },
  // se la agarra con el loro: el brazo del hombro donde está lo saca de un manotazo; el otro, el puño
  swat: { near: [['fist', 5], ['fist2', 5]], far: [['half', 4], ['up', 4], ['out', 6], ['down', 16]] },
  // tecleando en la terminal: las dos pinzas adelante, una arriba y otra abajo
  typing: { near: [['out', 5], ['half', 5]], far: [['half', 5], ['out', 5]] },
};

// Un brazo animado: índice de pose y contador de demora; al cambiar de tabla pasa por las poses intermedias.
export function createArm(anim = 'idle', side = 'near', phase = 0) {
  return { anim, side, i: 0, wait: Math.max(1, ARM_ANIMS[anim][side][0][1] - phase), pose: ARM_ANIMS[anim][side][0][0], via: [] };
}

export function stepArm(arm, anim) {
  if (anim !== arm.anim) {
    const target = ARM_ANIMS[anim][arm.side][0][0];
    arm.anim = anim; arm.i = 0; arm.wait = ARM_ANIMS[anim][arm.side][0][1];
    arm.via = between(arm.pose, target);
    if (!arm.via.length) arm.pose = target;
    else arm.pose = arm.via.shift();
    return arm.pose;
  }
  if (arm.via.length) { arm.pose = arm.via.shift(); return arm.pose; }
  const seq = ARM_ANIMS[arm.anim][arm.side];
  if (--arm.wait <= 0) {
    const next = (arm.i + 1) % seq.length;
    const via = between(seq[arm.i][0], seq[next][0]);
    arm.i = next; arm.wait = seq[next][1];
    if (via.length) { arm.via = via.slice(1); arm.pose = via[0]; return arm.pose; }
  }
  arm.pose = seq[arm.i][0];
  return arm.pose;
}

// Flotar: tabla de senos de 64 pasos (1,5 píxeles de alto), como las tablas de movimiento de los juegos de la época.
export const HOVER = Array.from({ length: 64 }, (_, i) => Math.round(1.5 * Math.sin(2 * Math.PI * i / 64) * 4) / 4);

// ---------- el golpe (Centinela liberado desarma un robot o le pega a Nabla: src/game/freedom.js) ----------
// Antes era un manotazo que terminaba con el brazo estirado a la altura del hombro (la pose "out", la de señalar) justo
// cuando el robot se deshacía: parecía que lo señalaba con la mano y el robot desaparecía. Ahora es un golpe con todo
// el cuerpo, con los principios de la animación (ver reverse-engineering/rooms.md, "El golpe de Centinela"):
//  - apunta (la anticipación): se echa para atrás y un poco para arriba, con la pinza levantada y el visor entrecerrado;
//  - embestida: en 3 cuadros se tira hacia el blanco con la pinza adelante; en el último, el golpe (STRIKE_HIT);
//  - impacto: se pasa un poquito y se queda un instante (la pinza agarra la cabeza del robot);
//  - tirón: tira para atrás con la cabeza en la pinza (los cables se estiran y el corto se corta) y la levanta un poco
//    para soltarla;
//  - asienta: vuelve a su lugar, con los brazos que bajan.
export const STRIKE = { aim: 10, lunge: 3, hold: 4, pull: 10, settle: 10 };
export const STRIKE_HIT = STRIKE.aim + STRIKE.lunge - 1;
export const STRIKE_END = STRIKE.aim + STRIKE.lunge + STRIKE.hold + STRIKE.pull + STRIKE.settle;
const STRIKE_PHASES = [['apunta', STRIKE.aim], ['embestida', STRIKE.lunge], ['impacto', STRIKE.hold], ['tiron', STRIKE.pull],
  ['asienta', STRIKE.settle]];
// La fase del golpe en el cuadro s: { phase, i (cuadro dentro de la fase), n (cuántos dura) }.
export function strikePhase(s) {
  let t = Math.max(0, s);
  for (const [phase, n] of STRIKE_PHASES) {
    if (t < n) return { phase, i: t, n };
    t -= n;
  }
  return { phase: 'fin', i: 0, n: 1 };
}
// Los brazos y el visor en el golpe: near, el del lado del blanco (el que pega); far, el otro (se va para atrás).
export function strikeArms(s) {
  const { phase, i } = strikePhase(s);
  if (phase === 'apunta') return { near: i < 2 ? 'half' : 'up', far: 'swing', lid: 'squint' };
  if (phase === 'embestida') return { near: i === 0 ? 'half' : 'out', far: 'down', lid: 'wide' };
  if (phase === 'impacto') return { near: 'out', far: 'down', lid: 'squint' };
  if (phase === 'tiron') return { near: i < 6 ? 'out' : 'half', far: 'swing', lid: 'squint' };
  return { near: i < 4 ? 'half' : 'down', far: 'down', lid: 'open' };
}
// La pinza de una pose del brazo derecho (fila y columna doble, con decimales): el medio de sus puntas ('a'); si no
// tiene, el final del brazo. Para el brazo izquierdo, la columna es 12 - c (el espejo).
export function clawCell(pose) {
  const cells = POSES[pose] || POSES.down, tips = cells.filter(q => q.k === 'a'), use = tips.length ? tips : cells.slice(-2);
  return { r: use.reduce((s, q) => s + q.r, 0) / use.length, c: use.reduce((s, q) => s + q.c, 0) / use.length };
}
