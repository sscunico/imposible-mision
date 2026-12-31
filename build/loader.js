// Impossible Mission (C64) — build/loader.js generado por tools/build-web.mjs desde src/loader.js. No editar.
(() => {
  // src/graphics/vic2.js
  var PAL = {
    LINES: 312,
    CYCLES: 63,
    LINE_PIXELS: 504,
    VISIBLE_X0: -8,
    VISIBLE_W: 384,
    VISIBLE_Y0: 16,
    VISIBLE_H: 272
  };
  var PALETTE_COLODORE = [
    0,
    16777215,
    8467256,
    7720648,
    9321623,
    5680205,
    3026075,
    15593841,
    9326633,
    5584896,
    12872817,
    4868682,
    8092539,
    11141023,
    7368171,
    11711154
  ];

  // src/graphics/canvas-renderer.js
  var PALETTES = {
    colodore: PALETTE_COLODORE,
    pepto: [
      0,
      16777215,
      6829867,
      7382194,
      7290246,
      5803331,
      3483769,
      12109679,
      7294757,
      4405504,
      10119001,
      4473924,
      7105644,
      10146436,
      7102133,
      9803157
    ]
  };
  var PAL_PIXEL_ASPECT = 0.9365;
  var CROPS = {
    full: { x: 0, y: 0, w: PAL.VISIBLE_W, h: PAL.VISIBLE_H },
    trim: { x: 28, y: 31, w: 328, h: 230 }
  };
  var CanvasRenderer = class {
    constructor(canvas2) {
      this.canvas = canvas2;
      this.ctx = canvas2.getContext("2d", { alpha: false });
      this.off = document.createElement("canvas");
      this.off.width = PAL.VISIBLE_W;
      this.off.height = PAL.VISIBLE_H;
      this.offCtx = this.off.getContext("2d", { alpha: false });
      this.image = this.offCtx.createImageData(PAL.VISIBLE_W, PAL.VISIBLE_H);
      this.pix32 = new Uint32Array(this.image.data.buffer);
      this.aspect = "pal";
      this.integer = false;
      this.setCrop("full");
      this.setPalette("colodore");
      this.clear();
    }
    setCrop(name) {
      this.cropName = name in CROPS ? name : "full";
      this.crop = CROPS[this.cropName];
    }
    setPalette(name) {
      const p = PALETTES[name] || PALETTES.colodore;
      this.paletteName = name in PALETTES ? name : "colodore";
      this.pal32 = Uint32Array.from(p, (c) => (4278190080 | (c & 255) << 16 | c & 65280 | c >> 16 & 255) >>> 0);
    }
    clear() {
      this.pix32.fill(4278190080);
      this.offCtx.putImageData(this.image, 0, 0);
      this.blit();
    }
    draw(frame) {
      const pix = this.pix32, pal = this.pal32;
      for (let i = 0; i < frame.length; i++) pix[i] = pal[frame[i] & 15];
      this.offCtx.putImageData(this.image, 0, 0);
      this.blit();
    }
    blit() {
      const c = this.ctx, k = this.crop;
      c.imageSmoothingEnabled = false;
      c.drawImage(this.off, k.x, k.y, k.w, k.h, 0, 0, this.canvas.width, this.canvas.height);
    }
    // Ajusta el tamaño del canvas al espacio disponible (en px CSS), con la parte del cuadro que se muestra.
    layout(availW, availH) {
      const par = this.aspect === "pal" ? PAL_PIXEL_ASPECT : 1;
      const baseW = this.crop.w * par, baseH = this.crop.h;
      let scale = Math.min(availW / baseW, availH / baseH);
      if (this.integer && scale >= 1) scale = Math.floor(scale);
      scale = Math.max(scale, 0.5);
      const cssW = Math.floor(baseW * scale), cssH = Math.floor(baseH * scale);
      const dpr = window.devicePixelRatio || 1;
      this.canvas.style.width = cssW + "px";
      this.canvas.style.height = cssH + "px";
      this.canvas.width = Math.max(1, Math.round(cssW * dpr));
      this.canvas.height = Math.max(1, Math.round(cssH * dpr));
      this.blit();
      return { cssW, cssH, scale };
    }
  };

  // src/graphics/c64-loading.js
  var W = PAL.VISIBLE_W;
  var H = PAL.VISIBLE_H;
  var STRIPE_COLORS = { pilot: [6, 14], off: 0 };
  var FRAME_MS = { pilot: 20, data: 20, idle: 20 };
  var CALM_FRAME_MS = 400;
  var PAUSE_MS = 250;
  var PILOT_PULSE = 3.4;
  var SHORT_PULSE = 2.8;
  var LONG_PULSE = 5.2;
  var STEPS = [
    { phase: "piloto", ms: 250, mode: "pilot" },
    { phase: "datos", ms: 750, waitReady: true, mode: "data" },
    { phase: "listo", ms: Infinity, mode: "idle" }
  ];
  var LOADING_MS = STEPS[0].ms + STEPS[1].ms;
  var LoadingScreen = class {
    // animate: false deja la pantalla negra (opción apagada); calm: rayas lentas ("reducir movimiento"); ready: la
    // página ya cargó; seed: para repetir las mismas rayas.
    constructor({ animate = true, calm = false, ready = false, seed } = {}) {
      this.calm = calm;
      this.rng = (seed ?? Math.floor(Math.random() * 4294967295)) >>> 0 || 2654435769;
      this.frame = new Uint8Array(W * H);
      this.color = 0;
      this.edge = null;
      this.tick = -1;
      this.ready = ready;
      this.readyAt = ready ? -Infinity : null;
      this.step = -1;
      this.stepAt = 0;
      this.t0 = null;
      this.now = 0;
      this.lastNow = null;
      this.off = false;
      this.stopped = false;
      this.dirty = true;
      if (!animate) this.turnOff();
    }
    get phase() {
      return this.off ? "apagada" : this.step < 0 ? "piloto" : STEPS[this.step].phase;
    }
    // Terminó la carga (1 segundo de rayas, o enseguida con la opción apagada): ya puede arrancar el juego.
    get done() {
      return this.off || this.phase === "listo";
    }
    // La página terminó de cargar: las rayas de datos pueden terminar (cuando pasó su tiempo mínimo).
    markReady(now = this.now) {
      if (this.ready) return;
      this.ready = true;
      this.readyAt = now;
    }
    // Sin rayas: la pantalla queda negra hasta que empieza el juego.
    turnOff() {
      this.off = true;
      this.frame.fill(STRIPE_COLORS.off);
      this.dirty = true;
    }
    // Ya arrancó el juego: no se dibuja más.
    stop() {
      this.stopped = true;
    }
    // Avanza hasta el momento "now" (ms, el reloj de performance.now()). Devuelve true si el cuadro cambió (hay que
    // volver a dibujarlo); el cuadro queda en this.frame.
    update(now) {
      if (this.stopped) return false;
      if (this.lastNow !== null && this.t0 !== null && now - this.lastNow > PAUSE_MS) {
        const gap = now - this.lastNow - FRAME_MS.data;
        this.t0 += gap;
        this.stepAt += gap;
      }
      this.lastNow = now;
      this.now = now;
      if (!this.off) {
        if (this.t0 === null) {
          this.t0 = now;
          this.enterStep(0, now);
        }
        this.advance(now);
        const mode = STEPS[this.step].mode;
        const k = Math.floor((now - this.t0) / (this.calm ? CALM_FRAME_MS : FRAME_MS[mode]));
        if (k !== this.tick) {
          this.tick = k;
          this.stripes(mode, k);
          this.dirty = true;
        }
      }
      if (!this.dirty) return false;
      this.dirty = false;
      return true;
    }
    // ---------------- por dentro ----------------
    enterStep(i, at) {
      this.step = i;
      this.stepAt = at;
      this.tick = -1;
    }
    advance(now) {
      for (; ; ) {
        const st = STEPS[this.step];
        if (now - this.stepAt < st.ms || st.waitReady && !this.ready) return;
        const end = this.stepAt + st.ms;
        this.enterStep(this.step + 1, st.waitReady ? Math.max(end, this.readyAt) : end);
      }
    }
    rand() {
      let x = this.rng;
      x ^= x << 13;
      x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      this.rng = x;
      return x;
    }
    // Las rayas del cuadro número k: cada línea del cuadro, de un solo color.
    stripes(mode, k) {
      const f = this.frame;
      const g0 = k * PAL.LINES + PAL.VISIBLE_Y0;
      if (mode === "pilot") {
        for (let y = 0; y < H; y++) f.fill(STRIPE_COLORS.pilot[Math.floor((g0 + y) / PILOT_PULSE) & 1], y * W, y * W + W);
        return;
      }
      if (this.edge === null || this.edge < g0 - 2 * PAL.LINES || this.edge > g0 + 2 * PAL.LINES) this.edge = g0;
      let bits = 0, left = 0;
      for (let y = 0; y < H; y++) {
        const g = g0 + y;
        while (this.edge <= g) {
          if (!left) {
            bits = this.rand();
            left = 32;
          }
          const one = bits & 1;
          bits >>>= 1;
          left--;
          this.color = (this.color << 1 | one) & 15;
          this.edge += one ? LONG_PULSE : SHORT_PULSE;
        }
        f.fill(this.color, y * W, y * W + W);
      }
    }
  };

  // src/ui/screen.js
  var SETTINGS_KEY = "impossible-mission-c64.settings.v1";
  var SCREEN_DEFAULTS = {
    palette: "colodore",
    aspect: "pal",
    integer: false,
    border: "trim",
    intro: true,
    touchControls: "auto"
  };
  function touchWanted(s) {
    const v = s.touchControls || "auto";
    return v === "on" || v === "auto" && !!window.matchMedia?.("(pointer: coarse)").matches;
  }
  function trackViewportHeight() {
    const root = document.documentElement, vv = window.visualViewport;
    const set = () => root.style.setProperty("--app-h", `${Math.round(vv ? vv.height : window.innerHeight)}px`);
    set();
    vv?.addEventListener("resize", set);
    window.addEventListener("resize", set);
    window.addEventListener("orientationchange", () => setTimeout(set, 250));
  }
  function applyTouch(s) {
    document.body?.classList.toggle("touch-on", touchWanted(s));
  }
  function readStoredSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      return s && typeof s === "object" ? s : {};
    } catch {
      return {};
    }
  }
  function applyScreenSettings(renderer, s) {
    renderer.setPalette(s.palette);
    renderer.aspect = s.aspect;
    renderer.setCrop(s.border);
    renderer.integer = !!s.integer;
  }
  var prefersCalm = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function fitScreen(renderer) {
    const wrap = document.getElementById("screen-wrap"), stage = document.querySelector(".stage");
    const bar = document.getElementById("toolbar");
    if (!wrap || !stage) return null;
    if (document.fullscreenElement === wrap) return renderer.layout(window.innerWidth, window.innerHeight);
    const cs = getComputedStyle(wrap), st = getComputedStyle(stage);
    const gap = parseFloat(st.columnGap) || 8;
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const beside = st.flexDirection === "row";
    const inX = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight), inY = parseFloat(st.paddingTop) + parseFloat(st.paddingBottom);
    const availW = stage.clientWidth - inX - padX - (beside && bar ? bar.offsetWidth + gap : 0);
    const availH = stage.clientHeight - inY - padY - (!beside && bar ? bar.offsetHeight + gap : 0);
    const size = renderer.layout(Math.max(160, availW), Math.max(120, availH));
    wrap.style.width = `${size.cssW + padX}px`;
    wrap.style.height = `${size.cssH + padY}px`;
    stage.style.setProperty("--screen-spare", `${beside ? 0 : Math.max(0, Math.floor(availH - size.cssH))}px`);
    wrap.classList.add("is-sized");
    return size;
  }

  // src/ui/account.js
  var GSI_SRC = "https://accounts.google.com/gsi/client";
  var ACCOUNT_KEY = "impossible-mission-c64.account.v1";
  function decodeJwt(token) {
    const part = String(token || "").split(".")[1];
    if (!part) throw new Error("no es un token");
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function profileFromToken(token, clientId, now = Date.now()) {
    const p = decodeJwt(token);
    if (!p || !p.sub) throw new Error("el token no trae la cuenta");
    if (clientId && p.aud !== clientId) throw new Error("el token es de otra aplicación");
    if (!/^(https:\/\/)?accounts\.google\.com$/.test(p.iss || "")) throw new Error("el token no es de Google");
    if (p.exp && p.exp * 1e3 < now - 6e4) throw new Error("el token está vencido");
    const name = String(p.name || p.given_name || "Agente");
    return { sub: String(p.sub), name, first: String(p.given_name || name.split(" ")[0]), picture: p.picture ? String(p.picture) : null };
  }
  function localhostUrl(loc) {
    if (!/^https?:$/.test(loc.protocol) || !/^(127\.0\.0\.1|\[::1\])$/.test(loc.hostname)) return null;
    return `${loc.protocol}//localhost${loc.port ? ":" + loc.port : ""}${loc.pathname}${loc.search}${loc.hash}`;
  }
  function loadProfile() {
    try {
      const p = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || "null");
      return p && typeof p.sub === "string" ? p : null;
    } catch {
      return null;
    }
  }
  function storeProfile(p) {
    try {
      if (p) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(p));
      else localStorage.removeItem(ACCOUNT_KEY);
    } catch {
    }
  }
  function loadScript(src, timeout = 15e3) {
    return new Promise((ok, fail) => {
      if (window.google?.accounts?.id) {
        ok();
        return;
      }
      const s = document.createElement("script");
      const timer = setTimeout(() => fail(new Error("Google no respondió")), timeout);
      s.src = src;
      s.async = true;
      s.defer = true;
      s.onload = () => {
        clearTimeout(timer);
        ok();
      };
      s.onerror = () => {
        clearTimeout(timer);
        fail(new Error("no se pudo cargar el acceso de Google (¿un bloqueador de anuncios?)"));
      };
      document.head.appendChild(s);
    });
  }
  async function findClientId() {
    const meta = document.querySelector('meta[name="google-client-id"]')?.content?.trim();
    if (meta) return meta;
    try {
      const r = await fetch("api/config", { cache: "no-store" });
      if (!r.ok) return null;
      const cfg = await r.json();
      return typeof cfg.googleClientId === "string" && cfg.googleClientId.trim() ? cfg.googleClientId.trim() : null;
    } catch {
      return null;
    }
  }
  var Account = class {
    constructor({ onChange = () => {
    } } = {}) {
      this.onChange = onChange;
      this.profile = loadProfile();
      this.clientId = null;
      this.ready = false;
      this.reason = null;
      this.error = null;
      this.redirect = null;
      this.admin = false;
      this.onSession = null;
    }
    changed() {
      try {
        this.onChange(this);
      } catch {
      }
    }
    async init() {
      const server = this.profile ? this.checkServer() : null;
      if (!/^https?:$/.test(location.protocol)) {
        this.reason = "Para entrar con Google, abrí el juego desde el sitio o con npm start (no desde el archivo).";
        this.changed();
        return this;
      }
      this.clientId = await findClientId();
      if (!this.clientId) {
        this.reason = "Falta configurar el acceso con Google en el servidor (GOOGLE_CLIENT_ID, ver .env.example).";
        this.changed();
        return this;
      }
      this.redirect = localhostUrl(location);
      if (this.redirect) {
        this.reason = "Google acepta esta página en localhost: abrila ahí para entrar.";
        this.changed();
        return this;
      }
      try {
        await loadScript(GSI_SRC);
        window.google.accounts.id.initialize({
          client_id: this.clientId,
          callback: (r) => this.signedIn(r && r.credential),
          // Quien ya había entrado vuelve a entrar solo (Google no pregunta), para abrir la sesión del servidor.
          auto_select: !!this.profile,
          cancel_on_tap_outside: true,
          context: "signin",
          use_fedcm_for_prompt: true
        });
        this.ready = true;
        this.reason = null;
        if (server && await server === "none" && this.profile) {
          try {
            window.google.accounts.id.prompt();
          } catch {
          }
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
        const r = await fetch(path, body === void 0 ? { cache: "no-store", credentials: "same-origin" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
        return r.ok ? await r.json() : null;
      } catch {
        return null;
      }
    }
    async enterServer(token) {
      const yo = await this.server("api/entrar", { credential: token });
      if (!yo || !this.profile) return;
      this.admin = !!yo.admin;
      this.onSession?.();
      this.changed();
    }
    // Al volver: si el servidor todavía tiene la sesión de esta misma cuenta (y si es la del administrador).
    // 'ok' (la tiene), 'none' (no la tiene: hay que volver a entrar) o null (un servidor sin sesiones).
    async checkServer() {
      const yo = await this.server("api/yo");
      const admin = !!(yo && yo.admin && this.profile && yo.sub === this.profile.sub);
      if (admin !== this.admin) {
        this.admin = admin;
        this.changed();
      }
      if (!yo) return null;
      return yo.sesion && this.profile && yo.sub === this.profile.sub ? "ok" : "none";
    }
    // El botón oficial de Google, dibujado por Google en el elemento: el de "Acceder con Google" o, icon, sólo la G
    // (para el celular). En el tema oscuro de Google (filled_black), que va con la página.
    renderButton(el, { size = "medium", icon = false } = {}) {
      if (!el || !this.ready || !window.google?.accounts?.id) return false;
      el.innerHTML = "";
      window.google.accounts.id.renderButton(el, icon ? { type: "icon", theme: "filled_black", size, shape: "circle" } : { type: "standard", theme: "filled_black", size, text: "signin_with", shape: "pill", logo_alignment: "left", locale: "es-419" });
      return true;
    }
    signOut() {
      try {
        window.google?.accounts?.id?.disableAutoSelect();
      } catch {
      }
      this.server("api/salir", {});
      this.profile = null;
      this.admin = false;
      this.error = null;
      storeProfile(null);
      this.changed();
    }
  };

  // src/ui/account-view.js
  var escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var avatarHtml = (p) => {
    const initial = `<span class="account-initial" aria-hidden="true">${escapeHtml((p.first || p.name || "?").trim().charAt(0).toUpperCase() || "?")}</span>`;
    if (!p.picture) return `<span class="account-avatar">${initial}</span>`;
    return `<span class="account-avatar"><img src="${escapeHtml(p.picture)}" alt="" referrerpolicy="no-referrer"
    onerror="this.remove()">${initial}</span>`;
  };
  function createAccountView(account2, { openSaves = null } = {}) {
    const view = { account: account2, openSaves, onChange: null };
    let drawn = null;
    view.render = () => {
      for (const el of document.querySelectorAll("[data-admin]")) el.classList.toggle("d-none", !account2.admin);
      const box = document.getElementById("account-area"), mini = document.getElementById("account-mini");
      const p = account2.profile;
      const key = p ? `cuenta:${p.sub}:${p.name}:${p.picture}` : account2.ready ? "google" : "nada";
      if (key === drawn) return;
      drawn = key;
      if (box) {
        if (p) {
          box.innerHTML = `<span class="account-chip" title="${escapeHtml(p.name)}">${avatarHtml(p)}<span class="account-name">${escapeHtml(p.name)}</span></span>
          <button type="button" class="btn btn-sm btn-outline-light account-out" data-signout>Salir</button>`;
        } else if (account2.ready) {
          box.innerHTML = '<div class="account-google"></div>';
          account2.renderButton(box.firstElementChild, { size: "medium" });
        } else box.innerHTML = "";
      }
      if (mini) {
        if (p) {
          mini.innerHTML = `<button type="button" class="account-mini" data-open-saves aria-label="${escapeHtml(p.name)}: tus partidas">
          ${avatarHtml(p)}<span class="account-mini-name">${escapeHtml(p.first)}</span></button>`;
        } else if (account2.ready) {
          mini.innerHTML = '<div class="account-google-icon"></div>';
          account2.renderButton(mini.firstElementChild, { size: "medium", icon: true });
        } else mini.innerHTML = "";
      }
    };
    document.addEventListener("click", (e) => {
      const t = e.target.closest?.("[data-signout], [data-open-saves]");
      if (!t) return;
      if (t.matches("[data-signout]")) account2.signOut();
      else view.openSaves?.();
    });
    account2.onChange = () => {
      view.render();
      view.onChange?.();
    };
    view.render();
    return view;
  }

  // src/ui/presence.js
  var KEY = "impossible-mission-c64.visitante.v1";
  var EVERY = 3e4;
  var randomId = () => crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  function visitorId() {
    try {
      let id = localStorage.getItem(KEY);
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id || "")) {
        id = randomId();
        localStorage.setItem(KEY, id);
      }
      return id;
    } catch {
      return randomId();
    }
  }
  function startPresence({ playing = () => false } = {}) {
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== "function") return null;
    const visitor = visitorId();
    let session = randomId(), opened = performance.now(), stopped = false, timer = 0;
    const zone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
      } catch {
        return null;
      }
    })();
    const mobile = matchMedia("(pointer: coarse)").matches;
    const send = (extra = {}, keepalive = false) => {
      if (stopped) return;
      const visible = document.visibilityState === "visible";
      const body = JSON.stringify({
        sesion: session,
        visitante: visitor,
        zona: zone,
        idioma: navigator.language || null,
        celular: mobile,
        visible,
        jugando: visible && !!playing(),
        abierta: Math.round((performance.now() - opened) / 1e3),
        ...extra
      });
      fetch("api/ping", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive, credentials: "same-origin" }).then((r) => {
        if (r.status === 404 || r.status === 405) stop();
      }).catch(() => {
      });
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        send();
        schedule();
      }, EVERY);
    };
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
    };
    const now = () => {
      send();
      schedule();
    };
    document.addEventListener("visibilitychange", now);
    window.addEventListener("pagehide", () => send({ fin: true }, true));
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) {
        session = randomId();
        opened = performance.now();
        now();
      }
    });
    setTimeout(now, 1500);
    return { now, stop, get session() {
      return session;
    }, visitor };
  }

  // src/loader.js
  var account = new Account();
  var accountView = createAccountView(account);
  account.init().catch(() => {
  });
  var presence = startPresence({ playing: () => {
    const app = window.impossibleMission;
    return !!(app && app.machine && !app.paused);
  } });
  account.onSession = () => presence?.now();
  var canvas = document.getElementById("screen");
  if (canvas) {
    const s = { ...SCREEN_DEFAULTS, ...readStoredSettings() };
    const renderer = new CanvasRenderer(canvas);
    applyScreenSettings(renderer, s);
    trackViewportHeight();
    applyTouch(s);
    const intro = new LoadingScreen({ animate: s.intro !== false, calm: prefersCalm() });
    const size = fitScreen(renderer);
    if (intro.update(performance.now())) renderer.draw(intro.frame);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (intro.update(performance.now())) renderer.draw(intro.frame);
    };
    raf = requestAnimationFrame(loop);
    const onResize = () => fitScreen(renderer);
    window.addEventListener("resize", onResize);
    const play = document.getElementById("btn-play");
    const want = (e) => {
      if (boot.handedOffAt) return;
      if (e.type === "keydown" && e.code !== "Enter" && e.code !== "NumpadEnter") return;
      boot.wantStart = true;
      play?.classList.add("is-loading");
      play?.setAttribute("aria-label", "Cargando el juego…");
      const status = document.getElementById("status");
      if (status) status.textContent = "Cargando el juego… arranca solo apenas termine.";
    };
    play?.addEventListener("click", want);
    window.addEventListener("keydown", want);
    const boot = window.impossibleMissionBoot = {
      renderer,
      intro,
      account,
      accountView,
      sizedAt: performance.now(),
      firstSize: size && { w: size.cssW, h: size.cssH },
      // La interfaz ya cargó: sigue ella con las rayas, en su propio bucle.
      handOff() {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        play?.removeEventListener("click", want);
        window.removeEventListener("keydown", want);
        intro.markReady(performance.now());
        this.handedOffAt = performance.now();
        return { renderer, intro, account, accountView };
      }
    };
  }
})();
