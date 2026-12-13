// La bienvenida de Elvin al empezar cada partida (src/game/speech.js): cada vez otro comienzo, otro remate, otro ánimo
// y otro tono, siempre dentro del tiempo de las frases 2 y 3 del juego, con subtítulo; la partida sigue idéntica. Con las
// voces claras (lo normal) sale por el canal de voz, clara (16 kHz) y no tan grave (pedido del usuario).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { applyMods } from '../src/game/mods.js';
import { makeWelcome, WELCOME_MOODS, LOUD, TONE, elvinPitch, HD_MAX_RMS, voicedRms } from '../src/game/speech.js';
import SPEECH from '../src/data/speech-es.json' with { type: 'json' };

// Azar repetible.
const seeded = seed => () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };

test('Hay muchas bienvenidas: 12 comienzos, 14 remates y 9 ánimos; tal como están grabadas entran en su frase', () => {
  const W = SPEECH.welcome;
  assert.ok(W.a.length >= 12 && W.b.length >= 14);
  assert.equal(Object.keys(WELCOME_MOODS).length, 9);
  const room = id => SPEECH.phrases[id].samples - Math.round((id === 2 ? W.lead.a : W.lead.b) * 8000) - 640;
  for (const c of W.a) assert.ok(c.samples <= room(2), `"${c.es}"`);
  for (const c of W.b) assert.ok(c.samples <= room(3), `"${c.es}"`);
  assert.equal(W.a[0].es, 'Otro visitante.', 'la traducción de siempre es una de las opciones');
});

test('Cada partida dice otra cosa, con otro ánimo y otro tono, sin repetir lo último', () => {
  const history = { a: [], b: [], mood: [] }, rand = seeded(7);
  const said = [];
  for (let i = 0; i < 14; i++) said.push(makeWelcome(SPEECH, { history, rand }));
  assert.equal(new Set(said.map(w => w.text)).size, 14, 'nunca la misma frase');
  for (let i = 1; i < said.length; i++) {
    for (let k = Math.max(0, i - 5); k < i; k++) {
      assert.notEqual(said[i].a, said[k].a, `comienzo repetido en las partidas ${k} y ${i}`);
      assert.notEqual(said[i].b, said[k].b, `remate repetido en las partidas ${k} y ${i}`);
    }
    assert.notEqual(said[i].mood, said[i - 1].mood, 'el ánimo cambia de una partida a la siguiente');
  }
  assert.ok(new Set(said.map(w => w.mood)).size >= 6, `ánimos: ${[...new Set(said.map(w => w.mood))]}`);
  assert.ok(new Set(said.map(w => w.tone.toFixed(3))).size >= 10, 'el tono cambia');
  assert.ok(said.every(w => w.tone >= TONE[0] && w.tone <= TONE[1]), 'un poco más agudo o un poco más grave');
  for (const w of said) {
    // Del largo exacto de su lugar en el juego, en silencio al principio, y con voz.
    assert.equal(w.opener.length, SPEECH.phrases[2].samples);
    assert.equal(w.line.length, SPEECH.phrases[3].samples);
    assert.ok(w.opener.subarray(0, 300).every(v => v === 8), 'el silencio del principio');
    for (const clip of [w.opener, w.line]) {
      assert.ok(clip.every(v => v >= 0 && v <= 15));
      assert.ok(clip.some(v => Math.abs(v - 7.5) > 4), 'se oye');
      // Es una voz: usa muchos niveles (el susurro, menos) y la mayor parte está cerca del medio (no clavada en un extremo, que en
      // el parlante es silencio: así sonaba cuando la voz llegaba de -1 a 1 y se copiaba como si fueran niveles).
      const voiced = clip.filter(v => v !== 8);
      assert.ok(new Set(clip).size >= 8, `${w.mood}: ${new Set(clip).size} niveles distintos`);
      const ends = voiced.filter(v => v === 0 || v === 15).length;
      assert.ok(ends < 0.25 * voiced.length, `${w.mood}: ${ends} de ${voiced.length} muestras en los extremos`);
    }
    // Con cualquier ánimo (también en un susurro) lo más fuerte llega a LOUD: se distingue bien. (En niveles, desde el
    // medio; un nivel menos por el redondeo y el silencio de más alrededor. Sin subirlo, el susurro quedaba en 2,5.)
    const mags = [...w.opener, ...w.line].map(v => Math.abs(v - 7.5)).sort((p, q) => p - q);
    assert.ok(mags[Math.floor(0.99 * (mags.length - 1))] >= LOUD * 7.5 - 1, `${w.mood}: muy baja`);
    assert.ok(w.rows.length >= 1 && w.rows.length <= 2 && w.rows.every(r => r.length <= 40), `subtítulo: ${w.rows}`);
    assert.equal(w.label, WELCOME_MOODS[w.mood].label);
  }
  // El mismo comienzo con otro ánimo suena distinto.
  const h2 = { a: [], b: [], mood: [] };
  const x = makeWelcome(SPEECH, { history: h2, rand: seeded(3) });
  let y = x;
  for (let i = 0; i < 40 && (y.a !== x.a || y.mood === x.mood); i++) y = makeWelcome(SPEECH, { history: { a: [], b: [], mood: [] }, rand: seeded(100 + i) });
  if (y.a === x.a && y.mood !== x.mood) assert.notDeepEqual(y.opener, x.opener);
});

test('En una partida real: Elvin da la bienvenida con su frase, su ánimo y su subtítulo; la partida es la misma', () => {
  const run = (mods, history) => {
    const m = bootSnapshot();
    const said = [];
    applyMods(m, { ...mods, speech: { history, onWelcome: w => said.push(w) } });
    let yellow = 0, frames = 0;
    for (let f = 0; f < 450; f++) {
      m.runFrame();
      if (m.speechOverride?.subtitle) {
        frames++;
        const frame = m.frontFrame || m.vic.frame;
        for (let i = 240 * 384; i < 260 * 384; i++) if (frame[i] === 7) { yellow++; break; }
      }
    }
    return { m, said, yellow, frames };
  };
  const history = { a: [], b: [], mood: [] };
  const one = run({ spanishSpeech: true }, history), two = run({ spanishSpeech: true }, history);
  assert.equal(one.said.length, 1, 'una bienvenida por partida');
  assert.notEqual(one.said[0].text, two.said[0].text, 'la partida siguiente dice otra cosa');
  assert.ok(one.frames > 100, `el subtítulo se ve ${one.frames} cuadros`);
  assert.ok(one.yellow > 50, 'en amarillo, abajo de todo');
  // Sin la voz en castellano no cambia nada y la memoria del juego es la misma con o sin la bienvenida variada.
  const orig = bootSnapshot();
  applyMods(orig, {});
  for (let f = 0; f < 450; f++) orig.runFrame();
  assert.deepEqual(Buffer.from(orig.bus.ram), Buffer.from(one.m.bus.ram));
});

test('La bienvenida se oye: mientras Elvin habla, el SID suena (con cualquier ánimo; no queda clavado en un nivel)', () => {
  const moods = new Set();
  for (const seed of [5, 21, 33, 48]) {
    const m = bootSnapshot();
    const said = [];
    applyMods(m, { spanishSpeech: true, speech: { history: { a: [], b: [], mood: [] }, rand: seeded(seed), onWelcome: w => said.push(w) } });
    m.sid.setSampleRate(48000);
    // De a 20 ms: cuántos tramos con la frase sonando y cuántos de ésos se oyen.
    let acc = 0, n = 0, talking = 0, loud = 0;
    m.sid.onSample = x => {
      acc += x * x;
      if (++n < 960) return;
      if (m.speechOverride.active) { talking++; if (Math.sqrt(acc / n) > 0.01) loud++; }
      acc = 0; n = 0;
    };
    for (let f = 0; f < 450; f++) m.runFrame();
    moods.add(said[0].mood);
    assert.ok(talking > 100, `la frase suena ${talking} tramos`);
    // (Con la voz rota sólo se oía el arranque de cada frase: menos del 10 %.)
    assert.ok(loud > 0.35 * talking, `${said[0].mood}: se oye en ${loud} de ${talking} tramos de 20 ms`);
  }
  assert.ok(moods.size >= 3, `ánimos probados: ${[...moods]}`);
});

// El tono más común (F0) de los pedazos con voz: autocorrelación en ventanas de 40 ms (de 50 a 320 Hz); la mediana.
function pitchOf(x, rate) {
  const N = Math.round(0.04 * rate), hop = Math.round(0.01 * rate), lo = Math.floor(rate / 320), hi = Math.ceil(rate / 50), out = [];
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let s = 0; s + N + hi <= x.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + N; i++) e += x[i] * x[i];
    if (Math.sqrt(e / N) < 0.08 * peak) continue;
    let best = 0, lag = 0;
    for (let l = lo; l <= hi; l++) {
      let c = 0, b = 0;
      for (let i = s; i < s + N; i++) { c += x[i] * x[i + l]; b += x[i + l] * x[i + l]; }
      const r = c / Math.sqrt(e * b + 1e-12);
      if (r > best) { best = r; lag = l; }
    }
    if (best > 0.6) out.push(rate / lag);
  }
  out.sort((p, q) => p - q);
  return out.length >= 10 ? out[out.length >> 1] : null;
}
// La parte de la energía arriba de 4 kHz (lo que a 8 kHz no existe: las "s", las "f").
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
  let hiE = 0, all = 0;
  for (let i = 0; i < x.length; i++) { hiE += y[i] * y[i]; all += x[i] * x[i]; }
  return hiE / all;
}

test('Elvin, clara y no tan grave: a 16 kHz (con las "s" y las "f"), en su lugar, que se oiga y con el tono más alto', () => {
  const H = SPEECH.hd;
  assert.ok(H && H.rate === 16000 && H.codec === 'adpcm', 'las voces claras están');
  assert.equal(H.welcome.a.length, SPEECH.welcome.a.length);
  assert.equal(H.welcome.b.length, SPEECH.welcome.b.length);
  for (const id of [1, 2, 3]) assert.ok(H.phrases[id] && H.phrases[id].samples > 0.5 * H.rate, `frase ${id}`);
  // El ánimo nunca la baja más de un 10 % (antes, enojado o amenazante y con el tono más grave, hasta un 23 %).
  for (const [k, w] of Object.entries(WELCOME_MOODS)) assert.ok(elvinPitch(w.voice.pitch ?? 1, TONE[0]) >= 0.9, k);
  const history = { a: [], b: [], mood: [] }, rand = seeded(11), moods = new Set(), shares = [];
  const slot = id => Math.round(SPEECH.phrases[id].samples / SPEECH.rate * H.rate);
  for (let i = 0; i < 9; i++) {
    const w = makeWelcome(SPEECH, { history, rand, hd: true });
    moods.add(w.mood);
    assert.ok(w.hd && w.rate === 16000 && w.opener instanceof Float32Array, 'clara');
    assert.equal(w.opener.length, slot(2), 'del largo de la frase 2 del juego');
    assert.equal(w.line.length, slot(3), 'del largo de la frase 3');
    assert.ok(w.opener.subarray(0, 600).every(v => v === 0), 'el silencio del principio');
    assert.ok(w.opener.every(v => Math.abs(v) <= 1) && w.line.every(v => Math.abs(v) <= 1));
    const both = Float32Array.from([...w.opener, ...w.line]);
    const rms = voicedRms([w.opener, w.line], H.rate);
    assert.ok(rms > 0.08 && rms <= HD_MAX_RMS + 1e-6, `${w.mood}: se oye, sin pasarse (${rms.toFixed(3)})`);
    // Con agudos (arriba de 4 kHz, que a 8 kHz no existen): todas algo; cuánto, según las eses que tenga lo que dice.
    const share = highShare(both, H.rate);
    shares.push(share);
    assert.ok(share > 0.002, `${w.mood}: ${(100 * share).toFixed(2)} % arriba de 4 kHz`);
    // No tan grave: la voz de un hombre (más de 95 Hz; antes, en los ánimos graves, unos 77 Hz).
    if (!WELCOME_MOODS[w.mood].voice.whisper) {
      const f0 = pitchOf(both, H.rate);
      assert.ok(f0 === null || f0 > 95, `${w.mood}: ${f0 && f0.toFixed(0)} Hz`);
    }
  }
  assert.ok(moods.size >= 5, `ánimos probados: ${[...moods]}`);
  shares.sort((p, q) => p - q);
  assert.ok(shares[shares.length >> 1] > 0.015, `la mitad, más del 1,5 % (${(100 * shares[shares.length >> 1]).toFixed(1)} %)`);
});

test('En una partida: con las voces claras Elvin suena por el canal de voz (el volumen del SID, quieto); si no, como en el C64', () => {
  for (const hd of [true, false]) {
    const m = bootSnapshot();
    m.voiceHD = hd;
    const said = [];
    applyMods(m, { spanishSpeech: true, speech: { history: { a: [], b: [], mood: [] }, rand: seeded(21), onWelcome: w => said.push(w) } });
    let talking = 0, peak = 0;
    const levels = new Set();
    for (let f = 0; f < 450; f++) {
      m.runFrame();
      if (!m.speechOverride.active) continue;
      talking++;
      const v = m.sid.voiceHook(), vol = m.sid.volumeHook();
      if (hd) {
        assert.equal(vol, 8, 'el volumen del SID, quieto (la voz original no se oye)');
        if (v !== null) { peak = Math.max(peak, Math.abs(v)); assert.equal(m.sid.voicePan, 0, 'al medio del estéreo'); }
      } else {
        assert.equal(v, null, 'el canal de voz, callado');
        levels.add(vol);
      }
    }
    assert.equal(said.length, 1);
    assert.equal(said[0].hd, hd);
    assert.ok(talking > 100, `habla ${talking} cuadros`);
    if (hd) assert.ok(peak > 0.2, `por el canal de voz (${peak.toFixed(2)})`);
    else assert.ok(levels.size >= 8, `en el volumen del SID, en 16 niveles (${levels.size})`);
  }
});
