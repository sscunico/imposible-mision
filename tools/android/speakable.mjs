// Cómo se pronuncian las palabras que la síntesis de Windows (Microsoft Raúl y Sabina) lee mal. Pedido del usuario:
// "a veces el robot dice mmm... o j-jefe": la síntesis deletrea lo que no es una palabra. Se midió (la duración y los
// tramos con voz de cada grabación): "Mmm." dura lo mismo que "eme eme eme." (760 ms) y "J-jefe." lo mismo que
// "jota jefe." (480 ms); "Shh", "Psst", "Hmpf" y "Grrr" también salen deletreados, y las vocales estiradas
// ("¡Nooo!", "¡Qué ricoooo!") no se estiran.
//
// Arreglo (sólo para la síntesis: el subtítulo sigue diciendo "J-jefe" o "Mmm..."):
//   - Tartamudeo ("J-jefe", "N-n-no", "P-perdón"): la primera sílaba de la palabra, una pausa de 70 ms y la palabra
//     ("je<break/>jefe"). La sílaba sola se pronuncia bien (se midió: "je." dura 220 ms, sin vocales de más).
//   - Interjecciones sin vocales ("Mmm", "Shh", "Psst", "Grrr", "Hmpf", "Brrr", "Bzzz"): con el fonema en IPA
//     (<phoneme alphabet="ipa">), que esta síntesis respeta: "mmmmm" es un zumbido continuo de 380 ms; "ʃʃʃʃʃ", un
//     siseo de 380 ms sin vocales.
//   - Vocales estiradas (tres o más iguales): la palabra en IPA con la vocal repetida seis veces ("ˈnoooooo": 580 ms
//     contra 190 ms de "No"). La marca de duración "ː" no la respeta: hay que repetir la vocal.
//
// tools/android/tts-android.ps1 lee la tabla que arma este módulo (tools/android/pron.json: palabra → SSML) y la usa
// al sintetizar; con -keep vuelve a grabar sólo las frases cuya pronunciación cambió.
// Las reglas están en src/voices/pronounce.js, que usa también la voz generada en el momento con Piper (la prueba de
// voces.html); acá se pasan a SSML.
// Uso: node tools/android/speakable.mjs   (escribe tools/android/pron.json a partir de tools/android/lines.json)

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOKEN, PAUSE, firstSyllablePiece, pronunciation, interjectionIpa, elongatedIpa } from '../../src/voices/pronounce.js';

export { TOKEN, interjectionIpa, elongatedIpa };
export const BREAK = '<break time="70ms"/>';

const phoneme = (ipa, shown) => `<phoneme alphabet="ipa" ph="${ipa}">${shown}</phoneme>`;
const ssml = piece => (piece === PAUSE ? BREAK : piece.ipa !== undefined ? phoneme(piece.ipa, piece.shown) : piece.text);

// La primera sílaba de una palabra, para el tartamudeo ("jefe" → "je"; sin vocal, la primera consonante en IPA).
export function firstSyllable(word) {
  return ssml(firstSyllablePiece(word));
}

// Cómo se dice una palabra (un "token": letras, con guiones), en SSML. null si se dice como está.
export function pronounce(token) {
  const pieces = pronunciation(token);
  return pieces ? pieces.map(ssml).join('') : null;
}

// Lo que se le pasa a la síntesis (dentro de <prosody>): el texto con los caracteres de XML escapados, las palabras
// arregladas y los puntos suspensivos como una pausa (como hacía ya tts-android.ps1).
const escapeXml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
export function toSsml(text, pause = '350ms') {
  let out = '', last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const fix = pronounce(m[0]);
    out += escapeXml(text.slice(last, m.index)) + (fix ?? escapeXml(m[0]));
    last = m.index + m[0].length;
  }
  out += escapeXml(text.slice(last));
  return out.replace(/\.\.\./g, `...<break time="${pause}"/>`);
}

// Todas las frases de lines.json (sin las notas ni los tonos).
export function spokenTexts(data) {
  const texts = [];
  (function walk(v, key) {
    if (key === 'note' || key === 'prosody' || key === 'speakers') return;
    if (typeof v === 'string') texts.push(v);
    else if (Array.isArray(v)) v.forEach(x => walk(x, null));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  })(data, null);
  return texts;
}

// La tabla para tts-android.ps1: [palabra, SSML] (una lista y no un objeto: PowerShell 5 no distingue "Mmm" de "mmm"
// en las claves).
export function pronTable(data) {
  const seen = new Map();
  for (const t of spokenTexts(data)) for (const m of t.matchAll(TOKEN)) {
    if (seen.has(m[0])) continue;
    const fix = pronounce(m[0]);
    if (fix) seen.set(m[0], fix);
  }
  return [...seen].sort((a, b) => a[0].localeCompare(b[0]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = new URL('.', import.meta.url);
  const data = JSON.parse(readFileSync(new URL('lines.json', here), 'utf8'));
  const table = pronTable(data);
  const note = 'Generado por tools/android/speakable.mjs: cómo se pronuncian las palabras que la síntesis lee mal (tartamudeos, interjecciones, vocales estiradas). Lo usa tools/android/tts-android.ps1.';
  writeFileSync(new URL('pron.json', here),
    `{\n "note": ${JSON.stringify(note)},\n "words": [\n${table.map(p => '  ' + JSON.stringify(p)).join(',\n')}\n ]\n}\n`);
  console.log(`${table.length} palabras con otra pronunciación -> tools/android/pron.json`);
}
