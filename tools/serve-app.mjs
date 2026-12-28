// El servidor de la versión web (lo arranca tools/serve.mjs; los tests lo usan sin arrancarlo): archivos estáticos
// (nunca .env, .git ni node_modules), la IA de la terminal estilo Commodore 64 (tools/terminal-ai.mjs) en
// /api/terminal (la credencial de la API de Anthropic queda acá y nunca llega a la página), en /api/config, el
// identificador público de Google para entrar con la cuenta y guardar partidas (GOOGLE_CLIENT_ID; src/ui/account.js) y,
// si se lo pasa tools/serve.mjs, el tráfico del sitio (tools/trafico/index.mjs: la sesión de quien entra con Google, los
// avisos de las páginas abiertas y la página Tráfico del administrador).

import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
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

function json(res, code, body, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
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

export function createApp({ root = ROOT, ai = null, aiReason = null, port = 8065, trafico = null } = {}) {
  const allowed = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const recent = [];
  // La carpeta del tráfico (nombres y lugares de quienes juegan) nunca se sirve, aunque quede dentro de la del juego.
  const hidden = trafico?.dir ? resolve(trafico.dir) : null;

  async function api(req, res, url) {
    if (trafico && await trafico.handle(req, res, url, { json, readBody })) return;
    // Lo que la página necesita saber del servidor. El Client ID de Google es público (va en la página igual).
    if (req.method === 'GET' && url.pathname === '/api/config') {
      json(res, 200, { googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim() || null });
      return;
    }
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
      if (hidden && (path === hidden || path.startsWith(hidden + sep))) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado'); return; }
      if ((await stat(path).catch(() => null))?.isDirectory()) path = resolve(path, 'index.html');
      const body = await readFile(path);
      res.writeHead(200, { 'Content-Type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(body);
    } catch (err) {
      if (!res.headersSent) res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
    }
  };
}
