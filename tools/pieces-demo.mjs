// Demostración del botón "Orientar piezas" en la partida de referencia, con los textos en castellano: pone las
// cuatro piezas del rompecabezas 0 en la lista (dos vienen volteadas), las orienta y las encima con el guante en la
// ventana de trabajo hasta que el juego da la letra de la clave; y la misma jugada sin orientar, que el juego rechaza.
// Uso: node tools/pieces-demo.mjs [carpeta_salida=tests/browser/piezas]
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { bootSnapshot, screenshot } from './lib/session.mjs';
import { openPocket, putPieces, stackFourPieces, pieceList, flagsOf } from './lib/pocket.mjs';
import { applyMods } from '../src/game/mods.js';
import { orientPieces } from '../src/game/pieces.js';

const outDir = process.argv[2] || 'tests/browser/piezas';
mkdirSync(outDir, { recursive: true });
const shot = (m, name) => screenshot(m, resolve(outDir, name), 2);
const hex = v => '$' + v.toString(16).toUpperCase().padStart(2, '0');

function game() {
  const m = bootSnapshot();
  applyMods(m, { spanishTexts: true });
  openPocket(m);
  putPieces(m, [0, 1, 2, 3]);
  return m;
}

const m = game();
console.log('banderas de las piezas 0-3:', [0, 1, 2, 3].map(id => hex(flagsOf(m, id))).join(' '));
shot(m, '06-rompecabezas-sin-orientar.png');
console.log('botón:', JSON.stringify(orientPieces(m)));
shot(m, '07-rompecabezas-orientado.png');
const done = stackFourPieces(m, { onStep: i => { if (i === 1) shot(m, '08-dos-encimadas.png'); } });
shot(m, '09-resuelto.png');
console.log('encimadas:', done, '· lista:', JSON.stringify(pieceList(m)), '· letra en pantalla:', hex(m.bus.ram[0x43A2]));

const ko = game();
const koDone = stackFourPieces(ko);
shot(ko, '10-sin-orientar-rechazada.png');
console.log('sin orientar:', koDone ? 'encastró' : 'el juego rechazó la segunda pieza');
