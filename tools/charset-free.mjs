// Busca posiciones de glifo realmente libres en los juegos de caracteres A ($5800) y B ($4800): que el juego no
// escriba nunca, que el VIC-II no lea como dato de sprite y que no se muestren como carácter. Recorre varias
// situaciones (ascensor y computadora de bolsillo, sala, terminal, fin de partida y RESTORE) con varias fases de
// arranque (mapas distintos).
// Uso: node tools/charset-free.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { bootSnapshot } from './lib/session.mjs';
import { applyMods } from '../src/game/mods.js';
import { JOY } from '../src/machine/c64.js';

const BASES = { A: 0x5800, B: 0x4800 };
const SCENARIOS = {
  computadora: [{ frame: 450, joy: 'FIRE', frames: 6 }, { frame: 520, joy: 'LEFT', frames: 40 }, { frame: 570, joy: 'DOWN', frames: 25 },
    { frame: 610, joy: 'FIRE', frames: 6 }, { frame: 700, joy: 'UP', frames: 30 }, { frame: 760, joy: 'FIRE', frames: 6 },
    { frame: 820, joy: 'RIGHT', frames: 40 }, { frame: 880, joy: 'FIRE', frames: 6 }],
  sala: [{ frame: 400, joy: 'LEFT', frames: 1200 }, { frame: 1700, joy: 'RIGHT', frames: 300 }, { frame: 2100, joy: 'FIRE', frames: 10 }],
  terminal: [{ frame: 400, joy: 'LEFT', frames: 1200 }, { frame: 1700, joy: 'UP', frames: 30 },
    { frame: 1800, joy: 'DOWN', frames: 8 }, { frame: 1850, joy: 'DOWN', frames: 8 }, { frame: 1900, joy: 'FIRE', frames: 8 }],
  fin: [{ frame: 500, poke: { D4: 5, D3: 0x59, D2: 0x50 } }],
  restore: [{ frame: 600, restore: true }, { frame: 1400, joy: 'FIRE', frames: 6 }],
};
const written = { A: new Uint8Array(0x800), B: new Uint8Array(0x800) };
const spriteRead = { A: new Uint8Array(0x800), B: new Uint8Array(0x800) };
for (const phase of [0, 54321, 98765]) {
  for (const [name, script] of Object.entries(SCENARIOS)) {
    const m = bootSnapshot(phase);
    applyMods(m, { noRobotDeath: true });
    const bus = m.bus;
    const write = bus.write.bind(bus);
    bus.write = (addr, v) => {
      for (const [k, base] of Object.entries(BASES)) if (addr >= base && addr < base + 0x800) written[k][addr - base] = 1;
      return write(addr, v);
    };
    const vicRead = bus.vicRead.bind(bus);
    bus.vicRead = (a, kind = 0) => {
      if (kind === 8) {
        const bank = (3 - (m.cia2.readPA() & 3)) << 14, abs = bank | (a & 0x3FFF);
        for (const [k, base] of Object.entries(BASES)) if (abs >= base && abs < base + 0x800) spriteRead[k][abs - base] = 1;
      }
      return vicRead(a, kind);
    };
    const active = [];
    for (let f = 0; f < 2600; f++) {
      for (const ev of script) if (ev.frame === f) {
        if (ev.joy) { const bits = JOY[ev.joy]; m.joy2 |= bits; active.push({ until: f + ev.frames, off: () => { m.joy2 &= ~bits; } }); }
        if (ev.poke) for (const [a, v] of Object.entries(ev.poke)) m.bus.ram[parseInt(a, 16)] = v;
        if (ev.restore) m.pressRestore();
      }
      for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
      m.runFrame();
    }
  }
  console.log('fase', phase, 'lista');
}
const out = {};
for (const k of Object.keys(BASES)) {
  const free = [];
  for (let code = 0; code < 256; code++) {
    let used = false;
    for (let i = 0; i < 8; i++) if (written[k][code * 8 + i] || spriteRead[k][code * 8 + i]) used = true;
    if (!used) free.push(code);
  }
  out[k] = free;
  const runs = [];
  for (const c of free) { const last = runs[runs.length - 1]; if (last && c === last[1] + 1) last[1] = c; else runs.push([c, c]); }
  console.log(`juego ${k} ($${BASES[k].toString(16).toUpperCase()}): glifos nunca escritos ni leídos como sprite: ` +
    runs.map(([a, b]) => a === b ? a.toString(16) : `${a.toString(16)}-${b.toString(16)}`).join(' '));
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out));
