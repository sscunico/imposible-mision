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
  var FRAME_MS = { pilot: 20, data: 20, idle: 100 };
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
      if (mode !== "data") {
        for (let y = 0; y < H; y++) f.fill(STRIPE_COLORS.pilot[Math.floor((g0 + y) / PILOT_PULSE) & 1], y * W, y * W + W);
        return;
      }
      if (this.edge === null || this.edge < g0 - 2 * PAL.LINES) this.edge = g0;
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
    wrap.classList.add("is-sized");
    return size;
  }

  // src/loader.js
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
        return { renderer, intro };
      }
    };
  }
})();
