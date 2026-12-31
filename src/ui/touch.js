// Controles táctiles para jugar en el celular (no son del juego original): una cruz de 8 direcciones a la izquierda y,
// a la derecha, el botón de fuego y unos botones chicos (hablar, mapa, pausa y el teclado de la terminal).
//
// Cómo se pensó (lo que recomiendan las guías de controles táctiles: Apple, Android, MDN, Microsoft):
//  - No tapan la imagen: acostado, van en los costados que sobran (la pantalla del C64 es más angosta que la del
//    celular); parado, abajo de la imagen. src/ui/screen.js le resta a la pantalla el lugar que ocupan.
//  - En la zona de los pulgares, grandes (la cruz de 9,5 rem, con flechas grandes y nada en el medio, y el fuego de 4,6 rem) y separados, para no errarle.
//  - Multitáctil: cada control escucha sus propios punteros (Pointer Events con captura), así se puede caminar y
//    disparar a la vez; al cancelarse un toque se suelta todo (nada queda trabado).
//  - touch-action: none (sin zoom ni desplazamiento al tocar), sin menú de "mantener apretado" ni selección de texto;
//    un golpecito de vibración al cambiar de dirección o al disparar, si el celular lo permite.
//  - Se muestran solos en pantallas táctiles (pointer: coarse) y se pueden ocultar o mostrar con un botón.
//  - Mandan las mismas teclas que el teclado (las asignadas en Controles), así funcionan igual en el juego, en el menú
//    de la charla y con el mapa del truco.

// La dirección de la cruz según el ángulo (8 sectores de 45°, empezando a la derecha y girando hacia abajo).
const SECTORS = [['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up'], ['up'], ['up', 'right']];
// Lo que se ignora en el medio de la cruz (fracción del radio).
export const DEAD_ZONE = 0.22;

// Las acciones de la cruz para un punto (dx, dy desde el centro, r el radio): [] en el medio.
export function padActions(dx, dy, r) {
  if (Math.hypot(dx, dy) < r * DEAD_ZONE) return [];
  const a = Math.atan2(dy, dx);
  const k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return SECTORS[k];
}

const buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* sin vibración */ } };

export class TouchControls {
  // press(action, down): aprieta o suelta una acción ('up', 'down', 'left', 'right', 'fire', 'talk', 'map').
  // onPause(): el botón chico que no es una tecla del juego.
  constructor(root, { press, onPause = () => {} }) {
    this.root = root;
    this.press = press;
    this.held = new Set();
    this.pad = root.querySelector('.tc-pad');
    this.padActions = [];
    this.padPointer = null;
    root.addEventListener('contextmenu', e => e.preventDefault());
    this.bindPad();
    for (const b of root.querySelectorAll('[data-hold]')) this.bindHold(b, b.dataset.hold);
    for (const b of root.querySelectorAll('[data-tap]')) {
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        buzz(8);
        const what = b.dataset.tap;
        if (what === 'pause') onPause();
        else { this.press(what, true); setTimeout(() => this.press(what, false), 90); }
      });
    }
  }

  set(action, down) {
    if (down === this.held.has(action)) return;
    if (down) this.held.add(action); else this.held.delete(action);
    this.press(action, down);
  }

  // La cruz: un solo dedo; al moverlo cambia de dirección sin levantarlo.
  bindPad() {
    const pad = this.pad;
    if (!pad) return;
    const update = e => {
      const r = pad.getBoundingClientRect(), rad = r.width / 2;
      const next = padActions(e.clientX - (r.left + rad), e.clientY - (r.top + r.height / 2), rad);
      const was = this.padActions;
      if (next.join() === was.join()) return;
      for (const a of was) if (!next.includes(a)) this.set(a, false);
      for (const a of next) if (!was.includes(a)) this.set(a, true);
      this.padActions = next;
      if (next.length) buzz(6);
      for (const d of ['up', 'down', 'left', 'right']) pad.classList.toggle(`is-${d}`, next.includes(d));
    };
    const end = e => {
      if (e.pointerId !== this.padPointer) return;
      this.padPointer = null;
      for (const a of this.padActions) this.set(a, false);
      this.padActions = [];
      pad.classList.remove('is-up', 'is-down', 'is-left', 'is-right', 'is-on');
    };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.padPointer !== null) return;
      this.padPointer = e.pointerId;
      pad.setPointerCapture?.(e.pointerId);
      pad.classList.add('is-on');
      update(e);
    });
    pad.addEventListener('pointermove', e => { if (e.pointerId === this.padPointer) update(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(t, end);
  }

  // Un botón que se mantiene apretado (fuego).
  bindHold(b, action) {
    let id = null;
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      b.setPointerCapture?.(e.pointerId);
      b.classList.add('is-on');
      buzz(10);
      this.set(action, true);
    });
    const end = e => {
      if (e.pointerId !== id) return;
      id = null;
      b.classList.remove('is-on');
      this.set(action, false);
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, end);
  }

  // Suelta todo (al ocultarlos, al perder el foco la página).
  releaseAll() {
    for (const a of [...this.held]) this.set(a, false);
    this.padActions = [];
    this.padPointer = null;
    this.pad?.classList.remove('is-up', 'is-down', 'is-left', 'is-right', 'is-on');
  }

  // Qué botones chicos se ven (hablar con la charla, el mapa con el truco, el teclado con la terminal abierta).
  setButtons(show) {
    for (const [what, on] of Object.entries(show)) {
      const b = this.root.querySelector(`[data-tap="${what}"]`);
      if (b) b.hidden = !on;
    }
  }
}

// ======================= el teclado de la terminal =======================
// Con una terminal abierta (src/game/terminal.js), en vez de la cruz y el fuego: un teclado propio en pantalla (el del
// celular no siempre sale solo, y tapa media pantalla), con los números siempre arriba, las letras o los símbolos, y
// abajo cambiar a símbolos, espacio, borrar, Enter y SALIR (como Esc). Manda cada tecla como la del teclado de la PC.
export const KEYBOARD_LAYERS = {
  abc: ['QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM,.'],
  sym: ['!"#$%&/()=', '?¿¡:;\'+-*@', '<>[]_^\\|~'],
};
const DIGITS = '1234567890';

export class TouchKeyboard {
  // onKey(key): 'A', '1', ' ', 'Backspace', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp' o 'paste' (PEGAR).
  constructor(root, { onKey }) {
    this.root = root;
    this.onKey = onKey;
    this.layer = 'abc';
    root.addEventListener('contextmenu', e => e.preventDefault());
    this.render();
  }

  key(label, key, cls = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tk-key ${cls}`.trim();
    b.textContent = label;
    b.dataset.key = key;
    return b;
  }

  render() {
    const root = this.root;
    root.textContent = '';
    const rows = [DIGITS, ...KEYBOARD_LAYERS[this.layer]];
    rows.forEach((row, i) => {
      const r = document.createElement('div');
      r.className = 'tk-row';
      for (const ch of row) r.append(this.key(ch, ch));
      if (i === rows.length - 1) r.append(this.key('⌫', 'Backspace', 'tk-wide'));
      root.append(r);
    });
    const last = document.createElement('div');
    last.className = 'tk-row';
    last.append(
      this.key(this.layer === 'abc' ? '#+=' : 'ABC', 'layer', 'tk-wide'),
      this.key('◄', 'ArrowLeft'), this.key('►', 'ArrowRight'), this.key('▲', 'ArrowUp'),
      this.key('ESPACIO', ' ', 'tk-space'),
      this.key('PEGAR', 'paste', 'tk-wide'),
      this.key('ENTER', 'Enter', 'tk-wide tk-enter'),
      this.key('SALIR', 'Escape', 'tk-wide tk-exit'),
    );
    root.append(last);
    for (const b of root.querySelectorAll('.tk-key')) {
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        b.classList.add('is-on');
        buzz(6);
        const k = b.dataset.key;
        if (k === 'layer') { this.layer = this.layer === 'abc' ? 'sym' : 'abc'; this.render(); return; }
        this.onKey(k);
      });
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('is-on'));
    }
  }
}
