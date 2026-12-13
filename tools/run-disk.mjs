// Corre un archivo del disco en el emulador propio con las ROMs reales (LOAD + RUN) y guarda capturas.
// Uso: node tools/run-disk.mjs <archivo.prg> <carpeta_salida> [cuadros=1500] [cada=100] [guion.json]
// guion: [{ "frame": 300, "key": "SPACE", "frames": 5 }, { "frame": 400, "joy": "FIRE", "frames": 10 }, ...]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bootWithRoms, loadLikeKernal, typeText } from '../src/machine/rom-boot.js';
import { ROM_FILES } from './vice/paths.mjs';
import { screenshot } from './lib/session.mjs';
import { C64_KEYS } from '../src/input/keyboard-matrix.js';
import { JOY } from '../src/machine/c64.js';

const [prgPath, outDir, framesArg, everyArg, scriptPath] = process.argv.slice(2);
const frames = Number(framesArg || 1500), every = Number(everyArg || 100);
const script = scriptPath ? JSON.parse(readFileSync(scriptPath, 'utf8')) : [];
mkdirSync(outDir, { recursive: true });
const roms = Object.fromEntries(Object.entries(ROM_FILES).map(([k, p]) => [k, new Uint8Array(readFileSync(p))]));
const m = bootWithRoms(roms);
const info = loadLikeKernal(m, new Uint8Array(readFileSync(prgPath)));
typeText(m, 'RUN\n');
console.log(`READY en ${m.cycles} ciclos; PRG en $${info.load.toString(16)}-$${info.end.toString(16)}`);
const pcs = new Map();
const active = [];
for (let f = 0; f < frames; f++) {
  for (const ev of script) if (ev.frame === f) {
    if (ev.key) { const [c, r] = C64_KEYS[ev.key]; m.setKey(c, r, true); active.push({ until: f + (ev.frames || 5), off: () => m.setKey(c, r, false) }); }
    if (ev.joy) { const bits = ev.joy.split('+').reduce((b, k) => b | JOY[k], 0); m.joy2 |= bits; active.push({ until: f + (ev.frames || 5), off: () => { m.joy2 &= ~bits; } }); }
  }
  for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
  m.runFrame();
  const pc = m.cpu.pc & 0xFF00; pcs.set(pc, (pcs.get(pc) || 0) + 1);
  if ((f + 1) % every === 0) {
    screenshot(m, resolve(outDir, `f${String(f + 1).padStart(5, '0')}.png`), 1);
  }
}
const top = [...pcs].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p, n]) => `$${p.toString(16)}xx:${n}`).join(' ');
console.log(`PC al final: $${m.cpu.pc.toString(16)}; $01=$${m.bus.port.toString(16)}; páginas de PC más frecuentes: ${top}`);
console.log(`lecturas de ROM sin imagen: ${m.bus.romMisses}`);
writeFileSync(resolve(outDir, 'ram.bin'), m.bus.ram);
