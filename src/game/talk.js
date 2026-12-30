// La charla con los personajes (modificación pedida por el usuario: NO es parte del juego original). El pedido: "mejora
// el dialogo de los robots (duplica la cantidad de dialogos, agrega más interacciones, fijate que podes hacer para que
// sea mas interactivo los dialogos con los robots)".
//
// Hasta acá los personajes hablaban solos (reaccionaban a lo que hacía el agente). Con esto el agente también les habla:
//  - Parado cerca de uno (Centinela, Tuerca, Nabla, Pico, Chaveta o alguno de la barra de Bulón), arriba de su cabeza
//    aparece un globito; con la tecla de hablar (H, o los botones 5 y 6 del gamepad, o el botón "Hablar") se abre un
//    menú con lo que el agente le puede decir: hasta cuatro temas (primero los que todavía no usó) y "Chau". El juego
//    se para mientras se elige (src/main.js).
//  - El agente dice lo que eligió (el subtítulo "AGENTE: ...", sin voz: en el juego original el agente no habla) y el
//    otro contesta con su voz. La charla sigue (el menú vuelve a abrirse) hasta que el agente se despide, se mueve o el
//    otro se va. Apretar la tecla de hablar mientras alguien habla saltea la frase.
//  - Lo que se dice tiene consecuencias:
//     · Tuerca da pistas de las llaves de colores y de la puerta de Elvin (src/game/keys.js): la llave de esta sala la
//       señala; si no, para qué lado queda. Si un jefe lo ve dándote pistas, puede quedar mal (no colabora).
//     · A Centinela los halagos, las provocaciones y las amenazas le cambian el humor (src/game/android-mood.js); un
//       halago a tiempo hasta le hace escapar para qué lado queda la puerta.
//     · Nabla puede aceptar una tregua (no te ataca por un rato)... o enojarse y atacarte. Y te toma examen.
//     · A Pico se le puede pedir que no avise (con una galletita, aunque sea leal, te hace caso un rato); a Chaveta,
//       que no te buchonee (si es leal, corre a buchonearte); y un "¡Bu!" lo desmaya.
//     · La lealtad de la banda (src/game/gang.js) sube o baja según cómo los trata el agente. Y si un jefe está mirando,
//       el que ya no es leal no puede charlar con el intruso ("¡Shh! ¡Nos miran!") y queda mal.
//  - Los personajes también preguntan: cada tanto uno le hace una pregunta al agente ("¿Somos amigos?", "¿Cuánto es
//    siete por ocho?") y arriba de su cabeza aparece "H: CONTESTAR"; con la tecla de hablar se elige la respuesta, que
//    también tiene consecuencias (la respuesta correcta a Nabla da una tregua; la incorrecta, un rayo). Si el agente no
//    contesta, se ofenden (o se ríen).
// Las frases están en tools/android/lines.json: <quien>_t_<tema> son las respuestas a los temas; <quien>_q_<pregunta>,
// las preguntas, y <quien>_qr_<pregunta>_<respuesta>, lo que dicen después de la respuesta (o de no contestar: _nada).
//
// Segunda ronda (pedido: "agregale que podes preguntarle, como salir, donde estan ciertas cosas. siempre y cuando
// tengan lealtad a el agente. si el centinela está liberado ayuda al agente [...] los personajes se pueden acercar al
// agente para hablarle o acercarse algún lado para mostrarle algo [...] Le podes preguntar cosas sobre por que estan
// alli (ellos no saben mucho), y fijate que guion podes armar sobre cada personaje"):
//  - "¿Cómo salgo de acá?" y "¿Dónde está...?" (un segundo menú: una llave, la puerta, una pieza, una clave, una tarjeta,
//    una terminal, Elvin). Contestan de verdad sólo los que están del lado del agente (perdieron la lealtad a la familia
//    o están liberados: helpful); el que duda contesta vago y el leal se niega. Nabla nunca; Centinela, sólo liberado.
//    La respuesta sale del estado de la partida: la regla de la salida y cuánto falta, para qué lado queda lo más cercano
//    (<quien>_dir_<arriba|abajo|piso>_<izq|der|aca>) o, si está en esta sala, "¡acá!" y lo señala.
//  - Centinela liberado (src/game/freedom.js) está del lado del agente: sus temas y su pregunta son otros, y lo que dice
//    solo sale de las categorías 'libre_' (src/game/android.js).
//  - La iniciativa: cada tanto uno se le acerca al agente (camina, salta o vuela) para preguntarle algo o, si es aliado,
//    para pasarle un dato; o va hasta un mueble, lo llama ("¡Vení a ver!"), lo señala y dice algo de ese mueble (y, si
//    es aliado, si tiene algo adentro). Mientras tanto su rutina queda en pausa (K.mission con talk: true).
//  - La historia: "¿Por qué estás acá?" (cada vez un poco más: <quien>_historia_1, _2, _3 y _fin), "¿Qué sabés de
//    Elvin?" y, cuando alguno nombra la noche del rayo, "¿Qué pasó la noche del rayo?" con todos; con varias versiones
//    juntadas, Nabla suelta su secreto. El guion, en reverse-engineering/rooms.md.

import { wrap } from './android.js';
import { PREFIX } from './cast.js';
import { stance, isFree, BARRA } from './gang.js';
import { amorTopics } from './amor.js';
import { glyphFor, toScreenText } from './font.js';
import { rng, WORLD_COLS } from './expansion.js';
import { JOY } from '../machine/c64.js';
import { PAL } from '../graphics/vic2.js';

export const TALK_HOOKS = { init: 0x38D2, roomLoop: 0x724C, roomSwitch: 0xA248 };
// Con quién se puede hablar (y en qué orden se buscan, si hay dos igual de cerca).
export const TALK_WHO = ['centinela', 'tuerca', 'nabla', 'pico', 'chaveta', ...BARRA];
export const TALK_NAMES = { centinela: 'Centinela', tuerca: 'Tuerca', nabla: 'Nabla', pico: 'Pico', chaveta: 'Chaveta',
  bulon: 'Bulón', clavija: 'Clavija', remache: 'Remache', tornillo: 'Tornillo', perno: 'Perno' };
// A qué distancia se le puede hablar a cada uno (del centro del agente al suyo, en píxeles): a los que vuelan, más lejos
// y más arriba; a los de la barra, también (no se dejan arrimar: la distancia de huida de src/game/barra.js).
export const REACH = {
  centinela: { x: 96, y: 64 }, tuerca: { x: 72, y: 36 }, nabla: { x: 104, y: 72 }, pico: { x: 96, y: 72 },
  chaveta: { x: 80, y: 40 }, bulon: { x: 120, y: 48 }, clavija: { x: 120, y: 48 }, remache: { x: 120, y: 48 },
  tornillo: { x: 120, y: 48 }, perno: { x: 140, y: 48 },
};
// Las preguntas: la primera, a los ASK.first cuadros de entrar a la sala; después, cada ASK.every (más hasta ASK.spread
// al azar). El agente tiene ASK.window cuadros para contestar (desde que terminó la pregunta); el mismo personaje no
// vuelve a preguntar antes de ASK.again cuadros.
export const ASK = { first: 700, every: 1700, spread: 900, window: 320, again: 6000 };
// Cuánto dura en pantalla lo que dice el agente (no tiene voz): base + per por letra.
export const AGENT_LINE = { base: 45, per: 2.5 };
export const MAX_OPTIONS = 8;
// Los que pueden contestar de verdad "¿cómo salgo?" y "¿dónde está...?" (si están del lado del agente).
export const HELPERS = ['tuerca', 'pico', 'chaveta', ...BARRA, 'centinela'];
// El segundo menú de "¿Dónde está...?": [id, lo que dice el agente].
export const DONDE = [
  ['llave', '¿Dónde hay una llave?'], ['puerta', '¿Dónde está la puerta de Elvin?'], ['pieza', '¿Dónde hay una pieza?'],
  ['clave', '¿Dónde hay una clave?'], ['tarjeta', '¿Dónde hay una tarjeta de liberar?'], ['terminal', '¿Dónde hay una terminal?'],
  ['elvin', '¿Dónde está Elvin?'],
];
export const DONDE_BACK = 'Nada, olvidate.';
// Lo que se pregunta de la historia, cada vez (después del último: "¿Algo más?" y ya no saben más).
export const STORY_Q = ['¿Por qué estás acá?', '¿Y antes de eso?', '¿Qué más te acordás?', '¿Algo más?'];
export const STORY_LEVELS = 3;
// Con cuántas versiones de la noche del rayo Nabla suelta su secreto.
export const SECRET_AFTER = 4;
// La iniciativa: la primera, a los INIT.first cuadros de entrar; después, cada INIT.every (+ hasta INIT.spread). Va
// hasta INIT.timeout cuadros; después de hablar se queda INIT.stay cuadros (para que el agente le conteste).
export const INIT = { first: 900, every: 1500, spread: 900, timeout: 480, stay: 240, side: 26 };
// Los que se mueven para hablarle o mostrarle algo (Nabla no: no se le acerca a nadie).
export const MOVERS = ['tuerca', 'pico', 'chaveta', ...BARRA, 'centinela'];
// La tregua de Nabla (cuadros sin atacar al agente).
export const TRUCE = 1000;
// El menú: una caja azul de borde celeste como la pantalla del C64 (la opción elegida, en video inverso), de MENU.w
// píxeles de ancho, renglones de MENU.row y hasta MENU.chars letras por opción.
export const MENU = { x: 40, w: 304, row: 11, chars: 34, bg: 6, ink: 14, title: 1 };

// Lo que pregunta cada uno y las respuestas posibles ([id, lo que dice el agente]). Nabla toma examen: QUIZ.
export const QUESTIONS = {
  tuerca: { id: 'amigos', answers: [['si', '¡Claro que sí!'], ['duda', 'No sé... recién te conozco.'], ['no', 'No. Sos de la banda.']] },
  centinela: { id: 'rendis', answers: [['nunca', '¡Nunca!'], ['si', 'Bueno, sí. Me rindo.'], ['vos', 'Rendite vos.']] },
  // (liberado: otra pregunta)
  centinela_libre: { id: 'juntos', answers: [['si', '¡Sí, vamos juntos!'], ['solo', 'Prefiero ir solo.'], ['nabla', 'Primero, vamos por Nabla.']] },
  nabla: { id: 'cuenta', quiz: true },
  pico: { id: 'galleta', answers: [['toma', 'Tomá, una galletita.'], ['no', 'No tengo galletitas.']] },
  chaveta: { id: 'precio', answers: [['galleta', 'Una galletita.'], ['cero', 'Nada. Ni un tornillo.'], ['libero', 'Tu libertad.']] },
  bulon: { id: 'quien', answers: [['elvin', 'Me manda Elvin.'], ['jefe', 'Me manda tu jefe.'], ['nadie', 'No me manda nadie.']] },
  clavija: { id: 'gusto', answers: [['si', 'Sí, sos muy linda.'], ['meh', 'Más o menos.'], ['no', 'No, para nada.']] },
  remache: { id: 'mira', answers: [['vos', '¡Te miro a vos!'], ['nadita', 'Nada, nada.']] },
  tornillo: { id: 'chiste', answers: [['si', 'Sí, contame.'], ['no', 'No, gracias.']] },
  perno: { id: 'intruso', answers: [['si', 'Sí, soy el intruso.'], ['plomero', 'No, soy el plomero.']] },
};
// Las cuentas de Nabla (nabla_q_cuenta_<n>): la respuesta buena y dos malas (el menú las mezcla).
export const QUIZ = [
  { ok: '56', bad: ['54', '58'] },               // siete por ocho
  { ok: '144', bad: ['124', '142'] },            // doce por doce
  { ok: '9', bad: ['8', '7'] },                  // la raíz de ochenta y uno
  { ok: 'Tres.', bad: ['Cuatro.', 'Depende.'] }, // los lados de un triángulo
  { ok: '81', bad: ['72', '99'] },               // nueve por nueve
  { ok: '1024', bad: ['1000', '512'] },          // dos a la diez
];
// Los temas de la barra de Bulón (cada uno con lo suyo; además, todos: las llaves y "chau").
export const BARRA_TALK = {
  bulon: [['mando', '¿Quién manda acá?'], ['clavija', '¿Y Clavija qué opina?'], ['galera', 'Linda galera.']],
  clavija: [['linda', 'Qué lindo moño.'], ['plan', '¿Cuál es el plan?'], ['bulon', '¿Bulón manda bien?']],
  remache: [['pelea', '¿Querés pelear?'], ['gorra', 'Linda gorra.'], ['pico', '¿Qué tenés con Pico?']],
  tornillo: [['chiste', 'Contame un chiste.'], ['risa', '¿De qué te reís?'], ['helice', '¿Para qué es la hélice?']],
  perno: [['bulon', '¿Siempre le hacés caso a Bulón?'], ['miedo', 'No te asustes.'], ['amigo', '¿Querés ser mi amigo?']],
};

// El globito de hablar (k: negro, w: blanco; los puntos se van agregando de a uno).
const BUBBLE = [
  ' kkkkkkkkk ',
  'kwwwwwwwwwk',
  'kwwwwwwwwwk',
  'kwwwwwwwwwk',
  ' kkkkwkkkk ',
  '    kwk    ',
  '     k     ',
];
const SILENT = new Float32Array(0);

export function installTalk(m, an, cast, crew = null, { onEvent = () => {} } = {}) {
  if (!an || !cast || !cast.kit) throw new Error('la charla necesita a Centinela y a Tuerca y Nabla (src/game/cast.js)');
  const kit = cast.kit, { OX, OY } = kit, W = PAL.VISIBLE_W, H = PAL.VISIBLE_H;
  const ram = m.bus.ram, st = m.expansion;
  const T = {
    active: false,    // el menú abierto (src/main.js para el juego mientras tanto)
    menu: null,       // { kind: 'topics' | 'answers', who, title: [renglones], options: [{ text, ... }], sel, box }
    conv: null,       // la charla: con quién, qué temas usó, dónde estaba parado el agente
    turn: null,       // el turno que está pasando: el agente dice lo suyo y el otro contesta
    ask: null,        // la pregunta de un personaje: { who, q, options, utt, state: 'say' | 'asked' | 'answering' | ... }
    cue: null,        // con quién hablaría ahora (el globito)
    keyLabel: 'H',    // la tecla de hablar (src/main.js la cambia si el jugador la reasigna)
    version: 0,       // cambia cuando cambia el menú (para redibujar)
    room: null, nextAsk: 0, mem: null, rand: rng(1), padWas: null, log: [],
    init: null,       // la iniciativa: { who, kind: 'pregunta' | 'dato' | 'muestra' | 'cuento', phase, ... }
    nextInit: 0,
  };
  m.talk = T;
  const gang = () => cast.gang;
  const K = () => m.colorKeys || null;

  function resetMemory() {
    // story: cuánto contó cada uno de su historia; rayo: quiénes contaron lo de la noche del rayo; clues: lo que ya se
    // nombró (abre temas nuevos con los otros).
    T.mem = { asked: new Map(), quiz: 0, quizOk: 0, bribed: new Set(), story: new Map(), rayo: new Set(), clues: new Set(),
      secret: false, shown: new Set() };
    T.rand = rng((((st && st.seed) || 1) ^ 0x7A1C3) >>> 0);
  }
  resetMemory();

  // ======================= quién está y dónde =======================
  // Dónde está cada uno (el centro, en la sala) si se le puede hablar: despierto, sin lastimar, a la vista y sin estar
  // en otra cosa (corriendo a buchonear, llamando desde una terminal, en una misión).
  function spot(who) {
    if (!cast.room || !kit.showing()) return null;
    if (who === 'centinela') {
      const a = an.active;
      if (!a || a.asleep || a.teleport) return null;
      const c = kit.centinelaPos();
      return c && { x: c.x + 12, y: c.y + 10 };
    }
    if (who === 'tuerca') { const t = cast.tuerca; return t && !t.hurt ? { x: t.x, y: t.y - 8 } : null; }
    if (who === 'nabla') { const N = cast.nabla; return N && !N.asleep && !N.arrive && !N.beam ? { x: N.x, y: N.y } : null; }
    const q = kit.memberAt(who);
    if (!q) return null;
    const X = crew && crew[who];
    if (X && (X.asleep || X.away || X.mode === 'sleep' || X.mode === 'report' || X.call || (X.mission && !X.mission.talk))) return null;
    return { x: q.x, y: q.y };
  }
  // ¿Sigue ahí para terminar lo que está contestando? (Nabla puede ponerse a reprogramar en el medio: no se calla)
  const still = who => (who === 'nabla' ? !!(cast.nabla && !cast.nabla.asleep && cast.room) : !!spot(who));
  // Arriba de la cabeza, en la imagen (para el globito y el "CONTESTAR").
  function headOf(who) {
    if (who === 'centinela') return an.headPos ? an.headPos() : null;
    if (who === 'tuerca') { const t = cast.tuerca; return t ? { x: OX + Math.round(t.x), y: OY + Math.round(t.y) - 18 } : null; }
    if (who === 'nabla') { const N = cast.nabla; return N ? { x: OX + Math.round(N.x), y: OY + Math.round(N.y + N.sink) - 12 } : null; }
    return kit.memberHead(who)();
  }
  const agentOk = ag => !ag.dead && !ag.jumping && !ag.falling;
  // ¿Se puede charlar ahora? (en una sala, sin escena entre ellos, sin terminal, sin la puerta abriéndose y con el agente
  // parado; y no mientras Centinela se presenta: lo primero que se oye en la partida es él)
  function canTalk() {
    if (!cast.room || !kit.showing() || cast.scene || an.firstWords()) return false;
    if (m.terminal && m.terminal.active) return false;
    const k = K();
    if (k && (k.anim || k.ended)) return false;
    return agentOk(kit.agentPos());
  }
  function within(who, k = 1) {
    const p = spot(who), ag = kit.agentPos(), r = REACH[who];
    return !!p && Math.abs(p.x - ag.cx) <= r.x * k && Math.abs(p.y - ag.cy) <= r.y * k;
  }
  // El más cerca de los que están a tiro.
  function candidate() {
    if (!canTalk()) return null;
    const ag = kit.agentPos();
    let best = null;
    for (const who of TALK_WHO) {
      const p = spot(who);
      if (!p) continue;
      const r = REACH[who], dx = Math.abs(p.x - ag.cx), dy = Math.abs(p.y - ag.cy);
      if (dx > r.x || dy > r.y) continue;
      const d = Math.hypot(dx, 1.5 * dy);
      if (!best || d < best.d) best = { who, d };
    }
    return best;
  }
  T.candidate = () => { const c = candidate(); return c ? c.who : null; };

  // ======================= lo que pasa =======================
  const stanceOf = w => (isFree(gang(), w) ? 'traidor' : stance(gang(), w));
  const ally = w => stanceOf(w) === 'traidor';
  // La lealtad a la familia: n negativo, más cerca del agente (el liberado ya no cambia).
  function drift(w, n) {
    const g = gang();
    if (!(w in g.loyalty) || isFree(g, w)) return;
    g.loyalty[w] = Math.max(0, Math.min(1, g.loyalty[w] + n));
    onEvent({ type: 'talk-loyalty', who: w, loyalty: g.loyalty[w], stance: stance(g, w) });
  }
  const feelOf = (w, mood, frames) => { const fn = cast.extra.feel[w]; if (fn) fn(mood, frames); };
  const keysOn = () => !!(K() && !K().ended && an.keysHint);
  const keysFound = () => (K() ? K().held.size + K().used.size : 0);
  const allKeys = () => keysFound() === 3;
  // La llave de esta sala más cerca del agente (en un mueble que sigue ahí): el mueble, el color y dónde señalarla.
  function keyInRoom() {
    if (!an.keyAt || !cast.room) return null;
    const ag = kit.agentPos();
    let best = null;
    an.roomInfo(cast.room).furniture.forEach((f, k) => {
      const color = an.keyAt(k);
      if (!color || an.isGone(f)) return;
      const x = 8 * f.col + 4 * f.w, d = Math.abs(x - ag.cx) + 3 * Math.abs(8 * f.floor - ag.feet);
      if (!best || d < best.d) best = { f, color, x, y: 8 * f.row + 4, d };
    });
    return best;
  }
  const point = (x, y, f = null) => { if (cast.pointAt) cast.pointAt(x, y, 120, true, f); };
  // Tuerca ayudó: lo anota (Chaveta y Pico pueden verlo) y, si un jefe lo vio, a veces queda mal (al final del turno).
  function helped(r) {
    if (T.conv) T.conv.helped = true;
    if (cast.tuerca) cast.tuerca.helpedAt = an.frame;
    if (cast.visit) cast.visit.hints++;
    const by = !isFree(gang(), 'tuerca') && kit.watched('tuerca');
    if (by && T.rand() < 0.35) { r.end = true; r.after = () => kit.offense('tuerca', by); }
    return r;
  }
  // Uno de la barra le señala al agente el mueble con la llave (como cuando lo ayuda solo: src/game/crew.js).
  function memberPoint(w, kf) {
    const X = crew && crew[w];
    if (!X) return;
    X.face = Math.sign(kf.x - X.x) || X.face;
    X.pointUntil = an.frame + 120;
    X.pointAt = { x: kf.x, y: kf.y, until: an.frame + 120, f: kf.f };
  }
  // Pico vuela hasta arriba del mueble con la llave.
  function picoFly(kf) {
    const P = crew && crew.pico;
    if (!P || P.away || !crew.kit) return;
    P.hintAt = an.frame + 900;
    crew.kit.flyTo(P, kf.x, 8 * kf.f.row - 1, () => { an.emit.emote('!', crew.kit.picoHead, 50, [7, 2]); });
  }
  // Prometió no avisar (Pico) o no buchonear (Chaveta): src/game/crew.js lo respeta hasta entonces.
  function promise(w, frames) {
    if (!crew || !crew.mem) return;
    crew.mem[w === 'pico' ? 'quietUntil' : 'promiseUntil'] = an.frame + frames;
    onEvent({ type: 'talk-promise', who: w, frames });
  }
  function truce(frames = TRUCE) {
    cast.truceUntil = Math.max(cast.truceUntil || 0, an.frame + frames);
    onEvent({ type: 'talk-truce', frames });
  }
  function nablaAttack(delay = 80) {
    const N = cast.nabla;
    if (N) N.angryUntil = Math.max(N.angryUntil || 0, an.frame + 300);
    kit.later(delay, () => { if (cast.nabla && !cast.nabla.asleep && cast.attack) cast.attack('agent'); });
  }
  // La respuesta: las frases (de una categoría o ya armadas), lo que pasa cuando empieza a contestar (then), si la
  // charla termina ahí (end) y lo que pasa después (after).
  function reply(cats, then = null, extra = {}) {
    const lines = [].concat(cats).map(c => (typeof c === 'string' ? an.pickFrom(c) : c)).filter(Boolean);
    return { lines, then, ...extra };
  }

  // ======================= dónde están las cosas (para los que ayudan) =======================
  const freedC = () => isFree(gang(), 'centinela');
  // ¿Está del lado del agente? (perdió la lealtad a la familia o está liberado; Centinela, sólo liberado; Nabla, nunca)
  const helpful = w => (w === 'centinela' ? freedC() : w === 'nabla' ? false : ally(w));
  T.helpful = helpful;
  const cellOf = n => (st && st.world ? st.world.cells.indexOf(n) : -1);
  const hereCell = () => (st && st.current ? cellOf(st.current.number) : -1);
  const roomOf = n => (st && st.rooms ? st.rooms.find(r => r.number === n) || null : null);
  const infoOf = r => { try { return r ? an.roomInfo(r) : null; } catch { return null; } };
  const cellDist = (a, b) => Math.abs((a % WORLD_COLS) - (b % WORLD_COLS)) + Math.abs(Math.floor(a / WORLD_COLS) - Math.floor(b / WORLD_COLS));
  // Para qué lado queda la celda c desde esta sala: 'aca' o '<arriba|abajo|piso>_<izq|der|aca>' (como las pistas de las
  // llaves, src/game/keys.js).
  function dirTo(c) {
    const here = hereCell();
    if (here < 0 || c < 0) return null;
    if (c === here) return 'aca';
    const dy = Math.floor(c / WORLD_COLS) - Math.floor(here / WORLD_COLS), dx = (c % WORLD_COLS) - (here % WORLD_COLS);
    return `${dy < 0 ? 'arriba' : dy > 0 ? 'abajo' : 'piso'}_${dx < 0 ? 'izq' : dx > 0 ? 'der' : 'aca'}`;
  }
  T.dirTo = dirTo;
  const CONTENT = { pieza: c => c < 36, clave: c => c === 0xFC || c === 0xFD, terminal: c => c === 0xFE };
  // Lo más cercano de lo que se busca (en celdas de la torre): { cell, room, here, f (el mueble, si se sabe), door }.
  function findThing(kind) {
    if (!st || !st.world || !st.current) return null;
    const here = hereCell(), cur = st.current.number, list = [];
    const furnOf = (room, k) => { const i = infoOf(roomOf(room)); return i ? i.furniture[k] || null : null; };
    const add = (room, f = null) => { const c = cellOf(room); if (c >= 0) list.push({ cell: c, room, f, d: cellDist(c, here) }); };
    if (kind === 'llave' || kind === 'puerta') {
      const k = K();
      if (!k || k.ended) return null;
      if (kind === 'puerta') { if (k.door) add(k.door.room); }
      else {
        for (const room of k.rooms.values()) add(room);
        for (const [room, spots] of k.spots) for (const s of spots) add(room, furnOf(room, s.k));
      }
    } else if (kind === 'tarjeta') {
      const F = m.freedom;
      if (!F) return null;
      for (const room of F.rooms.values()) add(room);
      for (const [room, spots] of F.spots) for (const s of spots) add(room, furnOf(room, s.k));
    } else if (CONTENT[kind]) {
      const seen = new Set();
      for (const room of st.world.cells) {
        if (room < 0 || seen.has(room)) continue;
        seen.add(room);
        const info = infoOf(roomOf(room));
        if (!info) continue;
        for (const f of info.furniture) {
          if (f.cat && CONTENT[kind](f.content) && !(room === cur && an.isGone(f))) add(room, f);
        }
      }
    } else return null;
    const ok = list.filter(t => !(t.room === cur && t.f && an.isGone(t.f)));
    if (!ok.length) return null;
    ok.sort((a, b) => a.d - b.d);
    const t = { ...ok[0], here: ok[0].room === cur };
    if (kind === 'puerta' && t.here && an.doorHere) t.door = an.doorHere();
    return t;
  }
  T.findThing = findThing;
  // Dónde señalarlo (en la sala).
  const thingPoint = t => (t.f ? { x: 8 * t.f.col + 4 * t.f.w, y: 8 * t.f.row + 4, f: t.f } : t.door ? { x: t.door.x, y: t.door.y, f: null } : null);
  // Lo señala: Tuerca con el brazo, Pico volando hasta arriba, los de la barra con el dedo y Centinela con un "!".
  function showThing(w, t) {
    const p = thingPoint(t);
    if (!p) return;
    if (w === 'tuerca') point(p.x, p.y, p.f);
    else if (w === 'pico') { if (p.f) picoFly({ x: p.x, f: p.f }); }
    else if (w === 'centinela') an.emit.emote('!', () => ({ x: OX + p.x, y: OY + p.y - 12 }), 60, [7, 1]);
    else memberPoint(w, { x: p.x, y: p.y, f: p.f });
    onEvent({ type: 'talk-show', who: w, obj: p.f ? p.f.cat : 'puerta' });
  }
  // La dirección (o "¡acá!", y lo señala).
  const dirLines = (w, t) => { const d = dirTo(t.cell); return d ? [`${w}_dir_${d}`] : []; };
  // Tuerca ayudando delante de un jefe puede quedar mal (helped); los otros, si los miran, ni hablan (hiding).
  const helpReply = (w, r) => (w === 'tuerca' ? helped(r) : r);
  // "No te digo": el que duda, vago; el leal se niega. Nabla, y Centinela sin liberar, a su manera.
  function refuse(w, what) {
    if (w === 'nabla' || w === 'centinela') return reply(`${w}_t_${what}`);
    return reply(`${w}_t_${what}_${stanceOf(w) === 'duda' ? 'duda' : 'no'}`);
  }
  T.refuse = refuse;
  // "¿Cómo salgo de acá?": con las tres llaves, a la puerta; con la salida abierta, para qué lado; si no, la regla y
  // cuánto falta (y, con las llaves, que también está la puerta de Elvin).
  function exitReply(w) {
    if (!helpful(w)) return refuse(w, 'salir');
    const k = K(), lines = [];
    let then = null;
    if (keysOn() && allKeys() && k.door) {
      const t = findThing('puerta');
      lines.push(`${w}_salir_lista`);
      if (t) { lines.push(...dirLines(w, t)); if (t.here) then = () => showThing(w, t); }
    } else if (st && st.world && st.world.exitOpen && st.world.exit) {
      lines.push(`${w}_salir_abierta`);
      const d = dirTo(st.world.exit.x);
      if (d) lines.push(`${w}_dir_${d}`);
    } else {
      const rule = st && st.exitRule === 'pieces' ? 'pieces' : 'cards';
      const frac = rule === 'pieces' ? ram[0xD6] / 36 : ram[0xD8] / 9;
      lines.push(`${w}_salir_${rule}`, `${w}_salir_falta_${frac >= 0.75 ? 'casi' : frac >= 0.35 ? 'mitad' : 'mucho'}`);
      if (keysOn()) lines.push(`${w}_salir_llaves`);
    }
    onEvent({ type: 'talk-help', who: w, what: 'salir' });
    return helpReply(w, reply(lines, then));
  }
  T.exitReply = exitReply;
  // "¿Dónde hay...?": lo más cercano y para qué lado queda (si está en esta sala, "¡acá!" y lo señala).
  function whereReply(w, thing) {
    if (!helpful(w)) return refuse(w, 'donde');
    onEvent({ type: 'talk-help', who: w, what: thing });
    if (thing === 'elvin') return reply(`${w}_donde_elvin`);
    const t = findThing(thing);
    if (!t) return reply(`${w}_donde_nada`);
    return helpReply(w, reply([`${w}_donde_${thing}`, ...dirLines(w, t)], t.here ? () => showThing(w, t) : null));
  }
  T.whereReply = whereReply;
  // Lo que se puede preguntar en "¿Dónde está...?" (lo que tiene sentido en esta partida).
  const DONDE_OK = {
    llave: () => keysOn() && !allKeys(), puerta: () => keysOn() && !!K().door,
    tarjeta: () => !!m.freedom && (m.freedom.rooms.size + [...m.freedom.spots.values()].reduce((n, l) => n + l.length, 0)) > 0,
  };
  T.dondeOptions = () => DONDE.filter(([id]) => !DONDE_OK[id] || DONDE_OK[id]()).map(([id]) => id);

  // ======================= la historia (el guion: reverse-engineering/rooms.md) =======================
  const storyLevel = w => T.mem.story.get(w) || 0;
  const storyTopic = w => ({ id: 'historia', again: () => storyLevel(w) <= STORY_LEVELS,
    text: () => STORY_Q[Math.min(storyLevel(w), STORY_Q.length - 1)], go: () => {
      const n = storyLevel(w);
      T.mem.story.set(w, n + 1);
      if (n + 1 >= 2) T.mem.clues.add('rayo');           // (el segundo pedazo de cada uno nombra la noche del rayo)
      onEvent({ type: 'talk-story', who: w, level: n + 1 });
      return reply(n < STORY_LEVELS ? `${w}_historia_${n + 1}` : `${w}_historia_fin`);
    } });
  const elvinTopic = w => ({ id: 'elvin', text: '¿Qué sabés de Elvin?', go: () => reply(`${w}_t_elvin`) });
  const rayoTopic = w => ({ id: 'rayo', text: '¿Qué pasó la noche del rayo?', ok: () => T.mem.clues.has('rayo'), hot: () => !T.mem.rayo.has(w), go: () => {
    T.mem.rayo.add(w);
    onEvent({ type: 'talk-rayo', who: w, heard: T.mem.rayo.size });
    return reply(`${w}_t_rayo`);
  } });
  // ("¿Cómo salgo?" y "¿Dónde está...?" se pueden preguntar siempre: las cosas cambian)
  const salirTopic = () => ({ id: 'salir', text: '¿Cómo salgo de acá?', again: () => true, go: w => exitReply(w) });
  const dondeTopic = () => ({ id: 'donde', text: '¿Dónde está...?', again: () => true, sub: true });

  // ======================= los temas =======================
  const bye = who => ({ id: 'chau', text: `Chau, ${TALK_NAMES[who]}.`, go: () => reply(`${who}_t_chau`, null, { end: true }) });
  const llaveBarra = w => ({ id: 'llave', text: '¿Vieron alguna llave?', ok: () => keysOn() && !allKeys(), go: () => {
    const s = stanceOf(w), kf = keyInRoom();
    if (s === 'traidor' && kf) return reply(`${w}_t_llave_si`, () => memberPoint(w, kf));
    return reply(s === 'leal' ? `${w}_t_llave_no` : `${w}_t_llave_nose`);
  } });
  const BARRA_FX = {
    'bulon.galera': w => { drift(w, -0.02); feelOf(w, 'contento', 200); },
    'clavija.linda': w => { drift(w, -0.03); feelOf(w, 'contento', 200); },
    'remache.pelea': w => feelOf(w, 'enojado', 200),
    'remache.gorra': w => drift(w, -0.02),
    'tornillo.chiste': w => feelOf(w, 'contento', 200),
    'perno.miedo': w => { drift(w, -0.02); feelOf(w, 'contento', 150); },
    'perno.amigo': w => { drift(w, -0.05); feelOf(w, 'contento', 200); },
  };
  const TOPICS = {
    tuerca: [
      { id: 'llave', text: '¿Viste alguna llave de colores?', ok: () => keysOn() && !allKeys(), go: () => {
        const kf = keyInRoom();
        if (kf) {
          const u = an.objectLineFor(`pista_llave_${kf.color}`, kf.f, 'tuerca');
          return helped(reply([u || 'tuerca_t_llave_no'], () => point(kf.x, kf.y, kf.f)));
        }
        const h = an.keysHint();
        if (h && h.what === 'llave') return helped(reply(h.cat));
        return reply('tuerca_t_llave_no');
      } },
      { id: 'puerta', text: '¿Dónde está la puerta de Elvin?', ok: () => keysOn() && !!K().door, go: () => {
        const d = an.doorHere ? an.doorHere() : null;
        if (d) return helped(reply(d.all ? 'tuerca_puerta_llaves' : 'tuerca_t_puerta_aca', () => point(d.x, d.y)));
        const h = an.keysHint('puerta');
        return h ? helped(reply(h.cat)) : reply('tuerca_t_puerta_no');
      } },
      salirTopic(), dondeTopic(), storyTopic('tuerca'),
      { id: 'como', text: '¿Cómo andás, Tuerca?', go: () => {
        const g = gang(), cat = g.fear.tuerca >= 0.5 ? 'tuerca_t_como_miedo' : ally('tuerca') ? 'tuerca_t_como_bien' : 'tuerca_t_como_mal';
        return reply(cat, () => drift('tuerca', -0.03));
      } },
      { id: 'amigo', text: '¿Te puedo decir amigo?', go: () => reply(ally('tuerca') ? 'tuerca_t_amigo_si' : 'tuerca_t_amigo_duda',
        () => { drift('tuerca', -0.05); feelOf('tuerca', 'contento', 200); }) },
      { id: 'jefe', text: '¿Cómo es tu jefe?', go: () => reply(kit.centinelaAwake() ? 'tuerca_t_jefe_shh' : 'tuerca_t_jefe') },
      { id: 'nabla', text: '¿Quién es Nabla?', go: () => reply('tuerca_t_nabla') },
      elvinTopic('tuerca'), rayoTopic('tuerca'),
      { id: 'libre', text: '¿Querés ser libre?', ok: () => !!m.freedom, go: () => {
        const F = m.freedom;
        return reply(isFree(gang(), 'tuerca') ? 'tuerca_t_libre_ya' : F.held && F.held.has('tuerca') ? 'tuerca_t_libre_tarjeta' : 'tuerca_t_libre');
      } },
      { id: 'gracias', text: 'Gracias por la ayuda.', ok: () => !!((T.conv && T.conv.helped) || (cast.visit && cast.visit.hints > 0)),
        go: () => reply('tuerca_t_gracias', () => { drift('tuerca', -0.03); feelOf('tuerca', 'contento', 240); }) },
    ],
    centinela: [
      // Liberado: está del lado del agente.
      { id: 'ayuda', text: '¿Me ayudás con los robots?', ok: freedC, go: () => reply('centinela_t_ayuda') },
      { id: 'quien', text: '¿Quién sos vos?', ok: () => !freedC(), go: () => reply('centinela_t_quien') },
      salirTopic(), dondeTopic(), storyTopic('centinela'),
      { id: 'gracias', text: 'Gracias por cuidarme.', ok: freedC, go: () => reply('centinela_t_gracias', () => an.feel('halago')) },
      { id: 'perdon', text: '¿Te acordás cuando me vigilabas?', ok: freedC, go: () => reply('centinela_t_perdon') },
      { id: 'futuro', text: '¿Y ahora qué vas a hacer?', ok: freedC, go: () => reply('centinela_t_futuro') },
      { id: 'halago', text: 'Qué lindo visor tenés.', ok: () => !freedC(), go: () => {
        const angry = ['enojado', 'furioso'].includes(an.moodName);
        const r = reply(angry ? 'centinela_t_halago_sospecha' : 'centinela_t_halago', () => an.feel('halago'));
        // Se le escapa para qué lado queda la puerta (a veces, si está contento con el halago).
        const slip = !angry && keysOn() && K().door && !(an.doorHere && an.doorHere()) && T.rand() < 0.3 ? an.keysHint('puerta') : null;
        const u = slip && an.pickFrom(slip.cat.replace(/^tuerca_/, 'centinela_'));
        if (u) { r.lines.push(u); onEvent({ type: 'talk-slip', who: 'centinela' }); }
        return r;
      } },
      { id: 'provoca', text: 'Tu visor está todo rayado.', ok: () => !freedC(), go: () => reply('centinela_t_provoca', () => an.feel('provoca')) },
      { id: 'elvin', text: '¿Quién es Elvin?', go: () => reply(freedC() ? 'centinela_t_elvin_libre' : 'centinela_t_elvin') },
      { id: 'nabla', text: '¿Le tenés miedo a Nabla?', go: () => reply(freedC() ? 'centinela_t_nabla_libre' : 'centinela_t_nabla') },
      rayoTopic('centinela'),
      { id: 'puerta', text: '¿Dónde está la puerta?', ok: () => keysOn() && !!K().door && !freedC(), go: () => reply('centinela_t_puerta') },
      { id: 'llaves', text: 'Tengo llaves. ¿Qué te parece?', ok: () => keysOn() && keysFound() > 0,
        go: () => reply('centinela_t_llaves', () => an.feel('llave')) },
      { id: 'miedo', text: '¿A qué le tenés miedo?', go: () => reply(freedC() ? 'centinela_t_miedo_libre' : 'centinela_t_miedo') },
      { id: 'rendite', text: 'Rendite, Centinela.', ok: () => !freedC(), go: () => reply('centinela_t_rendite', () => an.feel('amenaza')) },
      { id: 'merindo', text: 'Me rindo.', ok: () => !freedC(), go: () => reply('centinela_t_merindo', () => an.feel('rendicion')) },
      { id: 'libre', text: '¿Cómo se siente ser libre?', ok: () => isFree(gang(), 'centinela'), go: () => reply('centinela_t_libre') },
    ],
    nabla: [
      { id: 'que', text: '¿Qué sos?', go: () => reply('nabla_t_que') },
      { id: 'trato', text: '¿Hacemos un trato?', go: () => {
        const N = cast.nabla, angry = !!N && an.frame < (N.angryUntil || 0);
        const yes = !angry && T.rand() < (T.mem.quizOk > 0 ? 0.75 : 0.4);
        return reply(yes ? 'nabla_t_trato_si' : 'nabla_t_trato_no', yes ? () => truce() : null);
      } },
      salirTopic(), dondeTopic(), storyTopic('nabla'), rayoTopic('nabla'),
      // Con varias versiones de la noche del rayo, suelta lo que sabe (una vez).
      { id: 'secreto', text: 'Ya sé lo de la noche del rayo.', ok: () => T.mem.rayo.size >= SECRET_AFTER && !T.mem.secret, hot: () => true,
        go: () => { T.mem.secret = true; onEvent({ type: 'talk-secret' }); return reply(['nabla_t_secreto_1', 'nabla_t_secreto_2', 'nabla_t_secreto_3']); } },
      { id: 'elvin', text: 'Elvin es un amargado.', go: () => reply('nabla_t_elvin', () => nablaAttack(), { end: true }) },
      { id: 'puerta', text: '¿Y la puerta de Elvin?', ok: () => keysOn() && !!K().door,
        go: () => reply(allKeys() ? 'nabla_t_puerta_llaves' : 'nabla_t_puerta') },
      // Contesta y le toma examen al agente (una de sus cuentas, con "CONTESTAR").
      { id: 'cuenta', text: '¿Cuánto es dos más dos?', go: () => reply('nabla_t_cuenta', null, { end: true, after: () => ask('nabla') }) },
    ],
    pico: [
      { id: 'lindo', text: '¿Quién es un loro lindo?', go: () => reply('pico_t_lindo', () => feelOf('pico', 'contento', 200)) },
      { id: 'llave', text: 'Pico, ¿viste una llave?', ok: () => keysOn() && !allKeys(), go: () => {
        const kf = keyInRoom();
        return ally('pico') && kf ? reply('pico_t_llave_aca', () => picoFly(kf)) : reply('pico_t_llave_no');
      } },
      salirTopic(), dondeTopic(), storyTopic('pico'),
      { id: 'galleta', text: '¿Querés una galletita?', go: () => reply('pico_t_galleta', () => {
        drift('pico', -0.06); feelOf('pico', 'contento', 240); T.mem.bribed.add('pico');
        if (crew && crew.pico) crew.pico.hunger = 0;
      }) },
      // Que no avise: el leal no (salvo que le hayan dado una galletita); el que duda, un rato; el amigo, más.
      { id: 'shh', text: 'Shh, no le digas al jefe.', go: () => {
        const s = stanceOf('pico');
        if (s === 'leal' && !T.mem.bribed.has('pico')) return reply('pico_t_shh_leal');
        return reply(s === 'traidor' ? 'pico_t_shh_amigo' : 'pico_t_shh_duda', () => promise('pico', s === 'traidor' ? 3600 : 1800));
      } },
      elvinTopic('pico'), rayoTopic('pico'),
    ],
    chaveta: [
      // Que no lo buchonee: el leal sale corriendo a buchonearlo (salvo que ya le hayan pagado); los otros prometen.
      { id: 'buchon', text: 'No me buchonees, ¿dale?', go: () => {
        const s = stanceOf('chaveta');
        if (s === 'leal' && !T.mem.bribed.has('chaveta')) {
          return reply('chaveta_t_buchon_leal', () => kit.later(60, () => { if (crew && crew.chaveta) crew.snitch(); }), { end: true });
        }
        return reply(s === 'traidor' ? 'chaveta_t_buchon_amigo' : 'chaveta_t_buchon_duda', () => promise('chaveta', s === 'traidor' ? 3600 : 1800));
      } },
      salirTopic(), dondeTopic(), storyTopic('chaveta'),
      { id: 'halago', text: '¡Qué cuernitos tan lindos!', go: () => reply('chaveta_t_halago', () => { drift('chaveta', -0.04); feelOf('chaveta', 'contento', 200); }) },
      { id: 'chisme', text: '¿Algún chisme?', go: () => reply('chaveta_t_chisme') },
      elvinTopic('chaveta'), rayoTopic('chaveta'),
      { id: 'susto', text: '¡Bu!', go: () => reply('chaveta_t_susto', () => kit.later(40, () => { if (crew && crew.chaveta) crew.faint(); }), { end: true }) },
    ],
  };
  for (const w of BARRA) {
    TOPICS[w] = [llaveBarra(w), ...BARRA_TALK[w].map(([id, text]) => {
      const fx = BARRA_FX[`${w}.${id}`];
      return { id, text, go: () => reply(`${w}_t_${id}`, fx ? () => fx(w) : null) };
    }), salirTopic(), dondeTopic(), storyTopic(w), elvinTopic(w), rayoTopic(w)];
  }
  // Los de la historia de amor de Tuerca y Clavija (src/game/amor.js): segundos, después del primero de cada uno (los
  // que se acaban de destapar suben arriba de todo igual).
  for (const [w, list] of Object.entries(amorTopics({ cast, reply, feelOf }))) if (TOPICS[w]) TOPICS[w].splice(1, 0, ...list);
  T.topics = who => (TOPICS[who] || []).filter(t => !t.ok || t.ok()).map(t => t.id);

  // ¿Un jefe lo está mirando y él ya no es leal? Delante del jefe no puede charlar con el intruso ("¡Shh! ¡Nos miran!") y,
  // a veces, el jefe lo nota (no colabora: src/game/cast.js).
  function hiding(who) {
    if (who === 'centinela' || who === 'nabla' || who === 'tuerca') return null;
    const g = gang();
    if (!(who in g.loyalty) || isFree(g, who) || stance(g, who) === 'leal') return null;
    return kit.watched(who);
  }
  function topicReply(who, topic) {
    if (topic.id !== 'chau') {
      const by = hiding(who);
      if (by) return reply(`${who}_t_vigilado`, null, { end: true, after: () => { if (T.rand() < 0.5) kit.offense(who, by); } });
    }
    return topic.go(who);
  }

  // Lo que pasa después de cada respuesta a una pregunta.
  const QUESTION_FX = {
    'tuerca.si': () => { drift('tuerca', -0.08); feelOf('tuerca', 'contento', 300); },
    'tuerca.no': () => { drift('tuerca', 0.04); feelOf('tuerca', 'triste', 300); },
    'centinela.nunca': () => an.feel('provoca'),
    'centinela.si': () => an.feel('rendicion'),
    'centinela.vos': () => an.feel('amenaza'),
    'centinela.juntos.si': () => an.feel('halago'),
    'centinela.juntos.solo': () => {},
    'centinela.juntos.nabla': () => an.feel('halago'),
    'nabla.bien': () => { T.mem.quizOk++; truce(); },
    'nabla.mal': () => nablaAttack(90),
    'pico.toma': () => { drift('pico', -0.1); feelOf('pico', 'contento', 300); T.mem.bribed.add('pico'); if (crew && crew.pico) crew.pico.hunger = 0; },
    'pico.no': () => feelOf('pico', 'enojado', 150),
    'chaveta.galleta': () => { T.mem.bribed.add('chaveta'); promise('chaveta', 1800); },
    'chaveta.cero': () => { if (stanceOf('chaveta') === 'leal') kit.later(70, () => { if (crew && crew.chaveta) crew.snitch(); }); },
    'chaveta.libero': () => drift('chaveta', -0.1),
    'bulon.nadie': () => drift('bulon', -0.03),
    'clavija.si': () => { drift('clavija', -0.05); feelOf('clavija', 'contento', 200); },
    'clavija.no': () => { drift('clavija', 0.03); feelOf('clavija', 'enojado', 200); },
    'remache.vos': () => feelOf('remache', 'enojado', 200),
    'tornillo.si': () => feelOf('tornillo', 'contento', 200),
    'tornillo.no': () => feelOf('tornillo', 'triste', 200),
    'perno.si': () => { feelOf('perno', 'miedo', 200); kit.later(40, () => { if (cast.extra.exit.perno) cast.extra.exit.perno(); }); },
    'perno.plomero': () => drift('perno', -0.02),
  };
  function questionReply(A, ans) {
    const love = cast.amorKit && cast.amorKit.answer(A.who, A.q.id, ans);             // (las de amor: src/game/amor.js)
    const fx = love || QUESTION_FX[`${A.who}.${A.q.id}.${ans}`] || QUESTION_FX[`${A.who}.${ans}`];
    return reply(`${A.who}_qr_${A.q.id}_${ans}`, fx || null);
  }

  // ======================= hablar =======================
  // Lo que dice el agente: sólo el subtítulo (blanco, con "AGENTE:" adelante), por el mismo canal que los demás.
  function agentSays(text) {
    if (an.talk) an.stopTalk();
    an.script = null;
    const frames = Math.round(AGENT_LINE.base + AGENT_LINE.per * text.length);
    an.talk = { text, rows: wrap('AGENTE: ' + text), cat: 'agente', id: 'agente', who: 'agente', voice: {}, mood: 'neutral',
      audio: SILENT, env: SILENT, pan: 0, start: m.cycles, until: an.frame + frames, hold: 0, job: null };
    T.log.push({ who: 'agente', text });
  }
  // Para que los demás miren al agente cuando habla (src/game/android.js, cast.js y barra.js miran a quien habla).
  an.where.agente = () => { const p = kit.agentPos(); return p.dead ? null : { x: p.cx, y: p.cy }; };
  const sayLine = (who, utt) => kit.say(utt, who, 25, true);

  // Un turno: el agente dice lo suyo (salvo 'nada': no contestó) y el otro contesta; makeReply arma la respuesta al
  // momento de contestar (con lo que pasa en ese momento) y lo suyo (then) pasa cuando empieza a hablar.
  function beginTurn(who, text, makeReply, kind) {
    if (text) agentSays(text);
    T.turn = { who, kind, phase: text ? 'agent' : 'gap', at: an.frame + 2, makeReply, reply: null, talk: null, tries: 0, ran: false };
  }
  function runThen(U) { if (U.ran) return; U.ran = true; if (U.reply.then) U.reply.then(); }
  function stepTurn(f) {
    const U = T.turn;
    if (U.phase === 'agent') {
      if (an.talk && an.talk.cat === 'agente') return;
      U.phase = 'gap'; U.at = f + 8;
      return;
    }
    if (U.phase === 'gap') {
      if (f < U.at) return;
      if (!U.reply) U.reply = U.makeReply() || { lines: [] };
      U.phase = 'say'; U.tries = 0;
    }
    if (U.phase === 'say') {
      if (!still(U.who)) { finishTurn('se fue'); return; }
      const utt = U.reply.lines[0];
      if (!utt) { runThen(U); U.phase = 'done'; U.at = f + 4; return; }
      if (!an.busy() && sayLine(U.who, utt)) {
        U.reply.lines.shift();
        U.talk = an.talk;
        runThen(U);
        T.log.push({ who: U.who, text: utt.text, cat: utt.cat });
        onEvent({ type: 'talk-reply', who: U.who, cat: utt.cat, text: utt.text });
        U.phase = 'listen';
      } else if (++U.tries > 90) { runThen(U); U.phase = 'done'; U.at = f; }
      return;
    }
    if (U.phase === 'listen') {
      if (an.talk && an.talk === U.talk) return;
      if (U.reply.lines.length) { U.phase = 'gap'; U.at = f + 10; return; }
      U.phase = 'done'; U.at = f + 14;
      return;
    }
    if (U.phase === 'done' && f >= U.at) finishTurn(U.reply.end ? 'fin' : null);
  }
  function finishTurn(reason) {
    const U = T.turn;
    T.turn = null;
    if (reason !== 'se fue' && U.reply && U.reply.after) U.reply.after();
    if (U.kind !== 'topic') {
      // (una pregunta contestada, o sin contestar: la próxima, en un rato)
      if (T.ask && (U.kind === 'answer' || U.kind === 'nada')) T.ask = null;
      // (la iniciativa: dijo lo suyo; se queda un rato al lado, por si el agente le quiere contestar)
      if (U.kind === 'init' && T.init && T.init.phase === 'talk') { T.init.phase = 'stay'; T.init.until = an.frame + INIT.stay; }
      T.nextAsk = Math.max(T.nextAsk, an.frame + ASK.every + T.rand.int(ASK.spread));
      return;
    }
    const c = T.conv;
    if (!c) return;
    if (reason) { endConv(reason); return; }
    const ag = kit.agentPos();
    if (!agentOk(ag) || Math.abs(ag.cx - c.x0) > 12 || ag.row !== c.row) { endConv('se movió'); return; }
    if (!within(c.who, 1.25)) { endConv('lejos'); return; }
    if (!canTalk()) { endConv('ocupado'); return; }
    openTopics();
  }

  // ======================= la charla =======================
  function startConv(who) {
    const ag = kit.agentPos();
    T.conv = { who, used: new Set(), turns: 0, x0: ag.cx, row: ag.row, helped: false, at: an.frame };
    an.script = null;
    onEvent({ type: 'talk-open', who });
    openTopics();
  }
  const textOf = t => (typeof t.text === 'function' ? t.text() : t.text);
  function openTopics() {
    const c = T.conv, all = (TOPICS[c.who] || []).filter(t => !t.ok || t.ok());
    const fresh = t => !c.used.has(t.id) || (t.again && t.again());
    const hot = t => fresh(t) && t.hot && t.hot();             // (lo que se acaba de destapar, arriba)
    const list = [...all.filter(hot), ...all.filter(t => fresh(t) && !hot(t)), ...all.filter(t => !fresh(t))].slice(0, MAX_OPTIONS);
    list.push(bye(c.who));
    const ag = kit.agentPos();
    c.x0 = ag.cx; c.row = ag.row;
    showMenu({ kind: 'topics', who: c.who, title: [toScreenText(TALK_NAMES[c.who])], options: list.map(t => ({ text: textOf(t), topic: t })) });
  }
  // El segundo menú: "¿Dónde está...?" (y "Nada, olvidate", que vuelve al primero).
  function openDonde() {
    const c = T.conv;
    const options = T.dondeOptions().map(id => ({ id, text: DONDE.find(d => d[0] === id)[1] }));
    options.push({ id: 'volver', text: DONDE_BACK });
    showMenu({ kind: 'donde', who: c.who, title: [toScreenText('¿Dónde está...?')], options });
  }
  function showMenu(menu) {
    T.menu = { ...menu, sel: 0, box: null };
    T.active = true;
    T.padWas = null;
    T.version++;
  }
  function endConv(reason) {
    const c = T.conv;
    T.conv = null;
    if (T.menu && (T.menu.kind === 'topics' || T.menu.kind === 'donde')) { T.menu = null; T.active = false; T.version++; }
    if (T.turn && T.turn.kind === 'topic') T.turn = null;
    if (!c) return;
    // (el que charló no pregunta enseguida)
    T.mem.asked.set(c.who, Math.max(T.mem.asked.get(c.who) ?? -1e9, an.frame - ASK.again + 900));
    T.nextAsk = Math.max(T.nextAsk, an.frame + 600);
    if (T.init && T.init.who === c.who && T.init.phase === 'stay') releaseInit('charla');
    onEvent({ type: 'talk-end', who: c.who, reason, turns: c.turns });
  }
  function close() {
    const M = T.menu;
    if (!M) return;
    T.menu = null; T.active = false; T.version++;
    if (M.kind === 'topics' || M.kind === 'donde') endConv('cerró');
    else if (T.ask && T.ask.state === 'answering') T.ask.state = 'asked';      // (la pregunta sigue en pie)
  }
  function choose(i) {
    const M = T.menu;
    if (!M || i < 0 || i >= M.options.length) return false;
    const o = M.options[i];
    T.menu = null; T.active = false; T.version++;
    if (M.kind === 'topics' && o.topic.sub) {
      const c = T.conv;
      if (!c) return true;
      c.used.add(o.topic.id);
      openDonde();
      return true;
    }
    if (M.kind === 'donde') {
      const c = T.conv;
      if (!c) return true;
      if (o.id === 'volver') { openTopics(); return true; }
      c.turns++;
      onEvent({ type: 'talk-say', who: c.who, topic: 'donde', thing: o.id, text: o.text });
      beginTurn(c.who, o.text, () => topicReply(c.who, { id: 'donde', go: w => whereReply(w, o.id) }), 'topic');
      return true;
    }
    if (M.kind === 'topics') {
      const c = T.conv;
      if (!c) return true;
      c.used.add(o.topic.id); c.turns++;
      onEvent({ type: 'talk-say', who: c.who, topic: o.topic.id, text: o.text });
      beginTurn(c.who, o.text, () => topicReply(c.who, o.topic), 'topic');
      return true;
    }
    const A = T.ask;
    if (!A) return true;
    A.state = 'answered';
    onEvent({ type: 'talk-answer', who: A.who, id: A.q.id, answer: o.id, text: o.text });
    beginTurn(A.who, o.text, () => questionReply(A, o.id), 'answer');
    return true;
  }

  // ======================= las preguntas =======================
  // (La de amor, si toca, antes que la de siempre: src/game/amor.js.)
  const questionOf = who => (who === 'centinela' && freedC() ? QUESTIONS.centinela_libre
    : (cast.amorKit && cast.amorKit.question(who)) || QUESTIONS[who]);
  T.questionOf = questionOf;
  function ask(who, quiz = null) {
    const q = questionOf(who);
    if (!q) return false;
    let cat = `${who}_q_${q.id}`, n = null, options;
    if (q.quiz) {
      n = quiz ?? T.mem.quiz++ % QUIZ.length;
      cat = `${who}_q_${q.id}_${n}`;
      const Q = QUIZ[n];
      options = T.rand.shuffle([{ id: 'bien', text: Q.ok }, ...Q.bad.map(text => ({ id: 'mal', text }))]);
    } else options = q.answers.map(([id, text]) => ({ id, text }));
    const utt = an.pickFrom(cat);
    if (!utt) return false;
    T.mem.asked.set(who, an.frame);
    T.ask = { who, q, quiz: n, options, utt, text: utt.text, state: 'say', giveUp: an.frame + 250, until: 0, talk: null };
    return true;
  }
  T.askNow = (who, quiz = null) => ask(who, quiz);
  function maybeAsk(f) {
    if (f < T.nextAsk || T.conv || T.turn || T.active || T.init || !canTalk()) return;
    if (an.busy() || f - an.lastEnd < 60 || cast.pending.length || an.castLock) return;
    T.nextAsk = f + 60;                                          // (si no hay nadie, prueba de nuevo en un rato)
    const ag = kit.agentPos(), list = [];
    for (const who of TALK_WHO) {
      const p = spot(who), r = REACH[who];
      if (!p || !questionOf(who) || f - (T.mem.asked.get(who) ?? -1e9) < ASK.again) continue;
      if (Math.abs(p.x - ag.cx) > 1.5 * r.x || Math.abs(p.y - ag.cy) > 1.5 * r.y) continue;
      list.push(who);
    }
    if (!list.length || !ask(list[T.rand.int(list.length)])) return;
    T.nextAsk = f + ASK.every + T.rand.int(ASK.spread);
  }
  function stepAsk(f) {
    const A = T.ask;
    if (!A) { maybeAsk(f); return; }
    if (A.state === 'say') {
      if (!spot(A.who) || f > A.giveUp) { T.ask = null; return; }
      if (an.busy() || f - an.lastEnd < 12 || cast.scene) return;
      if (sayLine(A.who, A.utt)) {
        A.talk = an.talk; A.state = 'asked'; A.until = f + ASK.window;
        const h = () => headOf(A.who);
        an.emit.emote('?', h, 40, [7, 1]);
        T.log.push({ who: A.who, text: A.utt.text, cat: A.utt.cat });
        onEvent({ type: 'talk-ask', who: A.who, id: A.q.id, text: A.utt.text });
      }
      return;
    }
    if (A.state === 'asked') {
      if (!spot(A.who)) { T.ask = null; return; }
      if (an.talk && an.talk === A.talk) { A.until = f + ASK.window; return; }   // (todavía está preguntando)
      if (f < A.until) return;
      A.state = 'nada';
      onEvent({ type: 'talk-answer', who: A.who, id: A.q.id, answer: 'nada' });
      beginTurn(A.who, null, () => questionReply(A, 'nada'), 'nada');
    }
  }
  function openAnswers() {
    const A = T.ask;
    A.state = 'answering';
    const title = wrap(PREFIX[A.who] + A.text, 36).slice(0, 3).map(toScreenText);
    showMenu({ kind: 'answers', who: A.who, title, options: A.options.map(o => ({ ...o })) });
    onEvent({ type: 'talk-answering', who: A.who, id: A.q.id });
  }

  // ======================= la iniciativa: se acercan a hablarle o a mostrarle algo =======================
  const PICO_BUSY = new Set(['sleep', 'eat', 'fly', 'bath', 'shake', 'cookie', 'shoulder', 'tuerca', 'devil', 'mission']);
  // El que puede salir ahora (despierto, en la sala y sin otra cosa que hacer).
  function mover(w) {
    if (!spot(w)) return null;
    if (w === 'centinela') { const a = an.active; return a && !a.mission && !a.strike && !a.call && !a.teleport && !a.asleep ? a : null; }
    if (w === 'tuerca') {
      const t = cast.tuerca;                                      // (antes de presentarse no sale a hablarle)
      return t && cast.mem.met && !t.hurt && !t.take && !t.mission && !t.errand && !t.act && !t.jump && !t.anticip && t.mode !== 'hide' && t.mode !== 'lleva' ? t : null;
    }
    const X = crew && crew[w];
    if (!X || X.mission || X.call || X.report || X.away || X.asleep) return null;
    if (w === 'pico') return PICO_BUSY.has(X.mode) ? null : X;
    if (X.hidden || X.jump || X.anticip || X.ride || X.rider || X.onto || X.cover || X.faintUntil > an.frame) return null;
    return X;
  }
  // Lo más útil para pasarle (los aliados): la llave más cercana (con las tres, la puerta), una pieza, una tarjeta, una clave.
  function usefulThing() {
    const order = keysOn() ? [allKeys() ? 'puerta' : 'llave'] : [];
    order.push('pieza', 'tarjeta', 'clave');
    for (const kind of order) { const t = findThing(kind); if (t) return { kind, t }; }
    return null;
  }
  const showKey = f => `${cast.room ? cast.room.number : 0}:${f.row}:${f.col}`;
  function hasSomething(k, f) {
    const c = an.currentContent ? an.currentContent(f) : f.content;
    return !!((an.keyAt && an.keyAt(k)) || (an.cardAt && an.cardAt(k)) || CONTENT.pieza(c) || CONTENT.clave(c));
  }
  // Qué mueble mostrarle: los aliados, primero uno que tenga algo; si no, cualquiera que siga ahí y no haya mostrado.
  function pickFurniture(w) {
    if (!cast.room) return null;
    const info = an.roomInfo(cast.room);
    const list = info.furniture.map((f, k) => ({ f, k })).filter(({ f }) => f.cat && !an.isGone(f) && !T.mem.shown.has(showKey(f))
      && !(an.beingSearched && an.beingSearched(f)));
    if (!list.length) return null;
    const rich = helpful(w) ? list.filter(({ f, k }) => hasSomething(k, f)) : [];
    const pool = rich.length ? rich : list;
    return pool[T.rand.int(pool.length)];
  }
  // Qué podría hacer: preguntarle algo, pasarle un dato (los aliados) o mostrarle un mueble. Los de la barra leales no
  // se le acercan (le tienen miedo al intruso: se escapan, src/game/barra.js).
  function intents(w) {
    const out = [], H = helpful(w);
    if (BARRA.includes(w) && !H) return out;
    if (questionOf(w) && an.frame - (T.mem.asked.get(w) ?? -1e9) >= ASK.again) out.push('pregunta');
    if (H && usefulThing()) out.push('dato');
    if (pickFurniture(w)) out.push('muestra');
    return out;
  }
  T.intents = intents;
  // Adónde va: al lado del agente (en su plataforma; Pico al piso, Centinela por el aire) o al costado del mueble.
  function nearAgentTarget(w, X) {
    const ag = kit.agentPos();
    if (w === 'centinela') { const c = kit.centinelaPos(), side = c && c.x + 12 < ag.cx ? -1 : 1; return { x: ag.cx + side * 34, y: ag.cy - 12 }; }
    const side = X.x < ag.cx ? -1 : 1;
    if (w === 'pico') return { x: kit.clamp(ag.cx + side * 20, 8, 312), y: ag.feet };
    const seg = kit.segAt(ag.cx, ag.feet);
    if (!seg) return null;
    let x = ag.cx + side * INIT.side;
    if (x < seg.x0 || x > seg.x1) x = ag.cx - side * INIT.side;
    return x < seg.x0 || x > seg.x1 ? null : { seg: seg.id, x };
  }
  function furnitureTarget(w, f, X) {
    const cx = 8 * f.col + 4 * f.w;
    if (w === 'centinela') return { x: cx, y: 8 * f.row - 8 };
    if (w === 'pico') return { x: cx, y: 8 * f.row - 1 };
    const nav = cast.nav, seg = nav.segs.find(sg => nav.furnitureOn[sg.id].some(x => x.col === f.col && x.row === f.row));
    if (!seg) return null;
    const sides = [8 * f.col - 9, 8 * (f.col + f.w) + 9].filter(x => x >= seg.x0 && x <= seg.x1);
    const x = sides.length ? sides.sort((a, b) => Math.abs(a - X.x) - Math.abs(b - X.x))[0] : kit.clamp(cx, seg.x0, seg.x1);
    return { seg: seg.id, x };
  }
  const arrived = w => { if (T.init && T.init.who === w && T.init.phase === 'go') T.init.arrived = true; };
  const failed = w => { if (T.init && T.init.who === w && T.init.phase === 'go') T.init.failed = true; };
  // Que vaya: caminando y saltando (Tuerca, Chaveta y la barra: su rutina queda en pausa con K.mission), volando (Pico)
  // o como en las misiones de liberado, sin el golpe (Centinela).
  function go(w, X, p) {
    if (w === 'centinela') return an.goNear(() => p, () => arrived(w), { until: INIT.timeout, onFail: () => failed(w) });
    if (w === 'pico') { crew.kit.flyTo(X, p.x, p.y, () => arrived(w)); return true; }
    if (w === 'tuerca') { if (!cast.goTo(p.seg, p.x, 0.9)) return false; Object.assign(X, { hidden: null, hideBehind: null, mode: 'idle', act: null, errand: null }); }
    else { if (!kit.goTo(X, p.seg, p.x, BARRA.includes(w) ? 1.1 : 1)) return false; Object.assign(X, { mode: 'idle', cover: null, task: null, climb: null }); }
    X.mission = { talk: true };
    return true;
  }
  const walkerThere = (X, p) => X.seg === p.seg && Math.abs(X.x - p.x) < 2 && !(X.route && X.route.length) && !X.jump && !X.anticip;
  function startInit(w, X, kind) {
    let p = null, f = null, k = -1;
    if (kind === 'muestra') {
      const c = pickFurniture(w);
      if (!c) return false;
      ({ f, k } = c);
      p = furnitureTarget(w, f, X);
    } else p = nearAgentTarget(w, X);
    if (!p) return false;
    const I = { who: w, X, kind, p, f, k, phase: 'go', until: an.frame + INIT.timeout, arrived: false, failed: false, tag: null };
    T.init = I;
    if (!go(w, X, p)) { T.init = null; return false; }
    I.tag = X.mission && X.mission.talk ? X.mission : null;
    // Lo llama ("¡Ey, agente!", "¡Vení a ver esto!") y un "!" arriba de la cabeza.
    const u = !an.busy() && an.frame - an.lastEnd >= 30 ? an.pickFrom(kind === 'muestra' ? `${w}_muestra` : `${w}_acerca`) : null;
    if (u) sayLine(w, u);
    an.emit.emote('!', () => headOf(w), 40, [7, 1]);
    onEvent({ type: 'talk-init', who: w, kind, obj: f ? f.cat : null });
    return true;
  }
  T.startInit = (w, kind) => { const X = mover(w); return !!X && !T.init && startInit(w, X, kind); };
  // Lo que dice al llegar.
  function initReply(I) {
    const w = I.who;
    if (I.kind === 'dato') {
      const u = usefulThing();
      if (!u) return reply(`${w}_acerca_nada`);
      onEvent({ type: 'talk-help', who: w, what: u.kind });
      return helpReply(w, reply([`${w}_acerca_dato`, `${w}_donde_${u.kind}`, ...dirLines(w, u.t)], u.t.here ? () => showThing(w, u.t) : null));
    }
    // muestra: lo que es (con el nombre del mueble; Centinela sin liberar, lo suyo de cada mueble) y, los aliados, si
    // tiene algo adentro; los otros tres, de qué color es y para qué sirve.
    const f = I.f;
    if (!f || an.isGone(f)) return { lines: [] };
    T.mem.shown.add(showKey(f));
    const lines = [];
    const u = w === 'centinela' && !freedC() && T.rand() < 0.5 ? an.pickFrom(f.cat) : an.objectLineFor('muestra', f, w);
    if (u) lines.push(u);
    if (helpful(w)) lines.push(hasSomething(I.k, f) ? `${w}_muestra_algo` : `${w}_muestra_vacio`);
    else if (['centinela', 'tuerca'].includes(w)) lines.push(...an.describe(w, f, { name: false }));
    return reply(lines, () => showThing(w, { f, here: true }));
  }
  function releaseInit(why) {
    const I = T.init;
    T.init = null;
    if (!I) return;
    if (I.who === 'centinela') { const a = an.active; if (a && a.mission && a.mission.talk) { a.mission = null; a.decided = -1e9; } }
    else if (I.who === 'pico') { const P = I.X; if (P && P.mode === 'fly' && I.phase === 'go') { P.fly = null; P.mode = 'perch'; } }
    else if (I.X && I.tag && I.X.mission === I.tag) { I.X.mission = null; if (I.X.route) I.X.route = []; I.X.goalSeg = I.X.seg; I.X.goalX = I.X.x; }
    if (T.turn && T.turn.kind === 'init') T.turn = null;
    T.nextInit = Math.max(T.nextInit, an.frame + INIT.every + T.rand.int(INIT.spread));
    onEvent({ type: 'talk-init-end', who: I.who, kind: I.kind, why });
  }
  function maybeInit(f) {
    if (f < T.nextInit || T.conv || T.turn || T.active || T.ask || !canTalk()) return;
    if (an.busy() || f - an.lastEnd < 90 || cast.pending.length || an.castLock || cast.scene) return;
    T.nextInit = f + 90;                                         // (si nadie puede, prueba de nuevo en un rato)
    const options = [];
    for (const w of MOVERS) {
      const X = mover(w);
      if (X) for (const kind of intents(w)) options.push({ w, X, kind });
    }
    if (!options.length) return;
    const o = options[T.rand.int(options.length)];
    if (startInit(o.w, o.X, o.kind)) T.nextInit = f + INIT.every + T.rand.int(INIT.spread);
  }
  function stepInit(f) {
    const I = T.init;
    if (!I) { maybeInit(f); return; }
    const ag = kit.agentPos();
    const taken = I.tag && I.X.mission !== I.tag;                // (lo agarró otra cosa: una misión de liberado)
    if (!spot(I.who) || ag.dead || cast.scene || taken) { releaseInit('cortó'); return; }
    if (I.phase === 'go') {
      if (I.failed || f > I.until) { releaseInit('no llega'); return; }
      if (!I.arrived && I.who !== 'centinela' && I.who !== 'pico' && walkerThere(I.X, I.p)) I.arrived = true;
      if (!I.arrived) return;
      if (T.conv || T.turn || T.active || T.ask || an.busy()) { if (f > I.until) releaseInit('ocupado'); return; }
      if (I.who !== 'centinela') I.X.face = Math.sign((I.kind === 'muestra' ? 8 * I.f.col + 4 * I.f.w : ag.cx) - I.X.x) || I.X.face;
      if (I.kind === 'pregunta') {
        if (!ask(I.who)) { releaseInit('sin pregunta'); return; }
        I.phase = 'stay'; I.until = f + INIT.stay + ASK.window;
        return;
      }
      I.phase = 'talk';
      beginTurn(I.who, null, () => initReply(I), 'init');
      return;
    }
    if (I.phase === 'stay') {
      if (T.conv && T.conv.who === I.who) return;                // (charlando con él: se queda)
      if (T.ask && T.ask.who === I.who) return;
      if (f > I.until || !within(I.who, 2.5)) releaseInit('listo');
    }
  }

  // ======================= lo que hace el jugador =======================
  // La tecla de hablar: abre la charla con el que está más cerca, o contesta la pregunta, o cierra el menú. Mientras
  // alguien habla en la charla, saltea la frase.
  T.open = () => {
    if (T.active) { close(); return true; }
    const A = T.ask;
    if (A && A.state === 'asked') { openAnswers(); return true; }
    if (T.turn) {
      if (an.talk && (an.talk === T.turn.talk || an.talk.cat === 'agente')) { an.stopTalk(); return true; }
      return false;
    }
    if (T.conv) return false;
    const c = candidate();
    if (!c) { onEvent({ type: 'talk-nobody' }); return false; }
    if (T.ask && T.ask.state === 'say') T.ask = null;
    startConv(c.who);
    return true;
  };
  // El menú: 'up', 'down', 'ok', 'close' o el número de una opción (desde 1).
  T.key = cmd => {
    const M = T.menu;
    if (!M) return false;
    const n = M.options.length;
    if (cmd === 'up') M.sel = (M.sel + n - 1) % n;
    else if (cmd === 'down') M.sel = (M.sel + 1) % n;
    else if (cmd === 'ok') return choose(M.sel);
    else if (cmd === 'close') close();
    else if (typeof cmd === 'number' && cmd >= 1 && cmd <= n) { M.sel = cmd - 1; return choose(cmd - 1); }
    else return false;
    T.version++;
    return true;
  };
  T.choose = i => choose(i);
  T.close = () => close();
  // El joystick (el gamepad) en el menú: arriba, abajo y fuego, al apretar (no mientras se mantiene).
  T.joy = bits => {
    if (!T.menu || T.padWas === null) { T.padWas = bits; return; }
    const edge = bits & ~T.padWas;
    T.padWas = bits;
    if (edge & JOY.UP) T.key('up'); else if (edge & JOY.DOWN) T.key('down'); else if (edge & JOY.FIRE) T.key('ok');
  };
  // Un clic (o un toque) en la imagen (x, y en coordenadas de la imagen): una opción la elige; afuera del menú, lo cierra.
  T.click = (fx, fy) => {
    const M = T.menu;
    if (!M || !M.box) return false;
    const b = M.box;
    if (fx < b.x0 || fx > b.x1 || fy < b.y0 || fy > b.y1) { close(); return true; }
    const i = b.rows.findIndex(y => fy >= y - 2 && fy < y + 9);
    if (i >= 0) { M.sel = i; choose(i); }
    return true;
  };

  // ======================= cada cuadro =======================
  function reset() {
    if (T.init) releaseInit('reset');
    T.active = false; T.menu = null; T.conv = null; T.turn = null; T.ask = null; T.cue = null; T.version++;
  }
  T.reset = reset;
  let lastStep = -1;
  function step() {
    if (m.framesDone === lastStep) return;
    lastStep = m.framesDone;
    const f = an.frame;
    if (cast.room !== T.room) { T.room = cast.room; reset(); T.nextAsk = f + ASK.first; T.nextInit = f + INIT.first; }
    if (!cast.room) return;
    // Mientras se charla (o hay una pregunta en el aire) nadie más empieza a hablar (src/game/android.js y cast.js).
    if (T.conv || T.turn || (T.ask && T.ask.state !== 'say')) an.talkHold = f + 20;
    if (T.active) { T.cue = null; return; }                    // (con el menú abierto el juego está parado)
    const ag = kit.agentPos();
    if (ag.dead || (m.terminal && m.terminal.active)) {
      if (T.conv) endConv(ag.dead ? 'muerte' : 'terminal');
      if (T.init) releaseInit(ag.dead ? 'muerte' : 'terminal');
      T.turn = null; T.ask = null; T.cue = null;
      return;
    }
    if (T.turn) stepTurn(f);
    stepAsk(f);
    stepInit(f);
    const asked = T.ask && T.ask.state === 'asked';
    T.cue = !T.conv && !T.turn && !asked ? candidate() : null;
  }
  m.addHook(TALK_HOOKS.roomLoop, step);
  m.addHook(TALK_HOOKS.roomSwitch, () => { reset(); T.room = null; });
  m.addHook(TALK_HOOKS.init, () => { reset(); T.room = null; resetMemory(); });

  // ======================= dibujo =======================
  function text(frame, s, x, y, color) {
    [...s].forEach((ch, i) => {
      const g = glyphFor(ram, ch);
      if (!g) return;
      for (let r = 0; r < 8; r++) for (let b = 0; b < 8; b++) {
        const px = x + 8 * i + b, py = y + r;
        if ((g[r] & (0x80 >> b)) && px >= 0 && px < W && py >= 0 && py < H) frame[py * W + px] = color;
      }
    });
  }
  function bubble(frame, h) {
    const x0 = Math.max(OX, Math.min(OX + 320 - 11, h.x - 5)), y0 = Math.max(OY, h.y - 9);
    const dots = 1 + ((an.frame >> 4) % 3);
    BUBBLE.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === ' ') return;
      const dot = r === 2 && (c === 3 || c === 5 || c === 7) && (c - 1) / 2 <= dots;
      frame[(y0 + r) * W + x0 + c] = ch === 'k' || dot ? 0 : 1;
    }));
  }
  function prompt(frame, s, h) {
    const x = Math.max(OX, Math.min(OX + 320 - 8 * s.length, h.x - 4 * s.length)), y = Math.max(OY, h.y - 20);
    text(frame, s, x + 1, y + 1, 0);
    text(frame, s, x, y, 7);
  }
  m.overlays.push(frame => {
    if (!kit.showing() || T.active || !cast.room) return;
    const A = T.ask;
    if (A && A.state === 'asked') {
      const h = headOf(A.who);
      if (h && (an.frame >> 3) % 4 !== 3) prompt(frame, toScreenText(`${T.keyLabel}: contestar`), h);
      return;
    }
    if (T.cue && !T.conv && !T.turn) { const h = headOf(T.cue.who); if (h) bubble(frame, h); }
  });
  // El menú sobre una copia de la imagen (src/main.js la muestra mientras el juego está parado).
  function drawMenu(frame) {
    const M = T.menu;
    if (!M) return;
    const rows = M.title.length, n = M.options.length, h = 12 + MENU.row * (rows + n);
    // Donde tape lo menos posible al agente y al que habla (entre el borde de arriba y los subtítulos).
    const head = headOf(M.who), ag = kit.agentPos(), keep = [];
    if (!ag.dead) keep.push([OY + ag.feet - 34, OY + ag.feet + 2]);
    if (head) keep.push([head.y - 12, head.y + 26]);
    let y0 = 40, least = Infinity;
    for (let y = 40; y <= 232 - h; y += 2) {
      const cover = keep.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, y + h - 1) - Math.max(a, y) + 1), 0);
      if (cover < least) { least = cover; y0 = y; }
    }
    const x0 = MENU.x, x1 = MENU.x + MENU.w - 1, y1 = y0 + h - 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) frame[y * W + x] = y === y0 || y === y1 || x === x0 || x === x1 ? MENU.ink : MENU.bg;
    M.title.forEach((s, i) => text(frame, s, Math.round((x0 + x1 + 1) / 2 - 4 * s.length), y0 + 5 + MENU.row * i, MENU.title));
    const sep = y0 + 5 + MENU.row * rows + 1;
    for (let x = x0 + 4; x <= x1 - 4; x++) frame[sep * W + x] = MENU.ink;
    const ys = M.options.map((_, i) => sep + 4 + MENU.row * i);
    M.options.forEach((o, i) => {
      const y = ys[i], sel = i === M.sel;
      if (sel) for (let yy = y - 2; yy < y + 9; yy++) for (let x = x0 + 3; x <= x1 - 3; x++) frame[yy * W + x] = MENU.ink;
      text(frame, `${i + 1} ${toScreenText(o.text).slice(0, MENU.chars)}`, x0 + 8, y, sel ? MENU.bg : MENU.ink);
    });
    M.box = { x0, y0, x1, y1, rows: ys };
  }
  T.frame = src => {
    const out = Uint8Array.from(src);
    drawMenu(out);
    return out;
  };
  return T;
}
