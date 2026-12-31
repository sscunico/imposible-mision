// Las voces claras de los personajes (modificación): grabaciones a 16 kHz en Opus (tools/android/make-voice.mjs,
// src/audio/opus.js; la de Elvin, en ADPCM: src/audio/adpcm.js) y un canal de voz aparte del SID (src/audio/sid6581.js:
// voiceHook), con el sonido del juego que baja mientras hablan y cada uno de su lado en el estéreo; apagadas
// (m.voiceHD = false), suenan como en el C64.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installAndroid, voiceBank } from '../src/game/android.js';
import { SID6581 } from '../src/audio/sid6581.js';
import { encodeAdpcm, decodeAdpcm } from '../src/audio/adpcm.js';
import VOICE from '../src/data/android-voice.json' with { type: 'json' };
import { opusReady } from '../src/audio/opus.js';

await opusReady;                  // las voces están en Opus: el decodificador (WebAssembly) se prepara una vez

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const db = v => 20 * Math.log10(v);

// La energía arriba de 4 kHz (dos pasa-altos bicuadráticos seguidos), sobre la total.
function highShare(x, rate, f = 4000) {
  const w = 2 * Math.PI * f / rate, cs = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
  const b0 = (1 + cs) / 2 / a0, b1 = -(1 + cs) / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0;
  let y = x;
  for (let p = 0; p < 2; p++) {
    const o = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) { const v = b0 * y[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v; }
    y = o;
  }
  let hi = 0, all = 0;
  for (let i = 0; i < x.length; i++) { hi += y[i] * y[i]; all += x[i] * x[i]; }
  return hi / all;
}
// El volumen de los pedazos con voz (de a 20 ms, los que no son silencio).
function activeRms(x, rate) {
  const step = Math.round(0.02 * rate), e = [];
  for (let s = 0; s + step <= x.length; s += step) { let v = 0; for (let i = s; i < s + step; i++) v += x[i] * x[i]; e.push(v / step); }
  const top = Math.max(...e), on = e.filter(v => v > top * 10 ** -3.5);
  return Math.sqrt(on.reduce((a, v) => a + v, 0) / on.length);
}

test('ADPCM: decodifica lo que codifica, con poco ruido (más de 25 dB de señal sobre ruido en una voz)', () => {
  const rate = 16000, x = new Float32Array(rate);
  for (let i = 0; i < x.length; i++) x[i] = 0.4 * Math.sin(2 * Math.PI * 220 * i / rate) * Math.sin(Math.PI * i / x.length) + 0.1 * Math.sin(2 * Math.PI * 2900 * i / rate);
  for (const lookahead of [0, 2]) {
    const { data, index } = encodeAdpcm(x, { lookahead });
    assert.equal(data.length, x.length / 2, 'dos muestras por byte');
    const y = decodeAdpcm(data, x.length, index);
    let s = 0, e = 0;
    for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; e += (y[i] - x[i]) ** 2; }
    assert.ok(10 * Math.log10(s / e) > (lookahead ? 28 : 22), `mirando ${lookahead}: ${(10 * Math.log10(s / e)).toFixed(1)} dB`);
  }
});

test('Voces claras: a 16 kHz (las "s" y las "f" pasan de 4 kHz, que antes se cortaban) y todas al mismo volumen', () => {
  assert.equal(VOICE.rate, 16000);
  assert.equal(VOICE.codec, 'opus');
  const bank = voiceBank(VOICE);
  // Frases con eses de varios personajes (Centinela y Nabla con la voz de hombre; Tuerca y Clavija, con la de mujer).
  const cats = ['salta', 'vigilar', 'tuerca_pista', 'nabla_frase', 'clavija_coquetea', 'bulon_insulta', 'pico_huye'];
  const shares = [];
  for (const cat of cats) {
    const list = VOICE.categories[cat];
    assert.ok(list && list.length, cat);
    for (const e of list.slice(0, 4)) {
      const x = bank.line(e).samples;
      assert.ok(x instanceof Float32Array, 'muestras de -1 a 1');
      const level = db(activeRms(x, VOICE.rate));
      assert.ok(level > -20.5 && level < -14, `"${e.text}": ${level.toFixed(1)} dB`);
      if ((e.text.match(/s/gi) || []).length < 2) continue;       // las frases con eses (sin eses, casi no hay agudos)
      const share = highShare(x, VOICE.rate);
      assert.ok(share > 0.002, `"${e.text}": ${(100 * share).toFixed(2)} % arriba de 4 kHz`);
      shares.push(share);
    }
  }
  shares.sort((p, q) => p - q);
  const mid = shares[shares.length >> 1];
  assert.ok(shares.length >= 8 && mid > 0.015, `la mitad, más del 1,5 % (${(100 * mid).toFixed(1)} %, ${shares.length} frases)`);
});

test('El canal de voz del SID: el juego baja mientras alguien habla y vuelve despacio; la voz, de su lado en el estéreo', () => {
  const sid = new SID6581();
  sid.setSampleRate(48000);
  const out = [];
  sid.onStereo = (l, r) => out.push([l, r]);
  let voice = null;
  sid.voiceHook = () => voice;
  const run = ms => { const n = Math.round(985248 * ms / 1000); for (let i = 0; i < n; i += 20) sid.clock(20); };
  run(50);
  assert.equal(sid.duck, 1, 'sin voz, el juego a su volumen');
  voice = 0.5; sid.voicePan = 0;
  run(150);
  assert.ok(Math.abs(sid.duck - sid.duckLevel) < 0.01, `hablando, baja (${sid.duck.toFixed(3)})`);
  const [l0, r0] = out[out.length - 1];
  assert.ok(Math.abs(l0 - r0) < 1e-9 && Math.abs(l0 - 0.5 * sid.voiceGain) < 1e-3, 'al medio, igual en los dos lados');
  sid.voicePan = 0.6;
  run(10);
  const [l1, r1] = out[out.length - 1];
  assert.ok(r1 > 1.5 * l1, `a la derecha (${l1.toFixed(3)} / ${r1.toFixed(3)})`);
  assert.ok(Math.abs(l1 * l1 + r1 * r1 - 2 * (0.5 * sid.voiceGain) ** 2) < 1e-4, 'con la misma potencia');
  voice = null;
  run(100);
  assert.ok(sid.duck > sid.duckLevel + 0.05 && sid.duck < 0.95, `vuelve despacio (${sid.duck.toFixed(3)})`);
  run(1500);
  assert.ok(sid.duck > 0.995, 'y vuelve del todo');
  // Mono (las herramientas que graban el audio): la voz al medio.
  const mono = [];
  sid.onStereo = null; sid.onSample = x => mono.push(x);
  voice = 0.4; run(5);
  assert.ok(Math.abs(mono[mono.length - 1] - 0.4 * sid.voiceGain) < 0.01);
});

// Una partida con una sala nueva (con lugar para Centinela) a la derecha del ascensor del arranque.
function hostGame() {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true });
  const st = installExpansion(m, {});
  const an = installAndroid(m, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0' && r.room.robots.length <= 3);
  an.hosts.add(st.rooms[ni].number);                    // (Centinela vive en pocas salas, al azar: en ésta sí)
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  m.joy2 = JOY.RIGHT;
  let k = 0; while (!an.active && k++ < 900) m.runFrame();
  m.joy2 = 0;
  an.mem.introduced = true;
  return { m, an };
}
const quiet = (m, an) => { let k = 0; while ((an.talk || an.script) && k++ < 1500) m.runFrame(); };
// Que diga una frase (sin susurro, que se arma en varios cuadros) y esperar a que empiece a sonar.
function speakNow(m, an) {
  quiet(m, an);
  const utt = an.pickFrom('salta');
  assert.ok(an.say(utt), 'habla');
  let k = 0; while (an.talk && !an.talk.audio.length && k++ < 20) m.runFrame();
  assert.ok(an.talk && an.talk.audio.length, 'la voz está lista');
  return an.talk;
}

test('En el juego: la voz clara no toca el volumen del SID ($D418) y suena del lado de Centinela; apagada, como en el C64', () => {
  const { m, an } = hostGame();
  frames(m, 60);
  // Voces claras (lo normal): por el canal aparte.
  let t = speakNow(m, an);
  assert.equal(m.sid.volumeHook(), null, 'el volumen del SID, el del juego');
  let peak = 0;
  for (let k = 0; k < 40 && an.talk === t; k++) {
    m.runFrame();
    const v = m.sid.voiceHook();
    if (v !== null) peak = Math.max(peak, Math.abs(v));
  }
  assert.ok(peak > 0.05 && peak <= 1, `la voz suena por su canal (${peak.toFixed(2)})`);
  const x = an.active.x - 12;
  if (Math.abs(x - 160) > 16) assert.equal(Math.sign(t.pan), Math.sign(x - 160), 'del lado de la pantalla donde está');
  assert.ok(Math.abs(t.pan) <= 0.6, 'sin irse del todo a un parlante');
  // Como en el C64: la voz por el volumen ($D418), en 16 niveles; el canal aparte, callado.
  m.voiceHD = false;
  t = speakNow(m, an);
  const levels = new Set();
  for (let k = 0; k < 40 && an.talk === t; k++) {
    m.runFrame();
    assert.equal(m.sid.voiceHook(), null);
    const v = m.sid.volumeHook();
    if (v !== null) { assert.ok(Number.isInteger(v) && v >= 0 && v <= 15, `nivel ${v}`); levels.add(v); }
  }
  assert.ok(levels.size >= 6, `muchos niveles (${levels.size})`);
});
