// Los ruiditos de los personajes (modificación): bips, barridos de escáner y zumbidos, hechos con ZzFX
// (src/audio/zzfx.js) a 16000 muestras por segundo (de -1 a 1), como sus voces, para que suenen por el mismo canal.
//
// Idea de Ben Burtt (el sonidista de R2-D2 y WALL-E): una máquina con personalidad mezcla la voz con bips de
// sintetizador ("titiritero de sonido"). Acá:
//  - conocido: dos bips iguales (Nabla te reconoce, "registrado");
//  - desconocido: un bip grave y otro agudo que sube, como una pregunta (no figurás en sus registros);
//  - escaneo: el barrido del ojo de Nabla, de grave a agudo;
//  - enfoque: el servo del lente de Nabla al cambiar de blanco;
//  - alegre: tres bips que suben (Tuerca contento, el "bip-bip-bip" de los robots de los dibujitos);
//  - sollozo: un tono que baja y se corta, como un hipo (Tuerca llorando);
//  - idea: la campanita de la lamparita de las historietas (Centinela se acuerda de vos);
//  - error: un bip agudo y otro grave (lo contrario de "conocido").
// Cada sonido es una lista de tramos: parámetros de ZzFX (ver src/audio/zzfx.js) o un número (silencio, en segundos).

import { zzfxSamples } from '../audio/zzfx.js';

export const SFX_RATE = 16000;
const bip = (freq, dur = 0.045, vol = 0.55) => [vol, 0, freq, 0.004, dur, 0.02, 1];
export const SFX = {
  conocido: [bip(1100), 0.035, bip(1100)],
  desconocido: [bip(620, 0.05), 0.03, [0.55, 0, 900, 0.004, 0.07, 0.03, 1, 1, 4]],
  escaneo: [[0.5, 0, 320, 0.01, 0.28, 0.05, 1, 1, 7]],
  enfoque: [[0.45, 0, 240, 0, 0.05, 0.03, 2, 1, -3, 0, 0, 0, 0, 0.3]],
  alegre: [bip(800, 0.03), 0.02, bip(1100, 0.03), 0.02, bip(1500, 0.04)],
  sollozo: [[0.5, 0, 880, 0.02, 0.32, 0.12, 0, 1, -4, 0, 0, 0, 0.11, 0, 0, 0, 0, 1, 0, 0.4]],
  idea: [[0.5, 0, 1568, 0, 0.02, 0.28, 0]],
  error: [bip(1100), 0.03, bip(560, 0.06)],
  // Pico, el loro: el graznido (áspero: sierra con ruido y modulación), el silbido "fiu-fiuu" (sube y baja) y su
  // canto (cinco notas que suben y bajan, como un pájaro), y los picotazos cuando come.
  graznido: [[0.5, 0, 650, 0.01, 0.09, 0.05, 2, 1.5, 6, 0, 0, 0, 0, 0.6, 12, 0.1], 0.03, [0.5, 0, 820, 0.01, 0.07, 0.05, 2, 1.5, 4, 0, 0, 0, 0, 0.6, 12, 0.1]],
  silbido: [[0.45, 0, 900, 0.01, 0.09, 0.03, 0, 1, 11], 0.07, [0.45, 0, 1000, 0.01, 0.2, 0.06, 0, 1, 12, -40]],
  canto: [1047, 1319, 1568, 1319, 1760].flatMap((f, i) => [[0.4, 0, f, 0.005, 0.06, 0.03, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0], ...(i < 4 ? [0.025] : [])]),
  migas: [[0.35, 0, 400, 0, 0.02, 0.02, 4], 0.05, [0.35, 0, 450, 0, 0.02, 0.02, 4], 0.05, [0.35, 0, 380, 0, 0.02, 0.02, 4]],
  // La rabieta de Centinela: el pisotón en el aire (un golpe sordo de ruido grave que baja).
  pisoton: [[0.6, 0, 90, 0, 0.04, 0.16, 4, 1, -5, 0, 0, 0, 0, 0.5]],
  // Las tarjetas de liberar (src/game/freedom.js): el destornillador mientras desarman un robot (una matraca), el robot
  // que se desarma (tres golpes de lata que bajan), la tuerca que le pega a Nabla ("¡tonc!") y el festejo del liberado
  // (tres bips que suben y una campanita).
  destornillador: [[0.3, 0, 1200, 0, 0.015, 0.01, 4], 0.03, [0.3, 0, 1100, 0, 0.015, 0.01, 4], 0.03, [0.3, 0, 1250, 0, 0.015, 0.01, 4]],
  desarme: [[0.5, 0, 300, 0, 0.03, 0.1, 3, 1, -2, 0, 0, 0, 0, 0.8], 0.06, [0.45, 0, 240, 0, 0.03, 0.12, 3, 1, -2, 0, 0, 0, 0, 0.8],
    0.05, [0.4, 0, 180, 0, 0.04, 0.2, 4, 1, -3, 0, 0, 0, 0, 0.6]],
  tuercazo: [[0.55, 0, 520, 0, 0.02, 0.15, 1, 2, 0, 0, 0, 0, 0, 0.3, 30]],
  liberado: [bip(660, 0.05), 0.02, bip(880, 0.05), 0.02, bip(1320, 0.08), 0.03, [0.45, 0, 1760, 0, 0.02, 0.3, 0]],
  // Chaveta sale de su escondite: "¡boing!".
  boing: [[0.5, 0, 180, 0, 0.08, 0.02, 1, 1, 14], [0.5, 0, 640, 0, 0.08, 0.04, 1, 1, -14]],
  // Su risa malvada de diablito: "je-je-je-je", cuatro golpes nasales (sierra) que bajan de tono, con temblor.
  risa_malvada: [700, 640, 590, 540].flatMap((f, i) => [[0.5, 0, f, 0.005, 0.05, 0.03, 2, 1.2, -6, 0, 0, 0, 0, 0.1, 0, 0, 0, 1, 0, 0], ...(i < 3 ? [0.04] : [])]),
  // El canto del loro, mejorado (los pájaros no cantan notas fijas: glisan, trinan y repiten frases):
  //  - trino: dos notas muy rápidas que se alternan (como el trino de un canario);
  //  - piropo: el silbido de dos tonos que sube y baja, y un gorjeo;
  //  - melodia: una frase silbada con portamento (cada nota llega deslizándose) y un final que sube.
  trino: [[0.4, 0, 1900, 0.01, 0.42, 0.06, 0, 1, 0, 0, 420, 0.025, 0.05], 0.05, [0.4, 0, 1500, 0.005, 0.06, 0.04, 0, 1, 18]],
  piropo: [[0.45, 0, 1100, 0.01, 0.12, 0.03, 0, 1, 14], 0.05, [0.45, 0, 1300, 0.01, 0.2, 0.06, 0, 1, 16, -60],
    0.06, [0.35, 0, 2200, 0.005, 0.05, 0.03, 0, 1, -20], [0.35, 0, 2400, 0.005, 0.05, 0.03, 0, 1, -20]],
  melodia: [[1319, 0.12], [1319, 0.08], [1568, 0.12], [1760, 0.12], [1568, 0.12], [1319, 0.18], [1175, 0.12], [1319, 0.28]]
    .flatMap(([f, d], i) => [[0.4, 0, f * 0.94, 0.01, d, 0.03, 0, 1, 3], ...(i < 7 ? [0.02] : [])]),
  // La galletita: un mordisco crocante.
  mordisco: [[0.4, 0, 300, 0, 0.03, 0.03, 4, 1, 0, 0, 0, 0, 0, 0.8], 0.03, [0.3, 0, 260, 0, 0.03, 0.04, 4]],
  // Teletransporte (Centinela llega a buscar al intruso): un zumbido que sube y titila, y un destello al final.
  teletransporte: [[0.45, 0, 280, 0.08, 0.7, 0.2, 0, 1, 5, 0, 0, 0, 0.06, 0, 0, 0, 0, 1, 0, 0.7], [0.4, 0, 1800, 0, 0.02, 0.25, 0, 1, -8]],
  // El baño del loro: el chapoteo (ruido que baja, en tres salpicones) y la sacudida de las plumas (un aleteo de ruido
  // que se repite muy rápido).
  chapoteo: [[0.45, 0, 900, 0, 0.04, 0.08, 4, 1, -20], 0.05, [0.35, 0, 700, 0, 0.03, 0.06, 4, 1, -15], 0.04, [0.3, 0, 1100, 0, 0.02, 0.05, 4]],
  sacudida: [[0.35, 0, 320, 0, 0.28, 0.06, 4, 1, 0, 0, 0, 0, 0.035, 0, 0, 0, 0, 1, 0, 0.5]],
  // Chaveta llama a Centinela desde una terminal: el tecleo (clics secos) y el timbre de la llamada (dos tonos que se
  // alternan, dos veces, como un teléfono).
  tecleo: [0, 1, 2, 3, 4].flatMap(i => [[0.3, 0, 2400 - i * 150, 0, 0.008, 0.01, 4], 0.05]),
  llamada: [0, 1].flatMap(i => [[0.4, 0, 880, 0.01, 0.32, 0.03, 0, 1, 0, 0, 120, 0.04, 0.08], ...(i ? [] : [0.18])]),
  // Las llaves y la puerta (src/game/keys.js): la llave que aparece (dos campanitas de metal), la cerradura que se abre
  // ("clic-clac" y una campanita), la puerta cerrada (un zumbido grave, "bzzt") y la puerta que se abre (un rumor que
  // sube y dos campanadas).
  llave: [[0.4, 0, 2093, 0, 0.02, 0.22, 0], 0.04, [0.4, 0, 2637, 0, 0.02, 0.3, 0]],
  cerradura: [[0.5, 0, 1800, 0, 0.005, 0.02, 4], 0.05, [0.5, 0, 900, 0, 0.01, 0.05, 4, 1, -5], 0.03, [0.35, 0, 1568, 0, 0.02, 0.25, 0]],
  cerrada: [[0.5, 0, 110, 0, 0.28, 0.05, 2, 1, 0, 0, 0, 0, 0, 0.3]],
  puerta: [[0.5, 0, 70, 0.1, 0.9, 0.3, 3, 1, 1.5, 0, 0, 0, 0, 0.4], [0.4, 0, 1047, 0, 0.05, 0.5, 0], 0.05, [0.4, 0, 1568, 0, 0.05, 0.6, 0]],
};

// Arma todos los sonidos (random: el azar de la partida, para que salgan siempre iguales con la misma semilla), a
// rate muestras por segundo (las de las voces).
export function makeSfx(random = Math.random, rate = SFX_RATE) {
  const out = {};
  for (const [name, parts] of Object.entries(SFX)) {
    const chunks = parts.map(p => (typeof p === 'number' ? new Float32Array(Math.round(p * rate))
      : zzfxSamples(p, { sampleRate: rate, random })));
    const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) { all.set(c, at); at += c.length; }
    for (let i = 0; i < all.length; i++) all[i] = Math.max(-0.95, Math.min(0.95, all[i]));
    out[name] = all;
  }
  return out;
}

// Pega un sonido antes de una frase (con un silencio corto en el medio).
export function prefixSfx(sfx, samples, gap = 0.05, rate = SFX_RATE) {
  const silence = Math.round(gap * rate);
  const out = new Float32Array(sfx.length + silence + samples.length);
  out.set(sfx, 0);
  out.set(samples, sfx.length + silence);
  return out;
}
