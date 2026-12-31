// Las grabaciones de hoy de las frases de muestra de la prueba de voces (voces.html, src/voices/cast-voices.js: CAST),
// para escucharlas al lado de las generadas en el momento: src/data/voces-actuales.json (unos 120 KB). Las saca de
// src/data/android-voice.json (que arma npm run build) y controla que el texto de cada una sea el de la muestra.
// También anota cuánto pesan hoy todas las voces grabadas, para la comparación de la página.
// No corre en npm run build (leer las voces lleva varios segundos): hay que correrla al cambiar las frases de muestra.
//
// Uso: node tools/voces/muestra-actual.mjs
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { CAST } from '../../src/voices/cast-voices.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const SOURCE = resolve(ROOT, 'src/data/android-voice.json');
export const OUT = resolve(ROOT, 'src/data/voces-actuales.json');

// Las frases (con su grabación) de las categorías y de las escenas: { texto de cada nombre de grabación }.
export function textsByClip(V) {
  const out = new Map();
  (function walk(x) {
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    if (typeof x.clip === 'string' && typeof x.text === 'string') out.set(x.clip, x.text);
    for (const v of Object.values(x)) if (v && typeof v === 'object') walk(v);
  })({ categories: V.categories, castScenes: V.castScenes, dialogues: V.dialogues });
  return out;
}

export function sample(V, cast = CAST) {
  const texts = textsByClip(V), clips = {}, problems = [];
  for (const c of cast) {
    for (const [clip, text] of c.lines) {
      const rec = V.clips[clip];
      if (!rec) { problems.push(`${clip}: no está grabada`); continue; }
      if (texts.get(clip) !== text) { problems.push(`${clip}: la grabación dice "${texts.get(clip)}" y la muestra "${text}"`); continue; }
      clips[clip] = { who: c.who, text, samples: rec.samples, ...(V.codec === 'adpcm' ? { i: rec.i || 0 } : {}), data: rec.data };
    }
  }
  return { clips, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const V = JSON.parse(readFileSync(SOURCE, 'utf8'));
  const { clips, problems } = sample(V);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  const out = {
    note: 'Generado por tools/voces/muestra-actual.mjs: las grabaciones de hoy de las frases de muestra de voces.html.',
    rate: V.rate, codec: V.codec, ...(V.codec === 'opus' ? { skip: V.skip } : {}),
    total: { clips: Object.keys(V.clips).length, bytes: statSync(SOURCE).size },
    clips,
  };
  writeFileSync(OUT, JSON.stringify(out));
  console.log(`${Object.keys(clips).length} grabaciones -> src/data/voces-actuales.json (${(statSync(OUT).size / 1024).toFixed(0)} KB); hoy: ${out.total.clips} grabaciones, ${(out.total.bytes / 1048576).toFixed(0)} MB`);
}
