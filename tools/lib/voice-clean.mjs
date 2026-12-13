// Las voces claras (modificación): el tratamiento de radio que se les hace a las grabaciones de Windows antes de
// guardarlas a 16 kHz en ADPCM. Lo usan las voces de los personajes (tools/android/make-voice.mjs) y la de Elvin en
// castellano (tools/make-speech-es.mjs), para que todas suenen igual de claras y de fuertes:
//  - a 16 kHz (toda la voz, hasta 8 kHz: las "s", las "f" y las "t", que a 8 kHz se perdían), con un filtro sinc sin alias;
//  - sin los silencios de las puntas;
//  - un pasa-altos a 90 Hz (fuera el retumbe grave, que tapa sin decir nada);
//  - un poco más de presencia (+3 dB alrededor de 2,8 kHz, donde están las consonantes);
//  - un compresor (las sílabas suaves suben y las fuertes no saturan) y todas al mismo volumen, con un limitador suave.
import { readFileSync } from 'node:fs';

export const RATE = 16000;

// Un WAV PCM de 16 bits: { rate, x } con las muestras de -1 a 1 (el primer canal).
export function readWav(path) {
  const b = readFileSync(path);
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('latin1', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { channels: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + len);
    p += 8 + len + (len & 1);
  }
  if (!fmt || fmt.bits !== 16) throw new Error(`${path}: se esperaba PCM de 16 bits`);
  const n = data.length / 2 / fmt.channels;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = data.readInt16LE(i * 2 * fmt.channels) / 32768;
  return { rate: fmt.rate, x };
}

// A RATE (si la grabación viene a otra frecuencia): un filtro sinc con ventana, sin alias.
export function resample(x, rate) {
  if (rate === RATE) return x;
  const ratio = RATE / rate, cut = 0.47 * Math.min(1, ratio), half = 24, n = Math.floor(x.length * ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / ratio, c = Math.floor(t);
    let acc = 0, wsum = 0;
    for (let k = c - half; k <= c + half; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = t - k, w = 0.5 + 0.5 * Math.cos(Math.PI * d / (half + 1));
      const s = d === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * d) / (Math.PI * d);
      acc += x[k] * s * w; wsum += s * w;
    }
    out[i] = acc / (wsum || 1);
  }
  return out;
}

// Sin los silencios del principio y del final (un poco antes y después de la voz: 30 ms).
export function trim(x) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const th = 0.02 * (peak || 1), pad = Math.round(0.03 * RATE);
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < th) a++;
  while (b > a && Math.abs(x[b]) < th) b--;
  return x.slice(Math.max(0, a - pad), Math.min(x.length, b + pad));
}

// Un filtro bicuadrático (el libro de cocina de Robert Bristow-Johnson): pasa-altos o realce en una banda.
export function biquad(x, { type, f, q = 0.707, db = 0 }) {
  const w = 2 * Math.PI * f / RATE, cs = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = (1 + cs) / 2; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

// El compresor (como en la radio): arriba de -24 dB, 3 a 1, con ataque de 5 ms y caída de 80 ms.
export function compress(x, { threshold = -24, ratio = 3, attack = 0.005, release = 0.08 } = {}) {
  const at = Math.exp(-1 / (attack * RATE)), rt = Math.exp(-1 / (release * RATE)), slope = 1 - 1 / ratio;
  const y = new Float32Array(x.length);
  let env = 0;
  for (let i = 0; i < x.length; i++) {
    const p = x[i] * x[i], c = p > env ? at : rt;
    env = c * env + (1 - c) * p;
    const over = 10 * Math.log10(env + 1e-12) - threshold;
    y[i] = over > 0 ? x[i] * 10 ** (-over * slope / 20) : x[i];
  }
  return y;
}

// Todas al mismo volumen: el promedio de los pedazos con voz (de a 20 ms) a -17 dB, y un limitador suave arriba de 0,8.
// Con fundidos de 3 ms en las puntas (sin clics).
export function level(x) {
  const step = Math.round(0.02 * RATE), frames = [];
  for (let s = 0; s + step <= x.length; s += step) {
    let e = 0;
    for (let i = s; i < s + step; i++) e += x[i] * x[i];
    frames.push(e / step);
  }
  const loud = Math.max(...frames, 1e-12), voiced = frames.filter(e => e > loud * 10 ** -3.5);
  const rms = Math.sqrt(voiced.reduce((n, e) => n + e, 0) / (voiced.length || 1)) || 1e-6;
  const g = 10 ** (-17 / 20) / rms, fade = Math.round(0.003 * RATE);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let v = x[i] * g;
    const a = Math.abs(v);
    if (a > 0.8) v = Math.sign(v) * (0.8 + 0.19 * Math.tanh((a - 0.8) / 0.19));
    if (i < fade) v *= i / fade;
    if (x.length - 1 - i < fade) v *= (x.length - 1 - i) / fade;
    y[i] = v;
  }
  return y;
}

// Todo junto: la grabación (a cualquier frecuencia) lista para codificar, a RATE.
export function cleanVoice(x, rate) {
  let y = trim(resample(x, rate));
  y = biquad(y, { type: 'hp', f: 90 });
  y = biquad(y, { type: 'peak', f: 2800, q: 1, db: 3 });
  return level(compress(y));
}
