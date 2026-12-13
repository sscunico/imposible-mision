// MOS 6569 VIC-II (PAL). Renderizado por línea con los contadores internos del chip
// (VC, VCBASE, RC, VMLI implícito, estado display/idle, MC/MCBASE y flip-flop de expansión
// de sprites, flip-flops de borde), robo de ciclos por badlines y DMA de sprites,
// IRQ de raster y de colisiones. Referencias: "The MOS 6567/6569 video controller (VIC-II)
// and its application in the Commodore 64" (C. Bauer) y el comportamiento de VICE x64sc.
//
// Coordenadas: X en el sistema de coordenadas de sprites (0..503 en PAL). Ventana de display de
// 40 columnas: X 24..343; 25 filas: líneas 51..250. Cuadro visible (bordes "normales" de VICE):
// 384x272 = X -8..375, líneas 16..287.

export const PAL = {
  LINES: 312,
  CYCLES: 63,
  LINE_PIXELS: 504,
  VISIBLE_X0: -8,
  VISIBLE_W: 384,
  VISIBLE_Y0: 16,
  VISIBLE_H: 272,
};

// Paleta "Colodore" (Pepto, 2017). Configurable desde afuera.
export const PALETTE_COLODORE = [
  0x000000, 0xFFFFFF, 0x813338, 0x75CEC8, 0x8E3C97, 0x56AC4D, 0x2E2C9B, 0xEDF171,
  0x8E5029, 0x553800, 0xC46C71, 0x4A4A4A, 0x7B7B7B, 0xA9FF9F, 0x706DEB, 0xB2B2B2,
];

// Primer ciclo (1..63, se extiende a la línea siguiente con >63) de los accesos s de cada sprite (PAL).
const SPRITE_DMA_CYCLE = [58, 60, 62, 64, 66, 68, 70, 72];

// Tipos de acceso del VIC (para trazado): 1=c (matriz), 2=g (gráficos), 4=p (puntero sprite), 8=s (datos sprite), 16=g en estado idle.
export const VIC_ACCESS = { C: 1, G: 2, P: 4, S: 8, IDLE: 16 };

export class VIC2 {
  constructor(bus, setIrq) {
    this.bus = bus;
    this.setIrq = setIrq || (() => {});
    this.regs = new Uint8Array(64);
    this.frame = new Uint8Array(PAL.VISIBLE_W * PAL.VISIBLE_H);
    this.linePix = new Uint8Array(PAL.LINE_PIXELS);
    this.lineFg = new Uint8Array(PAL.LINE_PIXELS);
    this.sprPix = new Int8Array(PAL.LINE_PIXELS);
    this.sprCol = new Uint8Array(PAL.LINE_PIXELS);
    this.sprMask = new Uint8Array(PAL.LINE_PIXELS);
    this.lineChars = new Uint8Array(40);
    this.lineColors = new Uint8Array(40);
    this.sprData = new Uint32Array(8);
    this.mcbase = new Uint8Array(8);
    this.mc = new Uint8Array(8);
    this.expFF = new Uint8Array(8).fill(1);
    this.blocked = new Uint8Array(64 * 2 + 16); // ciclos con BA bajo, indexados desde el ciclo 1 de la línea actual
    this.onFrame = null;   // callback al completar un cuadro
    this.onLine = null;    // callback por línea (depuración)
    this.reset();
  }

  reset() {
    this.regs.fill(0);
    this.raster = 0;
    this.cycle = 1;
    this.rasterCompare = 0;
    this.irqFlags = 0;
    this.irqMask = 0;
    this.irqLine = false;
    this.vcbase = 0; this.vc = 0; this.rc = 0;
    this.displayState = false;
    this.denLatch = false;
    this.badline = false;
    this.vBorder = true;
    this.sprDma = 0; this.sprDisplay = 0;
    this.collSS = 0; this.collSB = 0;
    // Sprites que no registran colisiones (no existe en el VIC-II real: lo usan las modificaciones para dibujar
    // personajes que el juego no conoce, como el androide de src/game/android.js, sin que el juego los vea chocar).
    this.noCollide = 0;
    this.frameCount = 0;
    this.blocked.fill(0);
    this.rasterIrqDone = false;
    this.totalCycles = 0;
  }

  // ---------------- registros ----------------
  read(r) {
    const regs = this.regs;
    switch (r) {
      case 0x11: return (regs[0x11] & 0x7F) | ((this.raster & 0x100) >> 1);
      case 0x12: return this.raster & 0xFF;
      case 0x13: case 0x14: return 0;
      case 0x16: return regs[0x16] | 0xC0;
      case 0x18: return regs[0x18] | 0x01;
      case 0x19: return this.irqFlags | 0x70 | (this.irqLine ? 0x80 : 0);
      case 0x1A: return this.irqMask | 0xF0;
      case 0x1E: { const v = this.collSS; this.collSS = 0; return v; }
      case 0x1F: { const v = this.collSB; this.collSB = 0; return v; }
    }
    if (r >= 0x20 && r <= 0x2E) return regs[r] | 0xF0;
    if (r >= 0x2F) return 0xFF;
    return regs[r];
  }

  write(r, v) {
    switch (r) {
      case 0x11:
        this.regs[0x11] = v;
        this.setRasterCompare((this.rasterCompare & 0xFF) | ((v & 0x80) << 1));
        if (this.raster === 0x30 && (v & 0x10)) this.denLatch = true;
        this.updateBadline();
        return;
      case 0x12:
        this.regs[0x12] = v;
        this.setRasterCompare((this.rasterCompare & 0x100) | v);
        return;
      case 0x19:
        this.irqFlags &= ~v & 0x0F;
        this.updateIrq();
        return;
      case 0x1A:
        this.irqMask = v & 0x0F;
        this.updateIrq();
        return;
      case 0x1E: case 0x1F: return;
    }
    if (r < 0x2F) this.regs[r] = v;
  }

  setRasterCompare(val) {
    const old = this.rasterCompare;
    this.rasterCompare = val;
    if (val !== old && val === this.raster && !this.rasterIrqDone) {
      this.rasterIrqDone = true;
      this.raiseIrq(0x01);
    }
  }

  raiseIrq(bit) { this.irqFlags |= bit; this.updateIrq(); }

  updateIrq() {
    const active = (this.irqFlags & this.irqMask & 0x0F) !== 0;
    if (active !== this.irqLine) { this.irqLine = active; this.setIrq(active); }
  }

  updateBadline() {
    const r = this.raster;
    const bl = this.denLatch && r >= 0x30 && r <= 0xF7 && (r & 7) === (this.regs[0x11] & 7);
    if (bl && !this.badline && this.cycle <= 54) {
      this.displayState = true;
      if (this.cycle <= 14) this.rc = 0;
      for (let c = Math.max(this.cycle, 12); c <= 54; c++) this.blocked[c] = 1;
      if (this.cycle <= 15) this.fetchMatrix();
    } else if (!bl && this.badline && this.cycle < 12) {
      for (let c = 12; c <= 54; c++) this.blocked[c] = 0;
    }
    this.badline = bl;
  }

  // ---------------- reloj ----------------
  isBlocked() { return this.blocked[this.cycle] !== 0; }

  clock(n) {
    for (let i = 0; i < n; i++) this.tick();
  }

  tick() {
    this.totalCycles++;
    const c = ++this.cycle;
    if (c > PAL.CYCLES) { this.newLine(); return; }
    switch (c) {
      case 2: if (this.raster === 0) this.checkRasterIrq(); break;
      case 14:
        this.vc = this.vcbase;
        if (this.badline) this.rc = 0;
        break;
      case 15: {
        if (this.badline) this.fetchMatrix();
        this.spriteMcbaseUpdate();
        break;
      }
      case 55: this.spriteDmaCheck(true); break;
      case 56: this.spriteDmaCheck(false); break;
      case 58: this.endOfDisplay(); break;
      case 63: this.verticalBorderCheck(); break;
    }
  }

  newLine() {
    this.cycle = 1;
    // desplaza la tabla de ciclos bloqueados una línea
    const b = this.blocked;
    b.copyWithin(1, 64, 64 + 63);
    b.fill(0, 64);
    b[0] = 0;
    this.raster++;
    if (this.raster >= PAL.LINES) {
      this.raster = 0;
      this.vcbase = 0;
      this.denLatch = false;
      this.frameCount++;
      if (this.onFrame) this.onFrame(this);
    }
    this.rasterIrqDone = false;
    if (this.raster === 0x30 && (this.regs[0x11] & 0x10)) this.denLatch = true;
    const r = this.raster;
    this.badline = this.denLatch && r >= 0x30 && r <= 0xF7 && (r & 7) === (this.regs[0x11] & 7);
    if (this.badline) {
      this.displayState = true;
      for (let c = 12; c <= 54; c++) b[c] = 1;
    }
    if (r !== 0) this.checkRasterIrq();
  }

  checkRasterIrq() {
    if (this.raster === this.rasterCompare && !this.rasterIrqDone) {
      this.rasterIrqDone = true;
      this.raiseIrq(0x01);
    }
  }

  fetchMatrix() {
    const vm = (this.regs[0x18] & 0xF0) << 6;
    for (let i = 0; i < 40; i++) {
      const a = (this.vc + i) & 0x3FF;
      this.lineChars[i] = this.bus.vicRead(vm | a, 1);
      this.lineColors[i] = this.bus.colorRam[a] & 0x0F;
    }
  }

  spriteMcbaseUpdate() {
    const ye = this.regs[0x17];
    for (let n = 0; n < 8; n++) {
      const bit = 1 << n;
      if (!(ye & bit)) this.expFF[n] = 1;
      if (this.expFF[n]) {
        this.mcbase[n] = this.mc[n] & 63;
        if (this.mcbase[n] === 63) this.sprDma &= ~bit;
      }
    }
  }

  spriteDmaCheck(first) {
    const en = this.regs[0x15], ye = this.regs[0x17];
    const ry = this.raster & 0xFF;
    for (let n = 0; n < 8; n++) {
      const bit = 1 << n;
      if (first && (ye & bit)) this.expFF[n] ^= 1;
      if (!(ye & bit)) this.expFF[n] = 1;
      if ((en & bit) && this.regs[1 + 2 * n] === ry && !(this.sprDma & bit)) {
        this.sprDma |= bit;
        this.mcbase[n] = 0;
        if (ye & bit) this.expFF[n] = 0;
      }
    }
    if (!first) {
      // BA bajo 3 ciclos antes de los accesos s de cada sprite con DMA activo
      for (let n = 0; n < 8; n++) {
        if (this.sprDma & (1 << n)) {
          const s = SPRITE_DMA_CYCLE[n];
          for (let c = s - 3; c < s + 2; c++) this.blocked[c] = 1;
        }
      }
    }
  }

  // Ciclo 58: dibuja la línea, actualiza RC/VCBASE y hace las lecturas de sprites para la línea siguiente.
  endOfDisplay() {
    this.renderLine();
    if (this.rc === 7) {
      this.vcbase = this.vc;
      if (!this.badline) this.displayState = false;
    }
    if (this.displayState) this.rc = (this.rc + 1) & 7;

    const en = this.regs[0x15];
    const ry = this.raster & 0xFF;
    const vm = (this.regs[0x18] & 0xF0) << 6;
    for (let n = 0; n < 8; n++) {
      const bit = 1 << n;
      this.mc[n] = this.mcbase[n];
      if (this.sprDma & bit) {
        if ((en & bit) && this.regs[1 + 2 * n] === ry) this.sprDisplay |= bit;
        const ptr = this.bus.vicRead(vm | 0x3F8 | n, 4) << 6;
        let d = 0;
        for (let k = 0; k < 3; k++) {
          d = (d << 8) | this.bus.vicRead(ptr | this.mc[n], 8);
          this.mc[n] = (this.mc[n] + 1) & 63;
        }
        this.sprData[n] = d;
      } else {
        this.sprDisplay &= ~bit;
      }
    }
  }

  verticalBorderCheck() {
    const rsel = this.regs[0x11] & 0x08;
    const top = rsel ? 51 : 55, bottom = rsel ? 251 : 247;
    if (this.raster === bottom) this.vBorder = true;
    else if (this.raster === top && (this.regs[0x11] & 0x10)) this.vBorder = false;
  }

  // ---------------- renderizado ----------------
  renderLine() {
    const regs = this.regs;
    const L = this.raster;
    const d011 = regs[0x11], d016 = regs[0x16], d018 = regs[0x18];
    const ecm = (d011 >> 6) & 1, bmm = (d011 >> 5) & 1, mcm = (d016 >> 4) & 1;
    const mode = (ecm << 2) | (bmm << 1) | mcm;
    const rsel = d011 & 0x08, csel = d016 & 0x08;
    const top = rsel ? 51 : 55, bottom = rsel ? 251 : 247;
    if (L === bottom) this.vBorder = true;
    else if (L === top && (d011 & 0x10)) this.vBorder = false;

    const pix = this.linePix, fg = this.lineFg;
    const b0 = regs[0x21] & 15, b1 = regs[0x22] & 15, b2 = regs[0x23] & 15, b3 = regs[0x24] & 15;
    pix.fill(b0); fg.fill(0);

    const vmBase = (d018 & 0xF0) << 6;
    const cbBase = (d018 & 0x0E) << 10;
    const bmBase = (d018 & 0x08) << 10;
    const xs = 24 + (d016 & 7);
    const disp = this.displayState;
    for (let i = 0; i < 40; i++) {
      let c = 0, col = 0, g;
      if (disp) {
        c = this.lineChars[i]; col = this.lineColors[i];
        const vc = (this.vc + i) & 0x3FF;
        if (bmm) g = this.bus.vicRead(bmBase | (vc << 3) | this.rc, 2);
        else g = this.bus.vicRead(cbBase | ((ecm ? (c & 0x3F) : c) << 3) | this.rc, 2);
      } else {
        g = this.bus.vicRead(ecm ? 0x39FF : 0x3FFF, 16);
      }
      let x = xs + i * 8;
      switch (mode) {
        case 0: // texto estándar
          for (let b = 7; b >= 0; b--, x++) { if ((g >> b) & 1) { pix[x] = col; fg[x] = 1; } }
          break;
        case 1: // texto multicolor
          if (col & 8) {
            for (let b = 6; b >= 0; b -= 2, x += 2) {
              const v = (g >> b) & 3;
              const color = v === 0 ? b0 : v === 1 ? b1 : v === 2 ? b2 : (col & 7);
              pix[x] = pix[x + 1] = color;
              if (v & 2) fg[x] = fg[x + 1] = 1;
            }
          } else {
            for (let b = 7; b >= 0; b--, x++) { if ((g >> b) & 1) { pix[x] = col & 7; fg[x] = 1; } }
          }
          break;
        case 2: // bitmap estándar
          for (let b = 7; b >= 0; b--, x++) {
            if ((g >> b) & 1) { pix[x] = c >> 4; fg[x] = 1; } else pix[x] = c & 15;
          }
          break;
        case 3: // bitmap multicolor
          for (let b = 6; b >= 0; b -= 2, x += 2) {
            const v = (g >> b) & 3;
            const color = v === 0 ? b0 : v === 1 ? (c >> 4) : v === 2 ? (c & 15) : col;
            pix[x] = pix[x + 1] = color;
            if (v & 2) fg[x] = fg[x + 1] = 1;
          }
          break;
        case 4: { // texto con color de fondo extendido
          const bg = [b0, b1, b2, b3][c >> 6];
          for (let b = 7; b >= 0; b--, x++) {
            if ((g >> b) & 1) { pix[x] = col; fg[x] = 1; } else pix[x] = bg;
          }
          break;
        }
        default: { // modos inválidos: negro, pero con datos de primer plano para colisiones
          const multi = (mode & 1) && (bmm || (col & 8));
          if (multi) {
            for (let b = 6; b >= 0; b -= 2, x += 2) {
              const v = (g >> b) & 3;
              pix[x] = pix[x + 1] = 0;
              if (v & 2) fg[x] = fg[x + 1] = 1;
            }
          } else {
            for (let b = 7; b >= 0; b--, x++) { pix[x] = 0; if ((g >> b) & 1) fg[x] = 1; }
          }
        }
      }
    }
    if (disp) this.vc = (this.vc + 40) & 0x3FF;

    // ---- sprites ----
    const sp = this.sprPix, scol = this.sprCol, smask = this.sprMask;
    let any = this.sprDisplay;
    if (any) {
      sp.fill(-1); smask.fill(0);
      const msb = regs[0x10], xe = regs[0x1D], mc = regs[0x1C];
      const mc0 = regs[0x25] & 15, mc1 = regs[0x26] & 15;
      for (let n = 7; n >= 0; n--) {
        const bit = 1 << n;
        if (!(any & bit)) continue;
        const data = this.sprData[n];
        if (!data) continue;
        let x = regs[2 * n] | ((msb & bit) ? 0x100 : 0);
        const color = regs[0x27 + n] & 15;
        const w = (xe & bit) ? 2 : 1;
        if (mc & bit) {
          for (let k = 22; k >= 0; k -= 2) {
            const v = (data >> k) & 3;
            for (let r = 0; r < 2 * w; r++, x++) {
              if (!v) continue;
              const xx = x % PAL.LINE_PIXELS;
              sp[xx] = n; scol[xx] = v === 1 ? mc0 : v === 2 ? color : mc1; smask[xx] |= bit;
            }
          }
        } else {
          for (let k = 23; k >= 0; k--) {
            const v = (data >> k) & 1;
            for (let r = 0; r < w; r++, x++) {
              if (!v) continue;
              const xx = x % PAL.LINE_PIXELS;
              sp[xx] = n; scol[xx] = color; smask[xx] |= bit;
            }
          }
        }
      }
      const prio = regs[0x1B];
      const solid = ~this.noCollide & 0xFF;   // sprites fantasma: se dibujan pero no chocan (modificaciones)
      let ss = 0, sb = 0;
      for (let x = 0; x < PAL.LINE_PIXELS; x++) {
        const m = smask[x];
        if (!m) continue;
        const mc = m & solid;
        if (mc & (mc - 1)) ss |= mc;
        if (fg[x]) sb |= mc;
        const n = sp[x];
        if (!((prio >> n) & 1) || !fg[x]) pix[x] = scol[x];
      }
      if (ss) { const was = this.collSS; this.collSS |= ss; if (!was) this.raiseIrq(0x04); }
      if (sb) { const was = this.collSB; this.collSB |= sb; if (!was) this.raiseIrq(0x02); }
    }

    // ---- borde ----
    const bc = regs[0x20] & 15;
    if (this.vBorder) {
      pix.fill(bc);
    } else {
      const left = csel ? 24 : 31, right = csel ? 344 : 335;
      pix.fill(bc, 0, left);
      pix.fill(bc, right);
    }

    if (this.onLine) this.onLine(L, this);
    // ---- copia al cuadro visible ----
    const y = L - PAL.VISIBLE_Y0;
    if (y >= 0 && y < PAL.VISIBLE_H) {
      const row = y * PAL.VISIBLE_W;
      for (let i = 0; i < PAL.VISIBLE_W; i++) {
        let x = i + PAL.VISIBLE_X0;
        if (x < 0) x += PAL.LINE_PIXELS;
        this.frame[row + i] = pix[x];
      }
    }
  }

  snapshot() {
    return {
      regs: Array.from(this.regs.slice(0, 0x2F)), raster: this.raster, cycle: this.cycle,
      rasterCompare: this.rasterCompare, irqFlags: this.irqFlags, irqMask: this.irqMask,
      vcbase: this.vcbase, vc: this.vc, rc: this.rc, displayState: this.displayState,
      sprDma: this.sprDma, sprDisplay: this.sprDisplay,
    };
  }
}
