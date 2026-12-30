// La banda (modificación pedida por el usuario: NO es parte del juego original): Pico, el loro robótico, y Chaveta, el
// diablito chupamedias. Viven con Centinela, Tuerca y Nabla (src/game/cast.js), hablan por el mismo canal (una voz por vez) y
// usan lo mismo que ellos para caminar, esconderse, hablar por turnos y hacer escenas (cast.kit).
//
// La familia, como en las historias de mafia (El Padrino, Buenos muchachos, Los Soprano; en los dibujitos, las palomas
// mafiosas de Animaniacs):
//  - Elvin, el Padrino: no se lo ve nunca.
//  - Nabla, su segundo y el más inteligente: da las órdenes, calcula y nunca se equivoca ("Disparo de advertencia.").
//  - Centinela, el capo de la sala: obedece hacia arriba ("Sí, señor Nabla") y manda hacia abajo.
//  - Abajo, los soldados y los que quieren serlo:
//    - Chaveta, el diablito chupamedias (el "botón" del lunfardo): chiquito, malvado y muy histriónico (se ríe a
//      carcajadas, saltando y con la cola a los latigazos). Buchonea al intruso (y a Tuerca, si lo ve
//      ayudándolo); si no hay jefe, lo llama desde una terminal y Centinela llega teletransportado en 10 segundos. Les hace
//      favores a los jefes para que lo hagan "de la familia" (como Christopher en Los Soprano, apurado por ser un hombre
//      hecho, o el Henry Hill de Buenos muchachos, que siempre quiso ser gánster). Se esconde detrás de los muebles y sale
//      de golpe, pero sólo ve lo que está en su plataforma.
//    - Pico, el loro: el "campana" del lunfardo (el que vigila y avisa). Vuela y se posa en los muebles (siempre sobre
//      algo dibujado, en la patita); si ve un humano cerca y en su plataforma, vuela al hombro del jefe a delatarlo (y se
//      queda ahí, moviéndose con él; de premio, una galletita). Si el jefe no está, sale por la puerta más cercana a
//      buscarlo y a los 15 segundos vuelven juntos, teletransportados (si el agente se fue, en otra sala: "Me contó un
//      pajarito..."). Canta, dice pocas palabras y repite todo, también lo que no tiene que repetir (como el loro de Jafar
//      en Aladdín). Tiene todas las emociones (la cresta, la pupila que late, las plumas) y se distrae comiendo, durmiendo
//      y bañándose en las bañeras: mientras tanto, no ve nada.
//    - Tuerca, que ayuda al intruso: para la familia, el buchón de verdad (la peor falta: romper la "omertà").
// Si la banda delata al intruso: Centinela se enoja y lo enfrenta; Nabla activa el "contrato" (un robot sale a cazarlo y
// el ataque llega antes).

import { rng } from './expansion.js';
import { createGaze, stepGaze, blink as blinkGaze, observe } from './mind.js';
import { stance, reward, isFree } from './gang.js';
import { DEVIL_ART, drawDevil, devilColors, hatTop } from './devil-art.js';
import { installBarra } from './barra.js';
import { AIM } from './hands.js';

export const CREW = ['pico', 'chaveta'];

// ---------- Pico: el dibujo ----------
// 12 x 14 píxeles, mirando a la derecha (a la izquierda es el espejo). G verde, g verde claro (el pecho), R rojo (la
// mancha de la cabeza), Y amarillo (el pico), B azul (el ala y la cola), W blanco (el ojo), K la pupila, M metal (las
// patas y el tornillo de la cabeza: es un loro robótico). La cresta va aparte (0 a 3 filas, según lo que siente).
export const PICO_ART = [
  '....RRM.....',
  '...GGGGG....',
  '..GGGWWGG...',
  '..GGGWKGGY..',
  '..GGGGGGYYY.',
  '...GGGGG.Y..',
  '...GgggG....',
  '..BBGggGG...',
  '.BBBBggGG...',
  'BBBBBgGG....',
  'BB...GG.....',
  'B....M.M....',
  '....MMMMM...',
  '............',
];
export const PICO_W = 12, PICO_H = 14;
// Hasta dónde ve el loro (píxeles a cada lado), en su piso: su plataforma y lo que sigue a la misma altura del otro
// lado de un hueco (el de un ascensor, por ejemplo), si no hay una pared en el medio.
export const PICO_SIGHT = 120;
// Cuánto aguanta en el hombro de Centinela mientras le dura la rabieta (los pisotones en el aire, src/game/android.js):
// pasado SPIN_LIMIT, se marea y se escapa.
export const SPIN_LIMIT = 80;
// Cuánto lo marea cada cuadro de rabieta del jefe (una dura 36: 54) y cuánto se le pasa en cada cuadro tranquilo: una
// rabieta la aguanta; dos seguidas (antes de 250 cuadros), no.
export const SHAKE = { up: 1.5, down: 0.1 };

const CREST = [[], [[5, -1]], [[4, -1], [5, -1], [5, -2]], [[3, -1], [4, -1], [5, -1], [4, -2], [5, -2], [5, -3]]];

// ---------- Chaveta: el dibujo ----------
// Un diablito (sin cuernos ni tridente): el cuerpo de todos los diablitos (src/game/devil-art.js), sin sombrero, rojo y
// con barbita. Aparte, según lo que hace: los ojos amarillos con la pupila finita (de gato) y las cejas de malo, la
// sonrisa con dientes, las orejas en punta, los brazos y las patas (con pezuñas) y la cola con punta de flecha (se
// mueve todo el tiempo, como un látigo).
export const CHAVETA_ART = DEVIL_ART;
export const CHAVETA_W = 14, CHAVETA_H = 16;

export function installCrew(m, an, cast, { onEvent = () => {} } = {}) {
  if (!an || !cast || !cast.kit) throw new Error('la banda necesita a Centinela y a Tuerca y Nabla (src/game/cast.js)');
  const K_ = cast.kit, { OX, OY, W, hyp, clamp } = K_;
  const ram = m.bus.ram, vic = m.vic, st = m.expansion;
  // spinEscape: a dónde se escapa Pico mareado ('lejos', 'tuerca' o 'afuera'; null: lo elige él). Para las pruebas.
  const crew = { pico: null, chaveta: null, mem: null, rand: rng(1), spinEscape: null };
  cast.crew = crew;

  function resetMemory() {
    crew.mem = { esteem: { centinela: 0, nabla: 0 }, reunion: false, loroRepite: false, ascenso: false, besamanos: false,
      omerta: false, campana: false, buchon: false, reports: 0, scolded: 0, tuercaHello: false,
      picoStance: 'leal', chavetaStance: 'leal' };   // de qué lado está cada uno (la lealtad está en src/game/gang.js)
    crew.rand = rng(((st.seed || 1) ^ 0xC12E3) >>> 0);
  }
  resetMemory();
  m.addHook(0x38D2, () => resetMemory());

  const R = () => crew.rand();
  const pick = cat => an.pickFrom(cat);
  // Que diga algo de una categoría, con lo que siente (la voz: SPEAKER_MOODS).
  // chat: es charla (cantar, reírse, chistes, insultos: no los avisos); si Centinela los calló, no charlan.
  // about: el mueble del que habla como si estuviera (si se borra antes de que le toque, no lo dice: src/game/cast.js).
  function talk(who, cat, { feel = null, delay = 0, life = 300, cool = 0, then = null, chat = false, urgent = false, about = null } = {}) {
    if (cool && !K_.ready(cat + who, cool)) return false;
    if (chat && K_.muted(who)) return false;
    const utt = pick(cat);
    if (!utt) return false;
    if (cool) K_.mark(cat + who);
    const u = feel ? { ...utt, feel } : utt;
    return K_.queue(who, u, { delay, life, then, chat, urgent, about });
  }
  const bossHere = () => (K_.centinelaAwake() ? 'centinela' : K_.present('nabla') ? 'nabla' : null);
  // Le prometieron al agente no avisar (Pico, quietUntil) o no buchonear (Chaveta, promiseUntil): en la charla
  // (src/game/talk.js), con una galletita o porque ya no es tan leal. Mientras dure, cumple.
  const promised = () => an.frame < (crew.mem.promiseUntil || 0);
  const quiet = () => an.frame < (crew.mem.quietUntil || 0);
  const bossPos = who => (who === 'centinela' ? K_.centinelaPos() : who === 'nabla' && cast.nabla ? K_.nablaEye(cast.nabla) : null);
  // La plataforma del agente (si está parado en una).
  const agentSeg = ag => (!ag.dead && !ag.jumping && !ag.falling ? K_.segAt(ag.cx, ag.feet) : null);
  // Le llega un soplo al jefe: se enoja (Centinela) o activa el contrato (Nabla). by: quién buchoneó.
  function deliver(boss, by, about = 'agente') {
    crew.mem.reports++;
    if (boss === 'centinela') {
      an.feel('soplo');
      if (by === 'pico' && !crew.mem.campana && !cast.scene) { crew.mem.campana = true; K_.startScene('campana'); }
      else talk('centinela', 'centinela_soplo', { delay: 10, life: 700 });
      if (cast.nabla && !cast.nabla.asleep) K_.contract(cast.nabla);
    } else if (boss === 'nabla') {
      talk('nabla', 'nabla_soplo', { delay: 10, life: 700 });
      K_.contract(cast.nabla);
    }
    onEvent({ type: 'crew-report', by, to: boss, about });
  }

  // ======================= Pico, el loro =======================
  // Las patas son la fila de abajo del dibujo ('MMMMM'), y P.y es esa fila: se posa en la patita, no en un cuadrado.
  // Respecto de P.x, mirando a la derecha van de -2 a 2 y a la izquierda (el espejo) de -3 a 1. Un lugar sirve si
  // anda para los dos lados (puede darse vuelta sin que le quede una pata en el aire): de -3 a 2 nada se mete en el
  // dibujo, y las del medio (de -2 a 1) quedan apoyadas sobre píxeles dibujados.
  const FOOT = [-3, -2, -1, 0, 1, 2], FOOT_MID = [-2, -1, 0, 1];
  // La fila donde apoya las patas en x: la de arriba del primer dibujo debajo de ellas (buscando de y0 a y1, y sólo
  // dentro de box si se pide, para no confundirse con lo que hay al lado). null si las del medio no quedan apoyadas.
  function footRest(x, y0, y1, box = null) {
    let top = Infinity;
    const tops = FOOT.map(dx => {
      const xx = x + dx;
      if (box && (xx < box.x0 || xx >= box.x1)) return Infinity;
      for (let y = y0; y <= y1; y++) if (K_.drawnAt(xx, y)) { if (y < top) top = y; return y; }
      return Infinity;
    });
    if (top === Infinity || FOOT_MID.some(dx => tops[FOOT.indexOf(dx)] !== top)) return null;
    return top - 1;
  }
  // ¿Le entra el cuerpo (12 x 13) arriba de las patas sin meterse en una plataforma?
  function roomFor(x, y) {
    const solid = cast.info.grid.solid;
    for (let r = Math.max(0, (y - 12) >> 3); r <= Math.min(24, y >> 3); r++)
      for (let c = Math.max(0, (x - 6) >> 3); c <= Math.min(39, (x + 5) >> 3); c++) if (solid[r] && solid[r][c]) return false;
    return true;
  }
  // Los lugares donde se puede posar, sobre el dibujo (al entrar a la sala, una vez): arriba de los muebles (lo más alto,
  // en el medio y, en los anchos, cerca de cada punta) y en el piso de las plataformas, lejos de los muebles. Los muebles
  // que el agente ya revisó no están (el juego los borra de la pantalla, $9B28).
  let spots = null;
  function findSpots() {
    const out = [];
    for (const f of cast.info.furniture) {
      if (!f.cat || f.w < 2) continue;
      const box = { x0: 8 * f.col, x1: 8 * (f.col + f.w), y0: 8 * f.row, y1: 8 * (f.row + f.h) };
      const cands = [];
      for (let x = box.x0 + 3; x < box.x1 - 2; x++) {
        const y = footRest(x, box.y0, box.y1 - 1, box);
        if (y !== null && roomFor(x, y)) cands.push({ x, y });
      }
      if (!cands.length) continue;
      const high = Math.min(...cands.map(c => c.y)), mid = (box.x0 + box.x1) / 2;
      const top = cands.filter(c => c.y <= high + 1).sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid));
      const pick = [top[0]];
      for (const side of [-1, 1]) {
        const end = top.filter(c => (c.x - mid) * side > 10).sort((a, b) => (b.x - mid) * side - (a.x - mid) * side)[0];
        if (end) pick.push(end);
      }
      for (const c of pick) out.push({ x: c.x, y: c.y, floor: 8 * f.floor - 1, f });
    }
    for (const s of cast.nav.segs) {
      if (s.lift) continue;                      // (no se posa en una plataforma móvil: se va)
      const near = x => cast.info.furniture.some(f => f.floor === s.row && x > 8 * f.col - 10 && x < 8 * (f.col + f.w) + 10);
      for (let x = s.x0 + 3; x <= s.x1 - 3; x += 5) {
        if (near(x)) continue;
        const y = footRest(x, s.y - 2, s.y + 4);
        if (y !== null && roomFor(x, y)) out.push({ x, y, floor: s.y, f: null });
      }
    }
    return out;
  }
  function perches() {
    if (!spots) spots = findSpots();
    return spots.filter(p => !p.f || !an.isGone(p.f));
  }
  crew.perches = () => perches();
  // ¿Sigue apoyado en algo? (el mueble se borró al revisarlo, se fue el ascensor de abajo...)
  function perchLost(P) {
    if (P.perch && P.perch.f && an.isGone(P.perch.f)) return true;
    if ((an.frame & 7) !== 0) return false;
    const x = Math.round(P.x), y = Math.round(P.y) + 1;
    return !FOOT_MID.every(dx => K_.drawnAt(x + dx, y));
  }
  const cellCX = k => 8 * (k % 40) + 12, cellCY = k => 8 * Math.floor(k / 40) + 11;
  function nearestCell(x, y) {
    const g = cast.info.grid;
    let best = -1, bd = Infinity;
    for (let k = 0; k < 1000; k++) {
      if (!g.valid[k]) continue;
      const d = hyp(cellCX(k) - x, cellCY(k) - y);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // El camino por el aire de la sala (las celdas libres de la grilla, como Nabla) hasta arriba de un lugar.
  function airPath(x0, y0, x1, y1) {
    const g = cast.info.grid, a = nearestCell(x0, y0 - 8), b = nearestCell(x1, y1 - 10);
    const path = a >= 0 && b >= 0 ? (g.path(a, k => k === b) || []) : [];
    return path.map(k => [cellCX(k), cellCY(k) + 4]);
  }
  function flyTo(P, x, y, then = null) {
    P.fly = { pts: [...airPath(P.x, P.y, x, y), [x, y]], i: 0, then, follow: null, aim: { x, y }, replanAt: 0 };
    P.mode = 'fly';
    P.perch = null;
    P.hop = null;
  }
  // Vuela hacia algo que se mueve (el hombro o la pinza de Centinela, que no para nunca): rehace el camino si el blanco
  // se corrió, vuela más rápido que él y, cerca, va derecho; llega cuando lo alcanza.
  function flyFollow(P, pos, then) {
    const p = pos();
    if (!p) return false;
    flyTo(P, p.x, p.y, then);
    P.fly.follow = pos;
    return true;
  }
  function stepFly(P, ag) {
    const F = P.fly;
    let sp = F.fast ? 2.6 : 1.6;
    if (F.follow) {
      const p = F.follow();
      if (!p) { P.fly = null; P.mode = 'perch'; moveSomewhere(P, ag); return; }
      const d = hyp(p.x - P.x, p.y - P.y);
      if (d < 36) { F.pts = [[p.x, p.y]]; F.i = 0; }                                          // cerca: derecho
      else if (an.frame >= F.replanAt && hyp(p.x - F.aim.x, p.y - F.aim.y) > 16) {            // se corrió: otro camino
        F.pts = [...airPath(P.x, P.y, p.x, p.y), [p.x, p.y]]; F.i = 0; F.replanAt = an.frame + 12; F.aim = { x: p.x, y: p.y };
      } else F.pts[F.pts.length - 1] = [p.x, p.y];
      sp = d < 36 ? (F.fast ? 3.6 : 3) : F.fast ? 3.3 : 2.6;                                  // Centinela va hasta a 2,4
    }
    const [tx, ty] = F.pts[F.i];
    const d = hyp(tx - P.x, ty - P.y);
    if (d <= sp) { P.x = tx; P.y = ty; F.i++; }
    else { P.x += (tx - P.x) / d * sp; P.y += (ty - P.y) / d * sp; if (Math.abs(tx - P.x) > 0.5) P.face = Math.sign(tx - P.x); }
    P.wing++;
    if (F.i >= F.pts.length) { P.fly = null; P.mode = 'perch'; P.x = Math.round(P.x); P.y = Math.round(P.y); if (F.then) F.then(); }
  }
  // ---- los gestos (src/game/emotes.js) ----
  //  - vueltas: vuela en círculos alrededor de la cabeza del agente (dos vueltas) y se va a posar.
  //  - festejo: un vuelito en el lugar (una vuelta chiquita, aleteando) y vuelve a donde estaba.
  //  - escapa: se va volando por la puerta más cercana y vuelve un rato después (P.backAt).
  const ORBIT = { vueltas: { rx: 20, ry: 7, up: 14, turns: 2, speed: 0.11 }, festejo: { rx: 7, ry: 5, up: 8, turns: 1, speed: 0.16 } };
  function picoEmote(P, kind, opts = {}) {
    if (!P || P.away || BUSY.has(P.mode) || P.report || cast.scene) return false;
    const f = an.frame, ag = K_.agentPos();
    if (kind === 'escapa') {
      if (!fleeRoom(P, 'pico_escapa')) return false;
      P.backAt = f + 480 + (f % 300);                                                   // (sin sortear: no cambia el azar de los demás)
      return true;
    }
    const O = ORBIT[kind];
    if (!O) return false;
    if (kind === 'vueltas' && (ag.dead || hyp(ag.cx - P.x, ag.cy - P.y) > 160)) return false;
    const home = { x: P.x, y: P.y };
    const center = kind === 'vueltas' ? () => ({ x: ag.cx, y: K_.agentPos().cy - O.up }) : () => ({ x: home.x, y: home.y - O.up });
    const c = center();
    P.orbit = { kind, O, center, home, th: Math.atan2((P.y - c.y) / O.ry, (P.x - c.x) / O.rx), left: O.turns * 2 * Math.PI, near: false };
    P.mode = 'orbit'; P.perch = null; P.hop = null;
    feelP(P, 'contento', 240);
    return true;
  }
  function stepOrbit(P, ag) {
    const B = P.orbit;
    if (!B) { P.mode = 'perch'; moveSomewhere(P, ag); return; }
    const c = B.center(), O = B.O;
    const tx = c.x + O.rx * Math.cos(B.th), ty = c.y + O.ry * Math.sin(B.th);
    const d = hyp(tx - P.x, ty - P.y);
    if (!B.near && d > 3) {                                                             // primero llega al círculo
      const sp = 2.6;
      P.x += (tx - P.x) / d * Math.min(sp, d); P.y += (ty - P.y) / d * Math.min(sp, d);
      if (Math.abs(tx - P.x) > 0.5) P.face = Math.sign(tx - P.x);
    } else {
      B.near = true;
      const px = P.x;
      B.th += O.speed; B.left -= O.speed;
      P.x = c.x + O.rx * Math.cos(B.th); P.y = c.y + O.ry * Math.sin(B.th);
      if (Math.abs(P.x - px) > 0.2) P.face = Math.sign(P.x - px);
      if (an.frame % 16 === 0) an.quietNote(OX + P.x, OY + P.y - 14, true);
    }
    P.wing += 2;                                                                        // aletea más rápido
    if (B.left <= 0 || (B.kind === 'vueltas' && ag.dead)) {
      P.orbit = null;
      if (B.kind === 'festejo') flyTo(P, B.home.x, B.home.y);
      else { P.mode = 'perch'; P.perch = null; moveSomewhere(P, ag); }
      onEvent({ type: 'emote-end', who: 'pico', kind: B.kind, why: 'ok' });
    }
  }
  function newPico(ag) {
    const ps = perches();
    if (!ps.length) return null;
    // Arranca posado lejos del agente.
    ps.sort((p, q) => Math.abs(q.x - ag.cx) - Math.abs(p.x - ag.cx));
    const p = ps[Math.floor(R() * Math.min(3, ps.length))];
    return {
      x: p.x, y: p.y, face: p.x < ag.cx ? 1 : -1, mode: 'perch', perch: p, fly: null, crest: 1, mood: 'neutral', moodUntil: 0,
      hunger: 0.3 + 0.4 * R(), sleepy: 0.2 * R(), wing: 0, mouthUntil: 0, nextChat: an.frame + 300 + Math.floor(R() * 300),
      nextMove: an.frame + 400 + Math.floor(R() * 400), until: 0, snitched: false, report: null, away: false,
      gaze: createGaze(rng(Math.floor(R() * 2 ** 30)), an.frame), startled: 0, sang: false, bath: null, bathedAt: -1e9,
      bathAt: 0, hop: null, side: undefined,
    };
  }
  const picoHead = () => (crew.pico && !crew.pico.away ? { x: OX + Math.round(crew.pico.x), y: OY + Math.round(crew.pico.y) - 16 } : null);
  function feelP(P, mood, frames) { P.mood = mood; P.moodUntil = an.frame + frames; }
  function squawk(P, cat = null, feel = null, life = 250, chat = false) {
    P.mouthUntil = an.frame + 14;
    an.sfxPlay('graznido', 'pico');
    if (cat) talk('pico', cat, { feel: feel || (P.mood !== 'neutral' ? P.mood : null), life, chat });
  }
  // Lo que ve: despierto, sin comer ni bañarse y posado, las cosas que están cerca (a PICO_SIGHT píxeles o menos) y en
  // su plataforma (el tramo de piso del mueble donde está posado, o donde está parado).
  const mySeg = P => (P.perch ? K_.segAt(P.perch.x, P.perch.floor) : null);
  const BUSY = new Set(['sleep', 'eat', 'fly', 'bath', 'shake', 'cookie', 'shoulder', 'tuerca', 'devil', 'mission', 'orbit']);
  function picoSeesPoint(P, x, feet) {
    if (!P || P.away || BUSY.has(P.mode) || !P.perch) return false;
    const s = mySeg(P), t = K_.segAt(x, feet);
    if (!s || !t || Math.abs(x - P.x) > PICO_SIGHT) return false;
    return s.id === t.id || (s.row === t.row && floorClear(s.row, Math.min(P.x, x), Math.max(P.x, x)));
  }
  // ¿Se ve de punta a punta a lo largo de un piso? (que no haya una pared a la altura de los que caminan por él)
  function floorClear(row, x0, x1) {
    const solid = cast.info.grid.solid;
    for (let c = Math.max(0, x0 >> 3); c <= Math.min(39, x1 >> 3); c++) {
      if ((solid[row - 1] && solid[row - 1][c]) || (solid[row - 2] && solid[row - 2][c])) return false;
    }
    return true;
  }
  function picoSees(P, ag) {
    if (P && (P.mode === 'shoulder' || P.mode === 'cookie')) return false;
    const s = agentSeg(ag);
    return !!s && picoSeesPoint(P, ag.cx, ag.feet);
  }

  // ---- la bañera ($0C): si la ve, se baña ----
  // La bañera es un bloque macizo abajo (el borde, 22 píxeles debajo de lo alto del mueble) con la canilla y la ducha
  // arriba. Se mete hasta la panza (la bañera le tapa lo de abajo), chapotea con las alas, salpica y después sale al
  // borde y se sacude. Mientras se baña no ve nada.
  const TUB = 0x0C;
  const tubs = () => cast.info.furniture.filter(x => x.type === TUB && !an.isGone(x));
  function bathSpot(t) {
    if (t.bathSpot !== undefined) return t.bathSpot;
    const x0 = 8 * t.col, x1 = 8 * (t.col + t.w), y1 = 8 * (t.row + t.h) - 1, mid = Math.round((x0 + x1) / 2);
    // El borde: subiendo desde abajo por el medio, el último píxel dibujado.
    let rim = y1;
    while (rim > 8 * t.row && K_.drawnAt(mid, rim - 1)) rim--;
    // Dónde: lo más lejos de la canilla y la ducha (lo que hay dibujado arriba del borde, a la altura del loro).
    let best = null, bc = Infinity;
    for (let x = x0 + 8; x <= x1 - 8; x++) {
      if (!FOOT.every(dx => K_.drawnAt(x + dx, rim))) continue;
      let c = 0;
      for (let y = rim - 10; y < rim; y++) for (let xx = x - 6; xx <= x + 5; xx++) if (K_.drawnAt(xx, y)) c++;
      c += Math.abs(x - mid) * 0.05;
      if (c < bc) { bc = c; best = { x, rim }; }
    }
    t.bathSpot = best;
    return best;
  }
  function seenTub(P) {
    for (const t of tubs()) {
      const x = clamp(P.x, 8 * t.col, 8 * (t.col + t.w) - 1);
      if ((P.perch && P.perch.f === t) || picoSeesPoint(P, x, 8 * t.floor - 1)) return t;
    }
    return null;
  }
  function goBathe(P, t) {
    const b = bathSpot(t);
    if (!b) return false;
    feelP(P, 'contento', 200);
    flyTo(P, b.x, b.rim - 1, () => {
      P.mode = 'bath';
      P.bath = { tub: t, x: b.x, rim: b.rim, sink: 0, start: an.frame, until: an.frame + 200 + Math.floor(R() * 80) };
      P.perch = { x: b.x, y: b.rim - 1, floor: 8 * t.floor - 1, f: t };
      onEvent({ type: 'crew-bath', who: 'pico' });
    });
    return true;
  }
  function stepBath(P, ag) {
    const f = an.frame, B = P.bath;
    if (!B || an.isGone(B.tub)) { P.bath = null; P.mode = 'perch'; moveSomewhere(P, ag); return; }
    if (P.mode === 'bath') {
      if (B.sink < 5 && f % 2 === 0) { B.sink++; P.y = B.rim - 1 + B.sink; }              // se mete de a poco
      P.wing++;
      if (B.sink >= 4 && f % 4 === 0) {
        const s = R() < 0.5 ? -1 : 1;
        an.emit.drop(OX + P.x + s * (4 + R() * 5), OY + B.rim - 1, s * (0.3 + R() * 0.6), -0.8 - R() * 0.9, { kind: 'splash', floor: OY + B.rim, life: 34 });
      }
      if (f % 30 === 0) an.sfxPlay('chapoteo', 'pico');
      if (f === B.start + 24 && R() < 0.7) talk('pico', 'pico_bano', { feel: 'contento', life: 220, chat: true });
      const close = !ag.dead && hyp(ag.cx - P.x, ag.cy - P.y) < 18;
      if (f >= B.until || close) {
        P.mode = 'shake'; B.until = f + 45; P.y = B.rim - 1; P.perch = { x: P.x, y: P.y, floor: 8 * B.tub.floor - 1, f: B.tub };
        if (close) { feelP(P, 'enojado', 90); squawk(P, 'pico_enojado', 'enojado'); }
        else an.sfxPlay('sacudida', 'pico');
      }
      return;
    }
    // Se sacude en el borde: las plumas infladas, tiembla y le vuelan gotas para todos lados.
    if (f % 3 === 0) {
      const ang = R() * Math.PI;
      an.emit.drop(OX + P.x, OY + P.y - 6, Math.cos(ang) * 1.1, -Math.sin(ang) * 1.1, { kind: 'splash', floor: OY + P.y + 4, life: 26 });
    }
    if (f >= B.until) {
      P.bath = null; P.mode = 'perch'; P.bathedAt = f; P.nextMove = f + 150;
      feelP(P, 'contento', 240);
      if (!talk('pico', 'pico_seco', { feel: 'contento', life: 220, chat: true })) sing(P);
      onEvent({ type: 'crew-bath-done', who: 'pico' });
    }
  }

  // ---- lo lastiman (src/game/gang.js): el manotazo de Centinela muy enojado o el rayo de Nabla ----
  // Sale de donde esté (el hombro, la mano, la cabeza de Tuerca) dando vueltas, pierde plumas, queda asustado y después
  // triste un buen rato (la cabeza gacha, no canta). La lealtad la baja la pandilla.
  function hurtPico(source) {
    const P = crew.pico, f = an.frame;
    if (!P || P.away) return false;
    if (an.active && an.active.cookie) { an.active.cookie.held = null; while (an.active.cookie) an.biteCookie(); }   // se le cae la galletita
    for (let i = 0; i < 6; i++) {
      an.emit.drop(OX + P.x + (R() * 10 - 5), OY + P.y - 6 - R() * 6, R() * 1.2 - 0.6, -0.4 - R() * 0.5,
        { kind: 'feather', floor: OY + Math.min(196, P.y + 50), life: 90 });
    }
    if (source === 'nabla') for (let i = 0; i < 6; i++) an.emit.spark(OX + P.x, OY + P.y - 6);
    if (crew.picoHook) crew.picoHook.drop(P);
    Object.assign(P, { mode: 'perch', perch: null, hop: null, fly: null, deliverAt: 0, cookieAt: 0, report: null, bath: null, tumbleUntil: f + 40 });
    feelP(P, 'miedo', 220);
    later(220, () => { if (crew.pico === P) feelP(P, 'triste', 1300); });
    squawk(P, 'pico_golpe', 'miedo', 200);
    moveSomewhere(P, K_.agentPos(), true);
    onEvent({ type: 'crew-hurt', who: 'pico', source });
    return true;
  }
  // Mareado de tantos sacudones en el hombro del jefe (sus rabietas), se escapa (se le ve el "@" del mareo). Elige, por peso:
  //  - a otro lugar de la sala, lejos del jefe ("¡Uy, uy, uy! ¡Todo gira!");
  //  - a la cabeza de Tuerca, el refugio: chiquito, tranquilo y no patalea (más si son amigos; el hombro de Tuerca no le da
  //    lugar). Ahí se queda un rato aunque lo miren los jefes, y Tuerca lo consuela;
  //  - fuera de la sala, muy asustado (más si ya lo marearon hace poco: la segunda vez se va).
  function escapeSpin(P, ag) {
    const f = an.frame, T = cast.tuerca;
    const again = f - (P.dizzyAt ?? -1e9) < 3000;
    P.dizzyAt = f;
    Object.assign(P, { report: null, deliverAt: 0, cookieAt: 0, hop: null, lastS: null, ride: 0 });
    feelP(P, 'miedo', 300);
    an.emit.emote('@', picoHead, 70, [7, 2]);
    const opts = [['lejos', 2], ['afuera', again ? 3 : 0.8]];
    if (tuercaFree(T)) opts.push(['tuerca', stance(cast.gang, 'pico') === 'traidor' ? 3 : 1.6]);
    let to = crew.spinEscape;
    if (!to || !opts.some(o => o[0] === to)) {
      let r = R() * opts.reduce((n, o) => n + o[1], 0);
      to = opts[opts.length - 1][0];
      for (const [k, w] of opts) if ((r -= w) < 0) { to = k; break; }
    }
    onEvent({ type: 'crew-dizzy-escape', who: 'pico', to });
    // El jefe, que estaba con la rabieta, lo ve irse ("¡Volvé, Pico! ¡No era con vos!").
    if (to !== 'tuerca' && K_.centinelaAwake() && R() < 0.6) talk('centinela', 'centinela_pico_mareado', { delay: 70, life: 300 });
    P.mode = 'perch'; P.perch = null;
    if (to === 'afuera' && fleeRoom(P, 'pico_huye')) return;
    if (to === 'tuerca') {
      const right = (T.face || 1) < 0;
      const ok = flyFollow(P, () => (tuercaFree(cast.tuerca) ? K_.tuercaPerch(cast.tuerca, right) : null), () => {
        P.mode = 'tuerca';
        P.onTuerca = { right, since: an.frame, refuge: an.frame + 450 + Math.floor(R() * 300) };
        onEvent({ type: 'crew-on-tuerca', who: 'pico', refuge: true });
        talk('tuerca', 'tuerca_loro_mareado', { delay: 20, life: 700 });
      });
      if (ok) { P.fly.fast = true; squawk(P, 'pico_refugio', 'miedo', 220); return; }
    }
    squawk(P, 'pico_mareado', 'miedo', 220);
    moveSomewhere(P, ag, true);
  }
  // Se va de la sala (por la puerta más cercana): asustado (las rabietas de Centinela) o harto del maltrato (la salida).
  function fleeRoom(P, cat) {
    if (!P || P.away) return false;
    const d = nearestDoor(P);
    if (!d) return false;
    if (crew.picoHook) crew.picoHook.drop(P);
    Object.assign(P, { report: null, deliverAt: 0, cookieAt: 0, hop: null, bath: null });
    feelP(P, 'miedo', 400);
    squawk(P, cat, 'miedo', 250);
    const out = d.col < 20 ? -14 : 334, y = 8 * (d.row + 2) + 4;
    P.fledDoor = d;
    flyTo(P, d.col < 20 ? 10 : 310, y, () => {
      P.fly = { pts: [[out, y]], i: 0, follow: null, aim: { x: out, y }, replanAt: 0, then: () => {
        P.away = true; P.fled = true;
        onEvent({ type: 'crew-fled', who: 'pico' });
      } };
      P.mode = 'fly';
    });
    onEvent({ type: 'crew-flee', who: 'pico' });
    return true;
  }
  // ---- el loro amigo (se pasó del lado del agente): le da consejos, como Tuerca ----
  //  - lo saluda; vuela al mueble que tiene una pieza o una clave (el más cercano al agente) y se para arriba gritando
  //    "¡Acá! ¡Acá!"; le avisa de un robot cerca;
  //  - si está Tuerca, se le para arriba de la cabeza (Tuerca es chiquito y cabezón: su hombro no le da lugar).
  function hintFurniture(ag) {
    let best = null, bd = Infinity;
    for (const fz of cast.info.furniture) {
      if (!fz.cat || an.isGone(fz) || an.beingSearched(fz)) continue;
      const c = an.currentContent(fz);
      if (!(c < 36 || c === 0xFC || c === 0xFD)) continue;
      const d = Math.abs(8 * fz.col + 4 * fz.w - ag.cx) + 3 * Math.abs(8 * fz.floor - ag.feet);
      if (d < bd) { bd = d; best = fz; }
    }
    return best;
  }
  const tuercaFree = T => !!T && !T.hurt && !T.hidden && T.mode !== 'hide';
  function allyStep(P, ag) {
    const f = an.frame, T = cast.tuerca;
    // Un robot cerca del agente, en su piso: "¡Cuidado! ¡Robot!".
    if (!ag.dead && f % 10 === 0 && K_.ready('pico_cuidado', 600)) {
      const r = cast.robots().find(q => Math.abs(q.row - ag.row) <= 1 && Math.abs(q.x - ag.cx) < 48);
      if (r) { K_.mark('pico_cuidado'); feelP(P, 'miedo', 90); squawk(P, 'pico_cuidado', 'miedo', 160); onEvent({ type: 'crew-warn', who: 'pico' }); return true; }
    }
    // Un consejo: el mueble que tiene algo (cada tanto).
    if (!ag.dead && f >= (P.hintAt || 0)) {
      const fz = hintFurniture(ag);
      P.hintAt = f + (fz ? 900 : 1800);
      const spot = fz && perches().find(q => q.f === fz);
      if (spot) {
        P.pointing = fz;
        flyTo(P, spot.x, spot.y, () => {
          // El agente lo revisó mientras volaba y el mueble ya no está: no hay nada que mostrar (ni "¡Acá!" a la nada).
          if (an.isGone(fz)) { P.pointing = null; moveSomewhere(P, K_.agentPos()); return; }
          P.perch = spot;
          an.emit.emote('!', picoHead, 50, [7, 2]);
          feelP(P, 'contento', 200);
          squawk(P, 'pico_aca', 'contento', 300);
          onEvent({ type: 'crew-hint', who: 'pico', furniture: fz.cat });
        });
        return true;
      }
    }
    // Tuerca cerca: arriba de su cabeza.
    if (tuercaFree(T) && P.mode === 'perch' && hyp(T.x - P.x, T.y - P.y) < 140 && f >= (P.tuercaAt || 0)) {
      P.tuercaAt = f + 600;
      const right = (T.face || 1) < 0;
      flyFollow(P, () => (tuercaFree(cast.tuerca) ? K_.tuercaPerch(cast.tuerca, right) : null), () => {
        P.mode = 'tuerca'; P.onTuerca = { right, since: an.frame };
        onEvent({ type: 'crew-on-tuerca', who: 'pico' });
        if (!crew.mem.tuercaHello) { crew.mem.tuercaHello = true; talk('tuerca', 'tuerca_loro', { delay: 30, life: 300 }); }
        else if (R() < 0.5) talk('pico', 'pico_tuerca', { feel: 'contento', life: 200 });
      });
      return true;
    }
    return false;
  }

  function stepPico(P, ag) {
    const f = an.frame;
    // De qué lado está (la lealtad, en src/game/gang.js): si recién se pasó del lado del agente, lo dice.
    const side = stance(cast.gang, 'pico');
    if (side !== crew.mem.picoStance) {
      if (side === 'traidor') { later(120, () => { if (crew.pico === P) talk('pico', 'pico_cambia', { feel: 'enojado', life: 300 }); }); onEvent({ type: 'crew-turned', who: 'pico' }); }
      crew.mem.picoStance = side;
    }
    // ---- fue a buscar a Centinela: vuelve con él, en su hombro (aparecen juntos, teletransportados) ----
    if (P.away) {
      // Se escapó por un susto (src/game/emotes.js): un rato después vuelve por la misma puerta.
      if (P.fled && P.backAt && f >= P.backAt && !cast.scene && P.fledDoor) {
        const d = P.fledDoor;
        P.away = false; P.fled = false; P.backAt = 0;
        P.x = d.col < 20 ? -14 : 334; P.y = 8 * (d.row + 2) + 4;
        flyTo(P, d.col < 20 ? 18 : 302, P.y, () => { P.mode = 'perch'; P.perch = null; moveSomewhere(P, K_.agentPos()); });
        feelP(P, 'contento', 200);
        squawk(P, 'pico_regresa', 'contento', 300);
        onEvent({ type: 'emote-back', who: 'pico' });
        return;
      }
      if (P.fetching && an.active && an.active.summoned) {
        P.away = false; P.fetching = false; P.mode = 'shoulder'; P.fly = null; P.perch = null; P.side = undefined;
        const s = an.shoulderPos();
        if (s) { P.x = s.x; P.y = s.y; }
        P.deliverAt = f + 90;                         // ya en la sala: le muestra al intruso y le pide el premio
        P.nextChat = f + 400;                         // primero el soplo; después, a cantar
        onEvent({ type: 'crew-back', who: 'pico' });
      }
      return;
    }
    if (f >= P.moodUntil && P.mood !== 'neutral') P.mood = 'neutral';
    stepSong(P);
    P.hunger = Math.min(1.2, P.hunger + 0.0006);
    P.sleepy = Math.min(1.2, P.sleepy + 0.00035);
    // La cresta: según lo que siente (sorpresa y enojo, toda arriba; miedo y tristeza, aplastada).
    const want = { sorpresa: 3, enojado: 3, contento: 2, neutral: 1, miedo: 0, triste: 0 }[P.mood] ?? 1;
    if (P.mode === 'sleep') P.crest = 0; else if (f % 3 === 0) P.crest += Math.sign(want - P.crest);
    if (P.mode === 'fly') { stepFly(P, ag); return; }
    if (P.mode === 'orbit') { stepOrbit(P, ag); return; }
    // ---- liberado, en una misión (src/game/freedom.js): picotea un robot hasta desarmarlo, o a Nabla ----
    if (P.mode === 'mission') { if (!crew.missionStep || !crew.missionStep(P, ag)) { P.mode = 'perch'; P.perch = null; P.pecking = false; moveSomewhere(P, ag); } return; }
    // ---- arriba de la cabeza de un diablito (Remache, su enemigo íntimo: src/game/barra.js) ----
    if (P.mode === 'devil') { if (!crew.picoHook || !crew.picoHook.ride(P, ag)) { P.mode = 'perch'; P.perch = null; moveSomewhere(P, ag); } return; }
    // ---- en el hombro de Centinela: se mueve con él (la posición que se ve en este cuadro), mira al intruso y come la
    // galletita del premio. Si Centinela se da vuelta, salta al otro hombro. ----
    if (P.mode === 'shoulder' || P.mode === 'cookie') {
      const a = an.active;
      if (!a || a.asleep) { P.mode = 'perch'; P.perch = null; moveSomewhere(P, ag); return; }        // se durmió el jefe
      if (P.mode === 'shoulder') {
        const s = an.shoulderPos();
        if (P.side !== s.right) { if (P.side !== undefined) P.hop = { t: 0, dur: 10, dx: P.x - s.x, dy: P.y - s.y }; P.side = s.right; }
        let ox = 0, oy = 0;
        if (P.hop) {
          const q = ++P.hop.t / P.hop.dur;
          if (q >= 1) P.hop = null;
          else { ox = P.hop.dx * (1 - q); oy = P.hop.dy * (1 - q) - 5 * Math.sin(Math.PI * q); P.wing++; }
        }
        P.x = s.x + Math.round(ox); P.y = s.y + Math.round(oy);
        if (!ag.dead && !P.hop) P.face = Math.sign(ag.cx - P.x) || P.face;
        // Si al jefe le agarra una rabieta (los pisotones en el aire, src/game/android.js), se agarra fuerte y aletea, con
        // miedo ("¡Quieto, jefe!"); con dos seguidas se marea y se escapa (escapeSpin): a otro lugar, a la cabeza de
        // Tuerca o fuera de la sala.
        if (a.tantrum) {
          P.spinT = (P.spinT || 0) + SHAKE.up;
          P.flapUntil = f + 6;
          if (P.mood !== 'miedo') feelP(P, 'miedo', 120);
          if (P.spinT >= 12 && !an.busy() && K_.ready('pico_quieto', 450)) {
            K_.mark('pico_quieto');
            squawk(P, 'pico_quieto', 'miedo', 160);
            onEvent({ type: 'crew-dizzy', who: 'pico', spin: true });
          }
        } else P.spinT = Math.max(0, (P.spinT || 0) - SHAKE.down);
        if (P.spinT > SPIN_LIMIT) { P.spinT = 0; escapeSpin(P, ag); return; }
        // Si el jefe se mueve muchísimo, se marea: aletea para no caerse y le pide que se quede quieto.
        const dv = P.lastS ? hyp(s.x - P.lastS.x, s.y - P.lastS.y) : 0;
        P.lastS = { x: s.x, y: s.y };
        P.ride = (P.ride || 0) * 0.95 + (dv < 8 ? dv : 0);                                   // (cambiar de hombro no cuenta)
        if (P.ride > 30) {
          P.flapUntil = f + 12;
          if (!an.busy() && K_.ready('pico_quieto', 450)) {
            K_.mark('pico_quieto');
            feelP(P, 'miedo', 120);
            squawk(P, 'pico_quieto', 'miedo', 220);
            onEvent({ type: 'crew-dizzy', who: 'pico' });
          }
        }
        // Le muestra al intruso ("¡Allá!") y, cuando el jefe lo felicita, va por la galletita.
        if (P.deliverAt && f >= P.deliverAt && !a.teleport) {
          P.deliverAt = 0;
          P.mouthUntil = f + 14;
          talk('pico', 'pico_hombro', { feel: 'enojado', life: 400, urgent: true });
          deliver('centinela', 'pico');
          P.deliveredAt = f;
          P.cookieAt = f + 120;
        }
        if (P.cookieAt && f >= P.cookieAt && !cast.scene && !an.busy()) {
          P.cookieAt = 0;
          if (an.giveCookie()) {
            feelP(P, 'sorpresa', 60);
            later(50, () => {
              if (crew.pico !== P || P.mode !== 'shoulder') return;
              flyFollow(P, () => an.handPos(), () => {
                P.mode = 'cookie'; P.until = an.frame + 75; P.biteAt = an.frame + 15;
                // La agarra con el pico: la galletita va delante del pico mientras se la come.
                if (an.active && an.active.cookie) an.active.cookie.held = () => (crew.pico === P && P.mode === 'cookie' ? { x: P.x + P.face * 7, y: P.y - 4 } : null);
              });
            });
          }
        }
        if (f >= P.nextChat && !an.busy() && !P.hop) { P.nextChat = f + 600 + Math.floor(R() * 500); if (R() < 0.5) sing(P); else squawk(P, 'pico_hombro', null, 250, true); }
        return;
      }
      // Comiendo la galletita: parado en la pinza del jefe (se mueve con ella), a los mordiscos, y vuelta al hombro.
      const h = an.handPos();
      if (h) { P.x = h.x; P.y = h.y; P.face = h.right ? 1 : -1; }
      if (f >= P.biteAt) {
        P.biteAt = f + 22;
        an.biteCookie();
        an.emit.drop(OX + P.x + P.face * 7, OY + P.y - 4, P.face * 0.3, -0.2, { kind: 'crumb', floor: OY + P.y + 30, life: 30 });
      }
      if (!an.active.cookie || f >= P.until) {
        while (an.active && an.active.cookie) an.biteCookie();
        P.hunger = 0;
        reward(cast.gang, 'pico');
        feelP(P, 'contento', 200);
        talk('pico', 'pico_galleta', { feel: 'contento', life: 300, chat: true });
        flyFollow(P, () => an.shoulderPos(), () => { P.mode = 'shoulder'; P.side = undefined; });
      }
      return;
    }
    // ---- el amigo, arriba de la cabeza de Tuerca: se mueve con él. Mareado (refuge: hasta cuándo), es su refugio: se
    // queda aunque lo miren los jefes (sólo se recupera; no da consejos) y, cuando se le pasa, vuelve a posarse. ----
    if (P.mode === 'tuerca') {
      const T = cast.tuerca, refuge = P.onTuerca.refuge;
      if (!tuercaFree(T) || (refuge ? f >= refuge : K_.watched('pico'))) {
        if (refuge && tuercaFree(T)) feelP(P, 'contento', 90);
        P.mode = 'perch'; P.perch = null; moveSomewhere(P, ag); return;
      }
      const sp = K_.tuercaPerch(T, P.onTuerca.right);
      P.x = sp.x; P.y = sp.y; P.face = T.face || P.face;
      if (refuge) return;
      if (f >= (P.hintAt || 0) && hintFurniture(ag)) { P.mode = 'perch'; P.perch = null; allyStep(P, ag); return; }
      if (f >= P.nextChat && !an.busy()) { P.nextChat = f + 700 + Math.floor(R() * 500); if (R() < 0.5) sing(P); else talk('pico', 'pico_tuerca', { feel: 'contento', life: 200, chat: true }); }
      return;
    }
    // ---- delatando: primero grita en su lugar; después, al hombro del jefe o a buscarlo por la puerta ----
    if (P.report) {
      if (P.mode === 'wait' && f < P.reportAt) return;
      if (P.report.to === 'centinela' && K_.centinelaAwake() && an.active.tantrum && f - (P.dizzyAt ?? -1e9) < 1500) return;
      if (P.report.to === 'centinela' && K_.centinelaAwake()) {
        P.report = null;
        if (flyFollow(P, () => an.shoulderPos(), () => { P.mode = 'shoulder'; P.side = undefined; P.deliverAt = an.frame + 1; })) P.fly.fast = true;
        else fetchBoss(P);
        return;
      }
      fetchBoss(P);
      return;
    }
    // ---- bañándose o sacudiéndose ----
    if (P.mode === 'bath' || P.mode === 'shake') { stepBath(P, ag); return; }
    // ---- donde estaba posado ya no hay nada (el mueble se borró al revisarlo, se fue el ascensor): se espanta ----
    if (P.perch && perchLost(P)) {
      P.mode = 'perch';
      feelP(P, 'sorpresa', 90);
      an.emit.emote('!', picoHead, 30, [7, 2]);
      squawk(P, 'pico_sorpresa', 'miedo');
      moveSomewhere(P, ag);
      onEvent({ type: 'crew-perch-gone', who: 'pico' });
      return;
    }
    // ---- durmiendo: se despierta si se le acercan ----
    if (P.mode === 'sleep') {
      if (f >= P.until || (!ag.dead && hyp(ag.cx - P.x, ag.cy - P.y) < 30)) {
        P.mode = 'perch'; P.sleepy = 0;
        const close = !ag.dead && hyp(ag.cx - P.x, ag.cy - P.y) < 30;
        feelP(P, close ? 'miedo' : 'neutral', 120);
        if (close) { squawk(P, 'pico_despierta', 'miedo'); P.startled = f; P.nextMove = f + 20; }
        onEvent({ type: 'crew-wake', who: 'pico' });
      }
      return;
    }
    // ---- comiendo (se distrae: no ve nada) ----
    if (P.mode === 'eat') {
      if (f % 24 === 0) an.sfxPlay('migas', 'pico');
      if (f % 6 === 0) an.emit.drop(OX + P.x + P.face * 5, OY + P.y - 3, P.face * 0.3 * R(), -0.3, { kind: 'crumb', floor: OY + P.y + 1, life: 20 });
      if (f >= P.until) { P.mode = 'perch'; P.hunger = 0; feelP(P, 'contento', 150); }
      return;
    }
    // ---- posado ----
    // Ve al agente en su piso: "¡Intruso!", y vuela a avisarle al jefe; pasados 30 segundos, si lo vuelve a ver, avisa
    // otra vez. Si ya no es leal (los jefes lo maltrataron), no buchonea: delante de un jefe se calla (el jefe puede
    // notar que no colabora); sin nadie mirando, si se pasó de lado, saluda al agente y lo ayuda.
    if (P.snitched && f - (P.snitchedAt ?? f) > 1500) P.snitched = false;
    if (!P.snitched && picoSees(P, ag) && side !== 'leal') {
      P.snitched = true; P.snitchedAt = f;
      const by = K_.watched('pico');
      if (side === 'traidor' && (!by || isFree(cast.gang, 'pico'))) {          // (liberado: aunque lo miren)
        feelP(P, 'contento', 200);
        squawk(P, 'pico_amigo', 'contento', 250);
        P.hintAt = Math.min(P.hintAt || Infinity, f + 120);
        onEvent({ type: 'crew-ally', who: 'pico' });
      } else {
        feelP(P, 'triste', 300);
        talk('pico', 'pico_callado', { feel: 'triste', life: 250 });
        onEvent({ type: 'crew-silent', who: 'pico', watched: by });
        if (by) K_.offense('pico', by);
      }
      return;
    }
    // Prometió no avisar (src/game/talk.js): lo ve y se hace el distraído ("¡Pico no vio nada!").
    if (!P.snitched && picoSees(P, ag) && !an.firstWords() && quiet()) {
      P.snitched = true; P.snitchedAt = f;
      feelP(P, 'contento', 120);
      talk('pico', 'pico_promesa', { feel: 'contento', life: 200 });
      onEvent({ type: 'crew-promise', who: 'pico' });
      return;
    }
    // (mientras Centinela se presenta, nadie conoce al agente todavía: no lo delata)
    if (!P.snitched && picoSees(P, ag) && !an.firstWords()) {
      P.snitched = true; P.snitchedAt = f;
      feelP(P, 'sorpresa', 90);
      an.emit.emote('!', picoHead, 40, [7, 2]);
      P.crest = 3; P.flapUntil = f + 10; P.mouthUntil = f + 14;
      talk('pico', 'pico_delata', { feel: 'enojado', life: 700, urgent: true });
      P.report = { to: K_.centinelaAwake() ? 'centinela' : 'door' };      // al jefe; si no está, a buscarlo
      P.deliveredAt = f;
      P.reportAt = f + 8;
      P.mode = 'wait';
      onEvent({ type: 'crew-saw', who: 'pico' });
      return;
    }
    if (P.mode === 'wait') { if (f >= P.reportAt) P.mode = 'perch'; else return; }
    // Ve a Tuerca (cerca y en su plataforma) dándole una pista al agente: la repite a los gritos (los loros repiten todo).
    const T = cast.tuerca;
    if (T && !T.hurt && f - T.helpedAt < 40 && !P.repeated && picoSeesPoint(P, T.x, T.y) && K_.ready('pico_secreto', 900)) {
      P.repeated = true;
      K_.mark('pico_secreto');
      feelP(P, 'contento', 120);
      squawk(P, 'pico_secreto', 'contento');
      onEvent({ type: 'crew-repeat', who: 'pico' });
    }
    // Se le vienen encima: se enoja y se va volando a otro mueble.
    if (!ag.dead && hyp(ag.cx - P.x, ag.cy - P.y) < 18 && f - P.startled > 120) {
      P.startled = f;
      feelP(P, 'enojado', 120);
      squawk(P, 'pico_enojado', 'enojado');
      moveSomewhere(P, ag);
      return;
    }
    // Las bromas a su enemigo íntimo (Remache, src/game/barra.js): robarle la gorra, pararse en su cabeza.
    if (crew.picoHook && crew.picoHook.idle(P, ag)) return;
    // El amigo: consejos, avisos y la cabeza de Tuerca.
    if (side === 'traidor' && (!K_.watched('pico') || isFree(cast.gang, 'pico')) && allyStep(P, ag)) return;
    // Ve una bañera: ¡al agua! (si hace rato que no se baña).
    if (f - P.bathedAt > 1500 && P.hunger < 1 && P.sleepy < 1) {
      const t = seenTub(P);
      if (t && !P.bathAt) P.bathAt = f + 30 + Math.floor(R() * 60);
      if (t && P.bathAt && f >= P.bathAt) { P.bathAt = 0; if (goBathe(P, t)) return; }
      if (!t) P.bathAt = 0;
    }
    // Hambre y sueño: se distrae.
    if (P.hunger >= 1 && P.perch && P.perch.f) {
      P.mode = 'eat'; P.until = f + 150 + Math.floor(R() * 100);
      if (R() < 0.6) talk('pico', 'pico_come', { feel: 'contento', life: 150, chat: true });
      onEvent({ type: 'crew-eat', who: 'pico' });
      return;
    }
    if (P.sleepy >= 1) {
      P.mode = 'sleep'; P.until = f + 450 + Math.floor(R() * 300);
      onEvent({ type: 'crew-sleep', who: 'pico' });
      return;
    }
    // Canta, charla o repite lo que oye; cada tanto cambia de mueble.
    if (f >= P.nextChat && !an.busy()) {
      P.nextChat = f + 500 + Math.floor(R() * 500);
      const dice = R();
      if (P.mood === 'triste') talk('pico', 'pico_triste', { feel: 'triste', life: 250, chat: true });
      else if (dice < 0.35) {
        sing(P);
      } else if (dice < 0.65 && (K_.centinelaAwake() || cast.nabla || cast.tuerca)) talk('pico', 'pico_repite', { life: 200, chat: true });
      else talk('pico', 'pico_dice', { life: 200, chat: true });
    }
    if (f >= P.nextMove) { P.nextMove = f + 500 + Math.floor(R() * 600); moveSomewhere(P, ag); }
  }
  // A otro lugar donde posarse (siempre sobre algo dibujado: si no hay ninguno lejos del agente, cualquiera). Prefiere lo
  // alto (los muebles) y, si hace rato que no se baña, a veces cerca de una bañera (para verla).
  function moveSomewhere(P, ag, awayFromBoss = false) {
    const all = perches().filter(p => hyp(p.x - P.x, p.y - P.y) > 30);
    let ps = all.filter(p => ag.dead || hyp(p.x - ag.cx, p.y - ag.cy) > 40);
    const s = awayFromBoss && an.shoulderPos();
    if (s) { const far = ps.filter(p => hyp(p.x - s.x, p.y - s.y) > 70); if (far.length) ps = far; }
    if (!ps.length) ps = all.length ? all : perches();
    if (!ps.length) return false;
    const t = an.frame - P.bathedAt > 1500 ? tubs()[0] : null;
    const nearTub = t && ps.filter(p => p.f === t || (K_.segAt(p.x, p.floor) && K_.segAt(p.x, p.floor) === K_.segAt(8 * t.col + 4 * t.w, 8 * t.floor - 1)
      && Math.abs(p.x - (8 * t.col + 4 * t.w)) < PICO_SIGHT - 10));
    const high = ps.filter(p => p.f);
    const from = nearTub && nearTub.length && R() < 0.5 ? nearTub : high.length && R() < 0.7 ? high : ps;
    const p = from[Math.floor(R() * from.length)];
    flyTo(P, p.x, p.y, () => { P.perch = p; });
    return true;
  }
  // El canto (mejorado): un trino de canario, el "piropo" (silbido de dos tonos y un gorjeo), una melodía silbada con
  // portamento, su canto de cinco notas o el silbido. Mientras canta abre el pico al ritmo, mueve la cabeza, sube la
  // cresta y le salen notas, una por frase.
  const SONGS = [['trino', 34], ['piropo', 36], ['melodia', 80], ['canto', 30], ['silbido', 26]];
  function sing(P) {
    const [name, frames] = SONGS[Math.floor(R() * SONGS.length)];
    if (K_.muted('pico') || !an.sfxPlay(name, 'pico')) return false;
    K_.noteTalk('pico', 0.5);
    P.song = { name, until: an.frame + frames, next: an.frame };
    P.mouthUntil = an.frame + frames;
    feelP(P, 'contento', frames + 120);
    if (R() < 0.35) talk('pico', 'pico_canta', { feel: 'contento', life: 250, delay: frames + 10, chat: true });
    onEvent({ type: 'crew-sing', who: 'pico', song: name });
    return true;
  }
  function stepSong(P) {
    if (!P.song || an.frame >= P.song.until) { P.song = null; return; }
    if (an.frame >= P.song.next) { P.song.next = an.frame + 12; an.emit.note(OX + P.x + P.face * 4, OY + P.y - 14, true); }
  }
  // La puerta más cercana (la de la sala, del lado del loro) y el punto para salir por ella.
  function nearestDoor(P) {
    const doors = cast.info.data.doors;
    if (!doors.length) return null;
    return doors.slice().sort((a, b) => hyp(8 * a.col - P.x, 8 * (a.row + 2) - P.y) - hyp(8 * b.col - P.x, 8 * (b.row + 2) - P.y))[0];
  }
  // Centinela no está: vuela hasta la puerta más cercana, sale de escena y lo va a buscar (vuelve con él en 15 segundos,
  // en su hombro). Si está dormido (la siesta), no lo puede despertar: protesta y se queda.
  function fetchBoss(P) {
    P.report = null;
    if (an.active) { feelP(P, 'enojado', 120); squawk(P, 'pico_enojado', 'enojado'); P.mode = 'perch'; return; }
    const d = nearestDoor(P);
    if (!d) { P.mode = 'perch'; return; }
    const out = d.col < 20 ? -14 : 334, y = 8 * (d.row + 2) + 4;
    P.fetching = true;
    flyTo(P, d.col < 20 ? 10 : 310, y, () => {
      P.fly = { pts: [[out, y]], i: 0, follow: null, aim: { x: out, y }, replanAt: 0, fast: true, then: () => {
        P.away = true;
        an.summon(d, 750, 'pico');
        onEvent({ type: 'crew-fetch', who: 'pico', door: d });
      } };
      P.mode = 'fly';
    });
    P.fly.fast = true;                                                                   // (apurado)
    onEvent({ type: 'crew-report', by: 'pico', to: 'door', about: 'agente' });
  }

  function picoGaze(P, ag) {
    const out = [];
    const dir = (x, y) => [clamp((x - P.x) / 30, -1, 1), clamp((y - (P.y - 10)) / 30, -1, 1)];
    if (!ag.dead) out.push({ key: 'agente', dir: dir(ag.cx, ag.cy), w: picoSees(P, ag) || P.mode === 'shoulder' ? 8 : 2 });
    const b = bossHere(), bp = b && bossPos(b);
    if (bp && P.mode !== 'shoulder') out.push({ key: 'jefe', dir: dir(bp.x, bp.y), w: 2 });
    if (cast.tuerca) out.push({ key: 'tuerca', dir: dir(cast.tuerca.x, cast.tuerca.y - 8), w: 1 });
    stepGaze(P.gaze, an.frame, out, P.mood === 'miedo' ? 'scared' : 'idle', an.idle(an.frame / 20, 7));
  }

  // Dibuja a Pico (P.y es la fila de las patas).
  function drawPico(frame, P, C) {
    if (P.away) return;
    const f = an.frame, tumbling = f < (P.tumbleUntil || 0), mirror = tumbling ? !!((f >> 2) & 1) : P.face < 0;   // da vueltas
    if ((P.mode === 'shoulder' || P.mode === 'cookie') && an.active && an.active.teleport && an.active.teleport.t < 55) return;   // llega con el jefe
    const sleeping = P.mode === 'sleep', eating = P.mode === 'eat' || P.mode === 'cookie', flying = P.mode === 'fly' || P.mode === 'orbit' || !!P.hop;
    const flapping = !flying && f < (P.flapUntil || 0);                                        // aletea para no caerse
    const ducking = !flying && f < (P.duckUntil || 0);                                          // le saltan por arriba: se achata
    const sad = P.mood === 'triste' && !sleeping && !flying;                                 // la cabeza gacha
    const bathing = P.mode === 'bath', shaking = P.mode === 'shake';
    const jitter = (P.mood === 'miedo' || shaking) && (f & 2) ? 1 : 0;                       // las plumas erizadas
    const bob = P.mood === 'contento' && !flying && !bathing ? Math.round(Math.sin(f / 5)) : 0;   // baila de contento
    const peck = eating ? ((f >> 3) & 1 ? 3 : 1) : P.pecking ? ((f >> 2) & 1 ? 3 : 1)      // picotea (un robot, a Nabla)
      : bathing ? ((f >> 3) & 1) * 2 : 0;                                                   // en el agua, mete la cabeza
    const left = Math.round(P.x) - 6 + jitter;
    const top = Math.round(P.y) - 12 + (sleeping ? 1 : 0) + (ducking ? 2 : 0) + (P.mode === 'fly' || P.mode === 'orbit' ? Math.round(Math.sin(P.wing / 3)) : 0);
    const rim = bathing && P.bath ? P.bath.rim : null;
    const raw = (x, y, c) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c; };
    const put = (x, y, c) => { if (rim !== null && y >= rim && K_.drawnAt(x, y)) return; raw(x, y, c); };   // en el agua: lo tapa la bañera
    const px = (cx, cy, c) => put(left + (mirror ? PICO_W - 1 - cx : cx), top + cy, c);
    const open = (f < P.mouthUntil && (!P.song || (f >> 2) & 1)) || (an.talk && an.talk.who === 'pico' && (f & 4));
    for (let y = 0; y < PICO_H; y++) for (let x = 0; x < PICO_W; x++) {
      let ch = PICO_ART[y][x];
      if (ch === '.') continue;
      if (flying && y >= 11) continue;                                                    // vuela con las patas recogidas
      if (sleeping && y >= 12) continue;                                                  // dormido, sentado
      if (ducking && y >= 11) continue;                                                   // achatado (las patas, abajo del cuerpo)
      const head = y <= 5;
      let dy = 0;
      if (head) dy = peck + bob + (sad ? 1 : 0);
      if (sleeping && head) dy = 1;
      if (ch === 'W' || ch === 'K') {
        if (sleeping || ducking || (P.gaze.closure >= 0.5)) ch = 'G';                       // ojo cerrado
        else if (ch === 'K') {
          // La pupila: hacia donde mira; excitado (enojado, sorprendido) late: grande y chica (las pupilas de los loros).
          const pin = (P.mood === 'enojado' || P.mood === 'sorpresa') && (f >> 1) & 1;
          if (pin) ch = 'W';
        }
      }
      if (ch === 'Y' && open && y === 4 && x === 10) { px(x, y + dy + 1, 0); continue; }   // pico abierto
      const k = { G: C.g1, g: C.g2, R: C.r, Y: C.y, B: C.b, W: 1, K: 0, M: C.m }[ch];
      px(x, y + dy, k);
    }
    // La pupila corrida hacia donde mira.
    if (!sleeping && P.gaze.closure < 0.5 && P.gaze.ex * P.face < -0.4) px(5, 3 + peck + bob, 0);
    // La gorra de Remache (se la robó): colgando del pico, con la visera para abajo.
    if (P.cap) {
      for (const [cx, cy, k] of [[9, 5, 'b'], [10, 5, 'h'], [11, 5, 'h'], [9, 6, 'h'], [10, 6, 'h'], [11, 6, 'h'], [12, 6, 'h'], [10, 7, 'h'], [11, 7, 'h']]) {
        px(cx, cy + peck + bob, k === 'b' ? P.cap.band : P.cap.hat);
      }
    }
    // Las alas al volar o al chapotear (arriba y abajo).
    if (flying || bathing || flapping) {
      const up = (flapping ? f >> 1 : P.wing >> 2) & 1;
      for (let i = 0; i < 4; i++) px(2 + i, up ? 6 - i : 8 + i, C.b);
    }
    // Dormido o sacudiéndose, inflado: un borde más a cada lado.
    if (sleeping || shaking) for (let y = 7; y <= 10; y++) { px(1, y, C.g1); px(9, y, C.g1); }
    // La cresta (con la sorpresa o el enojo, roja y alta).
    if (!ducking) for (const [cx, cy] of CREST[P.crest] || []) px(cx, cy + (peck + bob), P.mood === 'enojado' ? 2 : C.r);
    // El agua: ondas celestes y espuma blanca en el borde de la bañera, alrededor del loro.
    if (rim !== null) {
      for (let x = Math.round(P.x) - 10; x <= Math.round(P.x) + 10; x++) {
        if (!K_.drawnAt(x, rim)) continue;
        const w = (x * 3 + (f >> 1)) % 7;
        raw(x, rim, w === 0 ? 1 : 14);
        if (w === 3 || w === 4) raw(x, rim - 1, 14);
      }
    }
  }

  // ======================= Chaveta, el diablito =======================
  // (Lo que sigue sirve para cualquier diablito: K.who es quién es; la barra de Bulón, src/game/barra.js, usa lo mismo.)
  const alive = K => !!K && crew[K.who] === K;                                         // ¿sigue en la sala?
  // Arriba de la cabeza (o del sombrero), en la imagen: para los signos.
  const devilHead = K => () => (alive(K) ? { x: OX + Math.round(K.x), y: OY + Math.round(K.y) - 18 - Math.max(0, 2 - hatTop(K)) } : null);
  function newChaveta(ag, who = 'chaveta') {
    const nav = cast.nav;
    if (!nav.segs.length) return null;
    // Arranca en una plataforma con un mueble que de verdad lo tape (para esconderse), lejos del agente.
    const cover = s => Math.max(0, ...nav.furnitureOn[s.id].map(f => Math.max(...[8 * f.col + 8, 8 * (f.col + f.w) - 8, 8 * f.col + 4 * f.w]
      .map(x => K_.coverage(f, x, s.y)))));
    let best = null, bs = -Infinity;
    for (const s of nav.segs) {
      if (s.lift) continue;                      // (no aparece arriba de una plataforma móvil)
      const c = cover(s);
      const score = (c >= 0.7 ? 120 : nav.furnitureOn[s.id].length ? 40 : 0) + Math.min(120, Math.abs((s.x0 + s.x1) / 2 - ag.cx)) + R() * 30;
      if (score > bs) { bs = score; best = s; }
    }
    const x = (best.x0 + best.x1) / 2;
    return {
      x, y: best.y, seg: best.id, face: 1, route: [], goalSeg: best.id, goalX: x, speed: 0.7, jump: null, squash: 0, hop: null,
      legs: 'stand', moving: false, anticip: 0, nextJump: null, mode: 'idle', hidden: null, hideBehind: null, peekAt: an.frame + 80,
      mood: 'neutral', moodUntil: 0, arms: 'rub', pop: 0, reported: false, report: null, task: null, faintUntil: 0,
      nextSchem: an.frame + 200, gaze: createGaze(rng(Math.floor(R() * 2 ** 30)), an.frame), tuercaSeen: false,
      call: null, cackleUntil: 0, tail: R() * 6, who,
    };
  }
  const chavetaHead = () => (crew.chaveta ? devilHead(crew.chaveta)() : null);
  // Sólo ve lo que está en su plataforma.
  const chavetaSees = (K, ag) => { const s = agentSeg(ag); return !!s && s.id === K.seg && !K.jump; };
  function feelK(K, mood, frames) { K.mood = mood; K.moodUntil = an.frame + frames; }
  function popOut(K) {
    K.hidden = null; K.hideBehind = null; K.mode = 'idle'; K.pop = 14;
    K.hop = { t: 0, dur: 14 };
    an.sfxPlay('boing', K.who);
    an.emit.emote('!', devilHead(K), 30, [2, 7]);
    onEvent({ type: 'crew-pop', who: K.who });
  }
  // La risa malvada (histriónica): el "je-je-je" de diablito, los puños arriba, salta de la risa, la cola a los
  // latigazos y le sale un "JAJA" arriba de la cabeza; después, una frase.
  // (La risa es charla: si Centinela lo calló, no se ríe.)
  function cackle(K, cat = K.who + '_risa', { delay = 28 } = {}) {
    const f = an.frame;
    if (f < K.cackleUntil + 60 || K.faintUntil > f || K_.muted(K.who)) return false;
    K.cackleUntil = f + 70;
    feelK(K, 'malvado', 100);
    an.sfxPlay('risa_malvada', K.who);
    K_.noteTalk(K.who, 0.5);
    an.emit.emote('JAJA', devilHead(K), 50, [2, 7]);
    if (cat) talk(K.who, cat, { feel: 'malvado', delay, life: 240, chat: true });
    onEvent({ type: 'crew-laugh', who: K.who });
    return true;
  }
  // Corre a buchonear: hasta donde está el jefe (por su plataforma) y le grita. Si no hay jefe en la sala, corre a una
  // terminal y llama a Centinela; si Centinela está pero dormido, o no hay terminal, lo anota para después.
  function snitch(K, about, f0 = null) {
    const boss = bossHere();
    if (!boss) {
      if (about === 'agente' && !an.active && startCall(K)) return;
      if (an.active && an.active.asleep) talk('chaveta', 'chaveta_despierte', { feel: 'drama', life: 220 });
      else talk('chaveta', 'chaveta_espera', { life: 200, feel: 'secreto' });
      an.mind.reports.push({ by: 'chaveta', room: cast.room && cast.room.number, frame: an.frame, about });
      K.report = null;
      later(120, () => { if (crew.chaveta === K) K_.hide(K, K_.agentPos()); });
      onEvent({ type: 'crew-report', by: 'chaveta', to: 'luego', about });
      return;
    }
    const p = bossPos(boss), s = cast.nav.segs[K.seg];
    K.mode = 'report';
    K.report = { boss, about, until: an.frame + 160 };
    K_.goTo(K, K.seg, clamp(p.x, s.x0, s.x1), 1.4);
    K.face = Math.sign(p.x - K.x) || K.face;
    if (about === 'objeto' && f0) {
      const u = an.objectLineFor('falta_' + f0.was, f0.f, 'chaveta');
      if (u) K_.queue('chaveta', u, { life: 700 });
    } else if (about !== 'tuerca') talk('chaveta', 'chaveta_buchonea', { life: 700 });
  }
  const later = (frames, fn) => K_.later(frames, fn);
  // Cuando el canal de voz quede libre (para que la risa no se pise con lo que está diciendo): prueba cada 15 cuadros.
  const whenQuiet = (fn, tries = 20) => later(15, () => { if (an.busy() && tries > 0) whenQuiet(fn, tries - 1); else fn(); });

  // ---- llama a Centinela desde una terminal ($02, la terminal de seguridad de la sala) ----
  // Corre (histérico, con los brazos arriba) a la terminal más cercana a la que puede llegar, teclea, suena el timbre
  // de la llamada y se ríe: a los CALL_DELAY cuadros (10 segundos) Centinela aparece teletransportado al lado de la
  // terminal, y Chaveta corre a buchonear. Si el agente se va de la sala antes, el soplo le llega igual.
  const TERMINAL = 0x02, CALL_DELAY = 500;
  function terminalFor(K) {
    let best = null, bd = Infinity;
    for (const t of cast.info.furniture) {
      if (t.type !== TERMINAL) continue;
      const x = 8 * t.col + 12, seg = K_.segAt(x, 8 * t.floor - 1);
      if (!seg) continue;
      const r = K_.route(K.seg, seg.id);
      if (!r) continue;
      const d = Math.abs(K.x - x) + 60 * r.length + Math.abs(K.y - seg.y);
      if (d < bd) { bd = d; best = { t, seg, x: clamp(x, seg.x0, seg.x1) }; }
    }
    return best;
  }
  function startCall(K) {
    const tt = terminalFor(K);
    if (!tt) return false;
    K.mode = 'call'; K.hidden = null; K.hideBehind = null; K.task = null; K.report = null;
    K.call = { ...tt, phase: 'go', until: an.frame + 1200 };
    K_.goTo(K, tt.seg.id, tt.x, 1.6);
    feelK(K, 'contento', 150);
    onEvent({ type: 'crew-call-start', who: K.who });
    return true;
  }
  function stepCall(K, ag) {
    const f = an.frame, C = K.call;
    if (C.phase === 'go') {
      K.arms = (f >> 3) & 1 ? 'up' : 'down';                                              // corre a los gritos
      if (K.moving && f % 5 === 0) an.emit.dust(OX + K.x - K.face * 6, OY + K.y - 1, -K.face);
      const there = !K.moving && K.seg === C.seg.id && Math.abs(K.x - C.x) < 3;
      if (there) {
        C.phase = 'type'; C.until = f + 120; K.face = 1;
        an.sfxPlay('tecleo', K.who);
        talk(K.who, K.who + '_llama', { life: 500, delay: 24 });
        onEvent({ type: 'crew-typing', who: K.who });
      } else if (f > C.until || (!K.moving && !K.jump && !K.anticip)) {
        if (!K_.goTo(K, C.seg.id, C.x, 1.6) || f > C.until) {                               // no llega: lo anota
          K.call = null; K.mode = 'idle';
          an.mind.reports.push({ by: K.who, room: cast.room && cast.room.number, frame: f, about: 'agente' });
        }
      }
      return;
    }
    if (C.phase === 'type') {
      K.arms = (f >> 2) & 1 ? 'typeA' : 'typeB';
      if (f % 24 === 0 && !an.busy()) an.sfxPlay('tecleo', K.who);
      if (f >= C.until) {
        C.phase = 'wait';
        C.ringUntil = f + 200;
        an.sfxPlay('llamada', K.who);
        an.summon({ col: C.t.col + 1, row: C.t.row }, CALL_DELAY, K.who);
        whenQuiet(() => { if (alive(K) && K.call) cackle(K, K.who + '_viene'); });
        onEvent({ type: 'crew-call', who: K.who, terminal: { col: C.t.col, row: C.t.row } });
      }
      return;
    }
    // Esperando al jefe al lado de la terminal: se frota las manos (y se ríe); cuando llega, corre a buchonear.
    K.arms = f < K.cackleUntil ? ((f >> 2) & 1 ? 'cackleA' : 'cackleB') : 'rub';
    if (an.active && an.active.summoned && !an.active.teleport) {
      K.call = null; K.mode = 'idle';
      feelK(K, 'contento', 120);
      later(30, () => { if (alive(K)) (K.onBoss || (k => snitch(k, 'agente')))(K); });
      return;
    }
    if (!an.summoning && !an.active) { K.call = null; K.mode = 'idle'; }                     // no vino (se cortó)
  }

  function stepChaveta(K, ag) {
    const f = an.frame, T = cast.tuerca;
    if (f >= K.moodUntil && K.mood !== 'neutral') K.mood = 'neutral';
    if (K.pop > 0) K.pop--;
    // Señalaba un mueble que ya no está (el agente lo terminó de revisar y el juego lo borró): baja la mano (la retirada
    // del gesto, src/game/hands.js).
    if (K.pointAt && K.pointAt.f && f < (K.pointUntil || 0) && an.isGone(K.pointAt.f)) {
      K.pointUntil = Math.min(K.pointUntil, f + AIM.back);
      K.pointAt = { ...K.pointAt, f: null, until: K.pointUntil };
    }
    // Desmayado (drama): tirado un rato.
    if (K.faintUntil > f) { K.legs = 'stand'; return; }
    const side = stance(cast.gang, 'chaveta');
    if (side !== crew.mem.chavetaStance) {
      if (side === 'traidor') onEvent({ type: 'crew-turned', who: 'chaveta' });
      crew.mem.chavetaStance = side;
    }
    K_.stepWalker(K);
    if (K.jump || K.anticip) return;
    if (K.mission) return;                                // liberado, en una misión (src/game/freedom.js)
    if (K.emote) return;                                  // en un gesto (src/game/emotes.js)
    if (K.amor && crew.amorStep && crew.amorStep(K, ag)) return;   // siguiendo a Tuerca, el héroe (src/game/amor.js)
    if (K.call) { stepCall(K, ag); return; }
    const sees = chavetaSees(K, ag);
    // Lo que falta en los muebles de su plataforma (no vio cuándo se lo llevaron): ¡a buchonear!
    if (f % 30 === 0) {
      const mine = an.roomInfo(cast.room).furniture.filter(x => cast.nav.furnitureOn[K.seg].some(y => y.row === x.row && y.col === x.col));
      const gone = observe(an.mind, 'chaveta', cast.room.number, mine);
      if (gone.length && !K.report && !cast.scene && !promised()) snitch(K, 'objeto', gone[0]);
    }
    // ---- corriendo a buchonear ----
    if (K.mode === 'report' && K.report) {
      const done = !K.moving || f >= K.report.until;
      K.arms = K.face > 0 ? 'pointR' : 'pointL';
      if (done) {
        const { boss, about } = K.report;
        K.report = null;
        K.mode = 'idle';
        if (about === 'tuerca' && T && !cast.scene && !crew.mem.buchon) {
          crew.mem.buchon = true;
          K_.startScene('buchon');
          later(400, () => { if (crew.chaveta === K) cackle(K, 'chaveta_malvado'); });     // lo retaron a Tuerca: se ríe
        } else deliver(boss, 'chaveta', about);
        crew.mem.esteem[boss]++;
        // El jefe a veces lo despacha (y se lo toma muy a pecho: se desmaya) y a veces no: se ríe, malvado, y festeja.
        if (R() < 0.5) {
          if (boss === 'nabla') talk('nabla', 'nabla_chaveta', { delay: 60, life: 200 }); else talk('centinela', 'centinela_chaveta', { delay: 60, life: 200 });
          later(140, () => { if (crew.chaveta === K) faint(K); });
        } else {
          reward(cast.gang, 'chaveta');                                         // lo felicitaron: más leal
          later(80, () => {
            if (crew.chaveta !== K) return;
            feelK(K, 'contento', 180); K.hop = { t: 0, dur: 16 };
            if (!cackle(K, R() < 0.5 ? 'chaveta_festeja' : 'chaveta_risa')) talk('chaveta', 'chaveta_festeja', { feel: 'contento', life: 200, chat: true });
          });
        }
      }
      return;
    }
    // ---- los favores: vigilar un mueble o seguir al agente ----
    if (K.task && f > K.task.until) { K.task = null; if (K.mode !== 'hide') K.mode = 'idle'; }
    // Lo que vigilaba ya no está (el agente lo revisó): no queda nada que vigilar.
    if (K.task && K.task.kind === 'vigila' && K.task.f && an.isGone(K.task.f)) { K.task = null; if (K.mode !== 'hide') K.mode = 'idle'; }
    if (K.task && K.task.kind === 'vigila') {
      const s = cast.nav.segs[K.seg], fz = K.task.f;
      if (fz) K_.goTo(K, K.seg, clamp(8 * fz.col - 6, s.x0, s.x1), 0.8);
      K.arms = f < K.cackleUntil ? ((f >> 2) & 1 ? 'cackleA' : 'cackleB') : 'crossed';
      if (sees && fz && Math.abs(ag.cx - (8 * fz.col + 4 * fz.w)) < 26 && K_.ready('chaveta_vigila', 600) && !promised()) {
        K_.mark('chaveta_vigila');
        talk('chaveta', 'chaveta_vigila', { life: 120 });
        later(70, () => { if (crew.chaveta === K) snitch(K, 'agente'); });
      }
      return;
    }
    if (K.task && K.task.kind === 'sigue') {
      if (sees) { const s = cast.nav.segs[K.seg]; K_.goTo(K, K.seg, clamp(ag.cx + (K.x < ag.cx ? -34 : 34), s.x0, s.x1), 1); K.arms = K.face > 0 ? 'pointR' : 'pointL'; }
      else if (K_.ready('chaveta_pierde', 900)) { K_.mark('chaveta_pierde'); talk('chaveta', 'chaveta_drama', { feel: 'drama', life: 150 }); K.task = null; }
      return;
    }
    // ---- escondido o paseando ----
    // El agente se le viene encima: "¡No me toques! ¡Tengo contactos!" y se esconde.
    if (sees && Math.abs(ag.cx - K.x) < 14 && K_.ready('chaveta_miedo', 400)) {
      K_.mark('chaveta_miedo');
      feelK(K, 'miedo', 100);
      talk('chaveta', 'chaveta_miedo', { feel: 'miedo', life: 120 });
      K_.hide(K, ag);
      return;
    }
    // Ve al agente en su plataforma: sale de golpe y va a buchonear (una vez por visita). Si ya no es leal, no: delante
    // de un jefe se hace el distraído (y el jefe puede notar que no colabora); solo, si se pasó de lado, ayuda al agente.
    if (sees && !K.reported && side !== 'leal') {
      K.reported = true;
      const by = K_.watched('chaveta');
      if (side === 'traidor' && (!by || isFree(cast.gang, 'chaveta'))) { helpAgent(K, ag); return; }
      talk('chaveta', 'chaveta_callado', { feel: 'secreto', life: 200 });
      onEvent({ type: 'crew-silent', who: 'chaveta', watched: by });
      if (by) K_.offense('chaveta', by);
      return;
    }
    // Prometió no buchonear (src/game/talk.js): lo ve y se hace el que no vio nada.
    if (sees && !K.reported && promised()) {
      K.reported = true;
      talk('chaveta', 'chaveta_promesa', { feel: 'secreto', life: 200 });
      onEvent({ type: 'crew-promise', who: 'chaveta' });
      return;
    }
    if (sees && !K.reported) {
      K.reported = true;
      popOut(K);
      talk('chaveta', 'chaveta_sale', { life: 150 });
      later(45, () => { if (crew.chaveta === K) snitch(K, 'agente'); });
      return;
    }
    // Ve a Tuerca ayudando al agente en su plataforma: buchonea a Tuerca.
    if (T && !T.hurt && T.seg === K.seg && f - T.helpedAt < 200 && !K.tuercaSeen && bossHere()) {
      K.tuercaSeen = true;
      if (K.hidden) popOut(K);
      talk('chaveta', 'chaveta_tuerca', { life: 200 });
      later(30, () => { if (crew.chaveta === K) snitch(K, 'tuerca'); });
      return;
    }
    if (K.mode !== 'hide' && !K.moving && f >= K.nextSchem) {
      K.nextSchem = f + 400 + Math.floor(R() * 500);
      // Trama algo: se ríe solo y se esconde detrás de un mueble; con los jefes cerca, a veces los
      // adula con una reverencia de teatro.
      const boss = bossHere();
      if (boss && R() < 0.35) {
        talk('chaveta', boss === 'nabla' ? 'chaveta_elogio' : 'chaveta_jefe', { life: 200, chat: true });
        K.bowUntil = f + 70;
        if (R() < 0.5) later(90, () => talk(boss, boss === 'nabla' ? 'nabla_chaveta' : 'centinela_chaveta', { life: 200 }));
      } else {
        const laughed = R() < 0.6 && cackle(K, R() < 0.5 ? 'chaveta_risa' : 'chaveta_malvado');
        if (!laughed && R() < 0.5) talk('chaveta', 'chaveta_esconde', { feel: 'secreto', life: 150, chat: true });
        later(laughed ? 75 : 0, () => { if (crew.chaveta === K && !K.call && K.mode !== 'report') K_.hide(K, ag); });
      }
    }
    K.arms = f < (K.pointUntil || 0) ? (K.face > 0 ? 'pointR' : 'pointL') : f < (K.bowUntil || 0) ? 'bow' : f < K.cackleUntil ? ((f >> 2) & 1 ? 'cackleA' : 'cackleB')
      : K.mood === 'miedo' || K.mood === 'contento' ? 'up' : 'rub';
  }
  // Del lado del agente y sin nadie mirando: le muestra dónde hay algo ("Psst... acá hay algo. ¡No le digas al jefe!").
  function helpAgent(K, ag) {
    let best = null, bd = Infinity;
    for (const fz of cast.info.furniture) {
      if (!fz.cat || an.isGone(fz) || an.beingSearched(fz)) continue;
      const c = an.currentContent(fz);
      if (!(c < 36 || c === 0xFC || c === 0xFD)) continue;
      const d = Math.abs(8 * fz.col + 4 * fz.w - K.x) + 2 * Math.abs(8 * fz.floor - K.y);
      if (d < bd) { bd = d; best = fz; }
    }
    if (K.hidden) popOut(K);
    feelK(K, 'secreto', 200);
    if (best) {
      const s = cast.nav.segs[K.seg], fx = 8 * best.col + 4 * best.w;
      if (cast.nav.furnitureOn[K.seg].includes(best)) K_.goTo(K, K.seg, clamp(fx - 10 * Math.sign(fx - K.x || 1), s.x0, s.x1), 1);
      K.face = Math.sign(fx - K.x) || K.face;
      K.pointUntil = an.frame + 120; K.pointAt = { x: fx, y: 8 * best.row + 4, until: an.frame + 120, f: best };
    }
    talk(K.who, K.who + '_ayuda', { feel: 'secreto', life: 250, about: best });
    onEvent({ type: 'crew-help', who: K.who, furniture: best && best.cat });
  }
  function faint(K) {
    K.faintUntil = an.frame + 110;
    K.cackleUntil = 0;
    feelK(K, 'drama', 160);
    crew.mem.scolded++;
    talk('chaveta', 'chaveta_drama', { feel: 'drama', life: 200 });
    onEvent({ type: 'crew-drama', who: 'chaveta' });
  }
  // Los favores que le encargan en las escenas.
  cast.extra.acts.vigila = () => {
    const K = crew.chaveta;
    if (!K || K.call) return;
    const ag = K_.agentPos(), list = cast.nav.furnitureOn[K.seg];
    const alive = list.filter(x => !an.isGone(x));
    const fz = alive.length ? alive.slice().sort((a, b) => Math.abs(8 * a.col - ag.cx) - Math.abs(8 * b.col - ag.cx))[0] : null;
    K.task = { kind: 'vigila', f: fz, until: an.frame + 900 };
    K.hidden = null; K.mode = 'guard';
    onEvent({ type: 'crew-favor', who: 'chaveta', favor: 'vigila' });
  };
  cast.extra.acts.sigue = () => {
    const K = crew.chaveta;
    if (!K || K.call) return;
    K.task = { kind: 'sigue', until: an.frame + 700 };
    K.hidden = null; K.mode = 'follow';
    onEvent({ type: 'crew-favor', who: 'chaveta', favor: 'sigue' });
  };

  function chavetaGaze(K, ag, extra = []) {
    const c = { x: K.x, y: K.y - 8 }, out = [];
    const dir = (x, y) => [clamp((x - c.x) / 40, -1, 1), clamp((y - c.y) / 30, -1, 1)];
    if (chavetaSees(K, ag)) out.push({ key: 'agente', dir: dir(ag.cx, ag.cy), w: 6 });
    for (const e of extra) out.push({ key: e.key, dir: dir(e.x, e.y), w: e.w });
    const b = bossHere(), bp = b && bossPos(b);
    if (bp) out.push({ key: 'jefe', dir: dir(bp.x, bp.y), w: 3 });                     // siempre pendiente del jefe
    if (cast.tuerca && cast.tuerca.seg === K.seg) out.push({ key: 'tuerca', dir: dir(cast.tuerca.x, cast.tuerca.y - 8), w: 3 });
    if (K.call) out.push({ key: 'terminal', dir: dir(K.call.x, K.call.seg.y - 30), w: 4 });
    if (!out.length) out.push({ key: 'nada', dir: [K.face * 0.6, 0], w: 1 });
    stepGaze(K.gaze, an.frame, out, K.mood === 'miedo' ? 'scared' : 'idle', an.idle(an.frame / 25, 8));
  }

  // La pantalla de la terminal mientras llama: titila (rojo y amarillo) con un "!" y le salen ondas de llamada.
  function drawCall(frame, K) {
    const C = K.call;
    if (!C || C.phase === 'go') return;
    const f = an.frame, x0 = 8 * C.t.col, y0 = 8 * C.t.row, on = (f >> 3) & 1;
    const put = (x, y, c) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c; };
    for (let y = y0 + 3; y <= y0 + 7; y++) for (let x = x0 + 8; x <= x0 + 15; x++) put(x, y, on ? 2 : 7);
    for (const y of [y0 + 3, y0 + 4, y0 + 5, y0 + 7]) { put(x0 + 11, y, on ? 7 : 2); put(x0 + 12, y, on ? 7 : 2); }
    if (C.phase === 'type' || f < (C.ringUntil || 0)) {
      const cx = x0 + 12, cy = y0 - 1;
      for (const r of [3, 6, 9]) {
        if (((f >> 2) % 3) * 3 + 3 < r) continue;
        for (let k = -4; k <= 4; k++) { const a = k / 4 * 1.1; put(Math.round(cx + Math.sin(a) * r), Math.round(cy - Math.cos(a) * r * 0.7), 7); }
      }
    }
  }

  // Dibuja a un diablito (los muebles lo tapan donde tienen dibujo, como a Tuerca): src/game/devil-art.js.
  const drawOne = (frame, K, C) => drawDevil(frame, K, C, { f: an.frame, OX, OY, W, base: vic.frame, bg: vic.regs[0x21] & 15,
    peek: K.hidden ? K_.peekAmount(K) : 0, talking: !!(an.talk && an.talk.who === K.who) });

  // ======================= en la sala =======================
  let colors = null;
  cast.extra.enter.push((room, ag) => {
    const bg = vic.regs[0x21] & 15, first = list => list.find(k => k !== bg) ?? list[0];
    colors = {
      pico: { g1: first([5, 13, 7]), g2: first([13, 7, 5]), r: first([2, 10, 8]), y: first([7, 8, 15]), b: first([6, 14, 4]), m: first([12, 15, 11]) },
      chaveta: devilColors('chaveta', bg),
    };
    crew.room = room.number;
    spots = null;                                     // los lugares para posarse, sobre el dibujo de esta sala
    crew.pico = cast.hosts.pico && cast.hosts.pico.has(room.number) ? newPico(ag) : null;
    crew.chaveta = cast.hosts.chaveta && cast.hosts.chaveta.has(room.number) ? newChaveta(ag) : null;
    if (crew.chaveta) K_.hide(crew.chaveta, ag);
    if (crew.pico || crew.chaveta) onEvent({ type: 'crew-here', room: room.number, pico: !!crew.pico, chaveta: !!crew.chaveta });
  });
  cast.extra.leave.push(() => {
    const P = crew.pico, K = crew.chaveta;
    if (P && P.fetching) an.mind.reports.push({ by: 'pico', room: crew.room, frame: an.frame, about: 'agente' });
    if (K && K.call) an.mind.reports.push({ by: 'chaveta', room: crew.room, frame: an.frame, about: 'agente' });
    crew.pico = null; crew.chaveta = null;
  });
  cast.extra.here.push(() => !!(crew.pico || crew.chaveta));
  // La pandilla: dónde está cada uno (si se lo puede alcanzar), cómo se lastima, cómo se va, cómo se agacha y el gesto
  // de enojo.
  cast.extra.memberAt.pico = () => { const P = crew.pico; return P && !P.away ? { x: P.x, y: P.y - 6, feet: P.y, mood: P.mood, flying: P.mode === 'fly' || P.mode === 'orbit' } : null; };
  cast.extra.memberAt.chaveta = () => { const K = crew.chaveta; return K && K.faintUntil <= an.frame ? { x: K.x, y: K.y - 8, feet: Math.round(K.y), mood: K.mood } : null; };
  cast.extra.hurt.pico = source => hurtPico(source);
  cast.extra.hurt.chaveta = source => {
    const K = crew.chaveta, f = an.frame;
    if (!K || K.faintUntil > f) return false;
    Object.assign(K, { call: null, report: null, task: null, hidden: null, hideBehind: null, mode: 'idle', cackleUntil: 0, faintUntil: f + 80 });
    if (source === 'nabla') for (let i = 0; i < 6; i++) an.emit.spark(OX + K.x, OY + K.y - 8);
    feelK(K, 'miedo', 220);
    later(220, () => { if (crew.chaveta === K) feelK(K, 'drama', 600); });
    talk('chaveta', 'chaveta_golpe', { feel: 'drama', life: 220 });
    onEvent({ type: 'crew-hurt', who: 'chaveta', source });
    return true;
  };
  cast.extra.exit.pico = () => fleeRoom(crew.pico, 'pico_se_va');
  cast.extra.exit.chaveta = () => { const K = crew.chaveta; if (K) K_.hide(K, K_.centinelaPos() || K_.agentPos()); };
  cast.extra.scare.pico = frames => { const P = crew.pico; if (P) feelP(P, 'miedo', frames + 30); };
  cast.extra.scare.chaveta = frames => { const K = crew.chaveta; if (K) feelK(K, 'miedo', frames + 30); };
  cast.extra.duck.pico = frames => { const P = crew.pico; if (P && !P.away && P.mode !== 'fly') P.duckUntil = an.frame + frames; };
  cast.extra.duck.chaveta = frames => {
    const K = crew.chaveta;
    if (K && K.faintUntil <= an.frame) { if (an.frame >= (K.duckUntil || 0)) K.duckAt = an.frame; K.duckUntil = an.frame + frames; feelK(K, 'miedo', frames + 10); }
  };
  cast.extra.feel.pico = (mood, frames) => { const P = crew.pico; if (P && !P.away) feelP(P, mood, frames); };
  cast.extra.feel.chaveta = (mood, frames) => { const K = crew.chaveta; if (K && K.faintUntil <= an.frame) feelK(K, mood === 'triste' ? 'drama' : mood, frames); };
  // Chaveta saltando (por si pasa por arriba de otro, que se agacha: src/game/cast.js, stepJumps).
  cast.extra.jumpers.push(() => { const K = crew.chaveta; return K && K.jump ? [{ who: 'chaveta', x: K.x, y: K.y, ya: K.jump.ya, skip: null }] : []; });
  cast.extra.gesture.pico = () => {
    const P = crew.pico;
    if (!P || P.away) return;
    feelP(P, 'enojado', 150); P.flapUntil = an.frame + 30;
    an.emit.emote('#@$%!', picoHead, 50, [2, 7]);
    squawk(P, 'pico_salto', 'enojado', 200);
  };
  cast.extra.gesture.chaveta = () => {
    const K = crew.chaveta;
    if (!K) return;
    K.fistUntil = an.frame + 40; K.hop = { t: 0, dur: 10 };
    an.emit.emote('#@$%!', chavetaHead, 50, [2, 7]);
    talk('chaveta', 'chaveta_salto', { feel: 'drama', life: 200 });
  };
  // Para hablar en las escenas: despierto (Pico, sin comer ni haberse ido).
  cast.extra.present.pico = () => !!(crew.pico && !crew.pico.away && crew.pico.mode !== 'sleep');
  cast.extra.present.chaveta = () => !!(crew.chaveta && crew.chaveta.faintUntil <= an.frame);
  // Para la memoria (quién vio lo que hizo el agente): Pico atento (ni comiendo ni durmiendo); Chaveta, si el agente
  // está en su plataforma.
  an.present.pico = () => !!(crew.pico && picoSees(crew.pico, K_.agentPos()));
  an.present.chaveta = () => !!(crew.chaveta && chavetaSees(crew.chaveta, K_.agentPos()));
  an.where.pico = () => (crew.pico && !crew.pico.away && K_.showing() ? { x: crew.pico.x, y: crew.pico.y - 8 } : null);
  an.where.chaveta = () => (crew.chaveta && K_.showing() ? { x: crew.chaveta.x, y: crew.chaveta.y - 8 } : null);

  cast.extra.steps.push(ag => {
    const P = crew.pico, K = crew.chaveta;
    if (P) { picoGaze(P, ag); stepPico(P, ag); }
    if (K && !K_.napStep(K)) { chavetaGaze(K, ag); stepChaveta(K, ag); }      // (dormido por la siesta: src/game/cast.js)
  });
  cast.extra.draws.push((frame, layer) => {
    if (!colors) return;
    if (layer === 'back' && crew.chaveta) { drawCall(frame, crew.chaveta); drawOne(frame, crew.chaveta, colors.chaveta); }
    if (layer === 'front' && crew.pico) drawPico(frame, crew.pico, colors.pico);
  });
  cast.extra.sleepers.push(() => (crew.pico && crew.pico.mode === 'sleep' && !crew.pico.away
    ? [{ x: OX + Math.round(crew.pico.x) + 3, y: OY + Math.round(crew.pico.y) - 16 }] : []));
  cast.extra.sleepers.push(() => (crew.chaveta && crew.chaveta.asleep
    ? [{ x: OX + Math.round(crew.chaveta.x) + 5, y: OY + Math.round(crew.chaveta.y) - 17 }] : []));

  // Lo que pasa en la sala (los mismos avisos que reciben los otros).
  an.listeners.push(what => {
    if (!cast.room) return;
    const P = crew.pico, K = crew.chaveta, ag = K_.agentPos();
    if (what === 'piece' || what === 'code') {
      // El loro lo ve llevarse algo: "¡Se la llevó! ¡Rraa!". Si estaba comiendo o durmiendo y el jefe está, lo reta.
      const sf = an.lastSearch;
      if (P && sf && picoSeesPoint(P, 8 * sf.col + 4 * sf.w, 8 * sf.floor - 1)) { feelP(P, 'enojado', 120); squawk(P, 'pico_falta', 'enojado'); }
      else if (P && !P.away && ['eat', 'sleep', 'bath', 'shake'].includes(P.mode) && K_.centinelaAwake() && crew.rand() < 0.7) {
        talk('centinela', 'centinela_pico', { delay: 60, life: 250, then: () => { if (crew.pico) feelP(crew.pico, 'triste', 300); } });
        onEvent({ type: 'crew-scold', who: 'pico' });
      }
      // Chaveta lo ve llevarse algo de su plataforma: corre a buchonear con el nombre del mueble.
      if (K && an.present.chaveta() && !K.report && an.lastSearch && !promised()) {
        const fz = cast.info.furniture.find(x => x.row === an.lastSearch.row && x.col === an.lastSearch.col);
        if (fz) snitch(K, 'objeto', { f: fz, was: what === 'piece' ? 'pieza' : 'clave' });
      }
    }
    // El agente se murió: el diablito se ríe a carcajadas.
    if (what === 'death' && K) whenQuiet(() => { if (crew.chaveta === K && !cackle(K, 'chaveta_risa')) talk('chaveta', 'chaveta_risa', { life: 150 }); });
    void ag;
  });

  // Las escenas de la familia (src/game/cast.js, chooseScene).
  cast.extra.scenes.push(() => {
    const has = w => K_.present(w), M = crew.mem, V = cast.visit;
    const C = has('centinela'), N = has('nabla'), T = has('tuerca'), P = has('pico'), K = has('chaveta');
    if (N && C && (K || P || T) && !M.reunion) { M.reunion = true; return 'reunion'; }
    if (P && T && V.hints > 0 && !M.loroRepite) { M.loroRepite = true; return 'loro_repite'; }
    if (K && C && M.esteem.centinela >= 2 && !M.ascenso) { M.ascenso = true; return 'ascenso'; }
    if (K && N && !M.besamanos && crew.rand() < 0.5) { M.besamanos = true; return 'besamanos'; }
    if (K && C && crew.rand() < 0.4) return 'favor';
    if (K && N && crew.rand() < 0.4) return 'favor_nabla';
    if (N && C && (P || T) && !M.omerta && crew.rand() < 0.4) { M.omerta = true; return 'omerta'; }
    return null;
  });

  installBarra({
    m, an, cast, crew, onEvent, R, talk, deliver, bossHere, bossPos, agentSeg, later, whenQuiet, alive,
    newDevil: newChaveta, devilHead, devilSees: chavetaSees, devilGaze: chavetaGaze, popOut, cackle, startCall, stepCall,
    drawCall, drawOne, helpAgent, feelK, colorsFor: () => colors,
    pico: { flyTo, flyFollow, feelP, squawk, moveSomewhere, picoSeesPoint, picoHead, perches, fleeRoom, sing },
  });

  // Para las tarjetas de liberar (src/game/freedom.js): volar, graznar, sentir, volver a un lugar, señalar, esconderse.
  crew.kit = { flyTo, flyFollow, squawk, feelP, feelK, moveSomewhere, picoHead, talk, popOut, picoEmote };   // (picoEmote: src/game/emotes.js)
  // Para las pruebas.
  crew.snitch = () => crew.chaveta && snitch(crew.chaveta, 'agente');
  crew.faint = () => crew.chaveta && faint(crew.chaveta);
  crew.cackle = (cat = 'chaveta_risa') => crew.chaveta && cackle(crew.chaveta, cat);
  crew.colors = () => colors;
  crew.call = () => crew.chaveta && startCall(crew.chaveta);
  crew.sing = () => crew.pico && sing(crew.pico);
  crew.eat = () => { const P = crew.pico; if (P) { P.hunger = 1.1; P.mode = 'perch'; } };
  crew.sleep = () => { const P = crew.pico; if (P) { P.sleepy = 1.1; P.mode = 'perch'; } };
  crew.blink = who => { const X = crew[who]; return X && blinkGaze(X.gaze, an.frame, { double: true }); };
  return crew;
}
