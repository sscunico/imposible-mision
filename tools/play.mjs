// Juega desde la imagen de entrada con un guion de joystick/teclado, guarda capturas y registra los eventos de
// muerte ($43: 1 = robot/rayo/orbe, 2 = caída, $FF = tiempo agotado) y el reloj ($D4:$D3:$D2).
// Uso: node tools/play.mjs <carpeta_salida> <cuadros> [guion.json] [mods.json] [cada=50]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { bootSnapshot, screenshot } from './lib/session.mjs';
import { C64_KEYS } from '../src/input/keyboard-matrix.js';
import { JOY } from '../src/machine/c64.js';

const [outDir, framesArg, scriptPath, modsPath, everyArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const frames = Number(framesArg || 1000), every = Number(everyArg || 50);
const script = scriptPath && scriptPath !== '-' ? JSON.parse(readFileSync(scriptPath, 'utf8')) : [];
const m = bootSnapshot();
if (modsPath && modsPath !== '-') {
  const { applyMods } = await import('../src/game/mods.js');
  console.log('mods', JSON.stringify(applyMods(m, JSON.parse(readFileSync(modsPath, 'utf8')))));
}
const events = [];
let last43 = m.bus.ram[0x43];
const active = [];
for (let f = 0; f < frames; f++) {
  for (const ev of script) if (ev.frame === f) {
    if (ev.key) { const [c, r] = C64_KEYS[ev.key]; m.setKey(c, r, true); active.push({ until: f + (ev.frames || 5), off: () => m.setKey(c, r, false) }); }
    if (ev.joy) { const bits = ev.joy.split('+').reduce((b, k) => b | JOY[k], 0); m.joy2 |= bits; active.push({ until: f + (ev.frames || 5), off: () => { m.joy2 &= ~bits; } }); }
    if (ev.poke) for (const [a, v] of Object.entries(ev.poke)) m.bus.ram[parseInt(a, 16)] = v;
  }
  for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
  m.runFrame();
  const v = m.bus.ram[0x43];
  if (v !== last43) { events.push({ frame: f, death: v, clock: [0xD4, 0xD3, 0xD2].map(a => m.bus.ram[a].toString(16).padStart(2, '0')).join(':') }); last43 = v; }
  if ((f + 1) % every === 0) screenshot(m, resolve(outDir, `f${String(f + 1).padStart(5, '0')}.png`), 1);
}
const clock = [0xD4, 0xD3, 0xD2].map(a => m.bus.ram[a].toString(16).padStart(2, '0')).join(':');
console.log('eventos $43:', JSON.stringify(events));
console.log('reloj al final:', clock, ' jugador X/Y:', m.bus.ram[0xD000], m.bus.ram[0xD001]);
writeFileSync(resolve(outDir, 'eventos.json'), JSON.stringify({ events, clock }, null, 1));
