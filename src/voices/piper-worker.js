// La voz generada en el momento (prueba: voces.html), en un worker para no trabar la página mientras habla:
// espeak-ng saca los fonemas (vendor/espeak-ng/, que se carga aparte: es GPL) y onnxruntime-web hace hablar a la voz de
// Piper (un .onnx de 20 a 110 MB). Los archivos grandes quedan guardados en el navegador (Cache Storage): la segunda vez
// no se bajan.
//
// Mensajes de la página (cada uno con su id; la respuesta lleva el mismo):
//   { type: 'init', espeak: { js, wasm, data }, ort, keepPrefix } → { type: 'ready', ms }
//   { type: 'load', url, configUrl }                         → { type: 'progress', what, loaded, total, cached } ...,
//                                                              { type: 'loaded', config, cached, bytes, ms }
//   { type: 'speak', text, accent, speaker, scales, pause }  → { type: 'audio', samples, rate, sentences, ms }
//   cualquier error                                          → { type: 'error', message }
// Se atienden de a uno, en orden.
import * as ort from 'onnxruntime-web/wasm';
import { espeakReader, phonemize, phonemeIds, espeakVoiceFor } from './piper-text.js';

export const CACHE = 'im-voces-piper-1';
const post = (msg, transfer = []) => self.postMessage(msg, transfer);

// Un archivo: del caché del navegador o bajado (avisando cuánto va).
async function fetchBytes(url, id, what) {
  let cache = null;
  try { cache = await caches.open(CACHE); } catch { /* sin Cache Storage: se baja cada vez */ }
  const hit = cache && await cache.match(url);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    post({ type: 'progress', id, what, loaded: bytes.length, total: bytes.length, cached: true });
    return { bytes, cached: true };
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${what}: ${res.status} ${res.statusText} (${url})`);
  const total = Number(res.headers.get('content-length')) || 0, reader = res.body.getReader(), parts = [];
  let loaded = 0, last = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    if (performance.now() - last > 120) { post({ type: 'progress', id, what, loaded, total }); last = performance.now(); }
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const p of parts) { bytes.set(p, at); at += p.length; }
  post({ type: 'progress', id, what, loaded, total: loaded });
  if (cache) { try { await cache.put(url, new Response(bytes)); } catch { /* sin lugar: se baja otra vez la próxima */ } }
  return { bytes, cached: false };
}

// espeak-ng: un programa por voz (es, es-419). Cambiarle la voz pierde un poco de memoria cada vez (1,3 KB) y la suya
// no crece: después de unos 12.000 cambios se cae. Con uno por voz nunca la cambia.
let espeak = null;
const readers = new Map();
async function readerFor(voice) {
  if (!readers.has(voice)) {
    readers.set(voice, (async () => {
      const mod = await espeak.factory({
        wasmBinary: espeak.wasm,
        getPreloadedPackage: () => espeak.data.slice().buffer,
        locateFile: f => f,
        print: () => {}, printErr: () => {},
      });
      mod._espeak_Initialize(2, 0, 0, 0);       // AUDIO_OUTPUT_SYNCHRONOUS: sólo fonemas, sin sonido
      return espeakReader(mod);
    })());
  }
  return readers.get(voice);
}

// Fuera del caché los motores de otras versiones (las voces, de una revisión fija, quedan: keepPrefix).
async function prune(keep, keepPrefix) {
  try {
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) if (!keep.includes(req.url) && !(keepPrefix && req.url.startsWith(keepPrefix))) await cache.delete(req);
  } catch { /* sin Cache Storage */ }
}

async function init({ id, espeak: files, ort: ortWasm, keepPrefix }) {
  const t0 = performance.now();
  await prune([files.wasm, files.data, ortWasm], keepPrefix);
  const [{ default: factory }, wasm, data, engine] = await Promise.all([
    import(files.js),
    fetchBytes(files.wasm, id, 'espeak-ng'),
    fetchBytes(files.data, id, 'espeak-ng (datos)'),
    fetchBytes(ortWasm, id, 'onnxruntime'),
  ]);
  espeak = { factory, wasm: wasm.bytes, data: data.bytes };
  ort.env.wasm.wasmBinary = engine.bytes;
  ort.env.wasm.numThreads = 1;                  // sin hilos: no hace falta aislar la página (COOP/COEP)
  await readerFor('es-419');
  post({ type: 'ready', id, ms: performance.now() - t0, ort: ort.env.versions && ort.env.versions.web });
}

let session = null, config = null;
async function load({ id, url, configUrl }) {
  const t0 = performance.now();
  const cfg = await fetchBytes(configUrl, id, 'config');
  const next = JSON.parse(new TextDecoder().decode(cfg.bytes));
  const model = await fetchBytes(url, id, 'voz');
  const t1 = performance.now();
  if (session) { await session.release(); session = null; config = null; }
  session = await ort.InferenceSession.create(model.bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  config = next;
  const { audio, num_speakers, speaker_id_map, inference, espeak: ev, piper_version } = config;
  post({ type: 'loaded', id, cached: model.cached, bytes: model.bytes.length, inputs: session.inputNames,
    config: { audio, num_speakers, speaker_id_map, inference, espeak: ev, piper_version },
    ms: { download: t1 - t0, session: performance.now() - t1 } });
}

const int64 = values => BigInt64Array.from(values, v => BigInt(v));
async function speak({ id, text, accent, speaker, scales, pause = 0.2 }) {
  if (!session) throw new Error('Primero hay que cargar una voz.');
  const t0 = performance.now();
  const read = await readerFor(espeakVoiceFor(accent, config));
  const sentences = phonemize(read, text, { accent, config });
  const t1 = performance.now();
  const rate = config.audio.sample_rate, chunks = [], info = [];
  for (const s of sentences) {
    const { ids, missing } = phonemeIds(s, config.phoneme_id_map);
    const feeds = {
      input: new ort.Tensor('int64', int64(ids), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', int64([ids.length]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([scales.noise, scales.length, scales.noiseW]), [3]),
    };
    if (session.inputNames.includes('sid')) feeds.sid = new ort.Tensor('int64', int64([speaker ?? config.default_speaker_id ?? 0]), [1]);
    const out = await session.run(feeds);
    chunks.push(out[session.outputNames[0]].data);
    info.push({ phonemes: s.join(''), ids: ids.length, missing });
  }
  const t2 = performance.now();
  // Las oraciones una tras otra, con un silencio entre ellas (como sentence_silence de Piper), y entre -1 y 1.
  const gap = Math.round(pause * rate);
  const total = chunks.reduce((n, c) => n + c.length, 0) + gap * Math.max(0, chunks.length - 1);
  const samples = new Float32Array(total);
  let at = 0;
  chunks.forEach((c, k) => {
    if (k) at += gap;
    for (let i = 0; i < c.length; i++) samples[at + i] = Math.max(-1, Math.min(1, c[i]));
    at += c.length;
  });
  post({ type: 'audio', id, samples, rate, sentences: info, ms: { phonemes: t1 - t0, synth: t2 - t1 } }, [samples.buffer]);
}

const HANDLERS = { init, load, speak };
let queue = Promise.resolve();
self.onmessage = e => {
  const msg = e.data || {};
  queue = queue.then(async () => {
    try {
      const run = HANDLERS[msg.type];
      if (!run) throw new Error(`mensaje desconocido: ${msg.type}`);
      await run(msg);
    } catch (err) {
      post({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
    }
  });
};
