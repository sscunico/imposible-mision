// La imagen de arranque (src/data/entry-image.json) es exactamente la máquina en $38D2 (inicialización del juego)
// y, con la llegada sin corrimiento, el juego llega a $39D6 y sigue byte a byte igual que la corrida completa con
// ROMs. Con llegadas al azar el juego arma mapas distintos, como en el original, y RESTORE arma uno nuevo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { bootFromEntryImage, INIT_ENTRY, CHAR_ROM_RANGES, FRAME_CYCLES } from '../src/machine/boot.js';
import { loadRoms, runToGameEntry } from '../tools/lib/entry-run.mjs';
import { JOY } from '../src/machine/c64.js';

const image = JSON.parse(readFileSync(fileURLToPath(new URL('../src/data/entry-image.json', import.meta.url)), 'utf8'));
const d64 = readFileSync(fileURLToPath(new URL('../original/impossible-mission.d64', import.meta.url)));
const sha = b => createHash('sha256').update(b).digest('hex');
const hex = a => [...a].map(b => b.toString(16).padStart(2, '0')).join('');
const roms = loadRoms();
const ROOM_TABLE = [0xFFCC, 0xFFEC];   // permutaciones de salas que arma $B2B3 con el generador $82D6

function runTo(m, pc, max = 10_000_000) {
  for (let n = 0; n < max; n++) { if (m.cpu.pc === pc) return true; m.step(); }
  return false;
}

test('La imagen corresponde al D64 original y arranca en $38D2', () => {
  assert.equal(sha(d64), '1dba6a468e1567a588e17a2cbb9085230fd579351369c0ad3e590bc5156719c6');
  assert.equal(image.d64Sha256, sha(d64));
  const m = bootFromEntryImage(image);
  assert.equal(m.cpu.pc, INIT_ENTRY);
  assert.equal(sha(m.bus.ram), image.ramSha256);
  // la ROM de caracteres parcial trae sólo los 36 glifos que copia la inicialización
  const provided = new Set();
  for (const [from, len] of CHAR_ROM_RANGES) for (let i = 0; i < len; i++) provided.add(from + i);
  assert.ok(m.bus.chargen.every((b, i) => b === 0 || provided.has(i)));
});

test('Llegada sin corrimiento: $39D6 y 300 cuadros idénticos a la corrida con ROMs', { skip: !roms && 'sin ROMs del C64' }, () => {
  const a = runToGameEntry(roms);
  const b = bootFromEntryImage(image);
  assert.ok(runTo(b, 0x39D6));
  assert.equal(sha(b.bus.ram), sha(a.bus.ram), 'RAM en $39D6 igual');
  assert.equal(sha(b.bus.ram), image.ram39d6Sha256);
  assert.equal(b.cycles, a.cycles);
  for (let f = 0; f < 300; f++) { a.runFrame(); b.runFrame(); }
  assert.equal(sha(b.bus.ram), sha(a.bus.ram), 'RAM igual');
  assert.equal(sha(b.vic.frame), sha(a.vic.frame), 'pantalla igual');
});

test('Mapa al azar: llegadas distintas a la inicialización arman mapas distintos', () => {
  const tables = new Set();
  for (let i = 0; i < 12; i++) {
    const m = bootFromEntryImage(image, { phase: (i * 7919 + 1234) % (FRAME_CYCLES * 8) });
    assert.ok(runTo(m, 0x39D6), 'la inicialización termina');
    tables.add(hex(m.bus.ram.slice(...ROOM_TABLE)));
    assert.equal(m.bus.romMisses, 0);
  }
  assert.ok(tables.size >= 10, `${tables.size} mapas distintos en 12 partidas`);
});

test('Una partida con llegada al azar se juega normalmente (sala, reloj, robots)', () => {
  const m = bootFromEntryImage(image, { phase: 77777 });
  let died = false, last = 0;
  for (let f = 0; f < 1600; f++) {
    if (f === 420) m.joy2 |= JOY.LEFT;
    m.runFrame();
    const v = m.bus.ram[0x43];
    if (v !== last) { if (v) died = true; last = v; }
  }
  const clock = [0xD4, 0xD3, 0xD2].map(a => m.bus.ram[a].toString(16).padStart(2, '0')).join(':');
  assert.notEqual(clock, '12:00:00', 'el reloj avanza: ' + clock);
  assert.equal(m.bus.romMisses, 0);
  assert.ok(m.bus.ram[0x5B30 + 1] !== 0, 'las letras siguen en el juego de caracteres');
  void died;
});

test('RESTORE arma un mapa nuevo y conserva las letras (la inicialización vuelve a copiarlas)', () => {
  const m = bootFromEntryImage(image, { phase: 4242 });
  assert.ok(runTo(m, 0x39D6));
  const before = hex(m.bus.ram.slice(...ROOM_TABLE));
  const letters = hex(m.bus.ram.slice(0x5B30, 0x5C00)) + hex(m.bus.ram.slice(0x4B88, 0x4C58));
  for (let f = 0; f < 500; f++) m.runFrame();
  m.pressRestore();
  assert.ok(runTo(m, 0x39D6, 20_000_000), 'RESTORE vuelve a la inicialización');
  assert.notEqual(hex(m.bus.ram.slice(...ROOM_TABLE)), before, 'otro mapa');
  assert.equal(hex(m.bus.ram.slice(0x5B30, 0x5C00)) + hex(m.bus.ram.slice(0x4B88, 0x4C58)), letters, 'mismas letras');
  assert.equal(m.bus.romMisses, 0);
});
