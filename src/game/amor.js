// El amor de Tuerca (modificación pedida por el usuario: NO es parte del juego original). El pedido: "Tuerca está
// enamorado de la chica de la banda. Al principio ella lo rechaza pero a medida que interactúan de a poco va ganando su
// corazón [...] en un momento que le declare su amor, que no le corresponda, se ponga triste [...] que él la salva de
// Nabla o del Centinela [...] las preguntas cuando le hablás, que algún otro personaje se ponga celoso [...] que se
// persigan entre ellos, que interactúen, que tengan emoción"; después: "que Tuerca le agarre coraje y la defienda a la
// chica y quede como héroe ante ella [...] que después guíe a los demás" y "Tuerca empieza siendo tímido, porque le
// cuesta declarar sus emociones. Hacé que los personajes demuestren emociones con los ojitos".
//
// La chica de la banda es Clavija (src/game/barra.js), la estratega coqueta que maneja a todos. La historia, en pasos
// (escenas de tools/android/lines.json, castScenes amor_*), cuando Tuerca y Clavija están en la misma sala:
//  1. El flechazo: la ve y se le prende la lucecita; ella ni lo registra.
//  2. El cortejo, tímido: la mira de reojo y baja la vista si ella lo mira, le regala una arandela lustrada o una flor
//     de cable, le recita un poema que no rima, le canta una cancioncita de "bip", la sigue por la sala (y ella se le
//     escapa). Ella se ríe, pero de a poco le cae bien (el cariño sube, hasta un tope: sin un gesto grande no es amor).
//  3. La declaración: con coraje suficiente (lo junta en cada intento y con lo que le dice el agente) se le declara...
//     después de dar mil vueltas. Ella le dice que no. Se le parte el corazón, llora y se esconde detrás de un mueble.
//  4. El momento oscuro: triste ("soy una tuerca nomás"); el agente lo puede consolar y animar.
//  5. El rescate (el gran gesto): Nabla le apunta el rayo a Clavija (o Centinela la quiere castigar) y Tuerca, el que
//     siempre se escondía, se planta delante: "¡A ella no!". El rayo le da a él, que aguanta chamuscado; Nabla, por
//     primera vez, retrocede (y Centinela se queda sin palabras). Clavija lo mira con otros ojos y le da un beso.
//  6. El sí: ya enamorada, es ella la que baja la vista por primera vez; se ponen de novios y juegan a la mancha.
//  7. El líder: el héroe junta coraje para hablarles a todos ("Nabla no nos cuida: nos castiga") y los guía hasta lo
//     que el agente necesita; los que lo siguen se pasan del lado del agente. De ahí en más, donde estén, los guía.
// En el medio, los celos: Remache (que también suspira por Clavija) lo vigila y lo corre por la sala, hasta que Tuerca
// se le planta; Tuerca echa vapor cuando Clavija le coquetea a otro; al final ella también se pone celosa, y Chaveta, el
// que busca estatus, le tiene envidia al héroe. Después del rescate la barra ya no lo molesta (ahora es el héroe), y
// Tuerca va a todas las salas en las que está ella.
//
// Lo que se leyó (fuentes en el README) y cómo se usa:
//  - Las comedias románticas: los siete pasos de Billy Mernit y los elementos de siempre (el encuentro, las señales de
//    atracción, la fricción cómica, la ruptura o el momento oscuro, el gran gesto y la reconciliación).
//  - La commedia dell'arte: el criado que suspira por la criada astuta, que se burla de él (Arlequín y Colombina).
//  - Cyrano de Bergerac: el que le presta las palabras al enamorado que se traba. Acá, el agente le da consejos.
//  - El estatus de Keith Johnstone ("Impro"): el de estatus bajo baja la vista, cede el lugar y pide perdón; la escena se
//    vuelve interesante cuando el estatus cambia. En el rescate, el más chico se planta delante del más poderoso.
//  - El héroe a pesar suyo (Campbell y Vogler): la negativa a la llamada (no se anima), el mentor (el agente), la prueba
//    (el rayo) y el regreso con lo ganado: los demás lo siguen. El poder de referencia (French y Raven): se sigue al que
//    se admira, no al que castiga.
//  - La timidez: los tímidos miran menos a los ojos (más abajo de los ojos) y sostienen menos la mirada; el conflicto
//    entre acercarse y alejarse. Las señales del cortejo (Monica Moore; los estudios de citas rápidas): miradas cortas
//    que se repiten, la mirada mutua de los enamorados, la postura que se abre hacia el otro.
//  - Los celos (Buss; Dijkstra y Buunk): se disparan ante un rival y van de la vigilancia a la agresión.
//
// Las emociones con los ojitos (los dibujos: src/game/cast.js para Tuerca, src/game/devil-art.js para los diablitos):
//  - enamorado: ojos de corazón que laten (rojo y rosa), los cachetes colorados y corazoncitos que salen flotando;
//  - tímido: el párpado a media asta, la mirada al piso; cada tanto una mirada cortita hacia ella y, si ella lo mira
//    justo, la baja de golpe, se pone colorado y le salta una gotita; las manitos juntas, frotándose;
//  - celoso: los ojos entrecerrados, de reojo hacia el rival, las cejas fruncidas y vapor;
//  - desamor: los ojos caídos, las cejas tristes, lágrimas y un corazón que se parte en dos;
//  - valiente: los ojos fijos y entrecerrados, las cejas firmes, la antena encendida y los brazos en jarra.
// Clavija pone los ojos en blanco cuando todavía no lo quiere, sonríe de costado cuando empieza a quererlo y, de novia,
// lo mira con ojos de corazón. Los diablitos que Clavija enamora (src/game/barra.js, smitten) también.

import { prestige, isFree, BARRA } from './gang.js';

// Los números de la historia.
export const AMOR = {
  first: 420,        // el primer paso: a tantos cuadros de estar los dos en la sala (después de la doble toma)
  every: 840,        // entre paso y paso (más hasta spread al azar)
  spread: 480,
  retry: 120,        // si no se pudo (alguien ocupado), prueba de nuevo
  cap: 0.45,         // hasta dónde llega el cariño de Clavija sin un gran gesto: le cae bien, nada más
  declare: 0.4,      // el coraje para declararse (y haberle hecho dos gestos por lo menos)
  brave: 0.55,       // el coraje para plantarse delante de Nabla o de Centinela
  afterNo: 3,        // ... o, después del rechazo, a los tantos pasos: el coraje le sale de la tristeza
  yes: 0.72,         // el cariño de Clavija para decirle que sí
  heroGain: 0.32,    // cuánto sube el cariño cuando la salva
  lead: 2,           // cuántos más de la banda tienen que estar para que los guíe
  leadDrop: 0.25,    // cuánto les baja la lealtad a la familia a los que lo siguen
  shy: 96,           // a qué distancia de ella se pone tímido (o, de novios, enamorado)
  rival: 70,         // a qué distancia de ella Remache se pone celoso de Tuerca
  rooms: 3,          // en cuántas salas se cruzan por lo menos (src/game/cast.js, pickHosts)
};
export const STAGES = ['nada', 'cortejo', 'rechazo', 'heroe', 'novios'];
// Los gestos del cortejo (tímidos).
export const COURTING = ['amor_mirada', 'amor_regalo', 'amor_poema', 'amor_cancion', 'amor_sigue'];
// Lo que deja cada paso: [cariño de Clavija, coraje de Tuerca]. (Los cambios grandes van en lo que pasa en la escena:
// el rechazo, el rescate, el sí.)
export const GAIN = {
  amor_flechazo: [0, 0.03], amor_mirada: [0.03, 0.06], amor_regalo: [0.06, 0.07], amor_poema: [0.05, 0.07],
  amor_cancion: [0.06, 0.07], amor_sigue: [0.02, 0.05], amor_declara: [0.04, 0], amor_triste: [0.03, 0.05],
  amor_celos_remache: [0.03, 0.03], amor_planta: [0.06, 0.1], amor_rescate_nabla: [0, 0.1], amor_rescate_centinela: [0, 0.1],
  amor_heroe: [0.04, 0.05], amor_heroe_mira: [0.06, 0.03], amor_si: [0.08, 0.05], amor_lider: [0, 0.08],
  amor_equipo: [0, 0.02], amor_mancha: [0.03, 0], amor_paseo: [0.03, 0], amor_celosa: [0.02, 0],
  amor_envidia: [0, 0.02], amor_remache_acepta: [0, 0.04],
};
// Los que lo siguen cuando guía (los que caminan).
export const FOLLOWERS = ['clavija', 'bulon', 'remache', 'tornillo', 'perno', 'chaveta'];
// Las preguntas de amor (src/game/talk.js): Tuerca le pide consejo al agente (sólo después de contarle que le gusta
// Clavija: es tímido) y Clavija, ya interesada, quiere saber si Tuerca habla de ella.
export const AMOR_QUESTIONS = {
  tuerca: { id: 'consejo', answers: [['verdad', 'Decile lo que sentís.'], ['valiente', 'Sé valiente: defendela.'],
    ['regalo', 'Regalale algo lindo.'], ['olvidala', 'Olvidate de ella.']] },
  clavija: { id: 'habla', answers: [['todo', 'Todo el tiempo.'], ['nunca', 'Nunca te nombra.'], ['otra', 'Habla de otra.']] },
};
// Las emociones de amor (los ojitos y la voz: src/game/android-mood.js, SPEAKER_MOODS).
export const LOVE_MOODS = ['enamorado', 'timido', 'celoso', 'desamor', 'valiente'];

const clamp01 = v => Math.max(0, Math.min(1, v));

export function createAmor() {
  return {
    stage: 'nada', love: 0.05, courage: 0.1, tries: 0, declared: 0, saved: 0, savedFrom: null, led: 0, sinceNo: 0,
    confided: false, prefer: null, jealousPending: false, count: {}, visit: null, running: null, tag: null,
    gift: null, broken: null, attackAt: 0, log: [],
  };
}

// ctx (src/game/barra.js): m, an, cast, crew, onEvent, R, talk, later, feelK, hearts, DEVILS.
export function installAmor(ctx) {
  const { m, an, cast, crew, onEvent, R, talk, later, feelK } = ctx;
  const K_ = cast.kit, { OX, OY, W, clamp, hyp } = K_;
  const A = cast.amor = createAmor();
  const g = () => cast.gang;
  m.addHook(0x38D2, () => { Object.assign(A, createAmor()); });

  // ======================= quién está =======================
  const devil = w => (w === 'chaveta' ? crew.chaveta : BARRA.includes(w) ? crew[w] : null);
  const okT = () => { const T = cast.tuerca; return !!T && !T.hurt && !T.take && !T.lift && !T.emote && !T.mission && !T.errand; };
  const okK = K => !!K && K.faintUntil <= an.frame && !K.ride && !K.rider && !K.call && !K.mission && !K.emote && !K.asleep
    && K.mode !== 'report' && !K.cover && !K.jump && !K.onto;
  const posOf = w => {
    if (w === 'tuerca') { const T = cast.tuerca; return T ? { x: T.x, y: T.y, seg: T.seg } : null; }
    const K = devil(w);
    return K ? { x: K.x, y: K.y, seg: K.seg } : null;
  };
  const bothHere = () => !!(cast.tuerca && crew.clavija && cast.room && cast.nav);
  const nablaOk = () => { const N = cast.nabla; return !!(N && !N.asleep && !N.arrive && !N.beam && !(N.respectUntil > an.frame)); };
  const centinelaOk = () => K_.centinelaAwake() && !isFree(g(), 'centinela') && !(an.active && an.active.teleport);
  function feelT(mood, frames) { const T = cast.tuerca; if (T && !T.hurt) { T.mood = mood; T.moodUntil = an.frame + frames; } }
  // Corazoncitos desde la cabeza de uno (en coordenadas de la sala).
  function heartsAt(w, n = 3) {
    const p = posOf(w);
    if (p) ctx.hearts(p.x, p.y - (w === 'tuerca' ? 16 : 14), 1, n);
  }
  const say = (w, cat, opts = {}) => (w === 'tuerca' ? K_.sayCat('tuerca', cat, { always: true, life: 200, ...opts }) : talk(w, cat, { life: 220, ...opts }));

  // ======================= caminar =======================
  // Ir a (seg, x): 'llegó', 'va' o null (no hay camino).
  function walk(X, seg, x, speed) {
    const s = cast.nav.segs[seg];
    if (!s) return null;
    x = clamp(x, s.x0, s.x1);
    if (X.seg === seg && Math.abs(X.x - x) <= Math.max(2, speed)) { X.route = []; X.goalSeg = seg; X.goalX = X.x; return 'llegó'; }
    if (X.jump || X.anticip || X.lift) return 'va';
    if (X.goalSeg === seg && Math.abs(X.goalX - x) <= 3 && (X.route.length || X.moving)) return 'va';
    return K_.goTo(X, seg, x, speed) ? 'va' : null;
  }
  // Al lado de alguien (gap píxeles, del lado en el que ya está), en su plataforma.
  function beside(p, X, gap) {
    const s = cast.nav.segs[p.seg];
    let side = Math.sign(X.x - p.x) || 1;
    if (p.x + side * gap < s.x0 || p.x + side * gap > s.x1) side = -side;
    return { seg: p.seg, x: clamp(p.x + side * gap, s.x0, s.x1) };
  }
  // La punta de su plataforma más lejos de algo (para escaparse).
  function farEnd(X, from) {
    const s = cast.nav.segs[X.seg];
    return Math.abs(s.x0 - from.x) > Math.abs(s.x1 - from.x) ? s.x0 + 4 : s.x1 - 4;
  }

  // ======================= los planes =======================
  // Lo que hace cada uno mientras dura una parte de la historia (T.amor, K.amor). Tuerca: decideTuerca
  // (src/game/cast.js) le pregunta a cast.extra.tuercaPlan; los diablitos: stepDevil (src/game/barra.js) y stepChaveta
  // (src/game/crew.js), a crew.amorStep.
  function planT(kind, opts = {}) {
    const T = cast.tuerca;
    if (!T || T.hurt) return false;
    T.amor = { kind, since: an.frame, until: an.frame + (opts.dur || 600), ...opts };
    T.act = null; T.errand = null;
    if (kind !== 'huye') { T.hidden = null; T.hideBehind = null; T.mode = 'amor'; }
    return true;
  }
  function endT() { const T = cast.tuerca; if (T && T.amor) { T.amor = null; if (T.mode === 'amor') T.mode = 'idle'; } }
  function planK(K, kind, opts = {}) {
    if (!K) return false;
    if (K.mode === 'chat' || K.mode === 'visit' || K.mode === 'flirt' || K.mode === 'chase' || K.mode === 'bully') { K.chat = null; K.visit = null; K.flirt = null; K.chase = null; }
    K.amor = { kind, since: an.frame, until: an.frame + (opts.dur || 600), ...opts };
    K.hidden = null; K.hideBehind = null; K.distracted = false;
    if (K.mode !== 'post') K.mode = 'idle';
    return true;
  }
  function endK(K) { if (K && K.amor) K.amor = null; }
  // ¿El jefe encima? (sin coraje, el miedo puede más)
  function bossNear(T) {
    const C = K_.centinelaPos(), N = cast.nabla;
    if (K_.centinelaAwake() && C && !cast.siesta && hyp(C.x - T.x, C.y - (T.y - 8)) < 64 && !isFree(g(), 'centinela')) return true;
    return !!(N && !N.asleep && hyp(N.x - T.x, N.y - (T.y - 8)) < 46 && !(N.respectUntil > an.frame));
  }
  const brave = P => ['defiende', 'planta', 'guia'].includes(P.kind) || A.stage === 'heroe' || A.stage === 'novios';

  cast.extra.tuercaPlan = (T, ag) => {
    const P = T.amor, f = an.frame;
    if (!P) return false;
    if (f > P.until) { endT(); return false; }
    if (!brave(P) && bossNear(T)) { endT(); return false; }
    const C = crew.clavija;
    switch (P.kind) {
      case 'acerca': case 'sigue': case 'espera': {
        const p = posOf(P.who || 'clavija');
        if (!p) { endT(); return false; }
        if (P.kind !== 'espera') {
          const b = beside(p, T, P.gap || 16);
          const r = walk(T, b.seg, b.x, P.speed || (P.kind === 'sigue' ? 0.95 : 0.75));
          if (r === null) { endT(); return false; }
          if (r === 'va') return true;
        }
        T.face = Math.sign(p.x - T.x) || T.face;
        return true;
      }
      case 'huye': {
        if (!P.started) { P.started = true; K_.hide(T, posOf(P.from) || K_.agentPos()); }
        return true;
      }
      case 'defiende': {
        const p = posOf('clavija');
        const N = cast.nabla, th = P.from === 'nabla' && N ? { x: N.x, y: N.y } : P.from === 'centinela' ? K_.centinelaPos() : null;
        if (!p) { endT(); return false; }
        const tx = th ? th.x + (P.from === 'centinela' ? 12 : 0) : T.x;
        const s = cast.nav.segs[p.seg], side = Math.sign(tx - p.x) || T.face || 1;
        const r = walk(T, p.seg, clamp(p.x + side * 9, s.x0, s.x1), 1.8);
        if (r === null) { endT(); return false; }
        T.eyeDir = Math.sign(tx - T.x) || side;
        if (r === 'llegó') T.face = T.eyeDir;
        if (T.mood !== 'valiente' || T.moodUntil < f + 5) feelT('valiente', 60);
        return true;
      }
      case 'planta': {
        const p = posOf(P.from || 'remache');
        T.route = []; T.goalSeg = T.seg; T.goalX = T.x;
        if (p) { T.face = Math.sign(p.x - T.x) || T.face; T.eyeDir = T.face; }
        if (T.mood !== 'valiente' || T.moodUntil < f + 5) feelT('valiente', 60);
        return true;
      }
      case 'guia': {
        const tg = P.target;
        if (!tg) { endT(); return false; }
        if (!P.arrived) {
          const r = walk(T, tg.seg, tg.x, 0.8);
          if (r === null) { endT(); return false; }
          if (r === 'va') { if (T.mood !== 'valiente') feelT('valiente', 120); return true; }
          P.arrived = f; P.until = Math.min(P.until, f + 220);
          if (tg.f) K_.pointAt(T, tg.fx, tg.fy, 160, true, tg.f);
          else T.face = Math.sign(K_.agentPos().cx - T.x) || T.face;
          say('tuerca', tg.f ? 'tuerca_amor_guia_llego' : 'tuerca_amor_guia_agente', { life: 250 });
          const fol = (P.followers || []).filter(w => devil(w));
          if (fol.length) later(60, () => { const w = fol[Math.floor(R() * fol.length)]; if (devil(w)) say(w, w + '_amor_equipo', { chat: false }); });
          onEvent({ type: 'amor-guia', at: tg.f ? 'mueble' : 'agente', followers: fol });
        }
        return true;
      }
      case 'mancha': return stepTag(T, 'tuerca');
      case 'pasea': {
        const r = walk(T, P.goal.seg, P.goal.x, 0.55);
        if (r === null || r === 'llegó') { endT(); if (C && C.amor && C.amor.kind === 'sigue') endK(C); heartsAt('tuerca', 2); return false; }
        return true;
      }
      default: endT(); return false;
    }
  };

  crew.amorStep = (K, ag) => {
    const P = K.amor, f = an.frame;
    if (!P) return false;
    if (f > P.until || K.cover || K.call || K.faintUntil > f) { endK(K); return false; }
    const T = cast.tuerca;
    const arms = () => { K.arms = K.moving ? 'down' : (ctx.DEVILS[K.who] && ctx.DEVILS[K.who].arms) || 'down'; };
    switch (P.kind) {
      case 'escapa': {
        if (!T) { endK(K); return false; }
        if (!P.x) P.x = farEnd(K, T);
        const r = walk(K, K.seg, P.x, P.speed || 1.05);
        if (r === null) { endK(K); return false; }
        // mira para atrás, de reojo, si la sigue
        if (f % 50 === 0) K.eyeAt = { who: 'tuerca', x: T.x, until: f + 26, roll: A.love < 0.2 };
        if (r === 'llegó') { K.face = Math.sign(T.x - K.x) || K.face; if (!P.stop) { P.stop = f; P.until = Math.min(P.until, f + 90); } }
        arms();
        return true;
      }
      case 'acerca': case 'sigue': case 'espera': {
        const p = posOf(P.who || 'tuerca');
        if (!p) { endK(K); return false; }
        if (P.kind !== 'espera') {
          // (los que siguen al que guía van en fila, detrás: slot 1, 2, 3...)
          let b;
          if (P.kind === 'sigue' && P.slot) {
            const s = cast.nav.segs[p.seg], back = -(T && T.moving ? Math.sign(T.goalX - T.x) || T.face : T ? T.face : 1) || -1;
            b = { seg: p.seg, x: clamp(p.x + back * (P.gap || 14) * P.slot, s.x0, s.x1) };
          } else b = beside(p, K, P.gap || 15);
          const r = walk(K, b.seg, b.x, P.speed || (P.kind === 'sigue' ? 1.0 : 0.8));
          if (r === null) { if (P.kind === 'sigue') return true; endK(K); return false; }
          if (r === 'va') { arms(); return true; }
        }
        K.face = Math.sign(p.x - K.x) || K.face;
        arms();
        return true;
      }
      case 'persigue': {
        if (!T || T.hurt) { endK(K); return false; }
        if (T.hidden) {
          endK(K); feelK(K, 'enojado', 120);
          say(K.who, K.who + '_amor_donde', { chat: true });
          return false;
        }
        const r = walk(K, T.seg, T.x, ctx.DEVILS[K.who] ? ctx.DEVILS[K.who].run : 1.4);
        if (r === null) { endK(K); say(K.who, K.who + '_amor_donde', { chat: true }); return false; }
        if (K.seg === T.seg && Math.abs(K.x - T.x) < 10) {
          // Lo alcanza: un empujón (Tuerca, al piso de cola; Remache, contento de su hazaña).
          K.fistUntil = f + 24; K.face = Math.sign(T.x - K.x) || K.face;
          T.hop = { t: 0, dur: 14 }; feelT('miedo', 160);
          if (T.amor && T.amor.kind === 'huye') endT();
          say('tuerca', 'tuerca_amor_ay', { urgent: true, life: 120 });
          feelK(K, 'contento', 120);
          const C = crew.clavija;
          if (C) { feelK(C, 'enojado', 160); C.eyeAt = { who: K.who, x: K.x, until: f + 120 }; }
          A.love = clamp01(Math.min(Math.max(A.love, AMOR.cap), A.love + 0.02));         // (le da pena: un poquito más)
          onEvent({ type: 'amor-empujon', by: K.who });
          endK(K);
          return false;
        }
        arms();
        return true;
      }
      case 'mira': {
        const p = posOf(P.who || 'tuerca');
        K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
        if (p) { K.face = Math.sign(p.x - K.x) || K.face; K.eyeAt = { who: P.who || 'tuerca', x: p.x, until: f + 10 }; }
        arms();
        return true;
      }
      case 'mancha': return stepTag(K, K.who);
      default: endK(K); return false;
    }
  };

  // ======================= la mancha (de novios) =======================
  // El que "la tiene" corre al otro; al tocarlo, la tiene el otro (un saltito, corazones y risas). El que escapa corre
  // a la punta de su plataforma.
  function startTag() {
    const T = cast.tuerca, C = crew.clavija;
    if (!T || !C) return false;
    A.tag = { it: 'clavija', until: an.frame + 660, swaps: 0, next: an.frame + 30 };
    planT('mancha', { dur: 660 }); planK(C, 'mancha', { dur: 660 });
    onEvent({ type: 'amor-mancha' });
    return true;
  }
  function stepTag(X, who) {
    const G = A.tag, f = an.frame, T = cast.tuerca, C = crew.clavija;
    if (!G || f > G.until || !T || !C) {
      if (X === T) endT(); else endK(X);
      if (G && f > G.until) { A.tag = null; heartsAt('tuerca', 2); heartsAt('clavija', 2); }
      return false;
    }
    const other = who === 'tuerca' ? C : T, otherWho = who === 'tuerca' ? 'clavija' : 'tuerca';
    if (G.it === who) {
      const r = walk(X, other.seg, other.x, who === 'tuerca' ? 1.25 : 1.3);
      if (r === null) { G.it = otherWho; G.next = f + 40; return true; }
      if (X.seg === other.seg && Math.abs(X.x - other.x) < 10 && f >= G.next) {
        G.it = otherWho; G.next = f + 50; G.swaps++;
        X.hop = { t: 0, dur: 12 }; other.hop = { t: 0, dur: 12 };
        ctx.hearts(other.x, other.y - 14, 1, 2);
        if (R() < 0.6) say(who, who + '_amor_mancha', { chat: true, life: 120 });
        onEvent({ type: 'amor-toca', who, to: otherWho });
      }
    } else {
      const x = farEnd(X, other);
      walk(X, X.seg, x, who === 'tuerca' ? 1.15 : 1.2);
    }
    if (X !== T) X.arms = X.moving ? 'down' : 'hips';
    if (X === T) feelT('contento', 30); else feelK(X, 'contento', 30);
    return true;
  }

  // ======================= lo que pasa en la historia =======================
  function rejection() {
    const T = cast.tuerca, f = an.frame;
    A.stage = 'rechazo'; A.declared++; A.sinceNo = 0; A.prefer = null;
    A.courage = clamp01(A.courage - 0.15);
    A.sadUntil = f + 1800;
    if (T) {
      feelT('desamor', 1800);
      A.broken = { t: 0, x: T.x, y: T.y - 24 };
      T.hop = { t: 0, dur: 10 };
    }
    onEvent({ type: 'amor-rechazo', courage: A.courage, love: A.love });
  }
  // La salvó (de Nabla o de Centinela): el gran gesto.
  function heroic(from) {
    const f = an.frame, T = cast.tuerca, C = crew.clavija;
    A.saved++; A.savedFrom = from;
    A.courage = clamp01(Math.max(A.courage, AMOR.brave) + 0.15);
    if (A.stage !== 'heroe' && A.stage !== 'novios') {
      A.stage = 'heroe';
      A.love = clamp01(Math.max(A.love, AMOR.cap) + AMOR.heroGain);
      // Ya no se esconde de ella: va a todas las salas en las que está Clavija (también a la de la barra).
      for (const n of cast.hosts.clavija || []) cast.hosts.tuerca.add(n);
      onEvent({ type: 'amor-heroe', from, love: A.love });
    } else A.love = clamp01(A.love + 0.1);
    prestige(g(), 'tuerca', 0.4);
    if (T) { feelT('valiente', 420); T.sootUntil = Math.max(T.sootUntil || 0, f + 500); }
    if (C) { C.eyeAt = { who: 'tuerca', x: T ? T.x : C.x, until: f + 240 }; feelK(C, 'miedo', 60); later(60, () => { if (crew.clavija === C) feelK(C, 'timido', 360); }); }
  }
  function kiss() {
    const C = crew.clavija, T = cast.tuerca, f = an.frame;
    if (!C || !T) return;
    C.face = Math.sign(T.x - C.x) || C.face;
    C.kissUntil = f + 50; C.winkUntil = f + 40;
    ctx.hearts(C.x + C.face * 5, C.y - 10, C.face, 4);
    T.blushUntil = f + 500; T.loveUntil = f + 260; T.hop = { t: 0, dur: 16 };
    feelT('enamorado', 600);
    A.love = clamp01(A.love + 0.04);
    onEvent({ type: 'amor-beso' });
  }
  function novios() {
    const T = cast.tuerca, C = crew.clavija, f = an.frame;
    if (A.stage !== 'novios') { A.stage = 'novios'; onEvent({ type: 'amor-novios', love: A.love }); }
    for (const n of cast.hosts.clavija || []) cast.hosts.tuerca.add(n);
    if (T) { feelT('enamorado', 900); T.loveUntil = f + 220; T.blushUntil = f + 600; heartsAt('tuerca', 5); }
    if (C) { feelK(C, 'enamorado', 900); C.eyeAt = { who: 'tuerca', x: T ? T.x : C.x, until: f + 300 }; heartsAt('clavija', 5); }
    A.after = 'festejo';
  }
  // Los guía: hasta un mueble que tiene algo (si no queda nada, hasta el agente); los que están lo siguen en fila y se
  // pasan del lado del agente; él sube de rango.
  function lead() {
    const T = cast.tuerca;
    if (!T) return false;
    const followers = FOLLOWERS.filter(w => { const K = devil(w); return K && okK(K); });
    const ag = K_.agentPos();
    let tg = null, best = Infinity;
    for (const fz of K_.goodies()) {
      const s = cast.nav.segs.find(sg => !sg.lift && cast.nav.furnitureOn[sg.id].some(y => y.row === fz.row && y.col === fz.col));
      if (!s || (s.id !== T.seg && !K_.route(T.seg, s.id))) continue;
      const fx = 8 * fz.col + 4 * fz.w, fy = 8 * fz.row + 4 * fz.h;
      const d = Math.abs(fx - T.x) + Math.abs(s.y - T.y);
      if (d < best) { best = d; tg = { seg: s.id, x: clamp(fx + (fx > T.x ? -14 : 14), s.x0, s.x1), f: fz, fx, fy }; }
    }
    if (!tg && !ag.dead) {
      const s = K_.segAt(ag.cx, ag.feet);
      if (s && (s.id === T.seg || K_.route(T.seg, s.id))) tg = { seg: s.id, x: clamp(ag.cx + (T.x < ag.cx ? -22 : 22), s.x0, s.x1) };
    }
    if (!tg) return false;
    planT('guia', { target: tg, dur: 1000, followers });
    followers.forEach((w, i) => planK(devil(w), 'sigue', { who: 'tuerca', gap: 13, slot: i + 1, dur: 1000 }));
    const G = g();
    for (const w of followers) if (w in G.loyalty && !isFree(G, w)) G.loyalty[w] = Math.max(0, G.loyalty[w] - AMOR.leadDrop);
    if ('tuerca' in G.loyalty && !isFree(G, 'tuerca')) G.loyalty.tuerca = Math.max(0, G.loyalty.tuerca - 0.1);
    prestige(G, 'tuerca', 0.25);
    if (!A.led) onEvent({ type: 'amor-lider', followers });
    A.led++;
    return true;
  }

  // ======================= lo que hacen en las escenas (act) =======================
  const T_ = () => cast.tuerca, C_ = () => crew.clavija, R_ = () => devil('remache');
  const acts = {
    amor_flechazo: () => {
      const T = T_(), f = an.frame;
      if (!T) return;
      T.wide = 22; T.hop = { t: 0, dur: 12 };
      later(24, () => { if (cast.tuerca === T) { feelT('enamorado', 260); T.blushUntil = an.frame + 400; heartsAt('tuerca', 4); } });
      later(280, () => { if (cast.tuerca === T && !T.hurt) feelT('timido', 400); });
      A.flechazoAt = f;
    },
    amor_timido: () => { const T = T_(); if (T) { feelT('timido', 500); T.blushUntil = an.frame + 300; } },
    amor_mira: () => { const T = T_(), C = C_(); if (T && C) { T.peekUntil = an.frame + 40; T.peekDir = Math.sign(C.x - T.x) || T.face; } },
    amor_corazones_tuerca: () => { feelT('enamorado', 320); heartsAt('tuerca', 4); },
    amor_desamor: () => { feelT('desamor', 700); A.sadUntil = Math.max(A.sadUntil || 0, an.frame + 700); },
    amor_rechazo: () => rejection(),
    amor_regalo: () => { const T = T_(); if (T) A.gift = { until: an.frame + 230 }; },
    amor_canta: () => {
      const T = T_();
      if (!T) return;
      for (let k = 0; k < 4; k++) later(k * 22, () => { if (cast.tuerca === T) an.emit.note(OX + T.x + (k & 1 ? 4 : -4), OY + T.y - 18, true); });
    },
    amor_sigue: () => { planT('sigue', { who: 'clavija', gap: 20, dur: 460 }); },
    amor_escapa: () => { const C = C_(); if (C) planK(C, 'escapa', { from: 'tuerca', dur: 460 }); },
    amor_ignora: () => {
      const T = T_(), C = C_();
      if (!T || !C) return;
      C.face = -(Math.sign(T.x - C.x) || 1);
      C.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 50, roll: true };
    },
    amor_sonrie: () => { const C = C_(); if (C) { feelK(C, 'contento', 150); C.eyeAt = { who: 'tuerca', x: C.x, until: an.frame + 90 }; } },
    clavija_mira_tuerca: () => {
      const T = T_(), C = C_();
      if (!T || !C) return;
      C.face = Math.sign(T.x - C.x) || C.face;
      C.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 140, roll: false };
    },
    clavija_ceja: () => { const C = C_(); if (C) C.browUntil = an.frame + 90; },
    clavija_espera: () => { const C = C_(); if (C) planK(C, 'espera', { who: 'tuerca', dur: 420 }); },
    clavija_acerca: () => { const C = C_(); if (C) planK(C, 'acerca', { who: 'tuerca', gap: 15, dur: 520 }); },
    clavija_timida: () => { const C = C_(); if (C) { feelK(C, 'timido', 320); C.blushUntil = an.frame + 320; } },
    clavija_beso: () => kiss(),
    clavija_celosa: () => {
      const T = T_(), C = C_();
      if (!C) return;
      feelK(C, 'celoso', 420);
      if (T) C.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 420 };
      A.jealousPending = false;
    },
    amor_novios: () => novios(),
    tuerca_acerca: () => planT('acerca', { who: 'clavija', gap: 16, dur: 620, speed: 0.75 }),
    tuerca_valiente: () => feelT('valiente', 420),
    tuerca_defiende: () => {
      const from = cast.scene && cast.scene.kind === 'amor_rescate_centinela' ? 'centinela' : 'nabla';
      planT('defiende', { who: 'clavija', from, dur: 700 });
      feelT('valiente', 700);
    },
    nabla_mira_clavija: () => {
      const N = cast.nabla, C = C_();
      if (!N || !C) return;
      N.lookAt = { until: an.frame + 240, pos: () => K_.memberAt('clavija') };
      N.angryUntil = Math.max(N.angryUntil || 0, an.frame + 240);
      feelK(C, 'miedo', 240);
    },
    nabla_apunta_clavija: () => {
      A.attackAt = an.frame;
      if (!cast.attack || !cast.attack('clavija')) {                                       // (no pudo: igual se planta)
        const T = T_();
        if (T) for (let k = 0; k < 8; k++) an.emit.spark(OX + T.x, OY + T.y - 9);
        heroic('nabla');
      }
    },
    nabla_retrocede: () => {
      const N = cast.nabla;
      if (!N) return;
      N.respectUntil = an.frame + 3600;                                                   // (no los castiga por un rato)
      N.squintUntil = an.frame + 90;
      if (N.hunt && N.hunt.target && (N.hunt.target.who === 'clavija' || N.hunt.target.kind === 'tuerca')) { N.hunt = null; N.mode = 'watch'; }
      N.planAt = 0;
    },
    centinela_enoja: () => { if (an.feel) an.feel('provoca'); const C = C_(); if (C) feelK(C, 'miedo', 300); },
    centinela_retrocede: () => { if (an.feel) an.feel('amenaza'); heroic('centinela'); },
    remache_celoso: () => {
      const K = R_(), T = T_();
      if (!K) return;
      feelK(K, 'celoso', 420); K.fistUntil = an.frame + 30;
      if (T) K.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 420 };
    },
    remache_persigue: () => {
      const K = R_();
      if (!K) return;
      planK(K, 'persigue', { who: 'tuerca', dur: 520 });
      planT('huye', { from: 'remache', dur: 520 });
      feelK(K, 'celoso', 520);
      onEvent({ type: 'amor-celos', who: 'remache' });
    },
    tuerca_planta: () => {
      const K = R_();
      planT('planta', { from: 'remache', dur: 380 });
      if (K) planK(K, 'mira', { who: 'tuerca', dur: 380 });
      feelT('valiente', 380);
      A.courage = clamp01(A.courage + 0.05);
    },
    remache_duda: () => { const K = R_(); if (K) { feelK(K, 'nervioso', 200); K.eyeAt = null; } },
    remache_triste: () => { const K = R_(); if (K) { feelK(K, 'triste', 600); endK(K); } },
    remache_desamor: () => { const K = R_(); if (K) feelK(K, 'desamor', 900); },
    remache_acepta: () => { const K = R_(); if (K) { feelK(K, 'contento', 200); K.eyeAt = null; } A.rivalOk = true; },
    chaveta_envidia: () => { const K = devil('chaveta'), T = T_(); if (K) { feelK(K, 'celoso', 300); if (T) K.eyeAt = { who: 'tuerca', x: T.x, until: an.frame + 300 }; } },
    chaveta_desmaya: () => { if (crew.faint) crew.faint(); },
    tuerca_guia: () => { if (!lead()) say('tuerca', 'tuerca_amor_guia_nada', { life: 200 }); },
    amor_mancha: () => startTag(),
    amor_paseo: () => {
      const T = T_(), C = C_();
      if (!T || !C) return;
      const s = cast.nav.segs[T.seg], x = Math.abs(s.x0 - T.x) > Math.abs(s.x1 - T.x) ? s.x0 + 8 : s.x1 - 8;
      planT('pasea', { goal: { seg: T.seg, x }, dur: 600 });
      planK(C, 'sigue', { who: 'tuerca', gap: 14, slot: 1, dur: 600 });
    },
  };
  for (const [k, fn] of Object.entries(acts)) cast.extra.acts[k] = fn;

  // ======================= el escudo (el rescate) =======================
  // Nabla le dispara a Clavija y Tuerca está defendiéndola (cerca): se tira delante; el rayo le da a él, que aguanta
  // (chispas, chamuscado, sin llorar). src/game/cast.js (fire) lo pregunta antes de lastimar a un miembro.
  cast.extra.intercept = (N, B) => {
    if (B.target !== 'clavija') return false;
    const T = cast.tuerca, C = crew.clavija;
    if (!T || T.hurt || !C || !T.amor || T.amor.kind !== 'defiende') return false;
    if (T.seg !== C.seg && hyp(T.x - B.aim.x, T.y - 8 - B.aim.y) > 40) return false;      // no llegó
    if (T.seg === C.seg) {
      const s = cast.nav.segs[T.seg], side = Math.sign(N.x - C.x) || T.face || 1;
      T.x = clamp(C.x + side * 9, s.x0, s.x1); T.route = []; T.goalSeg = T.seg; T.goalX = T.x; T.face = side;
    }
    T.hop = { t: 0, dur: 14 }; T.wide = 16;
    for (let k = 0; k < 14; k++) an.emit.spark(OX + T.x, OY + T.y - 9);
    heroic('nabla');
    N.respectUntil = Math.max(N.respectUntil || 0, an.frame + 1800);                       // (retrocede: no los castiga por un rato)
    N.squintUntil = an.frame + 90;
    // (Si no era la escena del rescate, después viene lo que se dicen.)
    if (!cast.scene || cast.scene.kind !== 'amor_rescate_nabla') A.after = 'amor_heroe';
    onEvent({ type: 'amor-escudo', by: 'nabla' });
    later(120, () => endT());
    return true;
  };
  // Después de que Tuerca se le plantó, Nabla no les dispara a él ni a Clavija por un rato (src/game/cast.js, startAttack).
  cast.extra.spare = (N, target) => N.respectUntil > an.frame && (target === 'tuerca' || target === 'clavija');
  // Las frases de las escenas de amor con lo que siente cada uno (la voz: src/game/android-mood.js).
  cast.extra.voiceFeel = who => {
    if (!cast.scene || !String(cast.scene.kind).startsWith('amor_') || who === 'tuerca') return null;
    const K = devil(who);
    return K && K.mood && K.mood !== 'neutral' ? K.mood : null;
  };

  // ======================= qué paso de la historia sigue =======================
  const fresh = key => !A.visit.did.has(key);
  function court() {
    const pool = COURTING.filter(k => k !== 'amor_sigue' || A.tries >= 1);
    if (A.prefer && pool.includes(A.prefer)) return A.prefer;
    const least = Math.min(...pool.map(k => A.count[k] || 0));
    const c = pool.filter(k => (A.count[k] || 0) === least);
    return c[Math.floor(R() * c.length)];
  }
  function nextBeat() {
    const has = w => K_.present(w);
    const others = FOLLOWERS.filter(w => w !== 'clavija' && devil(w) && okK(devil(w)));
    const rescue = () => (nablaOk() ? 'amor_rescate_nabla' : centinelaOk() ? 'amor_rescate_centinela' : null);
    const rival = () => has('remache') && devil('remache') && okK(devil('remache')) && fresh('celos');
    switch (A.stage) {
      case 'nada': return 'amor_flechazo';
      case 'cortejo': {
        if (rival() && A.tries >= 1 && R() < 0.4) return A.courage >= AMOR.brave ? 'amor_planta' : 'amor_celos_remache';
        if (fresh('declara') && A.tries >= 2 && (A.courage >= AMOR.declare || (A.prefer === 'declara' && A.courage >= AMOR.declare - 0.1))) return 'amor_declara';
        if (A.courage >= AMOR.brave && A.tries >= 2 && rescue()) return rescue();
        return court();
      }
      case 'rechazo': {
        if (A.sadUntil > an.frame && fresh('triste')) return 'amor_triste';
        if ((A.courage >= AMOR.brave || A.sinceNo >= AMOR.afterNo) && rescue()) return rescue();
        if (rival() && R() < 0.4) return A.courage >= AMOR.brave ? 'amor_planta' : 'amor_celos_remache';
        return court();
      }
      case 'heroe': {
        if (A.love >= AMOR.yes) return 'amor_si';
        if (others.length >= AMOR.lead && !A.led) return 'amor_lider';
        if (has('chaveta') && !A.count.amor_envidia) return 'amor_envidia';
        if (A.jealousPending) return 'amor_celosa';
        if (rival()) return 'amor_planta';
        return 'amor_heroe_mira';
      }
      case 'novios': {
        if (others.length >= AMOR.lead && !A.led) return 'amor_lider';
        if (A.led && others.length >= 1 && fresh('equipo')) return 'amor_equipo';
        if (has('remache') && !A.count.amor_remache_acepta) return 'amor_remache_acepta';
        if (has('chaveta') && !A.count.amor_envidia) return 'amor_envidia';
        if (A.jealousPending) return 'amor_celosa';
        return R() < 0.5 ? 'amor_mancha' : 'amor_paseo';
      }
      default: return null;
    }
  }
  const GROUP = { amor_celos_remache: 'celos', amor_planta: 'celos', amor_declara: 'declara', amor_triste: 'triste',
    amor_equipo: 'equipo', amor_heroe_mira: 'mira' };
  // Empieza un paso (si se puede): lo que deja, y si cambia la etapa.
  function begin(kind) {
    const T = cast.tuerca, C = crew.clavija;
    if (!kind || !T || !C) return false;
    let index = null;
    if (kind === 'amor_si') index = A.declared > 0 ? 0 : 1;
    if (!K_.startScene(kind, index)) return false;
    A.running = { kind, at: an.frame };
    A.count[kind] = (A.count[kind] || 0) + 1;
    A.visit.did.add(GROUP[kind] || kind);
    A.visit.beats++;
    if (kind === 'amor_flechazo' && A.stage === 'nada') A.stage = 'cortejo';
    if (COURTING.includes(kind)) { A.tries++; if (A.prefer === kind) A.prefer = null; }
    if (A.stage === 'rechazo' && kind !== 'amor_declara') A.sinceNo++;
    const [dl, dc] = GAIN[kind] || [0, 0];
    const cap = A.stage === 'heroe' || A.stage === 'novios' ? 1 : AMOR.cap;
    A.love = clamp01(Math.max(A.love, Math.min(cap, A.love + dl)));
    A.courage = clamp01(A.courage + dc);
    A.log.push({ kind, at: an.frame, stage: A.stage });
    onEvent({ type: 'amor-paso', kind, stage: A.stage, love: A.love, courage: A.courage });
    return true;
  }
  // Terminó la escena: lo que viene después (se esconde a llorar, festejan, la escena de lo que se dicen).
  function sceneEnded(R0) {
    const T = cast.tuerca;
    if (R0.kind === 'amor_declara' && A.stage === 'rechazo' && T && !T.hurt) {
      later(60, () => { if (cast.tuerca === T && !T.amor) K_.hide(T, posOf('clavija') || K_.agentPos()); });
    }
    if (A.after === 'festejo') {
      A.after = null;
      if (cast.emotes) { cast.emotes.start('tuerca', 'festejo', { quiet: true, force: true }); cast.emotes.start('clavija', 'festejo', { quiet: true, force: true }); }
    }
    // El rescate se cortó: llegó tarde (no se planta delante) y Clavija quedó lastimada.
    if (R0.kind === 'amor_rescate_nabla' && A.stage !== 'heroe' && A.stage !== 'novios') {
      A.courage = clamp01(A.courage + 0.1);
      if (T && !T.hurt) { feelT('desamor', 400); say('tuerca', 'tuerca_amor_tarde', { life: 250 }); }
    }
  }
  A.begin = begin;

  // ======================= cada cuadro =======================
  cast.extra.enter.push(() => {
    A.visit = { since: an.frame, next: an.frame + AMOR.first, did: new Set(), beats: 0, talk: new Set() };
    A.running = null; A.tag = null; A.gift = null; A.broken = null;
  });
  cast.extra.leave.push(() => { A.running = null; A.tag = null; A.gift = null; A.broken = null; });

  cast.extra.steps.push(ag => {
    if (!A.visit) return;
    const f = an.frame, T = cast.tuerca, C = crew.clavija;
    // La escena que corría terminó (o se cortó).
    if (A.running && (!cast.scene || cast.scene.kind !== A.running.kind)) { const R0 = A.running; A.running = null; sceneEnded(R0); }
    // En el rescate: si el rayo ya salió y no le dio a él, llegó tarde: lo que queda de la escena no va.
    if (A.running && A.running.kind === 'amor_rescate_nabla' && A.attackAt && f > A.attackAt + 70 && A.stage !== 'heroe' && A.stage !== 'novios' && cast.scene) {
      cast.scene.lines = cast.scene.lines.slice(0, cast.scene.i);
      A.attackAt = 0;
    }
    // Lo que viene después de un rescate de verdad (Nabla castigaba a Clavija por su cuenta).
    if (A.after === 'amor_heroe' && !cast.scene && T && C && !T.hurt && K_.startScene('amor_heroe')) { A.after = null; A.running = { kind: 'amor_heroe', at: f }; }
    if (!T || !C) return;
    stepFeelings(ag);
    defendIfNeeded();
    // Los planes vencidos (por si nadie los miró).
    if (T.amor && f > T.amor.until) endT();
    // El próximo paso de la historia.
    const V = cast.visit;
    if (f < A.visit.next || cast.scene || ag.dead || cast.siesta || an.forced || !okT() || !okK(C) || C.flirt) return;
    if (V && (!V.tuercaSaw || T.take)) return;
    if (A.visit.beats >= 6 && A.stage !== 'novios') { A.visit.next = f + AMOR.every; return; }
    const kind = nextBeat();
    if (begin(kind)) A.visit.next = f + AMOR.every + Math.floor(R() * AMOR.spread);
    else A.visit.next = f + AMOR.retry;
  });

  // Nabla le apunta a Clavija de verdad (la castiga) y Tuerca tiene coraje: corre a ponerse delante.
  function defendIfNeeded() {
    const N = cast.nabla, T = cast.tuerca;
    if (!N || !T || !okT() || A.stage === 'nada' || (T.amor && T.amor.kind === 'defiende')) return;
    const aim = N.beam && N.beam.kind === 'attack' ? N.beam.target : N.hunt && N.hunt.target && N.hunt.target.kind === 'member' ? N.hunt.target.who : null;
    if (aim !== 'clavija') return;
    if (N.respectUntil > an.frame && N.hunt) { N.hunt = null; N.mode = 'watch'; return; }
    if (A.courage < AMOR.brave && A.stage !== 'heroe' && A.stage !== 'novios') return;
    planT('defiende', { who: 'clavija', from: 'nabla', dur: 500 });
    feelT('valiente', 500);
    say('tuerca', 'tuerca_amor_defiende', { urgent: true, life: 120 });
    onEvent({ type: 'amor-defiende', from: 'nabla' });
  }

  // ======================= los ojitos (y lo que les sale de la cabeza) =======================
  function stepFeelings(ag) {
    const f = an.frame, T = cast.tuerca, C = crew.clavija;
    if (!T || !C || T.hurt) return;
    const d = hyp(C.x - T.x, C.y - T.y);
    const near = d < AMOR.shy && A.stage !== 'nada';
    const inLove = A.stage === 'heroe' || A.stage === 'novios';
    // Tuerca cerca de ella: tímido (o, de novios, enamorado); después del rechazo, el desamor le dura. (Lo que le puso
    // una escena, más largo, se respeta hasta que se le acaba: el flechazo, el beso.)
    const auto = T.mood === 'neutral' || (['timido', 'enamorado', 'desamor'].includes(T.mood) && T.moodUntil <= f + 24);
    if (near && auto && !(T.amor && ['defiende', 'planta', 'guia'].includes(T.amor.kind))) {
      const want = A.stage === 'rechazo' && A.sadUntil > f ? 'desamor' : inLove && A.stage === 'novios' ? 'enamorado' : inLove ? (f >> 7) & 1 ? 'enamorado' : 'timido' : 'timido';
      if (T.mood !== want || T.moodUntil < f + 2) { T.mood = want; T.moodUntil = f + 24; }
    } else if (!near && auto && A.stage === 'rechazo' && A.sadUntil > f) { T.mood = 'desamor'; T.moodUntil = f + 24; }
    // Las miradas cortitas del tímido: cada tanto la mira un momento y vuelve a bajar la vista.
    if (T.mood === 'timido') {
      T.peekDir = Math.sign(C.x - T.x) || T.face;
      if (f >= (T.nextPeek || 0)) { T.peekUntil = f + 12 + Math.floor(R() * 10); T.nextPeek = f + 70 + Math.floor(R() * 80); }
      // ¡Pillado! Ella lo mira justo cuando él la mira: baja la vista de golpe, colorado y con una gotita.
      if (f < (T.peekUntil || 0) && C.eyeAt && C.eyeAt.who === 'tuerca' && f < C.eyeAt.until && !C.eyeAt.roll) {
        T.peekUntil = f; T.nextPeek = f + 120; T.blushUntil = f + 220;
        an.emit.drop(OX + T.x + 6, OY + T.y - 17, 0.4, -0.7, { kind: 'sweat', floor: OY + T.y, life: 24 });
        if (K_.ready('amor_pillado', 1200)) { K_.mark('amor_pillado'); say('tuerca', 'tuerca_amor_pillado', { life: 120, chat: true }); }
        onEvent({ type: 'amor-mirada', mutua: true });
      }
    }
    // Ella lo mira de vez en cuando (más cuanto más lo quiere): al principio, los ojos en blanco; después, de costado.
    if (near && f >= (A.nextGlanceC || 0) && okK(C) && !C.amor && !C.flirt) {
      A.nextGlanceC = f + 180 + Math.floor(R() * 240);
      if (R() < 0.25 + A.love) {
        C.eyeAt = { who: 'tuerca', x: T.x, until: f + 30 + Math.floor(R() * 24), roll: A.love < 0.2 };
        if (A.stage === 'heroe' && R() < 0.5) { feelK(C, 'timido', 70); C.blushUntil = f + 90; }
        else if (A.stage === 'novios' && C.mood === 'neutral') feelK(C, 'enamorado', 160);
        else if (A.love >= 0.3 && C.mood === 'neutral') feelK(C, 'contento', 40);
      }
    }
    // De novios, cerca, ella también con ojos de corazón.
    if (A.stage === 'novios' && near && C.mood === 'neutral') feelK(C, 'enamorado', 30);
    // Remache, celoso: si Tuerca anda muy cerca de ella, lo mira feo (de reojo) y echa vapor.
    const K = devil('remache');
    if (K && okK(K) && !K.amor && A.stage !== 'nada' && !A.rivalOk && d < AMOR.rival && f % 40 === 0) {
      if (K.mood === 'neutral' || K.mood === 'celoso') { feelK(K, 'celoso', 90); K.eyeAt = { who: 'tuerca', x: T.x, until: f + 90 }; }
      if (R() < 0.12 && K_.ready('remache_amor_celoso', 1500)) { K_.mark('remache_amor_celoso'); say('remache', 'remache_amor_celoso', { chat: true }); }
    }
    // Los que miran a alguien con los ojos (eyeAt) lo siguen con la mirada.
    for (const X of [C, K, devil('chaveta')]) if (X && X.eyeAt && X.eyeAt.who) { const p = posOf(X.eyeAt.who); if (p) X.eyeAt.x = p.x; }
    // Lo que les sale de la cabeza: corazones (enamorado), lágrimas (desamor), vapor (celoso), un brillo (valiente).
    const hx = OX + T.x, hy = OY + T.y - 15;
    if (!T.hidden) {
      if (T.mood === 'enamorado' && f % 46 === 0) an.emit.drop(hx + (R() < 0.5 ? -3 : 3), hy - 3, 0.1 * (R() - 0.5), -0.35, { kind: 'heart', life: 46 });
      if (T.mood === 'desamor' && f % 28 === 0) for (const s of [-1, 1]) an.emit.drop(hx + s * 3, hy + 3, s * 0.35, -0.5, { kind: 'tear', floor: OY + T.y, life: 40 });
      if (T.mood === 'celoso' && f % 10 === 0) { T.side = -(T.side || 1); an.emit.puff(hx + T.side * 8, hy + 4, T.side, false, true); }
      if (T.mood === 'valiente' && f % 34 === 0) an.emit.spark(hx, hy - 6);
    }
    for (const X of [C, K]) {
      if (!X || X.faintUntil > f) continue;
      const x = OX + X.x, y = OY + X.y - 20;
      if (X.mood === 'enamorado' && f % 52 === 0) an.emit.drop(x, y, 0.1 * (R() - 0.5), -0.35, { kind: 'heart', life: 46 });
      if (X.mood === 'celoso' && f % 12 === 0) { X.side = -(X.side || 1); an.emit.puff(x + X.side * 8, y + 4, X.side, false, true); }
      if (X.mood === 'desamor' && f % 32 === 0) an.emit.drop(x + 3, y + 6, 0.3, -0.5, { kind: 'tear', floor: OY + X.y, life: 40 });
    }
  }

  // ======================= el coqueteo de Clavija (src/game/barra.js) =======================
  cast.amorKit = {
    // De novia, coquetea sólo con él.
    flirtOnly: () => (A.stage === 'novios' && cast.tuerca ? 'tuerca' : null),
    // Le coqueteó a Tuerca: de novios (o ya enamorada) no es para sacarle nada; es de verdad.
    sweet: () => A.stage === 'heroe' || A.stage === 'novios',
    sweetFlirt: () => {
      const T = cast.tuerca, f = an.frame;
      if (!T) return;
      T.blushUntil = f + 300; T.hop = { t: 0, dur: 14 }; feelT('enamorado', 300); heartsAt('tuerca', 3);
      A.love = clamp01(A.love + 0.02);
      say('tuerca', 'tuerca_amor_coqueteo', { life: 200 });
    },
    // Le coqueteó a otro y Tuerca la vio: celoso (antes de ser novios).
    flirted: (t, ok) => {
      const T = cast.tuerca;
      if (!T || T.hurt || t === 'tuerca' || A.stage === 'nada' || A.stage === 'novios') return;
      if (hyp(T.x - crew.clavija.x, T.y - crew.clavija.y) > 170) return;
      feelT('celoso', 300);
      T.eyeDir = Math.sign(crew.clavija.x - T.x) || T.face;
      if (K_.ready('tuerca_amor_celoso', 900)) { K_.mark('tuerca_amor_celoso'); say('tuerca', 'tuerca_amor_celoso', { life: 200, delay: 40, chat: true }); }
      onEvent({ type: 'amor-celos', who: 'tuerca', of: t, ok });
    },
    // La charla con el agente (src/game/talk.js): cuánto lo anima (una vez por sala cada cosa).
    courage: (n, key) => { if (key && A.visit && A.visit.talk.has('c' + key)) return false; if (key && A.visit) A.visit.talk.add('c' + key); A.courage = clamp01(A.courage + n); onEvent({ type: 'amor-coraje', courage: A.courage, by: key }); return true; },
    love: (n, key) => {
      if (key && A.visit && A.visit.talk.has('l' + key)) return false;
      if (key && A.visit) A.visit.talk.add('l' + key);
      const cap = A.stage === 'heroe' || A.stage === 'novios' ? 1 : AMOR.cap;
      A.love = clamp01(Math.max(Math.min(A.love, cap), Math.min(cap, A.love + n)));
      onEvent({ type: 'amor-cariño', love: A.love, by: key });
      return true;
    },
    // Las preguntas (src/game/talk.js, questionOf): Tuerca pide consejo sólo si ya le contó al agente lo que siente.
    question: who => {
      if (who === 'tuerca' && cast.tuerca && A.confided && (A.stage === 'cortejo' || A.stage === 'rechazo')) return AMOR_QUESTIONS.tuerca;
      if (who === 'clavija' && crew.clavija && (A.stage === 'heroe' || A.stage === 'novios')) return AMOR_QUESTIONS.clavija;
      return null;
    },
    answer: (who, id, ans) => {
      const fx = {
        'tuerca.consejo.verdad': () => { cast.amorKit.courage(0.15, 'consejo'); A.prefer = 'declara'; feelT('timido', 200); },
        'tuerca.consejo.valiente': () => { cast.amorKit.courage(0.25, 'consejo'); feelT('valiente', 200); },
        'tuerca.consejo.regalo': () => { cast.amorKit.courage(0.05, 'consejo'); A.prefer = 'amor_regalo'; feelT('contento', 200); },
        'tuerca.consejo.olvidala': () => { A.courage = clamp01(A.courage - 0.1); feelT('desamor', 300); },
        'clavija.habla.todo': () => { cast.amorKit.love(0.05, 'habla'); const C = crew.clavija; if (C) { feelK(C, 'timido', 240); C.blushUntil = an.frame + 240; } },
        'clavija.habla.nunca': () => { A.love = clamp01(A.love - 0.03); const C = crew.clavija; if (C) feelK(C, 'enojado', 150); },
        'clavija.habla.otra': () => { A.jealousPending = true; const C = crew.clavija; if (C) feelK(C, 'celoso', 400); onEvent({ type: 'amor-celos', who: 'clavija' }); },
      }[`${who}.${id}.${ans}`];
      return fx || null;
    },
    once: key => { if (!A.visit) return true; if (A.visit.talk.has(key)) return false; A.visit.talk.add(key); return true; },
    // Para las pruebas.
    begin, heroic, rejection, novios, lead, kiss, startTag, nextBeat, planT, planK, endT, endK,
  };

  // ======================= el dibujo =======================
  // La arandela del regalo (en la mano de Tuerca), el corazón que se parte y los corazones que le dan vueltas a la
  // cabeza cuando ella le da un beso (como las estrellitas del mareo).
  const HEART5 = ['.#.#.', '#####', '#####', '.###.', '..#..'];
  cast.extra.draws.push((frame, layer) => {
    if (layer !== 'front' || !A.visit) return;
    const T = cast.tuerca, f = an.frame;
    const put = (x, y, c) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c; };
    if (A.gift && T && f < A.gift.until) {
      const x = Math.round(T.x + (T.face || 1) * 9), y = Math.round(T.y - 8);
      for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) put(x + dx, y + dy, (f >> 3) & 1 ? 7 : 8);
      if ((f >> 2) % 4 === 0) put(x + 1, y - 2, 1);                                      // el brillo
    } else if (A.gift && f >= A.gift.until) A.gift = null;
    if (A.broken) {
      const B0 = A.broken, t = ++B0.t, gap = Math.min(4, t >> 3), fall = t > 30 ? (t - 30) * 0.5 : 0;
      const x0 = Math.round(B0.x) - 2, y0 = Math.round(B0.y - (t < 30 ? t * 0.15 : 4.5) + fall);
      HEART5.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch !== '#') return;
        const left = c < 2 || (c === 2 && r % 2 === 0);                                    // la grieta en zigzag
        put(x0 + c + (left ? -gap : gap), y0 + r, t < 12 ? 2 : (t >> 2) & 1 ? 2 : 10);
      }));
      if (t > 70) A.broken = null;
    }
    if (T && f < (T.loveUntil || 0) && !T.hurt) {
      for (let k = 0; k < 3; k++) {
        const a = f / 8 + k * 2.094, sx = Math.round(T.x + 8 * Math.cos(a)) - 1, sy = Math.round(T.y - 22 + 2 * Math.sin(a)) - 1;
        [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1], [1, 2]].forEach(([dx, dy]) => put(sx + dx, sy + dy, (k + (f >> 3)) & 1 ? 2 : 10));
      }
    }
  });

  return A;
}

// Los temas de amor de la charla (src/game/talk.js los agrega a los de cada uno): con reply, feelOf y cast de la charla.
export function amorTopics({ cast, reply, feelOf }) {
  const A = () => cast.amor, kit = () => cast.amorKit;
  const st = () => (A() ? A().stage : 'nada');
  const on = () => !!(A() && kit());
  return {
    tuerca: [
      { id: 'amor_quien', text: '¿Te gusta alguien?', ok: () => on() && st() === 'cortejo' && !A().confided, hot: () => true,
        go: () => reply('tuerca_t_amor_quien', () => { A().confided = true; feelOf('tuerca', 'timido', 300); }) },
      { id: 'amor_animo', text: '¡Animate a decírselo!', ok: () => on() && st() === 'cortejo' && A().confided, hot: () => true,
        go: () => reply(A().courage + 0.2 >= 0.4 ? 'tuerca_t_amor_animo_si' : 'tuerca_t_amor_animo_miedo', () => kit().courage(0.2, 'animo')) },
      { id: 'amor_consuelo', text: 'No llores, Tuerca. Ella se lo pierde.', ok: () => on() && st() === 'rechazo', hot: () => true,
        go: () => reply('tuerca_t_amor_consuelo', () => { kit().courage(0.15, 'consuelo'); feelOf('tuerca', 'contento', 200); }) },
      { id: 'amor_valiente', text: 'Demostrale lo valiente que sos.', ok: () => on() && st() === 'rechazo', hot: () => true,
        go: () => reply('tuerca_t_amor_valiente', () => kit().courage(0.2, 'valiente')) },
      { id: 'amor_como', text: '¿Cómo te va con Clavija?', ok: () => on() && (st() === 'heroe' || st() === 'novios'), hot: () => true,
        go: () => reply('tuerca_t_amor_' + st(), () => feelOf('tuerca', 'enamorado', 240)) },
      { id: 'amor_equipo', text: '¿Ahora todos te siguen?', ok: () => on() && A().led > 0, go: () => reply('tuerca_t_amor_equipo') },
    ],
    clavija: [
      { id: 'amor_tuerca', text: '¿Qué pensás de Tuerca?', ok: () => on() && st() !== 'nada', hot: () => true,
        go: () => reply('clavija_t_amor_' + st()) },
      { id: 'amor_quiere', text: 'Tuerca está enamorado de vos.', ok: () => on() && st() === 'cortejo',
        go: () => reply('clavija_t_amor_quiere', () => kit().love(0.03, 'quiere')) },
      { id: 'amor_oportunidad', text: 'Dale una oportunidad a Tuerca.', ok: () => on() && (st() === 'cortejo' || st() === 'rechazo'),
        go: () => reply(st() === 'rechazo' ? 'clavija_t_amor_oportunidad_rechazo' : 'clavija_t_amor_oportunidad', () => kit().love(0.05, 'oportunidad')) },
    ],
    remache: [
      { id: 'amor_celos', text: '¿Estás celoso de Tuerca?', ok: () => on() && st() !== 'nada',
        go: () => reply(st() === 'novios' ? 'remache_t_amor_celos_novios' : 'remache_t_amor_celos') },
    ],
    pico: [
      { id: 'amor_chisme', text: '¿Qué sabés de Tuerca y Clavija?', ok: () => on() && st() !== 'nada',
        go: () => reply('pico_t_amor_' + (st() === 'novios' ? 'novios' : st() === 'heroe' ? 'heroe' : 'cortejo')) },
    ],
  };
}
