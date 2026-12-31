// La prueba de voces generadas en el momento (voces.html; modificación): los personajes dicen sus frases con Piper
// (src/voices/piper-worker.js, en un worker) y los efectos del juego (src/game/android-mood.js: shiftVoice), y para
// comparar, con su grabación de hoy (src/data/voces-actuales.json, de tools/voces/muestra-actual.mjs).
import { MODELS, CAST, EMOTIONS, HF_BASE, ENGINE, modelUrl, piperPlan, gameVoice } from '../voices/cast-voices.js';
import { cleanVoice, RATE } from '../audio/voice-clean.js';
import { shiftVoice } from '../game/android-mood.js';
import { decodeAdpcm } from '../audio/adpcm.js';
import { decodeOpus, opusReady, opusAvailable, opusFailure } from '../audio/opus.js';

const CACHE = 'im-voces-piper-1';         // el mismo de src/voices/piper-worker.js
const RECORDINGS = 'src/data/voces-actuales.json';
const EMO_CLASS = { neutral: 'secondary', enojado: 'danger', triste: 'primary', ansioso: 'warning', contento: 'success' };

const $ = id => document.getElementById(id);
const abs = p => new URL(p, location.href).href;
const fmt = (n, d = 1) => n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
const mb = bytes => (bytes < 1048576 ? `${fmt(bytes / 1024, 0)} KB` : `${fmt(bytes / 1048576, bytes < 10 * 1048576 ? 1 : 0)} MB`);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const k of kids) e.append(k);
  return e;
};

// ---------- el worker ----------
let worker = null, nextId = 1;
const pending = new Map();
function startWorker() {
  worker = new Worker('build/piper-worker.js', { type: 'module' });
  worker.onmessage = e => {
    const m = e.data || {}, p = pending.get(m.id);
    if (!p) return;
    if (m.type === 'progress') { if (p.progress) p.progress(m); return; }
    pending.delete(m.id);
    if (m.type === 'error') p.reject(new Error(m.message)); else p.resolve(m);
  };
  worker.onerror = e => {
    e.preventDefault();
    const err = new Error(`no arrancó el worker de la voz (${e.message || 'el navegador no admite workers de módulos'})`);
    for (const p of pending.values()) p.reject(err);
    pending.clear();
    worker = null;
    setStatus(err.message, 'danger');
  };
}
function call(msg, progress) {
  if (!worker) startWorker();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, progress });
    worker.postMessage({ ...msg, id });
  });
}

// ---------- estado ----------
let engineReady = false, voice = null;   // voice: { model, config }
let busy = 0;
const setStatus = (text, tone = '') => {
  const s = $('status');
  s.textContent = text;
  s.className = 'mb-3' + (tone ? ` text-${tone}` : '');
};
const selectedModel = () => MODELS.find(m => m.key === $('model').value) || MODELS[0];
const tune = () => ({ pitch: Number($('tune-pitch').value), speed: Number($('tune-speed').value) });

// La barra de progreso de lo que se está bajando (varios archivos a la vez).
function progressFor(label) {
  const files = new Map();
  $('progress-box').classList.remove('d-none');
  return m => {
    files.set(m.what, m);
    let loaded = 0, total = 0, cached = true;
    for (const f of files.values()) { loaded += f.loaded; total += f.total || f.loaded; cached &&= !!f.cached; }
    const pct = total ? Math.min(100, Math.round(100 * loaded / total)) : 0;
    $('progress').style.width = `${pct}%`;
    $('progress-box').setAttribute('aria-valuenow', String(pct));
    setStatus(cached ? `${label}: del navegador (ya estaba guardada)…` : `${label}: ${mb(loaded)}${total ? ` de ${mb(total)}` : ''}…`);
  };
}

async function loadVoice() {
  const model = selectedModel();
  ensureAudio();
  $('load').disabled = true;
  try {
    const t0 = performance.now();
    if (!engineReady) {
      const v = s => `?v=${s}`;
      const r = await call({ type: 'init',
        espeak: { js: abs(ENGINE.espeak.dir + 'espeakng.worker.js'), wasm: abs(ENGINE.espeak.dir + 'espeakng.worker.wasm' + v(ENGINE.espeak.version)),
          data: abs(ENGINE.espeak.dir + 'espeakng.worker.data' + v(ENGINE.espeak.version)) },
        ort: abs(ENGINE.ort.file + v(ENGINE.ort.version)), keepPrefix: HF_BASE,
      }, progressFor('Los motores (onnxruntime y espeak-ng)'));
      engineReady = true;
      log({ title: 'Motores listos', detail: `onnxruntime-web ${r.ort || ENGINE.ort.version} y espeak-ng en ${fmt(r.ms / 1000, 2)} s` });
    }
    const r = await call({ type: 'load', url: modelUrl(model), configUrl: modelUrl(model, '.onnx.json') }, progressFor(`La voz ${model.key}`));
    voice = { model, config: r.config };
    const secs = (performance.now() - t0) / 1000;
    setStatus(`Lista: ${model.label}. ${r.cached ? 'Estaba guardada en el navegador' : `Se bajaron ${mb(r.bytes)}`}; cargada en ${fmt(secs)} s.`, 'success');
    log({ title: `Voz ${model.key}`, detail: `${mb(r.bytes)} ${r.cached ? '(del navegador)' : '(bajada)'}; bajar ${fmt(r.ms.download / 1000, 2)} s, preparar ${fmt(r.ms.session / 1000, 2)} s · ${r.config.audio.sample_rate} Hz · ${r.config.num_speakers} hablante(s) · noise ${r.config.inference.noise_scale}, length ${r.config.inference.length_scale}, noise_w ${r.config.inference.noise_w}` });
    $('voice-credit').textContent = `La voz ${model.key}: ${model.license}`;
    refreshBadges();
    setPiperButtons(true);
    showStorage();
  } catch (err) {
    setStatus(`No se pudo cargar la voz: ${err.message}`, 'danger');
  } finally {
    $('load').disabled = false;
    $('progress-box').classList.add('d-none');
  }
}

// ---------- el sonido ----------
let ctx = null, playing = null, last = null;
function ensureAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
}
function stop() {
  if (playing) { try { playing.stop(); } catch { /* ya terminó */ } playing = null; }
}
function play(samples, rate, name) {
  ensureAudio();
  stop();
  const buf = ctx.createBuffer(1, samples.length, rate);
  buf.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.onended = () => { if (playing === src) playing = null; };
  src.start();
  playing = src;
  last = { samples, rate, name };
  $('save').disabled = false;
}
function wavBlob(x, rate) {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true);
  b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), true);
  return new Blob([b], { type: 'audio/wav' });
}
function saveLast() {
  if (!last) return;
  const a = el('a', { href: URL.createObjectURL(wavBlob(last.samples, last.rate)), download: `${last.name}.wav` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- decir ----------
const nameOf = who => (CAST.find(c => c.who === who) || { name: who }).name;
const emoLabel = emo => (EMOTIONS.find(e => e.key === emo) || { label: emo }).label;

async function sayPiper(who, emo, text) {
  if (!voice) { setStatus('Primero cargá una voz.', 'warning'); return; }
  ensureAudio();
  const effects = $('effects').checked, accent = $('accent').value;
  const plan = piperPlan(who, emo, voice.model, voice.config, { tune: tune(), effects });
  busy++;
  setStatus(`${nameOf(who)} (${emoLabel(emo).toLowerCase()}): generando…`);
  try {
    const r = await call({ type: 'speak', text, accent, speaker: plan.speaker, scales: plan.scales });
    const t0 = performance.now();
    let samples = r.samples, rate = r.rate;
    if (plan.after) { samples = shiftVoice(cleanVoice(r.samples, r.rate), RATE, plan.after); rate = RATE; }
    const fx = performance.now() - t0, secs = samples.length / rate;
    play(samples, rate, `${who}-${emo}-piper`);
    setStatus(`${nameOf(who)} (${emoLabel(emo).toLowerCase()}): ${fmt(secs)} s de voz en ${fmt((r.ms.phonemes + r.ms.synth + fx) / 1000, 2)} s.`, 'success');
    const missing = r.sentences.flatMap(s => s.missing);
    log({
      title: `${nameOf(who)} · ${emoLabel(emo)}`, tag: `Piper ${voice.model.key}${plan.speaker != null ? ` (${plan.gender === 'F' ? 'mujer' : 'hombre'})` : ''}`, text,
      phonemes: r.sentences.map(s => s.phonemes).join(' / '),
      detail: [`${fmt(secs)} s de voz`, `fonemas ${fmt(r.ms.phonemes, 0)} ms`, `Piper ${fmt(r.ms.synth, 0)} ms`, `efectos ${fmt(fx, 0)} ms`,
        `${fmt((r.ms.synth + fx) / 1000 / secs, 2)} s por segundo de voz`, `tono ×${fmt(plan.after ? plan.after.pitch : 1, 2)}`,
        `largo ×${fmt(plan.scales.length, 2)}`, `noise ${fmt(plan.scales.noise, 2)} / ${fmt(plan.scales.noiseW, 2)}`,
        effects ? `voz del juego: ${plan.source}` : 'sin efectos'].join(' · '),
      warn: missing.length ? `La voz no tiene estos fonemas (se saltearon): ${[...new Set(missing)].join(' ')}` : '',
    });
  } catch (err) {
    setStatus(`No se pudo generar: ${err.message}`, 'danger');
  } finally {
    busy--;
  }
}

let recordings = null;
const bytesOf = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
function sayRecorded(who, emo, clip, text) {
  const c = recordings && recordings.clips[clip];
  if (!c) { setStatus(`No está la grabación ${clip}.`, 'warning'); return; }
  ensureAudio();
  const t0 = performance.now();
  const bytes = bytesOf(c.data);
  const x = recordings.codec === 'opus' ? decodeOpus(bytes, c.samples, recordings.skip) : decodeAdpcm(bytes, c.samples, c.i || 0);
  const effects = $('effects').checked, { v, source } = gameVoice(who, emo);
  const y = effects ? shiftVoice(x, recordings.rate, v) : x;
  const ms = performance.now() - t0, secs = y.length / recordings.rate;
  play(y, recordings.rate, `${who}-${emo}-grabada`);
  setStatus(`${nameOf(who)} (${emoLabel(emo).toLowerCase()}): la grabación de hoy.`, 'success');
  log({ title: `${nameOf(who)} · ${emoLabel(emo)}`, tag: 'grabada', text,
    detail: [`${fmt(secs)} s de voz`, `${mb(c.data.length * 0.75)} grabados`, `efectos ${fmt(ms, 0)} ms`, effects ? `voz del juego: ${source}` : 'sin efectos'].join(' · ') });
}

// ---------- el registro ----------
function log({ title, tag = '', text = '', phonemes = '', detail = '', warn = '' }) {
  $('log-empty').classList.add('d-none');
  const li = el('li', { className: 'voices-log-item' },
    el('div', {}, el('strong', { textContent: title }), tag ? el('span', { className: 'badge text-bg-dark ms-2', textContent: tag }) : ''),
    text ? el('div', { className: 'text-body', textContent: `“${text}”` }) : '',
    phonemes ? el('div', { className: 'voices-phonemes', textContent: phonemes, title: 'Los fonemas (IPA) que leyó la voz' }) : '',
    detail ? el('div', { className: 'text-secondary', textContent: detail }) : '',
    warn ? el('div', { className: 'text-warning', textContent: warn }) : '');
  const list = $('log');
  list.prepend(li);
  while (list.children.length > 40) list.lastChild.remove();
}

// ---------- lo que se guardó en el navegador ----------
async function showStorage() {
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    $('storage').textContent = est && est.usage != null ? `Guardado en el navegador: ${mb(est.usage)}` : '';
  } catch { $('storage').textContent = ''; }
}
async function forget() {
  try {
    await caches.delete(CACHE);
    setStatus('Listo: se borraron las voces y los motores guardados (la próxima vez se bajan de nuevo).');
  } catch (err) {
    setStatus(`No se pudo borrar: ${err.message}`, 'danger');
  }
  showStorage();
}

// ---------- la página ----------
function refreshBadges() {
  const model = voice ? voice.model : selectedModel();
  for (const c of CAST) {
    const badge = document.querySelector(`[data-badge="${c.who}"]`);
    if (!badge) continue;
    const plan = piperPlan(c.who, 'neutral', model, voice && voice.config, { tune: tune() });
    badge.textContent = `${plan.gender === 'F' ? 'mujer' : 'hombre'} · tono ×${fmt(plan.after.pitch, 2)}`;
  }
}
function setPiperButtons(on) {
  for (const b of document.querySelectorAll('[data-piper]')) b.disabled = !on;
  $('free-say').disabled = !on;
}
function setRecordedButtons(on, why = '') {
  for (const b of document.querySelectorAll('[data-recorded]')) { b.disabled = !on; b.title = why; }
}

function buildCast() {
  const box = $('cast');
  for (const c of CAST) {
    const select = el('select', { className: 'form-select form-select-sm mb-2', ariaLabel: `Frase de ${c.name}` });
    c.lines.forEach(([clip, text], k) => select.append(el('option', { value: String(k), textContent: text })));
    const line = () => c.lines[Number(select.value)];
    const piperRow = el('div', { className: 'd-flex flex-wrap gap-1 mb-2', role: 'group', ariaLabel: `${c.name} con Piper` });
    const recRow = el('div', { className: 'd-flex flex-wrap gap-1 align-items-center', role: 'group', ariaLabel: `${c.name} con la grabación de hoy` },
      el('span', { className: 'text-secondary me-1', textContent: 'Grabada:' }));
    for (const e of EMOTIONS) {
      const b = el('button', { type: 'button', className: `btn btn-sm btn-${EMO_CLASS[e.key]}`, textContent: e.label, disabled: true });
      b.dataset.piper = '';
      b.addEventListener('click', () => sayPiper(c.who, e.key, line()[1]));
      piperRow.append(b);
      const r = el('button', { type: 'button', className: `btn btn-sm btn-outline-${EMO_CLASS[e.key]} py-0`, textContent: e.label, disabled: true });
      r.dataset.recorded = '';
      r.addEventListener('click', () => sayRecorded(c.who, e.key, line()[0], line()[1]));
      recRow.append(r);
    }
    const badge = el('span', { className: 'badge text-bg-dark' });
    badge.dataset.badge = c.who;
    box.append(el('div', { className: 'col' }, el('div', { className: 'card panel h-100' },
      el('div', { className: 'card-header d-flex justify-content-between align-items-center gap-2' },
        el('span', {}, c.name, el('span', { className: 'text-secondary fw-normal small', textContent: ` · ${c.what}` })), badge),
      el('div', { className: 'card-body small' }, select, piperRow, recRow))));
  }
  for (const c of CAST) $('free-who').append(el('option', { value: c.who, textContent: c.name }));
  for (const e of EMOTIONS) $('free-emo').append(el('option', { value: e.key, textContent: e.label }));
}

function showWeights() {
  const model = selectedModel();
  const engines = ENGINE.ort.bytes + ENGINE.espeak.bytes;
  const rows = [];
  if (recordings && recordings.total) rows.push([`Hoy: ${recordings.total.clips.toLocaleString('es-AR')} frases grabadas${recordings.codec === 'opus' ? ' en Opus' : ''} (dentro del juego)`, mb(recordings.total.bytes)]);
  rows.push([`Con Piper: la voz ${model.key}`, mb(model.bytes)], ['onnxruntime-web (el motor de la voz)', mb(ENGINE.ort.bytes)],
    ['espeak-ng (los fonemas, sólo castellano)', mb(ENGINE.espeak.bytes)], ['Con Piper, en total', mb(model.bytes + engines)]);
  $('weights').replaceChildren(...rows.map(([a, b], k) => el('tr', { className: k === rows.length - 1 ? 'fw-semibold' : '' },
    el('td', { textContent: a }), el('td', { className: 'text-end text-nowrap', textContent: b }))));
}

function showModel() {
  const m = selectedModel();
  $('model-license').textContent = `${mb(m.bytes)} · ${m.license}`;
  if (!voice) refreshBadges();
  showWeights();
}

// Abierta desde el disco (doble clic, file://): el navegador no deja que la página arranque el worker que habla, ni que
// baje la voz o la guarde. Hay que abrirla desde el sitio o con el servidor (npm start), como la página Tráfico.
const SERVER_URL = 'http://localhost:8065/voces.html';
function needServer() {
  const box = $('need-server');
  box.replaceChildren(
    el('strong', { textContent: 'Esta prueba hay que abrirla desde el servidor. ' }),
    'Abierta desde el disco (con doble clic), el navegador no la deja generar las voces ni guardarlas. Ejecutá ',
    el('code', { textContent: 'npm start' }), ' y entrá a ',
    el('a', { href: SERVER_URL, className: 'alert-link', textContent: SERVER_URL }), ' (o abrila desde el sitio).');
  box.classList.remove('d-none');
  setStatus('Abrí la página desde el servidor (npm start) para cargar una voz.', 'warning');
  for (const id of ['load', 'forget']) $(id).disabled = true;
  setRecordedButtons(false, 'Abrí la página desde el servidor (npm start).');
}

async function loadRecordings() {
  try {
    const res = await fetch(RECORDINGS);
    if (!res.ok) throw new Error(`${res.status}`);
    recordings = await res.json();
    if (recordings.codec === 'opus') {
      await opusReady;
      if (!opusAvailable()) throw new Error(`no se pudo preparar el decodificador de Opus (${opusFailure() && opusFailure().message})`);
    }
    setRecordedButtons(true);
  } catch (err) {
    setRecordedButtons(false, /^\d+$/.test(err.message) || err instanceof SyntaxError
      ? `Falta ${RECORDINGS} (se arma con: node tools/voces/muestra-actual.mjs)` : err.message);
  }
  showWeights();
}

function main() {
  for (const m of MODELS) $('model').append(el('option', { value: m.key, textContent: `${m.label} · ${mb(m.bytes)}` }));
  buildCast();
  showModel();
  $('model').addEventListener('change', () => {
    showModel();
    if (voice && voice.model.key !== selectedModel().key) setStatus('Elegiste otra voz: cargala para usarla.');
  });
  $('load').addEventListener('click', loadVoice);
  $('forget').addEventListener('click', forget);
  $('stop').addEventListener('click', stop);
  $('save').addEventListener('click', saveLast);
  for (const id of ['tune-pitch', 'tune-speed']) {
    $(id).addEventListener('input', () => { $(`${id}-value`).textContent = `×${fmt(Number($(id).value), 2)}`; refreshBadges(); });
  }
  $('free-say').addEventListener('click', () => {
    const text = $('free-text').value.trim();
    if (text) sayPiper($('free-who').value, $('free-emo').value, text);
  });
  if (!/^https?:$/.test(location.protocol)) { needServer(); return; }
  if (!('caches' in self)) setStatus('Este navegador no guarda las voces (hace falta https o localhost): se bajan cada vez.', 'warning');
  loadRecordings();
  showStorage();
}

main();
