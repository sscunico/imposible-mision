// Servidor estático mínimo para probar la versión web por HTTP (opcional: index.html también funciona
// abriéndolo directo desde el disco). Escucha en 127.0.0.1 (o en HOST, si se define: por ejemplo HOST=0.0.0.0 en un
// hosting). Nunca sirve archivos ocultos (.env con la clave, .git) ni node_modules.
// Además atiende la IA de la terminal estilo Commodore 64 (tools/terminal-ai.mjs) en /api/terminal: la credencial
// de la API de Anthropic (ANTHROPIC_API_KEY u otra que resuelva el SDK) queda acá y nunca llega a la página.
// Uso: npm start   (puerto 8065, o PORT=xxxx)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, extname, sep } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8', '.prg': 'application/octet-stream', '.d64': 'application/octet-stream', '.wav': 'audio/wav',
};
const MAX_BODY = 32 * 1024;
const PER_MINUTE = 20;          // consultas a la IA por minuto (para no gastar de más por un error)

// La IA de la terminal: sin el SDK instalado (npm install) queda apagada.
export async function loadTerminalAI() {
  try {
    const { createTerminalAI } = await import('./terminal-ai.mjs');
    return { ai: createTerminalAI(), reason: null };
  } catch (err) {
    return { ai: null, reason: `no se pudo cargar el SDK de Anthropic (${err.message}); corré npm install` };
  }
}

function json(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const parts = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { fail(new Error('pedido demasiado grande')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8')));
    req.on('error', fail);
  });
}

export function createApp({ root = ROOT, ai = null, aiReason = null, port = 8065 } = {}) {
  const allowed = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const recent = [];

  async function api(req, res, url) {
    if (req.method === 'GET' && url.pathname === '/api/terminal') {
      // key: si hay una clave en el entorno (el SDK también puede usar un perfil de `ant auth login`).
      const key = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
      json(res, 200, ai ? { ai: true, model: ai.model, key } : { ai: false, reason: aiReason || 'IA apagada' });
      return;
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'MÉTODO NO PERMITIDO.' }); return; }
    // Sólo la página servida por este mismo servidor: otra página abierta en el navegador no puede usar la IA (ni
    // gastar la clave). Un pedido JSON de otro origen necesita permiso previo (CORS), que acá no se da.
    const origin = req.headers.origin;
    if (origin && !allowed.has(origin)) { json(res, 403, { error: 'ORIGEN NO PERMITIDO.' }); return; }
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) { json(res, 415, { error: 'SE ESPERABA JSON.' }); return; }
    let body;
    try { body = JSON.parse(await readBody(req) || '{}'); } catch { json(res, 400, { error: 'PEDIDO INVÁLIDO.' }); return; }
    if (url.pathname === '/api/terminal/end') { if (ai) ai.end(body.session); json(res, 200, { ok: true }); return; }
    if (url.pathname !== '/api/terminal') { json(res, 404, { error: 'NO ENCONTRADO.' }); return; }
    if (!ai) { json(res, 503, { error: 'LA IA NO ESTÁ DISPONIBLE EN EL SERVIDOR.' }); return; }
    const now = Date.now();
    while (recent.length && now - recent[0] > 60000) recent.shift();
    if (recent.length >= PER_MINUTE) { json(res, 429, { session: body.session || null, error: 'DEMASIADAS CONSULTAS: ESPERÁ UN MINUTO.' }); return; }
    recent.push(now);
    json(res, 200, await ai.ask({ session: body.session, input: body.input, state: body.state }));
  }

  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) { await api(req, res, url); return; }
      const segs = decodeURIComponent(url.pathname).split(/[\\/]/);
      if (segs.some(s => s.startsWith('.') || s === 'node_modules')) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado'); return; }
      let path = resolve(root, '.' + decodeURIComponent(url.pathname));
      if (!path.startsWith(resolve(root) + sep) && path !== resolve(root)) { res.writeHead(403).end(); return; }
      if ((await stat(path).catch(() => null))?.isDirectory()) path = resolve(path, 'index.html');
      const body = await readFile(path);
      res.writeHead(200, { 'Content-Type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch (err) {
      if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
    }
  };
}

export async function start({ port = Number(process.env.PORT || 8065), host = process.env.HOST || '127.0.0.1', ai } = {}) {
  // La clave de la API se puede dejar en el archivo .env del juego (ANTHROPIC_API_KEY=...): se lee al arrancar.
  try { process.loadEnvFile(resolve(ROOT, '.env')); } catch { /* sin .env: se usa el entorno */ }
  const loaded = ai === undefined ? await loadTerminalAI() : { ai, reason: ai ? null : 'IA apagada' };
  const server = createServer(createApp({ ai: loaded.ai, aiReason: loaded.reason, port }));
  await new Promise(ok => server.listen(port, host, ok));
  const key = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  console.log(`Impossible Mission web: http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/`);
  console.log(!loaded.ai ? `ELVIN (la IA de las terminales) apagado: ${loaded.reason}`
    : key ? `ELVIN (la IA de las terminales): ${loaded.ai.model}, con clave de la API`
      : 'ELVIN (la IA de las terminales): falta la clave. Poné ANTHROPIC_API_KEY=tu-clave en el archivo .env del juego y volvé a correr npm start.');
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) start();
