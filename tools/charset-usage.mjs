// Mide qué códigos de carácter muestra el VIC-II de cada juego de caracteres, recorriendo varias situaciones del
// juego (ascensor y panel, sala, terminal de seguridad, fin de partida). Sirve para elegir códigos libres donde
// agregar letras con tilde sin pisar nada que el juego dibuje.
// Uso: node tools/charset-usage.mjs [salida.json]
import { writeFileSync } from 'node:fs';
import { bootSnapshot } from './lib/session.mjs';
import { applyMods } from '../src/game/mods.js';
import { JOY } from '../src/machine/c64.js';

const SCENARIOS = {
  ascensor: [],
  sala: [{ frame: 400, joy: 'LEFT', frames: 1200 }],
  terminal: [{ frame: 400, joy: 'LEFT', frames: 1200 }, { frame: 1700, joy: 'UP', frames: 30 },
    { frame: 1800, joy: 'DOWN', frames: 8 }, { frame: 1850, joy: 'DOWN', frames: 8 }, { frame: 1900, joy: 'FIRE', frames: 8 }],
  fin: [{ frame: 500, poke: { D4: 5, D3: 0x59, D2: 0x50 } }],
};
const usage = {};   // base del juego de caracteres (hex) -> Set de códigos
for (const [name, script] of Object.entries(SCENARIOS)) {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true });
  const vic = m.vic, bus = m.bus;
  const orig = bus.vicRead.bind(bus);
  bus.vicRead = (addr, kind = 0) => {
    const v = orig(addr, kind);
    if (kind === 1 && !(vic.regs[0x11] & 0x20)) {     // acceso c en modo texto
      const bank = (3 - (m.cia2.readPA() & 3)) << 14;
      const cs = bank | ((vic.regs[0x18] & 0x0E) << 10);
      const key = cs.toString(16);
      (usage[key] ||= new Set()).add(v);
    }
    return v;
  };
  const active = [];
  for (let f = 0; f < 2600; f++) {
    for (const ev of script) if (ev.frame === f) {
      if (ev.joy) { const bits = JOY[ev.joy]; m.joy2 |= bits; active.push({ until: f + ev.frames, off: () => { m.joy2 &= ~bits; } }); }
      if (ev.poke) for (const [a, v] of Object.entries(ev.poke)) m.bus.ram[parseInt(a, 16)] = v;
    }
    for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
    m.runFrame();
  }
  console.log(name, 'listo');
}
const out = {};
for (const [cs, set] of Object.entries(usage)) {
  const used = [...set].sort((a, b) => a - b);
  out[cs] = used;
  const free = [];
  for (let c = 0; c < 256; c++) if (!set.has(c)) free.push(c);
  console.log(`juego de caracteres $${cs.toUpperCase()}: ${used.length} códigos mostrados; libres: ${free.map(c => c.toString(16)).join(' ')}`);
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out));
