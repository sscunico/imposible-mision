// Lo que comparten las rayas de carga (src/loader.js, que corre antes que el resto de la página) y la interfaz
// (src/main.js): dónde se guardan las opciones, las opciones de la imagen y el tamaño de la pantalla del juego.

export const SETTINGS_KEY = 'impossible-mission-c64.settings.v1';
export const SCREEN_DEFAULTS = { palette: 'colodore', aspect: 'pal', integer: false, border: 'trim', intro: true,
  touchControls: 'auto' };

// Los controles táctiles (src/ui/touch.js): 'auto' (en pantallas táctiles), 'on' o 'off'.
export function touchWanted(s) {
  const v = s.touchControls || 'auto';
  return v === 'on' || (v === 'auto' && !!window.matchMedia?.('(pointer: coarse)').matches);
}
// El alto que de verdad se ve (sin la barra del navegador ni el teclado del sistema): en --app-h, para la página del
// juego. En algunos celulares (y en vistas previas dentro de otra página) 100dvh queda más alto que lo visible y lo de
// abajo (la cruz, el fuego, el teclado de la terminal) se cortaba.
export function trackViewportHeight() {
  const root = document.documentElement, vv = window.visualViewport;
  const set = () => root.style.setProperty('--app-h', `${Math.round(vv ? vv.height : window.innerHeight)}px`);
  set();
  vv?.addEventListener('resize', set);
  window.addEventListener('resize', set);
  window.addEventListener('orientationchange', () => setTimeout(set, 250));
}

export function applyTouch(s) {
  document.body?.classList.toggle('touch-on', touchWanted(s));
}

// Las opciones guardadas tal cual (sin completar con los valores de fábrica).
export function readStoredSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    return s && typeof s === 'object' ? s : {};
  } catch {
    return {};
  }
}

export function applyScreenSettings(renderer, s) {
  renderer.setPalette(s.palette);
  renderer.aspect = s.aspect;
  renderer.setCrop(s.border);
  renderer.integer = !!s.integer;
}

// ¿El sistema pide menos movimiento? Entonces las rayas de la carga cambian despacio.
export const prefersCalm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// La pantalla ocupa todo el espacio de .stage que dejan los botones (al lado en pantallas anchas, abajo en las
// angostas o paradas), conservando la proporción; la caja negra se ajusta a la pantalla, así los botones quedan
// pegados a ella. Devuelve el tamaño en px CSS.
export function fitScreen(renderer) {
  const wrap = document.getElementById('screen-wrap'), stage = document.querySelector('.stage');
  const bar = document.getElementById('toolbar');
  if (!wrap || !stage) return null;
  if (document.fullscreenElement === wrap) return renderer.layout(window.innerWidth, window.innerHeight);
  const cs = getComputedStyle(wrap), st = getComputedStyle(stage);
  const gap = parseFloat(st.columnGap) || 8;
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const beside = st.flexDirection === 'row';
  // (el relleno de .stage es el lugar de los controles táctiles: a los costados o abajo)
  const inX = parseFloat(st.paddingLeft) + parseFloat(st.paddingRight), inY = parseFloat(st.paddingTop) + parseFloat(st.paddingBottom);
  const availW = stage.clientWidth - inX - padX - (beside && bar ? bar.offsetWidth + gap : 0);
  const availH = stage.clientHeight - inY - padY - (!beside && bar ? bar.offsetHeight + gap : 0);
  const size = renderer.layout(Math.max(160, availW), Math.max(120, availH));
  wrap.style.width = `${size.cssW + padX}px`;
  wrap.style.height = `${size.cssH + padY}px`;
  // Con los botones abajo, el alto que le sobra a la pantalla (entre los botones del emulador y el lugar de los
  // controles táctiles): ahí suben un poco la cruz, el fuego y el teclado de la terminal (styles.css), sin taparlos ni
  // achicar la pantalla. No cambia el relleno de .stage, así que no vuelve a cambiar este cálculo.
  stage.style.setProperty('--screen-spare', `${beside ? 0 : Math.max(0, Math.floor(availH - size.cssH))}px`);
  wrap.classList.add('is-sized');
  return size;
}
