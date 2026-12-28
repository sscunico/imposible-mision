// El tráfico del sitio, para la página Tráfico (trafico.html, src/ui/traffic-page.js), que ve sólo el administrador
// (TRAFICO_ADMIN: su correo de Google; varios, separados por comas). Lo usa tools/serve-app.mjs:
//   GET  /api/yo       si hay sesión del servidor y si es la del administrador (y la renueva)
//   POST /api/entrar   { credential }: el token del botón de Google; el servidor lo verifica (tools/trafico/google.mjs),
//                      anota el nombre y la foto y abre la sesión (una cookie firmada, tools/trafico/sesion.mjs)
//   POST /api/salir    cierra la sesión
//   POST /api/ping     el aviso de cada página abierta (src/ui/presence.js; tools/trafico/registro.mjs)
//   GET  /api/trafico  lo que muestra la página Tráfico (?dia=AAAA-MM-DD): sólo para el administrador
// Los datos van a TRAFICO_DIR (si no, ~/.imposible-mision/trafico: fuera de la carpeta del juego, que el servidor de
// archivos muestra entera). Dónde juega cada uno: por la IP con ip-api.com (TRAFICO_UBICACION=ip, lo normal), sólo
// por la zona horaria (zona) o nada (no); tools/trafico/lugar.mjs.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { createGoogleVerifier } from './google.mjs';
import { COOKIE, signSession, readSession, parseCookies, sessionCookie } from './sesion.mjs';
import { createLocator, clientIp } from './lugar.mjs';
import { createRegistro } from './registro.mjs';

export const defaultTraficoDir = () => join(homedir(), '.imposible-mision', 'trafico');
const ROUTES = new Set(['/api/yo', '/api/entrar', '/api/salir', '/api/ping', '/api/trafico']);

// El secreto que firma las cookies: TRAFICO_SECRETO o uno al azar, guardado en la carpeta del tráfico.
function loadSecret(dir) {
  const f = join(dir, 'secreto');
  try { const s = readFileSync(f, 'utf8').trim(); if (s.length >= 32) return s; } catch { /* todavía no hay */ }
  const s = randomBytes(32).toString('hex');
  writeFileSync(f, s, { mode: 0o600 });
  return s;
}

// Un pedido de esta misma página: los navegadores dicen de dónde viene (Sec-Fetch-Site u Origin). Otra página abierta en
// el navegador no puede entrar, salir ni avisar en nombre de nadie.
export function sameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site === 'same-origin';
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const host = new URL(origin).host;
    return host === req.headers.host || host === req.headers['x-forwarded-host'];
  } catch { return false; }
}

const isHttps = req => !!req.socket?.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https';

export function createTrafico({ dir = defaultTraficoDir(), clientId = null, admins = '', zona, secreto = null, ubicacion = 'ip', fetch, verify, now = () => Date.now() } = {}) {
  dir = resolve(dir);
  mkdirSync(dir, { recursive: true });
  const secret = secreto || loadSecret(dir);
  const adminSet = new Set(String(admins || '').split(/[\s,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean));
  const registro = createRegistro({ dir, zona: zona || undefined, now, ubicar: createLocator({ fetch, mode: ubicacion, now }) });
  const verifyToken = verify || createGoogleVerifier({ clientId, now });
  const limits = new Map();

  // Pedidos por minuto de una misma IP (para que nadie llene el registro de visitas falsas ni pruebe tokens sin parar).
  function limited(req, kind, max) {
    const t = now(), k = `${kind}|${clientIp(req) || '?'}`;
    let e = limits.get(k);
    if (!e || t - e.t > 60000) { e = { t, n: 0 }; limits.set(k, e); }
    if (limits.size > 20000) limits.clear();
    return ++e.n > max;
  }
  const session = req => readSession(secret, parseCookies(req.headers.cookie)[COOKIE], now());
  const isAdmin = s => !!(s && s.adm && adminSet.has(String(s.adm).toLowerCase()));
  const cookie = (req, s) => sessionCookie(s ? signSession(secret, { sub: s.sub, adm: s.adm || null }, now()) : '', { secure: isHttps(req) });

  // true si el pedido era del tráfico (y ya se respondió).
  async function handle(req, res, url, { json, readBody }) {
    const p = url.pathname;
    if (!ROUTES.has(p)) return false;
    const s = session(req);
    if (req.method === 'GET' && p === '/api/yo') {
      if (s) json(res, 200, { sesion: true, sub: s.sub, admin: isAdmin(s) }, { 'Set-Cookie': cookie(req, s) });
      else json(res, 200, { sesion: false, admin: false });
      return true;
    }
    if (req.method === 'GET' && p === '/api/trafico') {
      if (!s) json(res, 401, { error: 'Entrá con la cuenta de Google del administrador.' });
      else if (!isAdmin(s)) json(res, 403, { error: 'Esta cuenta no puede ver el tráfico.' });
      else json(res, 200, registro.informe({ dia: url.searchParams.get('dia') }));
      return true;
    }
    if (req.method !== 'POST') { json(res, 405, { error: 'Método no permitido.' }); return true; }
    if (!sameOrigin(req)) { json(res, 403, { error: 'Origen no permitido.' }); return true; }
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) { json(res, 415, { error: 'Se esperaba JSON.' }); return true; }
    let body;
    try { body = JSON.parse(await readBody(req) || '{}'); } catch { json(res, 400, { error: 'Pedido inválido.' }); return true; }
    if (!body || typeof body !== 'object') body = {};

    if (p === '/api/ping') {
      if (limited(req, 'ping', 600)) { res.writeHead(429, { 'Cache-Control': 'no-store' }).end(); return true; }
      registro.ping(body, { sub: s?.sub || null, ip: clientIp(req) });
      res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
      return true;
    }
    if (p === '/api/salir') { json(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, null) }); return true; }

    // /api/entrar: el token de Google, verificado acá; el correo sólo se mira para saber si es el del administrador.
    if (limited(req, 'entrar', 20)) { json(res, 429, { error: 'Demasiados intentos: esperá un minuto.' }); return true; }
    let claims;
    try { claims = await verifyToken(body.credential); } catch (err) { json(res, 401, { error: `No se pudo verificar la cuenta: ${err.message}.` }); return true; }
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    const email = verified && typeof claims.email === 'string' ? claims.email.toLowerCase() : null;
    const admin = !!(email && adminSet.has(email));
    const sub = String(claims.sub);
    registro.entrar({ sub, nombre: claims.name || claims.given_name, foto: claims.picture });
    json(res, 200, { admin }, { 'Set-Cookie': cookie(req, { sub, adm: admin ? email : null }) });
    return true;
  }

  let timer = null;
  return {
    dir, registro, handle, admins: adminSet.size,
    iniciar() {
      if (timer) return;
      timer = setInterval(() => { try { registro.tick(); } catch (err) { console.error(`Tráfico: ${err.message}`); } }, 60000);
      timer.unref?.();
    },
    cerrar() { clearInterval(timer); timer = null; registro.guardar(); },
  };
}
