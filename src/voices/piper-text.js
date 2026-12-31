// La voz generada en el momento (prueba: voces.html): del texto a los números que lee una voz de Piper.
//
// Piper (https://github.com/OHF-Voice/piper1-gpl, la voz neuronal libre que usa Home Assistant) no lee letras sino
// fonemas: los saca espeak-ng (vendor/espeak-ng/, sólo con el castellano: tools/voces/espeak-es.mjs) y cada fonema es un
// número de la tabla de la voz (phoneme_id_map, en su .onnx.json). Esto hace lo mismo que Piper 1.9
// (src/piper_tts/phonemize_espeak.py y phoneme_ids.py), escrito de nuevo para el navegador:
//  - espeak-ng devuelve la frase de a cláusulas; a cada una se le sacan las marcas de cambio de idioma ("(en)"), se le
//    agrega su puntuación (. , ? ! : ;) y, si no termina la oración, un espacio;
//  - los fonemas van de a un carácter (NFD: la marca de acento y los diacríticos quedan aparte) y, en las voces que
//    traen vowel_clusters (las de Piper 1.5 en adelante), los diptongos que la voz conoce se juntan en uno (a + ɪ → aɪ);
//  - cada oración va entre ^ y $, con _ después de cada fonema, y se dice por separado.
// Además, lo que la voz de Windows también leía mal (src/voices/pronounce.js): el tartamudeo ("C-Clavija" → "Cla,
// Clavija": la coma hace la pausita), las interjecciones sin vocales ("Shh") y las vocales estiradas ("Nooo") van
// directo en fonemas. Y dos cosas que espeak-ng lee mal y Windows no: los puntos suspensivos, que no dejan pausa (acá
// son una coma), y la "rr" al principio de una palabra ("¡Rraa!" de Pico), que deletrea ("erre"; con una "r" ya suena
// fuerte).
// Y el acento: "rioplatense" usa la voz de América de espeak-ng (es-419: la "c" y la "z" suenan "s", no como en España)
// y lee la "ll" y la "y" como "sh" (ʝ y jj → ʃ, el sonido de "che" sin la t); "latino", es-419 tal cual; "original", la
// de espeak-ng con la que se entrenó la voz (es: castellano de España).

import { TOKEN, pronunciation } from './pronounce.js';

export const BOS = '^', EOS = '$', PAD = '_';
export const ACCENTS = ['rioplatense', 'latino', 'original'];

// Cómo termina cada cláusula (espeak-ng, translate.h: CLAUSE_PERIOD, CLAUSE_COMMA...). La de los puntos suspensivos
// (y la de "¡" o "¿" en el medio de una frase: un punto y coma que no necesita espacio después) Piper no la marca: acá
// es una coma.
const TYPE_EOF = 0x10000, TYPE_CLAUSE = 0x40000, TYPE_SENTENCE = 0x80000;
const COMMA = 0x1000, QUESTION = 0x2000, EXCLAMATION = 0x3000, OPTIONAL_SPACE_AFTER = 0x8000;
export const PUNCTUATION = new Map([
  [40 | TYPE_SENTENCE, '.'], [20 | COMMA | TYPE_CLAUSE, ','], [40 | QUESTION | TYPE_SENTENCE, '?'],
  [45 | EXCLAMATION | TYPE_SENTENCE, '!'], [30 | TYPE_CLAUSE, ':'], [30 | COMMA | TYPE_CLAUSE, ';'],
  [30 | COMMA | OPTIONAL_SPACE_AFTER | TYPE_CLAUSE, ','],
]);
export function clauseOf(phonemes, terminator) {
  const t = terminator & 0xFFFFF;
  return { phonemes, punct: PUNCTUATION.get(t) ?? '', end: (t & TYPE_SENTENCE) === TYPE_SENTENCE, eof: (t & TYPE_EOF) !== 0, term: t };
}

// espeak-ng ya cargado (el módulo de vendor/espeak-ng/espeakng.worker.js, con espeak_Initialize hecho): una función
// (texto, voz) → cláusulas.
const IPA = 0x02;            // espeakPHONEMES_IPA
export function espeakReader(mod) {
  let current = null;
  const cstr = s => { const n = mod.lengthBytesUTF8(s) + 1, p = mod._malloc(n); mod.stringToUTF8(s, p, n); return p; };
  return (text, voice) => {
    if (voice !== current) {
      const v = cstr(voice), r = mod._espeak_SetVoiceByName(v);
      mod._free(v);
      if (r !== 0) throw new Error(`espeak-ng no tiene la voz "${voice}"`);
      current = voice;
    }
    const tp = cstr(text), pp = mod._malloc(4), tm = mod._malloc(4), out = [];
    mod.setValue(pp, tp, '*');
    try {
      while (mod.getValue(pp, '*') !== 0) {
        const ph = mod._espeak_TextToPhonemesWithTerminator(pp, 0, IPA, tm);
        out.push(clauseOf(mod.UTF8ToString(ph), mod.getValue(tm, 'i32')));
      }
    } finally {
      mod._free(tp); mod._free(pp); mod._free(tm);
    }
    return out;
  };
}

// La "rr" del principio de una palabra, con una sola "r" (espeak-ng la deletrea).
const initialRr = s => s.replace(/(?<!\p{L})([Rr])r+(?=\p{L})/gu, '$1');

// El texto en pedazos: { text } para espeak-ng y { ipa } ya en fonemas (src/voices/pronounce.js).
export function segmentsOf(text) {
  const out = [];
  const addText = s => {
    if (!s) return;
    const prev = out[out.length - 1];
    if (prev && prev.text !== undefined) prev.text += s; else out.push({ text: s });
  };
  text = initialRr(text);
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const pieces = pronunciation(m[0]);
    if (!pieces) continue;
    addText(text.slice(last, m.index));
    // El tartamudeo empieza con mayúscula si la palabra la tiene: para espeak-ng, un punto seguido de minúscula no
    // termina la oración ("perfecto. vo, vos" sería una sola).
    const upper = m[0][0] !== m[0][0].toLowerCase();
    pieces.forEach((p, k) => {
      if (p.pause) addText(', ');
      else if (p.ipa !== undefined) out.push({ ipa: p.ipa });
      else addText(k === 0 && upper ? p.text[0].toUpperCase() + p.text.slice(1) : p.text);
    });
    last = m.index + m[0].length;
  }
  addText(text.slice(last));
  return out;
}

// La puntuación del principio de un pedazo de texto: espeak-ng no la lee, y después de unos fonemas escritos a mano
// ("Shh... ¡no!") hace falta. Los puntos suspensivos son una coma, como arriba.
const LEAD = /^[\s"'«»“”‘’()[\]¡¿–—-]*([.,;:!?…]+)/u;
const leadPunct = s => (s.includes('?') ? '?' : s.includes('!') ? '!' : /\.\.|…/.test(s) ? ',' : s[0]);
const SENTENCE_END = new Set(['.', '!', '?']);

// En el Río de la Plata la "ll" y la "y" suenan "sh": espeak-ng (es-419) las escribe ʝ o, entre vocales, "jj".
const rioplatense = s => s.replace(/jj|[ʝʎ]/g, 'ʃ');

// Los fonemas escritos a mano se pasan a lo que escribe espeak-ng (como split_raw_phonemes de Piper).
const RAW = { ʤ: 'dʒ', ʧ: 'tʃ', ʦ: 'ts', ʣ: 'dz', ʥ: 'dʑ', ʨ: 'tɕ', g: 'ɡ', "'": 'ˈ' };
const rawIpa = s => [...s.normalize('NFD')].map(c => RAW[c] ?? c).join('');

// Junta los diptongos que la voz conoce (vowel_clusters del .onnx.json: [["a","ɪ"], ...]), el más largo primero.
export function mergeClusters(phones, clusters) {
  const list = (clusters || []).map(c => [...c.join('')]).filter(c => c.length >= 2);
  if (!list.length) return phones;
  const max = Math.max(...list.map(c => c.length)), out = [];
  for (let i = 0; i < phones.length;) {
    let hit = null;
    for (let n = Math.min(max, phones.length - i); n >= 2 && !hit; n--) {
      hit = list.find(c => c.length === n && c.every((p, j) => phones[i + j] === p)) || null;
    }
    if (hit) { out.push(hit.join('')); i += hit.length; } else out.push(phones[i++]);
  }
  return out;
}

// La voz de espeak-ng para cada acento.
export const espeakVoiceFor = (accent, config) => (accent === 'original' ? (config && config.espeak && config.espeak.voice) || 'es' : 'es-419');

// El texto en oraciones de fonemas (cada una, una lista de símbolos de la tabla de la voz).
//   read: (texto, voz) → cláusulas (espeakReader); accent: 'rioplatense', 'latino' u 'original';
//   config: el .onnx.json de la voz (de ahí salen la voz de espeak-ng y los diptongos).
export function phonemize(read, text, { accent = 'rioplatense', config = null } = {}) {
  const voice = espeakVoiceFor(accent, config), clusters = config && config.vowel_clusters;
  const fix = accent === 'rioplatense' ? rioplatense : s => s;
  const sentences = [];
  let cur = [];
  const add = s => { for (const c of s.normalize('NFD')) cur.push(c); };
  const punct = p => { while (cur.length && cur[cur.length - 1] === ' ') cur.pop(); add(p); };
  const close = () => {
    while (cur.length && cur[0] === ' ') cur.shift();
    while (cur.length && cur[cur.length - 1] === ' ') cur.pop();
    if (cur.length) sentences.push(clusters ? mergeClusters(cur, clusters) : cur);
    cur = [];
  };
  const segs = segmentsOf(text);
  segs.forEach((seg, k) => {
    if (seg.ipa !== undefined) {
      if (cur.length && cur[cur.length - 1] !== ' ') add(' ');
      add(fix(rawIpa(seg.ipa)) + ' ');
      return;
    }
    let rest = seg.text;
    const lead = k > 0 && LEAD.exec(rest);
    if (lead) {
      const p = leadPunct(lead[1]);
      punct(p);
      if (SENTENCE_END.has(p)) close(); else add(' ');
      rest = rest.slice(lead[0].length);
    }
    if (!/[\p{L}\p{N}]/u.test(rest)) return;
    const more = k < segs.length - 1;
    for (const c of read(rest, voice)) {
      const ph = fix(c.phonemes.replace(/\([^)]+\)/g, ''));
      // El texto sigue en el pedazo de después (unos fonemas escritos a mano): la oración no termina acá.
      if (c.eof && !c.punct && more) { if (ph) add(ph + ' '); continue; }
      add(ph);
      if (c.punct) punct(c.punct);
      if (!c.end) add(' ');
      else close();
    }
  });
  close();
  return sentences;
}

// Una oración de fonemas → los números que lee la voz: ^ _ fonema _ fonema _ ... $ (los que la voz no tiene se saltean).
export function phonemeIds(phones, idMap) {
  const ids = [...idMap[BOS], ...idMap[PAD]], missing = [];
  for (const p of phones) {
    const id = idMap[p];
    if (!id) { missing.push(p); continue; }
    ids.push(...id, ...idMap[PAD]);
  }
  ids.push(...idMap[EOS]);
  return { ids, missing };
}
