// La terminal estilo Commodore 64 en la página real, de punta a punta: levanta el servidor local (tools/serve.mjs)
// apuntando a una API de Anthropic simulada (en esta misma PC: no se usa la API de verdad ni ninguna clave real), abre
// la página en Chrome sin ventana, entra a una sala, abre la terminal, escribe comandos con eventos de teclado y una
// pregunta libre que va página -> servidor -> SDK -> API simulada -> página, y guarda capturas.
// Uso: node tools/browser-terminal.mjs <carpeta_salida> [puerto=8097]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const [outDir, portArg] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const PORT = Number(portArg || 8097);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const CDP = 9334;

// API simulada: contesta siempre lo mismo y guarda qué le pidieron.
const asked = [];
const fake = createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    const b = JSON.parse(body || '{}');
    asked.push({ url: req.url, model: b.model, effort: b.output_config?.effort, beta: req.headers['anthropic-beta'] });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'msg_simulado', type: 'message', role: 'assistant', model: b.model,
      content: [{ type: 'thinking', thinking: '', signature: 'simulada' }, { type: 'text', text: JSON.stringify({
        texto: 'Soy la computadora de seguridad de Elvin. Te muestro tus registros, agente.', accion: 'estado' }) }],
      stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 60 },
    }));
  });
});
await new Promise(ok => fake.listen(0, '127.0.0.1', ok));
const env = { ...process.env, PORT: String(PORT), ANTHROPIC_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
  ANTHROPIC_API_KEY: 'clave-simulada' };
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
const press = (key, code = key) => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(code)}, bubbles: true }))`);
const typeLine = async text => {
  for (const ch of text) { await press(ch, ch === ' ' ? 'Space' : 'Key' + ch.toUpperCase()); await delay(40); }
  await press('Enter', 'Enter');
};
const idle = async (max = 60) => {
  for (let t = 0; t < max; t++) {
    if (await evaluate(`(() => { const t = window.impossibleMission.machine.terminal; return !t.out.length && !t.waiting; })()`)) return true;
    await delay(250);
  }
  return false;
};
const screen = () => evaluate(`window.impossibleMission.machine.terminal.screenText()`);

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?autostart` });
  await delay(12000);
  // Entra a la sala de al lado del ascensor del arranque (como la prueba del androide) y abre su terminal como lo
  // hace el juego (JSR $9D09 desde el bucle de la sala).
  const side = await evaluate(`(() => {
    const m = window.impossibleMission.machine, st = m.expansion, w = st.world, y = w.start.row, k = w.start.shaft;
    const fits = { right: ['A1', 'B0', 'C0'], left: ['A1', 'B1', 'D0'] };
    for (const [cell, side] of [[y * 9 + k + 1, 'right'], [y * 9 + k, 'left']]) {
      const i = w.cells[cell]; if (i < 0 || !fits[side].includes(st.rooms[i].cls)) continue;
      return side;
    }
    return null;
  })()`);
  const code = side === 'left' ? 'ArrowLeft' : 'ArrowRight';
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '${code}', code: '${code}', bubbles: true }))`);
  for (let t = 0; t < 60; t++) { await delay(250); if (await evaluate(`!!window.impossibleMission.machine.expansion.current`)) break; }
  await delay(600);
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keyup', { key: '${code}', code: '${code}', bubbles: true }))`);
  const room = await evaluate(`window.impossibleMission.machine.expansion.current && window.impossibleMission.machine.expansion.current.name`);
  await evaluate(`(() => { const m = window.impossibleMission.machine; let once = true;
    m.addHook(0x724C, () => { if (!once) return; once = false;
      m.bus.write(0x100 + m.cpu.sp, 0x72); m.cpu.sp = (m.cpu.sp - 1) & 0xFF;
      m.bus.write(0x100 + m.cpu.sp, 0x4B); m.cpu.sp = (m.cpu.sp - 1) & 0xFF;
      m.cpu.pc = 0x9D09; m.runHooks(0x9D09); }); })()`);
  for (let t = 0; t < 40; t++) { await delay(250); if (await evaluate(`window.impossibleMission.machine.terminal.active`)) break; }
  await idle();
  console.log('sala:', room, '| terminal abierta:', await evaluate(`window.impossibleMission.machine.terminal.active`),
    '| IA:', await evaluate(`JSON.stringify(window.impossibleMission.machine.terminal.ai)`));
  await delay(400);
  await shot('01-terminal.png');
  await typeLine('/help');
  await idle();
  await shot('02-help.png');
  await typeLine('estado');
  await idle();
  console.log('estado:\n' + (await screen()).split('\n').slice(-12).join('\n'));
  await typeLine('quien sos?');
  await idle(80);
  await delay(300);
  await shot('03-ia.png');
  console.log('IA:\n' + (await screen()).split('\n').slice(-14).join('\n'));
  console.log('pedidos a la API simulada:', JSON.stringify(asked));
  console.log('estado de la página:', await evaluate(`document.querySelector('#status').textContent`));
  // BASIC del C64: un programa que escribe sin parar, cortado con Ctrl+C, y después colores con POKE y CHR$.
  await typeLine('limpiar');
  await idle();
  await typeLine('10 PRINT "HOLA, AGENTE! ";');
  await typeLine('20 GOTO 10');
  await typeLine('RUN');
  await delay(1500);
  const running = await evaluate(`window.impossibleMission.machine.terminal.basic.state`);
  await shot('05-basic-corriendo.png');
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', ctrlKey: true, bubbles: true }))`);
  await idle();
  const broke = (await screen()).includes('BREAK IN');
  await typeLine('POKE 53280,2: PRINT CHR$(158);"LISTO PARA LA MISION"');
  await idle();
  console.log(`BASIC: el programa ${running === 'run' ? 'corría' : 'NO CORRÍA'}, Ctrl+C ${broke ? 'lo cortó (BREAK IN)' : 'NO LO CORTÓ'}; ` +
    `borde ${await evaluate('window.impossibleMission.machine.terminal.border')}, letras ${await evaluate('window.impossibleMission.machine.terminal.ink')}`);
  console.log((await screen()).split('\n').filter(Boolean).slice(-3).join(' / '));
  await shot('06-basic-colores.png');
  // Siesta (con "terminales sin clave", que viene prendida): los robots y Centinela se duermen y les salen Z.
  await typeLine('limpiar');
  await idle();
  await typeLine('siesta');
  await idle();
  console.log('siesta:\n' + (await screen()).split('\n').slice(-8).join('\n'));
  await typeLine('salir');
  for (let t = 0; t < 40; t++) { await delay(250); if (!(await evaluate(`window.impossibleMission.machine.terminal.active`))) break; }
  await delay(1500);
  await shot('04-siesta-zzz.png');
  // Los robots del juego (sprites 4 a 6, y el 7 si Centinela no está en la sala): quietos. Centinela (sprite 7) no
  // cuenta: dormido se cae hasta una repisa y respira.
  const robots = `(() => { const v = window.impossibleMission.machine.vic.regs, here = !!window.impossibleMission.machine.android?.active;
    return [4, 5, 6, 7].filter(s => v[0x15] >> s & 1 && !(s === 7 && here)).map(s => v[2 * s] + ',' + v[2 * s + 1]).join(' '); })()`;
  const before = await evaluate(robots);
  await delay(3000);
  const sentinel = await evaluate(`(() => { const a = window.impossibleMission.machine.android?.active;
    return a ? { asleep: !!a.asleep, landed: !!(a.fall && a.fall.landed), bounces: a.fall ? a.fall.bounces : 0, flame: a.pose && a.pose.flame } : null; })()`);
  console.log('después de salir: terminal abierta =', await evaluate(`window.impossibleMission.machine.terminal.active`),
    '| robots quietos:', before === await evaluate(robots), `(${before})`,
    '| Centinela:', sentinel ? `dormido ${sentinel.asleep}, tirado en una repisa ${sentinel.landed} (rebotes ${sentinel.bounces}), llama ${sentinel.flame}` : 'no está en esta sala',
    '| $47 =', await evaluate(`window.impossibleMission.machine.bus.ram[0x47].toString(16)`),
    '| cuadros:', await evaluate(`document.querySelector('#fps').textContent`));
  console.log('estado de ELVIN en la página:', await evaluate(`document.querySelector('#elvin-status').textContent`));
  console.log('encabezado:', await evaluate(`(document.querySelector('#mods-badge')?.textContent.trim() ?? '')`));
} finally {
  console.log('consola:', logs.length ? logs.join(' | ') : '(sin mensajes)');
  console.log('servidor:', serveLog.trim().split('\n').join(' | '));
  ws.close();
  chrome.kill();
  serve.kill();
  fake.close();
}
