// Lleva el archivo principal del crack hasta la inicialización del juego de Epyx ($38D2) en el emulador propio,
// con las ROMs reales: LOAD + RUN, descompresor, intro (ESPACIO), título (ESPACIO), menú del crack
// ("T" trucos, cinco "N" = ningún truco, "L" = conservar los récords del disco) y el cargador de récords del crack hecho en
// alto nivel con el archivo "I.MISSION HI/REM" del propio disco (no hay 1541 emulada).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootWithRoms, loadLikeKernal, typeText } from '../../src/machine/rom-boot.js';
import { ROM_FILES } from '../vice/paths.mjs';
import { C64_KEYS } from '../../src/input/keyboard-matrix.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const INIT_START = 0x38D2;          // inicialización del juego (después del cargador de récords)
export const GAME_ENTRY = 0x39D6;          // después de copiar letras y dígitos de la ROM de caracteres ($39AB-$39D4)
export const CRACK_HISCORE_LOADER = 0x3855;

export function loadRoms() {
  if (!ROM_FILES) return null;
  try {
    return Object.fromEntries(Object.entries(ROM_FILES).map(([k, p]) => [k, new Uint8Array(readFileSync(p))]));
  } catch { return null; }
}

// waits (opcional): ciclos extra antes de cada tecla, como el tiempo de reacción de una persona:
// { intro, title, menu } (por defecto 0: la secuencia de referencia de la imagen de arranque).
export function runToGameEntry(roms = loadRoms(), { onInitStart = null, waits = {} } = {}) {
  if (!roms) throw new Error('faltan las ROMs del C64 (VICE): ver tools/vice/paths.mjs');
  const m = bootWithRoms(roms);
  loadLikeKernal(m, new Uint8Array(readFileSync(resolve(ROOT, 'original/files/IMP. MISSION_.prg'))));
  typeText(m, 'RUN\n');
  const key = (name, down) => { const [c, r] = C64_KEYS[name]; m.setKey(c, r, down); };
  const runUntil = (pred, maxCycles, what) => {
    const end = m.cycles + maxCycles;
    while (m.cycles < end) { m.step(); if (pred()) return; }
    throw new Error('no se llegó a ' + what);
  };
  // Aprieta una tecla 4 cuadros y la suelta 10; si stop() se cumple en el medio, se detiene ahí.
  const tapKey = (name, stop = () => false) => {
    for (const [down, frames] of [[true, 4], [false, 10]]) {
      key(name, down);
      const end = m.cycles + frames * 19656;
      while (m.cycles < end) { m.step(); if (stop()) { key(name, false); return true; } }
    }
    return stop();
  };
  runUntil(() => m.cpu.pc === 0x10D8, 60e6, 'la espera de la intro ($10D8)');
  m.runCycles(waits.intro || 0);
  tapKey('SPACE');
  runUntil(() => m.cpu.pc === 0x41C3, 60e6, 'la espera del título ($41C3)');
  m.runCycles(waits.title || 0);
  tapKey('SPACE');
  runUntil(() => m.cpu.pc === 0x4255, 60e6, 'el menú del crack ($4255)');
  m.runCycles(waits.menu || 0);
  for (const k of ['T', 'N', 'N', 'N', 'N', 'N']) tapKey(k);
  const atLoader = () => m.cpu.pc === CRACK_HISCORE_LOADER;
  if (!tapKey('L', atLoader)) runUntil(atLoader, 60e6, 'el cargador de récords ($3855)');
  // Cargador de récords ($3855-$38C7): con disquetera, LOAD"I.MISSION HI/REM",8,1 deja la tabla en $CF00 y
  // sigue en $38C8. Se hace lo mismo en alto nivel, después del SEI/CLD y con $01=$36 como el código original.
  runUntil(() => m.cpu.pc === 0x3867, 1e6, 'el SEI/CLD del cargador');
  const hiscore = new Uint8Array(readFileSync(resolve(ROOT, 'original/files/I.MISSION HI_REM.prg')));
  m.bus.ram.set(hiscore.subarray(2), hiscore[0] | (hiscore[1] << 8));
  m.bus.port = 0x36; m.bus.updateBanking();
  m.cpu.pc = 0x38C8;
  runUntil(() => m.cpu.pc === INIT_START, 1e6, 'la inicialización del juego ($38D2)');
  if (onInitStart) onInitStart(m);
  runUntil(() => m.cpu.pc === GAME_ENTRY, 5e6, 'el fin de las copias de la ROM de caracteres ($39D6)');
  return m;
}
