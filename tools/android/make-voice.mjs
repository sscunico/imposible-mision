// Convierte las voces de los personajes (WAV de tools/android/tts-android.ps1) en voces claras, más allá de lo que daba
// el C64: 16 kHz (toda la voz, hasta 8 kHz: las "s", las "f" y las "t", que a 8 kHz se perdían) y ADPCM de 4 bits
// (src/audio/adpcm.js, con el codificador que mira dos muestras adelante: el mismo tamaño por muestra que los 16 niveles
// del SID, con 25 dB menos de ruido). Antes de codificarlas, un tratamiento de radio para que se entiendan (en
// tools/lib/voice-clean.mjs, el mismo que la voz de Elvin en castellano):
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
import { encodeAdpcm } from '../../src/audio/adpcm.js';
import { RATE, readWav, cleanVoice } from '../lib/voice-clean.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const dir = resolve(ROOT, process.argv[2] || 'reverse-engineering/dumps/android-voice');
const source = JSON.parse(readFileSync(resolve(ROOT, 'tools/android/lines.json'), 'utf8'));

const clips = {};
let seconds = 0;
function clip(name) {
  const { rate, x } = readWav(resolve(dir, `${name}.wav`));
  const y = cleanVoice(x, rate);
  const { data, index } = encodeAdpcm(y, { lookahead: 2 });
  clips[name] = { samples: y.length, i: index, data: Buffer.from(data).toString('base64') };
  seconds += y.length / RATE;
  return name;
}

const out = { rate: RATE, bits: 4, codec: 'adpcm',
  note: 'Voces de los personajes (modificación): ADPCM IMA de 4 bits a 16 kHz (src/audio/adpcm.js), dos muestras por byte (la primera en los 4 bits de abajo); i: el paso con que arranca cada grabación.',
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
const json = JSON.stringify(out);
writeFileSync(resolve(ROOT, 'src/data/android-voice.json'), json);
const { splitVoice } = await import('../voice-parts.mjs');
splitVoice();                                   // las partes para el repositorio (tools/voice-parts.mjs)
console.log(`${phrases} frases (${Object.keys(out.categories).length} categorías y ${out.templates.length} plantillas), ` +
  `${Object.values(out.dialogues).flat().length} escenas (${sceneLines} frases), números 0-99; ` +
  `${seconds.toFixed(0)} s de voz, ${(json.length / 1e6).toFixed(1)} MB -> src/data/android-voice.json`);
