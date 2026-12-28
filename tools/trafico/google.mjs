// Verifica en el servidor el token del botón "Acceder con Google" (un JWT que firma Google con RS256): la firma con
// las claves públicas de Google, que sea de Google, para este Client ID y que no esté vencido. Recién entonces el
// servidor cree quién es (tools/trafico/index.mjs). Las claves se le piden a Google y se guardan el tiempo que dice
// (Cache-Control). Sin dependencias: node:crypto.

import { createPublicKey, verify } from 'node:crypto';

export const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

async function fetchGoogleKeys() {
  const r = await fetch(GOOGLE_CERTS, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Google respondió ${r.status} al pedir sus claves`);
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1]) || 3600;
  return { keys: (await r.json()).keys || [], maxAge };
}

const part = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

export function createGoogleVerifier({ clientId, fetchKeys = fetchGoogleKeys, now = () => Date.now() } = {}) {
  let keys = new Map(), until = 0, loadedAt = -Infinity, pending = null;
  const load = () => (pending ??= fetchKeys().then(({ keys: list, maxAge }) => {
    keys = new Map(list.filter(k => k && k.kid && k.kty === 'RSA').map(k => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
    loadedAt = now();
    until = loadedAt + Math.min(Math.max(maxAge, 60), 86400) * 1000;
  }).finally(() => { pending = null; }));

  return async function verifyGoogleToken(token) {
    if (!clientId) throw new Error('falta GOOGLE_CLIENT_ID');
    const [h, p, s, extra] = String(token || '').split('.');
    if (!h || !p || !s || extra !== undefined) throw new Error('no es un token');
    let header, claims;
    try { header = part(h); claims = part(p); } catch { throw new Error('no es un token'); }
    if (header.alg !== 'RS256') throw new Error('el token no está firmado como los de Google');
    // Google cambia sus claves cada tanto: una clave que no se conoce se busca de nuevo (no más de una vez por minuto).
    if (now() >= until || (!keys.has(header.kid) && now() - loadedAt > 60000)) await load();
    const key = keys.get(header.kid);
    if (!key) throw new Error('el token no es de una clave de Google');
    if (!verify('sha256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) throw new Error('la firma no es de Google');
    if (!ISSUERS.has(claims.iss)) throw new Error('el token no es de Google');
    if (claims.aud !== clientId) throw new Error('el token es de otra aplicación');
    if (!claims.exp || claims.exp * 1000 < now() - 60000) throw new Error('el token está vencido');
    if (!claims.sub) throw new Error('el token no trae la cuenta');
    return claims;
  };
}
