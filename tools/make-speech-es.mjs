// Convierte las frases en castellano (WAV de tools/tts-es.ps1) al formato que usa la versión web, de dos formas:
//  - como en el C64: muestras de 4 bits (0-15, el volumen del SID) a 8 kHz, ajustadas a la duración de cada frase
//    original del juego, que se mide en el propio juego (tools/speech-dump.mjs -> reverse-engineering/dumps/speech/
//    frases.json);
//  - las voces claras (hd): a 16 kHz en ADPCM, con el mismo tratamiento que las voces de los personajes
//    (tools/lib/voice-clean.mjs: filtro de graves, más presencia, compresor y el mismo volumen). Se ajustan a su lugar
//    al decirlas (src/game/speech.js) y suenan por el canal de voz aparte del SID, como los personajes.
// Uso: node tools/make-speech-es.mjs [carpeta_wav=reverse-engineering/dumps/speech-es]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeAdpcm } from '../src/audio/adpcm.js';
import { RATE as HD_RATE, readWav, cleanVoice } from './lib/voice-clean.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const dir = resolve(ROOT, process.argv[2] || 'reverse-engineering/dumps/speech-es');
const RATE = 8000;
const original = JSON.parse(readFileSync(resolve(ROOT, 'reverse-engineering/dumps/speech/frases.json'), 'utf8'));
// Frases traducidas: texto original (identificado por contexto en el código y por su envolvente) y castellano.
export const PHRASES = {
  1: { en: 'Destroy him, my robots!', es: '¡Destrúyanlo, mis robots!', lead: 0.05 },
  2: { en: 'Another visitor.', es: 'Otro visitante.', lead: 0.05 },
  3: { en: 'Stay a while... stay forever!', es: 'Quedate un rato... ¡quedate para siempre!', lead: 0.30 },
};

// Pasa-bajos (media móvil doble) y remuestreo lineal a RATE con un factor de tiempo (time < 1 acelera).
function resample(x, rate, time) {
  const k = Math.max(1, Math.round(rate / (2 * 3400)));
  const lp = new Float32Array(x.length);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? lp.slice() : x;
    let acc = 0;
    for (let i = 0; i < x.length; i++) { acc += src[i] - (i >= k ? src[i - k] : 0); lp[i] = acc / Math.min(i + 1, k); }
  }
  const n = Math.floor(x.length / rate * RATE * time);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE / time * rate, i0 = Math.floor(t), f = t - i0;
    out[i] = (lp[i0] || 0) * (1 - f) + (lp[i0 + 1] || 0) * f;
  }
  return out;
}

function trim(x, th = 0.02) {
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < th) a++;
  while (b > a && Math.abs(x[b]) < th) b--;
  return x.subarray(Math.max(0, a - 80), Math.min(x.length, b + 80));
}

const out = { rate: RATE, bits: 4, note: 'Volumen del SID (0-15) por muestra; reemplaza la voz original mientras dura cada frase', phrases: {} };
// La voz clara de una grabación: ADPCM de 4 bits a 16 kHz (src/audio/adpcm.js), entera (sin ajustar a su lugar).
const hd = { rate: HD_RATE, codec: 'adpcm',
  note: 'Voces claras: ADPCM IMA de 4 bits a 16 kHz (src/audio/adpcm.js), dos muestras por byte (la primera en los 4 bits de abajo); i: el paso con que arranca cada grabación. Se ajustan a su lugar al decirlas.',
  phrases: {}, welcome: { a: [], b: [] } };
let hdSeconds = 0;
function clear(x, rate) {
  const y = cleanVoice(x, rate);
  const { data, index } = encodeAdpcm(y, { lookahead: 2 });
  hdSeconds += y.length / HD_RATE;
  return { samples: y.length, i: index, data: Buffer.from(data).toString('base64') };
}
for (const [id, p] of Object.entries(PHRASES)) {
  const slot = original.find(o => o.phrase === Number(id)).seconds;
  const { rate, x } = readWav(resolve(dir, `frase-${id}.wav`));
  const voiced = trim(x);
  const dur = voiced.length / rate;
  const room = slot - p.lead - 0.08;              // margen al final
  const time = Math.min(1, room / dur);           // sólo se acelera si no entra
  let y = resample(voiced, rate, time);
  // normaliza y comprime suave (la voz tiene que entenderse con 16 niveles)
  let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v));
  y = y.map(v => Math.tanh(2.2 * v / peak) / Math.tanh(2.2));
  const lead = Math.round(p.lead * RATE);
  const total = Math.round(slot * RATE);
  const nib = new Uint8Array(total).fill(8);
  for (let i = 0; i < y.length && lead + i < total; i++) nib[lead + i] = Math.max(0, Math.min(15, Math.round(7.5 + 7.4 * y[i])));
  // dos muestras por byte (alto = primera)
  const packed = new Uint8Array(Math.ceil(total / 2));
  for (let i = 0; i < total; i++) packed[i >> 1] |= (i & 1) ? nib[i] : nib[i] << 4;
  out.phrases[id] = { en: p.en, es: p.es, slotSeconds: slot, samples: total, speed: Number(time.toFixed(3)), data: Buffer.from(packed).toString('base64') };
  hd.phrases[id] = { lead: p.lead, ...clear(x, rate) };
  console.log(`frase ${id} "${p.es}": voz ${dur.toFixed(2)} s, lugar ${slot.toFixed(2)} s, velocidad x${(1 / time).toFixed(2)}, ${total} muestras`);
}
// Bienvenidas de Elvin (tools/elvin-welcome.json): src/game/speech.js elige un comienzo y un remate en cada partida y
// les cambia el ánimo al decirlos; acá va la grabación entera, normalizada, sin ajustar al lugar de la frase (el ajuste
// se hace al decirla). Avisa si alguna, tal como está grabada, no entra en su frase.
const welcome = JSON.parse(readFileSync(resolve(ROOT, 'tools/elvin-welcome.json'), 'utf8'));
const roomOf = id => original.find(o => o.phrase === id).seconds - PHRASES[id].lead - 0.08;
out.welcome = { lead: { a: PHRASES[2].lead, b: PHRASES[3].lead }, a: [], b: [] };
for (const [part, id] of [['a', 2], ['b', 3]]) {
  welcome[part].forEach((es, i) => {
    const { rate, x } = readWav(resolve(dir, `bienvenida-${part}-${i}.wav`));
    let y = resample(trim(x), rate, 1);
    let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v));
    y = y.map(v => Math.tanh(2.2 * v / peak) / Math.tanh(2.2));
    const packed = new Uint8Array(Math.ceil(y.length / 2));
    for (let k = 0; k < y.length; k++) {
      const v = Math.max(0, Math.min(15, Math.round(7.5 + 7.4 * y[k])));
      packed[k >> 1] |= (k & 1) ? v : v << 4;
    }
    const seconds = y.length / RATE;
    out.welcome[part].push({ es, samples: y.length, data: Buffer.from(packed).toString('base64') });
    hd.welcome[part].push(clear(x, rate));
    const room = roomOf(id);
    console.log(`bienvenida ${part}${i} "${es}": ${seconds.toFixed(2)} s de ${room.toFixed(2)} s${seconds > room ? ' (NO ENTRA: se acelera)' : ''}`);
  });
}
out.hd = hd;
writeFileSync(resolve(ROOT, 'src/data/speech-es.json'), JSON.stringify(out));
console.log(`voces claras: ${hdSeconds.toFixed(1)} s a ${HD_RATE / 1000} kHz`);
console.log(`-> src/data/speech-es.json (${out.welcome.a.length} comienzos y ${out.welcome.b.length} remates de bienvenida)`);
