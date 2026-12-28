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
// Uso: node tools/android/speakable.mjs   (escribe tools/android/pron.json a partir de tools/android/lines.json)

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const TOKEN = /\p{L}+(?:-\p{L}+)*/gu;
export const BREAK = '<break time="70ms"/>';

const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const VOWELS = 'aeiouáéíóúü';
const isVowel = c => !!c && VOWELS.includes(c.toLowerCase());
const phoneme = (ipa, shown) => `<phoneme alphabet="ipa" ph="${ipa}">${shown}</phoneme>`;

// Las interjecciones conocidas (en minúsculas y sin repetir letras: "shhh" es "sh").
const INTERJECTIONS = {
  m: 'mmmmm', hm: 'mmmmm', mh: 'mmmmm', mhm: 'mmmmm', ejm: 'mmmmm',
  sh: 'ʃʃʃʃʃ', ch: 'ʃʃʃʃʃ', chs: 'ʃʃʃʃʃ', s: 'sssss',
  ps: 'pssst', pst: 'pssst', pss: 'pssst',
  gr: 'ɡrrrrr', r: 'rrrrr', br: 'brrrrr', bz: 'bzzzzz', z: 'zzzzz',
  hmpf: 'mmpf', hmf: 'mmpf', mpf: 'mmpf', pf: 'pff', uf: 'uff',
};
// Las consonantes sueltas, para lo que no está en la tabla.
const LETTER_IPA = { b: 'b', c: 'k', d: 'd', f: 'f', g: 'ɡ', h: '', j: 'x', k: 'k', l: 'l', m: 'm', n: 'n', ñ: 'ɲ',
  p: 'p', q: 'k', r: 'r', s: 's', t: 't', v: 'b', w: 'w', x: 'ks', y: 'ʝ', z: 's' };

const squeeze = s => s.replace(/(.)\1+/g, '$1');

// IPA de una palabra sin vocales (una interjección).
export function interjectionIpa(word) {
  const w = squeeze(fold(word));
  if (INTERJECTIONS[w]) return INTERJECTIONS[w];
  const out = [...fold(word)].map(c => LETTER_IPA[c] ?? '').join('');
  return out || null;
}

// La primera sílaba de una palabra, para el tartamudeo: las consonantes del principio y la primera vocal ("jefe" →
// "je", "qué" → "qué", "Bulón" → "bu", "chau" → "cha"). Sin vocal, la primera consonante en IPA.
export function firstSyllable(word) {
  const w = word.toLowerCase();
  let i = 0;
  while (i < w.length && !isVowel(w[i])) i++;
  if (i >= w.length) {
    if (w === 'y') return 'i';
    const ipa = interjectionIpa(w);
    return ipa ? phoneme(ipa.slice(0, 1), w.slice(0, 1)) : w.slice(0, 1);
  }
  // "qu" y "gu" delante de e/i: la u no suena, va la vocal que sigue.
  if ((w.slice(i - 1, i + 1) === 'qu' || w.slice(i - 1, i + 1) === 'gu') && 'eéií'.includes(w[i + 1] || '')) i++;
  return w.slice(0, i + 1);
}

// IPA (castellano de América) de una palabra. Devuelve las piezas con el índice de la letra de donde salen, para
// poder estirar una vocal.
function g2p(word) {
  const w = word.toLowerCase(), out = [];
  const next = k => w[k + 1] || '';
  for (let k = 0; k < w.length; k++) {
    const c = w[k], n = next(k);
    const push = (ipa, len = 1) => { out.push({ ipa, at: k, vowel: false }); k += len - 1; };
    const front = 'eéií'.includes(n);
    if (isVowel(c)) {
      // i y u sin tilde delante de otra vocal son semivocales ("pio" → "pjo", "bua" → "bwa"); detrás, se juntan con
      // la vocal de antes en la misma sílaba (ver stressed).
      if ((c === 'i' || c === 'u' || c === 'ü') && isVowel(n)) out.push({ ipa: c === 'i' ? 'j' : 'w', at: k, vowel: false, weak: true });
      else out.push({ ipa: fold(c), at: k, vowel: true, accent: /[áéíóú]/.test(c) });
      continue;
    }
    if (c === 'c' && n === 'h') { push('tʃ', 2); continue; }
    if (c === 'l' && n === 'l') { push('ʝ', 2); continue; }
    if (c === 'r' && n === 'r') { push('r', 2); continue; }
    if (c === 'q' && n === 'u') { push('k', 2); continue; }
    if (c === 'g' && n === 'u' && 'eéií'.includes(w[k + 2] || '')) { push('ɡ', 2); continue; }
    if (c === 'c') { push(front ? 's' : 'k'); continue; }
    if (c === 'g') { push(front ? 'x' : 'ɡ'); continue; }
    if (c === 'y') { push(isVowel(n) ? 'ʝ' : 'i'); if (!isVowel(n)) out[out.length - 1].vowel = true; continue; }
    if (c === 'r') { push(k === 0 ? 'r' : 'ɾ'); continue; }
    if (c === 'h') continue;
    push(LETTER_IPA[c] ?? c);
  }
  return out;
}

// La sílaba acentuada: la de la tilde; si no, la penúltima si termina en vocal, n o s, y si no la última. Los núcleos
// son las vocales (dos fuertes seguidas, a/e/o, son dos sílabas; con una débil, una).
function stressed(pieces, word) {
  const nuclei = [];
  pieces.forEach((p, i) => {
    if (!p.vowel) return;
    const prev = nuclei[nuclei.length - 1];
    const strong = 'aeo'.includes(p.ipa);
    if (prev && prev.end === i - 1 && !(strong && prev.strong) && !p.accent) { prev.end = i; prev.strong ||= strong; return; }
    nuclei.push({ start: i, end: i, strong, accent: p.accent });
  });
  if (!nuclei.length) return null;
  const tilde = nuclei.findIndex(nu => pieces.slice(nu.start, nu.end + 1).some(p => p.accent));
  if (tilde >= 0) return nuclei[tilde];
  const last = fold(word).slice(-1);
  return nuclei.length > 1 && /[aeiouns]/.test(last) ? nuclei[nuclei.length - 2] : nuclei[nuclei.length - 1];
}

const ONSETS = new Set(['pɾ', 'bɾ', 'tɾ', 'dɾ', 'kɾ', 'ɡɾ', 'fɾ', 'pl', 'bl', 'kl', 'ɡl', 'fl']);

// Una palabra con una vocal estirada ("ricoooo", "Nooo", "Mamááá") en IPA, con esa vocal repetida seis veces.
export function elongatedIpa(word) {
  // (El texto viene en NFC: sin las tildes, cada letra queda en el mismo lugar.)
  const run = /([aeiou])\1{2,}/.exec(fold(word));
  if (!run) return null;
  // La palabra sin el estiramiento (una sola vocal), y dónde estaba.
  const at = run.index;
  const plain = word.slice(0, at + 1) + word.slice(at + run[0].length);
  const pieces = g2p(plain);
  if (!pieces.length) return null;
  const nu = stressed(pieces, plain);
  const parts = pieces.map(p => (p.at === at && p.vowel ? p.ipa.repeat(6) : p.ipa));
  // La marca del acento va antes del comienzo de la sílaba: la semivocal del diptongo ("pjo"), una consonante o dos
  // que forman un grupo ("pɾ", "bl"...).
  let s = nu ? nu.start : 0;
  if (s > 0 && pieces[s - 1].weak) s--;
  if (s > 0 && !pieces[s - 1].vowel) {
    s--;
    if (s > 0 && !pieces[s - 1].vowel && !pieces[s - 1].weak && ONSETS.has(pieces[s - 1].ipa + pieces[s].ipa)) s--;
  }
  parts[s] = 'ˈ' + parts[s];
  return parts.join('');
}

// Cómo se dice una palabra (un "token": letras, con guiones). null si se dice como está.
export function pronounce(token) {
  const parts = token.split('-');
  // Tartamudeo: todas las partes menos la última son el comienzo de la última (hasta 3 letras).
  if (parts.length > 1) {
    const last = parts[parts.length - 1], fl = fold(last);
    if (parts.slice(0, -1).every(p => p.length <= 3 && p.length > 0 && fl.startsWith(fold(p)))) {
      const syl = firstSyllable(last);
      return parts.slice(0, -1).map(() => syl + BREAK).join('') + (pronounce(last) ?? last);
    }
    return null;
  }
  const w = token;
  if (![...w].some(isVowel)) {
    if (/^y$/i.test(w)) return null;
    const ipa = interjectionIpa(w);
    return ipa ? phoneme(ipa, w) : null;
  }
  if (/([aeiou])\1{2,}/.test(fold(w))) {
    const ipa = elongatedIpa(w);
    return ipa ? phoneme(ipa, w) : null;
  }
  return null;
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
