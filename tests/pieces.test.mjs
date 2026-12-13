// Botón "Orientar piezas" (src/game/pieces.js), probado en partidas reales desde la imagen de arranque. Las piezas se
// ponen en la lista de piezas encontradas ($4EF5) y la ventana de memoria la dibuja el propio juego (desplazamiento
// de la lista, $7B32); la computadora de bolsillo se abre y se cierra, y el guante se mueve, con el joystick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import {
  FRAME, flagsOf, windowBytes as win, pieceList as list, clone, frames, hold, runTo, block, jsr, moveTo, click,
  openPocket, putPieces, stackFourPieces, TOP_PIECE,
} from '../tools/lib/pocket.mjs';
import { JOY } from '../src/machine/c64.js';
import { applyMods } from '../src/game/mods.js';
import {
  orientPieces, pieceSafePoint, stepAndOrient, PIECE_LIST, LIST_TOP, GLOVE_STATE, POCKET_LOOP, CORRIDOR_LOOP,
} from '../src/game/pieces.js';

const LIVE = [0x5C50, 0x5E00];        // ventana de memoria (arriba, abajo) con la computadora abierta
const SAVED = [0xC690, 0xC840];       // la misma, guardada con la computadora cerrada
const MARKS = 0x4D80;                 // datos del sprite 5 (marcas rojas)
const SCRATCH = [0x18, 0x19, 0xE4, 0xE5, 0xE6];

// Una pieza por cada combinación de volteos (bits 2-3), las dos más volteadas arriba, y dos más.
function choosePieces(m) {
  const ids = [];
  for (const want of [0x0C, 0x08, 0x04, 0x00]) {
    const id = [...Array(36).keys()].find(i => (flagsOf(m, i) & 0x0C) === want && !ids.includes(i));
    assert.ok(id !== undefined, 'hay una pieza con volteos ' + want);
    ids.push(id);
  }
  for (let i = 0; ids.length < 6; i++) if (!ids.includes(i)) ids.push(i);
  return ids;
}

function pocketWithPieces() {
  const m = bootSnapshot();
  openPocket(m);
  const ids = choosePieces(m);
  putPieces(m, ids);
  assert.equal(m.bus.ram[LIST_TOP], 0);
  return { m, ids };
}

test('Computadora abierta: con las dos piezas a la vista hace lo mismo que el teléfono ($7F80) y endereza el resto', () => {
  const { m, ids } = pocketWithPieces();
  const before = clone(m);
  const phone = clone(m);
  assert.equal(block(phone, 0x7F80, [0x7FC0, 0x7FC5]), 0x7FC0, 'el teléfono corrigió las dos piezas');
  const flipped = ids.filter(id => flagsOf(m, id) & 0x0C).length;
  const regs = [m.cpu.a, m.cpu.x, m.cpu.y, m.cpu.sp, m.cpu.pc];
  const temps = SCRATCH.map(z => m.bus.ram[z]);

  assert.equal(pieceSafePoint(m), 'pocket');
  assert.deepEqual(orientPieces(m), { pieces: ids.length, flipped, where: 'pocket' });

  for (const base of LIVE) {
    assert.deepEqual(win(m, base), win(phone, base), 'mismo dibujo que con el teléfono');
    assert.notDeepEqual(win(m, base), win(before, base), 'el dibujo cambió (las dos estaban volteadas)');
  }
  assert.deepEqual(list(m).slice(0, 2), list(phone).slice(0, 2));
  assert.deepEqual(ids.slice(0, 2).map(id => flagsOf(m, id)), ids.slice(0, 2).map(id => flagsOf(phone, id)));
  assert.deepEqual(list(m), ids.map(id => id | 0x40), 'todas con la marca roja');
  for (const id of ids) assert.equal(flagsOf(m, id), flagsOf(before, id) & 0x03, 'sin volteos, misma posición');
  for (let id = 0; id < 36; id++) if (!ids.includes(id)) assert.equal(flagsOf(m, id), flagsOf(before, id), 'las que no se encontraron no cambian');
  assert.deepEqual([m.cpu.a, m.cpu.x, m.cpu.y, m.cpu.sp, m.cpu.pc], regs, 'la CPU sigue en la vuelta del bucle');
  assert.deepEqual(SCRATCH.map(z => m.bus.ram[z]), temps, 'página cero temporal intacta');

  // marcas rojas ($3F75): 8 filas cada 3 bytes desde $1A (pieza de arriba) y $38 (la de abajo)
  for (const start of [0x1A, 0x38]) for (let k = 0; k < 8; k++) assert.equal(m.bus.ram[MARKS + start - 3 * k], 0x1F);
  assert.ok([...before.bus.ram.slice(MARKS, MARKS + 0x40)].every(v => v === 0), 'antes no había marcas');
  assert.ok(m.bus.read(0xD015) & 0x20, 'sprite de las marcas encendido');

  // Otra vez: no cambia nada.
  const again = clone(m);
  assert.deepEqual(orientPieces(again), { pieces: ids.length, flipped: 0, where: 'pocket' });
  for (const base of LIVE) assert.deepEqual(win(again, base), win(m, base));
});

test('El dibujo enderezado es el mismo que arma el juego desde las fichas ($812B)', () => {
  const { m } = pocketWithPieces();
  orientPieces(m);
  const fresh = clone(m);
  block(fresh, 0x812B, [0x8159]);    // tramo del juego que vuelve a dibujar las dos piezas de la ventana de memoria
  for (const base of LIVE) assert.deepEqual(win(m, base), win(fresh, base));
  // y bajando la lista, la pieza que entra ya viene derecha
  jsr(m, 0x7A9F);
  jsr(m, 0x3F16);
  assert.equal(m.bus.ram[LIST_TOP], 1);
  const next = clone(m);
  block(next, 0x812B, [0x8159]);
  for (const base of LIVE) assert.deepEqual(win(m, base), win(next, base));
});

test('Computadora cerrada: se aplica en el pasillo y al abrirla las piezas se ven derechas', () => {
  const { m, ids } = pocketWithPieces();
  const shown = LIVE.map(base => win(m, base));
  hold(m, JOY.FIRE, 6);                // el guante arranca sobre la tecla que apaga la computadora
  frames(m, 20);
  runTo(m, CORRIDOR_LOOP);
  assert.deepEqual(SAVED.map(base => win(m, base)), shown, 'el juego guardó las ventanas en $C690 y $C840');

  const r = stepAndOrient(m, m.cycles + 5 * FRAME);
  assert.equal(r.where, 'corridor');
  assert.equal(r.pieces, ids.length);
  assert.notDeepEqual(SAVED.map(base => win(m, base)), shown);

  frames(m, 10);
  hold(m, JOY.FIRE, 6);
  frames(m, 30);
  runTo(m, POCKET_LOOP);
  const fresh = clone(m);
  block(fresh, 0x812B, [0x8159]);
  for (const base of LIVE) assert.deepEqual(win(m, base), win(fresh, base), 'al abrir se ven derechas');
  for (const start of [0x1A, 0x38]) assert.equal(m.bus.ram[MARKS + start], 0x1F, 'y con la marca roja');
});

test('En una sala el pedido espera; se aplica al volver al pasillo', () => {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true });
  frames(m, 400);
  hold(m, JOY.LEFT, 110);              // entra a la primera sala
  frames(m, 20);
  const ram = m.bus.ram;
  const ids = choosePieces(m).slice(0, 2);
  ids.forEach((id, i) => { ram[PIECE_LIST + i] = id; });
  ram[PIECE_LIST + 2] = 0xFF;
  const flags = ids.map(id => flagsOf(m, id));
  assert.equal(stepAndOrient(m, m.cycles + 100 * FRAME), null, 'en la sala no hay punto seguro');
  assert.deepEqual(list(m), ids);
  assert.deepEqual(ids.map(id => flagsOf(m, id)), flags);
  m.joy2 = JOY.RIGHT;                  // vuelve al pasillo
  let r = null;
  for (let f = 0; f < 300 && !r; f++) r = stepAndOrient(m, m.cycles + FRAME);
  m.joy2 = 0;
  assert.deepEqual(r, { pieces: 2, flipped: 2, where: 'corridor' });
  assert.deepEqual(list(m), ids.map(id => id | 0x40));
});

test('Arrastrando una pieza con el guante espera; se aplica al soltarla', () => {
  const { m } = pocketWithPieces();
  assert.ok(moveTo(m, ...TOP_PIECE));
  click(m);
  assert.equal(m.bus.ram[GLOVE_STATE], 0, 'arrastrando');
  assert.equal(stepAndOrient(m, m.cycles + 60 * FRAME), null);
  assert.ok(!(m.bus.ram[PIECE_LIST] & 0x40), 'nada cambió');
  m.joy2 = JOY.FIRE;                   // la suelta en el mismo lugar
  let r = null;
  for (let f = 0; f < 30 && !r; f++) { r = stepAndOrient(m, m.cycles + FRAME); if (f === 5) m.joy2 = 0; }
  m.joy2 = 0;
  assert.equal(r && r.where, 'pocket');
  assert.equal(m.bus.ram[GLOVE_STATE], 1);
});

// Las cuatro piezas del rompecabezas 0 (en la partida de referencia vienen volteadas la 0 y la 2), encimadas en la
// ventana de trabajo con el guante, sin tocar las teclas de volteo.
function solvePuzzle0({ orient }) {
  const m = bootSnapshot();
  openPocket(m);
  putPieces(m, [0, 1, 2, 3]);
  const flipped = [0, 1, 2, 3].filter(id => flagsOf(m, id) & 0x0C).length;
  assert.ok((flagsOf(m, 0) | flagsOf(m, 1)) & 0x0C, 'alguna de las dos primeras viene volteada');
  if (orient) assert.equal(orientPieces(m).flipped, flipped);
  return { m, done: stackFourPieces(m) };
}

test('Con el botón, las 4 piezas de un rompecabezas encastran sin voltear nada y el juego da la letra de la clave', () => {
  const ok = solvePuzzle0({ orient: true });
  const ram = ok.m.bus.ram;
  assert.equal(ok.done, true);
  assert.deepEqual(list(ok.m), [], 'el juego sacó de la lista las piezas del rompecabezas resuelto');
  const letter = ram[0x43A2];         // pantalla, después de "PSW:" (la escribe $8105)
  assert.ok(letter >= 0x66 && letter < 0x66 + 26, 'apareció una letra de la clave');
  assert.equal(ram[0x345D], letter, 'y quedó en la fila del panel');

  const ko = solvePuzzle0({ orient: false });
  assert.equal(ko.done, false, 'sin orientar, la segunda pieza no encastra');
  const msg = [...ko.m.bus.ram.slice(0x4376, 0x4376 + 22)];
  assert.deepEqual(msg, [...ko.m.bus.ram.slice(0x8227, 0x8227 + 22)], 'mensaje "IMAGES CAN\'T OVERLAP"');
  assert.equal(ko.m.bus.ram[0x43A2], 0x53, 'sin letra');
});

test('Teléfono en pantalla: espera; y verifica el código del juego antes de tocar nada', () => {
  const { m } = pocketWithPieces();
  m.bus.ram[GLOVE_STATE] = 2;
  assert.equal(pieceSafePoint(m), null, 'con el teléfono');
  m.bus.ram[GLOVE_STATE] = 1;
  assert.equal(pieceSafePoint(m), 'pocket');
  const listBefore = list(m);
  m.bus.ram[0x9C99] ^= 0xFF;           // código distinto del esperado en $9C7D
  assert.throws(() => orientPieces(m), /se esperaba/);
  assert.deepEqual(list(m), listBefore, 'no tocó la lista');
});
