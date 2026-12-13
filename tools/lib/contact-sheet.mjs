// Compone varias capturas (índices de paleta 384x272) en una hoja de contactos PNG a media escala.
import { encodePNG } from './png.mjs';
import { writeFileSync } from 'node:fs';
import { PALETTE_COLODORE } from '../../src/graphics/vic2.js';

export function writeContactSheet(path, frames, { cols = 6, w = 384, h = 272, half = true, labels = [] } = {}) {
  const fw = half ? w / 2 : w, fh = half ? h / 2 : h;
  const rows = Math.ceil(frames.length / cols);
  const W = cols * (fw + 4), H = rows * (fh + 4);
  const rgb = new Uint8Array(W * H * 3).fill(64);
  frames.forEach((fr, i) => {
    const ox = (i % cols) * (fw + 4) + 2, oy = Math.floor(i / cols) * (fh + 4) + 2;
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const c = PALETTE_COLODORE[fr[(half ? y * 2 : y) * w + (half ? x * 2 : x)] & 15];
      const o = ((oy + y) * W + ox + x) * 3;
      rgb[o] = (c >> 16) & 255; rgb[o + 1] = (c >> 8) & 255; rgb[o + 2] = c & 255;
    }
  });
  writeFileSync(path, encodePNG(W, H, rgb));
  void labels;
}
