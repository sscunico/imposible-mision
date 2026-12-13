// Núcleo MOS 6510 (NMOS 6502) con conteo de ciclos por instrucción.
// - Incluye opcodes no documentados (los estables con su semántica conocida).
// - Reproduce las lecturas fantasma de los modos indexados y la doble escritura
//   de las instrucciones read-modify-write: los registros de I/O del C64
//   (ej. acuse de IRQ con INC/ASL $D019) dependen de ese comportamiento.
// - Modo decimal según el comportamiento NMOS (mismo algoritmo que VICE).

export const FLAG_C = 0x01, FLAG_Z = 0x02, FLAG_I = 0x04, FLAG_D = 0x08,
  FLAG_B = 0x10, FLAG_U = 0x20, FLAG_V = 0x40, FLAG_N = 0x80;

// Ciclos base por opcode (sin penalidades de cruce de página ni de saltos tomados).
const CYCLES = Uint8Array.from([
  7, 6, 0, 8, 3, 3, 5, 5, 3, 2, 2, 2, 4, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
  6, 6, 0, 8, 3, 3, 5, 5, 4, 2, 2, 2, 4, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
  6, 6, 0, 8, 3, 3, 5, 5, 3, 2, 2, 2, 3, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
  6, 6, 0, 8, 3, 3, 5, 5, 4, 2, 2, 2, 5, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
  2, 6, 2, 6, 3, 3, 3, 3, 2, 2, 2, 2, 4, 4, 4, 4,
  2, 6, 0, 6, 4, 4, 4, 4, 2, 5, 2, 5, 5, 5, 5, 5,
  2, 6, 2, 6, 3, 3, 3, 3, 2, 2, 2, 2, 4, 4, 4, 4,
  2, 5, 0, 5, 4, 4, 4, 4, 2, 4, 2, 4, 4, 4, 4, 4,
  2, 6, 2, 8, 3, 3, 5, 5, 2, 2, 2, 2, 4, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
  2, 6, 2, 8, 3, 3, 5, 5, 2, 2, 2, 2, 4, 4, 6, 6,
  2, 5, 0, 8, 4, 4, 6, 6, 2, 4, 2, 7, 4, 4, 7, 7,
]);

export class CPU6510 {
  constructor(bus) {
    this.bus = bus;
    this.a = 0; this.x = 0; this.y = 0;
    this.sp = 0xFD; this.pc = 0;
    this.p = FLAG_U | FLAG_I;
    this.cycles = 0;
    this.extra = 0;
    this.irqSources = 0;      // IRQ por nivel: máscara de fuentes activas (VIC, CIA1, ...)
    this.nmiLevel = false;    // NMI por flanco
    this.nmiPending = false;
    this.iCheck = -1;         // valor de I a usar en el próximo chequeo (latencia de CLI/SEI/PLP)
    this.jammed = false;
    this.lastOpPC = 0;
  }

  reset() {
    this.sp = (this.sp - 3) & 0xFF;
    this.p |= FLAG_I;
    this.pc = this.read(0xFFFC) | (this.read(0xFFFD) << 8);
    this.jammed = false;
    this.cycles += 7;
  }

  setIrq(sourceMask, active) {
    if (active) this.irqSources |= sourceMask; else this.irqSources &= ~sourceMask;
  }

  setNmi(active) {
    if (active && !this.nmiLevel) this.nmiPending = true;
    this.nmiLevel = active;
  }

  read(a) { return this.bus.read(a); }
  // Lectura fantasma del hardware (mismo efecto en el bus); separada para poder distinguirla al trazar.
  dummy(a) { this.bus.read(a); }
  write(a, v) { this.bus.write(a, v); }

  fetch() { const v = this.read(this.pc); this.pc = (this.pc + 1) & 0xFFFF; return v; }

  push(v) { this.write(0x100 | this.sp, v); this.sp = (this.sp - 1) & 0xFF; }
  pull() { this.sp = (this.sp + 1) & 0xFF; return this.read(0x100 | this.sp); }

  setNZ(v) { this.p = (this.p & 0x7D) | (v & 0x80) | (v ? 0 : FLAG_Z); }

  // --- modos de direccionamiento (devuelven dirección efectiva) ---
  aZp() { return this.fetch(); }
  aZpX() { const b = this.fetch(); this.dummy(b); return (b + this.x) & 0xFF; }
  aZpY() { const b = this.fetch(); this.dummy(b); return (b + this.y) & 0xFF; }
  aAbs() { const lo = this.fetch(); return lo | (this.fetch() << 8); }
  aIdx(base, idx, write) {
    const ea = (base + idx) & 0xFFFF;
    if (write || ((base ^ ea) & 0xFF00)) {
      this.dummy((base & 0xFF00) | (ea & 0xFF));
      if (!write) this.extra++;
    }
    return ea;
  }
  aAbsX(w) { return this.aIdx(this.aAbs(), this.x, w); }
  aAbsY(w) { return this.aIdx(this.aAbs(), this.y, w); }
  aIzx() {
    const b = this.fetch(); this.dummy(b);
    const p = (b + this.x) & 0xFF;
    return this.read(p) | (this.read((p + 1) & 0xFF) << 8);
  }
  aIzy(w) {
    const p = this.fetch();
    const base = this.read(p) | (this.read((p + 1) & 0xFF) << 8);
    return this.aIdx(base, this.y, w);
  }

  // --- operaciones ---
  adc(v) {
    const a = this.a, c = this.p & FLAG_C;
    if (this.p & FLAG_D) {
      let tmp = (a & 0x0F) + (v & 0x0F) + c;
      if (tmp > 0x09) tmp += 0x06;
      if (tmp <= 0x0F) tmp = (tmp & 0x0F) + (a & 0xF0) + (v & 0xF0);
      else tmp = (tmp & 0x0F) + (a & 0xF0) + (v & 0xF0) + 0x10;
      let p = this.p & ~(FLAG_N | FLAG_Z | FLAG_V | FLAG_C);
      if (!((a + v + c) & 0xFF)) p |= FLAG_Z;
      p |= tmp & 0x80;
      if (((a ^ tmp) & 0x80) && !((a ^ v) & 0x80)) p |= FLAG_V;
      if ((tmp & 0x1F0) > 0x90) tmp += 0x60;
      if ((tmp & 0xFF0) > 0xF0) p |= FLAG_C;
      this.p = p;
      this.a = tmp & 0xFF;
    } else {
      const tmp = a + v + c;
      let p = this.p & ~(FLAG_V | FLAG_C);
      if (!((a ^ v) & 0x80) && ((a ^ tmp) & 0x80)) p |= FLAG_V;
      if (tmp > 0xFF) p |= FLAG_C;
      this.p = p;
      this.a = tmp & 0xFF;
      this.setNZ(this.a);
    }
  }

  sbc(v) {
    const a = this.a, borrow = (this.p & FLAG_C) ? 0 : 1;
    const tmp = a - v - borrow;
    let p = this.p & ~(FLAG_V | FLAG_C | FLAG_N | FLAG_Z);
    if (((a ^ tmp) & 0x80) && ((a ^ v) & 0x80)) p |= FLAG_V;
    if (tmp >= 0) p |= FLAG_C;
    p |= tmp & 0x80;
    if (!(tmp & 0xFF)) p |= FLAG_Z;
    this.p = p;
    if (this.p & FLAG_D) {
      let ta = (a & 0x0F) - (v & 0x0F) - borrow;
      if (ta & 0x10) ta = ((ta - 6) & 0x0F) | ((a & 0xF0) - (v & 0xF0) - 0x10);
      else ta = (ta & 0x0F) | ((a & 0xF0) - (v & 0xF0));
      if (ta & 0x100) ta -= 0x60;
      this.a = ta & 0xFF;
    } else {
      this.a = tmp & 0xFF;
    }
  }

  cmp(r, v) {
    const t = r - v;
    this.p = (this.p & ~FLAG_C) | (t >= 0 ? FLAG_C : 0);
    this.setNZ(t & 0xFF);
  }

  asl(v) { this.p = (this.p & ~FLAG_C) | (v >> 7); v = (v << 1) & 0xFF; this.setNZ(v); return v; }
  lsr(v) { this.p = (this.p & ~FLAG_C) | (v & 1); v >>= 1; this.setNZ(v); return v; }
  rol(v) { const c = this.p & FLAG_C; this.p = (this.p & ~FLAG_C) | (v >> 7); v = ((v << 1) | c) & 0xFF; this.setNZ(v); return v; }
  ror(v) { const c = this.p & FLAG_C; this.p = (this.p & ~FLAG_C) | (v & 1); v = (v >> 1) | (c << 7); this.setNZ(v); return v; }
  inc(v) { v = (v + 1) & 0xFF; this.setNZ(v); return v; }
  dec(v) { v = (v - 1) & 0xFF; this.setNZ(v); return v; }

  rmw(addr, fn) {
    const v = this.read(addr);
    this.write(addr, v);
    const r = fn.call(this, v);
    this.write(addr, r);
    return r;
  }

  branch(cond) {
    const off = this.fetch();
    if (cond) {
      const target = (this.pc + ((off ^ 0x80) - 0x80)) & 0xFFFF;
      this.extra += ((target ^ this.pc) & 0xFF00) ? 2 : 1;
      this.pc = target;
    }
  }

  interrupt(vector, isBrk) {
    this.push(this.pc >> 8);
    this.push(this.pc & 0xFF);
    this.push((this.p & ~FLAG_B) | FLAG_U | (isBrk ? FLAG_B : 0));
    this.p |= FLAG_I;
    this.pc = this.read(vector) | (this.read(vector + 1) << 8);
  }

  // Ejecuta una instrucción (o la entrada a una interrupción). Devuelve los ciclos consumidos.
  // ¿El próximo step() ejecuta la instrucción en this.pc? (y no una interrupción ni la CPU trabada)
  willExecute() {
    if (this.jammed || this.nmiPending) return false;
    const iFlag = this.iCheck >= 0 ? this.iCheck : (this.p & FLAG_I);
    return !(this.irqSources && !iFlag);
  }

  step() {
    if (this.jammed) { this.cycles += 1; return 1; }
    if (this.nmiPending) {
      this.nmiPending = false;
      this.interrupt(0xFFFA, false);
      this.cycles += 7; this.iCheck = -1;
      return 7;
    }
    const iFlag = this.iCheck >= 0 ? this.iCheck : (this.p & FLAG_I);
    this.iCheck = -1;
    if (this.irqSources && !iFlag) {
      this.interrupt(0xFFFE, false);
      this.cycles += 7;
      return 7;
    }
    this.lastOpPC = this.pc;
    const op = this.fetch();
    this.extra = 0;
    let ea;
    switch (op) {
      // ---- carga / almacenamiento ----
      case 0xA9: this.a = this.fetch(); this.setNZ(this.a); break;
      case 0xA5: this.a = this.read(this.aZp()); this.setNZ(this.a); break;
      case 0xB5: this.a = this.read(this.aZpX()); this.setNZ(this.a); break;
      case 0xAD: this.a = this.read(this.aAbs()); this.setNZ(this.a); break;
      case 0xBD: this.a = this.read(this.aAbsX(false)); this.setNZ(this.a); break;
      case 0xB9: this.a = this.read(this.aAbsY(false)); this.setNZ(this.a); break;
      case 0xA1: this.a = this.read(this.aIzx()); this.setNZ(this.a); break;
      case 0xB1: this.a = this.read(this.aIzy(false)); this.setNZ(this.a); break;
      case 0xA2: this.x = this.fetch(); this.setNZ(this.x); break;
      case 0xA6: this.x = this.read(this.aZp()); this.setNZ(this.x); break;
      case 0xB6: this.x = this.read(this.aZpY()); this.setNZ(this.x); break;
      case 0xAE: this.x = this.read(this.aAbs()); this.setNZ(this.x); break;
      case 0xBE: this.x = this.read(this.aAbsY(false)); this.setNZ(this.x); break;
      case 0xA0: this.y = this.fetch(); this.setNZ(this.y); break;
      case 0xA4: this.y = this.read(this.aZp()); this.setNZ(this.y); break;
      case 0xB4: this.y = this.read(this.aZpX()); this.setNZ(this.y); break;
      case 0xAC: this.y = this.read(this.aAbs()); this.setNZ(this.y); break;
      case 0xBC: this.y = this.read(this.aAbsX(false)); this.setNZ(this.y); break;
      case 0x85: this.write(this.aZp(), this.a); break;
      case 0x95: this.write(this.aZpX(), this.a); break;
      case 0x8D: this.write(this.aAbs(), this.a); break;
      case 0x9D: this.write(this.aAbsX(true), this.a); break;
      case 0x99: this.write(this.aAbsY(true), this.a); break;
      case 0x81: this.write(this.aIzx(), this.a); break;
      case 0x91: this.write(this.aIzy(true), this.a); break;
      case 0x86: this.write(this.aZp(), this.x); break;
      case 0x96: this.write(this.aZpY(), this.x); break;
      case 0x8E: this.write(this.aAbs(), this.x); break;
      case 0x84: this.write(this.aZp(), this.y); break;
      case 0x94: this.write(this.aZpX(), this.y); break;
      case 0x8C: this.write(this.aAbs(), this.y); break;
      // ---- transferencias ----
      case 0xAA: this.dummy(this.pc); this.x = this.a; this.setNZ(this.x); break;
      case 0xA8: this.dummy(this.pc); this.y = this.a; this.setNZ(this.y); break;
      case 0x8A: this.dummy(this.pc); this.a = this.x; this.setNZ(this.a); break;
      case 0x98: this.dummy(this.pc); this.a = this.y; this.setNZ(this.a); break;
      case 0xBA: this.dummy(this.pc); this.x = this.sp; this.setNZ(this.x); break;
      case 0x9A: this.dummy(this.pc); this.sp = this.x; break;
      // ---- pila ----
      case 0x48: this.dummy(this.pc); this.push(this.a); break;
      case 0x08: this.dummy(this.pc); this.push(this.p | FLAG_B | FLAG_U); break;
      case 0x68: this.dummy(this.pc); this.dummy(0x100 | this.sp); this.a = this.pull(); this.setNZ(this.a); break;
      case 0x28: {
        this.dummy(this.pc); this.dummy(0x100 | this.sp);
        const old = this.p & FLAG_I;
        this.p = (this.pull() & ~FLAG_B) | FLAG_U;
        this.iCheck = old;
        break;
      }
      // ---- lógicas ----
      case 0x29: this.a &= this.fetch(); this.setNZ(this.a); break;
      case 0x25: this.a &= this.read(this.aZp()); this.setNZ(this.a); break;
      case 0x35: this.a &= this.read(this.aZpX()); this.setNZ(this.a); break;
      case 0x2D: this.a &= this.read(this.aAbs()); this.setNZ(this.a); break;
      case 0x3D: this.a &= this.read(this.aAbsX(false)); this.setNZ(this.a); break;
      case 0x39: this.a &= this.read(this.aAbsY(false)); this.setNZ(this.a); break;
      case 0x21: this.a &= this.read(this.aIzx()); this.setNZ(this.a); break;
      case 0x31: this.a &= this.read(this.aIzy(false)); this.setNZ(this.a); break;
      case 0x09: this.a |= this.fetch(); this.setNZ(this.a); break;
      case 0x05: this.a |= this.read(this.aZp()); this.setNZ(this.a); break;
      case 0x15: this.a |= this.read(this.aZpX()); this.setNZ(this.a); break;
      case 0x0D: this.a |= this.read(this.aAbs()); this.setNZ(this.a); break;
      case 0x1D: this.a |= this.read(this.aAbsX(false)); this.setNZ(this.a); break;
      case 0x19: this.a |= this.read(this.aAbsY(false)); this.setNZ(this.a); break;
      case 0x01: this.a |= this.read(this.aIzx()); this.setNZ(this.a); break;
      case 0x11: this.a |= this.read(this.aIzy(false)); this.setNZ(this.a); break;
      case 0x49: this.a ^= this.fetch(); this.setNZ(this.a); break;
      case 0x45: this.a ^= this.read(this.aZp()); this.setNZ(this.a); break;
      case 0x55: this.a ^= this.read(this.aZpX()); this.setNZ(this.a); break;
      case 0x4D: this.a ^= this.read(this.aAbs()); this.setNZ(this.a); break;
      case 0x5D: this.a ^= this.read(this.aAbsX(false)); this.setNZ(this.a); break;
      case 0x59: this.a ^= this.read(this.aAbsY(false)); this.setNZ(this.a); break;
      case 0x41: this.a ^= this.read(this.aIzx()); this.setNZ(this.a); break;
      case 0x51: this.a ^= this.read(this.aIzy(false)); this.setNZ(this.a); break;
      case 0x24: case 0x2C: {
        const v = this.read(op === 0x24 ? this.aZp() : this.aAbs());
        this.p = (this.p & 0x3D) | (v & 0xC0) | ((v & this.a) ? 0 : FLAG_Z);
        break;
      }
      // ---- aritméticas ----
      case 0x69: this.adc(this.fetch()); break;
      case 0x65: this.adc(this.read(this.aZp())); break;
      case 0x75: this.adc(this.read(this.aZpX())); break;
      case 0x6D: this.adc(this.read(this.aAbs())); break;
      case 0x7D: this.adc(this.read(this.aAbsX(false))); break;
      case 0x79: this.adc(this.read(this.aAbsY(false))); break;
      case 0x61: this.adc(this.read(this.aIzx())); break;
      case 0x71: this.adc(this.read(this.aIzy(false))); break;
      case 0xE9: case 0xEB: this.sbc(this.fetch()); break;
      case 0xE5: this.sbc(this.read(this.aZp())); break;
      case 0xF5: this.sbc(this.read(this.aZpX())); break;
      case 0xED: this.sbc(this.read(this.aAbs())); break;
      case 0xFD: this.sbc(this.read(this.aAbsX(false))); break;
      case 0xF9: this.sbc(this.read(this.aAbsY(false))); break;
      case 0xE1: this.sbc(this.read(this.aIzx())); break;
      case 0xF1: this.sbc(this.read(this.aIzy(false))); break;
      case 0xC9: this.cmp(this.a, this.fetch()); break;
      case 0xC5: this.cmp(this.a, this.read(this.aZp())); break;
      case 0xD5: this.cmp(this.a, this.read(this.aZpX())); break;
      case 0xCD: this.cmp(this.a, this.read(this.aAbs())); break;
      case 0xDD: this.cmp(this.a, this.read(this.aAbsX(false))); break;
      case 0xD9: this.cmp(this.a, this.read(this.aAbsY(false))); break;
      case 0xC1: this.cmp(this.a, this.read(this.aIzx())); break;
      case 0xD1: this.cmp(this.a, this.read(this.aIzy(false))); break;
      case 0xE0: this.cmp(this.x, this.fetch()); break;
      case 0xE4: this.cmp(this.x, this.read(this.aZp())); break;
      case 0xEC: this.cmp(this.x, this.read(this.aAbs())); break;
      case 0xC0: this.cmp(this.y, this.fetch()); break;
      case 0xC4: this.cmp(this.y, this.read(this.aZp())); break;
      case 0xCC: this.cmp(this.y, this.read(this.aAbs())); break;
      // ---- incrementos / decrementos ----
      case 0xE6: this.rmw(this.aZp(), this.inc); break;
      case 0xF6: this.rmw(this.aZpX(), this.inc); break;
      case 0xEE: this.rmw(this.aAbs(), this.inc); break;
      case 0xFE: this.rmw(this.aAbsX(true), this.inc); break;
      case 0xC6: this.rmw(this.aZp(), this.dec); break;
      case 0xD6: this.rmw(this.aZpX(), this.dec); break;
      case 0xCE: this.rmw(this.aAbs(), this.dec); break;
      case 0xDE: this.rmw(this.aAbsX(true), this.dec); break;
      case 0xE8: this.dummy(this.pc); this.x = (this.x + 1) & 0xFF; this.setNZ(this.x); break;
      case 0xC8: this.dummy(this.pc); this.y = (this.y + 1) & 0xFF; this.setNZ(this.y); break;
      case 0xCA: this.dummy(this.pc); this.x = (this.x - 1) & 0xFF; this.setNZ(this.x); break;
      case 0x88: this.dummy(this.pc); this.y = (this.y - 1) & 0xFF; this.setNZ(this.y); break;
      // ---- desplazamientos ----
      case 0x0A: this.dummy(this.pc); this.a = this.asl(this.a); break;
      case 0x06: this.rmw(this.aZp(), this.asl); break;
      case 0x16: this.rmw(this.aZpX(), this.asl); break;
      case 0x0E: this.rmw(this.aAbs(), this.asl); break;
      case 0x1E: this.rmw(this.aAbsX(true), this.asl); break;
      case 0x4A: this.dummy(this.pc); this.a = this.lsr(this.a); break;
      case 0x46: this.rmw(this.aZp(), this.lsr); break;
      case 0x56: this.rmw(this.aZpX(), this.lsr); break;
      case 0x4E: this.rmw(this.aAbs(), this.lsr); break;
      case 0x5E: this.rmw(this.aAbsX(true), this.lsr); break;
      case 0x2A: this.dummy(this.pc); this.a = this.rol(this.a); break;
      case 0x26: this.rmw(this.aZp(), this.rol); break;
      case 0x36: this.rmw(this.aZpX(), this.rol); break;
      case 0x2E: this.rmw(this.aAbs(), this.rol); break;
      case 0x3E: this.rmw(this.aAbsX(true), this.rol); break;
      case 0x6A: this.dummy(this.pc); this.a = this.ror(this.a); break;
      case 0x66: this.rmw(this.aZp(), this.ror); break;
      case 0x76: this.rmw(this.aZpX(), this.ror); break;
      case 0x6E: this.rmw(this.aAbs(), this.ror); break;
      case 0x7E: this.rmw(this.aAbsX(true), this.ror); break;
      // ---- saltos ----
      case 0x4C: this.pc = this.aAbs(); break;
      case 0x6C: {
        const ptr = this.aAbs();
        const lo = this.read(ptr);
        const hi = this.read((ptr & 0xFF00) | ((ptr + 1) & 0xFF));
        this.pc = lo | (hi << 8);
        break;
      }
      case 0x20: {
        const lo = this.fetch();
        this.dummy(0x100 | this.sp);
        this.push(this.pc >> 8);
        this.push(this.pc & 0xFF);
        this.pc = lo | (this.fetch() << 8);
        break;
      }
      case 0x60: {
        this.dummy(this.pc); this.dummy(0x100 | this.sp);
        const lo = this.pull();
        this.pc = (lo | (this.pull() << 8));
        this.dummy(this.pc);
        this.pc = (this.pc + 1) & 0xFFFF;
        break;
      }
      case 0x40: {
        this.dummy(this.pc); this.dummy(0x100 | this.sp);
        this.p = (this.pull() & ~FLAG_B) | FLAG_U;
        const lo = this.pull();
        this.pc = lo | (this.pull() << 8);
        break;
      }
      case 0x00: {
        this.fetch();
        this.interrupt(0xFFFE, true);
        break;
      }
      case 0x10: this.branch(!(this.p & FLAG_N)); break;
      case 0x30: this.branch(this.p & FLAG_N); break;
      case 0x50: this.branch(!(this.p & FLAG_V)); break;
      case 0x70: this.branch(this.p & FLAG_V); break;
      case 0x90: this.branch(!(this.p & FLAG_C)); break;
      case 0xB0: this.branch(this.p & FLAG_C); break;
      case 0xD0: this.branch(!(this.p & FLAG_Z)); break;
      case 0xF0: this.branch(this.p & FLAG_Z); break;
      // ---- flags ----
      case 0x18: this.dummy(this.pc); this.p &= ~FLAG_C; break;
      case 0x38: this.dummy(this.pc); this.p |= FLAG_C; break;
      case 0x58: this.dummy(this.pc); this.iCheck = this.p & FLAG_I; this.p &= ~FLAG_I; break;
      case 0x78: this.dummy(this.pc); this.iCheck = this.p & FLAG_I; this.p |= FLAG_I; break;
      case 0xB8: this.dummy(this.pc); this.p &= ~FLAG_V; break;
      case 0xD8: this.dummy(this.pc); this.p &= ~FLAG_D; break;
      case 0xF8: this.dummy(this.pc); this.p |= FLAG_D; break;
      case 0xEA: this.dummy(this.pc); break;

      // ================= no documentados =================
      case 0x1A: case 0x3A: case 0x5A: case 0x7A: case 0xDA: case 0xFA: this.dummy(this.pc); break;
      case 0x80: case 0x82: case 0x89: case 0xC2: case 0xE2: this.fetch(); break;
      case 0x04: case 0x44: case 0x64: this.read(this.aZp()); break;
      case 0x14: case 0x34: case 0x54: case 0x74: case 0xD4: case 0xF4: this.read(this.aZpX()); break;
      case 0x0C: this.read(this.aAbs()); break;
      case 0x1C: case 0x3C: case 0x5C: case 0x7C: case 0xDC: case 0xFC: this.read(this.aAbsX(false)); break;
      case 0x02: case 0x12: case 0x22: case 0x32: case 0x42: case 0x52:
      case 0x62: case 0x72: case 0x92: case 0xB2: case 0xD2: case 0xF2:
        this.jammed = true; this.pc = (this.pc - 1) & 0xFFFF; break;
      // SLO
      case 0x07: this.slo(this.aZp()); break;
      case 0x17: this.slo(this.aZpX()); break;
      case 0x0F: this.slo(this.aAbs()); break;
      case 0x1F: this.slo(this.aAbsX(true)); break;
      case 0x1B: this.slo(this.aAbsY(true)); break;
      case 0x03: this.slo(this.aIzx()); break;
      case 0x13: this.slo(this.aIzy(true)); break;
      // RLA
      case 0x27: this.rla(this.aZp()); break;
      case 0x37: this.rla(this.aZpX()); break;
      case 0x2F: this.rla(this.aAbs()); break;
      case 0x3F: this.rla(this.aAbsX(true)); break;
      case 0x3B: this.rla(this.aAbsY(true)); break;
      case 0x23: this.rla(this.aIzx()); break;
      case 0x33: this.rla(this.aIzy(true)); break;
      // SRE
      case 0x47: this.sre(this.aZp()); break;
      case 0x57: this.sre(this.aZpX()); break;
      case 0x4F: this.sre(this.aAbs()); break;
      case 0x5F: this.sre(this.aAbsX(true)); break;
      case 0x5B: this.sre(this.aAbsY(true)); break;
      case 0x43: this.sre(this.aIzx()); break;
      case 0x53: this.sre(this.aIzy(true)); break;
      // RRA
      case 0x67: this.rra(this.aZp()); break;
      case 0x77: this.rra(this.aZpX()); break;
      case 0x6F: this.rra(this.aAbs()); break;
      case 0x7F: this.rra(this.aAbsX(true)); break;
      case 0x7B: this.rra(this.aAbsY(true)); break;
      case 0x63: this.rra(this.aIzx()); break;
      case 0x73: this.rra(this.aIzy(true)); break;
      // SAX
      case 0x87: this.write(this.aZp(), this.a & this.x); break;
      case 0x97: this.write(this.aZpY(), this.a & this.x); break;
      case 0x8F: this.write(this.aAbs(), this.a & this.x); break;
      case 0x83: this.write(this.aIzx(), this.a & this.x); break;
      // LAX
      case 0xA7: this.lax(this.read(this.aZp())); break;
      case 0xB7: this.lax(this.read(this.aZpY())); break;
      case 0xAF: this.lax(this.read(this.aAbs())); break;
      case 0xBF: this.lax(this.read(this.aAbsY(false))); break;
      case 0xA3: this.lax(this.read(this.aIzx())); break;
      case 0xB3: this.lax(this.read(this.aIzy(false))); break;
      // DCP
      case 0xC7: this.dcp(this.aZp()); break;
      case 0xD7: this.dcp(this.aZpX()); break;
      case 0xCF: this.dcp(this.aAbs()); break;
      case 0xDF: this.dcp(this.aAbsX(true)); break;
      case 0xDB: this.dcp(this.aAbsY(true)); break;
      case 0xC3: this.dcp(this.aIzx()); break;
      case 0xD3: this.dcp(this.aIzy(true)); break;
      // ISC
      case 0xE7: this.isc(this.aZp()); break;
      case 0xF7: this.isc(this.aZpX()); break;
      case 0xEF: this.isc(this.aAbs()); break;
      case 0xFF: this.isc(this.aAbsX(true)); break;
      case 0xFB: this.isc(this.aAbsY(true)); break;
      case 0xE3: this.isc(this.aIzx()); break;
      case 0xF3: this.isc(this.aIzy(true)); break;
      // inmediatos no documentados
      case 0x0B: case 0x2B:
        this.a &= this.fetch(); this.setNZ(this.a);
        this.p = (this.p & ~FLAG_C) | (this.a >> 7); break;
      case 0x4B: this.a &= this.fetch(); this.a = this.lsr(this.a); break;
      case 0x6B: this.arr(this.fetch()); break;
      case 0x8B: this.a = (this.a | 0xEE) & this.x & this.fetch(); this.setNZ(this.a); break;
      case 0xAB: this.a = this.x = (this.a | 0xEE) & this.fetch(); this.setNZ(this.a); break;
      case 0xCB: {
        const t = (this.a & this.x) - this.fetch();
        this.p = (this.p & ~FLAG_C) | (t >= 0 ? FLAG_C : 0);
        this.x = t & 0xFF; this.setNZ(this.x); break;
      }
      // almacenamientos inestables (SHA/SHX/SHY/TAS) y LAS
      case 0x93: { const p = this.fetch(); const base = this.read(p) | (this.read((p + 1) & 0xFF) << 8); this.sh(base, this.y, this.a & this.x); break; }
      case 0x9F: this.sh(this.aAbs(), this.y, this.a & this.x); break;
      case 0x9B: this.sp = this.a & this.x; this.sh(this.aAbs(), this.y, this.sp); break;
      case 0x9C: this.sh(this.aAbs(), this.x, this.y); break;
      case 0x9E: this.sh(this.aAbs(), this.y, this.x); break;
      case 0xBB: {
        const v = this.read(this.aAbsY(false)) & this.sp;
        this.a = this.x = this.sp = v; this.setNZ(v); break;
      }
      default:
        throw new Error('opcode sin implementar ' + op.toString(16));
    }
    const c = CYCLES[op] + this.extra;
    this.cycles += c;
    return c || 2;
  }

  slo(ea) { const r = this.rmw(ea, this.asl); this.a |= r; this.setNZ(this.a); }
  rla(ea) { const r = this.rmw(ea, this.rol); this.a &= r; this.setNZ(this.a); }
  sre(ea) { const r = this.rmw(ea, this.lsr); this.a ^= r; this.setNZ(this.a); }
  rra(ea) { const r = this.rmw(ea, this.ror); this.adc(r); }
  dcp(ea) {
    const v = this.read(ea); this.write(ea, v);
    const r = (v - 1) & 0xFF; this.write(ea, r); this.cmp(this.a, r);
  }
  isc(ea) {
    const v = this.read(ea); this.write(ea, v);
    const r = (v + 1) & 0xFF; this.write(ea, r); this.sbc(r);
  }
  lax(v) { this.a = this.x = v; this.setNZ(v); }
  arr(v) {
    let t = this.a & v;
    if (this.p & FLAG_D) {
      let t2 = (t | ((this.p & FLAG_C) << 8)) >> 1;
      let p = this.p & ~(FLAG_N | FLAG_Z | FLAG_V | FLAG_C);
      if (this.p & FLAG_C) p |= FLAG_N;
      if (!t2) p |= FLAG_Z;
      if ((t2 ^ t) & 0x40) p |= FLAG_V;
      if (((t & 0x0F) + (t & 0x01)) > 0x05) t2 = (t2 & 0xF0) | ((t2 + 0x06) & 0x0F);
      if (((t & 0xF0) + (t & 0x10)) > 0x50) { t2 = (t2 & 0x0F) | ((t2 + 0x60) & 0xF0); p |= FLAG_C; }
      this.p = p; this.a = t2 & 0xFF;
    } else {
      t = (t | ((this.p & FLAG_C) << 8)) >> 1;
      this.a = t & 0xFF; this.setNZ(this.a);
      let p = this.p & ~(FLAG_V | FLAG_C);
      if (this.a & 0x40) p |= FLAG_C;
      if (((this.a >> 6) ^ (this.a >> 5)) & 1) p |= FLAG_V;
      this.p = p;
    }
  }
  sh(base, idx, val) {
    const ea = (base + idx) & 0xFFFF;
    this.dummy((base & 0xFF00) | (ea & 0xFF));
    const v = val & (((base >> 8) + 1) & 0xFF);
    const addr = ((base ^ ea) & 0xFF00) ? ((v << 8) | (ea & 0xFF)) : ea;
    this.write(addr, v);
  }
}
