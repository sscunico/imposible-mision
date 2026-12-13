// Genera la imagen de arranque de la versión web: corre el archivo principal del crack con las ROMs reales
// hasta la inicialización del juego de Epyx ($38D2) (ver tools/lib/entry-run.mjs) y guarda el estado completo
// de la máquina en src/data/entry-image.json, más los 36 glifos (letras A-Z y dígitos 0-9, 288 bytes) que esa
// inicialización copia de la ROM de caracteres. Arrancar en $38D2 deja que el juego arme su mapa en cada partida,
// como en el original (ver reverse-engineering/entry-point.md, "Mapa aleatorio"). También guarda volcados para el
// análisis y después sigue jugando N cuadros con un guion opcional y mide si el juego ejecuta código de ROM.
// Uso: node tools/entry.mjs [salida=reverse-engineering/dumps/entry] [cuadros_extra=3000] [guion_juego.json]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { runToGameEntry, loadRoms } from './lib/entry-run.mjs';
import { saveState } from '../src/machine/state.js';
import { CHAR_ROM_RANGES } from '../src/machine/boot.js';
import { screenshot } from './lib/session.mjs';
import { C64_KEYS } from '../src/input/keyboard-matrix.js';
import { JOY } from '../src/machine/c64.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const out = resolve(ROOT, process.argv[2] || 'reverse-engineering/dumps/entry');
const extra = Number(process.argv[3] || 3000);
const gameScript = process.argv[4] ? JSON.parse(readFileSync(process.argv[4], 'utf8')) : [];
mkdirSync(out, { recursive: true });
const sha = b => createHash('sha256').update(b).digest('hex');
const hex = (v, n = 4) => '$' + v.toString(16).toUpperCase().padStart(n, '0');

const roms = loadRoms();
let img = null, initCycles = 0;
const m = runToGameEntry(roms, { onInitStart: mm => { img = saveState(mm); initCycles = mm.cycles; } });
const c = m.cpu;
writeFileSync(resolve(out, 'ram.bin'), m.bus.ram);
writeFileSync(resolve(out, 'ram-39d6.bin'), m.bus.ram);
writeFileSync(resolve(out, 'colorram.bin'), m.bus.colorRam);
screenshot(m, resolve(out, 'entry.png'), 2);
console.log(`fin de la inicialización ${hex(c.pc)} en el ciclo ${m.cycles}: A=${hex(c.a, 2)} X=${hex(c.x, 2)} Y=${hex(c.y, 2)} SP=${hex(c.sp, 2)} P=${hex(c.p, 2)} $00=${hex(m.bus.ddr, 2)} $01=${hex(m.bus.port, 2)}`);

// Imagen de arranque para la versión web (sin ROMs): estado completo de la máquina en $38D2 y los glifos que la
// inicialización copia de la ROM de caracteres (los mismos bytes que quedan en los juegos de caracteres del juego).
const charRom = Object.fromEntries(CHAR_ROM_RANGES.map(([from, len]) =>
  [from.toString(16), Buffer.from(roms.chargen.subarray(from, from + len)).toString('base64')]));
const entryImage = {
  description: 'Impossible Mission (Epyx, 1984) al empezar la inicialización del juego ($38D2), derivado de original/impossible-mission.d64 por tools/entry.mjs',
  d64Sha256: sha(readFileSync(resolve(ROOT, 'original/impossible-mission.d64'))),
  ramSha256: sha(img.ram), colorRamSha256: sha(img.colorRam), cycles: initCycles,
  ram39d6Sha256: sha(m.bus.ram),
  state: img.state,
  ram: Buffer.from(img.ram).toString('base64'),
  colorRam: Buffer.from(img.colorRam).toString('base64'),
  charRom,
};
mkdirSync(resolve(ROOT, 'src/data'), { recursive: true });
writeFileSync(resolve(ROOT, 'src/data/entry-image.json'), JSON.stringify(entryImage));
console.log(`RAM sha256 ${entryImage.ramSha256} -> src/data/entry-image.json`);

// Partida: ¿se ejecuta algo en ROM? (sólo cuenta si en ese momento la ROM está visible)
const key = (name, down) => { const [cc, r] = C64_KEYS[name]; m.setKey(cc, r, down); };
const romExec = new Map();
let romInstr = 0;
const active = [];
for (let f = 0; f < extra; f++) {
  for (const ev of gameScript) if (ev.frame === f) {
    if (ev.key) { key(ev.key, true); active.push({ until: f + (ev.frames || 5), off: () => key(ev.key, false) }); }
    if (ev.joy) { const bits = ev.joy.split('+').reduce((b, k) => b | JOY[k], 0); m.joy2 |= bits; active.push({ until: f + (ev.frames || 5), off: () => { m.joy2 &= ~bits; } }); }
  }
  for (let i = active.length - 1; i >= 0; i--) if (active[i].until === f) { active[i].off(); active.splice(i, 1); }
  const fc = m.vic.frameCount;
  while (m.vic.frameCount === fc) {
    const pc = m.cpu.pc;
    if ((pc >= 0xE000 || (pc >= 0xA000 && pc < 0xC000)) && !m.vic.isBlocked()) {
      const p = m.bus.port & 7;
      const kernal = pc >= 0xE000 && (p & 2), basic = pc < 0xC000 && (p & 3) === 3;
      if (kernal || basic) { romInstr++; romExec.set(pc & 0xFFF0, (romExec.get(pc & 0xFFF0) || 0) + 1); }
    }
    m.step();
  }
  if ((f + 1) % 500 === 0) screenshot(m, resolve(out, `juego-${String(f + 1).padStart(5, '0')}.png`), 1);
}
console.log(`instrucciones ejecutadas en ROM durante ${extra} cuadros de juego: ${romInstr}`);
if (romInstr) console.log('  ' + [...romExec].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([a, n]) => `${hex(a)}:${n}`).join(' '));
console.log(`$01 al final: ${hex(m.bus.port, 2)}; PC ${hex(m.cpu.pc)}`);
