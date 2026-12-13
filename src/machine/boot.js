// Arranque de Impossible Mission sin ROMs, desde la imagen de la máquina al empezar la inicialización del juego
// ($38D2), derivada del D64 por tools/entry.mjs (intro y menú del crack con las ROMs reales, sin trucos).
//
// Mapa aleatorio, como en el original: la inicialización arma salas, robots y puzzles con el generador $82D6, que
// mezcla un registro de desplazamiento ($EB/$EC, siempre $86/$86 al cargar) con la línea de barrido ($D012). En un
// C64 real la línea en la que llega cada llamada depende de cuándo apretó las teclas el jugador al cargar; acá se
// reproduce corriendo VIC-II, CIAs y SID una cantidad de ciclos al azar ("phase") mientras la CPU espera en $38D2,
// que equivale a llegar a la inicialización en otro momento. Con phase = 0 la partida es la de referencia (la misma
// que la corrida con ROMs). Ver reverse-engineering/entry-point.md.
//
// La inicialización (y RESTORE, que vuelve a $38D2 por el vector NMI) copia de la ROM de caracteres las letras y
// los dígitos ($39AB-$39D4): la imagen trae sólo esos 36 glifos (288 bytes), que se ponen en una ROM de caracteres
// parcial; el resto queda en cero. Es lo único de una ROM que usa el juego.

import { loadState } from './state.js';

export const INIT_ENTRY = 0x38D2;
export const GAME_ENTRY = INIT_ENTRY;
// [desplazamiento en la ROM de caracteres, largo]: letras A-Z (códigos 1-26) y dígitos 0-9 (códigos $30-$39)
export const CHAR_ROM_RANGES = [[0x008, 0xD0], [0x180, 0x50]];
export const FRAME_CYCLES = 312 * 63;

function fromBase64(s) {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64'));
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function partialCharRom(image) {
  const rom = new Uint8Array(4096);
  for (const [from] of CHAR_ROM_RANGES) rom.set(fromBase64(image.charRom[from.toString(16)]), from);
  return rom;
}

// Número de ciclos al azar para la llegada a la inicialización (hasta 8 cuadros: cubre todas las fases).
export function randomPhase() {
  const c = globalThis.crypto;
  const r = c && c.getRandomValues ? c.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 2 ** 32);
  return r % (FRAME_CYCLES * 8);
}

export function bootFromEntryImage(image, { phase = 0, machine = null } = {}) {
  const m = loadState({ state: image.state, ram: fromBase64(image.ram), colorRam: fromBase64(image.colorRam) }, machine);
  if (m.cpu.pc !== INIT_ENTRY) throw new Error('la imagen no está en $38D2');
  m.bus.chargen = partialCharRom(image);
  // La CPU espera en $38D2 (con las IRQ enmascaradas y sin fuentes de NMI) mientras corren los demás chips.
  for (let left = phase; left > 0; left -= 63) m.clock(Math.min(63, left));
  m.bootPhase = phase;
  return m;
}
