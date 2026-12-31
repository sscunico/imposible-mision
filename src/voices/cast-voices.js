// La prueba de voces generadas en el momento (voces.html): las voces de Piper que se pueden probar, cómo suena cada
// personaje con ellas y las emociones.
//
// La idea: en vez de guardar grabadas las 12.000 frases del juego (casi todo lo que pesa), decirlas en el momento con
// una voz neuronal libre (Piper) y pasarles los mismos efectos que ya usa el juego (src/game/android-mood.js:
// shiftVoice), que son los que hacen sonar robóticos a los personajes y les ponen la emoción. Piper no tiene emociones
// (no hay voces "enojadas" en castellano): las emociones salen de esos efectos (el tono, la velocidad, el temblor, el
// ritmo, el grito... como en Murray y Arnott, 1993) y de dos perillas de Piper, noise_scale y noise_w (PIPER_FEEL).

import { SPEAKERS, SPEAKER_MOODS, VOICE, METAL } from '../game/android-mood.js';

// Las voces, de https://huggingface.co/rhasspy/piper-voices en una revisión fija (siempre bajan los mismos archivos).
export const HF_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/';

// use: 'juego' si su licencia permite usarla en el juego publicado; 'comparar', sólo para escucharla acá.
// genders: hablantes de la voz (sharvard trae un hombre y una mujer); gender: el de las de un hablante.
export const MODELS = [
  { key: 'sharvard', file: 'es/es_ES/sharvard/medium/es_ES-sharvard-medium', bytes: 76753841, genders: { M: 0, F: 1 },
    label: 'sharvard: España, hombre y mujer', use: 'juego',
    license: 'CC BY 3.0 (las grabaciones, de la Universidad de Edimburgo) y CC BY 4.0 (la voz de base): se puede usar nombrando a los autores.' },
  { key: 'davefx', file: 'es/es_ES/davefx/medium/es_ES-davefx-medium', bytes: 63221984, gender: 'M',
    label: 'davefx: España, hombre', use: 'juego', license: 'CC0 (las grabaciones y la voz de base): libre.' },
  { key: 'carlfm', file: 'es/es_ES/carlfm/medium/es_ES-carlfm-medium', bytes: 63221984, gender: 'M',
    label: 'carlfm: España, hombre', use: 'juego', license: 'Dominio público (lecturas de LibriVox) y CC0 (la voz de base): libre.' },
  { key: 'daniela', file: 'es/es_AR/daniela/high/es_AR-daniela-high', bytes: 114199011, gender: 'F',
    label: 'daniela: Argentina, mujer (sólo para comparar)', use: 'comparar',
    license: 'Sólo para comparar: está hecha a partir de una voz en inglés (lessac) cuya licencia es para investigación, no para usar en un juego publicado.' },
  { key: 'ald', file: 'es/es_MX/ald/x_low/es_MX-ald-x_low', bytes: 20986952, gender: 'M',
    label: 'ald x_low: México, hombre, la más liviana (sólo para comparar)', use: 'comparar',
    license: 'Sólo para comparar: no está documentado de quién es la voz con la que se grabó.' },
];
export const modelUrl = (m, ext = '.onnx') => HF_BASE + m.file + ext;

// Los motores (se bajan del sitio la primera vez y quedan guardados en el navegador): la versión va en la dirección,
// para que al cambiar se bajen de nuevo (tests/voces.test.mjs controla que coincidan con los archivos).
export const ENGINE = {
  ort: { file: 'vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm', version: '1.31.1', bytes: 14848852 },
  espeak: { dir: 'vendor/espeak-ng/', version: '2c4b8580', bytes: 97898 + 361999 + 710991 },
};

// La voz de Windows de cada uno (tools/android/lines.json: speakers, y prosody.default para Centinela): mujer (Sabina)
// u hombre (Raul), cuánto más agudo (%) y cuánto más rápido (%). Con Piper, el mismo cambio de tono un poco más suave (3/4:
// la voz de Piper ya es más clara y aguda que la de Windows), y la velocidad la pone Piper.
export const WINDOWS = {
  centinela: ['M', 5, -5], tuerca: ['F', 22, 12], nabla: ['M', -32, -20], pico: ['F', 45, 18], chaveta: ['M', 40, 15],
  bulon: ['M', 16, -8], clavija: ['F', 8, 4], remache: ['M', 26, 18], tornillo: ['M', 58, 16], perno: ['M', 34, -6],
};
export const PITCH_SHARE = 0.75;
// Una voz de hombre diciendo lo de una mujer (o al revés), si la voz de Piper tiene un solo hablante: un tono más
// agudo o más grave.
export const GENDER_SHIFT = { F: 1.3, M: 0.75 };

// Los personajes y sus frases de muestra: [nombre de la grabación en src/data/android-voice.json, texto].
export const CAST = [
  { who: 'centinela', name: 'Centinela', what: 'el robot de la banda azul', lines: [
    ['entrada-0', 'Sensores encendidos. Hola, agente.'],
    ['cerca_salida-0', 'Estás cerca de la salida. Y eso me enoja.']] },
  { who: 'tuerca', name: 'Tuerca', what: 'chiquito y nervioso', lines: [
    ['tuerca_saludo-0', 'Hola de nuevo, agente. Hablá bajito.'],
    ['tuerca_reconoce-2', '¡Volviste! Pensé que no te iba a ver más.'],
    ['e-amor_declara-1-3', 'No, tu moño está perfecto. V-vos me gustás.']] },
  { who: 'nabla', name: 'Nabla', what: 'grave, lento y metálico', lines: [
    ['nabla_manda-2', 'Todo según lo calculado.'],
    ['nabla_t_puerta-1', 'Cerrada. Va a seguir cerrada.']] },
  { who: 'pico', name: 'Pico', what: 'el loro robótico', lines: [
    ['pico_callado-3', 'Pico no sabe nada. ¡Rraa!'],
    ['pico_puerta_abierta-0', '¡Puerta! ¡Abierta! ¡Rraa!']] },
  { who: 'chaveta', name: 'Chaveta', what: 'el histriónico', lines: [
    ['chaveta_espera-6', 'Ya vas a ver cuando le cuente.'],
    ['chaveta_protesta-0', '¡Después de todo lo que hice por ustedes!']] },
  { who: 'bulon', name: 'Bulón', what: 'el que manda en la barra', lines: [
    ['bulon_ve-0', 'Muchachos... tenemos visita.'],
    ['bulon_seguro-3', 'Ahora sí, joven. Ahora sí.']] },
  { who: 'clavija', name: 'Clavija', what: 'la sobradora', lines: [
    ['clavija_ve-1', 'Un intruso. Qué original.'],
    ['clavija_coquetea-10', 'Hola, lindo. ¿Me extrañaste?']] },
  { who: 'remache', name: 'Remache', what: 'el pesado', lines: [
    ['remache_ve-1', '¡Un intruso! ¡Dejámelo a mí!'],
    ['remache_cae-3', '¡Uy! ¡Se movió el piso!']] },
  { who: 'tornillo', name: 'Tornillo', what: 'el payaso', lines: [
    ['tornillo_cerca-2', '¡Jijí! ¡No me alcanzás!'],
    ['tornillo_ayuda-3', '¿Querés un secreto? ¡Ahí hay algo!']] },
  { who: 'perno', name: 'Perno', what: 'el tímido', lines: [
    ['perno_salto-3', 'Uy... qué susto me diste.'],
    ['perno_eco-2', 'Tiene razón. Como siempre.']] },
];

export const EMOTIONS = [
  { key: 'neutral', label: 'Normal' },
  { key: 'enojado', label: 'Enojado' },
  { key: 'triste', label: 'Triste' },
  { key: 'ansioso', label: 'Ansioso' },
  { key: 'contento', label: 'Contento' },
];

// De dónde sale cada emoción: Centinela, de las voces de su humor (VOICE); los demás, de las suyas (SPEAKER_MOODS), la
// primera que tenga de la lista. Si no tiene ninguna, la genérica.
const CENTINELA_MOOD = { neutral: 'neutral', enojado: 'enojado', ansioso: 'asustado', contento: 'contento' };
const SPEAKER_MOOD = { enojado: ['enojado'], triste: ['triste', 'llora', 'desamor'], ansioso: ['nervioso', 'miedo'], contento: ['contento'] };
// Las genéricas (Murray y Arnott: el enojo marca las palabras; la tristeza baja el tono, la velocidad y el volumen, y se
// apaga al final; la ansiedad sube el tono, apura, tiembla y se traba; la alegría sube el tono y lo hace saltarín), sobre
// la voz del personaje: el tono, la velocidad y el volumen se multiplican y lo demás se reemplaza.
export const GENERIC = {
  enojado: { pitch: 0.95, tempo: 0.95, emphasis: 0.5, rhythm: 'stomp', shout: 0.3, pauses: 1.3 },
  triste: { pitch: 0.94, tempo: 0.86, gain: 0.9, rhythm: 'drag', contour: -0.12, pauses: 1.4 },
  ansioso: { pitch: 1.12, tempo: 1.12, tremolo: [9, 0.25], stutter: [1, 0.5], rhythm: 'accel', pauses: 0.6 },
  contento: { pitch: 1.08, tempo: 1.05, vibrato: [6, 0.05], contour: 0.08, rhythm: 'bounce', pauses: 0.85 },
};
const overlay = (base, g) => ({ ...base, ...g, pitch: (base.pitch ?? 1) * (g.pitch ?? 1), tempo: (base.tempo ?? 1) * (g.tempo ?? 1),
  gain: (base.gain ?? 1) * (g.gain ?? 1) });

// La voz del juego (los efectos de shiftVoice) de un personaje con una emoción, y de dónde salió.
export function gameVoice(who, emo) {
  let v, source;
  if (who === 'centinela') {
    const k = CENTINELA_MOOD[emo];
    if (k) { v = { ...VOICE[k] }; source = `VOICE.${k}`; }
    else { v = overlay(VOICE.neutral, GENERIC[emo]); source = `genérica (${emo})`; }
  } else {
    const base = SPEAKERS[who] || VOICE.neutral, own = SPEAKER_MOODS[who] || {};
    const k = emo === 'neutral' ? null : (SPEAKER_MOOD[emo] || []).find(m => own[m]);
    if (emo === 'neutral') { v = { ...base }; source = `SPEAKERS.${who}`; }
    else if (k) { v = { ...base, ...own[k] }; source = `SPEAKER_MOODS.${who}.${k}`; }
    else { v = overlay(base, GENERIC[emo] || {}); source = `genérica (${emo})`; }
  }
  if (METAL[who]) v.metal = METAL[who];
  return { v, source };
}

// Lo que cambia Piper con cada emoción: noise_scale (cuánto varía la voz: más, más expresiva; menos, más monótona) y
// noise_w (cuánto varía lo que dura cada sonido: más, más irregular). La velocidad la da la voz del juego.
export const PIPER_FEEL = {
  neutral: { noise: 1, noiseW: 1 },
  enojado: { noise: 1.3, noiseW: 1.3 },
  triste: { noise: 0.8, noiseW: 0.7 },
  ansioso: { noise: 1.4, noiseW: 2 },
  contento: { noise: 1.25, noiseW: 1.15 },
};
export const NOISE_MAX = 1, NOISE_W_MAX = 1.6;

// Cómo decir una frase con Piper:
//  - speaker: el hablante de la voz (si trae varios: el del mismo sexo que el personaje);
//  - scales: las tres perillas de Piper (noise_scale, length_scale, noise_w), a partir de las de la voz (su .onnx.json);
//  - after: la voz del juego para después (shiftVoice), con el tono del personaje y sin la velocidad (ya la puso Piper);
//    null sin efectos (la voz de Piper tal cual, sólo con la velocidad del personaje).
// tune: { pitch, speed } para ajustar a mano; effects: con los efectos del juego.
export function piperPlan(who, emo, model, config, { tune = {}, effects = true } = {}) {
  const [gender, pitchPct, ratePct] = WINDOWS[who] || WINDOWS.centinela;
  const inf = (config && config.inference) || {};
  const { v, source } = gameVoice(who, emo);
  let speaker = null, fix = 1;
  if (model.genders) speaker = model.genders[gender] ?? 0;
  else if (model.gender !== gender) fix = GENDER_SHIFT[gender];
  const feel = PIPER_FEEL[emo] || PIPER_FEEL.neutral;
  const tempo = (effects ? v.tempo ?? 1 : 1) * (1 + ratePct / 100) * (tune.speed ?? 1);
  const scales = {
    noise: Math.min(NOISE_MAX, (inf.noise_scale ?? 0.667) * (effects ? feel.noise : 1)),
    length: (inf.length_scale ?? 1) / tempo,
    noiseW: Math.min(NOISE_W_MAX, (inf.noise_w ?? 0.8) * (effects ? feel.noiseW : 1)),
  };
  const pitch = (1 + PITCH_SHARE * pitchPct / 100) * fix * (tune.pitch ?? 1);
  const after = effects ? { ...v, tempo: 1, pitch: (v.pitch ?? 1) * pitch } : null;
  return { speaker, scales, after, source, gender, pitch };
}
