// Modificaciones de juego, probadas en partidas reales desde la imagen de arranque:
// - sin muerte por robots: el robot de la primera sala ya no mata; la caída sigue matando ($43 = 2);
// - tiempo infinito: el reloj no avanza ni con las penalidades por muerte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { applyMods, ROBOT_PATCH, TIME_PATCH } from '../src/game/mods.js';
import { JOY } from '../src/machine/c64.js';

const clock = m => [0xD4, 0xD3, 0xD2].map(a => m.bus.ram[a].toString(16).padStart(2, '0')).join(':');

// Sale del ascensor hacia la izquierda y entra a la primera sala, donde hay robots.
// Opcional: en plena caída entre plataformas lleva al agente bajo el piso (como si hubiera un pozo).
function play(mods, { frames = 1600, forceFall = false } = {}) {
  const m = bootSnapshot();
  applyMods(m, mods);
  const deaths = [];
  let last = m.bus.ram[0x43], forced = null;
  for (let f = 0; f < frames; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    if (forceFall && f >= 700 && forced === null && m.bus.ram[0x41] >= 2) {
      const t = m.bus.ram[0x8DCD + m.bus.ram[0x3F]];   // $8C55 = $8DCD[$3F] + $2D: posición de los pies
      m.bus.ram[0x2D] = (0xF9 - t) & 0xFF;
      m.joy2 = 0;
      forced = f;
    }
    m.runFrame();
    const v = m.bus.ram[0x43];
    if (v !== last) { if (v) deaths.push(v); last = v; }
  }
  return { deaths, clock: clock(m), forced };
}

test('Original: el robot de la primera sala mata ($43 = 1) y cada muerte suma 10 minutos', () => {
  const r = play({});
  assert.ok(r.deaths.includes(1), 'muerte por robot: ' + JSON.stringify(r));
  const minutes = parseInt(r.clock.split(':')[1], 10);
  assert.ok(minutes >= 10, 'el reloj sumó la penalidad: ' + r.clock);
});

test('Sin muerte por robots: el robot no mata, pero la caída sí ($43 = 2)', () => {
  const r = play({ noRobotDeath: true });
  assert.deepEqual(r.deaths, [], 'ninguna muerte: ' + JSON.stringify(r));
  const fall = play({ noRobotDeath: true }, { forceFall: true });
  assert.ok(fall.forced !== null, 'hubo una caída para forzar');
  assert.deepEqual(fall.deaths, [2], 'muere sólo por la caída: ' + JSON.stringify(fall));
});

test('Tiempo infinito: el reloj queda en 12:00:00 aun con muertes', () => {
  const r = play({ infiniteTime: true });
  assert.ok(r.deaths.includes(1), 'el robot mata igual (sin el otro cambio)');
  assert.equal(r.clock, '12:00:00');
  const both = play({ noRobotDeath: true, infiniteTime: true }, { forceFall: true });
  assert.deepEqual(both.deaths, [2]);
  assert.equal(both.clock, '12:00:00');
});

test('Sin cambios, el reloj avanza; el fin del tiempo termina la partida ($43 = $FF)', () => {
  const m = bootSnapshot();
  for (let f = 0; f < 500; f++) m.runFrame();
  m.bus.ram[0xD4] = 0x05; m.bus.ram[0xD3] = 0x59; m.bus.ram[0xD2] = 0x55;
  let ended = false;
  for (let f = 0; f < 600 && !ended; f++) { m.runFrame(); ended = m.bus.ram[0x43] === 0xFF; }
  assert.ok(ended, 'a las 6:00 termina');
  const t = bootSnapshot();
  applyMods(t, { infiniteTime: true });
  for (let f = 0; f < 500; f++) t.runFrame();
  t.bus.ram[0xD4] = 0x05; t.bus.ram[0xD3] = 0x59; t.bus.ram[0xD2] = 0x55;
  for (let f = 0; f < 600; f++) t.runFrame();
  assert.equal(clock(t), '05:59:55', 'con tiempo infinito no avanza');
  assert.notEqual(t.bus.ram[0x43], 0xFF);
});

test('Los parches verifican los bytes originales antes de escribir', () => {
  const m = bootSnapshot();
  assert.deepEqual(ROBOT_PATCH.map(([a]) => m.bus.ram[a]), [0xAD, 0x1E, 0xD0], 'LDA $D01E');
  assert.deepEqual(TIME_PATCH.map(([a]) => m.bus.ram[a]), [0xF0, 0x01, 0x85], 'BEQ / STA $D3');
  applyMods(m, { noRobotDeath: true, infiniteTime: true });
  assert.throws(() => applyMods(m, { noRobotDeath: true }), /se esperaba/);
});
