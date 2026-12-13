// ADPCM IMA de 4 bits (el de las placas de sonido y los juegos de los 90): en vez de guardar cada muestra, guarda la
// diferencia con la anterior, con un paso que se agranda y se achica solo (adaptivo). Con 4 bits por muestra, como las
// muestras del SID, se oye mucho mejor que el sonido de 16 niveles: el ruido sigue a la voz en vez de quedar fijo.
// Lo usan las voces de los personajes (tools/android/make-voice.mjs las codifica; src/game/android.js las decodifica).

const STEPS = Int32Array.from([7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66,
  73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724,
  796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358,
  5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
  32767]);
const INDEX = Int8Array.from([-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8]);

// Un paso del decodificador: s = { pred, index }; devuelve la muestra nueva (-32768..32767).
function step(nibble, s) {
  const st = STEPS[s.index];
  let diff = st >> 3;
  if (nibble & 4) diff += st;
  if (nibble & 2) diff += st >> 1;
  if (nibble & 1) diff += st >> 2;
  let p = nibble & 8 ? s.pred - diff : s.pred + diff;
  if (p > 32767) p = 32767; else if (p < -32768) p = -32768;
  s.pred = p;
  let i = s.index + INDEX[nibble];
  s.index = i < 0 ? 0 : i > 88 ? 88 : i;
  return p;
}

// El nibble que elegiría el codificador común para llegar a target desde el estado s.
function greedy(target, s) {
  const st = STEPS[s.index];
  let diff = target - s.pred, nibble = 0;
  if (diff < 0) { nibble = 8; diff = -diff; }
  if (diff >= st) { nibble |= 4; diff -= st; }
  if (diff >= st >> 1) { nibble |= 2; diff -= st >> 1; }
  if (diff >= st >> 2) nibble |= 1;
  return nibble;
}
// Codifica muestras (-1..1) en nibbles (dos por byte, el primero en los 4 bits de abajo). Arranca con el paso que mejor
// le va al comienzo (index) para no perder el primer golpe de voz. Con lookahead (el codificador "que mira adelante"),
// para cada muestra prueba los 16 nibbles y elige el que deja menos error sumando las próximas muestras (codificadas a la
// manera común): el mismo decodificador, varios dB menos de ruido.
export function encodeAdpcm(x, { lookahead = 0 } = {}) {
  let peak0 = 0;
  for (let i = 0; i < Math.min(x.length, 64); i++) peak0 = Math.max(peak0, Math.abs(x[i] * 32767));
  let index = 0;
  while (index < 88 && STEPS[index] < peak0 / 4) index++;
  const s = { pred: 0, index }, start = { pred: 0, index };
  const out = new Uint8Array(Math.ceil(x.length / 2));
  const at = i => Math.max(-32768, Math.min(32767, Math.round((x[i] || 0) * 32767)));
  const t = { pred: 0, index: 0 };
  for (let i = 0; i < x.length; i++) {
    const target = at(i);
    let nibble = greedy(target, s);
    if (lookahead) {
      let best = Infinity;
      for (let c = 0; c < 16; c++) {
        t.pred = s.pred; t.index = s.index;
        let e = step(c, t) - target, err = e * e;
        for (let k = 1; k <= lookahead && i + k < x.length && err < best; k++) {
          const tk = at(i + k);
          e = step(greedy(tk, t), t) - tk;
          err += e * e;
        }
        if (err < best) { best = err; nibble = c; }
      }
    }
    step(nibble, s);                                         // (el mismo estado que va a tener el decodificador)
    out[i >> 1] |= i & 1 ? nibble << 4 : nibble;
  }
  return { data: out, index: start.index };
}

// Decodifica n muestras (devuelve -1..1).
export function decodeAdpcm(bytes, n, index = 0) {
  const s = { pred: 0, index }, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const b = bytes[i >> 1];
    out[i] = step(i & 1 ? b >> 4 : b & 15, s) / 32768;
  }
  return out;
}
