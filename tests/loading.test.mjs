// Rayas de carga al estilo C64 (src/graphics/c64-loading.js): sólo rayas (sin texto ni otra pantalla), el tono piloto
// y los datos de muchos colores durante 1 segundo en total (o hasta que cargue la página), las rayas tranquilas después y la
// pantalla negra sin la opción. Al terminar (done) la interfaz arranca el juego sola.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LoadingScreen, STRIPE_COLORS, LOADING_MS } from '../src/graphics/c64-loading.js';

const W = 384, H = 272;
const make = (opts = {}) => new LoadingScreen({ seed: 1234, ...opts });
const run = (ls, until, from = 0, step = 10) => { for (let t = from; t <= until; t += step) ls.update(t); };
const rowColor = (f, y) => {
  const c = f[y * W];
  for (let x = 1; x < W; x++) if (f[y * W + x] !== c) return null;
  return c;
};
const onlyStripes = f => { for (let y = 0; y < H; y++) if (rowColor(f, y) === null) return false; return true; };
const colors = f => new Set(f);
const heights = f => {
  const out = [];
  for (let y = 1, h = 1; y < H; y++) {
    if (rowColor(f, y) === rowColor(f, y - 1)) h++; else { out.push(h); h = 1; }
  }
  out.shift();   // la primera puede estar cortada
  return out;
};
const pilotColors = [...STRIPE_COLORS.pilot].sort((a, b) => a - b);

test('desde el primer cuadro, sólo rayas: el tono piloto, parejo, en azul y celeste', () => {
  const ls = make();
  assert.equal(ls.update(0), true);
  assert.equal(ls.phase, 'piloto');
  assert.ok(onlyStripes(ls.frame), 'cada línea de un solo color');
  assert.deepEqual([...colors(ls.frame)].sort((a, b) => a - b), pilotColors);
  const hs = heights(ls.frame);
  assert.ok(hs.every(h => h === 3 || h === 4), `rayas parejas de 3 o 4 líneas (${[...new Set(hs)].join(', ')})`);
});

test('después, los datos: rayas finas de muchos colores, distintas en cada cuadro PAL', () => {
  const ls = make({ ready: true });
  run(ls, 600);
  assert.equal(ls.phase, 'datos');
  const a = ls.frame.slice();
  assert.ok(onlyStripes(a));
  assert.ok(colors(a).size >= 12, `rayas de muchos colores (${colors(a).size} de los 16 del C64)`);
  const hs = heights(a);
  assert.ok(hs.length > 40, `${hs.length} rayas`);
  assert.ok(Math.min(...hs) >= 2, `la más fina tiene ${Math.min(...hs)} líneas`);
  const thin = hs.filter(h => h <= 6).length / hs.length;
  assert.ok(thin >= 0.8, `rayas finas: ${(thin * 100).toFixed(0)} % de 2 a 6 líneas`);
  assert.equal(ls.update(605), false, 'dentro del mismo cuadro PAL (20 ms) no cambian');
  assert.equal(ls.update(620), true, 'en el cuadro siguiente sí');
  assert.notDeepEqual(ls.frame, a);
});

test('nunca aparece otra cosa que rayas (ni texto ni la pantalla azul), en ninguna etapa', () => {
  const ls = make();
  for (let t = 0; t < 12000; t += 37) {
    if (t === 7400) ls.markReady(t);
    ls.update(t);
    assert.ok(onlyStripes(ls.frame), `a los ${t} ms (${ls.phase})`);
  }
  assert.equal(ls.phase, 'listo');
});

test('las rayas duran 1 segundo y terminan (done: arranca el juego)', () => {
  assert.equal(LOADING_MS, 1000);
  const ls = make({ ready: true });
  run(ls, 950);
  assert.equal(ls.phase, 'datos');
  assert.equal(ls.done, false);
  run(ls, 1050, 960);
  assert.equal(ls.done, true, 'al segundo');
});

test('si la página tarda más de 1 s en cargar, los datos siguen hasta que cargue; después, siguen las rayas de colores igual de rápidas', () => {
  const ls = make();
  run(ls, 20000, 0, 20);
  assert.equal(ls.phase, 'datos', 'sin la página cargada siguen las rayas de datos');
  assert.equal(ls.done, false);
  ls.markReady(20000);
  run(ls, 20100, 20000);
  assert.equal(ls.phase, 'listo');
  assert.equal(ls.done, true);
  assert.ok(colors(ls.frame).size > 2, 'siguen las rayas de muchos colores (no sólo azul y celeste)');
  let changes = 0;
  for (let t = 20110; t <= 21100; t += 10) if (ls.update(t)) changes++;
  assert.ok(changes >= 45, `${changes} cambios en un segundo (igual de rápidas que cargando)`);
});

test('un rato sin dibujar (pestaña oculta, página ocupada) no cuenta: el segundo es de rayas que se ven', () => {
  const ls = make({ ready: true });
  run(ls, 400);
  ls.update(10400);   // 10 segundos sin dibujar
  assert.equal(ls.phase, 'datos');
  run(ls, 10930, 10410);
  assert.equal(ls.done, false, 'van 0,93 s de rayas vistas');
  run(ls, 11100, 10940);
  assert.equal(ls.done, true);
});

test('con la opción apagada no hay rayas: la pantalla queda negra; turnOff y stop', () => {
  const off = make({ animate: false });
  assert.equal(off.done, true);
  assert.equal(off.phase, 'apagada');
  assert.equal(off.update(0), true);
  assert.deepEqual([...colors(off.frame)], [STRIPE_COLORS.off]);
  assert.equal(off.update(500), false, 'no se redibuja');

  const ls = make();
  run(ls, 1000);
  ls.turnOff();
  assert.equal(ls.update(1010), true);
  assert.deepEqual([...colors(ls.frame)], [STRIPE_COLORS.off], 'apagada en medio de la carga: negra');
  assert.equal(ls.done, true);
  ls.stop();
  assert.equal(ls.update(1500), false, 'empezó el juego: no se dibuja más');
});

test('con "reducir movimiento" las rayas cambian menos de 3 veces por segundo', () => {
  const ls = make({ calm: true });
  run(ls, 300);
  assert.equal(ls.phase, 'datos');
  let changes = 0;
  for (let t = 310; t <= 1300; t += 10) if (ls.update(t)) changes++;
  assert.ok(changes <= 3, `${changes} cambios en un segundo`);
});
