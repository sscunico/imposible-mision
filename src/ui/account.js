// La cuenta de Google del jugador (Google Identity Services: el botón oficial "Acceder con Google"). No es del juego
// original. Sirve para saber quién juega y guardar sus partidas en este navegador (src/ui/saves.js, por cuenta). El
// botón lo dibuja Google (google.accounts.id.renderButton): al entrar, Google da un token con la cuenta, el nombre, la
// foto y el correo; de ahí la página toma la cuenta, el nombre y la foto (el correo no lo guarda). El token va también
// al servidor del juego (/api/entrar, tools/trafico/): lo verifica, anota el nombre y la foto para el tráfico del sitio
// y abre una sesión; si la cuenta es la del administrador (TRAFICO_ADMIN), aparece la página Tráfico (admin). Las
// partidas no salen del navegador. Los alcances son los básicos de "Acceder con Google" (openid, email, profile): no
// hay que agregar ninguno en la pantalla de consentimiento.
//
// El identificador de cliente (Client ID) de Google lo da la página en <meta name="google-client-id"> o el servidor
// en /api/config (tools/serve-app.mjs, con GOOGLE_CLIENT_ID en el .env). Google sólo dibuja el botón en las
// direcciones autorizadas en ese cliente ("Orígenes autorizados de JavaScript"): abriendo index.html desde el disco no
// hay cuenta, y en 127.0.0.1 se avisa que hay que abrirlo en localhost (la dirección que se autoriza para probar).

const GSI_SRC = 'https://accounts.google.com/gsi/client';
export const ACCOUNT_KEY = 'impossible-mission-c64.account.v1';

// La parte del medio de un JWT (base64url) como objeto.
export function decodeJwt(token) {
  const part = String(token || '').split('.')[1];
  if (!part) throw new Error('no es un token');
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// Quién es, a partir del token de Google (que sea de Google, para esta página y que no esté vencido).
export function profileFromToken(token, clientId, now = Date.now()) {
  const p = decodeJwt(token);
  if (!p || !p.sub) throw new Error('el token no trae la cuenta');
  if (clientId && p.aud !== clientId) throw new Error('el token es de otra aplicación');
  if (!/^(https:\/\/)?accounts\.google\.com$/.test(p.iss || '')) throw new Error('el token no es de Google');
  if (p.exp && p.exp * 1000 < now - 60000) throw new Error('el token está vencido');
  const name = String(p.name || p.given_name || 'Agente');
  return { sub: String(p.sub), name, first: String(p.given_name || name.split(' ')[0]), picture: p.picture ? String(p.picture) : null };
}

// La misma página en localhost, si se abrió en 127.0.0.1 (o [::1]): null si ya está bien.
export function localhostUrl(loc) {
  if (!/^https?:$/.test(loc.protocol) || !/^(127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return null;
  return `${loc.protocol}//localhost${loc.port ? ':' + loc.port : ''}${loc.pathname}${loc.search}${loc.hash}`;
}

function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
    return p && typeof p.sub === 'string' ? p : null;
  } catch { return null; }
}
function storeProfile(p) {
  try { if (p) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(p)); else localStorage.removeItem(ACCOUNT_KEY); } catch { /* sin almacenamiento */ }
}

function loadScript(src, timeout = 15000) {
  return new Promise((ok, fail) => {
    if (window.google?.accounts?.id) { ok(); return; }
    const s = document.createElement('script');
    const timer = setTimeout(() => fail(new Error('Google no respondió')), timeout);
    s.src = src; s.async = true; s.defer = true;
    s.onload = () => { clearTimeout(timer); ok(); };
    s.onerror = () => { clearTimeout(timer); fail(new Error('no se pudo cargar el acceso de Google (¿un bloqueador de anuncios?)')); };
    document.head.appendChild(s);
  });
}

async function findClientId() {
  const meta = document.querySelector('meta[name="google-client-id"]')?.content?.trim();
  if (meta) return meta;
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (!r.ok) return null;
    const cfg = await r.json();
    return typeof cfg.googleClientId === 'string' && cfg.googleClientId.trim() ? cfg.googleClientId.trim() : null;
  } catch { return null; }
}

export class Account {
  constructor({ onChange = () => {} } = {}) {
    this.onChange = onChange;
    this.profile = loadProfile();   // la sesión queda hasta que se sale (como cualquier página con "Acceder con Google")
    this.clientId = null;
    this.ready = false;             // el botón de Google se puede dibujar
    this.reason = null;             // por qué no (para mostrarlo)
    this.error = null;              // lo que salió mal al entrar
    this.redirect = null;           // la misma página en localhost (si se abrió en 127.0.0.1)
    this.admin = false;             // la cuenta es la del administrador (lo dice el servidor): la página Tráfico
    this.onSession = null;          // el servidor abrió la sesión (src/ui/presence.js avisa enseguida quién es)
  }

  changed() { try { this.onChange(this); } catch { /* lo que dibuja no frena la cuenta */ } }

  async init() {
    const server = this.profile ? this.checkServer() : null;
    if (!/^https?:$/.test(location.protocol)) {
      this.reason = 'Para entrar con Google, abrí el juego desde el sitio o con npm start (no desde el archivo).';
      this.changed();
      return this;
    }
    this.clientId = await findClientId();
    if (!this.clientId) {
      this.reason = 'Falta configurar el acceso con Google en el servidor (GOOGLE_CLIENT_ID, ver .env.example).';
      this.changed();
      return this;
    }
    // Google no dibuja el botón en 127.0.0.1 (se autoriza localhost): se avisa adónde ir.
    this.redirect = localhostUrl(location);
    if (this.redirect) {
      this.reason = 'Google acepta esta página en localhost: abrila ahí para entrar.';
      this.changed();
      return this;
    }
    try {
      await loadScript(GSI_SRC);
      window.google.accounts.id.initialize({
        client_id: this.clientId,
        callback: r => this.signedIn(r && r.credential),
        // Quien ya había entrado vuelve a entrar solo (Google no pregunta), para abrir la sesión del servidor.
        auto_select: !!this.profile,
        cancel_on_tap_outside: true,
        context: 'signin',
        use_fedcm_for_prompt: true,
      });
      this.ready = true;
      this.reason = null;
      // Con la cuenta en el navegador pero sin la sesión en el servidor (se entró antes, o la sesión venció): una vez.
      if (server && (await server) === 'none' && this.profile) {
        try { window.google.accounts.id.prompt(); } catch { /* si Google no puede, queda el botón para salir y entrar */ }
      }
    } catch (err) {
      this.reason = `No se pudo conectar con Google: ${err.message}.`;
    }
    this.changed();
    return this;
  }

  signedIn(token) {
    try {
      this.profile = profileFromToken(token, this.clientId);
      this.error = null;
      storeProfile(this.profile);
      this.enterServer(token);
    } catch (err) {
      this.error = `No se pudo entrar: ${err.message}.`;
    }
    this.changed();
  }

  // La sesión del servidor del juego (tools/trafico/index.mjs). Sin servidor, o sin el tráfico, no pasa nada.
  async server(path, body) {
    if (!/^https?:$/.test(location.protocol)) return null;
    try {
      const r = await fetch(path, body === undefined ? { cache: 'no-store', credentials: 'same-origin' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }
  async enterServer(token) {
    const yo = await this.server('api/entrar', { credential: token });
    if (!yo || !this.profile) return;
    this.admin = !!yo.admin;
    this.onSession?.();
    this.changed();
  }
  // Al volver: si el servidor todavía tiene la sesión de esta misma cuenta (y si es la del administrador).
  // 'ok' (la tiene), 'none' (no la tiene: hay que volver a entrar) o null (un servidor sin sesiones).
  async checkServer() {
    const yo = await this.server('api/yo');
    const admin = !!(yo && yo.admin && this.profile && yo.sub === this.profile.sub);
    if (admin !== this.admin) { this.admin = admin; this.changed(); }
    if (!yo) return null;
    return yo.sesion && this.profile && yo.sub === this.profile.sub ? 'ok' : 'none';
  }

  // El botón oficial de Google, dibujado por Google en el elemento: el de "Acceder con Google" o, icon, sólo la G
  // (para el celular). En el tema oscuro de Google (filled_black), que va con la página.
  renderButton(el, { size = 'medium', icon = false } = {}) {
    if (!el || !this.ready || !window.google?.accounts?.id) return false;
    el.innerHTML = '';
    window.google.accounts.id.renderButton(el, icon
      ? { type: 'icon', theme: 'filled_black', size, shape: 'circle' }
      : { type: 'standard', theme: 'filled_black', size, text: 'signin_with', shape: 'pill', logo_alignment: 'left', locale: 'es-419' });
    return true;
  }

  signOut() {
    try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* sin Google */ }
    this.server('api/salir', {});
    this.profile = null;
    this.admin = false;
    this.error = null;
    storeProfile(null);
    this.changed();
  }
}
