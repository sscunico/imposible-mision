// Ánimo del androide de la banda azul (modificación; ver src/game/android.js).
//
// Tres pesos entre 0 y 1 que miden cómo está: ira, miedo y alegría. Cada cosa que hace el jugador los mueve (tabla
// EFFECTS) y con el tiempo vuelven solos a su nivel normal (BASE). El que pesa más decide el humor:
//  - si el jugador va ganando (piezas, tarjetas, pisos nuevos, robots esquivados o saltados) se enoja;
//  - cerca de la salida se enoja, y muy cerca se asusta;
//  - si el jugador se muere se ríe un rato, y si le va mal (muertes, caídas, muebles vacíos) se pone contento.
// El humor cambia lo que dice, cómo se mueve, qué hace con los brazos y cómo suena su voz (VOICE: tono, velocidad,
// ritmo, pausas, grito, susurro, vibrato, temblor, tartamudeo).
// Rencor: si lo duermen con la siesta de una terminal, al despertarse queda enojado un rato (más largo y furioso cuantas
// más siestas le dieron; grudge).

export const BASE = { ira: 0.1, miedo: 0, alegria: 0.15 };
export const DECAY = 0.0008;          // por cuadro: la diferencia con el nivel normal baja a la mitad en ~17 s
export const LAUGH_FRAMES = 220;      // cuánto dura la risa después de una muerte
// Cuánto dura el enojo después de una siesta: 25 segundos la primera vez y 10 más por cada siesta (hasta 65).
export const grudgeFrames = naps => 50 * Math.min(65, 25 + 10 * Math.max(0, naps - 1));

// Cuánto mueve cada cosa cada peso.
export const EFFECTS = {
  piece: { ira: 0.2, alegria: -0.15 },        // encontró una pieza
  racha: { ira: 0.12 },                        // dos piezas seguidas
  code: { ira: 0.06 },                         // encontró una siesta o un reinicio
  card: { ira: 0.3, alegria: -0.1 },           // armó una tarjeta
  nothing: { alegria: 0.05 },                  // mueble vacío
  death: { alegria: 0.45, ira: -0.2, miedo: -0.25 },
  giveUp: { alegria: 0.35, ira: -0.1 },
  fall: { alegria: 0.12 },                     // se cayó (sin morir)
  dodge: { ira: 0.08 },                        // esquivó un robot
  jumpRobot: { ira: 0.1 },                     // saltó por encima de un robot
  newFloor: { ira: 0.08, miedo: 0.03 },        // llegó a un piso más alto que nunca
  exitOpen: { ira: 0.35, miedo: 0.25 },
  idle: { alegria: 0.03 },                     // se quedó quieto
  rush: { miedo: 0.15 },                       // se le vino encima
  survive: { ira: 0.05 },                      // mucho tiempo sin morir
  snoozed: { ira: 0.35, alegria: -0.15 },      // lo durmieron con la siesta de una terminal (y se cayó)
  glitched: { ira: 0.7, alegria: -0.4 },       // Nabla le cambió el programa (y dijo cosas amables)
  soplo: { ira: 0.3, alegria: 0.05 },          // el loro o Chaveta le avisan dónde está el intruso
  falta: { ira: 0.25 },                        // descubre que falta algo en un mueble
  ruido: { ira: 0.15 },                        // los de abajo charlan demasiado (los calla a gritos)
  coqueteo: { alegria: 0.3, ira: -0.2 },       // Clavija le coquetea (y lo convence)
  // Las llaves de colores (src/game/keys.js) y la charla con el agente (src/game/talk.js).
  llave: { ira: 0.3, miedo: 0.1 },             // el agente encontró una llave de la puerta
  cerradura: { ira: 0.2, miedo: 0.25 },        // metió una llave en la puerta
  halago: { alegria: 0.3, ira: -0.15 },        // el agente lo elogia
  provoca: { ira: 0.3 },                       // el agente lo provoca o se burla
  amenaza: { miedo: 0.35 },                    // el agente lo amenaza
  rendicion: { alegria: 0.35 },                // el agente le dice que se rinde
};

export const MOODS = ['neutral', 'contento', 'risa', 'enojado', 'furioso', 'asustado'];

const clamp = v => Math.max(0, Math.min(1, v));

export function createMood() {
  return { ...BASE, laughUntil: -1, grudgeUntil: -1, grudgeFury: false };
}

// Se despertó de una siesta (la número `naps`): enojado un rato; furioso desde la tercera.
export function holdGrudge(mood, naps, frame = 0) {
  mood.grudgeUntil = frame + grudgeFrames(naps);
  mood.grudgeFury = naps >= 3;
  return mood;
}

export function feel(mood, what, frame = 0) {
  const e = EFFECTS[what];
  if (!e) throw new Error(`ánimo: no sé qué es "${what}"`);
  for (const [k, v] of Object.entries(e)) mood[k] = clamp(mood[k] + v);
  if (what === 'death' || what === 'giveUp') mood.laughUntil = frame + LAUGH_FRAMES;
  return mood;
}

// Vuelve de a poco a su nivel normal.
export function settle(mood, frames = 1) {
  const k = 1 - Math.pow(1 - DECAY, frames);
  for (const name of Object.keys(BASE)) mood[name] += (BASE[name] - mood[name]) * k;
  return mood;
}

// La salida: cerca (pocos pisos con la puerta abierta, o casi todas las tarjetas) lo enoja; muy cerca lo asusta.
export function exitPressure(mood, { exitOpen, floorsLeft, progress }) {
  let level = 'lejos';
  if (exitOpen && floorsLeft !== null && floorsLeft <= 1) {
    mood.miedo = Math.max(mood.miedo, 0.85);
    level = 'muy_cerca';
  } else if ((exitOpen && floorsLeft !== null && floorsLeft <= 4) || progress >= 0.8) {
    mood.ira = Math.max(mood.ira, 0.65);
    level = 'cerca';
  }
  return level;
}

export function dominant(mood, frame = 0) {
  if (frame < mood.laughUntil) return 'risa';
  if (frame < (mood.grudgeUntil ?? -1)) return mood.grudgeFury || mood.ira >= 0.8 ? 'furioso' : 'enojado';
  const { ira, miedo, alegria } = mood;
  if (miedo >= 0.6 && miedo >= ira) return 'asustado';
  if (ira >= 0.8) return 'furioso';
  if (ira >= 0.5 && ira >= alegria) return 'enojado';
  if (alegria >= 0.5) return 'contento';
  return 'neutral';
}

// Cómo suena cada humor (el tono y el tiempo cambian por separado, ver shiftVoice):
//  - pitch: tono (1,2 = 20 % más agudo); tempo: velocidad (1,1 = 10 % más rápido); gain: volumen (más alto recorta y
//    suena áspero);
//  - vibrato [Hz, profundidad]: el tono ondula; contour: el tono sube (positivo) o baja (negativo) a lo largo de la frase;
//  - tremolo [Hz, profundidad]: el volumen tiembla; roughness: zumbido grave de 30 Hz;
//  - stutter [veces, probabilidad]: tartamudea al empezar ("n-no te acerques"); glitch: probabilidad de que se le trabe
//    un pedacito, como una máquina rota;
//  - pauses: multiplica los silencios entre palabras (0,5 apura todo junto; 1,8 hace pausas largas); beat: pausa extra
//    (segundos) antes de la última palabra, como quien remata una amenaza;
//  - rhythm: 'bounce' (sílabas cortas y largas alternadas, saltarín), 'accel' (arranca y se va acelerando), 'stomp'
//    (cada palabra separada y marcada, golpeada), 'drag' (se arrastra y se apaga al final);
//  - emphasis: marca fuerte el comienzo de cada palabra; shout: grito (0-1: más fuerte, saturado y brillante);
//  - whisper: susurro (0-1: la voz pasa a soplido, ruido con la forma de las palabras, y baja el volumen);
//  - laugh: risa entrecortada (0-1: el volumen y el tono saltan 6 veces por segundo, "ja-ja");
//  - ring [Hz, profundidad]: modulación en anillo (voz de máquina);
//  - metal: el eco cortito de las máquinas (0-1; lo pone voiceFor según quién habla, ver METAL).
// Con las voces claras (16 kHz) los efectos se oyen mucho más que con las de 4 bits a 8 kHz: el susurro, la aspereza y
// la modulación de Nabla van más suaves que antes, para que se siga entendiendo lo que dicen.
export const VOICE = {
  neutral: { pitch: 1, tempo: 1, gain: 1 },
  contento: { pitch: 1.1, tempo: 1.06, gain: 1, vibrato: [5, 0.035], contour: 0.07, rhythm: 'bounce', pauses: 0.85 },
  risa: { pitch: 1.18, tempo: 1.1, gain: 1.05, vibrato: [7, 0.04], laugh: 0.8, pauses: 0.7 },
  enojado: { pitch: 0.88, tempo: 0.9, gain: 1.15, contour: -0.07, rhythm: 'stomp', pauses: 1.6, beat: 0.2, emphasis: 0.5,
    shout: 0.3 },
  furioso: { pitch: 0.84, tempo: 1.04, gain: 1.35, roughness: 0.12, glitch: 0.45, shout: 1, emphasis: 0.6, pauses: 0.6 },
  asustado: { pitch: 1.22, tempo: 1.14, gain: 1, tremolo: [7, 0.35], contour: 0.08, stutter: [1, 0.6], rhythm: 'accel',
    pauses: 0.5 },
};

// Formas de decir que no dependen sólo del humor (se suman a la voz del humor; ver voiceFor).
export const STYLES = {
  susurro: { whisper: 0.75, gain: 0.85, tempo: 0.94, pauses: 1.3, shout: 0, emphasis: 0 },
  amenaza: { whisper: 0.55, pitch: 0.86, tempo: 0.84, pauses: 1.9, beat: 0.35, rhythm: 'stomp', gain: 0.95, shout: 0 },
  grito: { shout: 1, pitch: 0.92, tempo: 1.06, pauses: 0.55, emphasis: 0.7, gain: 1.35, rhythm: null },
  dormido: { rhythm: 'drag', pitch: 0.9, contour: -0.14, tempo: 0.86, pauses: 1.4, shout: 0, emphasis: 0 },
  // Burla: saltarín, con una risita y una pausa antes de rematar.
  burla: { pitch: 1.06, rhythm: 'bounce', laugh: 0.3, pauses: 1.3, beat: 0.25, shout: 0, whisper: 0 },
  // Ruego: apurado, más agudo, con la voz temblando y trabándose (para que no lo duerman otra vez).
  ruego: { pitch: 1.12, tempo: 1.1, rhythm: 'accel', tremolo: [6, 0.25], stutter: [1, 0.5], pauses: 0.7, shout: 0, whisper: 0 },
  // Tierno: suave, lento, un poco soplado, que se apaga al final.
  tierno: { pitch: 1.08, tempo: 0.9, rhythm: 'drag', vibrato: [5, 0.04], pauses: 1.5, whisper: 0.3, shout: 0, emphasis: 0 },
  // Antojo: saboreándolo, más agudo y estirado, con un temblorcito de gusto ("¡Qué ricoooo!").
  antojo: { pitch: 1.12, tempo: 0.86, rhythm: 'drag', vibrato: [6, 0.07], pauses: 1.2, whisper: 0.1, shout: 0, emphasis: 0.35 },
};
// Qué frases se dicen de qué forma: siempre, o [forma, probabilidad].
export const CATEGORY_STYLE = {
  rencor: 'amenaza', recuerda_siesta: 'amenaza', terminal_amenaza: 'amenaza', otra_siesta: 'grito',
  'd-siesta': ['grito', 0.35], despierta: ['grito', 0.4], vigilar: ['susurro', 0.4], quieto: ['susurro', 0.35],
  muy_cerca_salida: ['susurro', 0.5], 'd-asustado': ['susurro', 0.4],
  trampa_robots: 'burla', trampa_tiempo: 'burla', trampa_claves: 'burla', trampa_puerta: 'burla', trampa_varias: 'burla',
  trampa_caida: 'burla',
  // Cerca de la terminal: si ya lo durmieron, ruega; si no, avisa medio amenazante. Al irse, amenaza; a los robots,
  // les grita las órdenes; los muebles, a veces con burla.
  terminal_miedo: 'ruego', terminal_cerca: ['amenaza', 0.4], no_saldras: ['amenaza', 0.5], perdon: 'tierno',
  // Las combinaciones de teclas (src/game/android.js): el perdón, tierno; el "¡Qué ricoooo!", con antojo. De todos.
  codigo_perdon: 'tierno', codigo_rico: 'antojo',
  ...Object.fromEntries(['tuerca', 'nabla', 'pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']
    .flatMap(w => [[w + '_codigo_perdon', 'tierno'], [w + '_codigo_rico', 'antojo']])),
  // Tuerca: las pistas, en voz baja (a veces); con miedo, rogando. Centinela: los reportes a Elvin, formales.
  tuerca_pista: ['susurro', 0.5], pista: ['susurro', 0.6], pista_oculta: 'susurro', tuerca_miedo: 'ruego', tuerca_susto: 'ruego',
  // El "aparte" del teatro: lo que Tuerca le dice al agente sin que lo oiga el jefe, en voz baja.
  aparte: 'susurro',
  ordena_disparar: 'grito', ordena_atrapar: 'grito',
  // Los calla a gritos (src/game/cast.js); Clavija, sus apartes en voz baja.
  ...Object.fromEntries(['', '_todos', '_tuerca', '_pico', '_chaveta', '_bulon', '_clavija', '_remache', '_tornillo', '_perno']
    .map(k => ['centinela_calla' + k, 'grito'])),
  clavija_aparte: 'susurro', clavija_aprovecha: ['susurro', 0.6],
  // Clavija lo convence: nervioso, tartamudea; se ríe del que llora; reta a Bulón.
  centinela_clavija: 'ruego', centinela_tuerca_llora: 'burla', centinela_reta_bulon: ['grito', 0.5],
  ...Object.fromEntries(['cama', 'comoda', 'golosinas', 'escritorio', 'chimenea', 'sillon', 'banera', 'lavatorio', 'inodoro',
    'velador', 'sofa', 'archivero', 'tele', 'biblioteca', 'compu', 'heladera', 'mesita', 'aparato', 'otro']
    .map(k => ['mueble_' + k, ['burla', 0.5]])),
  // La charla con el agente (src/game/talk.js): lo que dicen mirando de reojo al jefe, en voz baja; los que se asustan,
  // rogando; las provocaciones y los "nunca", con amenaza; los chistes, con burla.
  ...Object.fromEntries(['pico', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno']
    .map(w => [w + '_t_vigilado', 'susurro'])),
  tuerca_t_jefe_shh: 'susurro', tuerca_t_como_miedo: ['ruego', 0.6], tuerca_t_gracias: ['tierno', 0.4],
  pico_t_shh_duda: ['susurro', 0.6], pico_t_shh_amigo: 'susurro', pico_promesa: 'susurro', chaveta_promesa: 'susurro',
  chaveta_t_susto: 'ruego', perno_t_miedo: ['ruego', 0.5], perno_qr_intruso_si: 'ruego',
  centinela_t_provoca: ['amenaza', 0.5], centinela_qr_rendis_nunca: 'amenaza', nabla_qr_cuenta_mal: 'amenaza',
  remache_t_pelea: ['grito', 0.5], clavija_t_linda: ['tierno', 0.5], tornillo_t_chiste: 'burla', tornillo_t_risa: 'burla',
  // Las llaves y la puerta: Centinela, cuando se le escapa dónde está la puerta, lo dice en voz baja (a veces); al verla
  // abierta, grita.
  ...Object.fromEntries(['arriba_izq', 'arriba_der', 'arriba_aca', 'abajo_izq', 'abajo_der', 'abajo_aca', 'piso_izq', 'piso_der']
    .map(k => ['centinela_dir_puerta_' + k, ['susurro', 0.5]])),
  tuerca_puerta_aca: ['susurro', 0.4], centinela_puerta_abierta: 'grito', centinela_puerta_cerradura: ['grito', 0.5],
};

// Cómo suena cada personaje además de Centinela (cast.js). Cada uno tiene su voz de Windows (Tuerca con Sabina, Nabla
// con Raul muy grave) y acá su forma de hablar:
//  - Tuerca: chiquito y nervioso: más agudo y apurado, la voz le tiembla y a veces se traba;
//  - Nabla: grave, lento y metálico (modulación en anillo: el volumen se multiplica por una onda de 62 Hz), con la
//    bronca contenida de alguien que no levanta la voz (un poco saturado) y pausas largas.
//  - Pico, el loro: agudísimo y apurado, con un vibrato rápido de pájaro y la voz un poco áspera (de loro);
//  - Chaveta: histriónico, con subidas y bajadas exageradas (el contorno) y cada palabra marcada, como quien actúa.
// La barra de Bulón (src/game/barra.js), cada uno con su forma de ser:
//  - Bulón, el que manda: despacio, con pausas largas y las palabras marcadas (el estatus alto no se apura);
//  - Clavija (con la voz de mujer, Sabina): sobradora, con la entonación que sube y baja (el tono irónico);
//  - Remache, el pesado: fuerte, áspero y a los golpes (cada palabra un pisotón);
//  - Tornillo, el payaso: saltarín, con una risita adentro;
//  - Perno, el tímido: bajito, con la voz temblando y trabándose.
export const SPEAKERS = {
  tuerca: { pitch: 1.1, tempo: 1.06, gain: 1, tremolo: [9, 0.18], stutter: [1, 0.3], pauses: 0.8 },
  nabla: { pitch: 0.92, tempo: 0.94, gain: 1.15, ring: [62, 0.45], shout: 0.45, emphasis: 0.4, pauses: 1.4 },
  pico: { pitch: 1.18, tempo: 1.08, gain: 1.1, vibrato: [11, 0.07], roughness: 0.15, shout: 0.35, pauses: 0.7 },
  chaveta: { pitch: 1.06, tempo: 1.06, gain: 1.05, contour: 0.14, vibrato: [5, 0.04], emphasis: 0.5, rhythm: 'bounce', pauses: 1.1 },
  bulon: { pitch: 0.98, tempo: 0.94, gain: 1.05, emphasis: 0.55, contour: 0.08, pauses: 1.45 },
  clavija: { pitch: 1.03, tempo: 1.04, gain: 1, contour: 0.2, vibrato: [5, 0.03], pauses: 1.05 },
  remache: { pitch: 1, tempo: 1.1, gain: 1.2, roughness: 0.15, shout: 0.4, emphasis: 0.6, rhythm: 'stomp', pauses: 0.7 },
  tornillo: { pitch: 1.08, tempo: 1.08, gain: 1.05, vibrato: [7, 0.06], laugh: 0.18, rhythm: 'bounce', pauses: 0.8 },
  perno: { pitch: 1.04, tempo: 0.96, gain: 0.85, tremolo: [8, 0.22], stutter: [1, 0.45], pauses: 1.2 },
};
// Tuerca y Nabla también cambian la voz con lo que sienten (Murray y Arnott, 1993, "Toward the simulation of emotion in
// synthetic speech": el miedo la sube y la apura, entrecortada; la tristeza la baja, más lenta y apagada al final; la
// alegría la sube, con más subidas y bajadas; el enojo marca las palabras y la endurece). Nabla, que no levanta la voz,
// enojado sólo la hace más metálica (la modulación en anillo más grave y profunda, como los Daleks de la BBC, 1963) y
// más pausada.
export const SPEAKER_MOODS = {
  tuerca: {
    miedo: { pitch: 1.2, tempo: 1.12, tremolo: [10, 0.3], stutter: [1, 0.65], rhythm: 'accel', pauses: 0.6 },
    llora: { pitch: 1.03, tempo: 0.86, tremolo: [6, 0.45], rhythm: 'drag', contour: -0.1, pauses: 1.35 },
    contento: { pitch: 1.17, tempo: 1.08, vibrato: [6, 0.05], contour: 0.08, rhythm: 'bounce', pauses: 0.85 },
    enojado: { pitch: 1.03, tempo: 1.0, emphasis: 0.45, rhythm: 'stomp', shout: 0.25, pauses: 1.2 },
    nervioso: { pitch: 1.16, tempo: 1.1, stutter: [1, 0.75], tremolo: [9, 0.25] },
    triste: { pitch: 1.04, tempo: 0.88, tremolo: [6, 0.3], rhythm: 'drag', contour: -0.1, pauses: 1.3 },
    // La historia de amor (src/game/amor.js). Tímido: bajito, casi soplado, trabándose y con pausas largas (el que no se
    // anima: le cuesta decir lo que siente); enamorado: más lento y cantado, como en las nubes; con el corazón roto,
    // apagado y arrastrando; celoso, marcando las palabras; valiente, la voz firme: sin temblor y sin trabarse.
    timido: { pitch: 1.12, tempo: 0.94, gain: 0.82, whisper: 0.18, stutter: [1, 0.7], tremolo: [8, 0.2], contour: -0.04, pauses: 1.45 },
    enamorado: { pitch: 1.14, tempo: 0.92, whisper: 0.1, vibrato: [5, 0.06], contour: 0.18, rhythm: 'drag', pauses: 1.25 },
    desamor: { pitch: 1.0, tempo: 0.84, gain: 0.85, tremolo: [6, 0.4], rhythm: 'drag', contour: -0.14, pauses: 1.5 },
    celoso: { pitch: 1.06, tempo: 1.02, emphasis: 0.4, roughness: 0.08, contour: -0.05, pauses: 1.1 },
    valiente: { pitch: 0.98, tempo: 0.96, gain: 1.15, emphasis: 0.6, shout: 0.3, stutter: [1, 0], tremolo: [9, 0], rhythm: 'stomp', pauses: 1.1 },
  },
  nabla: {
    enojado: { pitch: 0.86, tempo: 0.88, ring: [44, 0.55], shout: 0.7, emphasis: 0.6, pauses: 1.7, beat: 0.25 },
  },
  pico: {
    enojado: { pitch: 1.1, shout: 0.8, roughness: 0.25, tempo: 1.12 },
    miedo: { pitch: 1.3, tempo: 1.2, tremolo: [12, 0.35], stutter: [1, 0.5] },
    triste: { pitch: 1.05, tempo: 0.85, rhythm: 'drag', contour: -0.12 },
    contento: { pitch: 1.25, vibrato: [9, 0.1], rhythm: 'bounce' },
  },
  chaveta: {
    drama: { pitch: 1.12, tempo: 0.92, tremolo: [6, 0.4], rhythm: 'drag', contour: -0.18, pauses: 1.4 },
    contento: { pitch: 1.14, tempo: 1.12, laugh: 0.35, rhythm: 'bounce' },
    miedo: { pitch: 1.25, tempo: 1.2, tremolo: [10, 0.3], stutter: [1, 0.6], rhythm: 'accel' },
    secreto: { whisper: 0.5, gain: 0.9, tempo: 0.95, pauses: 1.3 },
    // la risa malvada: más grave y lenta, marcando las sílabas, con el temblor de la risa
    malvado: { pitch: 0.92, tempo: 0.9, laugh: 0.45, contour: 0.22, emphasis: 0.8, rhythm: 'bounce', pauses: 1.2 },
    // la envidia (src/game/amor.js): de telenovela, arrastrando y con la voz temblando
    celoso: { pitch: 1.08, tempo: 0.96, contour: 0.24, emphasis: 0.7, tremolo: [6, 0.2], rhythm: 'drag', pauses: 1.3 },
  },
  bulon: {
    enojado: { pitch: 0.94, tempo: 0.9, emphasis: 0.8, rhythm: 'stomp', shout: 0.3, pauses: 1.5 },
    triste: { pitch: 0.95, tempo: 0.84, rhythm: 'drag', contour: -0.12, pauses: 1.6 },
    miedo: { pitch: 1.1, tempo: 1.12, tremolo: [9, 0.25], stutter: [1, 0.4] },
    malvado: { pitch: 0.92, tempo: 0.88, laugh: 0.4, contour: 0.2, emphasis: 0.7, pauses: 1.3 },
    secreto: { whisper: 0.5, gain: 0.9, tempo: 0.92, pauses: 1.4 },
    nervioso: { pitch: 1.04, stutter: [1, 0.5], tremolo: [8, 0.2] },
  },
  clavija: {
    enojado: { pitch: 1.0, tempo: 1.08, emphasis: 0.6, shout: 0.35, rhythm: 'stomp' },
    triste: { pitch: 0.98, tempo: 0.88, rhythm: 'drag', contour: -0.1 },
    miedo: { pitch: 1.14, tempo: 1.14, tremolo: [10, 0.25], stutter: [1, 0.4] },
    contento: { pitch: 1.08, tempo: 1.06, laugh: 0.25, rhythm: 'bounce' },
    malvado: { pitch: 0.98, tempo: 0.94, laugh: 0.35, contour: 0.25, pauses: 1.2 },
    secreto: { whisper: 0.55, gain: 0.9, tempo: 0.95, pauses: 1.3 },
    // coqueta: más suave y lenta, un poco soplada, con la voz que sube y baja (el tono meloso)
    coqueta: { pitch: 1.07, tempo: 0.9, whisper: 0.22, vibrato: [5, 0.05], contour: 0.26, rhythm: 'drag', pauses: 1.35 },
    // (src/game/amor.js) enamorada, meloso pero sin la ironía; tímida (la primera vez que baja la mirada), bajito y
    // trabándose un poco; celosa, filosa y sobradora
    enamorado: { pitch: 1.06, tempo: 0.9, whisper: 0.15, vibrato: [5, 0.05], contour: 0.2, rhythm: 'drag', pauses: 1.3 },
    timido: { pitch: 1.05, tempo: 0.92, gain: 0.85, whisper: 0.2, stutter: [1, 0.35], contour: 0.05, pauses: 1.4 },
    celoso: { pitch: 1.0, tempo: 1.1, emphasis: 0.7, contour: 0.3, shout: 0.25 },
  },
  remache: {
    enojado: { pitch: 0.96, tempo: 1.14, gain: 1.3, shout: 0.8, roughness: 0.25, emphasis: 0.8 },
    triste: { pitch: 0.96, tempo: 0.9, rhythm: 'drag', contour: -0.1, shout: 0, roughness: 0.08 },
    miedo: { pitch: 1.1, tempo: 1.16, tremolo: [10, 0.25], shout: 0 },
    malvado: { pitch: 0.94, laugh: 0.45, shout: 0.3 },
    nervioso: { pitch: 1.06, shout: 0, roughness: 0.06, stutter: [1, 0.55], gain: 1 },
    // (src/game/amor.js) celoso de Tuerca, más áspero y a los gritos; con el corazón roto, sin gritar y arrastrando
    celoso: { pitch: 0.94, tempo: 1.06, gain: 1.25, shout: 0.6, roughness: 0.3, emphasis: 0.7, rhythm: 'stomp' },
    desamor: { pitch: 0.95, tempo: 0.86, gain: 0.95, shout: 0, roughness: 0.06, rhythm: 'drag', contour: -0.12, pauses: 1.4 },
  },
  tornillo: {
    contento: { pitch: 1.16, tempo: 1.12, laugh: 0.4, rhythm: 'bounce' },
    malvado: { pitch: 1.1, laugh: 0.6, rhythm: 'bounce' },
    miedo: { pitch: 1.2, tempo: 1.18, tremolo: [11, 0.3], stutter: [1, 0.5] },
    triste: { pitch: 1.0, tempo: 0.88, rhythm: 'drag', contour: -0.12, laugh: 0 },
    enojado: { pitch: 1.02, emphasis: 0.5, shout: 0.3, laugh: 0 },
    nervioso: { pitch: 1.14, laugh: 0.35, stutter: [1, 0.3] },
  },
  perno: {
    miedo: { pitch: 1.14, tempo: 1.12, tremolo: [11, 0.4], stutter: [1, 0.75], rhythm: 'accel' },
    triste: { pitch: 0.98, tempo: 0.86, tremolo: [6, 0.3], rhythm: 'drag', contour: -0.12 },
    contento: { pitch: 1.1, laugh: 0.2, stutter: [1, 0.3] },
    malvado: { pitch: 1.0, laugh: 0.3, stutter: [1, 0.35] },
    nervioso: { pitch: 1.1, stutter: [1, 0.85], tremolo: [9, 0.3] },
  },
};

// El timbre de máquina: un eco de 2,5 ms (un filtro peine, como hablar adentro de un tubo de metal) en los que son
// máquinas: Centinela, Nabla, Tuerca y Pico, el loro robótico. Antes iba grabado en todas las voces, más fuerte (y con
// un zumbido de 55 Hz); ahora es suave y los diablitos hablan con su voz.
export const METAL = { centinela: 0.3, nabla: 0.25, tuerca: 0.15, pico: 0.1 };

// La voz de una frase: la del humor (Centinela) o la del personaje (con lo que siente: feel), con la forma de su
// categoría y su timbre (METAL).
export function voiceFor(moodName, cat, rand = Math.random, who = 'centinela', feel = null) {
  const own = SPEAKERS[who] && feel && SPEAKER_MOODS[who] && SPEAKER_MOODS[who][feel];
  const v = { ...(SPEAKERS[who] || VOICE[moodName] || VOICE.neutral), ...(own || {}) };
  if (METAL[who]) v.metal = METAL[who];
  const rule = CATEGORY_STYLE[cat];
  let style = Array.isArray(rule) ? (rand() < rule[1] ? rule[0] : null) : rule;
  // Enojado no se le baja la voz (el enojo la sube, Murray y Arnott): las frases que a veces van en voz baja o tiernas
  // salen con la voz del enojo; las que siempre tienen su forma (una amenaza) la mantienen.
  if (Array.isArray(rule) && ['susurro', 'tierno'].includes(style) && (moodName === 'enojado' || moodName === 'furioso') && !SPEAKERS[who]) style = null;
  if (!style) return v;
  const s = STYLES[style];
  // El tono y la velocidad de la forma se combinan con los del humor; lo demás lo reemplaza.
  return { ...v, ...s, pitch: (v.pitch ?? 1) * (s.pitch ?? 1), tempo: (v.tempo ?? 1) * (s.tempo ?? 1), style };
}

// Estira o encoge el tiempo sin cambiar el tono (WSOLA): ventanas de 30 ms que se superponen a la mitad; cada ventana
// se corre hasta 6 ms para empalmar con la anterior donde más se parecen (así no se oyen cortes). Para que no trabe el
// juego al empezar una frase, el empalme se busca en dos pasos: primero de a medio milisegundo (comparando una muestra
// de cada medio milisegundo) y después, alrededor del mejor, de a una (comparando una de cada cuatro a 16 kHz, una de
// cada dos a 8 kHz): unas 12 veces menos cuentas que probar todos (a 16 kHz).
const WINDOWS = new Map();
export function stretch(x, factor, rate) {
  const N = 2 * Math.round(0.015 * rate), hs = N / 2, ha = hs / factor, tol = Math.round(0.006 * rate);
  const step = Math.max(4, Math.round(rate / 2000)), fine = step >> 1;
  const outLen = Math.round(x.length * factor);
  const pad = N + tol + hs;
  const xp = new Float32Array(x.length + 2 * pad);
  xp.set(x, pad);
  const y = new Float32Array(outLen + N);
  let win = WINDOWS.get(N);
  if (!win) { win = Float32Array.from({ length: N }, (_, n) => 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N)); WINDOWS.set(N, win); }
  const corr = (s0, nat, stride) => {
    let c = 0;
    for (let n = 0, q = pad + s0; n < N; n += stride) c += xp[q + n] * xp[nat + n];
    return c;
  };
  const lo = -hs, hi = x.length + hs;
  let src = 0;
  for (let k = 0; k * hs < outLen; k++) {
    const o = k * hs, base = pad + src;
    for (let n = 0; n < N; n++) y[o + n] += xp[base + n] * win[n];
    const nat = pad + src + hs, nom = Math.round((k + 1) * ha);
    let best = nom, bestC = -Infinity;
    for (let d = -tol; d <= tol; d += step) {
      const s0 = nom + d;
      if (s0 < lo || s0 > hi) continue;
      const c = corr(s0, nat, step);
      if (c > bestC) { bestC = c; best = s0; }
    }
    const coarse = best;
    bestC = -Infinity;
    for (let d = 1 - step; d < step; d++) {
      const s0 = coarse + d;
      if (s0 < lo || s0 > hi || Math.abs(s0 - nom) > tol) continue;
      const c = corr(s0, nat, fine);
      if (c > bestC) { bestC = c; best = s0; }
    }
    src = best;
  }
  return y.subarray(0, outLen);
}

// Una tabla de senos de 4096 pasos: sinCycles(c) es el seno de c vueltas (c >= 0). Para los temblores, vibratos y
// modulaciones de la voz alcanza y es mucho más rápida que Math.sin en cada muestra (no traba el juego al hablar).
const SIN = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(2 * Math.PI * i / 4096));
const sinCycles = c => SIN[((c * 4096) | 0) & 4095];

// Un pasa-bajos de Butterworth de octavo orden: cuatro filtros bicuadráticos seguidos (el libro de cocina de Robert
// Bristow-Johnson), cada uno con el Q de su par de polos (así el conjunto es plano hasta el corte y cae 48 dB por octava).
const BUTTER8_Q = [0, 1, 2, 3].map(k => 1 / (2 * Math.cos(Math.PI * (2 * k + 1) / 16)));
function lowpass(x, cutoff, rate) {
  const w = 2 * Math.PI * Math.min(cutoff, 0.49 * rate) / rate, cs = Math.cos(w), sn = Math.sin(w);
  let y = x;
  for (const q of BUTTER8_Q) {
    const al = sn / (2 * q), a0 = 1 + al, b0 = (1 - cs) / 2 / a0, b1 = (1 - cs) / a0, a1 = -2 * cs / a0, a2 = (1 - al) / a0;
    const out = new Float32Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = b0 * y[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = y[i]; y2 = y1; y1 = v; out[i] = v;
    }
    y = out;
  }
  return y;
}

// La muestra entre dos muestras (Catmull-Rom: pasa por las cuatro de alrededor; suena más limpia que la recta).
export function cubicAt(s, pos) {
  const i = pos | 0, f = pos - i;
  const p0 = s[i - 1] ?? s[i], p1 = s[i], p2 = s[i + 1] ?? p1, p3 = s[i + 2] ?? p2;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

// Lee la voz más rápido o más lento (cambia el tono y la duración), con vibrato, contorno y los saltos de la risa. Al
// subir el tono, antes un pasa-bajos que saca lo que quedaría arriba de la mitad de la frecuencia de muestreo (si no,
// vuelve como silbidos).
function repitch(x, pitch, rate, v) {
  const top = pitch * (1 + (v.vibrato ? v.vibrato[1] : 0) + Math.abs(v.contour || 0) / 2 + 0.07 * (v.laugh || 0));
  const s = top > 1.02 ? lowpass(x, 0.42 * rate / top, rate) : x;
  const n = Math.floor(s.length / pitch);
  const out = new Float32Array(n + 16);
  const vf = v.vibrato ? v.vibrato[0] / rate : 0, va = v.vibrato ? v.vibrato[1] : 0, ct = v.contour || 0;
  const lf = 6 / rate, la = 0.07 * (v.laugh || 0);
  let pos = 0, i = 0;
  for (; i < out.length; i++) {
    if ((pos | 0) + 1 >= s.length) break;
    out[i] = cubicAt(s, pos);
    let step = pitch;
    if (va) step *= 1 + va * sinCycles(vf * i);
    if (ct) step *= 1 + ct * (i / n - 0.5);
    if (la) step *= (lf * i) % 1 < 0.5 ? 1 + la : 1 - la;
    pos += step;
  }
  return out.subarray(0, i);
}

// Tartamudeo: repite el comienzo de la primera sílaba.
function stutter(x, rate, times) {
  let peak = 0, on = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  while (on < x.length && Math.abs(x[on]) < 0.3 * peak) on++;
  if (on >= x.length) return x;
  const len = Math.round(0.11 * rate), gap = Math.round(0.05 * rate), fade = Math.round(0.02 * rate);
  const piece = x.subarray(on, Math.min(x.length, on + len));
  const out = new Float32Array(x.length + times * (piece.length + gap));
  out.set(x.subarray(0, on), 0);
  let at = on;
  for (let k = 0; k < times; k++) {
    for (let n = 0; n < piece.length; n++) out[at + n] = piece[n] * Math.min(1, (piece.length - n) / fade);
    at += piece.length + gap;
  }
  out.set(x.subarray(on), at);
  return out;
}

// Traba de máquina rota: un pedacito de 40-60 ms se repite dos o tres veces.
function glitch(x, rate, rand) {
  const len = Math.round((0.04 + 0.02 * rand()) * rate), times = 2 + Math.floor(rand() * 2);
  const at = Math.floor(x.length * (0.2 + 0.5 * rand()));
  if (at + len >= x.length) return x;
  const piece = x.slice(at, at + len);
  const out = new Float32Array(x.length + times * len);
  out.set(x.subarray(0, at + len), 0);
  for (let k = 1; k <= times; k++) out.set(piece, at + len * k);
  out.set(x.subarray(at + len), at + len * (times + 1));
  return out;
}

// Palabras y silencios de la grabación. Silencio: 40 ms o más casi sin sonido. Los tramos largos se parten además en
// los valles de volumen (entre sílabas o palabras dichas de corrido) para poder separarlas y darles ritmo.
// Devuelve una lista de { word, from, to } (muestras).
export function segments(x, rate) {
  const win = Math.round(0.01 * rate), n = Math.ceil(x.length / win);
  const env = new Float32Array(n);
  let peak = 0;
  for (let k = 0; k < n; k++) {
    let s = 0;
    const end = Math.min(x.length, (k + 1) * win);
    for (let i = k * win; i < end; i++) s += Math.abs(x[i]);
    env[k] = s / Math.max(1, end - k * win);
    peak = Math.max(peak, env[k]);
  }
  const quiet = k => env[k] < 0.12 * peak;
  const out = [];
  let k = 0;
  while (k < n) {
    const q = quiet(k);
    let j = k;
    while (j < n && quiet(j) === q) j++;
    const last = out[out.length - 1];
    if (q && j - k < 4 && last) last.to = Math.min(x.length, j * win);                 // silencio corto: sigue la palabra
    else if (!q && last && last.word) last.to = Math.min(x.length, j * win);
    else out.push({ word: !q, from: k * win, to: Math.min(x.length, j * win) });
    k = j;
  }
  // Valles dentro de las palabras largas (más de 350 ms): cortes separados por 150 ms como mínimo, donde el volumen
  // baja a menos de la mitad del de alrededor.
  const minLen = Math.round(0.15 * rate / win);
  const split = [];
  for (const s of out) {
    if (!s.word || s.to - s.from < 0.35 * rate) { split.push(s); continue; }
    const a = Math.floor(s.from / win), b = Math.floor(s.to / win);
    let from = s.from, last = a;
    for (let c = a + minLen; c < b - minLen; c++) {
      if (c - last < minLen) continue;
      let hi = 0;
      for (let d = -6; d <= 6; d++) hi = Math.max(hi, env[c + d] ?? 0);
      if (env[c] <= env[c - 1] && env[c] <= env[c + 1] && env[c] < 0.45 * hi) {
        split.push({ word: true, from, to: c * win });
        from = c * win;
        last = c;
      }
    }
    split.push({ word: true, from, to: s.to });
  }
  return split;
}

// Cuánto se estira cada palabra (1 = igual; más es más lento) según el ritmo.
function rhythmFactor(kind, i, n) {
  const t = n > 1 ? i / (n - 1) : 0.5;     // una sola palabra: el medio
  if (kind === 'bounce') return i % 2 ? 1.14 : 0.86;
  if (kind === 'accel') return 1.18 - 0.4 * t;
  if (kind === 'stomp') return 1.12;
  if (kind === 'drag') return 0.95 + 0.55 * t * t;
  return 1;
}

// Rearma la frase palabra por palabra: estira cada una (tempo y ritmo), marca el comienzo (emphasis) y cambia los
// silencios (pauses, beat; 'stomp' separa también las palabras dichas de corrido).
function phrase(x, rate, v, base) {
  const segs = segments(x, rate);
  const words = segs.filter(s => s.word).length;
  const fade = Math.round(0.006 * rate), onset = Math.round(0.07 * rate), minStretch = 2 * Math.round(0.015 * rate);
  const parts = [];
  let w = 0, total = 0;
  const add = p => { parts.push(p); total += p.length; };
  segs.forEach((s, idx) => {
    if (!s.word) {
      let len = Math.round((s.to - s.from) * (v.pauses ?? 1));
      if (v.beat && segs.slice(idx + 1).filter(q => q.word).length === 1) len += Math.round(v.beat * rate);
      add(new Float32Array(len));
      return;
    }
    let piece = x.slice(s.from, s.to);
    if (v.emphasis) for (let i = 0; i < Math.min(onset, piece.length); i++) piece[i] *= 1 + v.emphasis * (1 - i / onset);
    const f = base * rhythmFactor(v.rhythm, w, words);
    if (Math.abs(f - 1) > 0.005 && piece.length > minStretch) piece = stretch(piece, f, rate);
    for (let i = 0; i < fade && i < piece.length / 2; i++) { piece[i] *= i / fade; piece[piece.length - 1 - i] *= i / fade; }
    add(piece);
    // Golpeado: un silencio corto después de cada palabra dicha de corrido.
    if (v.rhythm === 'stomp' && w < words - 1 && segs[idx + 1] && segs[idx + 1].word) {
      add(new Float32Array(Math.round(0.07 * rate * (v.pauses ?? 1))));
    }
    w++;
  });
  const out = new Float32Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// FFT compleja en el lugar (radix 2), para el susurro.
const TWIDDLES = new Map();
function fft(re, im, inverse) {
  const n = re.length;
  let tw = TWIDDLES.get(n);
  if (!tw) { tw = { c: Float32Array.from({ length: n / 2 }, (_, k) => Math.cos(2 * Math.PI * k / n)), s: Float32Array.from({ length: n / 2 }, (_, k) => Math.sin(2 * Math.PI * k / n)) }; TWIDDLES.set(n, tw); }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, stride = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, cr = tw.c[k * stride], ci = sign * tw.s[k * stride];
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// Susurro: ventanas de 32 ms; de cada una queda cuánto suena cada zona de frecuencias (el espectro suavizado de a 250 Hz:
// la forma de la boca, las formantes, sin los armónicos del tono de la voz), con la fase al azar (soplido en vez de voz)
// y sin los graves (menos de 300 Hz). Así suena como un susurro de verdad (aire, sin tono) y no como una voz raspada.
// amount mezcla la voz con el soplido.
const WHISPER_WINS = new Map();
const whisperWin = N => {
  let w = WHISPER_WINS.get(N);
  if (!w) { w = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); WHISPER_WINS.set(N, w); }
  return w;
};
const PHASE_RE = Float32Array.from({ length: 1024 }, (_, i) => Math.cos(2 * Math.PI * i / 1024));
const PHASE_IM = Float32Array.from({ length: 1024 }, (_, i) => Math.sin(2 * Math.PI * i / 1024));
export function whisper(x, rate, amount, rand = Math.random) {
  const g = whisperSteps(x, rate, amount, rand);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
// Lo mismo, de a pedazos: cada 'per' ventanas (unos 2 ms) se detiene (yield) hasta que le pidan seguir.
export function* whisperSteps(x, rate, amount, rand = Math.random, per = 80) {
  const N = 2 ** Math.round(Math.log2(0.032 * rate)), hop = N / 4, low = Math.ceil(300 / rate * N);
  per = Math.max(1, Math.round(per * 256 / N));                 // el mismo trabajo por pedazo con ventanas más largas
  let done = 0;
  const win = whisperWin(N);
  const y = new Float32Array(x.length + N);
  const re = new Float32Array(N), im = new Float32Array(N), len = x.length;
  const half = N / 2, sw = Math.max(1, Math.round(125 / (rate / N))), power = new Float32Array(half + 1), acc = new Float64Array(half + 2);
  for (let at = -N + hop; at < len; at += hop) {
    for (let i = 0; i < N; i++) { const j = at + i; re[i] = j >= 0 && j < len ? x[j] * win[i] : 0; im[i] = 0; }
    fft(re, im, false);
    // La potencia de cada frecuencia, promediada con las de alrededor (±125 Hz).
    for (let k = 0; k <= half; k++) { power[k] = re[k] * re[k] + im[k] * im[k]; acc[k + 1] = acc[k] + power[k]; }
    for (let k = 0; k <= half; k++) {
      const a = Math.max(0, k - sw), b = Math.min(half, k + sw);
      const mag = k < low ? 0 : Math.sqrt((acc[b + 1] - acc[a]) / (b - a + 1)), ph = (rand() * 1024) | 0;
      re[k] = mag * PHASE_RE[ph]; im[k] = mag * PHASE_IM[ph];
      if (k > 0 && k < half) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    im[0] = 0; im[N / 2] = 0;
    fft(re, im, true);
    for (let i = 0; i < N; i++) if (at + i >= 0) y[at + i] += re[i] * win[i] / 1.5;
    if (++done % per === 0) yield;
  }
  let pv = 0, pw = 0;
  for (let i = 0; i < x.length; i++) { pv = Math.max(pv, Math.abs(x[i])); pw = Math.max(pw, Math.abs(y[i])); }
  const k = pw ? 0.9 * pv / pw : 0;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = (1 - amount) * x[i] + amount * k * y[i];
  return out;
}

// Las muestras de una grabación como números de -1 a 1 (las de antes, de 16 niveles del SID, también sirven).
export function toFloat(x) {
  if (x instanceof Float32Array) return x;
  return Float32Array.from(x, v => (v - 7.5) / 7.5);
}
// El final de todo: arriba de 0,85 se redondea (un limitador suave, sin el chasquido del recorte).
const soft = y => {
  const a = y < 0 ? -y : y;
  if (a <= 0.85) return y;
  const o = 0.85 + 0.15 * Math.tanh((a - 0.85) / 0.15);
  return y < 0 ? -o : o;
};

// La frase dicha con la voz de un humor: muestras de -1 a 1 a `rate` por segundo, como las grabaciones.
// El tono y el tiempo se cambian por separado: primero se estira el tiempo (pitch / tempo, palabra por palabra con su
// ritmo y sus pausas) sin tocar el tono y después se lee `pitch` veces más rápido, que sube el tono y deja la duración
// en 1 / tempo. Después: tartamudeo, trabas, susurro, el timbre de máquina, grito, risa, temblor y volumen.
export function shiftVoice(samples, rate, v, rand = Math.random) {
  const g = shiftVoiceSteps(samples, rate, v, rand);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}
// La misma voz, de a pedazos: lo pesado (el susurro: la transformada de Fourier de cada ventana) se detiene cada tanto
// (yield) para que el juego lo pueda repartir en varios cuadros y no se trabe. wrand: el azar del soplido (aparte, para
// que lo que pase en el juego no dependa de en cuántos cuadros se armó la voz).
export function* shiftVoiceSteps(samples, rate, v, rand = Math.random, wrand = rand) {
  const pitch = v.pitch ?? 1, tempo = v.tempo ?? 1, gain = v.gain ?? 1;
  const shaped = !!(v.rhythm || (v.pauses && v.pauses !== 1) || v.beat || v.emphasis);
  const effects = shaped || v.vibrato || v.contour || v.tremolo || v.roughness || v.stutter || v.glitch || v.shout
    || v.whisper || v.laugh || v.ring || v.metal;
  let x = toFloat(samples);
  if (pitch === 1 && tempo === 1 && gain === 1 && !effects) return x;
  const base = pitch / tempo;
  if (shaped) x = phrase(x, rate, v, base);
  else if (Math.abs(base - 1) > 0.005) x = stretch(x, base, rate);
  if (pitch !== 1 || v.vibrato || v.contour || v.laugh) x = repitch(x, pitch, rate, v);
  if (v.stutter && rand() < v.stutter[1]) x = stutter(x, rate, v.stutter[0]);
  if (v.glitch && rand() < v.glitch) x = glitch(x, rate, rand);
  if (v.whisper) x = yield* whisperSteps(x, rate, Math.min(1, v.whisper), wrand);
  const shout = v.shout || 0, drive = 1 + 2.6 * shout, bright = 0.6 * shout, norm = 1 / Math.tanh(drive);
  const laugh = 0.6 * (v.laugh || 0), trem = v.tremolo ? v.tremolo[1] : 0, tremF = v.tremolo ? v.tremolo[0] / rate : 0;
  const rough = v.roughness || 0, ring = v.ring ? v.ring[1] : 0, ringF = v.ring ? v.ring[0] / rate : 0, lf = 6 / rate, rf = 30 / rate;
  const metal = v.metal || 0, md = Math.round(0.0025 * rate), mnorm = 1 / (1 + 0.5 * metal);
  const out = new Float32Array(x.length);
  let prev = 0;
  for (let i = 0; i < x.length; i++) {
    let y = x[i] * gain;
    // El timbre de máquina: la voz con su eco de 2,5 ms.
    if (metal) y = (y + metal * (i >= md ? x[i - md] * gain : 0)) * mnorm;
    // Grito: refuerza los agudos (pre-énfasis) y satura: más fuerte y áspero.
    if (shout) { const e = y + bright * (y - prev); prev = y; y = Math.tanh(drive * e) * norm; }
    if (laugh) y *= 1 - laugh * (0.5 - 0.5 * sinCycles(lf * i));
    if (trem) y *= 1 - trem * (0.5 + 0.5 * sinCycles(tremF * i));
    if (rough) y *= 1 + rough * sinCycles(rf * i);
    // Modulación en anillo: voz de máquina (Nabla).
    if (ring) y *= (1 - ring) + ring * sinCycles(ringF * i);
    out[i] = soft(y);
  }
  return out;
}

// Ronquido (dormido por la siesta): una inhalación ronca (ruido grave que vibra unas 34 veces por segundo, como el
// paladar), un respiro y una exhalación soplada que termina en un silbidito. Muestras de -1 a 1 a `rate` por segundo.
export function snore(rate, rand = Math.random) {
  const T1 = Math.round((0.8 + 0.25 * rand()) * rate), G = Math.round(0.22 * rate);
  const T2 = Math.round((0.6 + 0.2 * rand()) * rate);
  const x = new Float32Array(T1 + G + T2);
  const flutter = 30 + 8 * rand();
  let lp = 0, lp2 = 0;
  for (let i = 0; i < T1; i++) {
    const t = i / rate, p = i / T1;
    lp += 0.12 * ((rand() * 2 - 1) - lp);
    lp2 += 0.3 * (lp - lp2);
    const pulse = Math.pow(Math.max(0, Math.sin(2 * Math.PI * flutter * t)), 3);
    x[i] = Math.pow(Math.sin(Math.PI * p), 0.7) * (2 * lp2 + 0.65 * pulse * (0.6 + 0.4 * rand()));
  }
  let hp = 0;
  for (let i = 0; i < T2; i++) {
    const t = i / rate, p = i / T2, n = rand() * 2 - 1;
    hp += 0.5 * (n - hp);
    const whistle = p > 0.55 ? 0.25 * Math.sin(2 * Math.PI * (520 - 180 * p) * t) * Math.sin(Math.PI * (p - 0.55) / 0.45) : 0;
    x[T1 + G + i] = Math.sin(Math.PI * p) * (0.35 * (n - hp) + whistle);
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  return Float32Array.from(x, v => 0.8 * v / (peak || 1));
}

// Envolvente de la voz (cuánto suena cada 20 ms): con ella el visor se prende y se apaga mientras habla. En la escala
// de antes (niveles del SID alrededor del medio): ENV_SCALE está medido con las grabaciones para que el visor, la boca
// de Tuerca y el ojo de Nabla se muevan igual que con las voces de 4 bits (el umbral de 1,6).
export const ENV_SCALE = 14;
export function envelope(samples, rate) {
  const x = toFloat(samples), step = Math.round(0.02 * rate), out = new Float32Array(Math.ceil(x.length / step));
  for (let k = 0; k < out.length; k++) {
    let sum = 0, n = 0;
    for (let i = k * step; i < Math.min(x.length, (k + 1) * step); i++, n++) sum += x[i] < 0 ? -x[i] : x[i];
    out[k] = n ? ENV_SCALE * sum / n : 0;
  }
  return out;
}

// Color del subtítulo según el humor (índices de la paleta del C64).
export const SUBTITLE = { neutral: 14, contento: 13, risa: 13, enojado: 10, furioso: 2, asustado: 1 };
