// Rayas de carga al estilo de un Commodore 64 que lee un casete: es lo único que se ve en la pantalla al abrir la
// página, durante 1 segundo (con el botón de "play" encima: el juego empieza cuando lo apretás, src/main.js).
// Como hacían los cargadores rápidos (turbo) de la época, con la pantalla apagada el borde cambia de color con cada
// pulso que llega del casete:
//  1. el tono piloto (un cuarto de segundo): pulsos parejos, rayas iguales en azul y celeste que se corren;
//  2. los datos (tres cuartos de segundo): pulsos cortos y largos, rayas finas de alto distinto y de muchos colores (el
//     de los últimos 4 bits leídos, como los cargadores que escribían en $D020 el byte que iban armando), 50 veces por
//     segundo como en un C64 PAL. Si el resto de la página (build/app.js pesa 9 MB) tarda más, siguen hasta que cargue;
//  3. terminada la carga (done), siguen las rayas de muchos colores, igual de rápidas (50 cambios por segundo), hasta
//     que se aprieta el botón de "play" (pedido del usuario: que se vean todos los colores, no sólo azul y celeste).
// El segundo es de rayas que se ven: si pasa un rato sin dibujar (la pestaña estaba oculta o la página estaba
// ocupada cargando), siguen desde donde estaban. Todo en el cuadro de 384 x 272 con los 16 colores del C64 (el mismo
// que dibuja el VIC-II), así sale con la paleta y el borde elegidos en Opciones. Con la opción apagada no hay rayas:
// la pantalla queda negra y la carga ya está terminada.

import { PAL } from './vic2.js';

const W = PAL.VISIBLE_W, H = PAL.VISIBLE_H;
export const STRIPE_COLORS = { pilot: [6, 14], off: 0 };

// Cada cuánto cambian las rayas (ms): un cuadro PAL mientras carga; más despacio después. Con "reducir movimiento"
// del sistema, menos de 3 veces por segundo siempre.
const FRAME_MS = { pilot: 20, data: 20, idle: 20 };   // también esperando el play, a 50 por segundo (pedido del usuario)
const CALM_FRAME_MS = 400;
const PAUSE_MS = 250;   // más que esto sin dibujar es una pausa: no cuenta para el segundo de rayas
// Pulsos del casete medidos en líneas de pantalla (una línea = 64 µs): el piloto es parejo; los datos, un pulso corto
// (bit 0) o largo (bit 1). Como los pulsos no van al ritmo de la pantalla, las rayas caen en otro lugar en cada cuadro.
const PILOT_PULSE = 3.4, SHORT_PULSE = 2.8, LONG_PULSE = 5.2;

// Las etapas: cuánto duran (ms) y qué rayas muestran (en total, 1 segundo). La de los datos no termina hasta que
// cargó la página.
const STEPS = [
  { phase: 'piloto', ms: 250, mode: 'pilot' },
  { phase: 'datos', ms: 750, waitReady: true, mode: 'data' },
  { phase: 'listo', ms: Infinity, mode: 'idle' },
];
export const LOADING_MS = STEPS[0].ms + STEPS[1].ms;

export class LoadingScreen {
  // animate: false deja la pantalla negra (opción apagada); calm: rayas lentas ("reducir movimiento"); ready: la
  // página ya cargó; seed: para repetir las mismas rayas.
  constructor({ animate = true, calm = false, ready = false, seed } = {}) {
    this.calm = calm;
    this.rng = (seed ?? Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0 || 0x9E3779B9;
    this.frame = new Uint8Array(W * H);
    this.color = 0;          // color del borde que va dejando cada pulso de datos
    this.edge = null;        // línea (contada desde que empezó la carga) donde termina el pulso de datos actual
    this.tick = -1;          // último cuadro de rayas dibujado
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

  get phase() { return this.off ? 'apagada' : this.step < 0 ? 'piloto' : STEPS[this.step].phase; }
  // Terminó la carga (1 segundo de rayas, o enseguida con la opción apagada): ya puede arrancar el juego.
  get done() { return this.off || this.phase === 'listo'; }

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
  stop() { this.stopped = true; }

  // Avanza hasta el momento "now" (ms, el reloj de performance.now()). Devuelve true si el cuadro cambió (hay que
  // volver a dibujarlo); el cuadro queda en this.frame.
  update(now) {
    if (this.stopped) return false;
    if (this.lastNow !== null && this.t0 !== null && now - this.lastNow > PAUSE_MS) {
      const gap = now - this.lastNow - FRAME_MS.data;   // la pausa no cuenta: las rayas siguen desde donde estaban
      this.t0 += gap;
      this.stepAt += gap;
    }
    this.lastNow = now;
    this.now = now;
    if (!this.off) {
      if (this.t0 === null) { this.t0 = now; this.enterStep(0, now); }
      this.advance(now);
      const mode = STEPS[this.step].mode;
      const k = Math.floor((now - this.t0) / (this.calm ? CALM_FRAME_MS : FRAME_MS[mode]));
      if (k !== this.tick) { this.tick = k; this.stripes(mode, k); this.dirty = true; }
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
    for (;;) {
      const st = STEPS[this.step];
      if (now - this.stepAt < st.ms || (st.waitReady && !this.ready)) return;
      // La etapa siguiente empieza cuando terminó ésta o, si esperaba a la página, cuando la página estuvo lista.
      const end = this.stepAt + st.ms;
      this.enterStep(this.step + 1, st.waitReady ? Math.max(end, this.readyAt) : end);
    }
  }

  rand() {
    let x = this.rng;
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    this.rng = x;
    return x;
  }

  // Las rayas del cuadro número k: cada línea del cuadro, de un solo color.
  stripes(mode, k) {
    const f = this.frame;
    const g0 = k * PAL.LINES + PAL.VISIBLE_Y0;   // primera línea visible de este cuadro, contada desde el principio
    if (mode === 'pilot') {
      for (let y = 0; y < H; y++) f.fill(STRIPE_COLORS.pilot[Math.floor((g0 + y) / PILOT_PULSE) & 1], y * W, y * W + W);
      return;
    }
    // Datos: cada pulso es un bit (corto 0, largo 1) que entra al byte que se va armando, y el borde toma sus últimos
    // 4 bits; los pulsos siguen entre cuadro y cuadro (también en las líneas que no se ven). Tras un salto grande (la
    // pestaña estuvo oculta) se retoma desde este cuadro.
    // (también si quedaron adelante: al pasar a la espera, más lenta, los cuadros se cuentan de nuevo)
    if (this.edge === null || this.edge < g0 - 2 * PAL.LINES || this.edge > g0 + 2 * PAL.LINES) this.edge = g0;
    let bits = 0, left = 0;
    for (let y = 0; y < H; y++) {
      const g = g0 + y;
      while (this.edge <= g) {
        if (!left) { bits = this.rand(); left = 32; }
        const one = bits & 1;
        bits >>>= 1;
        left--;
        this.color = ((this.color << 1) | one) & 15;
        this.edge += one ? LONG_PULSE : SHORT_PULSE;
      }
      f.fill(this.color, y * W, y * W + W);
    }
  }
}
