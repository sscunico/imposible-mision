// Tuerca y Nabla en la página real: levanta el servidor local (tools/serve.mjs, sin IA), abre la página en Chrome sin
// ventana, hace que los dos vivan en la sala de al lado del ascensor del arranque, entra caminando y guarda capturas
// mientras pasan cosas (lo que dicen, las escenas, los robots que reprograma Nabla).
// Uso: node tools/browser-cast.mjs <carpeta_salida> [puerto=8098]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [outDir, portArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const PORT = Number(portArg || 8098);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const CDP = 9335;

const env = { ...process.env, PORT: String(PORT) };
delete env.ANTHROPIC_API_KEY;
delete env.ANTHROPIC_AUTH_TOKEN;
const serve = spawn(process.execPath, [resolve(ROOT, 'tools/serve.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let serveLog = '';
serve.stdout.on('data', d => { serveLog += d; });
serve.stderr.on('data', d => { serveLog += d; });
for (let i = 0; i < 50 && !serveLog.includes('http://'); i++) await delay(100);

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
  if (msg.method === 'Runtime.consoleAPICalled') logs.push(`${msg.params.type}: ${msg.params.args.map(a => a.value ?? a.description).join(' ')}`);
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPCIÓN: ' + msg.params.exceptionDetails.exception?.description);
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const shot = async name => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(outDir, name), Buffer.from(r.result.data, 'base64'));
};
const key = (type, code) => send('Input.dispatchKeyEvent', { type, code, key: code, windowsVirtualKeyCode: code === 'ArrowLeft' ? 37 : 39 });

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?autostart` });
  await delay(12000);
  // La sala de al lado del ascensor del arranque: ahí viven Tuerca y Nabla (y Centinela, si entra).
  const side = await evaluate(`(() => {
    const m = window.impossibleMission.machine, st = m.expansion, w = st.world, y = w.start.row, k = w.start.shaft;
    const fits = { right: ['A1', 'B0', 'C0'], left: ['A1', 'B1', 'D0'] };
    for (const [cell, side] of [[y * 9 + k + 1, 'right'], [y * 9 + k, 'left']]) {
      const i = w.cells[cell]; if (i < 0 || !fits[side].includes(st.rooms[i].cls)) continue;
      for (const k of ['tuerca', 'nabla', 'pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']) m.cast.hosts[k].add(st.rooms[i].number);
      return side;
    }
    return null;
  })()`);
  // Lo que se dice, para el informe.
  await evaluate(`(() => { const m = window.impossibleMission.machine, an = m.android; window.__said = []; let last = null;
    m.addHook(0x724C, () => { if (an.talk && an.talk !== last) { last = an.talk; window.__said.push((an.talk.who || 'centinela') + ': ' + an.talk.text); } }); })()`);
  const code = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
  await key('keyDown', code);
  for (let t = 0; t < 60; t++) { await delay(250); if (await evaluate(`!!window.impossibleMission.machine.cast.room`)) break; }
  await delay(700);
  await key('keyUp', code);
  const here = await evaluate(`(() => { const c = window.impossibleMission.machine.cast; return { tuerca: !!c.tuerca, nabla: !!c.nabla,
    centinela: !!window.impossibleMission.machine.android.active, segs: c.nav && c.nav.segs.length }; })()`);
  console.log('sala:', JSON.stringify(here));
  // La primera vez que lo ven: Nabla lo escanea (la mira roja) y Tuerca hace la doble toma.
  await delay(900);
  await shot('cast-primera-vez.png');
  const first = await evaluate(`(() => { const m = window.impossibleMission.machine, c = m.cast, an = m.android;
    return { escaneo: c.nabla && c.nabla.scan && c.nabla.scan.kind, tomaTuerca: !!(c.tuerca && (c.tuerca.take || c.tuerca.wide)),
      conocen: Object.fromEntries(Object.entries(an.mind.who).map(([k, v]) => [k, v.met])), estado: document.querySelector('#status').textContent,
      entes: c.entities().map(e => e.kind + (e.program ? ':' + e.program : '')).join(' ') }; })()`);
  console.log('primera vez:', JSON.stringify(first));
  // La banda: Pico (el loro) y Chaveta (el chupamedias).
  const crewState = () => evaluate(`(() => { const c = window.impossibleMission.machine.cast.crew, P = c && c.pico, K = c && c.chaveta;
    return { pico: P && [Math.round(P.x), Math.round(P.y), P.mode, P.mood, P.away ? 'se fue' : ''].join(' '),
      chaveta: K && [Math.round(K.x), Math.round(K.y), K.mode, K.hidden ? 'escondido' : '', K.mood].join(' '), estima: c && c.mem.esteem }; })()`);
  console.log('banda:', JSON.stringify(await crewState()));
  // La barra de Bulón: dónde está cada uno, qué hace y quién manda.
  const barraState = () => evaluate(`(() => { const c = window.impossibleMission.machine.cast.crew, B = c && c.barra;
    return { manda: B && B.leader, todos: ['bulon', 'clavija', 'remache', 'tornillo', 'perno'].map(w => c[w] ? w + ' ' + Math.round(c[w].x) + ',' + Math.round(c[w].y) + ' ' + c[w].mode : w + ' -').join(' | ') }; })()`);
  console.log('barra:', JSON.stringify(await barraState()));
  // Revisar un mueble: el bucle de la sala se para, pero ellos siguen (y los robots del juego también).
  const search = await evaluate(`(async () => {
    const m = window.impossibleMission.machine, an = m.android, c = m.cast, ram = m.bus.ram;
    const ag = an.agentState(), f = c.info.furniture.find(x => x.floor === ag.row && x.cat && x.type !== 2);
    if (!f) return { mueble: null };
    const ax = 8 * f.col + 4 * f.w + 12;
    ram[0x2C] = ax & 0xFF; ram[0x32] = (ram[0x32] & ~2) | (ax > 255 ? 2 : 0);
    let loops = 0; m.addHook(0x724C, () => { loops++; });
    window.__loops = () => loops;
    return { mueble: f.cat, frame: an.frame };
  })()`);
  if (search.mueble) {
    await delay(300);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    await delay(400);
    const before = await evaluate(`({ frame: window.impossibleMission.machine.android.frame, loops: window.__loops(),
      robots: [4, 5].map(s => window.impossibleMission.machine.vic.regs[2 * s]).join(',') })`);
    await delay(2500);
    await shot('cast-revisando.png');
    const after = await evaluate(`({ frame: window.impossibleMission.machine.android.frame, loops: window.__loops(),
      robots: [4, 5].map(s => window.impossibleMission.machine.vic.regs[2 * s]).join(','),
      recuerdos: window.impossibleMission.machine.android.mind.deeds.map(d => d.kind + (d.obj ? ':' + d.obj : '')).join(' ') })`);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'ArrowUp', key: 'ArrowUp', windowsVirtualKeyCode: 38 });
    console.log(`revisando ${search.mueble}: ${after.frame - before.frame} cuadros de los personajes, ${after.loops - before.loops} vueltas del bucle de la sala; robots ${before.robots} -> ${after.robots}; recuerdos: ${after.recuerdos}`);
  }
  for (let k = 1; k <= 6; k++) {
    // Dos momentos forzados para verlos en la página: un ataque de Nabla (con el aviso) y Tuerca herido (llorando).
    if (k === 2) {
      // Nabla escanea un mueble (la mira amarilla) y dice qué es, de qué color y para qué sirve.
      await evaluate(`(() => { const m = window.impossibleMission.machine, c = m.cast, an = m.android, ag = an.agentState();
        const f = c.info.furniture.filter(x => x.cat && x.type !== 2).sort((a, b) => Math.abs(8 * a.col - ag.x) - Math.abs(8 * b.col - ag.x))[0];
        if (f && c.nabla) { c.nabla.beam = null; c.nabla.scan = null; c.scan('object', { f }); window.__desc = an.describe('nabla', f).map(u => u.text); } })()`);
      await delay(500);
      await shot('cast-escaneo-mueble.png');
      console.log('Nabla describe:', JSON.stringify(await evaluate('window.__desc')));
    }
    if (k === 3) { await evaluate('window.impossibleMission.machine.cast.attack("agent")'); await delay(700); await shot('cast-ataque-aviso.png'); }
    if (k === 5) { await evaluate('window.impossibleMission.machine.cast.hurtTuerca("nabla")'); await delay(800); await shot('cast-tuerca-herido.png'); }
    await delay(4000);
    await shot(`cast-${k}.png`);
    const s = await evaluate(`(() => { const c = window.impossibleMission.machine.cast, T = c.tuerca, N = c.nabla;
      return { T: T && [Math.round(T.x), Math.round(T.y), T.mode, T.hidden ? 'escondido' : ''].join(' '),
        N: N && [Math.round(N.x), Math.round(N.y), N.beam ? 'rayo' : ''].join(' '), escena: c.scene && c.scene.kind,
        reprogramados: c.reprogrammed, estado: document.querySelector('#status').textContent }; })()`);
    console.log(k, JSON.stringify(s), 'banda:', JSON.stringify(await crewState()));
  }
  console.log('dijeron:\n  ' + (await evaluate('window.__said')).join('\n  '));
  console.log('encabezado:', await evaluate(`(document.querySelector('#mods-badge')?.textContent.trim() ?? '')`));
  console.log('opción Tuerca y Nabla:', await evaluate(`document.querySelector('#opt-cast').checked`));
} finally {
  console.log('consola:', logs.length ? logs.join(' | ') : '(sin mensajes)');
  ws.close();
  chrome.kill();
  serve.kill();
}
