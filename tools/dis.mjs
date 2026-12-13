// Desensambla un rango de un volcado de RAM de 64 KB.
// Uso: node tools/dis.mjs <ram.bin> <desde_hex> <hasta_hex>
import { readFileSync } from 'node:fs';
import { disasmAt } from '../src/debug/disasm6502.js';

const [path, fromHex, toHex] = process.argv.slice(2);
const ram = new Uint8Array(readFileSync(path));
const bus = { read: a => ram[a & 0xFFFF], peek: a => ram[a & 0xFFFF] };
let pc = parseInt(fromHex, 16);
const to = parseInt(toHex, 16);
const lines = [];
while (pc < to) {
  const i = disasmAt(bus, pc);
  const bytes = i.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  lines.push(`${pc.toString(16).toUpperCase().padStart(4, '0')}  ${bytes.padEnd(9)} ${i.text}`);
  pc += i.len;
}
console.log(lines.join('\n'));
