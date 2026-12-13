// MOS 6581 SID: registros, osciladores (acumulador de 24 bits, LFSR de ruido de 23 bits,
// sync/ring) y generadores de envolvente con contador de tasa de 15 bits (incluye el "ADSR bug"),
// siguiendo el modelo de reSID. $D41B (OSC3) y $D41C (ENV3) se leen de este estado.
// Salida de audio aproximada (ver output()/emit()): filtro de estado variable con la curva de corte del
// 6581, formas combinadas como AND de las formas simples, sin la no linealidad ni el offset de continua del chip.
// Aparte (modificación): un canal de voz que no es del chip (voiceHook), para que las voces de los personajes se
// oigan claras: suena encima de la salida del SID, que baja un poco mientras alguien habla (como la radio cuando
// habla el locutor), con su lugar en el estéreo (voicePan). La máquina no se entera: no cambia ningún registro.

const RATE_PERIOD = [9, 32, 63, 95, 149, 220, 267, 313, 392, 977, 1954, 3126, 3907, 11720, 19532, 31251];
const SUSTAIN = [0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF];
const ATTACK = 0, DECAY_SUSTAIN = 1, RELEASE = 2;

class Voice {
  constructor() { this.reset(); }
  reset() {
    this.freq = 0; this.pw = 0; this.ctrl = 0; this.ad = 0; this.sr = 0;
    this.acc = 0; this.shift = 0x7FFFF8; this.msbRising = false;
    this.env = 0; this.state = RELEASE; this.rateCounter = 0; this.ratePeriod = RATE_PERIOD[0];
    this.expCounter = 0; this.expPeriod = 1; this.holdZero = true;
  }
  setCtrl(v) {
    const gateOld = this.ctrl & 1, gateNew = v & 1;
    if (!gateOld && gateNew) {
      this.state = ATTACK; this.ratePeriod = RATE_PERIOD[this.ad >> 4]; this.holdZero = false;
    } else if (gateOld && !gateNew) {
      this.state = RELEASE; this.ratePeriod = RATE_PERIOD[this.sr & 0x0F];
    }
    if (v & 0x08) { this.acc = 0; this.shift = 0x7FFFF8; }
    this.ctrl = v;
  }
  setAD(v) {
    this.ad = v;
    if (this.state === ATTACK) this.ratePeriod = RATE_PERIOD[v >> 4];
    else if (this.state === DECAY_SUSTAIN) this.ratePeriod = RATE_PERIOD[v & 0x0F];
  }
  setSR(v) {
    this.sr = v;
    if (this.state === RELEASE) this.ratePeriod = RATE_PERIOD[v & 0x0F];
  }
  clockOsc(n) {
    if (this.ctrl & 0x08) return;
    for (let i = 0; i < n; i++) {
      const prev = this.acc;
      this.acc = (this.acc + this.freq) & 0xFFFFFF;
      this.msbRising = !(prev & 0x800000) && (this.acc & 0x800000);
      if (!(prev & 0x080000) && (this.acc & 0x080000)) {
        const bit0 = ((this.shift >> 22) ^ (this.shift >> 17)) & 1;
        this.shift = ((this.shift << 1) & 0x7FFFFF) | bit0;
      }
    }
  }
  clockEnv() {
    if (++this.rateCounter & 0x8000) this.rateCounter = (this.rateCounter + 1) & 0x7FFF;
    if (this.rateCounter !== this.ratePeriod) return;
    this.rateCounter = 0;
    if (this.state === ATTACK || ++this.expCounter === this.expPeriod) {
      this.expCounter = 0;
      if (this.holdZero) return;
      if (this.state === ATTACK) {
        this.env = (this.env + 1) & 0xFF;
        if (this.env === 0xFF) { this.state = DECAY_SUSTAIN; this.ratePeriod = RATE_PERIOD[this.ad & 0x0F]; }
      } else if (this.state === DECAY_SUSTAIN) {
        if (this.env !== SUSTAIN[this.sr >> 4]) this.env = (this.env - 1) & 0xFF;
      } else {
        this.env = (this.env - 1) & 0xFF;
      }
      switch (this.env) {
        case 0xFF: this.expPeriod = 1; break;
        case 0x5D: this.expPeriod = 2; break;
        case 0x36: this.expPeriod = 4; break;
        case 0x1A: this.expPeriod = 8; break;
        case 0x0E: this.expPeriod = 16; break;
        case 0x06: this.expPeriod = 30; break;
        case 0x00: this.expPeriod = 1; this.holdZero = true; break;
      }
    }
  }
  noiseOut() {
    const s = this.shift;
    return ((s & 0x400000) >> 11) | ((s & 0x100000) >> 10) | ((s & 0x010000) >> 7) | ((s & 0x002000) >> 5) |
      ((s & 0x000800) >> 4) | ((s & 0x000080) >> 1) | ((s & 0x000010) << 1) | ((s & 0x000004) << 2);
  }
  waveOut(ringSrcAcc) {
    const wf = this.ctrl >> 4;
    if (!wf) return 0;
    let out = 0xFFF;
    if (wf & 1) {
      const msb = (this.ctrl & 0x04) ? ((this.acc ^ ringSrcAcc) & 0x800000) : (this.acc & 0x800000);
      out &= ((msb ? ~this.acc : this.acc) >> 11) & 0xFFF;
    }
    if (wf & 2) out &= this.acc >> 12;
    if (wf & 4) out &= ((this.ctrl & 0x08) || (this.acc >> 12) >= (this.pw & 0xFFF)) ? 0xFFF : 0;
    if (wf & 8) out &= this.noiseOut();
    return out;
  }
}

// Frecuencia de corte del filtro del 6581 según el registro FC (11 bits): puntos de la curva de reSID,
// interpolados linealmente. Es una aproximación: el filtro real del 6581 varía entre chips.
const F0_POINTS_6581 = [
  [0, 220], [128, 230], [256, 250], [384, 300], [512, 420], [640, 780], [768, 1600], [832, 2300],
  [896, 3200], [960, 4300], [992, 5000], [1008, 5400], [1016, 5700], [1023, 6000], [1024, 4600],
  [1032, 4800], [1056, 5300], [1088, 6000], [1120, 6600], [1152, 7200], [1280, 9500], [1408, 12000],
  [1536, 14500], [1664, 16000], [1792, 17100], [1920, 17700], [2047, 18000],
];
const F0_6581 = (() => {
  const t = new Float32Array(2048);
  for (let i = 0; i < F0_POINTS_6581.length - 1; i++) {
    const [x0, y0] = F0_POINTS_6581[i], [x1, y1] = F0_POINTS_6581[i + 1];
    for (let x = x0; x <= x1; x++) t[x] = x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return t;
})();
const CPU_HZ = 985248;
// Continuas del 6581 (valores de reSID 0.16, voice.cc y filter.cc, en la escala sin desplazar).
const WAVE_ZERO_6581 = 0x380;
const VOICE_DC_6581 = 0x800 * 0xFF;
const MIXER_DC_6581 = -(0xFFF * 0xFF) / 18;

export class SID6581 {
  constructor() {
    this.voices = [new Voice(), new Voice(), new Voice()];
    this.regs = new Uint8Array(32);
    this.lastWrite = 0;
    this.reads = { osc3: 0, env3: 0 };
    // salida de audio (sólo si hay consumidor)
    this.onSample = null;
    this.cyclesPerSample = CPU_HZ / 48000;
    this.sampleAcc = 0; this.mixAcc = 0; this.mixWeight = 0;
    this.vlp = 0; this.vbp = 0; this.vhp = 0;
    this.dcX = 0; this.dcY = 0;
    this.volumeHook = null;   // () => volumen 0-15 que reemplaza a $D418 en la salida de audio, o null
    // El canal de voz (modificación): () => la muestra de la voz que suena ahora (-1..1), o null si nadie habla.
    // onStereo(l, r): la salida en estéreo (si está, en vez de onSample).
    this.voiceHook = null;
    this.voicePan = 0;        // -1 izquierda, 0 al medio, 1 derecha
    this.voiceGain = 0.5;     // tan fuerte como la voz digitalizada por el volumen (medido con las grabaciones)
    this.duckLevel = 0.6;     // el SID mientras habla alguien: -4,4 dB
    this.onStereo = null;
    this.duck = 1;
    this.setDuckTimes();
  }
  // El SID baja en 25 ms cuando alguien empieza a hablar y vuelve en 300 ms cuando termina (sin que se note el salto).
  setDuckTimes() {
    const rate = CPU_HZ / this.cyclesPerSample;
    this.duckDown = 1 - Math.exp(-1 / (0.025 * rate));
    this.duckUp = 1 - Math.exp(-1 / (0.3 * rate));
  }
  reset() { this.voices.forEach(v => v.reset()); this.regs.fill(0); this.vlp = this.vbp = this.vhp = 0; }

  setSampleRate(rate) {
    this.cyclesPerSample = CPU_HZ / rate;
    this.sampleAcc = 0; this.mixAcc = 0; this.mixWeight = 0;
    this.setDuckTimes();
  }

  // Salida analógica aproximada (-1..1) integrando el filtro durante n ciclos.
  // Modelo del 6581 como reSID (núcleo de sonido de VICE): el "cero" del DAC de forma de onda está en $380 y
  // cada voz suma una continua de $800*$FF aun en silencio; el mezclador agrega otra continua negativa. Por eso
  // cambiar el volumen ($D418) produce un escalón audible: así se reproducen las voces digitalizadas
  // (Impossible Mission escribe muestras de 4 bits en $D418 desde una NMI).
  output(n) {
    const regs = this.regs, [v0, v1, v2] = this.voices;
    const o0 = (v0.waveOut(v2.acc) - WAVE_ZERO_6581) * v0.env + VOICE_DC_6581;
    const o1 = (v1.waveOut(v0.acc) - WAVE_ZERO_6581) * v1.env + VOICE_DC_6581;
    const o2 = (v2.waveOut(v1.acc) - WAVE_ZERO_6581) * v2.env + VOICE_DC_6581;
    const filt = regs[0x17], mode = regs[0x18];
    let vi = 0, vnf = 0;
    if (filt & 1) vi += o0; else vnf += o0;
    if (filt & 2) vi += o1; else vnf += o1;
    if (filt & 4) vi += o2; else if (!(mode & 0x80)) vnf += o2;
    const fc = (regs[0x16] << 3) | (regs[0x15] & 7);
    const invQ = 1 / (0.707 + (filt >> 4) / 15);
    let w = 2 * Math.PI * F0_6581[fc] / CPU_HZ * n;
    let steps = 1;
    while (w > 0.4) { w /= 2; steps *= 2; }
    for (let s = 0; s < steps; s++) {
      this.vbp -= w * this.vhp;
      this.vlp -= w * this.vbp;
      this.vhp = this.vbp * invQ - this.vlp - vi;
    }
    let vf = 0;
    if (mode & 0x10) vf += this.vlp;
    if (mode & 0x20) vf += this.vbp;
    if (mode & 0x40) vf += this.vhp;
    // Volumen: el registro, salvo que un enganche externo lo reemplace (voz en castellano: src/game/speech.js).
    // El enganche sólo afecta el audio que se escucha; no cambia ningún registro ni el estado de la máquina.
    let vol = mode & 0x0F;
    if (this.volumeHook) { const o = this.volumeHook(); if (o !== null) vol = o; }
    // Escala: tres voces a fondo con volumen 15 -> ±0,5 (margen para la continua del 6581, que quita el
    // bloqueo de continua de emit(), y para las muestras digitalizadas).
    return (vnf + vf + MIXER_DC_6581) * vol / (0x800 * 255 * 3 * 15 * 2);
  }

  emit(n) {
    this.mixAcc += this.output(n) * n;
    this.mixWeight += n;
    this.sampleAcc += n;
    while (this.sampleAcc >= this.cyclesPerSample) {
      this.sampleAcc -= this.cyclesPerSample;
      const x = this.mixWeight ? this.mixAcc / this.mixWeight : 0;
      this.mixAcc = 0; this.mixWeight = 0;
      // bloqueo de continua (pasa-altos de 1er orden, ~10 Hz)
      const y = x - this.dcX + 0.9987 * this.dcY;
      this.dcX = x; this.dcY = y;
      // La voz aparte: el SID baja mientras suena (y vuelve despacio); la voz va con su lugar en el estéreo (a la misma
      // potencia en cualquier lugar: al medio, igual en los dos lados).
      const v = this.voiceHook ? this.voiceHook() : null;
      const target = v === null ? 1 : this.duckLevel;
      if (this.duck !== target) {
        this.duck += (target - this.duck) * (target < this.duck ? this.duckDown : this.duckUp);
        if (Math.abs(this.duck - target) < 1e-4) this.duck = target;
      }
      const base = y * this.duck, voice = v === null ? 0 : v * this.voiceGain;
      if (this.onStereo) {
        let l = base, r = base;
        if (voice) {
          const a = (Math.max(-1, Math.min(1, this.voicePan)) + 1) * Math.PI / 4;
          l += voice * Math.cos(a) * Math.SQRT2;
          r += voice * Math.sin(a) * Math.SQRT2;
        }
        this.onStereo(l > 1 ? 1 : l < -1 ? -1 : l, r > 1 ? 1 : r < -1 ? -1 : r);
      }
      if (this.onSample) { const o = base + voice; this.onSample(o > 1 ? 1 : o < -1 ? -1 : o); }
    }
  }

  write(r, v) {
    this.regs[r] = v;
    this.lastWrite = v;
    if (r < 21) {
      const vo = this.voices[Math.floor(r / 7)];
      switch (r % 7) {
        case 0: vo.freq = (vo.freq & 0xFF00) | v; break;
        case 1: vo.freq = (vo.freq & 0x00FF) | (v << 8); break;
        case 2: vo.pw = (vo.pw & 0x0F00) | v; break;
        case 3: vo.pw = (vo.pw & 0x00FF) | ((v & 0x0F) << 8); break;
        case 4: vo.setCtrl(v); break;
        case 5: vo.setAD(v); break;
        case 6: vo.setSR(v); break;
      }
    }
  }

  read(r) {
    switch (r) {
      case 0x19: case 0x1A: return 0xFF;           // potes sin conectar
      case 0x1B: this.reads.osc3++; return this.voices[2].waveOut(this.voices[1].acc) >> 4;
      case 0x1C: this.reads.env3++; return this.voices[2].env;
    }
    return this.lastWrite;
  }

  clock(n) {
    const [v0, v1, v2] = this.voices;
    if (n === 1) {
      v0.clockOsc(1); v1.clockOsc(1); v2.clockOsc(1);
    } else {
      // Con sync activo hay que avanzar ciclo a ciclo para respetar el reinicio del acumulador.
      const sync = (v0.ctrl | v1.ctrl | v2.ctrl) & 0x02;
      if (!sync) { v0.clockOsc(n); v1.clockOsc(n); v2.clockOsc(n); }
      else {
        for (let i = 0; i < n; i++) {
          v0.clockOsc(1); v1.clockOsc(1); v2.clockOsc(1);
          if ((v1.ctrl & 2) && v0.msbRising) v1.acc = 0;
          if ((v2.ctrl & 2) && v1.msbRising) v2.acc = 0;
          if ((v0.ctrl & 2) && v2.msbRising) v0.acc = 0;
        }
      }
    }
    for (let i = 0; i < n; i++) { v0.clockEnv(); v1.clockEnv(); v2.clockEnv(); }
    if (this.onSample || this.onStereo) this.emit(n);
  }

  snapshot() {
    return {
      regs: Array.from(this.regs.slice(0, 0x19)),
      voices: this.voices.map(v => ({ acc: v.acc, shift: v.shift, env: v.env, state: v.state })),
    };
  }
}
