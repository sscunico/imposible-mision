// Compila la versión web: empaqueta src/main.js (con la imagen de arranque y la voz en castellano, que son JSON)
// en build/app.js como script clásico (IIFE), para que index.html funcione abriéndolo directo desde el disco,
// sin servidor. También copia jQuery y Bootstrap (versiones fijas de package.json) a vendor/.
// Verifica que la imagen de arranque corresponda al D64 original (SHA-256).
// Uso: npm run build

import { build, version as esbuildVersion } from 'esbuild';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { ensureVoice } from './voice-parts.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const r = p => resolve(root, p);
const sha = b => createHash('sha256').update(b).digest('hex');
const pkg = JSON.parse(readFileSync(r('package.json'), 'utf8'));
const d64Sha = sha(readFileSync(r('original/impossible-mission.d64')));
const EXPECTED_D64_SHA = '1dba6a468e1567a588e17a2cbb9085230fd579351369c0ad3e590bc5156719c6';
if (d64Sha !== EXPECTED_D64_SHA) throw new Error('original/impossible-mission.d64 no es el disco original');
const image = JSON.parse(readFileSync(r('src/data/entry-image.json'), 'utf8'));
if (image.d64Sha256 !== d64Sha) throw new Error('src/data/entry-image.json no se generó desde este D64 (node tools/entry.mjs)');
if (sha(Buffer.from(image.ram, 'base64')) !== image.ramSha256) throw new Error('la RAM de la imagen de arranque no coincide con su hash');

// La voz de los personajes: en el repositorio va en partes (tools/voice-parts.mjs); si falta el JSON, se arma.
if (ensureVoice()) console.log('voz armada desde src/data/android-voice/');

mkdirSync(r('build'), { recursive: true });
const result = await build({
  entryPoints: [r('src/main.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: r('build/app.js'),
  legalComments: 'none',
  charset: 'utf8',
  metafile: true,
  banner: { js: `// Impossible Mission (C64) — build/app.js generado por tools/build-web.mjs. No editar: los fuentes están en src/.\n// Imagen de arranque derivada del D64 original (SHA-256 ${d64Sha}); RAM ${image.ramSha256}\n` +
    '// Incluye simplex-noise 4.0.3 (MIT, Copyright (c) 2018 Jonas Wagner), ZzFX 1.4.0 (MIT, Copyright (c) 2019 Frank Force) y,\n' +
    `// para las voces, opus-decoder ${pkg.dependencies['opus-decoder']} (MIT, Copyright 2021-2026 Ethan Halsall; con @eshaz/web-worker, Apache-2.0) con libopus en\n` +
    '// WebAssembly (BSD de 3 cláusulas, Xiph.Org y otros):\n' +
    '// los textos de las licencias están en LICENCIAS-TERCEROS.md.' },
  logLevel: 'warning',
});

// build/loader.js: lo primero que corre en index.html (tamaño de la pantalla y rayas de carga, src/loader.js).
await build({
  entryPoints: [r('src/loader.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: r('build/loader.js'),
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: '// Impossible Mission (C64) — build/loader.js generado por tools/build-web.mjs desde src/loader.js. No editar.' },
  logLevel: 'warning',
});

// build/trafico.js: la página Tráfico del administrador (trafico.html, src/ui/traffic-page.js).
await build({
  entryPoints: [r('src/ui/traffic-page.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: r('build/trafico.js'),
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: '// Impossible Mission (C64) — build/trafico.js generado por tools/build-web.mjs desde src/ui/traffic-page.js. No editar.' },
  logLevel: 'warning',
});

// La prueba de voces generadas en el momento (voces.html): la página (build/voces.js, src/ui/voices-page.js) y el
// worker que habla (build/piper-worker.js, src/voices/piper-worker.js: un módulo, porque onnxruntime-web lo es).
// espeak-ng va aparte, en vendor/espeak-ng/ (tools/voces/espeak-es.mjs), y el motor de onnxruntime se copia abajo.
await build({
  entryPoints: [r('src/ui/voices-page.js')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  outfile: r('build/voces.js'),
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: '// Impossible Mission (C64) — build/voces.js generado por tools/build-web.mjs desde src/ui/voices-page.js. No editar.' },
  logLevel: 'warning',
});
await build({
  entryPoints: [r('src/voices/piper-worker.js')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  outfile: r('build/piper-worker.js'),
  legalComments: 'none',
  charset: 'utf8',
  banner: { js: '// Impossible Mission (C64) — build/piper-worker.js generado por tools/build-web.mjs desde src/voices/piper-worker.js. No editar.\n' +
    `// Incluye onnxruntime-web ${pkg.dependencies['onnxruntime-web']} (MIT, Copyright (c) Microsoft Corporation).` },
  logLevel: 'warning',
});

const vendor = [
  ['node_modules/jquery/dist/jquery.min.js', 'vendor/jquery/jquery.min.js'],
  ['node_modules/bootstrap/dist/css/bootstrap.min.css', 'vendor/bootstrap/bootstrap.min.css'],
  ['node_modules/bootstrap/dist/js/bootstrap.bundle.min.js', 'vendor/bootstrap/bootstrap.bundle.min.js'],
  // El motor de la voz de Piper (14 MB; no va en el repositorio: se copia al compilar).
  ['node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm'],
  // Los textos de licencia que traen las partes de opus-decoder que van en app.js (LICENCIAS-TERCEROS.md).
  ['node_modules/simple-yenc/LICENSE', 'vendor/licencias/simple-yenc-LICENSE.txt'],
  ['node_modules/@eshaz/web-worker/LICENSE', 'vendor/licencias/web-worker-LICENSE.txt'],
];
for (const [from, to] of vendor) {
  mkdirSync(r(to.split('/').slice(0, -1).join('/')), { recursive: true });
  copyFileSync(r(from), r(to));
}

const out = readFileSync(r('build/app.js'));
const loaderOut = readFileSync(r('build/loader.js'));
const traficoOut = readFileSync(r('build/trafico.js'));
const vocesOut = readFileSync(r('build/voces.js'));
const workerOut = readFileSync(r('build/piper-worker.js'));
const info = {
  builtAt: new Date().toISOString(),
  esbuild: esbuildVersion,
  jquery: pkg.dependencies.jquery,
  bootstrap: pkg.dependencies.bootstrap,
  d64Sha256: d64Sha,
  entryRamSha256: image.ramSha256,
  appJsBytes: out.length,
  appJsSha256: sha(out),
  loaderJsBytes: loaderOut.length,
  loaderJsSha256: sha(loaderOut),
  traficoJsBytes: traficoOut.length,
  traficoJsSha256: sha(traficoOut),
  opusDecoder: pkg.dependencies['opus-decoder'],
  onnxruntimeWeb: pkg.dependencies['onnxruntime-web'],
  vocesJsBytes: vocesOut.length,
  vocesJsSha256: sha(vocesOut),
  piperWorkerJsBytes: workerOut.length,
  piperWorkerJsSha256: sha(workerOut),
  inputs: Object.keys(result.metafile.inputs).sort(),
};
writeFileSync(r('build/build-info.json'), JSON.stringify(info, null, 2));
console.log(`build/app.js ${(out.length / 1024).toFixed(1)} KB · ${info.inputs.length} módulos · D64 ${d64Sha.slice(0, 12)}…`);
console.log(`build/loader.js ${(loaderOut.length / 1024).toFixed(1)} KB (tamaño de la pantalla y rayas de carga)`);
console.log(`build/trafico.js ${(traficoOut.length / 1024).toFixed(1)} KB (la página Tráfico)`);
console.log(`build/voces.js ${(vocesOut.length / 1024).toFixed(1)} KB y build/piper-worker.js ${(workerOut.length / 1024).toFixed(1)} KB (la prueba de voces)`);
console.log('Abrí index.html (doble clic) o ejecutá "npm start" y entrá a http://127.0.0.1:8065/');
