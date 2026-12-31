// Cómo se dicen las palabras que una voz sintética lee mal (tartamudeos, interjecciones sin vocales, vocales
// estiradas). Lo usan las dos voces: la de Windows, que se graba (tools/android/speakable.mjs las pasa a SSML) y la de
// Piper, que se genera en el momento (src/voices/piper-text.js, en la prueba de voces.html). Ver el porqué de cada regla
// en tools/android/speakable.mjs.
//
// pronunciation(palabra) devuelve null si la palabra se dice como está, o los pedazos en que se dice:
//   { text }        un pedazo que se lee como texto ("cla" del tartamudeo "C-Clavija");
//   { ipa, shown }  un pedazo ya en fonemas (IPA), con lo que se ve escrito ("ʃʃʃʃʃ" de "Shh");
//   PAUSE           la pausita del tartamudeo.

export const TOKEN = /\p{L}+(?:-\p{L}+)*/gu;
export const PAUSE = Object.freeze({ pause: true });

export const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const VOWELS = 'aeiouáéíóúü';
export const isVowel = c => !!c && VOWELS.includes(c.toLowerCase());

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
export function firstSyllablePiece(word) {
  const w = word.toLowerCase();
  let i = 0;
  while (i < w.length && !isVowel(w[i])) i++;
  if (i >= w.length) {
    if (w === 'y') return { text: 'i' };
    const ipa = interjectionIpa(w);
    return ipa ? { ipa: ipa.slice(0, 1), shown: w.slice(0, 1) } : { text: w.slice(0, 1) };
  }
  // "qu" y "gu" delante de e/i: la u no suena, va la vocal que sigue.
  if ((w.slice(i - 1, i + 1) === 'qu' || w.slice(i - 1, i + 1) === 'gu') && 'eéií'.includes(w[i + 1] || '')) i++;
  return { text: w.slice(0, i + 1) };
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

// Cómo se dice una palabra (un "token": letras, con guiones): null si se dice como está; si no, sus pedazos.
export function pronunciation(token) {
  const parts = token.split('-');
  // Tartamudeo: todas las partes menos la última son el comienzo de la última (hasta 3 letras).
  if (parts.length > 1) {
    const last = parts[parts.length - 1], fl = fold(last);
    if (parts.slice(0, -1).every(p => p.length <= 3 && p.length > 0 && fl.startsWith(fold(p)))) {
      const syl = firstSyllablePiece(last), out = [];
      for (let k = 0; k < parts.length - 1; k++) out.push(syl, PAUSE);
      out.push(...(pronunciation(last) ?? [{ text: last }]));
      return out;
    }
    return null;
  }
  const w = token;
  if (![...w].some(isVowel)) {
    if (/^y$/i.test(w)) return null;
    const ipa = interjectionIpa(w);
    return ipa ? [{ ipa, shown: w }] : null;
  }
  if (/([aeiou])\1{2,}/.test(fold(w))) {
    const ipa = elongatedIpa(w);
    return ipa ? [{ ipa, shown: w }] : null;
  }
  return null;
}
