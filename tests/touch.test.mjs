// La cruz de los controles táctiles (src/ui/touch.js): 8 direcciones de 45°, nada en el medio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { padActions, DEAD_ZONE } from '../src/ui/touch.js';

test('La cruz táctil: cada sector de 45° da su dirección (o su diagonal) y el medio no aprieta nada', () => {
  const r = 100, at = deg => padActions(Math.cos(deg * Math.PI / 180) * 80, Math.sin(deg * Math.PI / 180) * 80, r).slice().sort();
  assert.deepEqual(at(0), ['right']);
  assert.deepEqual(at(90), ['down']);              // (en la pantalla, y crece hacia abajo)
  assert.deepEqual(at(180), ['left']);
  assert.deepEqual(at(-90), ['up']);
  assert.deepEqual(at(45), ['down', 'right']);
  assert.deepEqual(at(-45), ['right', 'up']);
  assert.deepEqual(at(135), ['down', 'left']);
  assert.deepEqual(at(-135), ['left', 'up']);
  assert.deepEqual(at(20), ['right'], 'hasta 22,5° sigue siendo derecha');
  assert.deepEqual(at(25), ['down', 'right'], 'pasando 22,5°, la diagonal');
  assert.deepEqual(padActions(r * DEAD_ZONE * 0.9, 0, r), [], 'el medio no aprieta nada');
});

test('el teclado de la terminal tiene todas las letras, números, la Ñ y los símbolos del BASIC', async () => {
  const { KEYBOARD_LAYERS } = await import('../src/ui/touch.js');
  const abc = KEYBOARD_LAYERS.abc.join('');
  for (const ch of 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ,.') assert.ok(abc.includes(ch), `falta ${ch}`);
  const sym = KEYBOARD_LAYERS.sym.join('');
  for (const ch of '"$()=+-*/:;?!<>') assert.ok(sym.includes(ch), `falta ${ch}`);
  for (const rows of Object.values(KEYBOARD_LAYERS)) assert.equal(rows.length, 3);
});
