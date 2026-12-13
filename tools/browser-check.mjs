// Prueba la versión web en Chrome sin ventana, en tiempo real, por el protocolo de depuración (CDP) y sin
// dependencias: abre index.html (file:// o http), espera, ejecuta pasos (teclas, evaluaciones) y guarda capturas.
// Uso: node tools/browser-check.mjs <url> <carpeta_salida> [segundos=20]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const [url, outDir, secsArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const secs = Number(secsArg || 20);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const profile = mkdtempSync(join(tmpdir(), 'im-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });

let targets = null;
for (let i = 0; i < 50 && !targets; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { await delay(200); }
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
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`${msg.params.type}: ${msg.params.args.map(a => a.value ?? a.description).join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPCIÓN: ' + msg.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(outDir, name), Buffer.from(r.result.data, 'base64'));
};
const key = async (code, ms = 120) => {
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${code}', bubbles: true }))`);
  await delay(ms);
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}', key: '${code}', bubbles: true }))`);
};

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await delay(secs * 1000);
const state = await evaluate(`(() => { const a = window.impossibleMission, m = a.machine, r = m.bus.ram;
  return { status: document.querySelector('#status').textContent, fps: document.querySelector('#fps').textContent,
    badge: (document.querySelector('#mods-badge')?.textContent.trim() ?? ''), phase: m.bootPhase, rooms: [...r.slice(0xFFCC, 0xFFD4)].map(b => b.toString(16)).join(' '), clock: [0xD4,0xD3,0xD2].map(x => r[x].toString(16).padStart(2,'0')).join(':'),
    switches: ['#opt-no-robot-death','#opt-infinite-time','#opt-spanish-texts','#opt-spanish-speech'].map(s => document.querySelector(s).checked) }; })()`);
console.log(JSON.stringify(state, null, 1));
await shot('01-inicio.png');
// caminar a la izquierda hasta la primera sala y quedarse ahí un rato (con los robots)
await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', key: 'ArrowLeft', bubbles: true }))`);
await delay(6000);
await evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft', key: 'ArrowLeft', bubbles: true }))`);
await delay(8000);
const after = await evaluate(`(() => { const m = window.impossibleMission.machine, r = m.bus.ram; return { clock: [0xD4,0xD3,0xD2].map(x => r[x].toString(16).padStart(2,'0')).join(':'), death: r[0x43], fps: document.querySelector('#fps').textContent }; })()`);
console.log('en la sala:', JSON.stringify(after));
await shot('02-sala.png');
console.log('consola:', logs.length ? logs.join(' | ') : '(sin mensajes)');
ws.close();
chrome.kill();
