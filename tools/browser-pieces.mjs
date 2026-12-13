// Prueba el botón "Orientar piezas" en la página real, en Chrome sin ventana y en tiempo real (CDP), como
// tools/browser-check.mjs: enciende la computadora de bolsillo, pone piezas de prueba en la lista (sólo para
// verificar; la ventana de memoria la dibuja el juego), aprieta el botón y F9, y pide orientar desde una sala.
// Uso: node tools/browser-pieces.mjs [url=index.html?autostart] [carpeta_salida=tests/browser/piezas]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const url = process.argv[2] || pathToFileURL(resolve('index.html')).href + '?autostart';
const outDir = process.argv[3] || 'tests/browser/piezas';
mkdirSync(outDir, { recursive: true });
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9334;
const profile = mkdtempSync(join(tmpdir(), 'im-chrome-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--window-size=1400,950', 'about:blank'], { stdio: 'ignore' });
let targets = null;
for (let i = 0; i < 50 && !targets; i++) { try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json(); } catch { await delay(200); } }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`${msg.params.type}: ${msg.params.args.map(a => a.value ?? a.description).join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPCIÓN: ' + msg.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result?.result?.value; };
const canvasShot = async name => { const data = await evaluate(`document.querySelector('#screen').toDataURL('image/png')`); writeFileSync(resolve(outDir, name), Buffer.from(data.split(',')[1], 'base64')); };
const pageShot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, name), Buffer.from(r.result.data, 'base64')); };
const keyDown = code => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${code}', bubbles: true }))`);
const keyUp = code => evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}', key: '${code}', bubbles: true }))`);
const key = async (code, ms = 150) => { await keyDown(code); await delay(ms); await keyUp(code); };
const info = () => evaluate(`(() => { const a = window.impossibleMission, m = a.machine, r = m.bus.ram;
  const list = []; for (let i = 0; r[0x4EF5 + i] < 0x80 && i < 48; i++) list.push(r[0x4EF5 + i].toString(16));
  return { status: document.querySelector('#status').textContent, badge: (document.querySelector('#mods-badge')?.textContent.trim() ?? ''),
    pc: m.cpu.pc.toString(16), glove: r[0x9F], list: list.join(' '), flags: [0,1,2,3,4,5].map(i => r[0xBFC3 + i * 4].toString(16)).join(' '),
    orientDisabled: document.querySelector('#btn-orient').disabled, pending: !!a.orientRequest, fps: document.querySelector('#fps').textContent }; })()`);

await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url });
await delay(11000);
console.log('arranque:', JSON.stringify(await info()));
await key('Space', 200);                // fuego: enciende la computadora de bolsillo
await delay(2000);
// Piezas de prueba (sólo para verificar): 0-3 = rompecabezas 0 (dos vienen volteadas) y 4, 5. La ventana de memoria
// la dibuja el propio juego bajando la lista dos lugares ($7B32), en la vuelta de su bucle ($3AF5).
console.log('preparación:', await evaluate(`(() => { const m = window.impossibleMission.machine, r = m.bus.ram, cpu = m.cpu;
  let n = 0; while (!(cpu.pc === 0x3AF5 && r[0x9F] === 1)) { m.step(); if (++n > 2e6) return 'sin punto'; }
  [0, 1, 2, 3, 4, 5].forEach((id, i) => { r[0x4EF5 + i] = id; r[0x4F25 + i] = 0xF5; }); r[0x4EFB] = 0xFF; r[0xC3] = 2;
  const jsr = addr => { const ret = cpu.pc, sp = cpu.sp; cpu.push(((ret - 1) >> 8) & 0xFF); cpu.push((ret - 1) & 0xFF); cpu.pc = addr; while (cpu.pc !== ret || cpu.sp !== sp) m.step(); };
  jsr(0x7B32); jsr(0x7B32); jsr(0x3F16); return 'ok $C3=' + r[0xC3]; })()`));
await delay(500);
console.log('antes:', JSON.stringify(await info()));
await canvasShot('01-antes.png');
await evaluate(`document.querySelector('#btn-orient').click()`);
await delay(400);
console.log('después del botón:', JSON.stringify(await info()));
await canvasShot('02-despues.png');
await pageShot('03-pagina.png');
await key('F9');
await delay(400);
console.log('F9 otra vez:', JSON.stringify(await info()));
// cerrar la computadora (el guante sigue sobre la tecla de salida) y entrar a la sala de la izquierda
await key('Space', 200);
await delay(1000);
await keyDown("ArrowLeft"); await delay(3200); await keyUp("ArrowLeft");
await delay(600);
await evaluate(`(() => { const r = window.impossibleMission.machine.bus.ram; r[0x4EF5 + 6] = 7; r[0x4EF5 + 7] = 0xFF; })()`);
await key('F9');
await delay(1500);
console.log('F9 en la sala:', JSON.stringify(await info()));
await canvasShot('04-sala.png');
await keyDown('ArrowRight'); await delay(2500); await keyUp('ArrowRight');
await delay(500);
console.log('de vuelta al pasillo:', JSON.stringify(await info()));
await canvasShot('05-pasillo.png');
console.log('consola:', logs.length ? logs.join(' | ') : '(sin mensajes)');
ws.close();
chrome.kill();
