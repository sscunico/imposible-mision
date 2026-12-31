// Codifica las voces en Opus con el codificador de Chrome (WebCodecs, AudioEncoder: libopus), en un Chrome sin ventana
// manejado por el protocolo de depuración (CDP). Así no hace falta instalar nada: sirve el Chrome (o el Edge) de la PC.
// Cada grabación queda como sus paquetes de Opus seguidos, cada uno con su largo adelante (como en Ogg: bytes de 255
// que se suman hasta uno menor); src/audio/opus.js los decodifica.
// Uso: const { clips } = await encodeOpus(nombres, nombre => muestras Float32Array a 16 kHz, { onProgress })
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Voz: 16 kbit/s variable, paquetes de 20 ms, la mejor calidad del codificador. A 8 kbit/s Opus pasa a banda angosta
// y se pierden las "s", las "f" y las "t" (lo que se ganó al grabar a 16 kHz); de 12 a 24 kbit/s las conserva.
export const OPUS = { rate: 16000, bitrate: 16000, frameMs: 20, complexity: 10 };
const CONFIG = {
  codec: 'opus', sampleRate: OPUS.rate, numberOfChannels: 1, bitrate: OPUS.bitrate, bitrateMode: 'variable',
  opus: { frameDuration: OPUS.frameMs * 1000, complexity: OPUS.complexity, signal: 'voice', application: 'voip' },
};

const env = process.env;
const CANDIDATES = [
  env.CHROME_PATH,
  env.ProgramFiles && join(env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], 'Google/Chrome/Application/chrome.exe'),
  env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  env['ProgramFiles(x86)'] && join(env['ProgramFiles(x86)'], 'Microsoft/Edge/Application/msedge.exe'),
  env.ProgramFiles && join(env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
];
export const findChrome = () => CANDIDATES.find(p => p && existsSync(p)) || null;

// Los paquetes, cada uno con su largo adelante.
export function lacePackets(packets) {
  let n = 0;
  for (const p of packets) n += Math.floor(p.length / 255) + 1 + p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of packets) {
    let len = p.length;
    while (len >= 255) { out[o++] = 255; len -= 255; }
    out[o++] = len;
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const PAGE = `<!doctype html><meta charset="utf-8"><title>opus</title><script>
const CFG = ${JSON.stringify(CONFIG)};
${lacePackets.toString()}
async function encodeOne(name) {
  const pcm = new Float32Array(await (await fetch('/pcm/' + encodeURIComponent(name))).arrayBuffer());
  const packets = [];
  let err = null;
  const enc = new AudioEncoder({ output: c => { const b = new Uint8Array(c.byteLength); c.copyTo(b); packets.push(b); }, error: e => { err = e; } });
  enc.configure(CFG);
  if (pcm.length) {
    const a = new AudioData({ format: 'f32-planar', sampleRate: CFG.sampleRate, numberOfFrames: pcm.length, numberOfChannels: 1, timestamp: 0, data: pcm });
    enc.encode(a);
    a.close();
  }
  await enc.flush();
  enc.close();
  if (err) throw err;
  const r = await fetch('/opus/' + encodeURIComponent(name), { method: 'POST', body: lacePackets(packets) });
  if (!r.ok) throw new Error('no se pudo devolver ' + name);
  return packets.length;
}
async function encodeAll(names, parallel) {
  let next = 0, packets = 0;
  const work = async () => { while (next < names.length) { const n = await encodeOne(names[next++]); packets += n; } };
  await Promise.all(Array.from({ length: parallel }, work));
  return packets;
}
async function probe() { const s = await AudioEncoder.isConfigSupported(CFG); return s.supported ? s.config : null; }
</script>`;

const sleep = ms => new Promise(ok => setTimeout(ok, ms));

export async function encodeOpus(names, pcmOf, { chrome = findChrome(), parallel = 4, batch = 400, onProgress = () => {} } = {}) {
  if (!chrome) throw new Error('no encontré Chrome ni Edge para codificar en Opus (se puede indicar con la variable CHROME_PATH)');
  if (typeof WebSocket === 'undefined') throw new Error('hace falta Node 22 o más nuevo (WebSocket) para manejar Chrome');
  const clips = new Map();
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(PAGE); return; }
      if (url.pathname.startsWith('/pcm/')) {
        const x = pcmOf(decodeURIComponent(url.pathname.slice(5)));
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(Buffer.from(x.buffer, x.byteOffset, x.byteLength));
        return;
      }
      if (url.pathname.startsWith('/opus/') && req.method === 'POST') {
        const parts = [];
        req.on('data', c => parts.push(c));
        req.on('end', () => { clips.set(decodeURIComponent(url.pathname.slice(6)), new Uint8Array(Buffer.concat(parts))); res.writeHead(204).end(); });
        return;
      }
      res.writeHead(404).end();
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(err.message);
    }
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const profile = mkdtempSync(join(tmpdir(), 'im-opus-'));
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', 'about:blank'], { stdio: 'ignore' });
  let version = '';
  try {
    let port = 0;
    for (let k = 0; k < 150 && !port; k++) {
      try { port = Number(readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch { /* todavía no */ }
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('Chrome no abrió el puerto de depuración');
    version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser;
    const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = () => ko(new Error('no pude conectarme con Chrome')); });
    let seq = 0;
    const waiting = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
    const send = (method, params = {}) => new Promise(ok => { const id = ++seq; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const ev = async expr => {
      const r = (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    for (let k = 0; k < 100 && await ev('document.readyState') !== 'complete'; k++) await sleep(100);
    const config = await ev('probe()');
    if (!config) throw new Error(`${version} no codifica Opus a ${OPUS.rate} Hz`);
    let packets = 0;
    for (let i = 0; i < names.length; i += batch) {
      packets += await ev(`encodeAll(${JSON.stringify(names.slice(i, i + batch))}, ${parallel})`);
      onProgress(Math.min(names.length, i + batch), names.length);
    }
    ws.close();
    const missing = names.filter(n => !clips.has(n));
    if (missing.length) throw new Error(`faltan ${missing.length} grabaciones (${missing.slice(0, 3).join(', ')})`);
    return { clips, packets, config, encoder: `WebCodecs AudioEncoder de ${version}` };
  } finally {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else proc.kill('SIGKILL');
    } catch { /* ya había cerrado */ }
    server.close();
    for (let k = 0; k < 20; k++) {
      try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(250); }
    }
  }
}
