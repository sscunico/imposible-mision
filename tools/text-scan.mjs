// Inventario de textos del juego. El juego dibuja texto con dos juegos de caracteres propios en los que copió las
// letras y los dígitos de la ROM durante la inicialización ($39AB-$39D4):
//   A ($5800, computadora de bolsillo y panel): letras $66-$7F, dígitos $80-$89, espacio $53,
//     ':' $F6, '.' $F7, '(' $F8, ')' $F9, "'" $FA, '-' $FB, '?' $1B
//   B ($4800, terminales, final, récords):      letras $71-$8A, dígitos $8B-$94, espacio $53,
//     '*' $95, '=' $96, '>' $97, '/' $DD, '.' $FE
// Busca tramos de códigos válidos con al menos 3 letras seguidas y los lista con su dirección y largo.
// Uso: node tools/text-scan.mjs [ram.bin] [salida.json]
import { readFileSync, writeFileSync } from 'node:fs';

export const ENCODINGS = {
  A: { letters: 0x66, digits: 0x80, space: 0x53, punct: { 0xF6: ':', 0xF7: '.', 0xF8: '(', 0xF9: ')', 0xFA: "'", 0xFB: '-', 0x1B: '?' } },
  B: { letters: 0x71, digits: 0x8B, space: 0x53, punct: { 0x95: '*', 0x96: '=', 0x97: '>', 0xDD: '/', 0xFE: '.' } },
};

export function decodeByte(enc, b) {
  const e = ENCODINGS[enc];
  if (b >= e.letters && b < e.letters + 26) return String.fromCharCode(65 + b - e.letters);
  if (b >= e.digits && b < e.digits + 10) return String.fromCharCode(48 + b - e.digits);
  if (b === e.space) return ' ';
  if (e.punct[b] !== undefined) return e.punct[b];
  return null;
}

export function scan(ram) {
  const runs = [];
  for (const enc of Object.keys(ENCODINGS)) {
    let start = -1;
    for (let a = 0; a <= 0x10000; a++) {
      const ch = a < 0x10000 ? decodeByte(enc, ram[a]) : null;
      if (ch !== null) { if (start < 0) start = a; continue; }
      if (start >= 0) {
        const text = [...ram.subarray(start, a)].map(b => decodeByte(enc, b)).join('');
        if (/[A-Z]{3}/.test(text) && (text.match(/[A-Z]/g) || []).length >= 4) runs.push({ enc, addr: start, len: a - start, text });
        start = -1;
      }
    }
  }
  return runs.sort((x, y) => x.addr - y.addr);
}

if (process.argv[1] && process.argv[1].endsWith('text-scan.mjs')) {
  const ram = new Uint8Array(readFileSync(process.argv[2] || 'reverse-engineering/dumps/entry/ram-39d6.bin'));
  const runs = scan(ram);
  for (const r of runs) console.log(`${r.enc} $${r.addr.toString(16).toUpperCase().padStart(4, '0')} [${String(r.len).padStart(3)}] |${r.text}|`);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(runs, null, 1));
}
