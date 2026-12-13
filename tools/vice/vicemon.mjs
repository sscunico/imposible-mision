// Cliente del monitor binario de VICE (API v2). Lanza x64sc, se conecta por TCP y expone
// comandos: memoria, registros, checkpoints, autostart, joystick, captura de pantalla, etc.

import net from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const CMD = {
  MEM_GET: 0x01, MEM_SET: 0x02, CP_GET: 0x11, CP_SET: 0x12, CP_DELETE: 0x13, CP_TOGGLE: 0x15,
  COND_SET: 0x22, REGS_GET: 0x31, REGS_SET: 0x32, DUMP: 0x41, UNDUMP: 0x42,
  RES_GET: 0x51, RES_SET: 0x52, ADVANCE: 0x71, KEYFEED: 0x72, UNTIL_RETURN: 0x73,
  PING: 0x81, BANKS: 0x82, REGS_AVAIL: 0x83, DISPLAY: 0x84, INFO: 0x85, HISTORY: 0x86,
  PALETTE: 0x91, JOYPORT: 0xA2, EXIT: 0xAA, QUIT: 0xBB, RESET: 0xCC, AUTOSTART: 0xDD,
};
export const EVT = { CHECKPOINT: 0x11, JAM: 0x61, STOPPED: 0x62, RESUMED: 0x63 };

export class ViceMonitor {
  constructor({ exe, args = [], host = '127.0.0.1', port = 6502, log = () => {} } = {}) {
    this.exe = exe; this.args = args; this.host = host; this.port = port; this.log = log;
    this.reqId = 1;
    this.pending = new Map();
    this.events = [];
    this.eventWaiters = [];
    this.buf = Buffer.alloc(0);
    this.regNames = null; this.banks = null;
  }

  async start() {
    // -default debe ir primero: si va después, restablece (y apaga) el monitor binario.
    const args = ['-default', ...this.args, '-binarymonitor', '-binarymonitoraddress', `ip4://${this.host}:${this.port}`];
    this.proc = spawn(this.exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    this.proc.stdout.on('data', d => this.log(String(d)));
    this.proc.stderr.on('data', d => this.log(String(d)));
    this.exited = new Promise(res => this.proc.on('exit', code => res(code)));
    for (let i = 0; i < 100; i++) {
      try {
        await this.connect();
        return;
      } catch { await delay(200); }
    }
    throw new Error('no se pudo conectar al monitor binario de VICE');
  }

  connect() {
    return new Promise((resolve, reject) => {
      const s = net.createConnection({ host: this.host, port: this.port }, () => {
        this.sock = s;
        s.on('data', d => this.onData(d));
        resolve();
      });
      s.once('error', reject);
    });
  }

  onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 12) {
      if (this.buf[0] !== 0x02) throw new Error('desincronizado: ' + this.buf[0]);
      const len = this.buf.readUInt32LE(2);
      if (this.buf.length < 12 + len) break;
      const type = this.buf[6], err = this.buf[7], id = this.buf.readUInt32LE(8);
      const body = this.buf.subarray(12, 12 + len);
      this.buf = this.buf.subarray(12 + len);
      const msg = { type, err, id, body: Buffer.from(body) };
      if (id === 0xFFFFFFFF) {
        this.events.push(msg);
        const w = this.eventWaiters.slice();
        for (const fn of w) fn();
      } else {
        const p = this.pending.get(id);
        if (p) { p.responses.push(msg); if (msg.type === p.final) { this.pending.delete(id); p.resolve(p.responses); } }
      }
    }
  }

  send(cmd, body = Buffer.alloc(0), final = cmd) {
    const id = this.reqId++;
    const hdr = Buffer.alloc(11);
    hdr[0] = 0x02; hdr[1] = 0x02;
    hdr.writeUInt32LE(body.length, 2);
    hdr.writeUInt32LE(id, 6);
    hdr[10] = cmd;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, responses: [], final });
      this.sock.write(Buffer.concat([hdr, body]));
    }).then(rs => {
      const last = rs[rs.length - 1];
      if (last.err) throw new Error(`VICE error 0x${last.err.toString(16)} en comando 0x${cmd.toString(16)}`);
      return rs;
    });
  }

  async waitEvent(pred, timeoutMs = 60000) {
    const t0 = Date.now();
    for (;;) {
      const i = this.events.findIndex(pred);
      if (i >= 0) return this.events.splice(i, 1)[0];
      if (Date.now() - t0 > timeoutMs) throw new Error('timeout esperando evento');
      await new Promise(res => {
        const fn = () => { this.eventWaiters = this.eventWaiters.filter(f => f !== fn); res(); };
        this.eventWaiters.push(fn);
        setTimeout(fn, 250);
      });
    }
  }

  async init() {
    const [r] = await this.send(CMD.REGS_AVAIL, Buffer.from([0]));
    const b = r.body; let o = 2; const n = b.readUInt16LE(0);
    this.regNames = {}; this.regIds = {};
    for (let i = 0; i < n; i++) {
      const size = b[o]; const id = b[o + 1]; const nl = b[o + 3];
      const name = b.subarray(o + 4, o + 4 + nl).toString('latin1');
      this.regNames[id] = name; this.regIds[name] = id;
      o += size + 1;
    }
    const [bk] = await this.send(CMD.BANKS);
    const bb = bk.body; let p = 2; const bc = bb.readUInt16LE(0);
    this.banks = {};
    for (let i = 0; i < bc; i++) {
      const size = bb[p]; const id = bb.readUInt16LE(p + 1); const nl = bb[p + 3];
      this.banks[bb.subarray(p + 4, p + 4 + nl).toString('latin1')] = id;
      p += size + 1;
    }
  }

  async info() {
    const [r] = await this.send(CMD.INFO);
    const ml = r.body[0];
    return Array.from(r.body.subarray(1, 1 + ml)).join('.');
  }

  async memGet(start, end, bank = 'default', sideEffects = false) {
    const body = Buffer.alloc(8);
    body[0] = sideEffects ? 1 : 0;
    body.writeUInt16LE(start, 1); body.writeUInt16LE(end, 3);
    body[5] = 0; body.writeUInt16LE(this.banks[bank] ?? 0, 6);
    const [r] = await this.send(CMD.MEM_GET, body);
    return r.body.subarray(2);
  }

  async memSet(start, data, bank = 'default') {
    const body = Buffer.alloc(8 + data.length);
    body[0] = 0; body.writeUInt16LE(start, 1); body.writeUInt16LE(start + data.length - 1, 3);
    body[5] = 0; body.writeUInt16LE(this.banks[bank] ?? 0, 6);
    Buffer.from(data).copy(body, 8);
    await this.send(CMD.MEM_SET, body);
  }

  parseRegs(body) {
    const n = body.readUInt16LE(0); const out = {}; let o = 2;
    for (let i = 0; i < n; i++) {
      const size = body[o]; const id = body[o + 1]; const v = body.readUInt16LE(o + 2);
      out[this.regNames?.[id] ?? `r${id}`] = v;
      o += size + 1;
    }
    return out;
  }

  async regs() {
    const [r] = await this.send(CMD.REGS_GET, Buffer.from([0]));
    return this.parseRegs(r.body);
  }

  // Escribe un registro de la CPU (nombre según REGS_AVAIL: PC, A, X, Y, SP, ...).
  async setReg(name, value) {
    const id = Object.entries(this.regNames || {}).find(([, n]) => n === name)?.[0];
    if (id === undefined) throw new Error('registro desconocido: ' + name);
    const body = Buffer.alloc(3 + 4);
    body[0] = 0; body.writeUInt16LE(1, 1);
    body[3] = 3; body[4] = Number(id); body.writeUInt16LE(value, 5);
    await this.send(CMD.REGS_SET, body, CMD.REGS_GET);   // VICE responde con la lista de registros (tipo $31)
  }

  async checkpoint(start, end = start, { stop = true, op = 4, temporary = false } = {}) {
    const body = Buffer.from([start & 0xFF, start >> 8, end & 0xFF, end >> 8, stop ? 1 : 0, 1, op, temporary ? 1 : 0, 0]);
    const rs = await this.send(CMD.CP_SET, body, 0x11);
    return rs[rs.length - 1].body.readUInt32LE(0);
  }

  async deleteCheckpoint(n) {
    const b = Buffer.alloc(4); b.writeUInt32LE(n, 0);
    await this.send(CMD.CP_DELETE, b);
  }

  async autostart(file, run = true, index = 0) {
    const name = Buffer.from(file, 'latin1');
    const body = Buffer.concat([Buffer.from([run ? 1 : 0, index & 0xFF, index >> 8, name.length]), name]);
    await this.send(CMD.AUTOSTART, body);
  }

  async joyport(port, value) {
    const b = Buffer.alloc(4); b.writeUInt16LE(port, 0); b.writeUInt16LE(value, 2);
    await this.send(CMD.JOYPORT, b);
  }

  async keyfeed(text) {
    const t = Buffer.from(text, 'latin1');
    await this.send(CMD.KEYFEED, Buffer.concat([Buffer.from([t.length]), t]));
  }

  async advance(count, stepOver = false) {
    const b = Buffer.alloc(3); b[0] = stepOver ? 1 : 0; b.writeUInt16LE(count, 1);
    await this.send(CMD.ADVANCE, b);
  }

  async display() {
    const [r] = await this.send(CMD.DISPLAY, Buffer.from([1, 0]));
    const b = r.body;
    const fl = b.readUInt32LE(0);
    const d = {
      dw: b.readUInt16LE(4), dh: b.readUInt16LE(6), xo: b.readUInt16LE(8), yo: b.readUInt16LE(10),
      iw: b.readUInt16LE(12), ih: b.readUInt16LE(14), bpp: b[16],
    };
    const bl = b.readUInt32LE(4 + fl);
    d.pixels = Buffer.from(b.subarray(8 + fl, 8 + fl + bl));
    return d;
  }

  async palette() {
    const [r] = await this.send(CMD.PALETTE, Buffer.from([1]));
    const b = r.body; const n = b.readUInt16LE(0); const pal = []; let o = 2;
    for (let i = 0; i < n; i++) { const size = b[o]; pal.push([b[o + 1], b[o + 2], b[o + 3]]); o += size + 1; }
    return pal;
  }

  async history(count) {
    const b = Buffer.alloc(5); b[0] = 0; b.writeUInt32LE(count, 1);
    const [r] = await this.send(CMD.HISTORY, b);
    const body = r.body; const n = body.readUInt32LE(0); let o = 4; const items = [];
    for (let i = 0; i < n; i++) {
      const size = body[o];
      const rc = body.readUInt16LE(o + 1);
      let q = o + 3; const regs = {};
      for (let k = 0; k < rc; k++) {
        const rs = body[q]; const id = body[q + 1]; regs[this.regNames?.[id] ?? id] = body.readUInt16LE(q + 2); q += rs + 1;
      }
      const clock = body.readBigUInt64LE(q); q += 8;
      const il = body[q]; const ib = Array.from(body.subarray(q + 1, q + 1 + il));
      items.push({ regs, clock: Number(clock), bytes: ib });
      o += size + 1;
    }
    return items;
  }

  async resume() { await this.send(CMD.EXIT); }
  async quit() { try { await this.send(CMD.QUIT); } catch {} await Promise.race([this.exited, delay(5000)]); try { this.proc.kill(); } catch {} }
}
