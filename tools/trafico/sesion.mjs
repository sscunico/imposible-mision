// La sesión del servidor para quien entró con Google (tools/trafico/index.mjs): una cookie firmada (HMAC-SHA256 con
// el secreto del servidor) con la cuenta ya verificada y, si es la del administrador, su correo. La página no la
// puede leer (HttpOnly) ni cambiar sin que se note (la firma). Dura 30 días y se renueva al volver.

import { createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'im_sesion';
export const SESSION_DAYS = 30;

const mac = (secret, body) => createHmac('sha256', secret).update(body).digest();

export function signSession(secret, data, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Math.floor(now / 1000) + SESSION_DAYS * 86400 })).toString('base64url');
  return `${body}.${mac(secret, body).toString('base64url')}`;
}

export function readSession(secret, value, now = Date.now()) {
  const [body, sig, extra] = String(value || '').split('.');
  if (!body || !sig || extra !== undefined) return null;
  const want = mac(secret, body), got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return d && typeof d.sub === 'string' && d.exp * 1000 > now ? d : null;
  } catch { return null; }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

// La cookie (vacía y vencida, para salir).
export function sessionCookie(value, { secure = false } = {}) {
  const life = value ? SESSION_DAYS * 86400 : 0;
  return `${COOKIE}=${value || ''}; Path=/; Max-Age=${life}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
