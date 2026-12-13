// Bus de memoria del C64 visto desde la CPU.
// Banking por el puerto del 6510 ($00 = DDR, $01 = datos): LORAM (bit 0), HIRAM (bit 1), CHAREN (bit 2).
// Sin cartucho (EXROM = GAME = 1). Las escrituras a zonas de ROM caen en la RAM de abajo.

const SRC_RAM = 0, SRC_BASIC = 1, SRC_KERNAL = 2, SRC_CHAR = 3, SRC_IO = 4;

export class C64Bus {
  constructor() {
    this.ram = new Uint8Array(65536);
    this.colorRam = new Uint8Array(1024);
    this.basic = null;     // Uint8Array(8192) opcional
    this.kernal = null;    // Uint8Array(8192) opcional
    this.chargen = null;   // Uint8Array(4096) opcional
    this.ddr = 0x2F;
    this.port = 0x37;
    this.vic = null; this.sid = null; this.cia1 = null; this.cia2 = null;
    this.openBus = 0xFF;   // valor devuelto por I/O sin conectar ($DE00-$DFFF)
    this.colorRamHigh = 0x00; // nibble alto al leer Color RAM (en el hardware real es "bus flotante")
    this.readMap = new Uint8Array(16);  // fuente de lectura por página de 4K
    this.romMisses = 0;    // lecturas de ROM sin imagen cargada (diagnóstico)
    this.tracer = null;    // { read(addr, val, src), write(addr, val, src) }
    this.updateBanking();
  }

  updateBanking() {
    const eff = (this.port | (~this.ddr & 0xFF)) & 7;
    const loram = eff & 1, hiram = eff & 2, charen = eff & 4;
    const m = this.readMap;
    m.fill(SRC_RAM);
    if (loram && hiram) { m[0xA] = SRC_BASIC; m[0xB] = SRC_BASIC; }
    if (hiram) { m[0xE] = SRC_KERNAL; m[0xF] = SRC_KERNAL; }
    if (loram || hiram) m[0xD] = charen ? SRC_IO : SRC_CHAR;
    this.bankMode = eff;
  }

  portRead() {
    // Bits 0-2 y 4 con pull-up cuando están como entrada (bit 4 = sensor de cassette, sin tecla apretada).
    return ((this.port & this.ddr) | (~this.ddr & 0x17) | (this.port & 0xC0 & ~this.ddr)) & 0xFF;
  }

  read(addr) {
    let v;
    let src = SRC_RAM;
    if (addr < 2) {
      v = addr === 0 ? this.ddr : this.portRead();
    } else {
      src = this.readMap[addr >> 12];
      switch (src) {
        case SRC_RAM: v = this.ram[addr]; break;
        case SRC_BASIC: v = this.basic ? this.basic[addr - 0xA000] : (this.romMisses++, this.ram[addr]); break;
        case SRC_KERNAL: v = this.kernal ? this.kernal[addr - 0xE000] : (this.romMisses++, this.ram[addr]); break;
        case SRC_CHAR: v = this.chargen ? this.chargen[addr - 0xD000] : (this.romMisses++, 0); break;
        default: v = this.ioRead(addr);
      }
    }
    if (this.tracer) this.tracer.read(addr, v, src);
    return v;
  }

  write(addr, v) {
    let src = SRC_RAM;
    if (addr < 2) {
      if (addr === 0) this.ddr = v; else this.port = v;
      this.updateBanking();
    } else if (this.readMap[addr >> 12] === SRC_IO) {
      src = SRC_IO;
      this.ioWrite(addr, v);
    } else {
      this.ram[addr] = v;
    }
    if (this.tracer) this.tracer.write(addr, v, src);
  }

  ioRead(addr) {
    if (addr < 0xD400) return this.vic.read(addr & 0x3F);
    if (addr < 0xD800) return this.sid.read(addr & 0x1F);
    if (addr < 0xDC00) return (this.colorRam[addr - 0xD800] & 0x0F) | this.colorRamHigh;
    if (addr < 0xDD00) return this.cia1.read(addr & 0x0F);
    if (addr < 0xDE00) return this.cia2.read(addr & 0x0F);
    return this.openBus;
  }

  ioWrite(addr, v) {
    if (addr < 0xD400) this.vic.write(addr & 0x3F, v);
    else if (addr < 0xD800) this.sid.write(addr & 0x1F, v);
    else if (addr < 0xDC00) this.colorRam[addr - 0xD800] = v & 0x0F;
    else if (addr < 0xDD00) this.cia1.write(addr & 0x0F, v);
    else if (addr < 0xDE00) this.cia2.write(addr & 0x0F, v);
    else if (this.onIo12Write) this.onIo12Write(addr, v);
  }

  // Lectura del VIC-II: ve 16K según el banco de CIA2; ROM de caracteres en $1000-$1FFF de los bancos 0 y 2.
  vicRead(vaddr, kind = 0) {
    const bank = this.cia2 ? this.cia2.vicBank() : 0;
    const a14 = vaddr & 0x3FFF;
    if ((bank === 0 || bank === 2) && (a14 & 0x3000) === 0x1000) {
      if (this.vicTracer) this.vicTracer(-1 - (a14 & 0x0FFF), kind);
      return this.chargen ? this.chargen[a14 & 0x0FFF] : 0;
    }
    const addr = (bank << 14) | a14;
    if (this.vicTracer) this.vicTracer(addr, kind);
    return this.ram[addr];
  }

  // Acceso sin efectos laterales (para depuración y volcados).
  peek(addr) {
    if (addr < 2) return addr === 0 ? this.ddr : this.portRead();
    const src = this.readMap[addr >> 12];
    if (src === SRC_IO) {
      if (addr >= 0xD800 && addr < 0xDC00) return this.colorRam[addr - 0xD800];
      return this.ram[addr];
    }
    if (src === SRC_BASIC && this.basic) return this.basic[addr - 0xA000];
    if (src === SRC_KERNAL && this.kernal) return this.kernal[addr - 0xE000];
    if (src === SRC_CHAR && this.chargen) return this.chargen[addr - 0xD000];
    return this.ram[addr];
  }
}

export const BUS_SRC = { RAM: SRC_RAM, BASIC: SRC_BASIC, KERNAL: SRC_KERNAL, CHAR: SRC_CHAR, IO: SRC_IO };
