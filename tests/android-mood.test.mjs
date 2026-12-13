// Ánimo de Centinela, el androide de la banda azul (src/game/android-mood.js): pesos, humores y voz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createMood, feel, settle, exitPressure, dominant, shiftVoice, stretch, envelope, VOICE, BASE, LAUGH_FRAMES,
  segments, voiceFor, snore, holdGrudge, grudgeFrames, METAL, toFloat, cubicAt,
} from '../src/game/android-mood.js';

test('Empieza tranquilo y vuelve solo a su nivel normal', () => {
  const m = createMood();
  assert.equal(dominant(m), 'neutral');
  m.ira = 0.9;
  settle(m, 50 * 17);
  assert.ok(Math.abs(m.ira - (BASE.ira + 0.4)) < 0.03, `a los 17 segundos queda la mitad (ira ${m.ira.toFixed(3)})`);
  settle(m, 50 * 120);
  assert.ok(Math.abs(m.ira - BASE.ira) < 0.01, `a los 2 minutos ya está normal (ira ${m.ira.toFixed(3)})`);
});

test('Si el jugador gana se enoja; si sigue ganando, se pone furioso', () => {
  const m = createMood();
  feel(m, 'piece'); feel(m, 'piece');
  assert.equal(dominant(m), 'enojado');
  feel(m, 'card'); feel(m, 'dodge');
  assert.equal(dominant(m), 'furioso');
});

test('Si el jugador se muere se ríe un rato y después queda contento', () => {
  const m = createMood();
  feel(m, 'death', 100);
  assert.equal(dominant(m, 150), 'risa');
  assert.equal(dominant(m, 100 + LAUGH_FRAMES + 1), 'contento');
});

test('La salida: cerca lo enoja, muy cerca lo asusta; lejos no cambia nada', () => {
  const far = createMood();
  assert.equal(exitPressure(far, { exitOpen: true, floorsLeft: 10, progress: 0.2 }), 'lejos');
  assert.equal(dominant(far), 'neutral');
  const near = createMood();
  assert.equal(exitPressure(near, { exitOpen: true, floorsLeft: 3, progress: 1 }), 'cerca');
  assert.equal(dominant(near), 'enojado');
  const close = createMood();
  assert.equal(exitPressure(close, { exitOpen: true, floorsLeft: 1, progress: 1 }), 'muy_cerca');
  assert.equal(dominant(close), 'asustado');
  const almost = createMood();
  assert.equal(exitPressure(almost, { exitOpen: false, floorsLeft: 12, progress: 0.85 }), 'cerca', 'casi todas las tarjetas');
});

// Un tono puro de 200 Hz (muestras de -1 a 1, a 16 kHz como las voces), y su frecuencia medida por los cruces del cero.
const RATE = 16000;
const TONE = Float32Array.from({ length: 2 * RATE }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 200 * i / RATE));
const freq = s => { let z = 0; for (let i = 1; i < s.length; i++) if ((s[i - 1] < 0) !== (s[i] < 0)) z++; return z / 2 / (s.length / RATE); };
const calm = () => 0.99;   // sin tartamudeo ni trabas
const peak = s => { let p = 0; for (const v of s) p = Math.max(p, Math.abs(v)); return p; };

test('El tono y la velocidad de la voz cambian por separado', () => {
  assert.equal(shiftVoice(TONE, RATE, VOICE.neutral), TONE, 'tranquilo: la voz grabada tal cual');
  const up = shiftVoice(TONE, RATE, { pitch: 1.25, tempo: 1 });
  assert.ok(Math.abs(freq(up) / 200 - 1.25) < 0.02, `más agudo (${freq(up).toFixed(1)} Hz)`);
  assert.ok(Math.abs(up.length / TONE.length - 1) < 0.01, 'y dura lo mismo');
  const fast = shiftVoice(TONE, RATE, { pitch: 1, tempo: 1.25 });
  assert.ok(Math.abs(freq(fast) / 200 - 1) < 0.02, `más rápido con el mismo tono (${freq(fast).toFixed(1)} Hz)`);
  assert.ok(Math.abs(fast.length / TONE.length - 0.8) < 0.01, 'y dura menos');
  const slow = stretch(TONE, 1.5, RATE);
  assert.equal(slow.length, TONE.length * 1.5, 'estirar el tiempo');
  // Las grabaciones de antes (16 niveles del SID) también sirven: se pasan a -1..1.
  assert.deepEqual([...toFloat(Uint8Array.from([0, 15, 8]))].map(v => +v.toFixed(3)), [-1, 1, 0.067]);
});

test('Cada humor tiene su voz: grave y áspera enojado, aguda y temblorosa con miedo, tartamudea y se traba', () => {
  assert.ok(freq(shiftVoice(TONE, RATE, VOICE.enojado, calm)) < 185, 'enojado: más grave');
  assert.ok(freq(shiftVoice(TONE, RATE, VOICE.furioso, calm)) < 170, 'furioso: más grave todavía');
  assert.ok(freq(shiftVoice(TONE, RATE, VOICE.asustado, calm)) > 225, 'asustado: agudo');
  assert.ok(freq(shiftVoice(TONE, RATE, VOICE.contento, calm)) > 210, 'contento: un poco más agudo');
  assert.ok(shiftVoice(TONE, RATE, VOICE.enojado, calm).length > TONE.length, 'enojado: más lento');
  assert.ok(shiftVoice(TONE, RATE, VOICE.asustado, calm).length < TONE.length, 'asustado: más rápido');
  const env = e => Math.max(...e.slice(2, -2)) - Math.min(...e.slice(2, -2));
  // El temblor (35 %) mueve el volumen unos 1,5 niveles (en la escala de antes); un tono parejo, menos de 0,3.
  assert.ok(env(envelope(shiftVoice(TONE, RATE, VOICE.asustado, calm), RATE)) > 1.2, 'asustado: el volumen tiembla');
  assert.ok(env(envelope(TONE, RATE)) < 0.3);
  assert.ok(shiftVoice(TONE, RATE, VOICE.asustado, () => 0).length > shiftVoice(TONE, RATE, VOICE.asustado, calm).length + 0.1 * RATE,
    'asustado: tartamudea al empezar');
  assert.ok(shiftVoice(TONE, RATE, VOICE.furioso, () => 0).length > shiftVoice(TONE, RATE, VOICE.furioso, calm).length + 0.05 * RATE,
    'furioso: se le traba un pedacito');
  for (const v of Object.values(VOICE)) assert.ok(peak(shiftVoice(TONE, RATE, v, calm)) <= 1, 'sin pasarse');
});

// Una frase de prueba: tres "palabras" (tonos de 0,4 s) separadas por silencios de 0,2 y 0,15 s.
const word = n => Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 180 * i / RATE));
const hush = n => Array(n).fill(0);
const PHRASE = Float32Array.from([...word(6400), ...hush(3200), ...word(6400), ...hush(2400), ...word(6400)]);
const silence = s => { let n = 0; for (const v of s) if (Math.abs(v) <= 0.05) n++; return n / RATE; };
const rms = s => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
const crossings = s => { let z = 0; for (let i = 1; i < s.length; i++) if ((s[i - 1] < 0) !== (s[i] < 0)) z++; return z / (s.length / RATE); };
// Una "vocal": 180 Hz con 20 armónicos que bajan (1/k), como la voz; y cuánto se repite a cada período (1 = igual).
const vowel = n => Array.from({ length: n }, (_, i) => { let v = 0; for (let k = 1; k <= 20; k++) v += Math.sin(2 * Math.PI * 180 * k * i / RATE) / k; return 0.3 * v; });
const VOWELS = Float32Array.from([...vowel(6400), ...hush(3200), ...vowel(6400), ...hush(2400), ...vowel(6400)]);
// Cuánto más suenan los armónicos de 180 Hz que lo que hay entre ellos, en la primera palabra (con tono: muchísimo más;
// el soplido: parejo).
const harmonicity = s => {
  const n = 6400, at = f => {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * f * i / RATE, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); re += s[i] * w * Math.cos(a); im += s[i] * w * Math.sin(a); }
    return re * re + im * im;
  };
  let h = 0, b = 0;
  for (let k = 2; k <= 12; k++) { h += at(180 * k); b += at(180 * (k + 0.5)); }
  return h / b;
};

test('Encuentra las palabras y los silencios de la frase', () => {
  const segs = segments(PHRASE, RATE);
  assert.deepEqual(segs.map(s => s.word), [true, false, true, false, true]);
});

test('Pausas y ritmo: enojado hace pausas largas y remata la última palabra; asustado apura todo', () => {
  const base = silence(PHRASE);
  const angry = shiftVoice(PHRASE, RATE, VOICE.enojado, calm), scared = shiftVoice(PHRASE, RATE, VOICE.asustado, calm);
  assert.ok(silence(angry) > base * 1.6 + 0.15, `enojado: ${silence(angry).toFixed(2)} s de pausas (antes ${base.toFixed(2)})`);
  assert.ok(silence(scared) < base * 0.65, `asustado: ${silence(scared).toFixed(2)} s de pausas`);
  const happy = shiftVoice(PHRASE, RATE, VOICE.contento, calm);
  assert.ok(happy.length < PHRASE.length, 'contento: un poco más rápido');
});

test('Grito, susurro y risa', () => {
  const plain = shiftVoice(PHRASE, RATE, { pitch: 1, tempo: 1, gain: 1 });
  const shout = shiftVoice(PHRASE, RATE, { ...VOICE.neutral, shout: 1 });
  assert.ok(rms(shout) > rms(plain) * 1.15, `grito más fuerte (${rms(shout).toFixed(2)} contra ${rms(plain).toFixed(2)})`);
  // El susurro, con una "vocal" (180 Hz con sus armónicos, como la voz): queda soplido, sin tono (los armónicos ya no
  // sobresalen) y con muchos más cruces por cero.
  const whisper = shiftVoice(VOWELS, RATE, { ...VOICE.neutral, whisper: 1 }, calm);
  assert.ok(crossings(whisper) > crossings(VOWELS) * 2.5, `susurro: soplido (${crossings(whisper).toFixed(0)} cruces/s)`);
  assert.ok(harmonicity(VOWELS) > 100 && harmonicity(whisper) < 4, `sin tono (${harmonicity(VOWELS).toFixed(0)} contra ${harmonicity(whisper).toFixed(2)})`);
  assert.ok(silence(whisper) > 0.25, 'el susurro respeta los silencios');
  const laugh = envelope(shiftVoice(Float32Array.from(word(32000)), RATE, { laugh: 1 }), RATE);
  let peaks = 0;
  for (let i = 1; i < laugh.length - 1; i++) if (laugh[i] > laugh[i - 1] && laugh[i] >= laugh[i + 1] && laugh[i] > 3) peaks++;
  assert.ok(peaks >= 10 && peaks <= 14, `risa entrecortada: ${peaks} golpes en 2 s`);
  for (const v of [shout, whisper]) assert.ok(peak(v) <= 1, 'sin pasarse');
});

test('Voces claras: el timbre de máquina sólo en las máquinas, suave; al subir el tono no aparecen silbidos', () => {
  // El eco de 2,5 ms: un filtro peine (la voz con su eco), en Centinela, Nabla, Tuerca y Pico; los diablitos, sin.
  assert.equal(voiceFor('neutral', 'vigilar', calm, 'centinela').metal, METAL.centinela);
  assert.equal(voiceFor('neutral', 'nabla_frase', calm, 'nabla').metal, METAL.nabla);
  for (const who of ['chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']) assert.equal(voiceFor('neutral', 'x', calm, who).metal, undefined, who);
  for (const v of Object.values(METAL)) assert.ok(v > 0 && v <= 0.3, 'suave');
  const click = new Float32Array(400); click[100] = 0.5;
  const echo = shiftVoice(click, RATE, { metal: 0.3 });
  const d = Math.round(0.0025 * RATE);
  assert.ok(echo[100 + d] > 0.1 && Math.abs(echo[100 + d] / echo[100] - 0.3) < 0.01, 'el eco, a 2,5 ms y al 30 %');
  // Un tono de 7,5 kHz: al subirlo 1,3 veces quedaría en 9,75 kHz, arriba de lo que entra a 16 kHz (8 kHz), y volvería
  // como un silbido de 6,25 kHz; el pasa-bajos lo saca antes.
  const hi = Float32Array.from({ length: RATE }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 7500 * i / RATE));
  assert.ok(rms(shiftVoice(hi, RATE, { pitch: 1.3 })) < 0.05, 'sin silbidos');
  assert.ok(rms(shiftVoice(TONE, RATE, { pitch: 1.3 })) > 0.3, 'la voz pasa entera');
  // La interpolación entre muestras pasa por las muestras.
  assert.equal(cubicAt(Float32Array.from([0, 1, 0, -1]), 1), 1);
});

test('La forma de decir depende de la frase: rencor amenazante, burlas, susurros a veces', () => {
  const rencor = voiceFor('enojado', 'rencor', calm);
  assert.equal(rencor.style, 'amenaza');
  assert.ok(rencor.whisper > 0.5 && rencor.rhythm === 'stomp' && rencor.pitch < 0.85);
  assert.equal(voiceFor('neutral', 'trampa_robots', calm).style, 'burla');
  assert.equal(voiceFor('furioso', 'otra_siesta', calm).style, 'grito');
  assert.equal(voiceFor('neutral', 'vigilar', () => 0).style, 'susurro');
  assert.equal(voiceFor('neutral', 'vigilar', () => 0.99).style, undefined);
  assert.deepEqual(voiceFor('contento', 'entrada'), { ...VOICE.contento, metal: METAL.centinela });
});

test('Ronquido: inhalación ronca, un respiro y la exhalación (unos 2 segundos)', () => {
  const s = snore(RATE, calm);
  assert.ok(s.length > 1.5 * RATE && s.length < 2.2 * RATE, `${(s.length / RATE).toFixed(2)} s`);
  for (const v of s) assert.ok(Math.abs(v) <= 1);
  const env = envelope(s, RATE);
  const mid = Math.round(env.length * 0.55);
  assert.ok(Math.min(...env.slice(mid - 8, mid + 8)) < 0.6, 'el respiro del medio');
  assert.ok(Math.max(...env) > 3, 'se oye');
});

test('Rencor después de la siesta: enojado 25 s, más con cada siesta, furioso desde la tercera; la risa le gana', () => {
  const m = createMood();
  holdGrudge(m, 1, 0);
  assert.equal(dominant(m, 10), 'enojado');
  assert.equal(dominant(m, 50 * 25 + 1), 'neutral');
  holdGrudge(m, 3, 0);
  assert.equal(dominant(m, 50 * 40), 'furioso');
  assert.equal(grudgeFrames(10), 50 * 65, 'hasta 65 segundos');
  feel(m, 'death', 100);
  assert.equal(dominant(m, 150), 'risa');
});
