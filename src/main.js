// Interfaz web de Impossible Mission (C64). Motor: emulación del código máquina original (núcleo 6510 + VIC-II +
// CIA + SID propios). El juego arranca desde la imagen de la máquina en su inicialización ($38D2), derivada del
// D64 original por tools/entry.mjs; desde ahí no usa ninguna ROM del C64 (salvo 36 glifos que vienen en la imagen).

import ENTRY from './data/entry-image.json' with { type: 'json' };
import { bootFromEntryImage, randomPhase } from './machine/boot.js';
import { CPU_HZ } from './machine/c64.js';
import { CanvasRenderer } from './graphics/canvas-renderer.js';
import { LoadingScreen } from './graphics/c64-loading.js';
import { SETTINGS_KEY, SCREEN_DEFAULTS, applyScreenSettings, applyTouch, touchWanted, fitScreen, prefersCalm } from './ui/screen.js';
import { TouchControls, TouchKeyboard } from './ui/touch.js';
import { WebAudioOut } from './audio/web-audio-out.js';
import { PcKeyboard, JOY_ACTIONS, readGamepadBits } from './input/pc-keyboard.js';
import { disasmAt } from './debug/disasm6502.js';
import { applyMods } from './game/mods.js';
import { stepAndOrient, PIECE_LIST, PIECE_RECORDS } from './game/pieces.js';
import { installExpansion, summary as towerSummary, WORLD_ROWS } from './game/expansion.js';
import { installAndroid } from './game/android.js';
import { installCast } from './game/cast.js';
import { installCrew } from './game/crew.js';
import { installTerminal } from './game/terminal.js';
import { installFreedom } from './game/freedom.js';
import { installKeys } from './game/keys.js';
import { installTalk, TALK_NAMES } from './game/talk.js';
import { installSplitFix } from './game/split-fix.js';
import { canSave, snapshot, restore, describe as describeSave } from './game/savegame.js';
import { Account } from './ui/account.js';
import { createAccountView, avatarHtml, escapeHtml } from './ui/account-view.js';
import { SaveStore, SLOTS } from './ui/saves.js';

const $ = window.jQuery;
const bs = window.bootstrap;

// El juego sólo usa el joystick del puerto 2 (más RESTORE y RUN/STOP): flechas, numérico y fuego en Ctrl/Espacio.
// Hablar (la charla con los personajes, src/game/talk.js: no es del juego original): la H.
const DEFAULT_BINDINGS = {
  up: ['ArrowUp', 'Numpad8'], down: ['ArrowDown', 'Numpad2'], left: ['ArrowLeft', 'Numpad4'],
  right: ['ArrowRight', 'Numpad6'], fire: ['ControlLeft', 'ControlRight', 'Space', 'Numpad0'], talk: ['KeyH'], map: ['KeyM'],
};
// Modificaciones pedidas por el usuario (no son del juego original); ver src/game/mods.js.
const DEFAULTS = {
  ...SCREEN_DEFAULTS,   // paleta, proporción, borde, escala entera y la carga con rayas al abrir (src/ui/screen.js)
  sound: true, volume: 80, voiceHD: true, showFps: true, debug: false, bindings: DEFAULT_BINDINGS,
  // Las modificaciones (no son del original) de entrada: prendidas, salvo los robots que no matan y el tiempo infinito
  // (los robots atacan y el reloj corre), las llaves y su truco (el mapa completo).
  noRobotDeath: false, infiniteTime: false, spanishTexts: true, spanishSpeech: true,
  expansion: true, exitRule: 'cards', android: true, cast: true, terminal: true, freeCodes: true, keys: false, keysCheat: false,
  talk: true,
};
const MOD_SWITCHES = {
  '#opt-no-robot-death': 'noRobotDeath', '#opt-infinite-time': 'infiniteTime',
  '#opt-spanish-texts': 'spanishTexts', '#opt-spanish-speech': 'spanishSpeech', '#opt-expansion': 'expansion',
  '#opt-android': 'android', '#opt-cast': 'cast', '#opt-terminal': 'terminal', '#opt-free-codes': 'freeCodes',
  '#opt-keys': 'keys', '#opt-keys-cheat': 'keysCheat', '#opt-talk': 'talk',
};
// Las opciones que cambian la partida (las modificaciones): van con cada partida guardada y se reponen al cargarla.
const SAVE_SETTINGS = [...Object.values(MOD_SWITCHES), 'exitRule'];
const EXIT_RULES = { cards: 'aparece al armar las 9 tarjetas', pieces: 'aparece al encontrar las 36 piezas',
  always: 'está abierta desde el principio' };
const ACTION_LABELS = { up: 'Arriba', down: 'Abajo', left: 'Izquierda', right: 'Derecha', fire: 'Fuego', talk: 'Hablar', map: 'Mapa (truco de las llaves)' };
// Las acciones que se pueden asignar a una tecla: las del joystick y hablar.
const ACTIONS = [...JOY_ACTIONS, 'talk', 'map'];
const DEATHS = { 0: '—', 1: 'robot, rayo u orbe', 2: 'caída', 3: 'muerte durante una acción', 0xFF: 'tiempo agotado' };
// Los nombres de los personajes (para los avisos de abajo).
const NAMES = { centinela: 'Centinela', tuerca: 'Tuerca', nabla: 'Nabla', pico: 'Pico', chaveta: 'Chaveta', bulon: 'Bulón',
  clavija: 'Clavija', remache: 'Remache', tornillo: 'Tornillo', perno: 'Perno' };
const nameList = list => (list.length > 1 ? list.slice(0, -1).map(w => NAMES[w]).join(', ') + ' y ' + NAMES[list[list.length - 1]] : NAMES[list[0]] || '');

const hex = (v, n = 2) => '$' + v.toString(16).toUpperCase().padStart(n, '0');
const bcd = v => v.toString(16).padStart(2, '0');
// Una computadora: el puntero principal es un mouse o un trackpad (no un dedo).
const isDesktop = () => !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null') || {};
    // Una sola vez: las modificaciones como vienen de entrada (DEFAULTS); después, lo que elija el jugador queda guardado.
    if (!s.modsV5) { for (const k of Object.values(MOD_SWITCHES)) s[k] = DEFAULTS[k]; s.exitRule = DEFAULTS.exitRule; s.modsV5 = true; }
    return { ...DEFAULTS, ...s, bindings: { ...DEFAULT_BINDINGS, ...(s.bindings || {}) } };
  } catch {
    return { ...DEFAULTS, bindings: { ...DEFAULT_BINDINGS } };
  }
}

// Las últimas bienvenidas de Elvin (comienzo, remate y ánimo), para que en la próxima partida diga otra cosa, también
// después de cerrar la página (src/game/speech.js).
const WELCOME_KEY = 'impossible-mission-c64.welcome.v1';
function loadWelcomeHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(WELCOME_KEY) || 'null');
    if (h && typeof h === 'object') return { a: h.a || [], b: h.b || [], mood: h.mood || [] };
  } catch { /* sin almacenamiento */ }
  return { a: [], b: [], mood: [] };
}

function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* sin almacenamiento: se ignora */ }
}

function keyLabel(code) {
  const names = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ControlLeft: 'Ctrl izq.', ControlRight: 'Ctrl der.',
    ShiftLeft: 'Shift izq.', ShiftRight: 'Shift der.', AltLeft: 'Alt izq.', AltRight: 'Alt der.', Space: 'Espacio',
    Enter: 'Enter', Tab: 'Tab', Backspace: 'Retroceso', Escape: 'Esc',
  };
  if (names[code]) return names[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

class App {
  constructor() {
    this.settings = loadSettings();
    this.machine = null;
    this.paused = false;
    this.capture = null;
    this.lastTs = 0;
    this.cycleBudget = 0;
    this.lastDrawn = -1;
    this.metrics = { t: 0, frames: 0, cycles: 0, draws: 0, emuMs: 0 };
    this.padName = null;
    this.mods = null;
    this.orientRequest = null;   // pedido del botón "Orientar piezas" que espera un punto seguro (src/game/pieces.js)
    this.orientUsed = false;
    this.intro = null;           // las rayas de carga al estilo C64 (src/graphics/c64-loading.js), hasta que arranca el juego
    this.autoStartedAt = null;   // cuándo arrancó solo, al terminar las rayas (performance.now())
    // IA de la terminal: sólo con la página servida por tools/serve.mjs (npm start), que guarda la clave de la API.
    // Las terminales sin IA (como el Commodore 64: lo que no es un comando dice "?SYNTAX  ERROR"). ELVIN, la IA, queda
    // en el código (httpAI, tools/terminal-ai.mjs) pero apagado.
    this.terminalAI = null;
    this.welcomeHistory = loadWelcomeHistory();
    // La cuenta de Google y las partidas guardadas en este navegador (src/ui/account.js, src/ui/saves.js).
    this.account = null;         // (la arma build/loader.js, para que el botón esté desde el principio; ver init)
    this.accountView = null;
    this.saves = new SaveStore();
    this.savesPaused = false;    // la ventana de partidas pausó el juego (y lo sigue al cerrarse)
  }

  init() {
    // La pantalla ya la armó build/loader.js (src/loader.js) antes de que cargara esto: con su tamaño final y las rayas
    // de carga andando. Acá se sigue con las dos; si el cargador no estaba, se arman ahora.
    const loader = window.impossibleMissionBoot;
    const boot = loader?.handOff?.();
    this.renderer = boot?.renderer || new CanvasRenderer($('#screen')[0]);
    this.intro = boot?.intro || this.newIntro();
    this.audio = new WebAudioOut();
    this.keyboard = new PcKeyboard(null, this.settings.bindings);
    this.applySettingsToUi();
    this.bindUi();
    this.initTooltips();
    this.setupTouch();
    // La cuenta: la arrancó el cargador (src/loader.js); si no estaba, se arranca acá.
    this.account = boot?.account || new Account();
    this.accountView = boot?.accountView || createAccountView(this.account);
    if (!boot?.account) this.account.init().catch(() => {});
    this.accountView.openSaves = () => { this.hideTooltips(); bs.Modal.getOrCreateInstance($('#saves-modal')[0]).show(); };
    this.accountView.onChange = () => { if ($('#saves-modal').hasClass('show')) this.renderSaves(); };
    this.accountView.render();
    this.layout();
    $(window).on('resize', () => this.layout());
    // Ctrl+V (o pegar del menú del navegador) con una terminal abierta: el texto entra en la terminal.
    $(document).on('paste', e => {
      const term = this.mods?.terminal, field = e.target;
      if (!term?.active || (field && /^(INPUT|TEXTAREA|SELECT)$/.test(field.tagName))) return;
      const text = e.originalEvent?.clipboardData?.getData('text');
      if (text) { e.preventDefault(); term.pasteText(text); }
    });
    // El espacio de la pantalla cambia también al girar el celular, al abrir el menú plegable o al cambiar la barra.
    if (window.ResizeObserver) new ResizeObserver(() => this.layout()).observe($('.stage')[0]);
    $(document).on('fullscreenchange', () => { this.layout(); this.updateButtons(); });
    requestAnimationFrame(() => this.frame());
    this.setStatus('Apretá el botón de play del medio de la pantalla (o Enter) para empezar a jugar.');
    // El navegador no deja sonar hasta que se toque una tecla o se haga clic: si eso pasa durante las rayas, el sonido
    // queda habilitado y el juego suena desde el principio cuando arranca solo.
    $(window).one('pointerdown keydown', () => { if (!this.machine) this.audio.start().catch(() => {}); });
    // index.html?autostart arranca sin esperar las rayas (el sonido se habilita con la primera interacción).
    if (/[?&#]autostart\b/.test(location.search + location.hash)) this.start();
    // Se tocó play (o Enter) mientras cargaba: arranca ya (el botón seguía girando).
    else if (loader?.wantStart) this.playNow();
  }

  // PEGAR del teclado del celular: lee el portapapeles (el navegador puede pedir permiso; sin HTTPS no se puede).
  async pasteFromClipboard() {
    const term = this.mods?.terminal;
    if (!term?.active) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!term.pasteText(text)) this.setStatus('No hay texto para pegar en el portapapeles.');
    } catch {
      this.setStatus('El navegador no dejó leer el portapapeles (hace falta permiso, y que la página sea HTTPS).');
    }
  }

  // El botón de play: mientras arranca la partida (unos instantes) se vuelve una ruedita que gira; después se va.
  playNow() {
    if (this.machine) return;
    $('#btn-play').addClass('is-loading').attr('aria-label', 'Cargando el juego…');
    this.audio.start().catch(() => {});   // (dentro del toque: Safari sólo deja habilitar el sonido acá)
    requestAnimationFrame(() => requestAnimationFrame(() => { this.start(); this.focusScreen(); }));
  }

  // Rayas de carga nuevas (si el cargador no estaba, o al volver a prender la opción antes de empezar).
  newIntro() {
    return new LoadingScreen({ animate: this.settings.intro, calm: prefersCalm(), ready: true });
  }

  // ---------------- interfaz ----------------
  // Tooltips de Bootstrap: los botones de la barra muestran su nombre, qué hacen y su tecla (data-tip, con HTML). Van
  // sobre un <span> alrededor del botón para que también se vean con el botón deshabilitado. Salen a la izquierda
  // de la columna de botones o arriba de la fila (pantallas angostas).
  initTooltips() {
    const placement = () => (this.toolbarBeside() ? 'left' : 'top');
    $('[data-tip]').each((_, el) => bs.Tooltip.getOrCreateInstance(el, {
      title: el.dataset.tip, html: true, placement, trigger: 'hover', container: 'body',
    }));
    $('[data-bs-toggle="tooltip"]').each((_, el) => bs.Tooltip.getOrCreateInstance(el, { trigger: 'hover', html: true }));
  }

  hideTooltips() {
    $('[data-tip], [data-bs-toggle="tooltip"]').each((_, el) => bs.Tooltip.getInstance(el)?.hide());
  }

  // ¿La barra está al lado de la pantalla (columna) o abajo (fila)?
  toolbarBeside() {
    const stage = $('.stage')[0];
    return !!stage && getComputedStyle(stage).flexDirection === 'row';
  }

  // Cambia el nombre de un botón (para lectores de pantalla) y su tooltip.
  setTip(sel, label, detail) {
    const btn = $(sel)[0], tip = btn && btn.closest('[data-tip]');
    if (!btn || !tip) return;
    const html = `<strong>${label}</strong>${detail ? '<br>' + detail : ''}`;
    btn.setAttribute('aria-label', label);
    $(btn).find('.label').text(label);
    if (tip.dataset.tip === html) return;
    tip.dataset.tip = html;
    bs.Tooltip.getInstance(tip)?.setContent({ '.tooltip-inner': html });
  }

  applySettingsToUi() {
    const s = this.settings;
    $('#opt-palette').val(s.palette);
    $('#opt-aspect').val(s.aspect);
    $('#opt-border').val(s.border);
    $('#opt-integer').prop('checked', s.integer);
    $('#opt-fps').prop('checked', s.showFps);
    $('#opt-intro').prop('checked', s.intro);
    for (const [sel, opt] of Object.entries(MOD_SWITCHES)) $(sel).prop('checked', s[opt]);
    $('#opt-exit-rule').val(s.exitRule).prop('disabled', !s.expansion);
    $('#opt-android').prop('disabled', !s.expansion);
    $('#opt-cast').prop('disabled', !s.expansion || !s.android);
    $('#opt-keys').prop('disabled', !s.expansion || !s.android);
    $('#opt-keys-cheat').prop('disabled', !s.expansion || !s.android || !s.keys);
    $('#opt-talk').prop('disabled', !s.expansion || !s.android || !s.cast);
    $('#opt-free-codes').prop('disabled', !s.terminal);
    $('#volume, #opt-volume').val(s.volume);
    $('#opt-voice-hd').prop('checked', s.voiceHD);
    applyScreenSettings(this.renderer, s);
    this.audio.setEnabled(s.sound);
    this.audio.setVolume(s.volume / 100);
    $('#fps').toggleClass('d-none', !s.showFps);
    if (s.debug) bs.Offcanvas.getOrCreateInstance($('#debug-panel')[0]).show();
    this.updateButtons();
  }

  bindUi() {
    const after = fn => async e => { this.hideTooltips(); await fn(e); this.focusScreen(); };
    $('#btn-start').on('click', () => { this.hideTooltips(); this.playNow(); });
    // El botón de "play" en el medio de la pantalla: el juego no arranca solo, empieza con él.
    $('#btn-play').on('click', () => this.playNow());
    $('#btn-pause').on('click', after(() => this.togglePause()));
    // Reiniciar pregunta antes: se pierde la partida que no se guardó.
    $('#btn-reset').on('click', after(() => {
      if (window.confirm('¿Seguro que querés reiniciar la partida? Se pierde lo que no guardaste.')) this.boot();
    }));
    $('#btn-restore').on('click', after(() => this.machine?.pressRestore()));
    $('#btn-orient').on('click', after(() => this.requestOrient()));
    $('#btn-talk').on('click', after(() => this.talkKey()));
    $('#btn-map').on('click', after(() => this.mapKey()));
    $('#btn-touch').on('click', after(() => this.toggleTouch()));
    $('#btn-fullscreen').on('click', after(() => this.toggleFullscreen()));
    $('#btn-sound').on('click', after(() => {
      this.settings.sound = !this.settings.sound;
      this.audio.setEnabled(this.settings.sound);
      this.save();
    }));
    // Depuración: panel lateral que no tapa el juego (se puede seguir jugando); queda guardado si estaba abierto.
    $('#btn-debug').on('click', () => bs.Offcanvas.getOrCreateInstance($('#debug-panel')[0]).toggle());
    $('#debug-panel').on('shown.bs.offcanvas', () => { this.settings.debug = true; this.save(); })
      .on('hidden.bs.offcanvas', () => { this.settings.debug = false; this.save(); this.focusScreen(); });
    $('#options-panel').on('hidden.bs.offcanvas', () => {
      if (this.modsDirty && this.machine) { this.modsDirty = false; this.boot(); }
      this.focusScreen();
    });
    // Menú plegable (celular): se cierra al elegir algo.
    $('#main-menu').on('click', '.nav-link', () => { if ($('.navbar-toggler').is(':visible')) bs.Collapse.getInstance($('#main-menu')[0])?.hide(); });
    // Volumen: en la barra y en Opciones (en pantallas chicas la barra no lo muestra); los dos van juntos.
    $('#volume, #opt-volume').on('input', e => {
      this.settings.volume = Number(e.target.value);
      $('#volume, #opt-volume').not(e.target).val(this.settings.volume);
      this.audio.setVolume(this.settings.volume / 100);
      this.save(false);
    });
    // Las voces claras (src/audio/sid6581.js: el canal de voz aparte) o como en el C64: se cambia en el acto.
    $('#opt-voice-hd').on('change', e => {
      this.settings.voiceHD = e.target.checked;
      if (this.machine) this.machine.voiceHD = e.target.checked;
      this.save();
    });
    $('#opt-palette').on('change', e => { this.settings.palette = e.target.value; this.renderer.setPalette(e.target.value); this.redraw(); this.save(); });
    $('#opt-aspect').on('change', e => { this.settings.aspect = e.target.value; this.renderer.aspect = e.target.value; this.layout(); this.save(); });
    $('#opt-border').on('change', e => { this.settings.border = e.target.value; this.renderer.setCrop(e.target.value); this.layout(); this.save(); });
    $('#opt-integer').on('change', e => { this.settings.integer = e.target.checked; this.renderer.integer = e.target.checked; this.layout(); this.save(); });
    $('#opt-fps').on('change', e => { this.settings.showFps = e.target.checked; $('#fps').toggleClass('d-none', !e.target.checked); this.save(); });
    // Rayas de carga al abrir la página: apagarlas deja la pantalla negra; prenderlas antes de empezar las vuelve a mostrar.
    $('#opt-intro').on('change', e => {
      this.settings.intro = e.target.checked;
      if (!this.machine) {
        if (e.target.checked) this.intro = this.newIntro(); else this.intro?.turnOff();
      }
      this.save();
    });
    $(Object.keys(MOD_SWITCHES).join(', ') + ', #opt-exit-rule').on('change', () => {
      for (const [sel, opt] of Object.entries(MOD_SWITCHES)) this.settings[opt] = $(sel).prop('checked');
      const rule = $('#opt-exit-rule').val();
      this.settings.exitRule = EXIT_RULES[rule] ? rule : 'cards';
      $('#opt-exit-rule').prop('disabled', !this.settings.expansion);
      $('#opt-android').prop('disabled', !this.settings.expansion);
      $('#opt-cast').prop('disabled', !this.settings.expansion || !this.settings.android);
      $('#opt-keys').prop('disabled', !this.settings.expansion || !this.settings.android);
      $('#opt-keys-cheat').prop('disabled', !this.settings.expansion || !this.settings.android || !this.settings.keys);
      $('#opt-talk').prop('disabled', !this.settings.expansion || !this.settings.android || !this.settings.cast);
      $('#opt-free-codes').prop('disabled', !this.settings.terminal);
      this.save();
      // Con la partida en marcha, se aplican al cerrar el panel (una partida nueva con lo elegido).
      if (this.machine) { this.modsDirty = true; this.setStatus('Cambio guardado: se aplica al cerrar Opciones (partida nueva).'); }
    });

    // partidas guardadas (con la cuenta de Google): con la ventana abierta el juego espera.
    $('#btn-saves').on('click', () => { this.hideTooltips(); bs.Modal.getOrCreateInstance($('#saves-modal')[0]).show(); });
    $('#saves-modal').on('show.bs.modal', () => {
      this.savesPaused = !!this.machine && !this.paused;
      if (this.savesPaused) this.togglePause();
      this.renderSaves();
    });
    $('#saves-modal').on('hidden.bs.modal', () => {
      if (this.savesPaused && this.paused) this.togglePause();
      this.savesPaused = false;
      this.focusScreen();
    });
    $('#saves-list').on('click', '[data-save]', e => this.saveGame(Number($(e.currentTarget).data('save'))));
    $('#saves-list').on('click', '[data-load]', e => this.loadGame(Number($(e.currentTarget).data('load'))));
    $('#saves-list').on('click', '[data-delete]', e => this.deleteSave(Number($(e.currentTarget).data('delete'))));

    // controles
    $('#controls-modal').on('show.bs.modal', () => this.renderBindings());
    $('#controls-modal').on('hidden.bs.modal', () => { this.capture = null; this.focusScreen(); });
    $('#bindings').on('click', '[data-assign]', e => {
      this.capture = $(e.currentTarget).data('assign');
      this.renderBindings();
    });
    $('#btn-bindings-reset').on('click', () => {
      this.settings.bindings = JSON.parse(JSON.stringify(DEFAULT_BINDINGS));
      this.keyboard.setBindings(this.settings.bindings);
      this.capture = null;
      this.renderBindings();
      this.save();
      this.updateTalkKey();
    });
    // La charla (src/game/talk.js): con el menú abierto, un clic o un toque en una opción la elige.
    $('#screen').on('pointerdown', e => {
      const talk = this.mods?.talk;
      if (!talk?.active || !this.machine) return;
      const r = e.currentTarget.getBoundingClientRect(), k = this.renderer.crop;
      if (!r.width || !r.height) return;
      const fx = k.x + (e.clientX - r.left) / r.width * k.w, fy = k.y + (e.clientY - r.top) / r.height * k.h;
      if (talk.click(fx, fy)) { e.preventDefault(); this.lastTalkDrawn = -1; }
    });

    // teclado
    $(window).on('keydown', e => this.onKeyDown(e.originalEvent));
    $(window).on('keyup', e => this.onKeyUp(e.originalEvent));
    $(window).on('blur', () => this.keyboard.reset());
    $(document).on('visibilitychange', () => { if (document.hidden) this.keyboard.reset(); });
    $('#screen-wrap').on('mousedown', () => this.focusScreen());
  }

  save(updateUi = true) {
    saveSettings(this.settings);
    if (updateUi) this.updateButtons();
  }

  focusScreen() {
    if (!$('.modal.show, #options-panel.show').length) $('#screen-wrap')[0].focus({ preventScroll: true });
  }

  updateButtons() {
    const started = !!this.machine;
    $('#btn-start').prop('disabled', started);
    $('#btn-play').toggleClass('d-none', started);
    if (started) $('#btn-play').removeClass('is-loading').attr('aria-label', 'Jugar');
    $('#btn-pause').prop('disabled', !started);
    $('#btn-reset').prop('disabled', !started);
    $('#btn-restore').prop('disabled', !started);
    $('#btn-orient').prop('disabled', !started);
    $('#btn-talk').prop('disabled', !started || !this.mods?.talk);
    $('#btn-map').prop('disabled', !started || !this.mods?.keys?.cheat);
    this.setTip('#btn-pause', this.paused ? 'Reanudar' : 'Pausa',
      this.paused ? 'Sigue el juego. Tecla <span class="kbd">Pausa</span>.' : 'Detiene el juego y el sonido. Tecla <span class="kbd">Pausa</span>.');
    $('#btn-pause .ico-pause').toggleClass('d-none', this.paused);
    $('#btn-pause .ico-play').toggleClass('d-none', !this.paused);
    this.setTip('#btn-sound', this.settings.sound ? 'Sonido: sí' : 'Sonido: no',
      this.settings.sound ? 'Silencia el sonido.' : 'Activa el sonido.');
    $('#btn-sound').toggleClass('active', this.settings.sound);
    $('#btn-sound .ico-sound').toggleClass('d-none', !this.settings.sound);
    $('#btn-sound .ico-mute').toggleClass('d-none', this.settings.sound);
    $('#btn-debug').toggleClass('active', this.settings.debug);
    this.setTip('#btn-fullscreen', document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa',
      document.fullscreenElement ? 'Vuelve a la página.' : 'Sólo la pantalla del juego. Otra vez (o <span class="kbd">Esc</span>) para salir.');
  }

  setStatus(text) { $('#status').text(text); }

  renderBindings() {
    const rows = ACTIONS.map(a => {
      const keys = (this.settings.bindings[a] || []).map(k => `<span class="badge text-bg-secondary me-1">${keyLabel(k)}</span>`).join('');
      const waiting = this.capture === a;
      return `<tr><th scope="row">${ACTION_LABELS[a]}</th><td>${keys || '<span class="text-secondary">sin asignar</span>'}</td>
        <td class="text-end"><button type="button" class="btn btn-sm ${waiting ? 'btn-warning' : 'btn-outline-light'}" data-assign="${a}">
        ${waiting ? 'Presioná una tecla…' : 'Asignar'}</button></td></tr>`;
    }).join('');
    $('#bindings').html(rows);
    $('#gamepad-status').text(this.padName ? `Gamepad detectado: ${this.padName}` : 'Sin gamepad detectado (conectalo y apretá un botón).');
  }

  // ---------------- teclado ----------------
  onKeyDown(e) {
    if (this.capture) {
      e.preventDefault();
      if (e.code !== 'Escape') {
        this.settings.bindings[this.capture] = [e.code];
        this.keyboard.setBindings(this.settings.bindings);
        this.save();
        this.updateTalkKey();
      }
      this.capture = null;
      this.renderBindings();
      return;
    }
    if ($('.modal.show, #options-panel.show, #options-panel.showing').length) return;
    // Sólo los campos donde se escribe texto se quedan con las teclas: si el foco quedó en el volumen (después de
    // moverlo con el mouse) o en un interruptor, el teclado sigue manejando el juego y la terminal.
    const field = e.target;
    if (field && (/^(SELECT|TEXTAREA)$/.test(field.tagName)
      || (field.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit|reset)$/i.test(field.type)))) return;
    if (e.code === 'Pause') { e.preventDefault(); this.togglePause(); return; }
    if (e.code === 'F9') { e.preventDefault(); if (!e.repeat) this.requestOrient(); return; }
    // Antes de empezar, Enter arranca el juego (también en medio de las rayas de carga). En un botón o un enlace, Enter
    // es de ellos.
    if (!this.machine && (e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat
      && !e.target?.closest?.('button, a, [role="button"]')) {
      e.preventDefault();
      this.playNow();
      return;
    }
    if (!this.machine || this.paused) return;
    // Terminal estilo Commodore 64 abierta: las teclas escriben comandos (RePág sigue siendo RESTORE).
    const term = this.mods?.terminal;
    if (term?.active && e.code !== 'PageUp') {
      if (term.key(e)) e.preventDefault();
      return;
    }
    // La charla con los personajes (src/game/talk.js): con el menú abierto las teclas eligen (flechas o W/S y Enter,
    // fuego o el número; Esc, Retroceso o la tecla de hablar cierran); si no, la tecla de hablar lo abre.
    const talk = this.mods?.talk;
    if (talk) {
      const has = a => (this.settings.bindings[a] || []).includes(e.code);
      if (talk.active) {
        e.preventDefault();
        const cmd = has('talk') || e.code === 'Escape' || e.code === 'Backspace' ? 'close'
          : has('up') || e.code === 'KeyW' ? 'up' : has('down') || e.code === 'KeyS' ? 'down'
          : has('fire') || /^(Enter|NumpadEnter|Space)$/.test(e.code) ? 'ok' : /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : null;
        if (cmd !== null && (!e.repeat || cmd === 'up' || cmd === 'down')) talk.key(cmd);
        return;
      }
      if (has('talk')) { e.preventDefault(); if (!e.repeat) this.talkKey(); return; }
    }
    // El mapa del truco de las llaves (src/game/keys.js): aparece o desaparece.
    if (this.mods?.keys?.cheat && (this.settings.bindings.map || []).includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) this.mapKey();
      return;
    }
    // Las combinaciones de números (src/game/android.js CODES): por ahora sólo en la computadora (con mouse o trackpad);
    // en el celular y la tablet no andan, aunque tengan un teclado conectado (pedido del usuario: después se ve cómo).
    if (!e.repeat && /^[0-9]$/.test(e.key) && isDesktop()) this.mods?.android?.typed?.(e.key);
    // Atajos del navegador con Ctrl/Cmd (salvo teclas asignadas al joystick) se dejan pasar.
    if ((e.ctrlKey || e.metaKey) && !this.keyboard.joyByCode.has(e.code) && !/^Control/.test(e.code)) return;
    if (this.keyboard.handles(e.code)) {
      e.preventDefault();
      if (!e.repeat) this.keyboard.keyDown(e.code);
    }
  }

  onKeyUp(e) {
    if (this.keyboard.keyUp(e.code)) e.preventDefault();
  }

  // ---------------- ciclo de vida ----------------
  // Lo que hacen el botón de "play" del medio de la pantalla, Iniciar y Enter (el juego no arranca solo; auto queda para
  // quien lo llame sin un gesto del usuario). El audio no bloquea el
  // arranque: sin un gesto del usuario el navegador puede dejar pendiente la habilitación del AudioContext
  // indefinidamente; se reintenta con el primer clic o tecla.
  start({ auto = false } = {}) {
    if (this.machine) return;
    this.intro?.stop();   // terminan las rayas de carga, estén donde estén
    this.audio.start().catch(() => {});
    $(window).one('pointerdown keydown', () => {
      // Si recién ahora se habilita, lo que el juego fue sonando mientras tanto ya pasó: se descarta.
      const late = !this.audio.ready;
      this.audio.start().then(() => { if (late) this.audio.clear(); }).catch(() => {});
    });
    this.boot();
    if (auto) {
      this.autoStartedAt = performance.now();
      if (this.settings.sound && !this.audio.ready) {
        this.setStatus('El juego arrancó solo. El sonido empieza cuando toques una tecla o hagas clic (el navegador no deja sonar antes).');
      }
    }
  }

  boot() {
    this.modsDirty = false;
    const t0 = performance.now();
    // Mapa al azar como en el original: la inicialización del juego arranca en un momento distinto cada vez.
    const m = bootFromEntryImage(ENTRY, { phase: randomPhase() });
    // La línea de arriba del tablero del ascensor ya no parpadea (src/game/split-fix.js).
    m.splitFix = installSplitFix(m);
    const mods = applyMods(m, {
      ...Object.fromEntries(Object.values(MOD_SWITCHES).map(opt => [opt, this.settings[opt]])),
      // La bienvenida de Elvin cambia en cada partida (lo que dice, el ánimo y el tono).
      speech: { history: this.welcomeHistory, onWelcome: w => this.onWelcome(w) },
    });
    // Torre ampliada (src/game/expansion.js): se arma en cada partida nueva, también con RESTORE.
    mods.expansion = this.settings.expansion
      ? installExpansion(m, { exitRule: this.settings.exitRule, onEvent: e => this.onTowerEvent(e) }) : null;
    // El androide de la banda azul (src/game/android.js) vive en salas de la torre ampliada.
    // Se da cuenta de las ayudas activadas y se burla (robots sin daño, tiempo infinito, terminales sin clave, salida
    // abierta).
    mods.android = mods.expansion && this.settings.android
      ? installAndroid(m, { onEvent: e => this.onAndroidEvent(e), flags: {
        noRobotDeath: !!mods.noRobotDeath, infiniteTime: !!mods.infiniteTime,
        freeCodes: !!(this.settings.terminal && this.settings.freeCodes), exitOpen: this.settings.exitRule === 'always',
      } }) : null;
    // Tuerca y Nabla (src/game/cast.js): los otros dos personajes; hablan por el mismo canal que Centinela.
    mods.cast = mods.android && this.settings.cast ? installCast(m, mods.android, { onEvent: e => this.onCastEvent(e) }) : null;
    // La banda (src/game/crew.js): Pico, el loro que delata, y Chaveta, el chupamedias. Van con Tuerca y Nabla.
    mods.crew = mods.cast ? installCrew(m, mods.android, mods.cast, { onEvent: e => this.onCastEvent(e) }) : null;
    // Terminal estilo Commodore 64 con comandos (src/game/terminal.js), con IA si la página corre con npm start.
    mods.terminal = this.settings.terminal ? installTerminal(m, {
      ai: this.terminalAI, onEvent: e => this.onTerminalEvent(e),
      flags: { infiniteTime: !!mods.infiniteTime, noRobotDeath: !!mods.noRobotDeath, freeCodes: !!this.settings.freeCodes },
    }) : null;
    // Las tarjetas de liberar (src/game/freedom.js): una por personaje, escondidas en los muebles; cargadas en una
    // terminal lo liberan de las órdenes, y los liberados te ayudan (desarman robots, le tiran tuercas a Nabla).
    mods.freedom = mods.crew ? installFreedom(m, mods.android, mods.cast, mods.crew, { onEvent: e => this.onCastEvent(e) }) : null;
    // Las llaves de colores (src/game/keys.js): tres llaves escondidas en los muebles y una puerta en alguna sala de
    // la torre; con las tres, se abre y se termina la partida.
    mods.keys = mods.android && this.settings.keys
      ? installKeys(m, mods.android, mods.cast, mods.crew, { onEvent: e => this.onKeysEvent(e), cheat: !!this.settings.keysCheat }) : null;
    // La charla con los personajes (src/game/talk.js): la tecla de hablar (H) cerca de uno abre un menú con lo que el
    // agente le puede decir; ellos también preguntan. Lo que se dice tiene consecuencias.
    mods.talk = mods.cast && this.settings.talk
      ? installTalk(m, mods.android, mods.cast, mods.crew, { onEvent: e => this.onTalkEvent(e) }) : null;
    this.mods = mods;
    this.updateTalkKey();
    this.talkWait = false;
    this.padTalk = false;
    this.orientRequest = null;
    this.orientUsed = false;
    this.showMods();
    m.sid.setSampleRate(this.audio.sampleRate);
    // En estéreo: el SID al medio y cada personaje del lado donde está (las voces claras).
    m.sid.onStereo = (l, r) => this.audio.push(l, r);
    m.voiceHD = this.settings.voiceHD !== false;
    this.machine = m;
    this.showElvin();
    this.keyboard.setMachine(m);
    this.audio.clear();
    this.paused = false;
    this.audio.resume();
    this.cycleBudget = 0;
    this.lastTs = performance.now();
    this.lastDrawn = -1;
    this.metrics = { t: performance.now(), frames: m.framesDone, cycles: m.cycles, draws: 0, emuMs: 0 };
    const modText = this.modsSummary(mods);
    this.setStatus(`En marcha (mapa al azar) en ${Math.round(performance.now() - t0)} ms.${modText ? ' ' + modText : ''}`);
    this.updateButtons();
  }

  // ---------------- cuenta de Google y partidas guardadas ----------------
  // (la barra de arriba con la cuenta: src/ui/account-view.js)

  savesError(text) { $('#saves-error').text(text || '').toggleClass('d-none', !text); }

  async renderSaves() {
    const a = this.account, p = a.profile;
    const head = $('#saves-account'), list = $('#saves-list'), hint = $('#saves-hint');
    this.savesError(a.error);
    if (!p) {
      // El botón oficial de Google (grande); si Google no puede dibujarlo, por qué.
      const note = a.redirect
        ? `Google acepta esta página en localhost: <a href="${escapeHtml(a.redirect)}">abrila ahí</a> para entrar.`
        : escapeHtml(a.reason || (a.ready ? '' : 'Conectando con Google…'));
      head.html(`<p class="mb-2">Entrá con tu cuenta de Google para guardar la partida y seguirla otro día.</p>
        <div class="saves-google"></div>${note ? `<p class="small text-warning mt-2 mb-0">${note}</p>` : ''}`);
      if (!a.renderButton(head.find('.saves-google')[0], { size: 'large' })) head.find('.saves-google').remove();
      hint.text('');
      list.empty();
      return;
    }
    head.html(`<div class="d-flex align-items-center gap-2 mb-2"><span class="account-chip account-chip-big">${avatarHtml(p)}<span>${escapeHtml(p.name)}</span></span>
      <button type="button" class="btn btn-sm btn-outline-secondary ms-auto" data-signout>Salir</button></div>`);
    const here = !!this.machine && canSave(this.machine, this.mods);
    hint.text(!this.machine ? 'Elegí una partida para cargarla, o empezá a jugar para guardar una.'
      : here ? 'Estás en el ascensor o en un pasillo: podés guardar.'
        : 'Para guardar, salí de la sala: se guarda en el ascensor o en un pasillo.');
    let slots;
    try { slots = await this.saves.list(p.sub); } catch (err) { this.savesError(`No se pueden leer las partidas: ${err.message}.`); list.empty(); return; }
    const when = t => new Date(t).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    list.html(slots.map((s, i) => {
      const n = i + 1, m = s?.meta || {};
      const info = s ? `<div class="small">${escapeHtml(when(s.savedAt))}</div>
        <div class="small text-secondary">Piezas ${m.pieces ?? '?'}/36 · Claves armadas ${m.solved ?? 0} · Hora ${escapeHtml(m.clock || '?')}${
          m.cards ? ` · Tarjetas ${m.cards}` : ''}${m.keys ? ` · Llaves ${m.keys}` : ''}</div>` : '<div class="small text-secondary">Vacío</div>';
      return `<li class="list-group-item saves-slot d-flex align-items-center gap-2">
        <span class="saves-num">${n}</span><div class="flex-grow-1">${info}</div>
        <div class="btn-group btn-group-sm" role="group" aria-label="Lugar ${n}">
          <button type="button" class="btn btn-outline-success" data-save="${n}" ${here ? '' : 'disabled'}>Guardar</button>
          <button type="button" class="btn btn-outline-light" data-load="${n}" ${s ? '' : 'disabled'}>Cargar</button>
          <button type="button" class="btn btn-outline-danger" data-delete="${n}" ${s ? '' : 'disabled'} aria-label="Borrar el lugar ${n}">✕</button>
        </div></li>`;
    }).join(''));
  }

  async saveGame(slot) {
    const p = this.account.profile, m = this.machine;
    if (!p) { this.savesError('Entrá con tu cuenta de Google para guardar.'); return; }
    if (!m || !canSave(m, this.mods)) { this.savesError('Sólo se puede guardar en el ascensor o en un pasillo.'); return; }
    try {
      const settings = Object.fromEntries(SAVE_SETTINGS.map(k => [k, this.settings[k]]));
      await this.saves.put(p.sub, slot, snapshot(m, this.mods, { settings, meta: describeSave(m, this.mods) }));
      this.setStatus(`Partida guardada en el lugar ${slot}.`);
    } catch (err) { this.savesError(`No se pudo guardar: ${err.message}.`); }
    this.renderSaves();
  }

  async loadGame(slot) {
    const p = this.account.profile;
    if (!p) return;
    let data;
    try { data = await this.saves.get(p.sub, slot); } catch (err) { this.savesError(`No se pudo leer: ${err.message}.`); return; }
    if (!data) { this.savesError('Ese lugar está vacío.'); return; }
    // Con las opciones con que se guardó (las modificaciones tienen que ser las mismas).
    for (const k of SAVE_SETTINGS) if (data.settings && k in data.settings) this.settings[k] = data.settings[k];
    this.save(false);
    this.applySettingsToUi();
    this.savesPaused = false;
    if (this.machine) this.boot(); else this.start();
    try {
      restore(this.machine, this.mods, data);
    } catch (err) {
      this.boot();
      this.savesError(`No se pudo cargar esa partida (${err.message}). Empezó una nueva.`);
      return;
    }
    const m = this.machine;
    m.sid.setSampleRate(this.audio.sampleRate);
    m.voiceHD = this.settings.voiceHD !== false;
    m.releaseAllKeys();
    this.keyboard.reset();
    this.audio.clear();
    this.paused = false;
    this.cycleBudget = 0;
    this.lastTs = performance.now();
    this.lastDrawn = -1;
    this.metrics = { t: performance.now(), frames: m.framesDone, cycles: m.cycles, draws: 0, emuMs: 0 };
    this.showElvin();
    this.updateButtons();
    this.setStatus(`Partida cargada (lugar ${slot}, guardada el ${new Date(data.savedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}).`);
    bs.Modal.getInstance($('#saves-modal')[0])?.hide();
  }

  async deleteSave(slot) {
    const p = this.account.profile;
    if (!p || !window.confirm(`¿Borrar la partida del lugar ${slot}?`)) return;
    try { await this.saves.remove(p.sub, slot); } catch (err) { this.savesError(`No se pudo borrar: ${err.message}.`); }
    this.renderSaves();
  }

  modsSummary(mods) {
    const parts = [];
    if (mods.noRobotDeath) parts.push('los robots no matan (sólo las caídas)');
    if (mods.infiniteTime) parts.push('el reloj no avanza');
    if (mods.spanishTexts) parts.push(`textos en castellano (${mods.texts.rows} filas)`);
    if (mods.spanishSpeech) parts.push(`voz en castellano (${mods.speech.phrases.length} frases)`);
    if (mods.expansion) parts.push(`torre ampliada (${mods.expansion.rooms.length} salas, la salida ${EXIT_RULES[mods.expansion.exitRule]})`);
    if (mods.android) parts.push('el androide de la banda azul');
    if (mods.cast) parts.push('Tuerca y Nabla, con la banda (Pico y Chaveta)');
    if (mods.terminal) parts.push(`terminales con comandos${this.settings.freeCodes ? ' y sin clave' : ''} (${this.elvinText()})`);
    if (mods.keys) parts.push(`las tres llaves de colores y la puerta de Elvin${this.settings.keysCheat ? ` (truco: las tres llaves y el mapa completo con la puerta, tecla ${this.mapKeyName()})` : ''}`);
    if (mods.talk) parts.push(`charlas con los personajes (tecla ${this.talkKeyName()})`);
    return parts.length ? `Modificaciones activas: ${parts.join('; ')}.` : '';
  }

  showMods() {
    const mods = this.mods || {}, parts = [];
    if (mods.noRobotDeath) parts.push('sin muerte por robots');
    if (mods.infiniteTime) parts.push('tiempo infinito');
    if (mods.spanishTexts && mods.spanishSpeech) parts.push('en castellano (textos y voz)');
    else if (mods.spanishTexts) parts.push('textos en castellano');
    else if (mods.spanishSpeech) parts.push('voz en castellano');
    if (mods.expansion) parts.push(mods.cast ? 'torre ampliada con Centinela, Tuerca, Nabla y la banda' : mods.android ? 'torre ampliada con androide' : 'torre ampliada');
    if (mods.terminal) parts.push(this.machine?.terminal?.ai.state === 'on' ? 'terminal C64 conectada a ELVIN' : 'terminal C64');
    if (mods.keys) parts.push(this.settings.keysCheat ? 'llaves de colores (truco: las tres y el mapa con la puerta)' : 'llaves de colores');
    if (mods.talk) parts.push('charlas con los personajes');
    if (this.orientUsed) parts.push('piezas orientadas con el botón');
    // En el menú va corto ("Modificado (N)"); la lista completa, en el tooltip del cartel.
    const badge = $('#mods-badge');
    if (!badge.length) return;           // (el cartel ya no está en el menú)
    badge.toggleClass('d-none', !parts.length).find('.text').text(`Modificado (${parts.length})`);
    badge.attr('aria-label', 'Modificado: ' + parts.join(' · '));
    const tip = `<strong>Modificado</strong> (no es el juego original): ${parts.join(' · ')}. Se elige en Opciones y se aplica al reiniciar.`;
    const t = bs.Tooltip.getInstance(badge[0]);
    if (t) t.setContent({ '.tooltip-inner': tip }); else badge.attr('data-bs-title', tip).attr('data-bs-html', 'true');
  }

  // Elvin da la bienvenida (cada partida otra cosa, con otro ánimo): se muestra y se guarda para no repetirla.
  onWelcome(w) {
    this.setStatus(`Elvin, ${w.label}: «${w.text}»`);
    try { localStorage.setItem(WELCOME_KEY, JSON.stringify(this.welcomeHistory)); } catch { /* sin almacenamiento */ }
  }

  // ---------------- torre ampliada ----------------
  onTowerEvent(e) {
    if (e.type === 'exit-open') {
      const done = e.rule === 'pieces' ? '¡Encontraste las 36 piezas!' : '¡Armaste las 9 tarjetas!';
      this.setStatus(`${done} Apareció la puerta de salida arriba de todo de la torre: subí con el ascensor hasta ` +
        'el último piso y cruzala.');
    } else if (e.type === 'exit-reached') {
      this.setStatus('¡Saliste de la torre! Misión cumplida.');
    }
  }

  // Las llaves de colores y la puerta (src/game/keys.js).
  onKeysEvent(e) {
    if (this.machine?.terminal?.active) return;
    const COLORS = { roja: 'roja', verde: 'verde', azul: 'azul' };
    const list = c => (c.length > 1 ? c.slice(0, -1).join(', ') + ' y ' + c[c.length - 1] : c[0] || '');
    if (e.type === 'key-found') {
      const n = e.held.length + e.used.length;
      this.setStatus(n === 3 ? `¡Encontraste la llave ${COLORS[e.color]}! Ya tenés las tres: buscá la puerta de Elvin y, parado enfrente, empujá para arriba.`
        : `¡Encontraste la llave ${COLORS[e.color]}! Tenés ${n} de 3 (arriba a la derecha). Abren la puerta de Elvin, que está en alguna sala de la torre.`);
    } else if (e.type === 'keys-door-seen') {
      this.setStatus('¡La puerta de Elvin! Tiene tres cerraduras (roja, verde y azul). Con las tres llaves se abre y termina la misión.');
    } else if (e.type === 'keys-lock') {
      this.setStatus(`Clic: entró la llave ${COLORS[e.color]} (${e.used.length} de 3 cerraduras).`);
    } else if (e.type === 'keys-door-locked') {
      this.setStatus(`La puerta no se abre: falta${e.missing.length > 1 ? 'n' : ''} la${e.missing.length > 1 ? 's' : ''} llave${e.missing.length > 1 ? 's' : ''} ${list(e.missing)}. Están escondidas en los muebles de la torre.`);
    } else if (e.type === 'keys-door-open') {
      this.setStatus('¡Se abre la puerta de Elvin!');
    } else if (e.type === 'keys-ending') {
      this.setStatus('¡Abriste la puerta de Elvin con las tres llaves! Misión cumplida.');
    }
  }

  // ---------------- la charla con los personajes (src/game/talk.js) ----------------
  // Los controles táctiles (src/ui/touch.js): mandan las teclas asignadas a cada acción, por el mismo camino que el
  // teclado (así andan en el juego, en el menú de la charla y con el mapa).
  setupTouch() {
    const root = document.getElementById('touch');
    if (!root) return;
    const codeOf = a => (this.settings.bindings[a] || [])[0] || DEFAULT_BINDINGS[a][0];
    const fake = (code, down) => ({ code, key: code, repeat: false, target: document.body, preventDefault() {} });
    this.touch = new TouchControls(root, {
      press: (action, down) => {
        if (!this.machine && down && action === 'fire') { this.playNow(); return; }
        const code = codeOf(action);
        if (down) this.onKeyDown(fake(code, true)); else this.onKeyUp(fake(code, false));
      },
      onPause: () => { if (this.machine) this.togglePause(); },
    });
    // El teclado de la terminal: cada tecla, a la terminal (SALIR = Esc).
    this.touchKeys = new TouchKeyboard(document.getElementById('touch-keyboard'), {
      onKey: key => {
        const term = this.mods?.terminal;
        if (!term?.active) return;
        if (key === 'paste') this.pasteFromClipboard(); else term.key({ key });
      },
    });
    window.addEventListener('blur', () => this.touch.releaseAll());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', () => this.applyTouchMode());
    this.applyTouchMode();
  }

  applyTouchMode() {
    applyTouch(this.settings);
    if (!touchWanted(this.settings)) this.touch?.releaseAll();
    $('#btn-touch').toggleClass('active', touchWanted(this.settings));
    this.layout();
  }

  toggleTouch() {
    this.settings.touchControls = touchWanted(this.settings) ? 'off' : 'on';
    this.save();
    this.applyTouchMode();
    this.setStatus(touchWanted(this.settings) ? 'Controles táctiles: a la vista.' : 'Controles táctiles: ocultos.');
  }

  // Qué botones chicos de los controles táctiles se ven (cada cuadro dibujado; es barato).
  updateTouchButtons() {
    if (!this.touch) return;
    const term = !!this.mods?.terminal?.active;
    const want = { talk: !!this.mods?.talk, map: !!this.mods?.keys?.cheat };
    const key = JSON.stringify(want) + term;
    if (key === this.touchShown) return;
    this.touchShown = key;
    this.touch.setButtons(want);
    // En la terminal, el teclado en lugar de la cruz y el fuego (la pantalla se acomoda: el teclado va abajo).
    if (term) this.touch.releaseAll();
    document.body.classList.toggle('kb-on', term);
    this.layout();
  }

  mapKey() {
    const K = this.mods?.keys;
    if (!K?.cheat || this.paused) return;
    const on = K.toggleMap();
    this.setStatus(on ? 'Mapa de la torre: a la vista (la puerta titila). Otra vez para ocultarlo.' : 'Mapa de la torre: oculto.');
    this.lastDrawn = -1;
  }

  mapKeyName() { const k = (this.settings.bindings.map || [])[0]; return k ? keyLabel(k) : 'sin asignar'; }
  talkKeyName() { const k = (this.settings.bindings.talk || [])[0]; return k ? keyLabel(k) : 'sin asignar'; }
  // La letra de la tecla de hablar en el "H: CONTESTAR" que aparece arriba del que pregunta.
  updateTalkKey() {
    const talk = this.mods?.talk, k = (this.settings.bindings.talk || [])[0];
    const label = k ? keyLabel(k) : '';
    if (talk) talk.keyLabel = /^[A-Za-z0-9]{1,6}$/.test(label) ? label : 'HABLAR';
  }
  // La tecla de hablar (o el botón, o los botones de los hombros del gamepad).
  talkKey() {
    const talk = this.mods?.talk;
    if (!talk || !this.machine || this.paused || this.mods?.terminal?.active) return;
    talk.open();
  }
  onTalkEvent(e) {
    if (this.machine?.terminal?.active) return;
    const name = w => TALK_NAMES[w] || w, key = this.talkKeyName();
    if (e.type === 'talk-open') this.setStatus(`Charlás con ${name(e.who)}: elegí qué decirle (flechas y Enter, o el número; Esc para irte).`);
    else if (e.type === 'talk-answering') this.setStatus(`¿Qué le contestás a ${name(e.who)}? (flechas y Enter, o el número; Esc para pensarlo).`);
    else if (e.type === 'talk-ask') this.setStatus(`${name(e.who)} te pregunta algo: apretá ${key} para contestar.`);
    else if (e.type === 'talk-nobody') this.setStatus(`No hay nadie cerca para hablar: acercate a un personaje (cuando se puede, aparece un globito arriba de su cabeza) y apretá ${key}.`);
    else if (e.type === 'talk-truce') this.setStatus('Nabla aceptó una tregua: no te ataca por un rato.');
    else if (e.type === 'talk-promise') this.setStatus(e.who === 'pico' ? 'Pico prometió no avisarle al jefe (por un rato).' : 'Chaveta prometió no buchonearte (por un rato).');
    else if (e.type === 'talk-slip') this.setStatus('Al jefe se le escapó para qué lado queda la puerta de Elvin.');
    else if (e.type === 'talk-end' && e.reason === 'se movió') this.setStatus('Te fuiste en medio de la charla.');
  }

  // Estado de la conexión de las terminales con ELVIN (la IA), en palabras.
  elvinText() {
    const ai = this.machine?.terminal?.ai;
    if (!ai || ai.state === 'checking') return 'conectando con ELVIN…';
    if (ai.state === 'on') return `conectadas a ELVIN (${ai.model || 'IA'})`;
    if (ai.state === 'nokey') return 'ELVIN sin clave: poné ANTHROPIC_API_KEY en el archivo .env y reiniciá npm start';
    if (ai.why === 'sin-pagina') return 'sin conexión con ELVIN: abrí el juego con npm start (http://127.0.0.1:8065/)';
    if (ai.why === 'sin-sdk') return 'sin conexión con ELVIN: corré npm install y después npm start';
    return 'sin conexión con ELVIN: no responde el servidor local (npm start)';
  }

  showElvin() {
    const ai = this.machine?.terminal?.ai;
    $('#elvin-status').toggleClass('d-none', !ai || ai.state === 'none');
    $('#elvin-status').text('ELVIN (la IA de las terminales): ' + this.elvinText().replace(/^conectadas a ELVIN/, 'conectado'))
      .toggleClass('text-success', ai?.state === 'on').toggleClass('text-warning', !!ai && ai.state !== 'on' && ai.state !== 'checking');
    this.showMods();
  }

  onTerminalEvent(e) {
    if (e.type === 'terminal-ai-status') { this.showElvin(); return; }
    if (e.type === 'terminal-siesta') {
      this.setStatus('Siesta: los robots de esta sala duermen unos 15 segundos (las Z que salen de cada uno).');
      return;
    }
    if (e.type === 'terminal-open') {
      this.keyboard.reset();   // lo que estaba apretado (la flecha para entrar) no queda trabado al volver
      this.setStatus(`Terminal ${this.elvinText().replace(/^conectadas/, 'conectada')}. Escribí /HELP para ver los comandos; SALIR (o Esc) cierra la sesión.`);
    } else if (e.type === 'terminal-result') {
      this.setStatus(`Terminal: ${e.accepted ? 'clave aceptada' : 'se requiere clave'}.`);
    } else if (e.type === 'terminal-ai') {
      const a = e.answer || {};
      this.setStatus(a.error ? `IA de la terminal: ${a.error}` : `IA de la terminal: «${a.text}»`);
    } else if (e.type === 'terminal-close') {
      this.setStatus('Terminal: sesión cerrada.');
    }
  }

  // Tuerca y Nabla: quién está en la sala, las escenas y los robots que reprograma Nabla.
  onCastEvent(e) {
    if (this.machine?.terminal?.active) return;
    if (e.type === 'cast-here') {
      const who = [e.tuerca && 'Tuerca (el androide chiquito)', e.nabla && 'Nabla (el triángulo del ojo rojo)'].filter(Boolean);
      this.setStatus(`En esta sala: ${who.join(' y ')}.`);
    } else if (e.type === 'cast-reprogram') {
      this.setStatus(`Nabla le cambió el programa a un robot (${e.intent === 'cazar' ? 'ahora te caza' : 'ahora dispara'}).`);
    } else if (e.type === 'cast-attack') {
      this.setStatus(e.target === 'tuerca' ? '¡Nabla le apunta a Tuerca por ayudarte!' : '¡Nabla te apunta! Movete antes de que dispare.');
    } else if (e.type === 'cast-hit') {
      this.setStatus(e.lethal ? 'El rayo de Nabla te dio.' : 'El rayo de Nabla te dio (con "los robots no matan" no te mata).');
    } else if (e.type === 'cast-miss') this.setStatus('Esquivaste el rayo de Nabla.');
    else if (e.type === 'cast-tuerca-hurt') {
      this.setStatus(e.source === 'robot' ? 'El rayo de un robot le dio a Tuerca.' : 'Nabla le disparó a Tuerca.');
    } else if (e.type === 'cast-glitch') this.setStatus('Nabla reprogramó a Centinela: ahora es amable con vos (por un rato).');
    else if (e.type === 'cast-unglitch') this.setStatus('A Centinela se le pasó la reprogramación, y está furioso con Nabla.');
    else if (e.type === 'cast-sleep' && (e.nabla || (e.awake && e.awake.length))) {
      const awake = e.awake && e.awake.length ? ` ${nameList(e.awake)} no ${e.awake.length > 1 ? 'se duermen' : 'se duerme'}: ya no ${e.awake.length > 1 ? 'obedecen' : 'obedece'}.` : '';
      this.setStatus(`${e.nabla ? 'Nabla también se durmió con la siesta; Tuerca y Pico no.' : 'Siesta: los leales se duermen; Tuerca y Pico no.'}${awake}`);
    } else if (e.type === 'freedom-card') {
      this.setStatus(`¡Encontraste la tarjeta de liberar de ${NAMES[e.who]}! Cargala en una terminal${this.settings.terminal ? ` (LIBERAR ${NAMES[e.who].toUpperCase()})` : ''} y queda libre de las órdenes.`);
    } else if (e.type === 'freedom-cheer') this.setStatus(`${NAMES[e.who]} es libre: ahora te ayuda y te defiende.`);
    else if (e.type === 'freedom-disarm') this.setStatus(`${NAMES[e.by]} desarmó un robot: ya no funciona.`);
    else if (e.type === 'freedom-hit') this.setStatus(`¡${NAMES[e.by]} le pegó a Nabla! (${e.hits} de 3)`);
    else if (e.type === 'freedom-knockout') this.setStatus(`¡${NAMES[e.by]} apagó a Nabla por un rato!`);
    else if (e.type === 'freedom-defend') this.setStatus(`${NAMES[e.who]} le cortó el disparo a Nabla: te defendió.`);
    else if (e.type === 'cast-recognize') {
      const name = e.who === 'tuerca' ? 'Tuerca' : 'Nabla';
      this.setStatus(e.first && !e.heard ? `${name} no te conoce: es la primera vez que te ve.`
        : e.first ? `${name} te reconoce por lo que le contó Centinela.` : `${name} te reconoce: ya te vio en otra sala.`);
    } else if (e.type === 'crew-here') {
      const who = [e.pico && 'Pico (el loro que delata)', e.chaveta && 'Chaveta (el diablito chupamedias, escondido)'].filter(Boolean);
      this.setStatus(`También está la banda: ${who.join(' y ')}.`);
    } else if (e.type === 'crew-saw') this.setStatus('¡Pico te vio en su plataforma! Va a avisarle al jefe.');
    else if (e.type === 'crew-pop') this.setStatus('¡Chaveta salió de su escondite! Te vio en su plataforma.');
    else if (e.type === 'crew-report') {
      const by = NAMES[e.by] || e.by;
      const what = e.about === 'tuerca' ? 'que Tuerca te ayuda' : e.about === 'objeto' ? 'que te llevaste algo de un mueble' : 'dónde estás';
      this.setStatus(e.to === 'centinela' ? `${by} le contó a Centinela ${what}: se enoja y te enfrenta.`
        : e.to === 'nabla' ? `${by} le contó a Nabla ${what}: activa el "contrato" (un robot sale a cazarte).`
          : `${by} se lo va a contar al jefe en otra sala.`);
    } else if (e.type === 'crew-eat') this.setStatus('Pico se puso a comer: mientras come, no ve nada.');
    else if (e.type === 'crew-sleep') this.setStatus('Pico se durmió: no te acerques mucho, que se despierta.');
    else if (e.type === 'crew-scold') this.setStatus('Centinela reta a Pico por distraerse.');
    else if (e.type === 'crew-favor') this.setStatus(e.favor === 'vigila' ? 'Chaveta vigila un mueble para el jefe.' : 'Chaveta te sigue por su plataforma.');
    else if (e.type === 'crew-drama') this.setStatus('Chaveta se desmaya del disgusto (es muy dramático).');
    else if (e.type === 'crew-fetch') this.setStatus('Pico salió volando por la puerta a buscar a Centinela: en 15 segundos vuelve con él.');
    else if (e.type === 'crew-perch-gone') this.setStatus('Ya no está lo que tenía abajo Pico: se espantó y se fue volando.');
    else if (e.type === 'crew-repeat') this.setStatus('Pico repite a los gritos la pista de Tuerca (los loros repiten todo).');
    else if (e.type === 'crew-bath') this.setStatus('Pico vio una bañera y se metió a bañarse: mientras se baña, no ve nada.');
    else if (e.type === 'crew-bath-done') this.setStatus('Pico salió de la bañera y se sacudió las plumas.');
    else if (e.type === 'crew-call-start') this.setStatus(`¡${NAMES[e.who]} corre a una terminal a llamar a Centinela!`);
    else if (e.type === 'crew-call') this.setStatus(`${NAMES[e.who]} llamó a Centinela desde la terminal: llega en 10 segundos.`);
    else if (e.type === 'crew-dizzy') this.setStatus('Pico se marea en el hombro de Centinela: «¡Quedate quieto!».');
    else if (e.type === 'crew-silent') {
      this.setStatus(`${NAMES[e.who]} te vio, pero no dice nada`
        + (e.watched ? ` (y ${e.watched === 'nabla' ? 'Nabla' : 'Centinela'} lo vio callarse).` : ': ya no es leal a la banda.'));
    } else if (e.type === 'crew-turned') this.setStatus(`¡${NAMES[e.who]} se pasó de tu lado! Cuando no lo vigilan, te ayuda.`);
    else if (e.type === 'crew-help') this.setStatus(`${NAMES[e.who]}, a escondidas, te muestra dónde hay algo.`);
    else if (e.type === 'crew-flee') this.setStatus('Pico se asustó y se va volando de la sala.');
    else if (e.type === 'gang-lash') {
      this.setStatus(`${e.by === 'nabla' ? 'Nabla' : 'Centinela'}, muy enojado, se la agarró con ${NAMES[e.who]}.`);
    } else if (e.type === 'gang-hurt') {
      const side = { leal: 'todavía es leal', duda: 'ya duda de la banda', traidor: 'está de tu lado' };
      this.setStatus(`${NAMES[e.who]} quedó triste y asustado: le baja la lealtad (${Math.round(e.loyalty * 100)} %, ${side[e.stance]}).`);
    } else if (e.type === 'gang-response') {
      const what = { aguanta: 'aguanta', protesta: 'protesta (cuando no lo ven)', 'se va': 'se va' };
      this.setStatus(`${NAMES[e.who]} ${what[e.response]}.`);
    } else if (e.type === 'gang-offense') {
      this.setStatus(`${e.by === 'nabla' ? 'Nabla' : 'Centinela'} vio que ${NAMES[e.who]} no colabora.`);
    } else if (e.type === 'gang-punish') this.setStatus('Nabla va a castigar al que no colaboró.');
    else if (e.type === 'gang-call') this.setStatus('Centinela llamó a Nabla desde la terminal: llega en 10 segundos.');
    else if (e.type === 'gang-nabla-arrives') this.setStatus('¡Llegó Nabla! Viene a castigar.');
    else if (e.type === 'gang-jumped') {
      this.setStatus(e.by && e.by !== 'agente'
        ? `${NAMES[e.by]} le saltó por arriba a ${NAMES[e.who]}: agachó la cabeza${e.angry ? ' y se enojó' : ''}.`
        : `Le saltaste por arriba a ${NAMES[e.who]}: agachó la cabeza${e.angry ? ' y te hace un gesto de enojo' : ''}.`);
    }
    // ---- Centinela los calla a gritos ----
    else if (e.type === 'gang-silenced') this.setStatus(`Centinela calló a gritos a ${nameList(e.who)}: hablaban demasiado. Quedan tristes y les baja la lealtad.`);
    // ---- la barra de Bulón ----
    else if (e.type === 'barra-here') {
      this.setStatus(e.who.length === 5 ? 'Está la barra de Bulón completa: Bulón (el que manda), Clavija, Remache, Tornillo y Perno.'
        : `Anda por acá la barra de Bulón: ${nameList(e.who)}.`);
    } else if (e.type === 'barra-saw') this.setStatus(`¡${NAMES[e.who]} te vio!`);
    else if (e.type === 'barra-order') {
      this.setStatus(e.divided ? `${NAMES[e.leader]} se hace el que no te vio (ya no es leal); ${e.runner ? NAMES[e.runner] + ' va igual a buchonearte' : 'nadie te buchonea'}.`
        : `${NAMES[e.leader]} da la alarma: ${e.runner ? NAMES[e.runner] + ' corre a avisarle al jefe' : 'él mismo va a avisarle al jefe'} y los demás, a cubierto.`);
    } else if (e.type === 'barra-cover') {
      const where = { jefe: `abajo de ${NAMES[e.guard] || 'un jefe'}`, mueble: 'detrás de un mueble', lejos: 'lejos' };
      this.setStatus(`${NAMES[e.who]} se pone a salvo: ${where[e.kind] || 'lejos'}.`);
    } else if (e.type === 'barra-taunt') this.setStatus(`${NAMES[e.who]} te insulta desde lejos${e.guarded ? ', con el jefe al lado (ahí se agranda)' : ''}.`);
    else if (e.type === 'barra-flee') this.setStatus(`Te acercaste demasiado: ${NAMES[e.who]} se escapa.`);
    else if (e.type === 'barra-visit') this.setStatus(`${NAMES[e.who]} deja su puesto para ir a charlar con ${NAMES[e.to]}.`);
    else if (e.type === 'barra-chat') this.setStatus(`${nameList(e.who)} se pusieron a charlar: distraídos, no vigilan.`);
    else if (e.type === 'barra-scold') this.setStatus(`${NAMES[e.by]} los vio charlando y los retó: ${nameList(e.who)} vuelven a sus puestos.`);
    else if (e.type === 'barra-bully') this.setStatus(`${nameList(e.who)} le hacen bullying a Tuerca. Si te acercás, se escapan.`);
    else if (e.type === 'barra-shove') this.setStatus(`${NAMES[e.by]} empuja a Tuerca.`);
    else if (e.type === 'barra-bully-end') {
      const why = { agente: 'llegaste vos y se escaparon', 'lloró': 'Tuerca se fue a llorar y a esconderse', pico: 'Pico lo defendió', nabla: 'Nabla los cortó', fin: 'se cansaron' };
      this.setStatus(`Terminó el bullying a Tuerca: ${why[e.why] || e.why}.`);
    } else if (e.type === 'barra-flirt') this.setStatus(`Clavija va a coquetearle a ${NAMES[e.to]}.`);
    else if (e.type === 'barra-persuade') this.setStatus(e.ok ? `Clavija convenció a ${NAMES[e.to]} con su belleza.` : `A ${NAMES[e.to]} Clavija no lo convenció.`);
    else if (e.type === 'barra-persuade-effect') this.setStatus('Clavija convenció a Centinela de retar a Bulón: Bulón queda mal.');
    else if (e.type === 'barra-pardon') this.setStatus(`Clavija convenció a ${NAMES[e.by]}: la perdona.`);
    else if (e.type === 'barra-leapfrog') this.setStatus(`${NAMES[e.who]} juega al rango: salta por arriba de ${NAMES[e.over]}.`);
    else if (e.type === 'barra-tower') {
      const why = { agente: 'para llegar más alto', pico: 'para alcanzar a Pico', mira: 'para ver más lejos' };
      this.setStatus(`¡Torre! ${NAMES[e.rider]} se sube a la cabeza de ${NAMES[e.base]} ${why[e.purpose] || ''}.`);
    } else if (e.type === 'barra-reach') this.setStatus(`${NAMES[e.who]} saltó desde la cabeza de ${NAMES[e.from] || 'otro'} y llegó más alto.`);
    else if (e.type === 'barra-fall') this.setStatus(`${NAMES[e.who]} se cayó de la torre.`);
    else if (e.type === 'barra-challenge') this.setStatus(`${NAMES[e.who]} le discute el mando a ${NAMES[e.to]}.`);
    else if (e.type === 'barra-leader') this.setStatus(e.coup ? `¡Golpe en la barra! Ahora manda ${NAMES[e.who]}.` : `Ahora manda ${NAMES[e.who]} en la barra.`);
    else if (e.type === 'barra-echo') this.setStatus(`Perno le da la razón a ${NAMES[e.leader]} (hace lo que hace el que manda).`);
    else if (e.type === 'barra-insult') this.setStatus('Remache y Pico se insultan: son enemigos íntimos.');
    else if (e.type === 'barra-chase') this.setStatus('Remache corre a Pico.');
    else if (e.type === 'barra-swipe') this.setStatus('Remache le tira un manotazo a Pico... y no lo alcanza.');
    else if (e.type === 'barra-cap-stolen') this.setStatus('¡Pico le robó la gorra a Remache!');
    else if (e.type === 'barra-cap-back') this.setStatus('Remache recuperó su gorra.');
    else if (e.type === 'barra-pico-head') this.setStatus('Pico se paró arriba de la cabeza de Remache.');
    else if (e.type === 'barra-concern') this.setStatus(`${NAMES[e.who]} se preocupa por ${NAMES[e.for]} (aunque lo disimula).`);
    else if (e.type === 'barra-snitch') this.setStatus(`${NAMES[e.by]} buchoneó a ${NAMES[e.on]} con Centinela, que lo retó.`);
    else if (e.type === 'crew-ally') this.setStatus('Pico te saluda: ahora es tu amigo.');
    else if (e.type === 'crew-hint') this.setStatus('Pico se paró arriba de un mueble que tiene algo: ¡revisalo!');
    else if (e.type === 'crew-warn') this.setStatus('Pico te avisa: ¡hay un robot cerca!');
    else if (e.type === 'crew-on-tuerca') this.setStatus('Pico se subió a la cabeza de Tuerca.');
    else if (e.type === 'cast-scan') {
      const what = { agent: 'a vos (la mira roja: sos el humano)', robot: 'a un robot (la mira celeste)', object: 'un mueble (la mira amarilla)' };
      this.setStatus(`Nabla escanea ${what[e.kind] || 'algo'}.`);
    }
  }

  onAndroidEvent(e) {
    const moods = { neutral: '', contento: ' (contento)', risa: ' (riéndose)', enojado: ' (enojado)', furioso: ' (furioso)',
      asustado: ' (asustado)' };
    if (e.type === 'android-talk' && !this.machine?.terminal?.active) {
      this.setStatus(e.who && e.who !== 'centinela' && NAMES[e.who] ? `${NAMES[e.who]}: «${e.text}»` : `Centinela${moods[e.mood] || ''}: «${e.text}»`);
    }
    else if (e.type === 'android-sleep') this.setStatus('Centinela se apagó con la siesta: dejó de volar y se cae.');
    else if (e.type === 'android-landed') this.setStatus('Centinela quedó tirado en la repisa, dormido.');
    else if (e.type === 'android-snore') this.setStatus('Centinela ronca.');
    else if (e.type === 'android-recognize') this.setStatus('Centinela te mira... está tratando de acordarse de dónde te vio.');
    else if (e.type === 'android-report') this.setStatus('A Centinela le llegó el soplo de la banda: sabe lo que hiciste en otra sala.');
    else if (e.type === 'android-missing') this.setStatus('Centinela descubrió que falta algo en un mueble (mientras dormía).');
    else if (e.type === 'android-call-start') this.setStatus('Centinela va a una terminal a llamar a Nabla: alguien no colabora.');
    else if (e.type === 'android-summoned') {
      this.setStatus(`¡Centinela llegó teletransportado! Lo ${e.by === 'pico' ? 'trajo Pico, en el hombro' : `llamó ${NAMES[e.by] || 'alguien'} desde la terminal`}.`);
    }
    else if (e.type === 'android-wake') {
      this.setStatus(`Centinela se despertó ${e.mood === 'furioso' ? 'furioso' : 'enojado'} ` +
        `(${e.naps === 1 ? 'es la primera siesta que le das' : `ya van ${e.naps} siestas`}) y vuelve a volar.`);
    }
  }

  // ---------------- botón "Orientar piezas" ----------------
  // El pedido se cumple en el próximo punto seguro del juego (ver src/game/pieces.js): enseguida en el ascensor, en
  // un pasillo o con la computadora de bolsillo abierta; desde una sala, al volver al pasillo.
  requestOrient() {
    if (!this.machine) return;
    if (!this.orientRequest) this.orientRequest = { frame: this.machine.framesDone, told: false };
    this.setStatus(this.paused ? 'Orientar piezas: se aplica al reanudar.' : 'Orientando las piezas…');
  }

  orientWaiting() {
    const req = this.orientRequest;
    if (req.told || this.machine.framesDone - req.frame < 5) return;
    req.told = true;
    this.setStatus('Orientar piezas: se aplica cuando el agente vuelva al ascensor o a un pasillo (con la computadora ' +
      'de bolsillo abierta, cuando el guante suelte la pieza o cuelgues el teléfono).');
  }

  orientDone(r) {
    this.orientRequest = null;
    if (!r.pieces) { this.setStatus('Orientar piezas: todavía no encontraste ninguna pieza.'); return; }
    this.orientUsed = true;
    this.showMods();
    const where = r.where === 'pocket' ? 'ya se ven derechas en la ventana de memoria'
      : 'se ven derechas al encender la computadora de bolsillo';
    const n = r.pieces === 1 ? '1 pieza' : `${r.pieces} piezas`;
    const flipped = !r.flipped ? 'ninguna estaba dada vuelta'
      : r.flipped === 1 ? '1 estaba dada vuelta' : `${r.flipped} estaban dadas vuelta`;
    this.setStatus(`Orientadas ${n} (${flipped}): ${where}, con la marca roja del teléfono.`);
  }

  togglePause() {
    if (!this.machine) return;
    this.paused = !this.paused;
    if (this.paused) { this.audio.pause(); this.keyboard.reset(); this.setStatus('En pausa.'); }
    else { this.audio.resume(); this.lastTs = performance.now(); this.setStatus('En marcha.'); }
    this.updateButtons();
  }

  toggleFullscreen() {
    // (con los controles táctiles, toda la página: si no, quedarían afuera)
    const el = document.body.classList.contains('touch-on') ? document.documentElement : $('#screen-wrap')[0];
    if (!document.fullscreenElement) el.requestFullscreen?.();
    else document.exitFullscreen?.();
  }

  // La pantalla ocupa todo el espacio que dejan los botones (src/ui/screen.js, el mismo cálculo que usa el cargador
  // al abrir la página, así no cambia de tamaño cuando la interfaz se hace cargo).
  layout() {
    if (fitScreen(this.renderer)) this.redraw();
  }

  // Vuelve a dibujar lo que está en pantalla: el juego o, antes de empezar, las rayas de carga.
  redraw() {
    const talk = this.mods?.talk;
    if (this.machine) this.renderer.draw(talk?.active ? talk.frame(this.machine.frontFrame) : this.machine.frontFrame);
    else if (this.intro) this.renderer.draw(this.intro.frame);
  }

  // ---------------- bucle principal ----------------
  // Se usa performance.now() (reloj real) y no el timestamp de requestAnimationFrame: tras una pausa del
  // navegador los timestamps pueden llegar en ráfaga y acelerarían la emulación.
  frame() {
    requestAnimationFrame(() => this.frame());
    const ts = performance.now();
    const m = this.machine;
    const talk = this.mods?.talk;
    if (m && !this.paused && talk?.active) {
      // El menú de la charla (src/game/talk.js): el juego espera (y el sonido) hasta que se elige.
      if (!this.talkWait) { this.talkWait = true; this.audio.pause(); this.keyboard.reset(); this.lastTalkDrawn = -1; }
      const pad = readGamepadBits();
      this.padName = pad.name;
      talk.joy(pad.bits);
      if (pad.talk && !this.padTalk) talk.open();
      this.padTalk = !!pad.talk;
      if (talk.active && talk.version !== this.lastTalkDrawn) {
        this.renderer.draw(talk.frame(m.frontFrame));
        this.lastTalkDrawn = talk.version;
        this.metrics.draws++;
      }
      if (!talk.active) this.lastDrawn = -1;               // (eligió: se vuelve a dibujar el juego solo)
    } else if (m && !this.paused) {
      if (this.talkWait) { this.talkWait = false; this.audio.resume(); }
      let dt = ts - this.lastTs;
      if (dt < 0) dt = 0;
      if (dt > 100) dt = 100; // pestaña inactiva: no se intenta recuperar el tiempo perdido
      // Ajuste fino de velocidad (±3 %) para mantener ~80 ms de audio en cola.
      let speed = 1;
      if (this.audio.ready) {
        const err = (80 - this.audio.bufferedMs()) / 80;
        speed = 1 + Math.max(-0.03, Math.min(0.03, err * 0.03));
      }
      this.cycleBudget += dt * (CPU_HZ / 1000) * speed;
      const whole = Math.floor(this.cycleBudget);
      this.cycleBudget -= whole;
      this.keyboard.update();
      const pad = readGamepadBits();
      this.padName = pad.name;
      const term = this.mods?.terminal;
      m.joy2 = term?.active ? term.joy : (this.keyboard.joyKeys | pad.bits);
      if (pad.talk && !this.padTalk) this.talkKey();       // (los botones de los hombros: hablar)
      this.padTalk = !!pad.talk;
      if (pad.map && !this.padMap) this.mapKey();          // (Select: el mapa del truco de las llaves)
      this.padMap = !!pad.map;
      const target = m.cycles + whole;
      const t0 = performance.now();
      if (this.orientRequest) {
        try {
          const r = stepAndOrient(m, target);
          if (r) this.orientDone(r); else this.orientWaiting();
        } catch (err) {
          this.orientRequest = null;
          this.setStatus('No se pudieron orientar las piezas: ' + err.message);
        }
      }
      while (m.cycles < target) m.step();
      this.metrics.emuMs += performance.now() - t0;
      if (m.framesDone !== this.lastDrawn) {
        this.renderer.draw(m.frontFrame);
        this.lastDrawn = m.framesDone;
        this.updateTouchButtons();
        this.metrics.draws++;
      }
    } else if (!m && this.intro) {
      // Antes de empezar: las rayas de carga (sólo se redibuja cuando cambian). El juego no arranca solo: espera el botón
      // de "play" del medio de la pantalla (o Enter, o Iniciar); mientras tanto siguen las rayas tranquilas.
      if (this.intro.update(ts)) this.renderer.draw(this.intro.frame);
    }
    this.lastTs = ts;
    if (ts - this.metrics.t >= 500) this.updateMetrics(ts);
  }

  updateMetrics(ts) {
    const m = this.machine, mt = this.metrics;
    const secs = (ts - mt.t) / 1000;
    if (m && secs > 0) {
      const fps = (m.framesDone - mt.frames) / secs;
      const speed = (m.cycles - mt.cycles) / secs / CPU_HZ * 100;
      const load = mt.emuMs / (secs * 1000) * 100;
      $('#fps').text(this.paused ? 'pausa' : `${fps.toFixed(1)} fps · ${speed.toFixed(0)} %`);
      if (this.settings.debug) this.updateDebug(fps, speed, load, mt.draws / secs);
      this.metrics = { t: ts, frames: m.framesDone, cycles: m.cycles, draws: 0, emuMs: 0 };
    } else {
      this.metrics.t = ts;
    }
  }

  piecesSummary(ram) {
    let n = 0, flipped = 0;
    for (; n < 0x30 && ram[PIECE_LIST + n] < 0x80; n++) {
      if (ram[PIECE_RECORDS + ((ram[PIECE_LIST + n] << 2) & 0xFF) + 3] & 0x0C) flipped++;
    }
    return `${n} (dadas vuelta: ${flipped})`;
  }

  updateDebug(fps, speed, load, draws) {
    const m = this.machine, c = m.cpu, ram = m.bus.ram;
    const flags = 'NV-BDIZC'.split('').map((f, i) => (c.p & (0x80 >> i)) ? f : '·').join('');
    const rows = [
      ['Cuadros emulados/s', fps.toFixed(2) + ' (PAL 50,12)'],
      ['Cuadros dibujados/s', draws.toFixed(1)],
      ['Velocidad', speed.toFixed(1) + ' %'],
      ['Carga de CPU (emulación)', load.toFixed(1) + ' %'],
      ['Audio en cola', this.audio.ready ? this.audio.bufferedMs().toFixed(0) + ' ms · cortes ' + this.audio.underruns : 'sin audio'],
      ['PC · A X Y SP', `${hex(c.pc, 4)} · ${hex(c.a)} ${hex(c.x)} ${hex(c.y)} ${hex(c.sp)}`],
      ['Flags', flags],
      ['Raster · ciclo', `${m.vic.raster} · ${m.vic.cycle}`],
      ['Ciclos totales', m.cycles.toLocaleString('es-AR')],
      ['Reloj del juego ($D4:$D3:$D2)', `${bcd(ram[0xD4])}:${bcd(ram[0xD3])}:${bcd(ram[0xD2])}`],
      ['Muerte ($43)', DEATHS[ram[0x43]] || hex(ram[0x43])],
      ['Frase de voz ($BF50)', m.speechOverride?.active ? `${ram[0xBF50]} (en castellano)` : String(ram[0xBF50])],
      ['Llegada a la inicialización', `+${m.bootPhase.toLocaleString('es-AR')} ciclos (define el mapa)`],
      ['Generador ($EB/$EC)', `${hex(ram[0xEB])} ${hex(ram[0xEC])}`],
      ['Piezas encontradas ($4EF5)', this.piecesSummary(ram)],
    ];
    const tower = towerSummary(m);
    if (tower) {
      rows.push(['Torre: pisos en el mapa', `${tower.top}-${tower.top + 5} de 0-${WORLD_ROWS - 1} (agente en el ${tower.row})`]);
      rows.push(['Torre: sala actual', tower.current === null ? '—' : `${tower.current} de ${tower.rooms}`]);
      const an = m.android;
      if (an) {
        const a = an.active, M = an.mem;
        rows.push(['Androide', `puede estar en ${an.hosts.size} salas` +
          (a ? ` · está acá (${a.mode}, columna ${a.cell % 40}, fila ${Math.floor(a.cell / 40)}, brazos: ${a.pose ? a.pose.anim : '—'})` : '') +
          ` · frases dichas: ${an.spoken.length}`]);
        rows.push(['Androide: memoria', `piezas ${M.pieces.length} · muebles ${M.searches} (vacíos ${M.nothing}) · saltos ${M.jumps}` +
          ` (sobre robots ${M.jumpRobots}) · robots esquivados ${M.dodges} · caídas ${M.falls} · muertes ${M.deaths.length}` +
          ` · salas ${M.rooms.size} · piso más alto ${M.maxFloor} · plataformas ${M.lifts}`]);
        const md = an.mood;
        rows.push(['Androide: ánimo', `${an.moodName} · ira ${md.ira.toFixed(2)} · miedo ${md.miedo.toFixed(2)} · alegría ${md.alegria.toFixed(2)}`]);
      }
      rows.push(['Torre: puerta de salida', tower.exitOpen ? `abierta (piso 0)${tower.rule === 'always' ? ', desde el principio' : ''}` :
        `cerrada (${tower.rule === 'pieces' ? `piezas ${tower.piecesFound}/36` : `tarjetas ${tower.solved}/9`})`]);
    }
    const term = m.terminal;
    if (term) {
      const ia = term.ai.state === 'on' ? `IA ${term.ai.model}` : term.ai.state === 'checking' ? 'IA: conectando' : `sin IA (${term.ai.reason || '—'})`;
      rows.push(['Terminal C64', `${term.active ? `abierta${term.waiting ? ` · esperando: ${term.waiting}` : ''}` : 'cerrada'} · ${ia}` +
        ` · comandos en el historial: ${term.history.length}`]);
    }
    $('#debug-table').html(rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td class="font-monospace">${v}</td></tr>`).join(''));
    let pc = c.pc, out = '';
    for (let i = 0; i < 6; i++) {
      const ins = disasmAt(m.bus, pc);
      const bytes = ins.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
      out += `${i === 0 ? '▶' : ' '} ${pc.toString(16).toUpperCase().padStart(4, '0')}  ${bytes.padEnd(8)}  ${ins.text}\n`;
      pc = (pc + ins.len) & 0xFFFF;
    }
    $('#debug-disasm').text(out);
  }
}

$(() => {
  const app = new App();
  app.init();
  window.impossibleMission = app; // acceso desde la consola para depurar
});
