// Hace dibujar las salas nuevas por el propio juego (emulado) y arma hojas de contacto; además comprueba que al
// entrar por cada puerta el agente aparezca parado (sin caer ni morir) después de 3 segundos sin tocar nada.
// Uso: node tools/rooms/render.mjs [carpeta=tests/browser/salas] [desde=0] [hasta=50] [--cada-una]
// (con --cada-una guarda además una captura por sala)

import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootSnapshot } from '../lib/session.mjs';
import { writeContactSheet } from '../lib/contact-sheet.mjs';
import { writeIndexedPNG } from '../lib/png.mjs';
import { PAL, PALETTE_COLODORE } from '../../src/graphics/vic2.js';
import { saveState, loadState } from '../../src/machine/state.js';
import { applyMods } from '../../src/game/mods.js';
import { loadNewRooms } from '../../src/game/expansion.js';
import { roomClass, liftBytes } from '../../src/game/room-format.js';
import { JOY } from '../../src/machine/c64.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CANON = { A0: 0x00, A1: 0x01, B0: 0x08, B1: 0x09, C0: 0x10, C1: 0x13, D0: 0x18, D1: 0x19 };

export function elevatorSnapshot() {
  const m = bootSnapshot(0);
  applyMods(m, { noRobotDeath: true, infiniteTime: true });
  const frames = n => { for (let i = 0; i < n; i++) m.runFrame(); };
  frames(300); m.joy2 = JOY.FIRE; frames(10); m.joy2 = 0; frames(300);
  let n = 0; while (m.cpu.pc !== 0x3A15 && n++ < 1e6) m.step();
  return { snap: saveState(m), chargen: m.bus.chargen };
}

// Entra a una sala nueva (bytes) por un lado ('left' o 'right') desde el pasillo, como lo hace el juego en $8B9B.
export function enterNewRoom({ snap, chargen }, nr, side) {
  const m = loadState(snap); m.bus.chargen = chargen;
  const ram = m.bus.ram, id = CANON[roomClass(nr.room)];
  ram.set(nr.bytes, 0x0400);
  ram.set(liftBytes(nr.room), 0x0600);
  ram[0x0E70 + 2 * id] = 0x00; ram[0x0E71 + 2 * id] = 0x04;
  const lifts = 0x0400 + nr.room.liftsOffset;
  ram[0x2014] = lifts & 0xFF; ram[0x2015] = lifts >> 8; ram[0x2050] = 0x00; ram[0x2051] = 0x06;
  ram[0x7E] = id; ram[0x7F] = side === 'left' ? 0 : 1;
  m.cpu.pc = 0x8B9B;
  return m;
}

const feetRow = m => (m.bus.ram[0x8DCD + m.bus.ram[0x3F]] + m.bus.ram[0x2D] - 0x32) / 8;

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const args = process.argv.slice(2).filter(a => a !== '--cada-una');
  const each = process.argv.includes('--cada-una');
  const out = resolve(ROOT, args[0] || 'tests/browser/salas');
  const from = Number(args[1] || 0), to = Number(args[2] || 50);
  mkdirSync(out, { recursive: true });
  const base = elevatorSnapshot();
  const rooms = loadNewRooms().slice(from, to);
  const shots = [];
  let problems = 0;
  rooms.forEach((nr, k) => {
    const sides = nr.room.doors.map(d => (d.col === 0 ? 'left' : 'right'));
    const report = [];
    sides.forEach((side, j) => {
      const m = enterNewRoom(base, nr, side);
      for (let i = 0; i < 150; i++) m.runFrame();
      const ok = m.bus.ram[0x43] === 0 && m.bus.ram[0x41] === 0 && m.cpu.pc !== 0x8B9B;
      const row = feetRow(m);
      report.push(`${side} ${ok ? 'parado' : 'PROBLEMA'} (fila ${row.toFixed(1)})`);
      if (!ok) problems++;
      if (j === 0) {
        shots.push(m.vic.frame.slice());
        if (each) writeIndexedPNG(resolve(out, `sala-${String(from + k + 32).padStart(2, '0')}.png`), PAL.VISIBLE_W, PAL.VISIBLE_H, m.vic.frame, PALETTE_COLODORE, 2);
      }
    });
    console.log(`${nr.name} [${roomClass(nr.room)}] ${nr.bytes.length} bytes: ${report.join(' · ')}`);
  });
  for (let i = 0; i < shots.length; i += 25) {
    writeContactSheet(resolve(out, `salas-${from + i + 32}-${Math.min(from + i + 25, to) + 31}.png`), shots.slice(i, i + 25), { cols: 5 });
  }
  console.log(problems ? `${problems} entradas con problemas` : 'todas las entradas bien');
}
