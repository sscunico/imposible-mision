// Verificación independiente del punto de entrada con VICE x64sc (emulación real de la 1541 con el D64).
// Autostart del primer archivo del disco; en las dos esperas de ESPACIO (que leen el teclado directo) se
// salta el bucle cambiando el PC; el menú del crack se contesta por el búfer de teclado ("T", cinco "N", "L").
// Se detiene en $38D2 (inicialización del juego) y vuelca registros y RAM para compararlos con el emulador propio.
// VICE trabaja sobre una COPIA temporal del D64: la disquetera emulada puede escribir en la imagen (la opción
// "R" del crack graba los récords), y el original no se debe tocar.
// Uso: node tools/vice/verify-entry.mjs [carpeta_salida]
import { writeFileSync, mkdirSync, readFileSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { ViceMonitor } from './vicemon.mjs';
import { VICE_EXE } from './paths.mjs';
import { runToGameEntry } from '../lib/entry-run.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const out = resolve(ROOT, process.argv[2] || 'reverse-engineering/dumps/vice');
mkdirSync(out, { recursive: true });
const hex = (v, n = 4) => '$' + v.toString(16).toUpperCase().padStart(n, '0');
const sha = b => createHash('sha256').update(b).digest('hex');

const d64Copy = join(mkdtempSync(join(tmpdir(), 'im-vice-')), 'impossible-mission.d64');
copyFileSync(resolve(ROOT, 'original/impossible-mission.d64'), d64Copy);
const mon = new ViceMonitor({
  exe: VICE_EXE,
  // el D64 va por línea de comandos: el comando AUTOSTART del monitor no lo arrancó (el registro no muestra nada)
  args: ['-model', 'c64', '-seed', '1', '-sounddev', 'dummy', '-autostart-warp', '-logfile', resolve(out, 'vice.log'),
    '-autostart', d64Copy],
});
await mon.start();
await mon.init();
console.log('VICE', await mon.info());

async function stopAt(addr, timeout = 300000) {
  const cp = await mon.checkpoint(addr, addr, { stop: true, op: 4, temporary: true });
  mon.events.length = 0;
  await mon.resume();
  await mon.waitEvent(e => e.type === 0x11 && e.body.readUInt32LE(0) === cp, timeout);
  await mon.waitEvent(e => e.type === 0x62, 10000);
}

const cp0 = await mon.checkpoint(0x10D8, 0x10D8, { stop: true, op: 4, temporary: true });
mon.events.length = 0;
await mon.resume();
await mon.waitEvent(e => e.type === 0x11 && e.body.readUInt32LE(0) === cp0, 600000);
await mon.waitEvent(e => e.type === 0x62, 10000);
console.log('intro: espera en $10D8 -> se salta a $10DF');
await mon.setReg('PC', 0x10DF);
await stopAt(0x41C3);
console.log('título: espera en $41C3 -> se salta a $41CA');
await mon.setReg('PC', 0x41CA);
await stopAt(0x4255);
await mon.keyfeed('TNNNNNL');
console.log('menú del crack: T, N x5, L por el búfer de teclado');

// Emulador propio: misma secuencia, RAM en $38D2 y en $39D6.
const mineAt = {};
const own = runToGameEntry(undefined, { onInitStart: m => { mineAt[0x38D2] = m.bus.ram.slice(); } });
mineAt[0x39D6] = own.bus.ram.slice();

function compare(addr, ram) {
  const mine = mineAt[addr];
  const diffs = [];
  for (let a = 0; a < 0x10000; a++) if (mine[a] !== ram[a]) diffs.push(a);
  const ranges = [];
  for (const a of diffs) {
    const last = ranges[ranges.length - 1];
    if (last && a - last[1] <= 4) last[1] = a; else ranges.push([a, a]);
  }
  console.log(`${hex(addr)}: bytes distintos de la RAM propia: ${diffs.length} en ${ranges.length} tramos`);
  console.log('  ' + ranges.slice(0, 60).map(([a, b]) => a === b ? hex(a) : `${hex(a)}-${hex(b)}`).join(' '));
  writeFileSync(resolve(out, `diff-${addr.toString(16)}.json`), JSON.stringify(ranges.map(([a, b]) => ({ from: a, to: b, vice: [...ram.slice(a, b + 1)], mine: [...mine.slice(a, b + 1)] })), null, 1));
}

for (const addr of [0x38D2, 0x39D6]) {
  await stopAt(addr, 600000);
  const regs = await mon.regs();
  const ram = await mon.memGet(0x0000, 0xFFFF, 'ram');
  writeFileSync(resolve(out, `ram-${addr.toString(16)}.bin`), ram);
  writeFileSync(resolve(out, `regs-${addr.toString(16)}.json`), JSON.stringify(regs, null, 1));
  console.log(hex(addr), 'regs', Object.entries(regs).map(([k, v]) => `${k}=${hex(v, k === 'PC' ? 4 : 2)}`).join(' '));
  console.log('  RAM sha256', sha(ram));
  compare(addr, ram);
}
await mon.quit();
