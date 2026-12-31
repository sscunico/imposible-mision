// Las voces claras (modificación): el tratamiento de radio que se les hace a las grabaciones de Windows antes de
// guardarlas a 16 kHz en ADPCM. Lo usan las voces de los personajes (tools/android/make-voice.mjs) y la de Elvin en
// castellano (tools/make-speech-es.mjs). El tratamiento (16 kHz, sin silencios en las puntas, pasa-altos, presencia,
// compresor y volumen parejo) está en src/audio/voice-clean.js, que usa también la voz de Piper generada en el momento
// (la prueba de voces.html); acá queda lo que lee los archivos WAV.
import { readFileSync } from 'node:fs';

export { RATE, resample, trim, biquad, compress, level, cleanVoice } from '../../src/audio/voice-clean.js';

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
