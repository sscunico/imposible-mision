// Sprites como los del C64 en el BASIC de la terminal (src/game/sprites.js y src/game/terminal.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawSprites, spriteBytes, VIC, REG, POINTERS, LEFT, TOP } from '../src/game/sprites.js';
import { Basic } from '../src/game/basic.js';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installTerminal, SPRITES_HELP, COLS } from '../src/game/terminal.js';

const W = 100, H = 100, AREA = { x: 10, y: 10, w: 80, h: 80 };
const BLOCK = 13;                                   // 13 * 64 = 832, como en los manuales
// Un cuadrado de 2x2 puntos en la esquina de arriba a la izquierda del sprite.
const square = () => { const b = new Array(63).fill(0); b[0] = 0xC0; b[3] = 0xC0; return b; };
function memWith(n, bytes, { x = LEFT, y = TOP, color = 7 } = {}) {
  const mem = new Uint8Array(65536);
  mem.set(bytes, BLOCK * 64);
  mem[POINTERS + n] = BLOCK;
  mem[VIC + 2 * n] = x & 255;
  if (x > 255) mem[VIC + REG.msbX] |= 1 << n;
  mem[VIC + 2 * n + 1] = y;
  mem[VIC + REG.color + n] = color;
  mem[VIC + REG.enable] |= 1 << n;
  return mem;
}
const at = (f, x, y) => f[(AREA.y + y) * W + AREA.x + x];

test('Sprites: X=24, Y=50 es la esquina de la pantalla; el color, apagado, el borde y el bit 8 de X', () => {
  const mem = memWith(2, square());
  let f = new Uint8Array(W * H);
  drawSprites(f, W, mem, AREA);
  assert.equal(at(f, 0, 0), 7); assert.equal(at(f, 1, 1), 7); assert.equal(at(f, 2, 0), 0);
  // Apagado (V+21) no se ve.
  mem[VIC + REG.enable] = 0; f = new Uint8Array(W * H); drawSprites(f, W, mem, AREA);
  assert.ok(f.every(v => v === 0));
  // Más a la izquierda que la pantalla: el borde lo tapa (no se dibuja fuera de area).
  const left = memWith(0, square(), { x: LEFT - 1 }); f = new Uint8Array(W * H); drawSprites(f, W, left, AREA);
  assert.equal(at(f, 0, 0), 7, 'el punto de la derecha queda adentro');
  assert.equal(f[(AREA.y) * W + AREA.x - 1], 0, 'el de la izquierda, tapado por el borde');
  // X mayor que 255 (V+16): con el área chica de la prueba queda afuera, pero se calcula con 256 de más.
  const wide = { x: 0, y: 10, w: 400, h: 80 }, W2 = 400, f2 = new Uint8Array(W2 * H);
  drawSprites(f2, W2, memWith(1, square(), { x: 300 }), wide);
  assert.equal(f2[10 * W2 + 300 - LEFT], 7);
});

test('Sprites: agrandados, multicolor, el 0 encima del 7, detrás de las letras y los choques', () => {
  const mem = memWith(0, square());
  mem[VIC + REG.expandX] = 1; mem[VIC + REG.expandY] = 1;
  let f = new Uint8Array(W * H); drawSprites(f, W, mem, AREA);
  assert.equal(at(f, 3, 3), 7); assert.equal(at(f, 4, 0), 0, 'el doble de ancho y de alto');
  // Multicolor: 01 = V+37, 10 = el del sprite, 11 = V+38 (puntos dobles).
  const mc = memWith(0, spriteBytes(['123'], { multi: true }), { color: 5 });
  mc[VIC + REG.multi] = 1; mc[VIC + REG.mc0] = 2; mc[VIC + REG.mc1] = 9;
  f = new Uint8Array(W * H); drawSprites(f, W, mc, AREA);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(x => at(f, x, 0)), [2, 2, 5, 5, 9, 9]);
  // Dos sprites en el mismo lugar: el 0 queda arriba y el choque se anota en los dos.
  const two = memWith(0, square(), { color: 1 });
  two[POINTERS + 7] = BLOCK; two[VIC + 14] = LEFT; two[VIC + 15] = TOP; two[VIC + REG.color + 7] = 2; two[VIC + REG.enable] |= 0x80;
  const owner = new Uint8Array(W * H), text = new Uint8Array(W * H);
  text[AREA.y * W + AREA.x] = 1;                    // una letra en la esquina
  two[VIC + REG.behind] = 0x01;                     // el 0 va detrás de las letras
  f = new Uint8Array(W * H); f[AREA.y * W + AREA.x] = 14;
  const hit = drawSprites(f, W, two, AREA, text, owner);
  assert.equal(at(f, 1, 1), 1, 'el 0 encima del 7');
  assert.equal(at(f, 0, 0), 2, 'sobre la letra: el 0 está detrás, se ve el 7 (que está adelante)');
  assert.equal(hit.sprite, 0x81);
  assert.equal(hit.text, 0x81);
});

test('BASIC: los POKE a los registros quedan en la memoria del BASIC (no en la del juego)', () => {
  const b = new Basic();
  b.enter('V=53248:POKE V+21,4:POKE 2042,13:POKE V+4,100:POKE V+5,120');
  b.step(1000);
  assert.equal(b.mem[VIC + REG.enable], 4);
  assert.equal(b.mem[POINTERS + 2], 13);
  assert.deepEqual([b.mem[VIC + 4], b.mem[VIC + 5]], [100, 120]);
});

// La terminal de la sala del arranque (como en tests/terminal.test.mjs).
async function terminalGame() {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true, spanishTexts: true });
  const term = installTerminal(m, { ai: null, flags: {}, onEvent: () => {} });
  await new Promise(r => setImmediate(r));
  for (let f = 0; f < 1760; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    if (f === 1600) m.joy2 = 0;
    if (f === 1700) m.joy2 |= JOY.UP;
    if (f === 1730) m.joy2 = 0;
    m.runFrame();
  }
  await new Promise(r => setImmediate(r));
  for (let k = 0; k < 900 && (term.out.length || term.waiting); k++) m.runFrame();
  return { m, term };
}
const settle = (m, term) => { for (let k = 0; k < 900 && (term.out.length || term.waiting); k++) m.runFrame(); };
const enter = (m, term, line) => { term.type(line + '\n'); settle(m, term); };

test('En la terminal: un programa al estilo de los manuales mueve un sprite, a la velocidad del C64', async () => {
  const { m, term } = await terminalGame();
  assert.ok(term.active);
  const lines = [
    '10 V=53248:POKE V+21,4:POKE 2042,13',
    '20 FOR N=0 TO 62:READ Q:POKE 832+N,Q:NEXT',
    '30 POKE V+41,2',
    '40 FOR X=24 TO 200:POKE V+4,X:POKE V+5,X:NEXT X',
    '50 GOTO 40',
    ...Array.from({ length: 7 }, (_, i) => `${100 + i} DATA ${new Array(9).fill(255).join(',')}`),
  ];
  for (const l of lines) enter(m, term, l);
  term.type('RUN\n');
  for (let i = 0; i < 40; i++) m.runFrame();
  const b = term.basic.mem;
  assert.equal(b[VIC + REG.enable], 4);
  // El sprite (24 x 21, todo prendido, rojo) se ve en la imagen donde dicen sus registros.
  const x = b[VIC + 4], y = b[VIC + 5], Wf = PAL.VISIBLE_W, f = m.frontFrame;
  const px = 32 + x - LEFT + 5, py = 35 + y - TOP + 5;
  if (x >= LEFT && y >= TOP && x < 200 && y < 200) assert.equal(f[py * Wf + px], 2, `sprite en ${x},${y}`);
  // A la velocidad del C64: en 10 cuadros avanza unos pocos puntos por cuadro, no cientos.
  const x0 = b[VIC + 4];
  for (let i = 0; i < 10; i++) m.runFrame();
  const moved = (b[VIC + 4] - x0 + 177) % 177;
  assert.ok(moved > 10 && moved < 120, `avanzó ${moved} en 10 cuadros`);
  // Esc sale y apaga los sprites.
  term.key({ key: 'Escape' });
  for (let i = 0; i < 200 && term.active; i++) m.runFrame();
  assert.equal(b[VIC + REG.enable], 0);
});

test('En la terminal: SPRITES explica y SPRITES DEMO carga un ejemplo que corre y termina con una tecla', async () => {
  const { m, term } = await terminalGame();
  enter(m, term, 'SPRITES');
  assert.match(term.screenText(), /POKE 2040\+N,P/);
  enter(m, term, 'SPRITES DEMO');
  assert.match(term.screenText(), /EJEMPLO CARGADO/);
  term.type('RUN\n');
  for (let i = 0; i < 120; i++) m.runFrame();
  assert.equal(term.basic.mem[VIC + REG.enable], 1, 'el plato volador se ve');
  assert.equal(term.basic.state, 'run');
  term.key({ key: 'A' });
  for (let i = 0; i < 60 && term.basic.state === 'run'; i++) m.runFrame();
  assert.equal(term.basic.state, 'idle', 'una tecla lo termina');
  assert.equal(term.basic.mem[VIC + REG.enable], 0);
});

test('Listados de los manuales: {CLR}, {DOWN}, {RIGHT}, {RED}... en las comillas, con repetición', async () => {
  const { controlCodes } = await import('../src/game/basic.js');
  const codes = s => [...controlCodes(s)].map(c => c.charCodeAt(0));
  assert.deepEqual(codes('{CLR}{HOME}{RVS ON}{RVS OFF}'), [147, 19, 18, 146]);
  assert.deepEqual(codes('{3 DOWN}'), [17, 17, 17]);
  assert.deepEqual(codes('{RIGHT*2}{LEFT 2}'), [29, 29, 157, 157]);
  assert.deepEqual(codes('{RED}{WHT}{LBLU}'), [28, 5, 154]);
  assert.equal(controlCodes('{NO EXISTE}A'), '{NO EXISTE}A');
  // En la terminal, el cursor se mueve.
  const { m, term } = await terminalGame();
  enter(m, term, 'PRINT "{CLR}{2 DOWN}{3 RIGHT}X"');
  assert.equal(term.screenText().split('\n')[2], '   X');
});

test('La ayuda de SPRITES entra en la pantalla (40 letras por renglón)', () => {
  for (const l of SPRITES_HELP) assert.ok([...l].length <= COLS, l);
});
