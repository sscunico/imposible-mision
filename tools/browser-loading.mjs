// La pantalla al abrir la página, en Chrome sin ventana:
//  - el canvas tiene su tamaño final desde el primer cuadro (un ResizeObserver puesto antes de que corra la página
//    anota cada tamaño que tuvo);
//  - durante la carga no hay otra cosa que rayas (cada fila del canvas de un solo color), con una captura por etapa;
//  - el juego NO arranca solo: en el medio de la pantalla está el botón de "play" (▶) y empieza al apretarlo;
//  - Enter lo arranca también (aun en medio de las rayas); con ?autostart arranca enseguida (las pruebas).
// Uso: node tools/browser-loading.mjs <carpeta_salida> [url=file:///.../index.html]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [outDir, baseArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const BASE = baseArg || pathToFileURL(resolve(ROOT, 'index.html')).href;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const CDP = 9337;

const profile = mkdtempSync(join(tmpdir(), 'im-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${CDP}`, '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 50 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${CDP}/json`)).json(); } catch { await delay(200); }
}
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') logs.push('error: ' + msg.params.args.map(a => a.value ?? a.description).join(' '));
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPCIÓN: ' + msg.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(outDir, name), Buffer.from(r.result.data, 'base64'));
};
const waitFor = async (expr, ms = 15000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await evaluate(expr)) return true; await delay(25); }
  return false;
};

await send('Runtime.enable');
await send('Page.enable');
// Antes de que corra cualquier cosa de la página: anota cada tamaño del canvas (y si se veía) en cada cuadro en que cambió.
await send('Page.addScriptToEvaluateOnNewDocument', { source: `
  window.__sizes = [];
  new MutationObserver((_, mo) => {
    const c = document.getElementById('screen');
    if (!c) return;
    mo.disconnect();
    new ResizeObserver(es => { for (const e of es) {
      const wrap = document.getElementById('screen-wrap');
      window.__sizes.push({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height),
        visible: !!wrap && getComputedStyle(wrap).visibility !== 'hidden', t: Math.round(performance.now()) });
    } }).observe(c);
  }).observe(document, { childList: true, subtree: true });` });

const intro = 'window.impossibleMissionBoot && window.impossibleMissionBoot.intro';
const app = 'window.impossibleMission';
const started = `!!(${app} && ${app}.machine && ${app}.machine.framesDone > 25)`;
// ¿En el canvas hay sólo rayas (cada fila de un solo color)?
const stripesOnly = `(() => {
  const c = document.querySelector('#screen'), d = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer);
  let bad = 0;
  for (let y = 0; y < c.height; y++) for (let x = 1; x < c.width; x++) if (d[y * c.width + x] !== d[y * c.width]) { bad++; break; }
  return { bad, colors: new Set(d).size };
})()`;
let problems = 0;

for (const [name, w, h, dpr, mobile] of [['escritorio', 1400, 950, 1, false], ['celular', 390, 844, 3, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile });
  await send('Page.navigate', { url: BASE });
  const seen = [];
  for (const [stage, phase] of [['1-piloto', 'piloto'], ['2-datos', 'datos']]) {
    if (!await waitFor(`!!(${intro}) && ${intro}.phase === '${phase}'`)) { problems++; seen.push(`${stage}: NO LLEGÓ`); continue; }
    if (phase === 'datos') await delay(150);
    const rows = await evaluate(stripesOnly);
    if (rows.bad) problems++;
    await shot(`carga-${name}-${stage}.png`);
    seen.push(`${stage} (${rows.bad ? `${rows.bad} FILAS CON OTRA COSA` : 'sólo rayas'}, ${rows.colors} colores)`);
  }
  // No arranca solo: pasado el segundo de rayas sigue esperando, con el botón de "play" en el medio de la pantalla.
  await delay(2500);
  const m = await evaluate(`(() => {
    const c = document.querySelector('#screen').getBoundingClientRect(), b = window.impossibleMissionBoot, a = ${app};
    const p = document.querySelector('#btn-play'), r = p.getBoundingClientRect(), vis = getComputedStyle(p).display !== 'none' && r.width > 0;
    return { sizes: window.__sizes, final: { w: Math.round(c.width), h: Math.round(c.height) }, first: b.firstSize,
      started: !!a.machine, status: document.querySelector('#status').textContent, sameRenderer: a.renderer === b.renderer,
      play: vis && { w: Math.round(r.width), dx: Math.round(r.left + r.width / 2 - (c.left + c.width / 2)), dy: Math.round(r.top + r.height / 2 - (c.top + c.height / 2)),
        x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } };
  })()`);
  const steady = m.sizes.filter(s => s.visible).every(s => s.w === m.final.w && s.h === m.final.h);
  const fromStart = m.sizes.some(s => s.visible) && steady && m.first.w === m.final.w && m.first.h === m.final.h;
  const centered = !!m.play && Math.abs(m.play.dx) <= 2 && Math.abs(m.play.dy) <= 2;
  if (!fromStart || !m.sameRenderer || m.started || !centered) problems++;
  console.log(`${name} ${w}x${h}: pantalla ${m.final.w}x${m.final.h} · ${fromStart ? 'con ese tamaño desde el primer cuadro' : 'CAMBIÓ DE TAMAÑO'}` +
    ` (tamaños vistos: ${m.sizes.map(s => `${s.w}x${s.h}${s.visible ? '' : ' oculto'} a los ${s.t} ms`).join(', ')})`);
  console.log(`  rayas: ${seen.join(', ')}`);
  console.log(`  ${m.started ? 'ARRANCÓ SOLO (no tenía que arrancar)' : 'no arrancó solo'} · botón de play: ${centered ? `en el medio (${m.play.w} px)` : `NO ESTÁ EN EL MEDIO (${JSON.stringify(m.play)})`}` +
    ` · estado: ${m.status.slice(0, 90)}`);
  await shot(`carga-${name}-3-play.png`);
  // Al apretar el botón (un clic de verdad en su centro) arranca, y el botón se va.
  if (m.play) {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: m.play.x, y: m.play.y, button: 'left', clickCount: 1 });
  }
  const go = await waitFor(started, 6000);
  const gone = await evaluate(`getComputedStyle(document.querySelector('#btn-play')).display === 'none'`);
  if (!go || !gone) problems++;
  console.log(`  al apretar ▶: ${go ? 'arrancó' : 'NO ARRANCÓ'} · ${gone ? 'el botón se fue' : 'EL BOTÓN SIGUE AHÍ'}`);
  await delay(1500);
  await shot(`carga-${name}-3-juego.png`);
}

// Enter en medio de las rayas: arranca enseguida (no espera el segundo).
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE });
await waitFor(`!!(${app}) && !!(${intro}) && ${intro}.phase === 'datos'`);
await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }))`);
const enter = await evaluate(`(() => { const a = ${app}, b = window.impossibleMissionBoot;
  return { started: !!a.machine, auto: a.autoStartedAt !== null, at: Math.round(performance.now() - b.sizedAt) }; })()`);
if (!enter.started || enter.auto || enter.at > 950) problems++;
console.log(`Enter durante las rayas: ${enter.started && !enter.auto ? `arrancó a los ${enter.at} ms` : 'NO ARRANCÓ'}`);

// Con ?autostart el juego arranca apenas carga la página (las pruebas lo usan): las rayas se cortan enseguida.
await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 650, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE + '?autostart' });
const quick = await waitFor(started, 2500);
const autoSizes = await evaluate('window.__sizes.filter(s => s.visible).length');
if (!quick || autoSizes !== 1) problems++;
console.log(`autostart: ${quick ? 'el juego arrancó enseguida' : 'NO ARRANCÓ'} · tamaños de la pantalla: ${autoSizes}`);
console.log(problems ? `${problems} problemas` : 'todo bien');
console.log('consola:', logs.length ? logs.join(' | ') : '(sin errores)');
ws.close();
chrome.kill();
process.exit(problems ? 1 : 0);
