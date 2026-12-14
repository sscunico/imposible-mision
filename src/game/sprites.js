// Sprites como los del Commodore 64 para el BASIC de la terminal (src/game/basic.js, src/game/terminal.js).
// Modificación: NO es parte del juego original. Los registros son los del chip de video VIC-II, pero en la memoria
// propia del BASIC (no la del juego): lo que se hace con POKE en la terminal no toca los sprites del juego.
//
//   53248+2*N, 53249+2*N  X e Y del sprite N (0-7)        53264  el bit N es el bit 8 de X (X > 255)
//   53269  qué sprites se ven (bit N)                       53271  agrandar a lo alto (bit N)
//   53275  detrás de las letras (bit N)                     53276  multicolor (bit N)
//   53277  agrandar a lo ancho (bit N)                      53278  choques entre sprites (se borra al leerlo)
//   53279  choques con las letras (se borra al leerlo)      53285, 53286  los dos colores compartidos (multicolor)
//   53287+N  color del sprite N                             2040+N  puntero del sprite N: los datos en puntero*64
//
// Cada sprite son 63 bytes: 21 renglones de 3 bytes (24 puntos). En multicolor, cada par de bits es un punto doble:
// 00 transparente, 01 el color de 53285, 10 el del sprite, 11 el de 53286. Como en el C64, X=24 e Y=50 son la esquina
// de arriba a la izquierda de la pantalla de texto, el borde tapa a los sprites, y el sprite 0 queda encima del 7.

export const VIC = 53248;
export const REG = {
  msbX: 16, enable: 21, expandY: 23, behind: 27, multi: 28, expandX: 29, hitSprite: 30, hitText: 31,
  mc0: 37, mc1: 38, color: 39,
};
export const POINTERS = 2040;
export const LEFT = 24, TOP = 50;          // coordenadas del sprite que caen en la esquina de la pantalla de texto

// Algún sprite prendido.
export const spritesOn = mem => mem[VIC + REG.enable] !== 0;

// Dibuja los sprites prendidos sobre la imagen (frame: un byte de color por punto, ancho W).
// area: la pantalla de texto en la imagen { x, y, w, h } (fuera de ella, el borde los tapa).
// text: una máscara del mismo tamaño que frame (1 donde hay letra) para "detrás de las letras" y los choques.
// Devuelve los choques de este cuadro: { sprite, text } (un bit por sprite).
export function drawSprites(frame, W, mem, area, text = null, owner = null) {
  const on = mem[VIC + REG.enable];
  let hitSprite = 0, hitText = 0;
  if (!on) return { sprite: 0, text: 0 };
  // Quién pintó cada punto (para los choques entre sprites): un bit por sprite.
  if (owner) owner.fill(0);
  const x1 = area.x + area.w, y1 = area.y + area.h;
  for (let n = 7; n >= 0; n--) {                       // del 7 al 0: el 0 queda arriba
    const bit = 1 << n;
    if (!(on & bit)) continue;
    const sx = mem[VIC + 2 * n] | (mem[VIC + REG.msbX] & bit ? 256 : 0);
    const sy = mem[VIC + 2 * n + 1];
    const data = mem[POINTERS + n] * 64;
    const color = mem[VIC + REG.color + n] & 15;
    const multi = !!(mem[VIC + REG.multi] & bit);
    const wide = mem[VIC + REG.expandX] & bit ? 2 : 1, tall = mem[VIC + REG.expandY] & bit ? 2 : 1;
    const behind = !!(mem[VIC + REG.behind] & bit);
    const colors = [0, mem[VIC + REG.mc0] & 15, color, mem[VIC + REG.mc1] & 15];
    const ox = area.x + sx - LEFT, oy = area.y + sy - TOP;
    for (let row = 0; row < 21; row++) {
      const bits = (mem[(data + row * 3) & 0xFFFF] << 16) | (mem[(data + row * 3 + 1) & 0xFFFF] << 8) | mem[(data + row * 3 + 2) & 0xFFFF];
      if (!bits) continue;
      for (let col = 0; col < 24; col++) {
        let c;
        if (multi) {
          if (col & 1) continue;                       // de a pares
          const pair = (bits >> (22 - col)) & 3;
          if (!pair) continue;
          c = colors[pair];
        } else {
          if (!(bits & (0x800000 >> col))) continue;
          c = color;
        }
        const span = (multi ? 2 : 1) * wide;
        for (let dy = 0; dy < tall; dy++) {
          const py = oy + row * tall + dy;
          if (py < area.y || py >= y1) continue;
          for (let dx = 0; dx < span; dx++) {
            const px = ox + col * wide + dx;
            if (px < area.x || px >= x1) continue;
            const i = py * W + px;
            if (text && text[i]) {
              hitText |= bit;
              if (behind) continue;                    // detrás de las letras: la letra se sigue viendo
            }
            if (owner) {
              if (owner[i]) hitSprite |= owner[i] | bit;
              owner[i] |= bit;
            }
            frame[i] = c;
          }
        }
      }
    }
  }
  return { sprite: hitSprite, text: hitText };
}

// Un sprite a partir de un dibujo de 21 renglones: de 24 caracteres ('#' o 'X' prendido) o, en multicolor, de 12
// ('1', '2' o '3' por cada punto doble; '.' transparente). Devuelve los 63 bytes.
export function spriteBytes(rows, { multi = false } = {}) {
  const out = [];
  for (let r = 0; r < 21; r++) {
    const line = (rows[r] || '').padEnd(multi ? 12 : 24, '.');
    let v = 0;
    if (multi) {
      for (let p = 0; p < 12; p++) v = (v << 2) | (Number(line[p]) & 3 || 0);
    } else {
      for (let c = 0; c < 24; c++) v = (v << 1) | (/[#X]/.test(line[c]) ? 1 : 0);
    }
    out.push((v >> 16) & 255, (v >> 8) & 255, v & 255);
  }
  return out;
}
