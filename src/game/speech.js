// Voz en castellano. Modificación opcional pedida por el usuario: NO es parte del juego original.
//
// Cómo habla el juego (verificado; ver reverse-engineering/routines.md, "Voz"):
//   $BF51 (X = frase) guarda la frase en $BF50, apaga las voces del SID y llama al motor de Electronic Speech
//   Systems en $0880 (A = frase). El motor arranca el timer B del CIA2 ($DD0F = $91, $DD06 = 100 ciclos) y cada
//   NMI escribe una muestra de 4 bits en el volumen del SID ($D418); al terminar lo detiene ($DD0F = $90).
//   Frases con palabras: 1 "Destroy him, my robots!", 2 "Another visitor.", 3 "Stay a while... stay forever!".
//
// El reemplazo no toca la memoria del C64: el motor original corre igual (mismos tiempos, la partida es idéntica)
// y, mientras suena una frase traducida, lo que se escucha sale de la grabación en castellano (generada con la voz
// "Microsoft Raul" de Windows: tools/tts-es.ps1 y tools/make-speech-es.mjs, en src/data/speech-es.json). Dos formas:
//  - con las voces claras (m.voiceHD, lo normal, como los personajes): a 16 kHz, limpiada (filtro de graves, más
//    presencia, compresor: tools/lib/voice-clean.mjs) y por el canal de voz aparte del SID (src/audio/sid6581.js,
//    voiceHook), al medio del estéreo; mientras tanto el volumen del SID queda quieto (la voz original no se oye);
//  - como en el C64 (m.voiceHD === false): 4 bits a 8 kHz en el volumen del SID, con el mismo timbre digitalizado.
//
// Bienvenida distinta en cada partida: las frases 2 y 3 son la bienvenida de Elvin al empezar. En vez de decir
// siempre lo mismo, cada vez elige un comienzo (para la frase 2) y un remate (para la frase 3) de
// tools/elvin-welcome.json, sin repetir los últimos que dijo, y un ánimo (tranquilo, amenazante, en un susurro, a los
// gritos, burlón, riéndose, encantado, enojado o aburrido: tono, ritmo, pausas, grito, susurro y risa con las mismas
// funciones que la voz de Centinela, src/game/android-mood.js) con un tono un poco más agudo o más grave. Lo que
// dice entra siempre en el tiempo de la frase del juego (si con el ánimo queda más largo, se acelera sin cambiar el
// tono) y sale como subtítulo en el borde de abajo, en amarillo.
//
// Pedido del usuario: "que la voz de ELVIN del principio se escuche mejor, no tan grave". Antes salía sólo por el
// volumen del SID (4 bits, 8 kHz: sin las "s" ni las "f", apagada), grabada 25 % más grave y con ánimos que la bajaban
// hasta un 23 % más. Ahora va por el canal claro, grabada 5 % más grave (tools/tts-es.ps1) y el ánimo la cambia la
// mitad (MOOD_PITCH), con el tono de cada partida entre TONE[0] y TONE[1].

import SPEECH from '../data/speech-es.json' with { type: 'json' };
import { CPU_HZ } from '../machine/c64.js';
import { PAL } from '../graphics/vic2.js';
import { decodeAdpcm } from '../audio/adpcm.js';
import { shiftVoice, stretch, cubicAt, VOICE, STYLES } from './android-mood.js';
import { glyphFor, toScreenText } from './font.js';

export const PHRASE_VAR = 0xBF50;     // frase pedida (la guarda $BF6C antes de llamar al motor)
export const WELCOME = { opener: 2, line: 3 };

// Cómo puede decir Elvin la bienvenida (la voz grabada ya es la suya: un poco grave y lenta).
export const WELCOME_MOODS = {
  tranquilo: { label: 'tranquilo', voice: {} },
  amenaza: { label: 'amenazante', voice: STYLES.amenaza },
  susurro: { label: 'en un susurro', voice: STYLES.susurro },
  grito: { label: 'a los gritos', voice: STYLES.grito },
  burla: { label: 'burlón', voice: STYLES.burla },
  risa: { label: 'riéndose', voice: VOICE.risa },
  contento: { label: 'encantado', voice: VOICE.contento },
  enojado: { label: 'enojado', voice: VOICE.enojado },
  aburrido: { label: 'aburrido', voice: STYLES.dormido },
};
// El tono de Elvin: el ánimo lo cambia la mitad que a Centinela (enojado o amenazante no lo vuelve un monstruo grave:
// cambiar el tono leyendo más lento también baja las formantes y la voz se entiende peor), y cada partida un poco más
// agudo o un poco más grave, entre TONE[0] y TONE[1].
export const MOOD_PITCH = 0.5;
export const TONE = [0.98, 1.1];
export const elvinPitch = (moodPitch = 1, tone = 1) => (1 + (moodPitch - 1) * MOOD_PITCH) * tone;
const SUBTITLE_COLOR = 7;     // amarillo (Centinela usa el color de su humor)
const FIT_LIMIT = 1.3;        // con un ánimo, la frase puede quedar hasta 30 % más larga (se acelera para que entre)
// Que se oiga: en 16 niveles una voz muy baja (el susurro) casi no se distingue. Si lo más fuerte de las dos partes
// (sin las puntas: el percentil 99, de 0 a 1) no llega a LOUD, se suben juntas, hasta MAX_BOOST veces.
export const LOUD = 0.55, MAX_BOOST = 3;
// Las voces claras salen por el canal de voz, que suma la muestra * 0,5 (src/audio/sid6581.js, voiceGain), como las de
// los personajes. Elvin un poco más fuerte que ellos: es el dueño de la torre y habla por los parlantes.
export const HD_GAIN = 1.25;
// Y con un tope: a los gritos (más fuerte y saturada) quedaba 4 veces más fuerte que los personajes. El volumen de los
// pedazos con voz (de a 20 ms) no pasa de HD_MAX_RMS: gritando suena 1,5 veces más fuerte que tranquilo, no 3.
export const HD_MAX_RMS = 0.22;
export function voicedRms(parts, rate) {
  const step = Math.round(0.02 * rate), e = [];
  for (const x of parts) for (let s = 0; s + step <= x.length; s += step) {
    let v = 0;
    for (let i = s; i < s + step; i++) v += x[i] * x[i];
    e.push(v / step);
  }
  const top = Math.max(0, ...e), on = e.filter(v => v > top * 10 ** -3.5);
  return on.length ? Math.sqrt(on.reduce((n, v) => n + v, 0) / on.length) : 0;
}
function capped(parts, rate) {
  const r = voicedRms(parts, rate);
  return r > HD_MAX_RMS ? parts.map(x => Float32Array.from(x, s => s * HD_MAX_RMS / r)) : parts;
}
function audible(parts) {
  const mags = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
  let k = 0;
  for (const x of parts) for (const s of x) mags[k++] = s < 0 ? -s : s;
  mags.sort();
  const p99 = mags[Math.floor(0.99 * (mags.length - 1))] || 0;
  if (!(p99 > 0) || p99 >= LOUD) return parts;
  const g = Math.min(MAX_BOOST, LOUD / p99);
  return parts.map(x => Float32Array.from(x, s => Math.max(-1, Math.min(1, s * g))));
}

// Lo último que dijo (entre partidas de la misma página; la interfaz lo guarda también entre visitas).
const SHARED_HISTORY = { a: [], b: [], mood: [] };

const bytesOf = b64 => (typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64') : Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
// Las de 4 bits (0-15, dos por byte, la primera en los 4 bits de arriba).
function decode(b64, count) {
  const bytes = bytesOf(b64);
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) out[i] = (i & 1) ? bytes[i >> 1] & 0x0F : bytes[i >> 1] >> 4;
  return out;
}
// Las claras (ADPCM): muestras de -1 a 1.
const decodeClear = c => decodeAdpcm(bytesOf(c.data), c.samples, c.i || 0);

// Elige una opción de `n` que no esté entre las últimas elegidas (recuerda la mitad) y la anota.
function fresh(n, recent, rand) {
  const keep = Math.floor(n / 2);
  const free = Array.from({ length: n }, (_, i) => i).filter(i => !recent.slice(-keep).includes(i));
  const pick = free[Math.floor(rand() * free.length)] ?? 0;
  recent.push(pick);
  if (recent.length > n) recent.splice(0, recent.length - n);
  return pick;
}

// Parte el texto en renglones de hasta 40 caracteres (como mucho dos).
function rowsOf(text) {
  const rows = [''];
  for (const w of toScreenText(text).split(' ')) {
    const cur = rows[rows.length - 1];
    if (!cur) rows[rows.length - 1] = w;
    else if (cur.length + 1 + w.length <= 40) rows[rows.length - 1] = cur + ' ' + w;
    else rows.push(w);
  }
  return rows.slice(0, 2);
}

// Una voz clara (-1 a 1, a `rate`) en su lugar: `total` muestras, en silencio hasta `at`; si no entra en `room`, se
// acelera sin cambiar el tono.
function placeClear(x, total, at, room, rate) {
  const f = x.length > room ? stretch(x, room / x.length, rate) : x;
  const out = new Float32Array(total);
  out.set(f.subarray(0, Math.min(f.length, total - at)), at);
  return out;
}

// La bienvenida de una partida: { a, b, mood, label, tone, text, rows, opener, line, hd, rate } con el audio de cada frase
// ya del largo de su lugar en el juego (con el silencio del principio). hd: con la voz clara (opener y line de -1 a 1 a
// data.hd.rate); si no, como en el C64 (de 0 a 15, el volumen del SID, a data.rate).
export function makeWelcome(data = SPEECH, { history = SHARED_HISTORY, rand = Math.random, hd = false } = {}) {
  const W = data.welcome, clear = !!(hd && data.hd);
  const rate = clear ? data.hd.rate : data.rate;
  for (const k of ['a', 'b', 'mood']) if (!Array.isArray(history[k])) history[k] = [];
  const a = fresh(W.a.length, history.a, rand), b = fresh(W.b.length, history.b, rand);
  // El lugar de cada frase en el juego (en muestras a `rate`).
  const slot = id => Math.round(data.phrases[id].samples / data.rate * rate);
  const lead = { a: Math.round(W.lead.a * rate), b: Math.round(W.lead.b * rate) };
  const room = { a: slot(WELCOME.opener) - lead.a - Math.round(0.08 * rate), b: slot(WELCOME.line) - lead.b - Math.round(0.08 * rate) };
  const clipA = clear ? decodeClear(data.hd.welcome.a[a]) : decode(W.a[a].data, W.a[a].samples);
  const clipB = clear ? decodeClear(data.hd.welcome.b[b]) : decode(W.b[b].data, W.b[b].samples);
  const tone = TONE[0] + (TONE[1] - TONE[0]) * rand();      // más agudo o más grave que otras veces
  // El ánimo: el primero (de los que no dijo hace poco) con el que las dos partes entran en su lugar.
  const names = Object.keys(WELCOME_MOODS);
  let mood = names[fresh(names.length, history.mood, rand)];
  let audio = null;
  for (let tries = 0; tries <= names.length && !audio; tries++) {
    const v = { ...WELCOME_MOODS[mood].voice };
    v.pitch = elvinPitch(v.pitch ?? 1, tone);
    const outA = shiftVoice(clipA, rate, v, rand), outB = shiftVoice(clipB, rate, v, rand);
    if ((outA.length <= room.a * FIT_LIMIT && outB.length <= room.b * FIT_LIMIT) || mood === 'tranquilo') audio = [outA, outB];
    else mood = tries < names.length - 1 ? names[(names.indexOf(mood) + 1) % names.length] : 'tranquilo';
  }
  audio = audible(audio);
  if (clear) audio = capped(audio, rate);
  // shiftVoice da muestras de -1 a 1 (src/game/android-mood.js) y el motor del juego pone 16 niveles en el volumen del
  // SID: se pasan a 0-15 recién acá (si se copiaran tal cual, todo quedaría en 0 y Elvin no se oiría).
  const place = (x, id, at, max) => {
    if (clear) return placeClear(x, slot(id), at, max, rate);
    const f = x.length > max ? stretch(x, max / x.length, rate) : x;
    const y = Uint8Array.from(f, s => Math.max(0, Math.min(15, Math.round(7.5 + 7.5 * s))));
    const out = new Uint8Array(slot(id)).fill(8);
    out.set(y.subarray(0, Math.min(y.length, out.length - at)), at);
    return out;
  };
  const text = `${W.a[a].es} ${W.b[b].es}`;
  return {
    a, b, mood, label: WELCOME_MOODS[mood].label, tone, text, rows: rowsOf(text), hd: clear, rate,
    opener: place(audio[0], WELCOME.opener, lead.a, room.a), line: place(audio[1], WELCOME.line, lead.b, room.b),
  };
}

// onWelcome(bienvenida): avisa qué dijo y cómo, al empezar a decirlo. history: lo último que dijo (para no repetir).
export function installSpanishSpeech(m, data = SPEECH, { history = SHARED_HISTORY, onWelcome = () => {}, rand = Math.random,
  subtitles = true } = {}) {
  const clips = new Map(Object.entries(data.phrases).map(([id, p]) => [Number(id), decode(p.data, p.samples)]));
  const rate = data.rate;
  const varied = !!(data.welcome && data.welcome.a.length && data.welcome.b.length);
  // Las voces claras, si están (como los personajes: se prenden y se apagan en el acto, con m.voiceHD).
  const hdData = data.hd || null;
  const hdOn = () => !!hdData && m.voiceHD !== false;
  const hdClips = new Map();
  function hdPhrase(id) {
    if (!hdClips.has(id)) {
      const p = hdData.phrases[id], r = hdData.rate;
      if (!p) hdClips.set(id, null);
      else {
        const total = Math.round(data.phrases[id].samples / rate * r), at = Math.round((p.lead || 0) * r);
        hdClips.set(id, placeClear(decodeClear(p), total, at, total - at - Math.round(0.08 * r), r));
      }
    }
    return hdClips.get(id);
  }
  let active = null, pending = null, sub = null;
  const cia2Write = m.cia2.write.bind(m.cia2);
  m.cia2.write = (r, v) => {
    if (r === 0x0F) {
      if (v & 1) {
        const id = m.bus.ram[PHRASE_VAR];
        let hd = hdOn(), clip = null, welcome = null;
        if (varied && id === WELCOME.opener) {
          welcome = pending = makeWelcome(data, { history, rand, hd });
          clip = welcome.opener;
          sub = { rows: welcome.rows, from: m.cycles, end: null };
          onWelcome(welcome);
        } else if (varied && id === WELCOME.line) {
          welcome = pending || makeWelcome(data, { history, rand, hd });
          if (!pending) sub = { rows: rowsOf(data.welcome.b[welcome.b].es), from: m.cycles, end: null };
          clip = welcome.line;
          pending = null;
        } else clip = hd ? hdPhrase(id) : clips.get(id);
        if (welcome) hd = welcome.hd;                       // (el remate, como el comienzo)
        active = clip ? { clip, start: m.cycles, phrase: id, welcome, hd, rate: hd ? hdData.rate : rate } : null;
      } else {
        // Al terminar el remate, el subtítulo queda medio segundo más.
        if (active && active.phrase === WELCOME.line && sub) sub.end = m.cycles + Math.round(0.6 * CPU_HZ);
        active = null;
      }
    }
    return cia2Write(r, v);
  };
  // El volumen del SID: la grabación de 4 bits; con la voz clara, quieto en el medio (la voz original no se oye).
  m.sid.volumeHook = () => {
    if (!active) return null;
    if (active.hd) return 8;
    const i = Math.floor((m.cycles - active.start) * rate / CPU_HZ);
    return i < active.clip.length ? active.clip[i] : 8;
  };
  // El canal de voz: la voz clara, con las muestras de en medio interpoladas, al medio del estéreo. (Los personajes no
  // hablan mientras el juego habla: src/game/android.js, engineSpeaking.)
  const prevVoice = m.sid.voiceHook;
  m.sid.voiceHook = () => {
    if (active && active.hd) {
      const p = (m.cycles - active.start) * active.rate / CPU_HZ;
      if (p >= 0 && p < active.clip.length - 1) { m.sid.voicePan = 0; return HD_GAIN * cubicAt(active.clip, p); }
    }
    return prevVoice ? prevVoice() : null;
  };
  // Subtítulo de la bienvenida: desde que empieza hasta que termina el remate (como mucho 12 segundos).
  if (subtitles && m.overlays) {
    m.overlays.push(frame => {
      if (!sub) return;
      if (sub.end !== null ? m.cycles > sub.end : m.cycles - sub.from > 12 * CPU_HZ) { sub = null; return; }
      const W = PAL.VISIBLE_W;
      sub.rows.forEach((text, k) => {
        const y0 = 240 + k * 11, x0 = Math.floor((W - text.length * 8) / 2);
        [...text].forEach((ch, i) => {
          const g = glyphFor(m.bus.ram, ch);
          if (!g) return;
          for (let r = 0; r < 8; r++) for (let bit = 0; bit < 8; bit++) {
            if (g[r] & (0x80 >> bit)) frame[(y0 + r) * W + x0 + i * 8 + bit] = SUBTITLE_COLOR;
          }
        });
      });
    });
  }
  m.speechOverride = { get active() { return active; }, get subtitle() { return sub; } };
  return { phrases: [...clips.keys()], rate, welcomes: varied ? data.welcome.a.length * data.welcome.b.length : 0, hd: !!hdData };
}
