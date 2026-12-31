// Convierte las voces de los personajes (WAV de tools/android/tts-android.ps1) en voces claras, más allá de lo que daba
// el C64: 16 kHz (toda la voz, hasta 8 kHz: las "s", las "f" y las "t", que a 8 kHz se perdían) en Opus a 16 kbit/s
// (tools/lib/opus-encode.mjs, con el codificador de Chrome o Edge: no hay que instalar nada; src/audio/opus.js las
// decodifica). Antes iban en ADPCM de 4 bits (src/audio/adpcm.js, 64 kbit/s): el mismo audio pesaba 5 veces más, y el
// juego, 289 MB. Antes de codificarlas, un tratamiento de radio para que se entiendan (en tools/lib/voice-clean.mjs, el
// mismo que la voz de Elvin en castellano):
//  - un pasa-altos a 90 Hz (fuera el retumbe grave, que tapa sin decir nada);
//  - un poco más de presencia (+3 dB alrededor de 2,8 kHz, donde están las consonantes);
//  - un compresor (las sílabas suaves suben y las fuertes no saturan) y todas al mismo volumen (las de cada personaje
//    suenan igual de fuertes), con un limitador suave.
// El timbre de máquina (el eco corto de Centinela, de Nabla y de Tuerca) ya no va grabado en todas: se agrega al hablar
// (src/game/android-mood.js), más suave, y sólo en los que son máquinas.
// Guarda en src/data/android-voice.json las frases por categoría, las escenas (varias frases seguidas), las plantillas
// (parte antes y después del número) y los números del 0 al 99 (con las formas "una"/"un" de los terminados en 1),
// cada uno con su grabación. El tono según el humor se cambia al hablar (src/game/android-mood.js).
// Uso: node tools/android/make-voice.mjs [carpeta_wav=reverse-engineering/dumps/android-voice]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RATE, readWav, cleanVoice } from '../lib/voice-clean.mjs';
import { encodeOpus, OPUS } from '../lib/opus-encode.mjs';
import { decodeOpus, opusReady, OPUS_SKIP } from '../../src/audio/opus.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const dir = resolve(ROOT, process.argv[2] || 'reverse-engineering/dumps/android-voice');
const source = JSON.parse(readFileSync(resolve(ROOT, 'tools/android/lines.json'), 'utf8'));

// Primero se arma todo con los nombres de las grabaciones; después se codifican todas juntas (en Chrome).
const clips = {};
const names = new Set();
function clip(name) {
  names.add(name);
  return name;
}

const out = { rate: RATE, codec: 'opus', bitrate: OPUS.bitrate, skip: OPUS_SKIP, encoder: '',
  note: 'Voces de los personajes (modificación): Opus a 16 kHz (src/audio/opus.js); cada grabación son sus paquetes de 20 ms seguidos, cada uno con su largo adelante (como en Ogg: bytes de 255 que se suman hasta uno menor); skip: las muestras del principio que hay que saltear (lo que el codificador corre la voz); samples: las que quedan.',
  categories: {}, dialogues: {}, templates: [], numbers: [], numbersFem: {}, numbersMasc: {}, clips };
let phrases = 0;
for (const [cat, lines] of Object.entries(source.categories)) {
  out.categories[cat] = lines.map((text, i) => ({ text, clip: clip(`${cat}-${i}`) }));
  phrases += lines.length;
}
let sceneLines = 0;
for (const [kind, scenes] of Object.entries(source.dialogues)) {
  out.dialogues[kind] = scenes.map((lines, j) => lines.map((text, k) => ({ text, clip: clip(`d-${kind}-${j}-${k}`) })));
  sceneLines += scenes.flat().length;
}
for (const t of source.templates) {
  const [before, after = ''] = t.text.split('{n}');
  const entry = { id: t.id, text: t.text, stat: t.stat, min: t.min };
  if (t.libre) entry.libre = true;                     // (las de Centinela liberado: src/game/android.js, memoryLine)
  if (t.fem) entry.fem = true;
  if (t.masc) entry.masc = true;
  if (before.trim()) entry.a = clip(`t-${t.id}-a`);
  if (after.replace(/[ .]/g, '')) entry.b = clip(`t-${t.id}-b`);
  if (t.one) entry.one = { text: t.one, clip: clip(`t-${t.id}-one`) };
  out.templates.push(entry);
  phrases++;
}
// Los nombres de los muebles y las frases que los llevan ({obj}: lo que va antes y lo que va después del nombre).
out.objects = {};
out.objectNames = {};
for (const [k, name] of Object.entries(source.objects || {})) { out.objects[k] = clip(`o-${k}`); out.objectNames[k] = name; }
// Los nombres con la voz de los otros personajes que los dicen (Tuerca: o-tuerca-<mueble>) y, sin artículo, con la de
// quien los dice así ({nom}: Nabla, ob-nabla-<mueble>).
out.objectsBy = { centinela: out.objects };
const templates = source.objectTemplates || [];
for (const who of new Set(templates.filter(t => t.text.includes('{obj}')).map(t => t.who).filter(w => w && w !== 'centinela'))) {
  out.objectsBy[who] = Object.fromEntries(Object.keys(source.objects || {}).map(k => [k, clip(`o-${who}-${k}`)]));
}
const info = source.objectInfo;
if (info) {
  out.objectBareNames = info.bare;
  out.objectsBare = {};
  for (const who of new Set(templates.filter(t => t.text.includes('{nom}')).map(t => t.who || 'centinela'))) {
    out.objectsBare[who] = Object.fromEntries(Object.keys(info.bare).map(k => [k, clip(`ob-${who}-${k}`)]));
  }
  // Para qué sirve cada mueble y la frase del color (masculino y femenino), con la voz de cada uno.
  out.objectInfo = {
    uses: Object.fromEntries(Object.entries(info.uses).map(([k, by]) => [k, Object.fromEntries(Object.entries(by)
      .map(([who, text]) => [who, { text, clip: clip(`u-${who}-${k}`) }]))])),
    colors: info.colors,
    colorLines: Object.fromEntries(Object.entries(info.colorLines).map(([who, text]) => [who, info.colors.map((c, k) => {
      const m = { text: text.replace('{c}', c.m), clip: clip(`c-${who}-${k}-m`) };
      return { m, f: c.f !== c.m && who !== 'nabla' ? { text: text.replace('{c}', c.f), clip: clip(`c-${who}-${k}-f`) } : m };
    })])),
  };
}
// Escenas entre los personajes: cada renglón con quién lo dice, qué hace (act), si se puede saltear (opt: sólo si está
// quien habla; need: quiénes más tienen que estar) y su grabación.
out.castScenes = {};
for (const [kind, scenes] of Object.entries(source.castScenes || {})) {
  out.castScenes[kind] = scenes.map((lines, j) => lines.map((l, k) => ({ who: l.who, text: l.text, ...(l.act ? { act: l.act } : {}),
    ...(l.opt ? { opt: true } : {}), ...(l.need ? { need: l.need } : {}), ...(l.style ? { style: l.style } : {}),
    clip: clip(`e-${kind}-${j}-${k}`) })));
}
out.objectTemplates = templates.map(t => {
  const [before, after = ''] = t.text.split(/\{obj\}|\{nom\}/);
  const entry = { id: t.id, kind: t.kind, text: t.text, ...(t.who ? { who: t.who } : {}), ...(t.text.includes('{nom}') ? { bare: true } : {}) };
  if (before.trim()) entry.a = clip(`ot-${t.id}-a`);
  if (after.replace(/^[?!., ]+/, '').replace(/[ .]/g, '')) entry.b = clip(`ot-${t.id}-b`);
  phrases++;
  return entry;
});
for (let n = 0; n <= 99; n++) out.numbers.push(clip(`n-${n}`));
for (const n of Object.keys(source.numberWords.fem)) out.numbersFem[n] = clip(`nf-${n}`);
for (const n of Object.keys(source.numberWords.masc)) out.numbersMasc[n] = clip(`nm-${n}`);

// Las grabaciones: el tratamiento de radio y Opus.
const list = [...names];
const samples = new Map(), kept = new Map();
const probe = new Set(list.filter((_, k) => k % Math.max(1, Math.floor(list.length / 24)) === 0));
const t0 = Date.now();
const encoded = await encodeOpus(list, name => {
  const { rate, x } = readWav(resolve(dir, `${name}.wav`));
  const y = cleanVoice(x, rate);
  samples.set(name, y.length);
  if (probe.has(name)) kept.set(name, y);
  return y;
}, { onProgress: (n, total) => process.stdout.write(`\r  Opus: ${n} de ${total} grabaciones`) });
process.stdout.write('\n');
let seconds = 0;
for (const name of list) {
  clips[name] = { samples: samples.get(name), data: Buffer.from(encoded.clips.get(name)).toString('base64') };
  seconds += samples.get(name) / RATE;
}
out.encoder = encoded.encoder;
// Lo que el codificador corre la voz, medido en algunas: lo que mejor alinea lo decodificado con lo que entró.
await opusReady;
const lags = new Map();
for (const [name, y] of kept) {
  const z = decodeOpus(encoded.clips.get(name), y.length + 2 * OPUS_SKIP + 400, 0);
  let best = 0, top = -Infinity;
  for (let lag = 0; lag <= 2 * OPUS_SKIP + 400; lag++) {
    let v = 0;
    for (let i = 0; i < y.length; i++) v += y[i] * z[i + lag];
    if (v > top) { top = v; best = lag; }
  }
  lags.set(best, (lags.get(best) || 0) + 1);
}
out.skip = [...lags].sort((p, q) => q[1] - p[1])[0][0];
if (out.skip !== OPUS_SKIP) console.warn(`  ojo: el codificador corre la voz ${out.skip} muestras (src/audio/opus.js supone ${OPUS_SKIP})`);
console.log(`  ${encoded.encoder}: ${encoded.packets} paquetes en ${((Date.now() - t0) / 1000).toFixed(0)} s; corre la voz ${out.skip} muestras (${JSON.stringify(Object.fromEntries(lags))})`);
const json = JSON.stringify(out);
writeFileSync(resolve(ROOT, 'src/data/android-voice.json'), json);
const { splitVoice } = await import('../voice-parts.mjs');
splitVoice();                                   // las partes para el repositorio (tools/voice-parts.mjs)
console.log(`${phrases} frases (${Object.keys(out.categories).length} categorías y ${out.templates.length} plantillas), ` +
  `${Object.values(out.dialogues).flat().length} escenas (${sceneLines} frases), números 0-99; ` +
  `${seconds.toFixed(0)} s de voz, ${(json.length / 1e6).toFixed(1)} MB -> src/data/android-voice.json`);
