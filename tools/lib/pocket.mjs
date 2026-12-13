// Ayudas para manejar la computadora de bolsillo en partidas emuladas (pruebas y demostraciones del botón "Orientar
// piezas"): joystick por cuadros, guante, llamadas a rutinas del juego desde la vuelta de su bucle y piezas de prueba.
import { JOY } from '../../src/machine/c64.js';
import { saveState, loadState } from '../../src/machine/state.js';
import { PIECE_LIST, PIECE_RECORDS, LIST_TOP, GLOVE_STATE, POCKET_LOOP } from '../../src/game/pieces.js';

export const FRAME = 312 * 63;
// Posiciones del guante (X/2, Y del sprite 4) que reconoce el despachador de teclas de $3C21 y el de $3B43.
export const TOP_PIECE = [0x34, 0xBC];      // pieza de arriba de la ventana de memoria
export const LOW_PIECE = [0x34, 0xD0];      // pieza de abajo
export const WORK_WINDOW = [0x48, 0xB4];    // ventana de trabajo de arriba, la del medio (soltar ahí)
export const LIST_UP_KEY = [0x17, 0xB4];    // flecha de arriba de la columna izquierda ($7A9F): la lista sube un
                                            // lugar y entra por abajo la pieza siguiente

export const flagsOf = (m, id) => m.bus.ram[PIECE_RECORDS + id * 4 + 3];
export const windowBytes = (m, base) => [...m.bus.ram.slice(base, base + 0x90)];
export function pieceList(m) {
  const r = m.bus.ram, out = [];
  for (let i = 0; i < 0x30 && r[PIECE_LIST + i] < 0x80; i++) out.push(r[PIECE_LIST + i]);
  return out;
}

export function clone(m) { const c = loadState(saveState(m)); c.bus.chargen = m.bus.chargen; return c; }
export function frames(m, n) { for (let i = 0; i < n; i++) m.runFrame(); }
export function hold(m, bits, n) { m.joy2 = bits; frames(m, n); m.joy2 = 0; }

export function runTo(m, pc, maxFrames = 600) {
  const end = m.cycles + maxFrames * FRAME;
  while (m.cpu.pc !== pc) {
    if (m.cycles > end) throw new Error('no llegó a $' + pc.toString(16).toUpperCase());
    m.step();
  }
}

// Ejecuta un tramo del juego desde `from` hasta una de `stops` y vuelve al punto donde estaba. Devuelve dónde paró.
export function block(m, from, stops) {
  const ret = m.cpu.pc;
  m.cpu.pc = from;
  const end = m.cycles + 100 * FRAME;
  while (!stops.includes(m.cpu.pc)) { if (m.cycles > end) throw new Error('el tramo no terminó'); m.step(); }
  const at = m.cpu.pc;
  m.cpu.pc = ret;
  return at;
}

// Llama a una subrutina del juego desde la vuelta del bucle (para preparar partidas de prueba).
export function jsr(m, addr) {
  const cpu = m.cpu, ret = cpu.pc, sp = cpu.sp;
  cpu.push(((ret - 1) >> 8) & 0xFF);
  cpu.push((ret - 1) & 0xFF);
  cpu.pc = addr;
  const end = m.cycles + 100 * FRAME;
  while (cpu.pc !== ret || cpu.sp !== sp) { if (m.cycles > end) throw new Error('no volvió'); m.step(); }
}

// Mueve el guante (o la pieza que arrastra: también es el sprite 4) con el joystick, de a un punto por cuadro.
export function moveTo(m, x, y) {
  for (let f = 0; f < 400; f++) {
    const px = ((m.bus.read(0xD010) & 0x10) << 4 | m.bus.read(0xD008)) >> 1, py = m.bus.read(0xD009);
    const bits = (px < x ? JOY.RIGHT : px > x ? JOY.LEFT : 0) | (py < y ? JOY.DOWN : py > y ? JOY.UP : 0);
    if (!bits) { m.joy2 = 0; return true; }
    m.joy2 = bits;
    m.runFrame();
  }
  m.joy2 = 0;
  return false;
}
export function click(m) { hold(m, JOY.FIRE, 4); frames(m, 12); }

// Desde el arranque: el agente espera en el ascensor y fuego enciende la computadora de bolsillo.
export function openPocket(m) {
  frames(m, 450);
  hold(m, JOY.FIRE, 6);
  frames(m, 60);
  runTo(m, POCKET_LOOP);
  if (m.bus.ram[GLOVE_STATE] !== 1) throw new Error('el guante no está libre');
}

// Pone piezas en la lista de piezas encontradas (como si se hubieran encontrado, con color $F5) y deja que el juego
// dibuje la ventana de memoria bajando la lista dos lugares ($7B32, la flecha de abajo: entra por arriba la pieza
// anterior) y sus marcas ($3F16). Con la computadora abierta.
export function putPieces(m, ids) {
  const ram = m.bus.ram;
  ids.forEach((id, i) => { ram[PIECE_LIST + i] = id; ram[0x4F25 + i] = 0xF5; });
  ram[PIECE_LIST + ids.length] = 0xFF;
  ram[LIST_TOP] = 2;
  jsr(m, 0x7B32);
  jsr(m, 0x7B32);
  jsr(m, 0x3F16);
}

// Encima en la ventana de trabajo las cuatro piezas de la lista (las dos de la ventana de memoria, sube la lista dos
// lugares y las otras dos). Devuelve false si el guante quedó trabado arrastrando una pieza que el juego rechazó.
export function stackFourPieces(m, { onStep = null } = {}) {
  const steps = [[TOP_PIECE, WORK_WINDOW], [LOW_PIECE, WORK_WINDOW], [LIST_UP_KEY], [LIST_UP_KEY],
    [TOP_PIECE, WORK_WINDOW], [LOW_PIECE, WORK_WINDOW]];
  for (const [i, targets] of steps.entries()) {
    for (const [x, y] of targets) {
      if (!moveTo(m, x, y)) return false;
      click(m);
    }
    if (onStep) onStep(i);
  }
  frames(m, 120);
  return true;
}
