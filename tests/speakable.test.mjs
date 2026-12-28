// Cómo se pronuncian las palabras que la síntesis de Windows deletreaba (tools/android/speakable.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pronounce, toSsml, firstSyllable, elongatedIpa, pronTable, spokenTexts, TOKEN } from '../tools/android/speakable.mjs';

const LINES = JSON.parse(readFileSync(new URL('../tools/android/lines.json', import.meta.url), 'utf8'));
const PRON = JSON.parse(readFileSync(new URL('../tools/android/pron.json', import.meta.url), 'utf8'));

test('El tartamudeo se dice con la primera sílaba y una pausa, no con el nombre de la letra', () => {
  assert.equal(pronounce('J-jefe'), 'je<break time="70ms"/>jefe');
  assert.equal(pronounce('N-n-no'), 'no<break time="70ms"/>no<break time="70ms"/>no');
  assert.equal(pronounce('P-perdón'), 'pe<break time="70ms"/>perdón');
  assert.equal(firstSyllable('qué'), 'qué');
  assert.equal(firstSyllable('chau'), 'cha');
  assert.equal(firstSyllable('Bulón'), 'bu');
  assert.equal(firstSyllable('y'), 'i');
  // Un guión que no es tartamudeo queda igual.
  assert.equal(pronounce('ex-novio'), null);
});

test('Las interjecciones sin vocales van con su fonema (un zumbido, un siseo), no deletreadas', () => {
  assert.equal(pronounce('Mmm'), '<phoneme alphabet="ipa" ph="mmmmm">Mmm</phoneme>');
  assert.equal(pronounce('Hmm'), pronounce('Mmm').replace('>Mmm<', '>Hmm<'));
  assert.match(pronounce('Shhh'), /ph="ʃʃʃʃʃ"/);
  assert.match(pronounce('Psst'), /ph="pssst"/);
  assert.match(pronounce('Grrr'), /ph="ɡrrrrr"/);
  assert.match(pronounce('P-psst'), /^<phoneme alphabet="ipa" ph="p">p<\/phoneme><break time="70ms"\/><phoneme alphabet="ipa" ph="pssst">/);
  assert.equal(pronounce('y'), null);
});

test('Las vocales estiradas se estiran de verdad, con el acento en su lugar', () => {
  assert.equal(elongatedIpa('ricoooo'), 'ˈrikoooooo');
  assert.equal(elongatedIpa('Nooo'), 'ˈnoooooo');
  assert.equal(elongatedIpa('Holaaa'), 'ˈolaaaaaa');
  assert.equal(elongatedIpa('Mamááá'), 'maˈmaaaaaa');
  assert.equal(elongatedIpa('Auxiliooo'), 'auˈksiljoooooo');
  assert.equal(elongatedIpa('Buaaa'), 'ˈbwaaaaaa');
  assert.equal(pronounce('jefe'), null);
});

test('El texto para la síntesis escapa el XML y marca la pausa de los puntos suspensivos', () => {
  assert.equal(toSsml('Mmm... ¿Y vos?'), '<phoneme alphabet="ipa" ph="mmmmm">Mmm</phoneme>...<break time="350ms"/> ¿Y vos?');
  assert.equal(toSsml(`"Hola" & 'chau'`), '&quot;Hola&quot; &amp; &apos;chau&apos;');
  assert.equal(toSsml('Todo normal.'), 'Todo normal.');
});

test('Ninguna frase le deja a la síntesis una palabra sin vocales ni un tartamudeo sin arreglar', () => {
  const left = new Set();
  for (const t of spokenTexts(LINES)) for (const m of t.matchAll(TOKEN)) {
    const w = m[0];
    const noVowel = !/[aeiouáéíóúü]/i.test(w) && !/^y$/i.test(w);
    const stutter = /^(\p{L}{1,3})-/u.test(w) && w.split('-').slice(0, -1).every(p => w.split('-').pop().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').startsWith(p.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')));
    if ((noVowel || stutter) && !pronounce(w)) left.add(w);
  }
  assert.deepEqual([...left], []);
});

test('tools/android/pron.json está al día con lines.json (node tools/android/speakable.mjs)', () => {
  assert.deepEqual(PRON.words, pronTable(LINES));
});
