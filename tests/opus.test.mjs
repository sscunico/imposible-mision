// Las voces de los personajes en Opus (src/audio/opus.js, de tools/android/make-voice.mjs con tools/lib/opus-encode.mjs):
// cómo van guardados los paquetes, que cada grabación salga igual sin importar cuál se dijo antes, que quede en su
// lugar (sin lo que el codificador corre la voz) y que todas juntas pesen lo que se esperaba.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { opusReady, opusAvailable, opusPackets, decodeOpus, OPUS_RATE, OPUS_SKIP } from '../src/audio/opus.js';
import { lacePackets, OPUS } from '../tools/lib/opus-encode.mjs';
import { readWav, cleanVoice } from '../tools/lib/voice-clean.mjs';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };

await opusReady;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const r = p => resolve(ROOT, p);
const bytesOf = id => Buffer.from(VOICE.clips[id].data, 'base64');
const decode = id => decodeOpus(bytesOf(id), VOICE.clips[id].samples, VOICE.skip);
const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const SOME = ['entrada-0', 'tuerca_saludo-0', 'nabla_manda-2', 'pico_callado-3', 'clavija_ve-1', 'n-7'];

test('Los paquetes de cada grabación, con su largo adelante (de 255 en 255, como en Ogg), van y vuelven iguales', () => {
  const lens = [0, 1, 37, 254, 255, 256, 509, 510, 600];
  const packets = lens.map((n, k) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + k) & 255));
  const laced = lacePackets(packets);
  assert.equal(laced.length, lens.reduce((s, n) => s + n + Math.floor(n / 255) + 1, 0));
  assert.deepEqual(opusPackets(laced).map(p => [...p]), packets.map(p => [...p]));
  assert.throws(() => opusPackets(laced.subarray(0, laced.length - 3)), /cortada/);
});

test('La voz en Opus a 16 kbit/s y 16 kHz, con lo que corre la voz el codificador anotado', () => {
  assert.ok(opusAvailable(), 'el decodificador se preparó');
  assert.equal(VOICE.codec, 'opus');
  assert.equal(VOICE.rate, OPUS_RATE);
  assert.equal(VOICE.bitrate, OPUS.bitrate);
  assert.equal(VOICE.skip, OPUS_SKIP, 'el codificador corre la voz 6,5 ms');
  assert.match(VOICE.encoder, /WebCodecs/);
  assert.ok(Object.keys(VOICE.clips).length > 11000);
  // Todas juntas: menos de 70 MB (en ADPCM eran 287). En el repositorio, en partes de hasta 45 MB.
  const dir = r('src/data/android-voice');
  const parts = readdirSync(dir).filter(f => /^parte-\d+\.txt$/.test(f)).map(f => statSync(resolve(dir, f)).size);
  const total = parts.reduce((s, n) => s + n, 0);
  assert.ok(total < 70 * 1048576 && parts.length <= 2, `${parts.length} partes, ${(total / 1048576).toFixed(1)} MB`);
});

test('Cada grabación sale con su largo, se oye, y sale igual sin importar cuál se decodificó antes', () => {
  const first = new Map(SOME.map(id => [id, decode(id)]));
  for (const [id, x] of first) {
    assert.equal(x.length, VOICE.clips[id].samples, id);
    assert.ok(peak(x) > 0.2 && peak(x) <= 1, `${id}: pico ${peak(x).toFixed(2)}`);
  }
  // Al revés y salteadas: las mismas muestras, exactas (el decodificador empieza de cero en cada una).
  for (const id of [...SOME].reverse()) {
    decode('n-42');
    assert.deepEqual(decode(id), first.get(id), id);
  }
});

const wavDir = r('reverse-engineering/dumps/android-voice');
test('En su lugar: lo decodificado coincide con la grabación original sin correrse (si están los WAV)', { skip: !existsSync(wavDir) && 'faltan los WAV de reverse-engineering/dumps (no van al repositorio)' }, () => {
  for (const id of SOME) {
    const { rate, x } = readWav(resolve(wavDir, `${id}.wav`));
    const y = cleanVoice(x, rate), z = decode(id);
    assert.equal(y.length, z.length, id);
    const at = lag => { let v = 0, a = 0, b = 0; for (let i = 8; i < y.length - 8; i++) { v += y[i] * z[i + lag]; a += y[i] * y[i]; b += z[i + lag] * z[i + lag]; } return v / Math.sqrt(a * b); };
    const lags = [-3, -2, -1, 0, 1, 2, 3].map(l => [l, at(l)]).sort((p, q) => q[1] - p[1]);
    assert.ok(Math.abs(lags[0][0]) <= 1, `${id}: corrida ${lags[0][0]} muestras`);
    assert.ok(lags[0][1] > 0.6, `${id}: se parece ${lags[0][1].toFixed(2)}`);
  }
});
