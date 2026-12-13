// Teclado de la PC -> matriz del C64 (mapeo posicional por event.code) y controles de movimiento/disparo, que
// van al joystick emulado (puerto 2) o a teclas del C64 según el modo del juego (ver route()).
// Cada tecla de la PC puede apretar varias teclas del C64 (p. ej. F2 = SHIFT + F1); se lleva un conteo por
// tecla del C64 para que soltar una combinación no libere una tecla que sigue apretada por otra vía.

import { C64_KEYS } from './keyboard-matrix.js';
import { JOY } from '../machine/c64.js';

// event.code -> teclas del C64
export const PC_TO_C64 = (() => {
  const map = {};
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') map['Key' + ch] = [ch];
  for (let d = 0; d <= 9; d++) map['Digit' + d] = [String(d)];
  Object.assign(map, {
    Space: ['SPACE'], Enter: ['RETURN'], NumpadEnter: ['RETURN'], Backspace: ['DEL'], Delete: ['DEL'],
    Home: ['HOME'], Escape: ['STOP'], Tab: ['CTRL'], ShiftLeft: ['LSHIFT'], ShiftRight: ['RSHIFT'],
    Minus: ['PLUS'], Equal: ['MINUS'], BracketLeft: ['AT'], BracketRight: ['ASTERISK'], Backslash: ['POUND'],
    Semicolon: ['COLON'], Quote: ['SEMICOLON'], Comma: ['COMMA'], Period: ['PERIOD'], Slash: ['SLASH'],
    Backquote: ['LEFTARROW'], End: ['UPARROW'], Insert: ['EQUALS'],
    F1: ['F1'], F2: ['LSHIFT', 'F1'], F3: ['F3'], F4: ['LSHIFT', 'F3'],
    F5: ['F5'], F6: ['LSHIFT', 'F5'], F7: ['F7'], F8: ['LSHIFT', 'F7'],
    ArrowDown: ['CRSR_DOWN'], ArrowRight: ['CRSR_RIGHT'], ArrowUp: ['LSHIFT', 'CRSR_DOWN'], ArrowLeft: ['LSHIFT', 'CRSR_RIGHT'],
  });
  return map;
})();

export const JOY_ACTIONS = ['up', 'down', 'left', 'right', 'fire'];
export const JOY_BITS = { up: JOY.UP, down: JOY.DOWN, left: JOY.LEFT, right: JOY.RIGHT, fire: JOY.FIRE };
export const DEFAULT_JOY_BINDINGS = {
  up: ['ArrowUp', 'Numpad8'], down: ['ArrowDown', 'Numpad2'], left: ['ArrowLeft', 'Numpad4'],
  right: ['ArrowRight', 'Numpad6'], fire: ['ControlRight', 'ControlLeft', 'Numpad0'],
};
export const RESTORE_CODE = 'PageUp';

export class PcKeyboard {
  static MIN_HOLD_FRAMES = 3;

  // gameKeys (opcional): acción -> tecla del C64 que usa el juego en su modo teclado (ver route()).
  constructor(machine, bindings = DEFAULT_JOY_BINDINGS, gameKeys = null) {
    this.machine = machine;
    this.counts = new Uint8Array(64);
    this.down = new Map();       // event.code -> { c64: [...], joy: bit }
    this.joyKeys = 0;            // bits del joystick por teclado
    this.gameKeys = gameKeys;
    this.virtualBits = 0;        // acciones que hoy se mandan como teclas del C64 (modo teclado del juego)
    this.setBindings(bindings);
  }

  // Reparte las acciones de movimiento y disparo (bits de joystick que vienen de las teclas asignadas y del
  // gamepad) según el modo de control del juego: en modo joystick van al puerto 2; en modo teclado se aprietan
  // las teclas del C64 de gameKeys (contadas aparte, así soltar una flecha no suelta la misma tecla apretada
  // directamente). Devuelve el valor para el puerto 2. Llamar una vez por cuadro, antes de emular.
  route(bits, joystickMode) {
    const want = (joystickMode || !this.gameKeys) ? 0 : bits;
    if (want !== this.virtualBits) {
      for (const a of JOY_ACTIONS) {
        const bit = JOY_BITS[a], was = (this.virtualBits & bit) !== 0, now = (want & bit) !== 0;
        if (now !== was) this.press(this.gameKeys[a], now ? +1 : -1);
      }
      this.virtualBits = want;
    }
    return (joystickMode || !this.gameKeys) ? bits : 0;
  }

  setMachine(m) { this.machine = m; this.reset(); }

  setBindings(b) {
    this.bindings = JSON.parse(JSON.stringify(b));
    this.joyByCode = new Map();
    for (const a of JOY_ACTIONS) for (const code of this.bindings[a] || []) this.joyByCode.set(code, JOY_BITS[a]);
  }

  // true si la tecla la usa el emulador (para hacer preventDefault)
  handles(code) { return this.joyByCode.has(code) || code in PC_TO_C64 || code === RESTORE_CODE; }

  keyDown(code) {
    if (this.down.has(code)) {
      this.down.get(code).releasePending = false;   // se volvió a apretar antes de soltarse
      return true;
    }
    const frame = this.machine ? this.machine.framesDone : 0;
    if (code === RESTORE_CODE) { this.machine?.pressRestore(); this.down.set(code, { c64: [], joy: 0, frame }); return true; }
    const joy = this.joyByCode.get(code) || 0;
    const c64 = joy ? [] : (PC_TO_C64[code] || []);
    if (!joy && !c64.length) return false;
    this.down.set(code, { c64, joy, frame, releasePending: false });
    for (const k of c64) this.press(k, +1);
    this.recomputeJoy();
    return true;
  }

  // Una pulsación más corta que MIN_HOLD_FRAMES cuadros emulados se sostiene hasta cumplirlos: el juego
  // lee el teclado en momentos puntuales y un toque muy breve (o un evento sintético) se perdería.
  keyUp(code) {
    const e = this.down.get(code);
    if (!e) return false;
    const now = this.machine ? this.machine.framesDone : 0;
    if (this.machine && now - e.frame < PcKeyboard.MIN_HOLD_FRAMES) { e.releasePending = true; return true; }
    this.release(code, e);
    return true;
  }

  release(code, e) {
    this.down.delete(code);
    for (const k of e.c64) this.press(k, -1);
    this.recomputeJoy();
  }

  // Llamar una vez por cuadro dibujado: libera las teclas cuya pulsación mínima ya se cumplió.
  update() {
    if (!this.machine) return;
    const now = this.machine.framesDone;
    for (const [code, e] of [...this.down]) {
      if (e.releasePending && now - e.frame >= PcKeyboard.MIN_HOLD_FRAMES) this.release(code, e);
    }
  }

  press(name, delta) {
    const [col, row] = C64_KEYS[name];
    const i = col * 8 + row;
    this.counts[i] = Math.max(0, this.counts[i] + delta);
    this.machine?.setKey(col, row, this.counts[i] > 0);
  }

  recomputeJoy() {
    let bits = 0;
    for (const e of this.down.values()) bits |= e.joy;
    this.joyKeys = bits;
  }

  reset() {
    this.down.clear();
    this.counts.fill(0);
    this.joyKeys = 0;
    this.virtualBits = 0;
    this.machine?.releaseAllKeys();
  }
}

// Gamepad estándar -> bits de joystick (y talk: los botones de los hombros, 5 y 6, para hablar con los personajes)
export function readGamepadBits() {
  if (!navigator.getGamepads) return { bits: 0, name: null, talk: false, map: false };
  let bits = 0, name = null, talk = false, map = false;
  for (const gp of navigator.getGamepads()) {
    if (!gp || !gp.connected) continue;
    name = name || gp.id;
    const b = i => gp.buttons[i] && gp.buttons[i].pressed;
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    if (b(12) || ay < -0.5) bits |= JOY.UP;
    if (b(13) || ay > 0.5) bits |= JOY.DOWN;
    if (b(14) || ax < -0.5) bits |= JOY.LEFT;
    if (b(15) || ax > 0.5) bits |= JOY.RIGHT;
    if (b(0) || b(1) || b(2) || b(3)) bits |= JOY.FIRE;
    if (b(4) || b(5)) talk = true;
    if (b(8)) map = true;                 // (Select / Back: el mapa del truco de las llaves)
  }
  return { bits, name, talk, map };
}
