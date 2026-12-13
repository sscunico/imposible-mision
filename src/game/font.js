// Letras para escribir sobre la imagen terminada: los subtítulos de Centinela (src/game/android.js) y la terminal
// estilo Commodore 64 (src/game/terminal.js).
//  - Letras, dígitos y los signos * = > / . son los del juego de caracteres B que está en la memoria del juego (las
//    letras y los dígitos son los que el juego copia de la ROM de caracteres al arrancar).
//  - Las letras con tilde, la eñe, ¿ y ¡ son las de src/game/spanish.js.
//  - Los demás signos están dibujados acá, con el mismo trazo de 2 píxeles.

import { EXTRA_GLYPHS } from './spanish.js';

const CHARSET_B = 0x4800;
const B = { letters: 0x71, digits: 0x8B, punct: { '*': 0x95, '=': 0x96, '>': 0x97, '/': 0xDD, '.': 0xFE } };
const _ = '........';

export const SIGNS = new Map([
  ['?', ['..####..', '.##..##.', '.....##.', '....##..', '...##...', _, '...##...', _]],
  ['!', ['...##...', '...##...', '...##...', '...##...', '...##...', _, '...##...', _]],
  [',', [_, _, _, _, _, '...##...', '...##...', '..##....']],
  [':', [_, '...##...', '...##...', _, _, '...##...', '...##...', _]],
  [';', [_, '...##...', '...##...', _, _, '...##...', '...##...', '..##....']],
  ['-', [_, _, _, '.######.', _, _, _, _]],
  ['+', [_, '...##...', '...##...', '.######.', '...##...', '...##...', _, _]],
  ['(', ['....##..', '...##...', '..##....', '..##....', '..##....', '...##...', '....##..', _]],
  [')', ['..##....', '...##...', '....##..', '....##..', '....##..', '...##...', '..##....', _]],
  ['"', ['.##..##.', '.##..##.', '..#..#..', _, _, _, _, _]],
  ["'", ['...##...', '...##...', '...#....', _, _, _, _, _]],
  ['<', ['.....##.', '....##..', '...##...', '..##....', '...##...', '....##..', '.....##.', _]],
  ['%', ['.##...#.', '.##..##.', '....##..', '...##...', '..##....', '.##..##.', '.#...##.', _]],
  ['#', ['..#..#..', '..#..#..', '.######.', '..#..#..', '.######.', '..#..#..', '..#..#..', _]],
  ['_', [_, _, _, _, _, _, _, '.######.']],
  // Para el BASIC de la terminal: variables de texto (A$) y potencia (2^8).
  ['$', ['...##...', '.######.', '.##.....', '..####..', '.....##.', '.######.', '...##...', _]],
  ['^', ['...##...', '..####..', '.##..##.', _, _, _, _, _]],
  ['@', ['..####..', '.##..##.', '.##.###.', '.##.###.', '.##.....', '.##...#.', '..####..', _]],
  ['&', ['..###...', '.##.##..', '..###...', '.###.##.', '.##.##..', '.##..##.', '..###.#.', _]],
  ['[', ['..####..', '..##....', '..##....', '..##....', '..##....', '..##....', '..####..', _]],
  [']', ['..####..', '....##..', '....##..', '....##..', '....##..', '....##..', '..####..', _]],
  ['·', [_, _, _, '...##...', '...##...', _, _, _]],
  ['█', ['########', '########', '########', '########', '########', '########', '########', '########']],
]);
const EXTRA = new Map(EXTRA_GLYPHS.map(([ch, , rows]) => [ch, rows]));
const toBytes = rows => rows.map(row => parseInt(row.replace(/#/g, '1').replace(/\./g, '0'), 2));
const DRAWN = new Map([...EXTRA, ...SIGNS].map(([ch, rows]) => [ch, toBytes(rows)]));
const BLANK = [0, 0, 0, 0, 0, 0, 0, 0];

// Los 8 bytes del dibujo de un carácter (ya en mayúscula), o null si no hay.
export function glyphFor(ram, ch) {
  if (ch === ' ') return BLANK;
  if (DRAWN.has(ch)) return DRAWN.get(ch);
  let code = null;
  if (ch >= 'A' && ch <= 'Z') code = B.letters + ch.charCodeAt(0) - 65;
  else if (ch >= '0' && ch <= '9') code = B.digits + ch.charCodeAt(0) - 48;
  else if (B.punct[ch] !== undefined) code = B.punct[ch];
  return code === null ? null : Array.from(ram.subarray(CHARSET_B + code * 8, CHARSET_B + code * 8 + 8));
}

const known = ch => (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch === ' ' || B.punct[ch] !== undefined || DRAWN.has(ch);

// ¿Se puede escribir todo el texto con estas letras?
export const canShow = text => [...text.toUpperCase()].every(known);

// Lleva un texto cualquiera a lo que se puede escribir: mayúsculas, sin otras tildes ni comillas tipográficas, sin
// emojis ni caracteres de control.
export function toScreenText(text) {
  const swaps = { '«': '"', '»': '"', '“': '"', '”': '"', '‘': "'", '’': "'", '…': '...', '—': '-', '–': '-', '\t': ' ',
    '\n': ' ', '\r': ' ', '{': '(', '}': ')', '|': '/', '\\': '/', '~': '-', '`': "'" };
  let out = '';
  for (let ch of String(text).toUpperCase()) {
    if (swaps[ch] !== undefined) ch = swaps[ch];
    if (ch.length === 1 && !known(ch)) {
      // Letra con otro acento (Ü, À, Ç...): la letra sola; si no, se saca.
      const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      ch = base.length === 1 && known(base) ? base : '';
    }
    out += ch;
  }
  return out;
}
