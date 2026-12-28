// Avisa al servidor que la página del juego está abierta, para la página Tráfico que ve el administrador
// (tools/trafico/): cada 30 segundos (y al ocultar o volver a la pestaña), un número al azar de este navegador (que no
// dice quién es), otro de esta visita, si se está jugando, si es un celular, el idioma, la zona horaria y desde cuándo
// está abierta. Quién es, el servidor lo sabe sólo si se entró con Google (su cookie de sesión, src/ui/account.js); de
// dónde, por la IP (la ciudad aproximada; tools/trafico/lugar.mjs). Al cerrar la página avisa que terminó. Sin
// servidor (index.html abierto desde el disco) no hace nada, y si el servidor no tiene el tráfico, deja de avisar.

const KEY = 'impossible-mission-c64.visitante.v1';
const EVERY = 30000;

const randomId = () => (crypto.randomUUID ? crypto.randomUUID()
  : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''));

function visitorId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!/^[A-Za-z0-9-]{8,64}$/.test(id || '')) { id = randomId(); localStorage.setItem(KEY, id); }
    return id;
  } catch { return randomId(); }
}

// playing(): si se está jugando (la partida andando y sin pausa); la pestaña tiene que estar a la vista.
export function startPresence({ playing = () => false } = {}) {
  if (!/^https?:$/.test(location.protocol) || typeof fetch !== 'function') return null;
  const visitor = visitorId();
  let session = randomId(), opened = performance.now(), stopped = false, timer = 0;
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; } })();
  const mobile = matchMedia('(pointer: coarse)').matches;

  const send = (extra = {}, keepalive = false) => {
    if (stopped) return;
    const visible = document.visibilityState === 'visible';
    const body = JSON.stringify({
      sesion: session, visitante: visitor, zona: zone, idioma: navigator.language || null, celular: mobile, visible,
      jugando: visible && !!playing(), abierta: Math.round((performance.now() - opened) / 1000), ...extra,
    });
    fetch('api/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive, credentials: 'same-origin' })
      .then(r => { if (r.status === 404 || r.status === 405) stop(); })
      .catch(() => { /* sin red: el próximo aviso */ });
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { send(); schedule(); }, EVERY);
  };
  const stop = () => { stopped = true; clearTimeout(timer); };
  const now = () => { send(); schedule(); };

  document.addEventListener('visibilitychange', now);
  window.addEventListener('pagehide', () => send({ fin: true }, true));
  // Volver con "atrás" a una página guardada por el navegador: otra visita.
  window.addEventListener('pageshow', e => { if (e.persisted) { session = randomId(); opened = performance.now(); now(); } });
  setTimeout(now, 1500);
  return { now, stop, get session() { return session; }, visitor };
}
