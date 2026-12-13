// Arranque fiel de un C64 PAL con las ROMs reales (KERNAL 901227-03, BASIC 901226-01, CHARGEN 901225-01):
// RESET -> inicialización del KERNAL -> BASIC "READY." -> el PRG se coloca en memoria como lo haría
// LOAD"…",8 (y se actualizan los punteros de BASIC) -> se tipea RUN en el búfer de teclado.
// Las ROMs no se distribuyen con el proyecto: las provee quien llama (herramientas de análisis).

import { C64 } from './c64.js';

export const READY_LOOP = [0xE5CD, 0xE5D4];   // espera de tecla del editor de pantalla (BASIC listo)

export function bootWithRoms(roms, { machine = null, maxCycles = 4_000_000 } = {}) {
  const m = machine || new C64();
  m.bus.kernal = roms.kernal; m.bus.basic = roms.basic; m.bus.chargen = roms.chargen;
  m.cpu.reset();
  const end = m.cycles + maxCycles;
  // el editor queda esperando en $E5CD-$E5D4 con el búfer vacío
  while (m.cycles < end) {
    m.step();
    if (m.cycles > 2_000_000 && READY_LOOP.includes(m.cpu.pc)) return m;
  }
  throw new Error('el KERNAL no llegó a READY');
}

// Coloca el PRG como LOAD (dirección de carga del archivo) y deja listos los punteros de BASIC si es $0801.
export function loadLikeKernal(m, prg) {
  const { load, end } = m.loadPrg(prg);
  const ram = m.bus.ram;
  ram[0xAE] = end & 0xFF; ram[0xAF] = end >> 8;            // fin de la carga (EAL)
  if (load === 0x0801) {
    for (const p of [0x2D, 0x2F, 0x31]) { ram[p] = end & 0xFF; ram[p + 1] = end >> 8; }   // VARTAB, ARYTAB, STREND
  }
  return { load, end };
}

// Tipea un texto en el búfer de teclado del KERNAL ($0277, cantidad en $C6).
export function typeText(m, text) {
  const ram = m.bus.ram;
  const bytes = [...text].map(ch => ch === '\n' ? 0x0D : ch.toUpperCase().charCodeAt(0));
  if (bytes.length > 10) throw new Error('el búfer de teclado del KERNAL admite 10 caracteres');
  bytes.forEach((b, i) => { ram[0x0277 + i] = b; });
  ram[0xC6] = bytes.length;
}
