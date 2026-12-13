// Prueba la versión web en Chrome sin ventana, en tiempo real, por el protocolo de depuración (CDP) y sin
// dependencias: abre index.html (file:// o http), espera, ejecuta pasos (teclas, evaluaciones) y guarda capturas.
// Uso: node tools/browser-android.mjs <url> <carpeta_salida> [segundos=10]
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


// Centinela, el androide de la banda azul, en la página real: después del arranque se pone en la sala vecina al ascensor del
// arranque una sala nueva de la misma clase donde él pueda estar, el agente entra, se queda quieto y se guardan
// capturas mientras el androide lo vigila y le habla.
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url });
await delay(secs * 1000);
const setup = await evaluate(`(() => {
  const a = window.impossibleMission, m = a.machine, st = m.expansion, an = m.android, w = st.world;
  const y = w.start.row, k = w.start.shaft;
  // El arranque está a la altura de una puerta de arriba: la sala de la derecha tiene que tener la puerta izquierda
  // arriba (A1, B0, C0) y la de la izquierda, la derecha arriba (A1, B1, D0).
  const fits = { right: ['A1', 'B0', 'C0'], left: ['A1', 'B1', 'D0'] };
  for (const [cell, side] of [[y * 9 + k + 1, 'right'], [y * 9 + k, 'left']]) {
    const i = w.cells[cell]; if (i < 0) continue;
    const cls = st.rooms[i].cls;
    if (!fits[side].includes(cls)) continue;
    // (Una sala con lugar para él: hasta 3 robots. Vive en pocas salas, al azar: se lo pone en ésta.)
    const ni = st.rooms.findIndex((r, j) => j >= 32 && r.cls === cls && an.roomInfo(r).data.robots.length <= 3);
    if (ni < 0) continue;
    an.hosts.add(st.rooms[ni].number);
    const other = w.cells.indexOf(ni);
    [w.cells[other], w.cells[cell]] = [w.cells[cell], ni];
    st.rebuild(true);
    return { side, room: st.rooms[ni].name, hosts: an.hosts.size };
  }
  return null;
})()`);
console.log('preparado:', JSON.stringify(setup));
if (setup) {
  const code = setup.side === 'right' ? 'ArrowRight' : 'ArrowLeft';
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${code}', bubbles: true }))`);
  for (let t = 0; t < 60; t++) {
    await delay(250);
    if (await evaluate(`!!window.impossibleMission.machine.android.active`)) break;
  }
  await delay(700);
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { code: '${code}', key: '${code}', bubbles: true }))`);
  console.log('en la sala:', JSON.stringify(await evaluate(`(() => { const m = window.impossibleMission.machine, an = m.android;
    return { activo: !!an.active, sala: m.expansion.current && m.expansion.current.name, modo: an.active && an.active.mode,
      pc: m.cpu.pc.toString(16), cuadro: an.frame }; })()`)));
  const said = [];
  for (let t = 0; t < 120 && said.length < 3; t++) {
    await delay(250);
    const now = await evaluate(`(() => { const an = window.impossibleMission.machine.android; return an.talk ? an.talk.text : null; })()`);
    if (now && now !== said[said.length - 1]) {
      said.push(now);
      await delay(500);
      await shot(`0${said.length}-androide-habla.png`);
    }
  }
  console.log('dijo:', JSON.stringify(said), '| estado:', await evaluate(`document.querySelector('#status').textContent`));
  // Humor: una muerte del agente (como la avisa el juego en $95DA) lo hace reír; después, mucho miedo.
  const moodShot = async (name, js) => {
    await evaluate(js);
    let text = null;
    for (let t = 0; t < 40 && !text; t++) {
      await delay(250);
      text = await evaluate(`(() => { const an = window.impossibleMission.machine.android; return an.talk && an.talk.mood !== 'neutral' ? an.talk.mood + ': ' + an.talk.text : null; })()`);
    }
    await delay(400);
    const pose = await evaluate(`JSON.stringify(window.impossibleMission.machine.android.active && window.impossibleMission.machine.android.active.pose)`);
    console.log(name + ':', text, '| pose:', pose, '| voz:', await evaluate(`JSON.stringify(window.impossibleMission.machine.android.talk && window.impossibleMission.machine.android.talk.voice)`));
    console.log('   estado:', await evaluate(`document.querySelector('#status').textContent`), '| cuadros:', await evaluate(`document.querySelector('#fps').textContent`));
    await shot(name + '.png');
  };
  await delay(3000);
  await moodShot('04-androide-risa', `(() => { const m = window.impossibleMission.machine, an = m.android;
    an.talk = null; m.bus.ram[0x43] = 1; for (const fn of m.hooks.get(0x95DA)) fn(m); m.bus.ram[0x43] = 0; })()`);
  await delay(6000);
  await moodShot('05-androide-miedo', `(() => { const an = window.impossibleMission.machine.android;
    an.talk = null; an.script = null; an.queue = []; an.mood.laughUntil = -1; an.mood.alegria = 0.1; an.mood.miedo = 1; an.lastEnd = -1e9; an.active.enter = an.frame - 1000; an.active.greeted = false; })()`);
  await delay(6000);
  await moodShot('06-androide-enojado', `(() => { const an = window.impossibleMission.machine.android;
    an.talk = null; an.script = null; an.queue = []; an.mood.miedo = 0; an.mood.alegria = 0.1; an.mood.ira = 0.7; an.lastEnd = -1e9; an.active.greeted = false; })()`);
}
console.log('consola:', logs.length ? logs.join(' | ') : '(sin mensajes)');
ws.close();
chrome.kill();
