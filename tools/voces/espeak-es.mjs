// espeak-ng sólo con el castellano, para la voz generada en el momento con Piper (prueba: voces.html,
// src/voices/piper-worker.js). Piper no lee letras sino fonemas, y los fonemas los saca espeak-ng: el que usa la demo
// web de Piper, compilado a WebAssembly (https://huggingface.co/spaces/rhasspy/piper-demo, revisión
// 0c6d0de2937e9e5c12b269562c73bfaa99520886: js/espeakng.worker.js, js/espeakng.worker.wasm y espeakng.worker.data).
// Su paquete de datos trae los 462 archivos de todos los idiomas (24 MB); el castellano usa siete (0,7 MB): las tablas de
// fonemas (phontab, phonindex, phondata), la entonación (intonations), el diccionario (es_dict) y las voces es (España)
// y es-419 (América). Esta herramienta deja en vendor/espeak-ng/ el mismo programa con un paquete que trae sólo esos.
// Y un cambio más en el programa: la demo lo usa en la página, pero acá corre dentro de un worker (para no trabar la
// página mientras habla), y adentro de un worker el programa de la demo se adueña de los mensajes (pone su propio
// onmessage y avisa "ready"). Ese pedazo queda apagado: así funciona igual que en la página de la demo.
//
// Uso: node tools/voces/espeak-es.mjs <carpeta con los tres archivos de la demo>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const OUT = resolve(ROOT, 'vendor/espeak-ng');
export const DATA_DIR = '/usr/share/espeak-ng-data/';
export const KEEP = ['phontab', 'phonindex', 'phondata', 'intonations', 'es_dict', 'lang/roa/es', 'lang/roa/es-419'];
// Los originales (SHA-256), para saber de dónde salió lo que queda en vendor/.
export const SOURCE = {
  'espeakng.worker.js': '141236dc04b79b13a417ffd10c25a9b25f93dd7cc978448dad58b9b95d2ac210',
  'espeakng.worker.wasm': 'eb0ea920003d62ed0a97f6d51a0903ff0cb6553d8d5e02eb5dce4c26e055f33f',
  'espeakng.worker.data': '07263c3a96e26dcea39e0d7e5001d2121f0f4fccbb8110c2ad9285e527d77e97',
};
const sha = b => createHash('sha256').update(b).digest('hex');

// La lista de archivos del paquete, como la escribe el empaquetador de Emscripten dentro del .js:
// loadPackage({files:[{filename:"/usr/share/espeak-ng-data/es_dict",start:...,end:...},...],remote_package_size:N}).
const MANIFEST = /loadPackage\(\{files:\[(.*?)\],remote_package_size:(\d+)\}\)/s;
const ENTRY = /\{filename:"([^"]+)",start:(\d+),end:(\d+)\}/g;
export function manifestOf(js) {
  const m = MANIFEST.exec(js);
  if (!m) throw new Error('espeakng.worker.js: no encuentro la lista de archivos del paquete (loadPackage)');
  return { files: [...m[1].matchAll(ENTRY)].map(e => ({ filename: e[1], start: Number(e[2]), end: Number(e[3]) })), size: Number(m[2]) };
}

// El programa y el paquete con sólo los archivos de `keep` (rutas dentro de DATA_DIR).
export function trimPackage(js, data, keep = KEEP) {
  const { files, size } = manifestOf(js);
  if (size !== data.length) throw new Error(`el paquete mide ${data.length} bytes y la lista dice ${size}`);
  const parts = [], kept = [];
  let at = 0;
  for (const name of keep) {
    const f = files.find(x => x.filename === DATA_DIR + name);
    if (!f) throw new Error(`falta ${name} en el paquete de espeak-ng`);
    const bytes = data.subarray(f.start, f.end);
    parts.push(bytes);
    kept.push({ filename: f.filename, start: at, end: at + bytes.length });
    at += bytes.length;
  }
  const list = kept.map(f => `{filename:"${f.filename}",start:${f.start},end:${f.end}}`).join(',');
  const outJs = quietWorker(js.replace(MANIFEST, () => `loadPackage({files:[${list}],remote_package_size:${at}})`));
  return { js: outJs, data: Buffer.concat(parts), kept, dropped: files.length - kept.length };
}

// Sin el pedazo que, dentro de un worker, toma los mensajes (ver arriba).
export const WORKER_HOOK = 'if(typeof WorkerGlobalScope!=="undefined"){var worker;';
export function quietWorker(js) {
  const n = js.split(WORKER_HOOK).length - 1;
  if (n !== 1) throw new Error(`espeakng.worker.js: esperaba una vez el pedazo del worker y está ${n}`);
  return js.replace(WORKER_HOOK, 'if(false){var worker;');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const src = process.argv[2];
  if (!src) { console.error('Uso: node tools/voces/espeak-es.mjs <carpeta con espeakng.worker.js, .wasm y .data>'); process.exit(1); }
  const read = n => readFileSync(resolve(src, n));
  for (const [n, h] of Object.entries(SOURCE)) if (sha(read(n)) !== h) throw new Error(`${n} no es el de la demo de Piper (SHA-256 distinto)`);
  const out = trimPackage(read('espeakng.worker.js').toString('utf8'), read('espeakng.worker.data'));
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, 'espeakng.worker.js'), out.js);
  writeFileSync(resolve(OUT, 'espeakng.worker.data'), out.data);
  copyFileSync(resolve(src, 'espeakng.worker.wasm'), resolve(OUT, 'espeakng.worker.wasm'));
  console.log(`vendor/espeak-ng/: ${out.kept.length} archivos de datos (${(out.data.length / 1024).toFixed(0)} KB; quedaron afuera ${out.dropped})`);
  for (const n of ['espeakng.worker.js', 'espeakng.worker.wasm', 'espeakng.worker.data']) console.log(`  ${n} ${sha(readFileSync(resolve(OUT, n)))}`);
}
