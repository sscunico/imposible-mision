// Diseño de la página en distintas pantallas: abre index.html (y la página "Cómo jugar") en Chrome sin ventana con
// varios tamaños (escritorio, notebook, tablet y celular parados y acostados), verifica que la pantalla del juego y
// los botones entren sin desplazamiento, que los botones tengan su tooltip y guarda capturas.
// Uso: node tools/browser-layout.mjs <carpeta_salida> [url_base=file:///.../index.html]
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
const CDP = 9335;
const SIZES = [
  ['escritorio', 1400, 950, 1, false], ['notebook', 1366, 650, 1, false], ['tablet-parada', 820, 1180, 2, true],
  ['celular-parado', 390, 844, 3, true], ['celular-acostado', 844, 390, 3, true],
];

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

await send('Runtime.enable');
await send('Page.enable');
let problems = 0;
for (const [name, w, h, dpr, mobile] of SIZES) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile });
  await send('Page.navigate', { url: BASE + '?autostart' });
  await delay(5000);
  const m = await evaluate(`(() => {
    const r = el => { const b = document.querySelector(el).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
    const tips = [...document.querySelectorAll('#toolbar [data-tip]')];
    return {
      vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
      canvas: r('#screen'), toolbar: r('#toolbar'), status: r('.status-row'),
      vertical: getComputedStyle(document.querySelector('.stage')).flexDirection === 'row',
      buttons: tips.length, withTooltip: tips.filter(el => window.bootstrap.Tooltip.getInstance(el)).length,
      toolbarScroll: document.querySelector('#toolbar').scrollWidth > document.querySelector('#toolbar').clientWidth + 1
        || document.querySelector('#toolbar').scrollHeight > document.querySelector('#toolbar').clientHeight + 1,
      fps: document.querySelector('#fps').textContent,
      pixel: document.querySelector('#screen').getBoundingClientRect().height / window.impossibleMission.renderer.crop.h };
  })()`);
  const fits = m.scrollW <= m.vw && m.scrollH <= m.vh && m.canvas[2] <= m.vw && m.canvas[3] <= m.vh
    && m.toolbar[2] <= m.vw && m.toolbar[3] <= m.vh && m.status[3] <= m.vh + 1;
  const area = ((m.canvas[2] - m.canvas[0]) * (m.canvas[3] - m.canvas[1])) / (m.vw * m.vh);
  if (!fits) problems++;
  console.log(`${name.padEnd(17)} ${w}x${h}: ${fits ? 'entra todo' : 'NO ENTRA'} · pantalla ${m.canvas[2] - m.canvas[0]}x${m.canvas[3] - m.canvas[1]} ` +
    `(${(area * 100).toFixed(0)} % de la ventana, píxel del C64 = ${m.pixel.toFixed(2)} px) · botones en ${m.vertical ? 'columna' : 'fila'}${m.toolbarScroll ? ' (con desplazamiento)' : ''} · ` +
    `tooltips ${m.withTooltip}/${m.buttons} · ${m.fps}`);
  await shot(`juego-${name}.png`);
}
// Un tooltip a la vista (escritorio) y el menú plegado abierto (celular).
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 950, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE + '?autostart' });
await delay(4000);
await evaluate(`(() => { const el = document.querySelector('#btn-orient').closest('[data-tip]'); window.bootstrap.Tooltip.getInstance(el).show(); })()`);
await delay(600);
console.log('tooltip:', await evaluate(`document.querySelector('.tooltip-inner') && document.querySelector('.tooltip-inner').textContent`));
await shot('tooltip.png');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
await send('Page.navigate', { url: BASE });
await delay(2500);
await evaluate(`document.querySelector('.navbar-toggler').click()`);
await delay(800);
await shot('menu-celular.png');
// La página "Cómo jugar".
for (const [name, w, h, dpr, mobile] of [['escritorio', 1400, 950, 1, false], ['celular', 390, 844, 3, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile });
  await send('Page.navigate', { url: BASE.replace(/index\.html$/, 'como-jugar.html') });
  await delay(1500);
  const sw = await evaluate(`document.documentElement.scrollWidth <= innerWidth`);
  if (!sw) problems++;
  console.log(`como-jugar ${name}: ${sw ? 'sin desplazamiento horizontal' : 'SE SALE A LO ANCHO'}`);
  await shot(`como-jugar-${name}.png`);
}
console.log(problems ? `${problems} problemas` : 'todo entra en todas las pantallas');
console.log('consola:', logs.length ? logs.join(' | ') : '(sin errores)');
ws.close();
chrome.kill();
