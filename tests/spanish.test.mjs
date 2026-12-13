// Textos y voz en castellano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { bootSnapshot, loadEntryImage } from '../tools/lib/session.mjs';
import { applyMods } from '../src/game/mods.js';
import { ROWS, EXTRA_GLYPHS, ENCODINGS, encodeRow, checkRows } from '../src/game/spanish.js';
import { JOY } from '../src/machine/c64.js';

const sha = b => createHash('sha256').update(b).digest('hex');
const findRow = (ram, bytes, from, to) => {
  for (let a = from; a + bytes.length <= to; a++) {
    let ok = true;
    for (let i = 0; i < bytes.length && ok; i++) ok = ram[a + i] === bytes[i];
    if (ok) return a;
  }
  return -1;
};

test('La tabla de traducción coincide con el original y respeta cada ancho', () => {
  const ram = Buffer.from(loadEntryImage().ram, 'base64');
  assert.ok(checkRows(ram));
  for (const [enc, , en, es] of ROWS) assert.equal(encodeRow(enc, es).length, encodeRow(enc, en).length, es);
  assert.throws(() => encodeRow('B', 'ÇA'), /sin glifo/);
  // el juego A no tiene glifos libres: sus textos no pueden usar letras nuevas
  assert.throws(() => encodeRow('A', 'SOLUCIÓN'), /sin glifo/);
});

test('Las letras con tilde van en glifos libres del juego B y sobreviven a la partida y a RESTORE', () => {
  const m = bootSnapshot(31337);
  const B = ENCODINGS.B.charset;
  for (const [, code] of EXTRA_GLYPHS) {
    assert.ok(m.bus.ram.subarray(B + code * 8, B + code * 8 + 8).every(b => b === 0), `$${code.toString(16)} vacío`);
  }
  applyMods(m, { spanishTexts: true, noRobotDeath: true });
  const glyphs = () => Buffer.from(m.bus.ram.subarray(B + 0xE0 * 8, B + 0xE8 * 8)).toString('hex');
  const at0 = glyphs();
  assert.ok(/[1-9a-f]/.test(at0), 'escritas');
  for (let f = 0; f < 1500; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    if (f === 1000) { m.joy2 = 0; m.pressRestore(); }
    m.runFrame();
  }
  assert.equal(glyphs(), at0, 'nadie las pisó');
  // el juego A no se toca
  const A = ENCODINGS.A.charset;
  const fresh = bootSnapshot(31337);
  applyMods(fresh, { spanishTexts: true });
  assert.ok(Buffer.from(fresh.bus.ram.subarray(A + 0xE0 * 8, A + 0xE8 * 8)).every(b => b === 0));
});

test('La terminal de seguridad aparece en castellano en la pantalla', () => {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true, spanishTexts: true });
  for (let f = 0; f < 1760; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    if (f === 1600) m.joy2 = 0;
    if (f === 1700) m.joy2 |= JOY.UP;
    if (f === 1730) m.joy2 = 0;
    m.runFrame();
  }
  // la pantalla de texto del juego está en el banco 1 ($4000-$43E7)
  for (const es of ['  ELEGÍ UNA FUNCIÓN     ', 'CERRAR SESIÓN.          ', '  LOS ROBOTS DE LA SALA.']) {
    assert.ok(findRow(m.bus.ram, encodeRow('B', es), 0x4000, 0x43E8) >= 0, `"${es.trim()}" en pantalla`);
  }
  assert.equal(findRow(m.bus.ram, encodeRow('B', '  SELECT FUNCTION       '), 0x4000, 0x43E8), -1, 'sin el inglés');
});

test('La pantalla final aparece en castellano', () => {
  const m = bootSnapshot();
  applyMods(m, { spanishTexts: true });
  for (let f = 0; f < 2400; f++) {
    if (f === 500) { m.bus.ram[0xD4] = 0x05; m.bus.ram[0xD3] = 0x59; m.bus.ram[0xD2] = 0x50; }
    m.runFrame();
  }
  for (const es of ['PIEZAS ENCONTRADAS', 'APRETÁ RESTORE O RUN/STOP PARA JUGAR', 'SALÓN DE LA FAMA']) {
    assert.ok(findRow(m.bus.ram, encodeRow('B', es), 0x4000, 0x43E8) >= 0, `"${es}" en pantalla`);
  }
});

test('Voz en castellano: el juego corre idéntico y sólo cambia el audio de las frases 1, 2 y 3', () => {
  const run = mods => {
    const m = bootSnapshot();
    const r = applyMods(m, mods);
    const samples = [];
    const phrase = [];   // [segundo, frase] cada vez que el motor de voz arranca una frase traducida
    m.sid.setSampleRate(8000);
    m.sid.onSample = x => samples.push(x);
    for (let f = 0; f < 450; f++) {
      const was = m.speechOverride?.active;
      m.runFrame();
      const now = m.speechOverride?.active;
      if (now && now !== was) phrase.push([f / 50, m.bus.ram[0xBF50]]);
    }
    return { ram: sha(m.bus.ram), cycles: m.cycles, samples, r, phrase };
  };
  const orig = run({}), es = run({ spanishSpeech: true });
  assert.deepEqual(es.r.speech.phrases, [1, 2, 3]);
  assert.equal(es.ram, orig.ram, 'la memoria del juego es la misma');
  assert.equal(es.cycles, orig.cycles);
  assert.deepEqual(es.phrase.map(p => p[1]), [2, 3], 'la bienvenida son las frases 2 y 3');
  // dentro de cada frase el audio es otro
  const at = (s, t) => s.slice(Math.floor(t * 8000), Math.floor((t + 0.5) * 8000));
  const diff = (a, b) => a.reduce((acc, v, i) => acc + Math.abs(v - b[i]), 0) / a.length;
  const [t2, t3] = es.phrase.map(p => p[0]);
  assert.ok(diff(at(es.samples, t2 + 0.3), at(orig.samples, t2 + 0.3)) > 0.005, 'frase 2 reemplazada');
  assert.ok(diff(at(es.samples, t3 + 1.0), at(orig.samples, t3 + 1.0)) > 0.005, 'frase 3 reemplazada');
  let energy = 0;
  for (const v of at(es.samples, t2 + 0.3)) energy += v * v;
  assert.ok(energy > 0, 'se oye algo en castellano');
});

test('Desde la imagen de arranque el juego no lee ninguna ROM', () => {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true, spanishTexts: true, spanishSpeech: true });
  for (let f = 0; f < 2000; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    m.runFrame();
  }
  assert.equal(m.bus.romMisses, 0);
});
