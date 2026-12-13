// Corrección de la línea que parpadea arriba del tablero del ascensor (la última línea del dibujo del pasillo, la
// línea 170 de la pantalla).
//
// En el pasillo, la interrupción de la línea 170 ($836D) pone los colores del tablero: $D022 = $0E, $D023 = $06,
// $D021 = $00 y después el juego de caracteres ($D018). Los tres colores se escriben mientras se dibuja esa misma línea
// (ciclos 44 a 61): todo lo que queda a la derecha del momento del cambio sale con los colores del tablero, y como la
// interrupción no llega siempre en el mismo ciclo (según la instrucción que estaba haciendo el programa), ese punto
// salta unos 40 píxeles de un cuadro a otro. Así parpadea la línea, sobre todo mientras se mueve el ascensor o el agente.
//
// La corrección guarda esos tres colores y los escribe recién antes de cambiar el juego de caracteres ($8387), que ya
// cae en el borde derecho (o al principio de la línea siguiente): la línea 170 sale entera con los colores del
// pasillo y el tablero empieza igual que antes. No cambia la memoria ni el tiempo del programa.

export const SPLIT = { colors: 0x8376, charset: 0x8387 };
// LDA #$0E / STA $D022 / LDA #$06 / STA $D023 / LDA #$00 / STA $D021 / LDA #$06 / STA $D018
const SIGNATURE = [0xA9, 0x0E, 0x8D, 0x22, 0xD0, 0xA9, 0x06, 0x8D, 0x23, 0xD0, 0xA9, 0x00, 0x8D, 0x21, 0xD0,
  0xA9, 0x06, 0x8D, 0x18, 0xD0];
const COLORS = new Set([0x21, 0x22, 0x23]);

export function installSplitFix(m) {
  const ram = m.bus.ram;
  if (!SIGNATURE.every((b, i) => ram[SPLIT.colors + i] === b)) return null;
  const vic = m.vic, write = vic.write.bind(vic);
  const fix = { deferred: 0, pending: null };
  vic.write = (r, v) => {
    if (fix.pending && COLORS.has(r)) { fix.pending.push([r, v]); return; }
    write(r, v);
  };
  m.addHook(SPLIT.colors, () => { fix.pending = []; });
  m.addHook(SPLIT.charset, () => {
    const p = fix.pending;
    if (!p) return;
    fix.pending = null;
    for (const [r, v] of p) write(r, v);
    fix.deferred += p.length;
  });
  return fix;
}
