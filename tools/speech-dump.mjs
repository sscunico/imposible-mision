// Graba cada frase de voz del juego por separado: arranca desde la imagen, deja pasar la bienvenida y llama a
// la función de voz del juego ($BF51, X = número de frase) desde un trampolín en $033C (búfer de cassette,
// sin uso en el juego). Mide la duración (actividad de NMI) y guarda un WAV por frase.
// Uso: node tools/speech-dump.mjs <carpeta_salida> [frases=0-7]
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { bootSnapshot } from './lib/session.mjs';

const [outDir, which] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const phrases = which ? which.split(',').map(Number) : [0, 1, 2, 3, 4, 5, 6, 7];
const RATE = 48000;

function wav(samples) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((x, i) => buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x * 32767))), 44 + i * 2));
  return buf;
}

const results = [];
for (const n of phrases) {
  const m = bootSnapshot();
  for (let f = 0; f < 500; f++) m.runFrame();          // pasa la bienvenida
  // trampolín: LDX #n / JSR $BF51 / JMP * (el juego queda detenido acá; las interrupciones siguen)
  const stub = [0xA2, n, 0x20, 0x51, 0xBF, 0x4C, 0x41, 0x03];
  m.bus.ram.set(stub, 0x033C);
  m.cpu.pc = 0x033C;
  let nmis = 0;
  const orig = m.cpu.interrupt.bind(m.cpu);
  m.cpu.interrupt = (v, b) => { if (v === 0xFFFA) nmis++; return orig(v, b); };
  const samples = [];
  m.sid.setSampleRate(RATE);
  m.sid.onSample = x => samples.push(x);
  let first = -1, last = -1;
  for (let f = 0; f < 400; f++) {
    const n0 = nmis;
    m.runFrame();
    if (nmis - n0 > 20) { if (first < 0) first = f; last = f; }
  }
  const dur = first < 0 ? 0 : (last - first + 1) / 50;
  const clip = first < 0 ? [] : samples.slice(Math.max(0, first * 960 - 2400), (last + 1) * 960 + 2400);
  writeFileSync(resolve(outDir, `frase-${n}.wav`), wav(clip));
  results.push({ phrase: n, frames: first < 0 ? null : [first, last], seconds: dur, nmis });
  console.log(`frase ${n}: ${first < 0 ? 'sin NMI (no suena)' : `${dur.toFixed(2)} s (cuadros ${first}-${last}), ${nmis} NMI`}`);
}
writeFileSync(resolve(outDir, 'frases.json'), JSON.stringify(results, null, 1));
