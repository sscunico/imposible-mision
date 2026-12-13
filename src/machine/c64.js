// Máquina C64 PAL: CPU 6510 + bus + VIC-II + SID + CIA1/CIA2 + teclado/joysticks.
// La CPU ejecuta instrucciones completas; cuando el VIC-II tiene BA bajo (badline o DMA de
// sprites) la CPU no avanza y el reloj corre igual (robo de ciclos).

import { CPU6510 } from '../cpu/cpu6510.js';
import { C64Bus } from '../memory/c64bus.js';
import { VIC2, PAL } from '../graphics/vic2.js';
import { SID6581 } from '../audio/sid6581.js';
import { CIA6526 } from '../input/cia6526.js';

export const IRQ_VIC = 1, IRQ_CIA1 = 2;
export const CYCLES_PER_FRAME = PAL.LINES * PAL.CYCLES; // 19656
export const CPU_HZ = 985248;

// Joystick: bits activos en bajo de CIA1 (puerto 2 en PA, puerto 1 en PB).
export const JOY = { UP: 0x01, DOWN: 0x02, LEFT: 0x04, RIGHT: 0x08, FIRE: 0x10 };

export class C64 {
  constructor() {
    this.bus = new C64Bus();
    this.cpu = new CPU6510(this.bus);
    this.vic = new VIC2(this.bus, a => this.cpu.setIrq(IRQ_VIC, a));
    this.sid = new SID6581();
    this.cia1 = new CIA6526('CIA1', a => this.cpu.setIrq(IRQ_CIA1, a));
    this.cia2 = new CIA6526('CIA2', a => this.cpu.setNmi(a));
    this.bus.vic = this.vic; this.bus.sid = this.sid;
    this.bus.cia1 = this.cia1; this.bus.cia2 = this.cia2;
    this.keyMatrix = new Uint8Array(8); // keyMatrix[columna] = filas presionadas (bit = 1)
    this.joy1 = 0;  // bits JOY presionados (activo en alto acá; se invierten al leer)
    this.joy2 = 0;
    this.cycles = 0;
    this.stalledCycles = 0;

    this.cia1.portAIn = (paOut, pbOut) => {
      let v = 0xFF & ~this.joy2;
      for (let c = 0; c < 8; c++) {
        const rows = this.keyMatrix[c];
        if (rows && (rows & ~pbOut & 0xFF)) v &= ~(1 << c);
      }
      return v;
    };
    this.cia1.portBIn = (pbOut, paOut) => {
      const pa = paOut & ~this.joy2;
      let v = 0xFF & ~this.joy1;
      for (let c = 0; c < 8; c++) if (!(pa & (1 << c))) v &= ~this.keyMatrix[c];
      return v;
    };
    this.cia2.portAIn = () => 0xFF;
    this.cia2.portBIn = () => 0xFF;

    // Último cuadro completo (lo copia el VIC al terminar cada cuadro) para mostrarlo sin cortes.
    this.frontFrame = new Uint8Array(PAL.VISIBLE_W * PAL.VISIBLE_H);
    this.framesDone = 0;
    // Capas que dibujan las modificaciones sobre la imagen terminada (por ejemplo, subtítulos en el borde); no
    // cambian nada de la máquina: sólo la copia que se muestra.
    this.overlays = [];
    this.vic.onFrame = vic => {
      this.frontFrame.set(vic.frame);
      for (const draw of this.overlays) draw(this.frontFrame);
      this.framesDone++;
    };
  }

  // Tecla RESTORE: en el C64 genera un pulso en la línea NMI.
  pressRestore() {
    this.cpu.setNmi(true);
    this.cpu.setNmi(false);
  }

  releaseAllKeys() {
    this.keyMatrix.fill(0);
    this.joy1 = 0; this.joy2 = 0;
  }

  clock(n) {
    this.vic.clock(n);
    this.cia1.clock(n);
    this.cia2.clock(n);
    this.sid.clock(n);
    this.cycles += n;
  }

  // Ganchos: una función de JavaScript que corre justo antes de que la CPU ejecute la instrucción de una dirección
  // (no cuando en ese paso atiende una interrupción). La función puede leer y cambiar la máquina, incluso el PC: la
  // CPU sigue desde el PC que quede. Los usan las modificaciones que necesitan más que cambiar bytes (src/game/).
  // Varias funciones en la misma dirección corren en el orden en que se agregaron.
  addHook(addr, fn) {
    if (!this.hooks) { this.hooks = new Map(); this.hookFlags = new Uint8Array(65536); }
    const list = this.hooks.get(addr);
    if (list) list.push(fn); else this.hooks.set(addr, [fn]);
    this.hookFlags[addr] = 1;
  }

  runHooks(pc) {
    for (const fn of this.hooks.get(pc)) fn(this);
  }

  // Ejecuta una instrucción de CPU (o un ciclo robado). Devuelve ciclos transcurridos.
  step() {
    if (this.vic.isBlocked()) {
      this.clock(1);
      this.stalledCycles++;
      return 1;
    }
    if (this.hookFlags && this.hookFlags[this.cpu.pc] && this.cpu.willExecute()) this.runHooks(this.cpu.pc);
    const c = this.cpu.step();
    this.clock(c);
    return c;
  }

  runCycles(n) {
    const end = this.cycles + n;
    while (this.cycles < end) this.step();
  }

  runFrame() {
    const f = this.vic.frameCount;
    while (this.vic.frameCount === f) this.step();
  }

  loadPrg(bytes) {
    const load = bytes[0] | (bytes[1] << 8);
    this.bus.ram.set(bytes.subarray(2), load);
    return { load, end: load + bytes.length - 2 };
  }

  setKey(col, row, down) {
    if (down) this.keyMatrix[col] |= 1 << row; else this.keyMatrix[col] &= ~(1 << row);
  }

  cpuState() {
    const c = this.cpu;
    return { pc: c.pc, a: c.a, x: c.x, y: c.y, sp: c.sp, p: c.p, cycles: this.cycles };
  }
}
