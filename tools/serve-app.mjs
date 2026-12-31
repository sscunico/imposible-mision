// El servidor de la versión web (lo arranca tools/serve.mjs; los tests lo usan sin arrancarlo): archivos estáticos
// (nunca .env, .git ni node_modules), la IA de la terminal estilo Commodore 64 (tools/terminal-ai.mjs) en
// /api/terminal (la credencial de la API de Anthropic queda acá y nunca llega a la página), en /api/config, el
// identificador público de Google para entrar con la cuenta y guardar partidas (GOOGLE_CLIENT_ID; src/ui/account.js) y,
// si se lo pasa tools/serve.mjs, el tráfico del sitio (tools/trafico/index.mjs: la sesión de quien entra con Google, los
// avisos de las páginas abiertas y la página Tráfico del administrador).

import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';
import { sameOrigin } from './trafico/index.mjs';
import { clientIp } from './trafico/lugar.mjs';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8', '.prg': 'application/octet-stream', '.d64': 'application/octet-stream', '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
};
const MAX_BODY = 32 * 1024;
// Los topes de ELVIN (para no gastar de más: cada consulta se cobra en la cuenta de la API). Se cambian en el .env
// (o en las variables del hosting); 0 en una de ellas la deja sin tope.
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : d);
export const terminalLimits = (env = process.env) => ({
  perMinute: num(env.IM_TERMINAL_POR_MINUTO, 20),        // consultas por minuto, en todo el sitio
  perPlayer: num(env.IM_TERMINAL_POR_JUGADOR, 100),      // consultas por día desde una misma IP
  tokensDay: num(env.IM_TERMINAL_TOKENS_DIA, 500000),    // tokens por día, en todo el sitio
  zona: env.TRAFICO_ZONA || 'America/Argentina/Buenos_Aires',
});

// La IA de la terminal: sin el SDK instalado (npm install) queda apagada.
export async function loadTerminalAI() {
  try {
    const { createTerminalAI } = await import('./terminal-ai.mjs');
    return { ai: createTerminalAI(), reason: null };
  } catch (err) {
    return { ai: null, reason: `no se pudo cargar el SDK de Anthropic (${err.message}); corré npm install` };
  }
}

// Lo que no existe (o no es para quien lo pide): una página "no encontrada" que va con el resto del sitio.
const NOT_FOUND = `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Página no encontrada · Impossible Mission · C64</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070b16;color:#efefef;font:16px system-ui,sans-serif}
main{text-align:center;padding:2rem}h1{font-size:1.6rem;margin:0 0 .6rem}p{color:#9aa3b8;margin:0 0 1.4rem}
a{color:#efefef;border:1px solid rgba(255,255,255,.3);border-radius:.4rem;padding:.45rem .9rem;text-decoration:none}a:hover{background:rgba(255,255,255,.08)}</style>
</head><body><main><h1>Página no encontrada</h1><p>La página que buscás no está.</p><a href="/">Volver al juego</a></main></body></html>`;
function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(NOT_FOUND);
}

// Los archivos: que el navegador (y el CDN de Hostinger) los guarde y pregunte si cambiaron antes de usarlos
// (no-cache); si no cambiaron, la respuesta es un 304, sin el archivo. Antes iba todo con no-store y cada visita bajaba
// app.js entero de nuevo. La marca (ETag) sale del tamaño y la fecha del archivo: cambia al recompilar.
const etagOf = info => `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
const weak = t => t.trim().replace(/^W\//, '');
export const notModified = (req, etag) => {
  const h = req.headers['if-none-match'];
  return !!h && (h.trim() === '*' || h.split(',').some(t => weak(t) === weak(etag)));
};

// build/app.js (62 MB) con su versión en la dirección: build/app.<versión>.js, con los 12 primeros del SHA-256 de su
// contenido. Las páginas que lo cargan salen de acá con esa dirección (el archivo del disco no cambia: abierto con doble
// clic, index.html sigue cargando build/app.js), y esa dirección se guarda un año sin preguntar (immutable): el
// navegador no lo vuelve a pedir hasta que cambie. Hacía falta porque el CDN de Hostinger no contesta 304 con app.js:
// con sólo no-cache, cada visita lo bajaba entero. Va en la ruta (no en ?v=) para no depender de cómo guarda el CDN
// las direcciones con parámetros.
export const APP_JS = 'build/app.js';
export const VERSIONED_APP = /^\/build\/app\.([0-9a-f]{12})\.js$/;
export const immutable = 'public, max-age=31536000, immutable';
// La versión de un archivo: se calcula una vez y se guarda mientras no cambien su tamaño ni su fecha.
export function versionOf(file) {
  let key = null, pending = null;
  return async () => {
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return null;
    const k = `${info.size}-${info.mtimeMs}`;
    if (k !== key) {
      key = k;
      pending = new Promise(ok => {
        const h = createHash('sha256');
        createReadStream(file).on('data', c => h.update(c)).on('end', () => ok(h.digest('hex').slice(0, 12))).on('error', () => ok(null));
      });
    }
    return pending;
  };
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

export function createApp({ root = ROOT, ai = null, aiReason = null, port = 8065, trafico = null, limits = terminalLimits(),
  now = () => Date.now() } = {}) {
  const allowed = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
  const recent = [];
  // Lo de hoy (en la hora de TRAFICO_ZONA): los tokens usados y las consultas de cada IP. Se empieza de cero cada día.
  const dayOf = t => new Intl.DateTimeFormat('en-CA', { timeZone: limits.zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  let today = { dia: null, tokens: 0, porIp: new Map() };
  const hoy = () => { const d = dayOf(now()); if (today.dia !== d) today = { dia: d, tokens: 0, porIp: new Map() }; return today; };
  // La carpeta del tráfico (nombres y lugares de quienes juegan) nunca se sirve, aunque quede dentro de la del juego.
  const hidden = trafico?.dir ? resolve(trafico.dir) : null;
  // La página Tráfico (y su código) sólo para el administrador; para los demás no existe. Se compara la ruta ya
  // resuelta (en Windows, TRAFICO.HTML es el mismo archivo).
  const fold = p => (sep === '\\' ? p.toLowerCase() : p);
  const adminOnly = new Set(['trafico.html', 'build/trafico.js', 'src/ui/traffic-page.js', 'src/ui/traffic-charts.js'].map(p => fold(resolve(root, p))));
  const forbidden = (req, path) => adminOnly.has(fold(path)) && !(trafico && trafico.isAdminRequest(req));
  // La versión de build/app.js: se empieza a calcular al arrancar, así la primera visita no la espera.
  const appVersion = versionOf(resolve(root, APP_JS));
  appVersion().catch(() => {});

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
    // Sólo la página servida por este mismo servidor (en la PC o en el sitio publicado): otra página abierta en el
    // navegador no puede usar la IA (ni gastar la clave). Un pedido JSON de otro origen necesita permiso previo (CORS),
    // que acá no se da.
    const origin = req.headers.origin;
    if (origin && !allowed.has(origin) && !sameOrigin(req)) { json(res, 403, { error: 'ORIGEN NO PERMITIDO.' }); return; }
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) { json(res, 415, { error: 'SE ESPERABA JSON.' }); return; }
    let body;
    try { body = JSON.parse(await readBody(req) || '{}'); } catch { json(res, 400, { error: 'PEDIDO INVÁLIDO.' }); return; }
    if (url.pathname === '/api/terminal/end') { if (ai) ai.end(body.session); json(res, 200, { ok: true }); return; }
    if (url.pathname !== '/api/terminal') { json(res, 404, { error: 'NO ENCONTRADO.' }); return; }
    if (!ai) { json(res, 503, { error: 'LA IA NO ESTÁ DISPONIBLE EN EL SERVIDOR.' }); return; }
    const t = now(), d = hoy(), ip = clientIp(req) || '?';
    const session = body.session || null;
    if (limits.tokensDay && d.tokens >= limits.tokensDay) { json(res, 429, { session, error: 'ELVIN DESCANSA HASTA MAÑANA: SE TERMINÓ LO DE HOY.' }); return; }
    if (limits.perPlayer && (d.porIp.get(ip) || 0) >= limits.perPlayer) { json(res, 429, { session, error: 'YA CONSULTASTE MUCHO HOY: ELVIN TE ATIENDE MAÑANA.' }); return; }
    while (recent.length && t - recent[0] > 60000) recent.shift();
    if (limits.perMinute && recent.length >= limits.perMinute) { json(res, 429, { session, error: 'DEMASIADAS CONSULTAS: ESPERÁ UN MINUTO.' }); return; }
    recent.push(t);
    if (d.porIp.size > 50000) d.porIp.clear();
    d.porIp.set(ip, (d.porIp.get(ip) || 0) + 1);
    const { tokens = 0, ...out } = await ai.ask({ session: body.session, input: body.input, state: body.state });
    d.tokens += tokens;
    json(res, 200, out);
  }

  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) { await api(req, res, url); return; }
      // build/app.<versión>.js es build/app.js (ver VERSIONED_APP).
      const asked = VERSIONED_APP.exec(url.pathname);
      const pathname = asked ? `/${APP_JS}` : url.pathname;
      const segs = decodeURIComponent(pathname).split(/[\\/]/);
      if (segs.some(s => s.startsWith('.') || s === 'node_modules')) { notFound(res); return; }
      let path = resolve(root, '.' + decodeURIComponent(pathname));
      if (!path.startsWith(resolve(root) + sep) && path !== resolve(root)) { res.writeHead(403).end(); return; }
      if (hidden && (path === hidden || path.startsWith(hidden + sep))) { notFound(res); return; }
      let info = await stat(path).catch(() => null);
      if (info?.isDirectory()) { path = resolve(path, 'index.html'); info = await stat(path).catch(() => null); }
      if (!info?.isFile() || forbidden(req, path)) { notFound(res); return; }
      const type = { 'Content-Type': TYPES[extname(path).toLowerCase()] || 'application/octet-stream' };
      // La página Tráfico depende de quién la pide: no la guarda nadie (tampoco el CDN, para dársela a otro).
      const admin = adminOnly.has(fold(path));
      const headers = admin ? { ...type, 'Cache-Control': 'private, no-store' }
        : { ...type, 'Cache-Control': 'no-cache', ETag: etagOf(info), 'Last-Modified': info.mtime.toUTCString() };
      // Con la versión que es: un año sin preguntar. Con otra (una página vieja), el archivo de ahora, como siempre.
      if (asked && asked[1] === await appVersion()) headers['Cache-Control'] = immutable;
      // Una página que carga build/app.js: sale con la dirección versionada, y su marca lleva la versión (si cambia
      // app.js, la página también es otra, aunque el archivo .html no haya cambiado).
      let body = null;
      if (!admin && extname(path).toLowerCase() === '.html') {
        const html = await readFile(path, 'utf8');
        const v = html.includes(`"${APP_JS}"`) ? await appVersion() : null;
        if (v) {
          body = Buffer.from(html.replaceAll(`"${APP_JS}"`, `"build/app.${v}.js"`));
          headers.ETag = `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}-${v}"`;
        }
      }
      if (headers.ETag && notModified(req, headers.ETag)) { res.writeHead(304, headers).end(); return; }
      res.writeHead(200, { ...headers, 'Content-Length': body ? body.length : info.size });
      if (req.method === 'HEAD') { res.end(); return; }
      if (body) { res.end(body); return; }
      // De a pedazos: leído entero, cada visita ocupaba en memoria todo el archivo (app.js) mientras lo bajaba.
      createReadStream(path).on('error', () => res.destroy()).pipe(res);
    } catch (err) {
      if (!res.headersSent) notFound(res);
    }
  };
}
