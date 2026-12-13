// Salida de audio en el navegador: búfer circular (estéreo) que llena el SID emulado y consume un ScriptProcessorNode.
// Se usa ScriptProcessorNode (y no AudioWorklet) porque funciona abriendo index.html directo desde el disco.
// El SID es mono; el estéreo es para las voces de los personajes (src/audio/sid6581.js, voicePan: cada uno suena del
// lado de la pantalla donde está).

export class WebAudioOut {
  constructor() {
    this.ctx = null;
    this.size = 1 << 16;
    this.bufL = new Float32Array(this.size);
    this.bufR = new Float32Array(this.size);
    this.r = 0; this.w = 0;
    this.enabled = true;
    this.volume = 0.8;
    this.underruns = 0;
    this.lastL = 0; this.lastR = 0;
  }

  get sampleRate() { return this.ctx ? this.ctx.sampleRate : 48000; }
  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  // Debe llamarse desde un gesto del usuario (clic) para que el navegador habilite el audio.
  async start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx) {
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.node = this.ctx.createScriptProcessor(2048, 0, 2);
      this.gain = this.ctx.createGain();
      this.node.onaudioprocess = e => {
        const out = e.outputBuffer;
        this.fill(out.getChannelData(0), out.numberOfChannels > 1 ? out.getChannelData(1) : null);
      };
      this.node.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return true;
  }

  async pause() { if (this.ctx && this.ctx.state === 'running') await this.ctx.suspend(); }
  async resume() { if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume(); }

  setEnabled(on) { this.enabled = on; this.applyGain(); }
  setVolume(v) { this.volume = v; this.applyGain(); }
  applyGain() { if (this.gain) this.gain.gain.value = this.enabled ? this.volume : 0; }

  available() { return (this.w - this.r + this.size) % this.size; }
  bufferedMs() { return this.available() / this.sampleRate * 1000; }
  clear() { this.r = this.w = 0; }

  push(l, r = l) {
    const n = (this.w + 1) % this.size;
    if (n === this.r) return;           // lleno: se descarta (el control de velocidad lo evita)
    this.bufL[this.w] = l;
    this.bufR[this.w] = r;
    this.w = n;
  }

  // outR: el canal derecho (null si la salida es mono: entonces va la mezcla de los dos).
  fill(outL, outR = null) {
    let avail = this.available();
    const maxKeep = Math.floor(this.sampleRate * 0.25);
    if (avail > maxKeep + outL.length) {   // demasiada latencia acumulada: se recorta
      this.r = (this.w - maxKeep + this.size) % this.size;
      avail = this.available();
    }
    for (let i = 0; i < outL.length; i++) {
      if (avail > 0) {
        this.lastL = this.bufL[this.r];
        this.lastR = this.bufR[this.r];
        this.r = (this.r + 1) % this.size;
        avail--;
      } else {
        this.underruns++;
        this.lastL *= 0.995;               // sin datos: decae suave en vez de cortar (evita clics)
        this.lastR *= 0.995;
      }
      if (outR) { outL[i] = this.lastL; outR[i] = this.lastR; }
      else outL[i] = 0.5 * (this.lastL + this.lastR);
    }
  }
}
