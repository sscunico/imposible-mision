// MOS 6526 CIA. Puertos A/B, timers A/B (Φ2 o underflows de A), TOD, ICR.
// CIA1: teclado + joysticks, IRQ. CIA2: banco del VIC-II (PA0-PA1), bus serie, NMI.
// Un timer con latch N produce un underflow cada N+1 ciclos (igual que el hardware).

const PAL_TOD_TICK = 19705; // ciclos por pulso de 50 Hz (985248 Hz / 50)

function bcdInc(v, max) {
  let lo = (v & 0x0F) + 1, hi = v >> 4;
  if (lo > 9) { lo = 0; hi++; }
  const r = (hi << 4) | lo;
  return r > max ? 0 : r;
}

export class CIA6526 {
  constructor(name, setInterrupt) {
    this.name = name;
    this.setInterrupt = setInterrupt || (() => {});
    this.portAIn = null; // (paOut) => valor de los pines externos de PA
    this.portBIn = null; // (pbOut, paEffective) => valor de los pines externos de PB
    this.reset();
  }

  reset() {
    this.pra = 0; this.prb = 0; this.ddra = 0; this.ddrb = 0;
    this.taLatch = 0xFFFF; this.taCounter = 0xFFFF;
    this.tbLatch = 0xFFFF; this.tbCounter = 0xFFFF;
    this.cra = 0; this.crb = 0;
    this.icr = 0; this.mask = 0;
    this.irqLine = false;
    this.sdr = 0;
    this.tod = [0, 0, 0, 0x01];     // décimas, segundos, minutos, horas (BCD, bit 7 = PM)
    this.alarm = [0, 0, 0, 0];
    this.todLatch = null;
    this.todHalted = false;
    this.todAcc = 0; this.todTicks = 0;
  }

  paOut() { return (this.pra | (~this.ddra & 0xFF)) & 0xFF; }
  pbOut() { return (this.prb | (~this.ddrb & 0xFF)) & 0xFF; }

  readPA() {
    const out = this.paOut();
    return this.portAIn ? (out & this.portAIn(out, this.pbOut())) : out;
  }

  readPB() {
    let out = this.pbOut();
    if (this.cra & 0x02) out = (out & 0xBF) | (this.taPB6 ? 0x40 : 0);
    if (this.crb & 0x02) out = (out & 0x7F) | (this.tbPB7 ? 0x80 : 0);
    return this.portBIn ? (out & this.portBIn(out, this.paOut())) : out;
  }

  vicBank() { return 3 - (this.readPA() & 3); }

  updateIrq() {
    const active = (this.icr & this.mask & 0x1F) !== 0;
    if (active !== this.irqLine) { this.irqLine = active; this.setInterrupt(active); }
  }

  raise(bit) { this.icr |= bit; this.updateIrq(); }

  read(r) {
    switch (r) {
      case 0x0: return this.readPA();
      case 0x1: return this.readPB();
      case 0x2: return this.ddra;
      case 0x3: return this.ddrb;
      case 0x4: return this.taCounter & 0xFF;
      case 0x5: return this.taCounter >> 8;
      case 0x6: return this.tbCounter & 0xFF;
      case 0x7: return this.tbCounter >> 8;
      case 0x8: {
        const v = this.todLatch ? this.todLatch[0] : this.tod[0];
        this.todLatch = null;
        return v;
      }
      case 0x9: case 0xA: return this.todLatch ? this.todLatch[r - 8] : this.tod[r - 8];
      case 0xB: {
        if (!this.todLatch) this.todLatch = this.tod.slice();
        return this.todLatch[3];
      }
      case 0xC: return this.sdr;
      case 0xD: {
        const v = (this.icr & 0x1F) | (this.irqLine ? 0x80 : 0);
        this.icr = 0;
        this.updateIrq();
        return v;
      }
      case 0xE: return this.cra & 0xEF;
      case 0xF: return this.crb & 0xEF;
    }
    return 0xFF;
  }

  write(r, v) {
    switch (r) {
      case 0x0: this.pra = v; break;
      case 0x1: this.prb = v; break;
      case 0x2: this.ddra = v; break;
      case 0x3: this.ddrb = v; break;
      case 0x4: this.taLatch = (this.taLatch & 0xFF00) | v; break;
      case 0x5:
        this.taLatch = (this.taLatch & 0x00FF) | (v << 8);
        if (!(this.cra & 1)) this.taCounter = this.taLatch;
        break;
      case 0x6: this.tbLatch = (this.tbLatch & 0xFF00) | v; break;
      case 0x7:
        this.tbLatch = (this.tbLatch & 0x00FF) | (v << 8);
        if (!(this.crb & 1)) this.tbCounter = this.tbLatch;
        break;
      case 0x8: case 0x9: case 0xA: case 0xB: {
        const idx = r - 8;
        let val = v;
        if (idx === 0) val &= 0x0F; else if (idx === 3) val &= 0x9F; else val &= 0x7F;
        if (this.crb & 0x80) { this.alarm[idx] = val; break; }
        this.tod[idx] = val;
        if (idx === 3) this.todHalted = true;
        if (idx === 0) this.todHalted = false;
        break;
      }
      case 0xC: this.sdr = v; break;
      case 0xD:
        if (v & 0x80) this.mask |= v & 0x1F; else this.mask &= ~v & 0x1F;
        this.updateIrq();
        break;
      case 0xE:
        if (v & 0x10) this.taCounter = this.taLatch;
        this.cra = v & 0xEF;
        break;
      case 0xF:
        if (v & 0x10) this.tbCounter = this.tbLatch;
        this.crb = v & 0xEF;
        break;
    }
  }

  // Avanza n ciclos de Φ2.
  clock(n) {
    let taUnder = 0;
    if ((this.cra & 0x21) === 0x01) {
      const r = this.advance(this.taCounter, this.taLatch, n, this.cra & 0x08);
      this.taCounter = r.counter; taUnder = r.under;
      if (r.under) {
        if (this.cra & 0x08) this.cra &= ~0x01;
        this.taPB6 = (this.cra & 0x04) ? !this.taPB6 : true;
        this.raise(0x01);
      }
    }
    if (this.crb & 0x01) {
      const mode = (this.crb >> 5) & 3;
      let ticks = 0;
      if (mode === 0) ticks = n; else if (mode === 2) ticks = taUnder;
      if (ticks) {
        const r = this.advance(this.tbCounter, this.tbLatch, ticks, this.crb & 0x08);
        this.tbCounter = r.counter;
        if (r.under) {
          if (this.crb & 0x08) this.crb &= ~0x01;
          this.tbPB7 = (this.crb & 0x04) ? !this.tbPB7 : true;
          this.raise(0x02);
        }
      }
    }
    this.todAcc += n;
    while (this.todAcc >= PAL_TOD_TICK) {
      this.todAcc -= PAL_TOD_TICK;
      this.todPulse();
    }
  }

  advance(counter, latch, n, oneShot) {
    if (n <= counter) return { counter: counter - n, under: 0 };
    n -= counter + 1;
    if (oneShot) return { counter: latch, under: 1 };
    const period = latch + 1;
    const under = 1 + Math.floor(n / period);
    return { counter: latch - (n % period), under };
  }

  todPulse() {
    if (this.todHalted) return;
    this.todTicks++;
    const div = (this.cra & 0x80) ? 5 : 6;
    if (this.todTicks < div) return;
    this.todTicks = 0;
    const t = this.tod;
    t[0] = (t[0] + 1) & 0x0F;
    if (t[0] > 9) {
      t[0] = 0;
      t[1] = bcdInc(t[1], 0x59);
      if (t[1] === 0) {
        t[2] = bcdInc(t[2], 0x59);
        if (t[2] === 0) {
          let h = t[3] & 0x1F, pm = t[3] & 0x80;
          h = bcdInc(h, 0x12);
          if (h === 0x12) pm ^= 0x80;
          if (h === 0x13 || h === 0) h = 0x01;
          t[3] = h | pm;
        }
      }
    }
    if (t[0] === this.alarm[0] && t[1] === this.alarm[1] && t[2] === this.alarm[2] && t[3] === this.alarm[3]) this.raise(0x04);
  }

  snapshot() {
    return {
      pra: this.pra, prb: this.prb, ddra: this.ddra, ddrb: this.ddrb,
      taLatch: this.taLatch, taCounter: this.taCounter, tbLatch: this.tbLatch, tbCounter: this.tbCounter,
      cra: this.cra, crb: this.crb, icr: this.icr, mask: this.mask, sdr: this.sdr,
      tod: this.tod.slice(), alarm: this.alarm.slice(), todHalted: this.todHalted,
    };
  }
}
