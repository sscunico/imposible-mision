// Valida el núcleo 6510 con la suite funcional de Klaus Dormann (opcodes documentados + modo decimal).
// El binario se descarga en _external/klaus2m5 (ver README). Éxito: el PC queda atrapado en $3469.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CPU6510 } from '../src/cpu/cpu6510.js';

const BIN = fileURLToPath(new URL('../_external/klaus2m5/6502_functional_test.bin', import.meta.url));

test('Klaus Dormann 6502 functional test', { skip: !existsSync(BIN) && 'falta el binario de la suite' }, () => {
  const mem = new Uint8Array(readFileSync(BIN));
  const cpu = new CPU6510({ read: a => mem[a], write: (a, v) => { mem[a] = v; } });
  cpu.pc = 0x0400;
  let prev = -1, same = 0, steps = 0;
  while (steps < 200_000_000) {
    const pc = cpu.pc;
    cpu.step();
    steps++;
    if (cpu.pc === pc) {
      if (++same > 2) break;
    } else same = 0;
    prev = pc;
  }
  assert.equal(cpu.pc.toString(16), '3469', `trap en $${cpu.pc.toString(16)} tras ${steps} instrucciones (test ${mem[0x0200].toString(16)})`);
});
