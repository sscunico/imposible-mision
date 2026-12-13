// Corre el juego desde la imagen de entrada con un guion y graba el audio del SID a WAV (48 kHz, mono, 16 bits).
// Informa en qué cuadros hubo NMI (la voz digitalizada se reproduce desde la NMI del CIA2) y cuántas
// escrituras a $D418 hubo, para ubicar las frases.
// Uso: node tools/audio-capture.mjs <salida.wav> [cuadros=1500] [guion.json] [mods.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { bootSnapshot } from './lib/session.mjs';
import { C64_KEYS } from '../src/input/keyboard-matrix.js';
import { JOY } from '../src/machine/c64.js';

const [outPath, framesArg, scriptPath, modsPath] = process.argv.slice(2);
const frames = Number(framesArg || 1500);
const script = scriptPath && scriptPath !== '-' ? JSON.parse(readFileSync(scriptPath, 'utf8')) : [];
const m = bootSnapshot();
if (modsPath && modsPath !== '-') {
  const { applyMods } = await import('../src/game/mods.js');
  applyMods(m, JSON.parse(readFileSync(modsPath, 'utf8')));
}
const RATE = 48000;
const samples = [];
m.sid.setSampleRate(RATE);
m.sid.onSample = x => samples.push(x);
let nmis = 0, d418 = 0;
const origInt = m.cpu.interrupt.bind(m.cpu);
m.cpu.interrupt = (vec, brk) => { if (vec === 0xFFFA) nmis++; return origInt(vec, brk); };
const origWrite = m.sid.write.bind(m.sid);
m.sid.write = (r, v) => { if (r === 0x18) d418++; return origWrite(r, v); };
const active = [];
const segments = [];
let cur = null;
for (let f = 0; f < frames; f++) {
  for (const ev of script) if (ev.frame === f) {
    if (ev.key) { const [c, r] = C64_KEYS[ev.key]; m.setKey(c, r, true); active.push({ until: f + (ev.frames || 5), off: () => m.setKey(c, r, false) }); }
    if (ev.joy) { const bits = ev.joy.split('+').reduce((b, k) => b | JOY[k], 0); m.joy2 |= bits; active.push({ until: f + (ev.frames || 5), off: () => { m.joy2 &= ~bits; } }); }
  }
  for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
  const n0 = nmis, w0 = d418;
  m.runFrame();
  const dn = nmis - n0;
  if (dn > 20) { if (!cur) { cur = { from: f, nmis: 0, d418: 0 }; segments.push(cur); } cur.to = f; cur.nmis += dn; cur.d418 += d418 - w0; }
  else cur = null;
}
for (const s of segments) console.log(`voz/NMI: cuadros ${s.from}-${s.to} (${((s.to - s.from + 1) / 50).toFixed(2)} s), ${s.nmis} NMI, ${s.d418} escrituras a $D418`);
// WAV 16 bits
const buf = Buffer.alloc(44 + samples.length * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
samples.forEach((x, i) => buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x * 32767))), 44 + i * 2));
writeFileSync(outPath, buf);
let peak = 0, sum = 0; for (const x of samples) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
console.log(`${outPath}: ${(samples.length / RATE).toFixed(1)} s, pico ${peak.toFixed(3)}, RMS ${Math.sqrt(sum / samples.length).toFixed(4)}`);
