// La línea de arriba del tablero del ascensor (src/game/split-fix.js): el juego cambiaba los colores del tablero en
// medio de esa línea y el punto del cambio saltaba de un cuadro a otro (parpadeo). Con la corrección no cambia más.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { installSplitFix, SPLIT } from '../src/game/split-fix.js';

const W = 384, ROW = 154;   // línea 170 del VIC-II en el cuadro de 384 x 272

// Cuántos cuadros cambia sólo la última línea del pasillo (sin que cambie nada arriba): eso es el parpadeo.
function flicker(fix) {
  const m = bootSnapshot(12345);
  const f = fix ? installSplitFix(m) : null;
  for (let i = 0; i < 700; i++) m.runFrame();
  let prev = Uint8Array.from(m.vic.frame), alone = 0;
  for (const [dir, n] of [['UP', 120], ['LEFT', 100], ['RIGHT', 150]]) {
    m.joy2 = JOY[dir];
    for (let i = 0; i < n; i++) {
      m.runFrame();
      const b = m.vic.frame;
      const changed = y => { for (let x = 0; x < W; x++) if (prev[y * W + x] !== b[y * W + x]) return true; return false; };
      let above = false;
      for (let y = 140; y < ROW && !above; y++) above = changed(y);
      if (changed(ROW) && !above) alone++;
      prev = Uint8Array.from(b);
    }
  }
  return { alone, fix: f };
}

test('Sin la corrección la línea parpadea moviendo el ascensor y el agente; con la corrección, nunca', () => {
  const before = flicker(false), after = flicker(true);
  assert.ok(before.alone >= 20, `sin corrección parpadea en ${before.alone} cuadros`);
  assert.equal(after.alone, 0, 'con la corrección no parpadea');
  assert.ok(after.fix.deferred > 1000, `los tres colores se escriben al final de la línea (${after.fix.deferred})`);
});

test('Los colores del tablero se escriben recién en el borde: la memoria y el resto del juego no cambian', () => {
  const m = bootSnapshot(0);
  // Se anota lo que de verdad le llega al VIC-II (debajo de la corrección).
  const writes = [];
  const write = m.vic.write.bind(m.vic);
  m.vic.write = (r, v) => { if (r >= 0x21 && r <= 0x23 && m.vic.raster === 170) writes.push(m.vic.cycle); write(r, v); };
  const fix = installSplitFix(m);
  for (let i = 0; i < 760; i++) m.runFrame();
  assert.ok(fix.deferred > 0);
  // Ya no hay escrituras de esos colores mientras se dibuja la línea 170 (ciclos 16 a 56).
  assert.ok(writes.length === 0 || writes.every(c => c > 56), `ciclos: ${[...new Set(writes)].join(', ')}`);
  // Si el código del juego no es el esperado, no se instala.
  const other = bootSnapshot(0);
  other.bus.ram[SPLIT.colors + 1] ^= 0xFF;
  assert.equal(installSplitFix(other), null);
});
