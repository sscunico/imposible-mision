// Señalar con las manitos que flotan (modificación pedida por el usuario: NO es parte del juego original). Lo usan
// Tuerca (src/game/cast.js) y los diablitos (src/game/devil-art.js: Chaveta y la barra de Bulón).
//
// Pedidos: "queda feo que señale con el brazo ... Podrás señalar con las manitos y los dedos, que se vean nada más las
// manos sin brazo como flotando en el aire. que sea armónico como es el cuerpo de los personajes." y después:
// "Investigá por internet cómo puede animar esa expresión con el cuerpo, de señalar sólo con las manitos." y después:
// "las manitos de los robots que señalan hacelas la mitad más chicas".
//
// Lo que se investigó y cómo se usa (detalle en reverse-engineering/rooms.md, "Señalar con las manitos"):
//  - Las fases del gesto (Kendon; McNeill): preparación, golpe ("stroke", la única obligatoria), sostén después del golpe
//    ("post-stroke hold") y retirada. Al señalar, el golpe es corto y el sostén es lo que dura mientras se habla.
//  - La mirada se adelanta a la mano: los ojos se van al blanco antes de que la mano arranque y llegan cuando la mano
//    recién empieza a moverse; después, el que señala mira al que escucha y vuelve al blanco (atención conjunta).
//  - Los principios de la animación (Thomas y Johnston): anticipación (un poquito para atrás antes de salir), pasarse y
//    asentarse ("overshoot and settle": un gesto no gira y se frena en seco), sostener la pose clave (los cuadros del
//    medio son rápidos, la pose de "¡ahí!" dura) y la acción secundaria (el cuerpo se inclina hacia lo que señala, se
//    agacha en la anticipación, el otro brazo se va un poco para atrás).
//  - Las manos que flotan sin brazo (como en los dibujitos y en algunos juegos): la mano es lo que expresa; para que se
//    lea como parte del personaje sale del hombro, vuelve al hombro y se mueve junto con el cuerpo. En píxeles chicos:
//    la silueta clara, un borde que contraste con lo que tiene atrás y la pose clave sostenida.

// La mano, mirando a la derecha; cada letra es un píxel ('#' la mano): un puño de 2 x 2 y el dedo estirado hacia lo que
// señala. Es la mitad de las de antes (8 x 4 píxeles la de adelante, con el pulgar: el usuario las pidió la mitad más
// chicas); con píxeles dobles, como los cuerpos, a ese tamaño no quedaba forma de mano. at: el centro del puño (en
// píxeles, desde la esquina); tip: la punta del dedo (columna, fila); dir: hacia dónde se aleja del hombro.
export const HANDS = {
  h: { shape: ['####', '##..'], at: [1, 1], tip: [3, 0], dir: [1, 0] },
  u: { shape: ['..#', '##.', '##.'], at: [1, 2], tip: [2, 0], dir: [0.75, -0.65] },
  uu: { shape: ['.#', '##', '##'], at: [1, 2], tip: [1, 0], dir: [0.2, -1] },
  d: { shape: ['##.', '##.', '..#'], at: [1, 1], tip: [2, 2], dir: [0.75, 0.65] },
};

// Los tiempos (cuadros, a 50 por segundo) y las distancias (píxeles desde el hombro).
//  wind: la anticipación (la mano en el hombro, un poco para atrás; el cuerpo agachado); stroke: el golpe hasta pasarse
//  (reach + over); settle: vuelve a reach; beat: cada cuánto el toquecito ("¡ahí!", 2 píxeles más, 3 cuadros); check:
//  cada cuánto mira al que escucha (listen cuadros); back: la retirada (la mano vuelve al hombro).
// (reach: 6, uno menos que con las manos grandes: el puño es más chico y el aire entre el hombro y la mano queda igual.)
export const AIM = { wind: 4, stroke: 3, settle: 4, reach: 6, over: 3, beat: 24, poke: 2, check: 70, listen: 14, back: 6 };

const ease = p => p * p * (3 - 2 * p);

// La pose de señalar en el cuadro t (desde que empezó) con `left` cuadros por delante (Infinity: no se sabe cuándo
// termina). dist: de la mano al hombro (null: todavía en el hombro, con el brazo); lean: el cuerpo inclinado hacia lo
// que señala (0 o 1 píxel); squash: agachado (0 o 1); look: 'blanco' o 'oyente' (adónde miran los ojos); back: el otro
// brazo, para atrás (acción secundaria); phase: el nombre de la fase.
export function aimPose(t, left = Infinity) {
  const A = AIM, s0 = A.wind, s1 = s0 + A.stroke, s2 = s1 + A.settle;
  let dist, lean = 1, squash = 0, phase, back = false;
  if (t < s0) { phase = 'preparacion'; dist = -Math.min(1, t / 2); lean = 0; squash = 1; }
  else if (t < s1) { phase = 'golpe'; dist = -1 + (A.reach + A.over + 1) * ease((t - s0 + 1) / A.stroke); back = true; }
  else if (t < s2) { phase = 'asienta'; dist = A.reach + A.over * (1 - ease((t - s1 + 1) / A.settle)); back = true; }
  else {
    phase = 'sostiene';
    dist = A.reach + ((t - s2) % A.beat >= A.beat - 3 ? A.poke : 0);
  }
  if (left < A.back) {                                       // la retirada: de vuelta al hombro, el cuerpo derecho
    phase = 'retirada';
    const p = Math.max(0, left) / A.back;
    dist = Math.min(dist, A.reach * ease(p));
    lean = p > 0.5 ? 1 : 0;
    back = false;
  }
  // La mirada: al blanco desde el primer cuadro (antes que la mano); en el sostén, cada tanto al que escucha.
  const look = phase === 'sostiene' && (t - s2) % A.check >= A.check - A.listen ? 'oyente' : 'blanco';
  return { dist, lean, squash, look, back, phase };
}

// Qué mano según el ángulo hacia el blanco (radianes, 0 = adelante, negativo = arriba): para adelante (entre 20° arriba
// y 29° abajo), en diagonal para arriba, para arriba (desde 60°) o en diagonal para abajo.
export const handKind = ang => (ang < -1.05 ? 'uu' : ang < -0.35 ? 'u' : ang > 0.5 ? 'd' : 'h');

// Dibuja la manito. o: { put(x, y, c) (en la sala), X(rx) (de "mirando a la derecha" a x de la sala), top (y de la
// sala de la fila 0 del cuerpo), shoulder: [rx, ry] (de dónde sale, mirando a la derecha), kind, dist, bob (sube y
// baja), fill (el color de la mano), alt (otro color, si el de atrás es igual), edge (el borde), under(x, y) (el
// color que hay atrás, o null), clip: [x0, x1] (opcional: la mano, con el borde, no sale de ahí; si no entra, se acerca
// al hombro) }. Devuelve la punta del dedo, en la sala.
export function drawHand(o) {
  const A = HANDS[o.kind] || HANDS.h;
  let d = Math.max(-1, o.dist), hx, hy, hand;                              // (-1: la anticipación, contra el hombro)
  for (;;) {
    hx = Math.round(o.shoulder[0] + A.dir[0] * d - A.at[0]); hy = Math.round(o.shoulder[1] + A.dir[1] * d - A.at[1]) + (o.bob || 0);
    hand = [];
    A.shape.forEach((row, r) => [...row].forEach((ch, c) => { if (ch === '#') hand.push([hx + c, hy + r]); }));
    if (!o.clip || d <= -1 || hand.every(([x]) => o.X(x) > o.clip[0] && o.X(x) < o.clip[1] - 1)) break;
    d = Math.max(-1, d - 1);                    // (contra el borde de la pantalla: más cerca del hombro)
  }
  const key = (x, y) => (x + 64) * 128 + y + 64, all = new Set(hand.map(([x, y]) => key(x, y)));
  // Si lo de atrás es del mismo color que la mano (la manito gris sobre la heladera gris), la mano va del otro color;
  // el borde, donde lo de atrás es del color del borde, va claro u oscuro (el que no se confunda).
  let fill = o.fill;
  if (o.under && o.alt !== undefined) {
    const same = hand.filter(([x, y]) => o.under(o.X(x), o.top + y) === o.fill).length;
    if (same > hand.length * 0.35) fill = o.alt;
  }
  const edgeAt = (x, y) => {
    if (!o.under) return o.edge;
    const u = o.under(x, y);
    if (u !== o.edge) return o.edge;
    return o.edge === 0 || o.edge === 11 ? (fill === 1 ? 15 : 1) : 0;
  };
  for (const [x, y] of hand) for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (all.has(key(x + ox, y + oy))) continue;
    const sx = o.X(x + ox), sy = o.top + y + oy;
    o.put(sx, sy, edgeAt(sx, sy));
  }
  for (const [x, y] of hand) o.put(o.X(x), o.top + y, fill);
  return { x: o.X(hx + A.tip[0]), y: o.top + hy + A.tip[1], fill };
}
