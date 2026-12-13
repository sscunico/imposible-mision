// Dibuja el cuadro del VIC-II (índices de color 384x272) en un <canvas>, sin suavizado.
// El cuadro lógico se pinta en un canvas fuera de pantalla del tamaño original y se escala con
// imageSmoothingEnabled = false, respetando la proporción de píxel PAL (0,9365) o píxeles cuadrados.

import { PAL, PALETTE_COLODORE } from './vic2.js';

export const PALETTES = {
  colodore: PALETTE_COLODORE,
  pepto: [
    0x000000, 0xFFFFFF, 0x68372B, 0x70A4B2, 0x6F3D86, 0x588D43, 0x352879, 0xB8C76F,
    0x6F4F25, 0x433900, 0x9A6759, 0x444444, 0x6C6C6C, 0x9AD284, 0x6C5EB5, 0x959595,
  ],
};

export const PAL_PIXEL_ASPECT = 0.9365;

// Qué parte del cuadro se muestra. La zona de juego del VIC-II (40 x 25 caracteres, 320 x 200) está en (32, 35) del
// cuadro de 384 x 272; alrededor va el borde, donde un C64 sin trucos no muestra ni letras ni sprites.
//  - full: el cuadro entero, con todo el borde (como en un televisor);
//  - trim: un borde fino de 4 píxeles y, abajo, hasta la línea 260 (ahí salen los subtítulos de Centinela): la
//    pantalla del juego se ve un 18 % más grande en el mismo lugar.
export const CROPS = {
  full: { x: 0, y: 0, w: PAL.VISIBLE_W, h: PAL.VISIBLE_H },
  trim: { x: 28, y: 31, w: 328, h: 230 },
};

export class CanvasRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.off = document.createElement('canvas');
    this.off.width = PAL.VISIBLE_W;
    this.off.height = PAL.VISIBLE_H;
    this.offCtx = this.off.getContext('2d', { alpha: false });
    this.image = this.offCtx.createImageData(PAL.VISIBLE_W, PAL.VISIBLE_H);
    this.pix32 = new Uint32Array(this.image.data.buffer);
    this.aspect = 'pal';
    this.integer = false;
    this.setCrop('full');
    this.setPalette('colodore');
    this.clear();
  }

  setCrop(name) {
    this.cropName = name in CROPS ? name : 'full';
    this.crop = CROPS[this.cropName];
  }

  setPalette(name) {
    const p = PALETTES[name] || PALETTES.colodore;
    this.paletteName = name in PALETTES ? name : 'colodore';
    // ImageData es RGBA en memoria; en Uint32 little-endian queda A<<24 | B<<16 | G<<8 | R
    this.pal32 = Uint32Array.from(p, c => (0xFF000000 | ((c & 0xFF) << 16) | (c & 0xFF00) | ((c >> 16) & 0xFF)) >>> 0);
  }

  clear() {
    this.pix32.fill(0xFF000000);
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
    const par = this.aspect === 'pal' ? PAL_PIXEL_ASPECT : 1;
    const baseW = this.crop.w * par, baseH = this.crop.h;
    let scale = Math.min(availW / baseW, availH / baseH);
    if (this.integer && scale >= 1) scale = Math.floor(scale);
    scale = Math.max(scale, 0.5);
    const cssW = Math.floor(baseW * scale), cssH = Math.floor(baseH * scale);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.blit();
    return { cssW, cssH, scale };
  }
}
