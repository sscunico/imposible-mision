// build/loader.js: lo primero que corre en index.html, antes que el resto de la página (build/app.js pesa 9 MB y
// tarda en cargar). Le da a la pantalla del juego su tamaño final desde el primer cuadro y muestra las rayas de carga
// de un C64 con casete (src/graphics/c64-loading.js) hasta que la interfaz (src/main.js) se hace cargo con handOff().

import { CanvasRenderer } from './graphics/canvas-renderer.js';
import { LoadingScreen } from './graphics/c64-loading.js';
import { SCREEN_DEFAULTS, readStoredSettings, applyScreenSettings, applyTouch, fitScreen, prefersCalm, trackViewportHeight } from './ui/screen.js';
import { Account } from './ui/account.js';
import { createAccountView } from './ui/account-view.js';
import { startPresence } from './ui/presence.js';

// La cuenta de Google (src/ui/account.js): el botón para entrar está desde el principio, aunque el juego tarde en bajar.
const account = new Account();
const accountView = createAccountView(account);
account.init().catch(() => {});

// El aviso de que la página está abierta, para el tráfico del sitio (src/ui/presence.js): se juega si hay una partida
// andando y sin pausa (src/main.js). Al entrar con Google avisa enseguida, para que el servidor sepa quién es.
const presence = startPresence({ playing: () => { const app = window.impossibleMission; return !!(app && app.machine && !app.paused); } });
account.onSession = () => presence?.now();

const canvas = document.getElementById('screen');
if (canvas) {
  const s = { ...SCREEN_DEFAULTS, ...readStoredSettings() };
  const renderer = new CanvasRenderer(canvas);
  applyScreenSettings(renderer, s);
  trackViewportHeight();               // (el alto visible de verdad, antes de medir)
  applyTouch(s);                       // (los controles táctiles le sacan lugar a la pantalla: antes de medir)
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
  window.addEventListener('resize', onResize);
  // Play (o Enter) mientras todavía baja el juego: el botón se vuelve una ruedita que gira y el juego arranca solo
  // apenas termina de cargar (src/main.js mira wantStart).
  const play = document.getElementById('btn-play');
  const want = e => {
    if (boot.handedOffAt) return;
    if (e.type === 'keydown' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    boot.wantStart = true;
    play?.classList.add('is-loading');
    play?.setAttribute('aria-label', 'Cargando el juego…');
    const status = document.getElementById('status');
    if (status) status.textContent = 'Cargando el juego… arranca solo apenas termine.';
  };
  play?.addEventListener('click', want);
  window.addEventListener('keydown', want);
  const boot = window.impossibleMissionBoot = {
    renderer, intro, account, accountView, sizedAt: performance.now(), firstSize: size && { w: size.cssW, h: size.cssH },
    // La interfaz ya cargó: sigue ella con las rayas, en su propio bucle.
    handOff() {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      play?.removeEventListener('click', want);
      window.removeEventListener('keydown', want);
      intro.markReady(performance.now());
      this.handedOffAt = performance.now();
      return { renderer, intro, account, accountView };
    },
  };
}
