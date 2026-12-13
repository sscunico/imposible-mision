// Sesión de análisis dinámico: arranca desde la imagen de entrada del juego ($38D2), registra cobertura
// y permite inyectar teclado/joystick por cuadro y guardar capturas.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C64, JOY } from '../../src/machine/c64.js';
import { PAL, PALETTE_COLODORE } from '../../src/graphics/vic2.js';
import { OPCODES } from '../../src/debug/disasm6502.js';
import { writeIndexedPNG } from './png.mjs';
import { bootFromEntryImage, GAME_ENTRY } from '../../src/machine/boot.js';

export { GAME_ENTRY };

// Matriz de teclado del C64: tecla -> [columna (PA), fila (PB)]
export { C64_KEYS as KEYS } from '../../src/input/keyboard-matrix.js';
import { C64_KEYS as KEYS } from '../../src/input/keyboard-matrix.js';

export function loadEntryImage() {
  return JSON.parse(readFileSync(fileURLToPath(new URL('../../src/data/entry-image.json', import.meta.url)), 'utf8'));
}

// phase: ciclos de corrimiento de la llegada a $38D2 (0 = partida de referencia; ver src/machine/boot.js)
export function bootSnapshot(phase = 0) {
  return bootFromEntryImage(loadEntryImage(), { phase });
}

export function screenshot(m, path, scale = 2) {
  writeIndexedPNG(path, PAL.VISIBLE_W, PAL.VISIBLE_H, m.vic.frame, PALETTE_COLODORE, scale);
}

export class Coverage {
  constructor(m) {
    this.m = m;
    this.exec = new Uint32Array(65536);
    this.operand = new Uint8Array(65536);
    this.rd = new Uint32Array(65536);
    this.wr = new Uint32Array(65536);
    this.vic = new Uint8Array(65536);
    this.readers = new Map();
    this.writers = new Map();
    this.calls = new Map();       // destino JSR -> Set(origen)
    this.indirect = new Map();    // JMP ($xxxx) origen -> Set(destino)
    this.irqEntries = 0; this.nmiEntries = 0;
    this.ioReads = new Map();     // registro I/O -> Set(pc)
    this.ioWrites = new Map();
    this.selfMod = new Map();     // dirección de código escrita -> Set(pc escritor)
    const cpu = m.cpu, bus = m.bus;
    let inFetch = false, inDummy = false;
    const self = this;
    const origFetch = cpu.fetch;
    cpu.fetch = function () { inFetch = true; const v = origFetch.call(this); inFetch = false; return v; };
    cpu.dummy = function (a) { inDummy = true; this.bus.read(a); inDummy = false; };
    const origInterrupt = cpu.interrupt;
    cpu.interrupt = function (vector, isBrk) {
      if (vector === 0xFFFE && !isBrk) self.irqEntries++;
      if (vector === 0xFFFA) self.nmiEntries++;
      return origInterrupt.call(this, vector, isBrk);
    };
    const add = (map, k, v) => { let s = map.get(k); if (!s) map.set(k, s = new Set()); s.add(v); };
    bus.tracer = {
      read(addr, v, src) {
        if (inFetch || inDummy) return;
        self.rd[addr]++;
        if (src === 4) add(self.ioReads, addr, cpu.lastOpPC);
        else add(self.readers, addr, cpu.lastOpPC);
      },
      write(addr, v, src) {
        self.wr[addr]++;
        if (src === 4) add(self.ioWrites, addr, cpu.lastOpPC);
        else {
          add(self.writers, addr, cpu.lastOpPC);
          if (self.exec[addr] || self.operand[addr]) add(self.selfMod, addr, cpu.lastOpPC);
        }
      },
    };
    bus.vicTracer = (addr, kind) => { if (addr >= 0) self.vic[addr] |= kind; };
    this.addSet = add;
  }

  // Ejecuta una instrucción registrando ejecución y transferencias de control.
  step() {
    const m = this.m, cpu = m.cpu;
    if (m.vic.isBlocked()) { m.step(); return; }
    const pc = cpu.pc;
    if (this.onStep) this.onStep(pc);
    const op = m.bus.peek(pc);
    const info = OPCODES[op];
    m.step();
    if (cpu.lastOpPC !== pc) return; // fue una entrada de interrupción
    this.exec[pc]++;
    for (let i = 1; i < info.len; i++) this.operand[(pc + i) & 0xFFFF] = 1;
    if (op === 0x20) this.addSet(this.calls, cpu.pc, pc);
    else if (op === 0x6C) this.addSet(this.indirect, pc, cpu.pc);
  }

  runFrames(n, onFrame) {
    const m = this.m;
    for (let i = 0; i < n; i++) {
      const f = m.vic.frameCount;
      while (m.vic.frameCount === f) this.step();
      if (onFrame) onFrame(m.vic.frameCount);
    }
  }
}

export function pressKey(m, name, down = true) {
  const k = KEYS[name];
  if (!k) throw new Error('tecla desconocida ' + name);
  m.setKey(k[0], k[1], down);
}

export { JOY };
