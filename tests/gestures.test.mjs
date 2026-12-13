// Los gestos con el cuerpo: señalar con las manitos que flotan (src/game/hands.js: Tuerca, Chaveta y la barra) y el
// golpe de Centinela liberado (src/game/android-art.js: STRIKE), sin partida (las funciones solas).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIM, HANDS, aimPose, handKind, drawHand } from '../src/game/hands.js';
import { STRIKE, STRIKE_HIT, STRIKE_END, strikePhase, strikeArms, clawCell, POSES } from '../src/game/android-art.js';

test('Señalar: las fases del gesto (preparación, golpe, asienta, sostiene, retirada), en orden y con sus tiempos', () => {
  const left = 60, seq = [];
  for (let t = 0; t <= left; t++) seq.push(aimPose(t, left - t));            // (hasta que no le queda nada: left 0)
  const phases = seq.map(p => p.phase).filter((p, i, all) => p !== all[i - 1]);
  assert.deepEqual(phases, ['preparacion', 'golpe', 'asienta', 'sostiene', 'retirada']);
  assert.equal(seq.filter(p => p.phase === 'preparacion').length, AIM.wind);
  assert.equal(seq.filter(p => p.phase === 'golpe').length, AIM.stroke);
  assert.equal(seq.filter(p => p.phase === 'asienta').length, AIM.settle);
  assert.equal(seq.filter(p => p.phase === 'retirada').length, AIM.back);
  // Sin saber cuándo termina (Infinity), sostiene para siempre.
  assert.equal(aimPose(500).phase, 'sostiene');
});

test('Señalar: la mirada se adelanta (ojos en el blanco desde el primer cuadro), la anticipación va para atrás y agachado', () => {
  const p0 = aimPose(0);
  assert.equal(p0.look, 'blanco', 'los ojos, antes que la mano');
  for (let t = 0; t < AIM.wind; t++) {
    const p = aimPose(t);
    assert.ok(p.dist <= 0, `la mano todavía en el hombro o un poco para atrás (${t}: ${p.dist})`);
    assert.equal(p.squash, 1, 'agachado (toma envión)');
    assert.equal(p.lean, 0, 'todavía derecho');
  }
  assert.ok(aimPose(AIM.wind - 1).dist < 0, 'para atrás antes de salir');
});

test('Señalar: la mano se pasa y se asienta (no frena en seco), el cuerpo se inclina, el otro brazo va para atrás', () => {
  const s1 = AIM.wind + AIM.stroke, s2 = s1 + AIM.settle;
  const peak = Math.max(...Array.from({ length: s2 }, (_, t) => aimPose(t).dist));
  assert.equal(peak, AIM.reach + AIM.over, 'se pasa');
  assert.equal(aimPose(s1 - 1).dist, AIM.reach + AIM.over, 'el golpe termina pasado');
  for (let t = s1; t < s2 - 1; t++) assert.ok(aimPose(t + 1).dist < aimPose(t).dist, `vuelve de a poco (${t})`);
  assert.equal(aimPose(s2).dist, AIM.reach, 'y queda en su lugar');
  for (let t = AIM.wind; t < s2; t++) { assert.equal(aimPose(t).lean, 1); assert.ok(aimPose(t).back, 'el otro brazo, para atrás'); }
  // Sosteniendo: el toquecito ("¡ahí!") cada tanto, y a veces mira al que escucha y vuelve al blanco.
  const hold = Array.from({ length: AIM.check * 2 }, (_, i) => aimPose(s2 + i));
  assert.ok(hold.some(p => p.dist === AIM.reach + AIM.poke) && hold.some(p => p.dist === AIM.reach), 'el toquecito');
  assert.ok(hold.some(p => p.look === 'oyente') && hold.some(p => p.look === 'blanco'), 'mira al que escucha y vuelve');
  // La retirada: la mano vuelve al hombro y el cuerpo se endereza.
  assert.ok(aimPose(100, AIM.back - 1).dist < AIM.reach);
  assert.equal(aimPose(100, 0).dist, 0, 'en el hombro');
  assert.equal(aimPose(100, 0).lean, 0, 'derecho');
});

test('Señalar: la manito según hacia dónde apunta; flota separada del hombro, con borde y de otro color si se confunde', () => {
  assert.equal(handKind(0), 'h');
  assert.equal(handKind(-0.6), 'u');
  assert.equal(handKind(-1.4), 'uu');
  assert.equal(handKind(0.8), 'd');
  // La mitad de las de antes (el usuario las pidió la mitad más chicas): la de adelante, 4 x 2 píxeles (era 8 x 4). Todas con
  // un puño de 2 x 2 y la punta del dedo en la mano.
  const OLD = { h: [8, 4], u: [6, 5], uu: [6, 6], d: [6, 5] };
  for (const [k, H] of Object.entries(HANDS)) {
    const w = Math.max(...H.shape.map(r => r.length)), h = H.shape.length;
    assert.ok(w <= OLD[k][0] / 2 && h <= Math.ceil(OLD[k][1] / 2), `${k}: ${w} x ${h}`);
    assert.equal(H.shape[H.tip[1]][H.tip[0]], '#', `${k}: la punta del dedo`);
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) assert.equal(H.shape[H.at[1] + dy][H.at[0] + dx], '#', `${k}: el puño`);
  }
  // Sobre un fondo verde (5): la mano del color pedido, con borde.
  const draw = under => {
    const px = new Map();
    const tip = drawHand({ put: (x, y, c) => px.set(`${x},${y}`, c), X: rx => 100 + rx, top: 50, shoulder: [14, 10], kind: 'h', dist: AIM.reach,
      fill: 10, alt: 1, edge: 0, under });
    return { px, tip };
  };
  const a = draw(() => 5);
  assert.equal(a.tip.fill, 10);
  assert.equal(a.px.get(`${a.tip.x},${a.tip.y}`), 10, 'la punta del dedo, del color de la mano');
  const colors = [...a.px.values()];
  assert.ok(colors.filter(c => c === 0).length >= 8, 'con borde');
  // Entre el hombro (x 114, y 60) y la mano: nada (flota).
  const xs = [...a.px.keys()].filter(k => +k.split(',')[1] === 60).map(k => +k.split(',')[0]);
  assert.ok(Math.min(...xs) > 115, `separada del hombro (${Math.min(...xs)})`);
  // Sobre algo del mismo color (la heladera gris con la manito gris): de otro color.
  const b = draw(() => 10);
  assert.equal(b.tip.fill, 1, 'cambia de color');
  // Sobre algo del color del borde: el borde, claro.
  const c = draw(() => 0);
  assert.ok([...c.px.values()].includes(1) && ![...c.px.values()].includes(0), 'el borde se ve');
  // Contra el borde de la pantalla, la mano se acerca al hombro: no sale de la sala.
  const px = new Map();
  const tip = drawHand({ put: (x, y, c) => px.set(`${x},${y}`, c), X: rx => 296 + rx, top: 50, shoulder: [14, 10], kind: 'h', dist: AIM.reach,
    fill: 10, edge: 0, clip: [0, 320] });
  assert.ok([...px.keys()].every(k => +k.split(',')[0] < 320), 'adentro');
  assert.ok(tip.x < 296 + 14 + AIM.reach + 6, 'más cerca');
});

test('El golpe de Centinela: apunta (anticipación), embestida, impacto, tirón y asienta; nunca señala', () => {
  assert.equal(STRIKE_HIT, STRIKE.aim + STRIKE.lunge - 1);
  assert.equal(STRIKE_END, STRIKE.aim + STRIKE.lunge + STRIKE.hold + STRIKE.pull + STRIKE.settle);
  const phases = Array.from({ length: STRIKE_END }, (_, s) => strikePhase(s).phase).filter((p, i, all) => p !== all[i - 1]);
  assert.deepEqual(phases, ['apunta', 'embestida', 'impacto', 'tiron', 'asienta']);
  assert.equal(strikePhase(STRIKE_HIT).phase, 'embestida', 'el golpe, al final de la embestida');
  assert.equal(strikePhase(STRIKE_END).phase, 'fin');
  for (let s = 0; s < STRIKE_END; s++) {
    const { phase } = strikePhase(s), A = strikeArms(s);
    assert.ok(POSES[A.near] && POSES[A.far], `${s}: poses que existen`);
    // El brazo estirado ("out", la pose de señalar) sólo mientras pega y tiene agarrado lo que golpeó.
    if (A.near === 'out') assert.ok(['embestida', 'impacto', 'tiron'].includes(phase), `${s}: ${phase}`);
    if (phase === 'apunta' && s >= 2) assert.equal(A.near, 'up', 'la pinza levantada, para atrás');
  }
  assert.equal(strikeArms(STRIKE_HIT).near, 'out', 'en el golpe, la pinza adelante');
  assert.equal(strikeArms(STRIKE_END - 1).near, 'down', 'al final, los brazos abajo');
  // La pinza: el medio de las puntas de la pose.
  assert.deepEqual(clawCell('out'), { r: 8, c: 11 });
  assert.deepEqual(clawCell('up'), { r: 2, c: 10.5 });
});
