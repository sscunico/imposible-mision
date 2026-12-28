// Dónde juega cada uno, para el mapa de la página Tráfico (tools/trafico/registro.mjs). Por la IP, con el servicio
// gratuito ip-api.com: la ciudad aproximada (el gratuito es por http, hasta 45 consultas por minuto y sólo para uso no
// comercial). De la IP no se guarda nada: se usa para preguntar y queda un rato en memoria para no preguntar dos
// veces. Si no se puede (una red local, el límite del servicio, sin respuesta), por la zona horaria del navegador:
// la ciudad de esa zona (tools/trafico/zonas.json, de la base de zonas horarias de la IANA; aproximado).

import { readFileSync } from 'node:fs';

const ZONAS = JSON.parse(readFileSync(new URL('./zonas.json', import.meta.url), 'utf8'));
const PAISES = new Intl.DisplayNames(['es'], { type: 'region' });
const IP_API = 'http://ip-api.com/json/';
const FIELDS = 'status,message,country,countryCode,regionName,city,lat,lon';

const pais = cc => { try { return PAISES.of(cc) || cc; } catch { return cc; } };
const round = v => Math.round(v * 100) / 100;

// "::ffff:1.2.3.4", "1.2.3.4:5678" y "[::1]" como IP; null si no lo es.
export function normalizeIp(s) {
  let ip = String(s || '').trim();
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']') > 0 ? ip.indexOf(']') : undefined);
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) ip = ip.slice(7);
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.slice(0, ip.lastIndexOf(':'));
  if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip.split('.').every(n => +n <= 255) ? ip : null;
  return /^[0-9a-f:]+$/i.test(ip) && ip.includes(':') && ip.length <= 45 ? ip.toLowerCase() : null;
}

// Las que no salen a internet (o no se pueden ubicar): la PC, las redes locales y las reservadas.
export function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip.includes(':')) return ip === '::' || ip === '::1' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip);
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
}

// La IP de quien pide: detrás del proxy del hosting viene en X-Forwarded-For (la primera pública de la lista).
export function clientIp(req) {
  const list = [...String(req.headers['x-forwarded-for'] || '').split(','), req.headers['x-real-ip'], req.socket?.remoteAddress]
    .map(normalizeIp).filter(Boolean);
  return list.find(ip => !isPrivateIp(ip)) || list[0] || null;
}

// El lugar de una zona horaria (o null): la ciudad del nombre de la zona. Un nombre viejo y el de ahora de la misma zona
// (America/Buenos_Aires y America/Argentina/Buenos_Aires) son el mismo lugar.
export function placeFromZone(zone) {
  const z = typeof zone === 'string' && ZONAS[zone];
  if (!z) return null;
  const [lat, lon, cc] = z;
  const ciudad = zone.split('/').pop().replace(/_/g, ' ');
  return { clave: `zona|${cc}|${ciudad}`, ciudad, region: '', pais: pais(cc), cc, lat, lon, fuente: 'zona' };
}

// ubicar({ ip, zona }) → { lugar, reintentar }: reintentar si no se pudo preguntar por la IP (y se dio la zona).
// mode: 'ip' (por la IP y, si no, por la zona), 'zona' (sólo por la zona, sin servicio externo) o 'no'.
export function createLocator({ fetch: get = globalThis.fetch, mode = 'ip', perMinute = 40, now = () => Date.now(), ttl = 6 * 3600e3 } = {}) {
  const cache = new Map();
  const recent = [];
  let pausedUntil = 0;

  async function byIp(ip) {
    const hit = cache.get(ip);
    if (hit && now() - hit.at < ttl) return { lugar: hit.lugar };
    const t = now();
    while (recent.length && t - recent[0] > 60000) recent.shift();
    if (t < pausedUntil || recent.length >= perMinute) return null;         // (el límite del servicio: después)
    recent.push(t);
    const r = await get(`${IP_API}${encodeURIComponent(ip)}?fields=${FIELDS}&lang=es`, { signal: AbortSignal.timeout(5000) });
    const left = Number(r.headers.get('x-rl')), wait = Number(r.headers.get('x-ttl'));
    if (r.status === 429 || left === 0) pausedUntil = now() + (Number.isFinite(wait) && wait > 0 ? wait : 60) * 1000;
    if (!r.ok) return null;
    const d = await r.json();
    const lugar = d && d.status === 'success' && Number.isFinite(d.lat) && Number.isFinite(d.lon)
      ? { clave: `ip|${d.countryCode || ''}|${d.regionName || ''}|${d.city || ''}`, ciudad: String(d.city || d.regionName || d.country || '?'),
        region: String(d.regionName || ''), pais: String(d.country || pais(d.countryCode)), cc: String(d.countryCode || ''),
        lat: round(d.lat), lon: round(d.lon), fuente: 'ip' }
      : null;
    cache.set(ip, { lugar, at: now() });
    if (cache.size > 5000) cache.delete(cache.keys().next().value);
    return { lugar };
  }

  return async function ubicar({ ip, zona } = {}) {
    if (mode === 'no') return { lugar: null, reintentar: false };
    let asked = null;
    if (mode === 'ip' && ip && !isPrivateIp(ip)) {
      try { asked = await byIp(ip); } catch { asked = null; }
      if (asked?.lugar) return { lugar: asked.lugar, reintentar: false };
    }
    return { lugar: placeFromZone(zona), reintentar: mode === 'ip' && !!ip && !isPrivateIp(ip) && !asked };
  };
}
