// Los gestos de los personajes (pedido del usuario: "más emotivos: saltitos de alegría, otros gestos con los
// movimientos, que vayan a un lugar y que guíen al agente, que den vueltas alrededor de él, o que se escapen").
//
// Los que caminan (Tuerca, Chaveta y los de la barra: src/game/cast.js, src/game/crew.js, src/game/barra.js):
//  - festejo: tres saltitos en el lugar, dándose vuelta en el aire, con los brazos arriba y notas de música.
//  - vueltas: se pone al lado del agente y le salta por arriba, de un lado al otro (dos veces), y festeja.
//  - escapa: corre hasta la puerta de la sala (la que tenga un piso por el que se llegue), sale de escena y, un rato
//    después, vuelve por la misma puerta ("¡Ya volví!").
//  - guia: va hasta un mueble que tiene algo (una pieza, una clave, una llave, una tarjeta), se da vuelta, lo llama
//    ("¡Seguime!") y, cuando el agente llega, se lo señala ("¡Acá!") y da un saltito.
// Centinela (src/game/android.js: an.emote) y Pico (src/game/crew.js: crew.kit.pico.emote) tienen los suyos, volando.
//
// Mientras dura un gesto, el que lo hace no decide otra cosa (K.emote: lo miran decideTuerca, el paso de Chaveta y el
// de los de la barra); los gestos con movimiento propio (salir y entrar por la puerta) toman el paso de caminar
// (cast.emotes.step, al principio de stepTuerca).
//
// Cuándo: al liberarlo (festejo y vueltas), cuando el agente encuentra una pieza o una clave (los amigos que están),
// cuando desarma un robot (el que lo desarmó), cuando termina de ayudarlo con una plataforma; se escapan cuando Nabla
// apunta su rayo (Tuerca, Chaveta, Perno, Pico) o cuando los reta el jefe (Perno); guían los liberados (y Centinela
// liberado) cuando el agente se queda quieto un rato y queda algo por encontrar en la sala.

import { rng } from './expansion.js';

export const EMOTE = {
  hop: 14, hopH: 7,                 // un saltito: cuadros y altura
  festejo: 3,                       // saltitos del festejo
  vueltas: 2,                       // saltos por arriba del agente
  side: 16,                         // a qué distancia del agente se pone para saltarle por arriba
  go: 900,                          // cuánto espera llegar a donde va (después desiste)
  run: 1.6,                         // corriendo a la puerta
  out: 18,                          // cuánto sale de la pantalla
  away: [420, 720],                 // cuánto se queda afuera
  guideWait: 900, guideNear: 40,    // cuánto espera al agente al lado del mueble y a qué distancia cuenta que llegó
  guideIdle: 240,                   // cuánto tiene que estar quieto el agente para que lo guíen
  cool: 900,                        // entre gesto y gesto del mismo (los de alegría y los de guiar)
};

export function installEmotes(m, an, cast, { onEvent = () => {} } = {}) {
  const K_ = cast.kit, { OX, OY, clamp, hyp } = K_;
  // (Su propio azar: que los gestos no cambien lo que sortean los demás.)
  const R = rng(0xE307E5);
  const E = {
    cool: {},                        // quién -> cuándo puede volver a festejar o guiar
  };
  cast.emotes = E;
  const crew = () => cast.crew || {};
  const WALKERS = ['tuerca', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno'];
  const walkerOf = who => (who === 'tuerca' ? cast.tuerca : WALKERS.includes(who) ? crew()[who] : null);
  const whoOf = K => (K === cast.tuerca ? 'tuerca' : K.who);
  const nav = () => cast.nav;
  const say = (who, cat, opts = {}) => K_.sayCat(who, cat, { life: 200, always: true, ...opts });

  // ¿Puede empezar un gesto ahora? (sin otra cosa entre manos; si está saltando, el gesto espera a que aterrice)
  function free(K) {
    if (!K || !cast.room || !nav() || cast.scene) return false;
    if (K.emote || K.lift || K.liftHelp || K.mission || K.ride || K.rider || K.onto || K.call || K.amor) return false;
    if (K.hurt || K.take || K.asleep || K.errand || (K.faintUntil || 0) > an.frame) return false;
    const s = nav().segs[K.seg];
    return !!s && !s.lift;
  }
  function end(K, why = 'ok') {
    const em = K.emote;
    if (!em) return;
    K.emote = null;
    K.route = []; K.goalSeg = K.seg; K.goalX = K.x; K.moving = false;
    if (em.kind !== 'escapa') E.cool[em.who] = an.frame + EMOTE.cool;
    if (K !== cast.tuerca && K.arms === 'up') K.arms = 'down';
    onEvent({ type: 'emote-end', who: em.who, kind: em.kind, why });
    if (why === 'ok' && em.then) start(em.who, em.then);
  }
  // (Las notas de música sin sortear del azar de Centinela: an.quietNote.)
  const notes = K => {
    an.quietNote(OX + K.x - 3, OY + K.y - 24);
    if (R() < 0.6) an.quietNote(OX + K.x + 4, OY + K.y - 26, true);
  };

  // ---- empezar ----
  // start(who, kind, opts): devuelve si empezó. opts.then: otro gesto al terminar (el festejo de después de las
  // vueltas); opts.quiet: sin la frase; opts.force: aunque esté en el descanso entre gestos.
  function start(who, kind, opts = {}) {
    if (who === 'centinela' || who === 'pico') return flyerStart(who, kind, opts);
    const K = walkerOf(who);
    if (!free(K)) return false;
    if (kind !== 'escapa' && !opts.force && an.frame < (E.cool[who] || 0)) return false;
    const f = an.frame;
    const em = { who, kind, phase: 'go', t: 0, since: f, then: opts.then || null };
    if (kind === 'festejo') {
      Object.assign(em, { phase: 'hop', n: EMOTE.festejo });
    } else if (kind === 'vueltas') {
      const ag = K_.agentPos(), A = agentFloor(ag);
      if (!A || ag.dead || A.x1 - A.x0 < 2 * EMOTE.side + 8) return false;
      if (A.id !== K.seg && !K_.route(K.seg, A.id)) return false;
      Object.assign(em, { n: EMOTE.vueltas });
    } else if (kind === 'escapa') {
      const ex = exitFor(K);
      if (!ex) return false;
      Object.assign(em, ex);
      const airborne = K.jump || K.anticip;
      if (!airborne && !(ex.seg === K.seg && Math.abs(K.x - ex.edge) < 1) && !K_.goTo(K, ex.seg, ex.edge, EMOTE.run)) return false;
      K.speed = EMOTE.run;
    } else if (kind === 'guia') {
      const tg = opts.target || guideTarget(K);
      if (!tg) return false;
      if (!K.jump && !K.anticip && !K_.goTo(K, tg.seg, tg.x, 1)) return false;
      Object.assign(em, { target: tg });
    } else return false;
    K.emote = em;
    // (Escondido detrás de un mueble: sale de un salto, con el "¡!"; Tuerca, sin más.)
    if (K.hidden && K !== cast.tuerca && cast.crew && cast.crew.kit && cast.crew.kit.popOut) cast.crew.kit.popOut(K);
    K.hidden = null; K.hideBehind = null;
    if (K === cast.tuerca) K.mode = 'gesto';
    else K.mode = 'idle';
    if (!opts.quiet) {
      const cat = kind === 'guia' && who === 'tuerca' ? 'tuerca_seguime' : `${who}_${kind}`;
      say(who, cat, kind === 'escapa' ? { urgent: true, life: 120 } : {});
    }
    if (kind === 'escapa') { K.mood = 'miedo'; K.moodUntil = f + 200; }
    else { K.mood = 'contento'; K.moodUntil = f + 240; }
    onEvent({ type: 'emote', who, kind });
    return true;
  }
  E.start = start;
  // Los que vuelan: Centinela (an.emote, src/game/android.js) y Pico (crew.kit.pico.emote, src/game/crew.js).
  function flyerStart(who, kind, opts) {
    if (!cast.room || cast.scene) return false;
    if (kind !== 'escapa' && !opts.force && an.frame < (E.cool[who] || 0)) return false;
    let ok = false;
    if (who === 'centinela') {
      if (kind === 'escapa') return false;                                            // (Centinela no se va de su sala)
      const o = { ...opts };
      if (kind === 'guia') {
        o.target = opts.target || flyTarget();
        if (!o.target) return false;
        o.onArrive = () => { say('centinela', 'centinela_guia_llego', { life: 260 }); later(30, () => an.emote && an.emote('festejo')); };
        o.onDone = why => onEvent({ type: 'emote-end', who, kind, why });
      }
      ok = !!(an.emote && an.emote(kind, o));
    } else {
      if (kind === 'guia') return false;                                              // (Pico ya guía a su manera: "¡Acá! ¡Acá!")
      const P = crew().pico, k = cast.crew && cast.crew.kit;
      ok = !!(P && k && k.picoEmote && k.picoEmote(P, kind, opts));
    }
    if (!ok) return false;
    if (kind !== 'escapa') E.cool[who] = an.frame + EMOTE.cool;
    if (!opts.quiet && !(who === 'pico' && kind === 'escapa')) say(who, `${who}_${kind}`);   // (Pico, al escaparse, ya grita)
    onEvent({ type: 'emote', who, kind });
    return true;
  }
  const later = (n, fn) => (K_.later ? K_.later(n, fn) : fn());
  // El mueble con algo más lejos del agente (para que valga la pena guiarlo), volando no importa por dónde.
  function flyTarget() {
    const ag = K_.agentPos(), list = K_.goodies ? K_.goodies() : [];
    let best = null, bd = -1;
    for (const f of list) {
      const fx = 8 * f.col + 4 * f.w, d = hyp(fx - ag.cx, 8 * f.floor - 1 - ag.feet);
      if (d >= 60 && d > bd) { bd = d; best = { f, fx, fy: 8 * f.row + 4 }; }
    }
    return best;
  }
  E.busy = who => { const K = walkerOf(who); return !!(K && K.emote); };
  // Afuera de la sala (escapado): no se ve, no ve y no habla.
  E.away = who => { const K = walkerOf(who); return !!(K && K.emote && K.emote.kind === 'escapa' && K.emote.phase === 'away'); };

  // El piso en el que está parado el agente (sin contar las plataformas de los ascensores).
  function agentFloor(ag) {
    const s = K_.segAt(ag.cx, ag.feet);
    return s && !s.lift ? s : null;
  }
  // La puerta por la que se escapa: la de un piso que llega hasta el borde de la sala, por el que se llega caminando
  // o saltando (la más a mano).
  function exitFor(K) {
    const doors = (cast.info && cast.info.data && cast.info.data.doors) || [];
    let best = null, bc = Infinity;
    for (const d of doors) {
      const left = d.col < 20;
      const S = nav().segs.find(s => !s.lift && s.row === d.row + 5 && (left ? s.c0 <= 2 : s.c1 >= 37));
      if (!S) continue;
      const r = S.id === K.seg ? [] : K_.route(K.seg, S.id);
      if (!r || r.some(j => j.ride)) continue;
      const edge = left ? S.x0 : S.x1, cost = Math.abs(K.x - edge) + 40 * r.length;
      if (cost < bc) { bc = cost; best = { seg: S.id, edge, dir: left ? -1 : 1, out: left ? -EMOTE.out : 320 + EMOTE.out }; }
    }
    return best;
  }
  // El mueble al que lo lleva: uno que tiene algo (K_.goodies, src/game/cast.js), al que se llega, lejos del agente
  // (si no, ya lo tiene al lado). Al costado del mueble, del lado de donde viene.
  function guideTarget(K) {
    const ag = K_.agentPos(), list = K_.goodies ? K_.goodies() : [];
    let best = null, bd = Infinity;
    for (const f of list) {
      const S = nav().segs.find(sg => !sg.lift && nav().furnitureOn[sg.id].some(x => x.col === f.col && x.row === f.row));
      if (!S) continue;
      const fx = 8 * f.col + 4 * f.w;
      if (hyp(fx - ag.cx, S.y - ag.feet) < 60) continue;
      const sides = [8 * f.col - 9, 8 * (f.col + f.w) + 9].filter(x => x >= S.x0 && x <= S.x1);
      const x = sides.length ? sides.sort((a, b) => Math.abs(a - K.x) - Math.abs(b - K.x))[0] : clamp(fx, S.x0, S.x1);
      const r = S.id === K.seg ? [] : K_.route(K.seg, S.id);
      if (!r || r.some(j => j.ride)) continue;
      const d = Math.abs(K.x - x) + 40 * r.length;
      if (d < bd) { bd = d; best = { seg: S.id, x, f, fx, fy: 8 * f.row + 4 }; }
    }
    return best;
  }

  // ---- cada cuadro (desde stepTuerca, para todos los que caminan): true si este cuadro lo mueve el gesto ----
  E.step = K => {
    const em = K.emote;
    if (!em) return false;
    const f = an.frame;
    em.t++;
    // Herido, desmayado, llevado por otro, en una escena: se termina (salvo afuera de la sala: vuelve igual).
    const outside = em.kind === 'escapa' && (em.phase === 'out' || em.phase === 'away' || em.phase === 'in');
    if (!outside && (K.hurt || (K.faintUntil || 0) > f || K.ride || K.onto || cast.scene)) { end(K, 'cortado'); return false; }
    switch (em.kind) {
      case 'festejo': return stepFestejo(K, em);
      case 'vueltas': return stepVueltas(K, em);
      case 'escapa': return stepEscapa(K, em);
      case 'guia': return stepGuia(K, em);
    }
    return false;
  };
  const still = K => !K.route.length && !K.jump && !K.anticip && !K.moving;
  function stepFestejo(K, em) {
    if (K.jump || K.anticip) return false;
    K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
    if (!K.hop) {
      if (em.n <= 0) { end(K); return false; }
      em.n--;
      K.hop = { t: 0, dur: EMOTE.hop, h: EMOTE.hopH };
      K.face = -(K.face || 1);                       // se da vuelta en el aire
      notes(K);
    }
    K.mood = 'contento'; K.moodUntil = an.frame + 30;
    if (K !== cast.tuerca) K.arms = 'up';
    return false;
  }
  function stepVueltas(K, em) {
    const ag = K_.agentPos(), A = agentFloor(ag);
    if (!A || ag.dead || ag.jumping || ag.falling) { if (em.t > 60) end(K, 'agente'); return false; }
    if (K.jump || K.anticip) return false;
    if (em.t > EMOTE.go) { end(K, 'lejos'); return false; }
    const side = Math.sign(K.x - ag.cx) || (K.face > 0 ? -1 : 1);
    const here = clamp(ag.cx + side * EMOTE.side, A.x0, A.x1), there = clamp(ag.cx - side * EMOTE.side, A.x0, A.x1);
    if (K.seg !== A.id) {
      // Hasta el piso del agente, a su lado.
      if (!K.route.length && !K.moving && em.t % 20 === 1 && !K_.goTo(K, A.id, here, 1.2)) end(K, 'lejos');
      return false;
    }
    if (Math.abs(there - here) < 2 * EMOTE.side - 4) { end(K, 'lugar'); return false; }   // (no hay lugar del otro lado)
    if (Math.abs(K.x - here) > 1.5) {
      if (!K.route.length && (K.goalSeg !== A.id || Math.abs(K.goalX - here) > 1.5)) K_.goTo(K, A.id, here, 1.2);
      return false;
    }
    if (!still(K)) return false;
    if (em.n <= 0) {
      // Las vueltas terminan en un festejo.
      K.emote = { ...em, kind: 'festejo', phase: 'hop', n: 2, t: 0 };
      return false;
    }
    const a = K_.arc(K.x, K.y, there, K.y, [30, 26, 22]);
    if (!a) { end(K, 'techo'); return false; }
    em.n--;
    K.nextJump = { ...a, ya: K.y, yb: K.y, to: K.seg, t: 0, dur: 22 };
    K.anticip = 4; K.face = -side; K.legs = 'squash'; K.route = []; K.goalSeg = K.seg; K.goalX = there;
    if (K !== cast.tuerca) K.arms = 'up';
    notes(K);
    onEvent({ type: 'emote-leap', who: em.who });
    return false;
  }
  function stepEscapa(K, em) {
    const f = an.frame;
    if (em.phase === 'go') {
      if (K.jump || K.anticip) return false;
      const there = K.seg === em.seg && Math.abs(K.x - em.edge) < 1 && !K.route.length;
      if (!there) {
        if (em.t > EMOTE.go) end(K, 'lejos');
        else if (K.goalSeg !== em.seg || Math.abs(K.goalX - em.edge) > 1 || (!K.route.length && !K.moving && em.t % 20 === 0)) {
          if (!K_.goTo(K, em.seg, em.edge, EMOTE.run)) end(K, 'lejos');
        }
        return false;
      }
      em.phase = 'out';
    }
    if (em.phase === 'out' || em.phase === 'in') {
      const goal = em.phase === 'out' ? em.out : em.edge, dir = Math.sign(goal - K.x);
      K.route = []; K.goalSeg = K.seg; K.jump = null; K.anticip = 0;
      if (Math.abs(goal - K.x) <= EMOTE.run) {
        K.x = goal; K.goalX = K.x; K.moving = false; K.legs = 'stand';
        if (em.phase === 'out') {
          em.phase = 'away'; em.until = f + EMOTE.away[0] + Math.floor(R() * (EMOTE.away[1] - EMOTE.away[0]));
          onEvent({ type: 'emote-away', who: em.who });
        } else {
          K.face = -em.dir;
          end(K);
          say(em.who, `${em.who}_regresa`, { life: 300 });
          K.mood = 'neutral';
          onEvent({ type: 'emote-back', who: em.who });
        }
        return true;
      }
      K.x += dir * EMOTE.run; K.goalX = K.x; K.face = dir; K.moving = true; K.hidden = null;
      K.legs = (Math.floor(f / 3) & 1) ? 'walkA' : 'walkB';
      return true;
    }
    // Afuera: quieto (no se ve); vuelve cuando se le pasó (y no hay una escena).
    K.x = em.out; K.goalX = K.x; K.route = []; K.moving = false;
    if (K !== cast.tuerca) K.faintUntil = Math.max(K.faintUntil || 0, f + 2);         // (no ve, no lo ven)
    if (f >= em.until && !cast.scene) { em.phase = 'in'; K.face = -em.dir; K.mood = 'neutral'; K.faintUntil = 0; }
    return true;
  }
  function stepGuia(K, em) {
    const T = em.target, ag = K_.agentPos(), f = an.frame;
    if (an.isGone && an.isGone(T.f)) { end(K, 'revisado'); return false; }
    if (em.phase === 'go') {
      if (K.jump || K.anticip) return false;
      const there = K.seg === T.seg && Math.abs(K.x - T.x) < 1 && !K.route.length;
      if (!there) {
        if (em.t > EMOTE.go) end(K, 'lejos');
        else if (K.goalSeg !== T.seg || Math.abs(K.goalX - T.x) > 1 || (!K.route.length && !K.moving && em.t % 20 === 0)) {
          if (!K_.goTo(K, T.seg, T.x, 1)) end(K, 'lejos');
        }
        return false;
      }
      em.phase = 'wait'; em.waitUntil = f + EMOTE.guideWait;
      onEvent({ type: 'emote-guide-there', who: em.who });
    }
    // Ahí: lo llama (mirándolo, la manito que señala el mueble y cada tanto un saltito) hasta que llega.
    K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
    const near = !ag.dead && hyp(ag.cx - T.fx, ag.feet - (8 * T.f.floor - 1)) < EMOTE.guideNear + 8 * T.f.w;
    if (near) {
      K.face = Math.sign(T.fx - K.x) || K.face;
      point(K, T, 160);
      say(em.who, `${em.who}_guia_llego`, { life: 260 });
      K.hop = { t: 0, dur: EMOTE.hop, h: EMOTE.hopH };
      notes(K);
      onEvent({ type: 'emote-guided', who: em.who });
      end(K);
      return false;
    }
    if (f > em.waitUntil) { end(K, 'no vino'); return false; }
    if (em.t % 60 < 40) { K.face = Math.sign(ag.cx - K.x) || K.face; if (K !== cast.tuerca) K.arms = 'up'; }
    else { K.face = Math.sign(T.fx - K.x) || K.face; point(K, T, 20); }
    if (em.t % 90 === 0 && !K.hop) K.hop = { t: 0, dur: 12, h: 5 };
    return false;
  }
  // Señala el mueble (la manito que flota: src/game/hands.js).
  function point(K, T, frames) {
    const f = an.frame;
    if (K === cast.tuerca) { if (K_.pointAt) K_.pointAt(K, T.fx, T.fy, frames, true, T.f); return; }
    K.arms = T.fx > K.x ? 'pointR' : 'pointL';
    K.pointUntil = f + frames; K.pointAt = { x: T.fx, y: T.fy, until: f + frames };
  }

  // ======================= cuándo =======================
  // Los amigos del agente que están en la sala: Tuerca (si ya se conocen), los liberados (y Pico y Centinela liberados).
  const friend = who => (K_.isFriend ? K_.isFriend(who) : false);
  E.friend = friend;
  // Festeja: los amigos que están (el que más cerca, con vueltas si hay lugar).
  function cheer(who, { vueltas = false, quiet = false } = {}) {
    if (vueltas && start(who, 'vueltas', { quiet })) return true;
    return start(who, 'festejo', { quiet });
  }
  E.cheer = cheer;
  an.listeners.push(what => {
    if (!cast.room || cast.scene) return;
    if (what !== 'piece' && what !== 'code') return;
    // Encontró algo: festejan los amigos que están (uno con vueltas alrededor del agente).
    let first = true;
    for (const w of ['tuerca', 'chaveta', 'bulon', 'clavija', 'remache', 'tornillo', 'perno', 'pico', 'centinela']) {
      if (!friend(w)) continue;
      // (Tuerca ya lo dice a su manera: "¡Una pieza!"; festeja callado.)
      if (cheer(w, { vueltas: first && what === 'piece' && R() < 0.6, quiet: w === 'tuerca' })) first = false;
    }
  });
  // Guían: los liberados que caminan (y Centinela y Pico liberados, cada uno a su manera), cuando el agente se queda
  // quieto un rato y queda algo por encontrar. Uno por vez.
  // Nabla apunta su rayo: de los que miran (no el blanco, no los liberados, que se plantan), uno se asusta y se escapa
  // de la sala (Perno, el más miedoso, casi siempre).
  E.scare = target => {
    if (!cast.room || cast.scene) return false;
    const F = m.freedom;
    for (const w of ['perno', 'tuerca', 'chaveta', 'pico']) {
      if (w === target || (F && F.rebel && F.rebel(w))) continue;
      const here = w === 'pico' ? !!(crew().pico && !crew().pico.away) : !!walkerOf(w);
      if (!here || R() >= (w === 'perno' ? 0.6 : 0.35)) continue;
      later(36, () => start(w, 'escapa'));
      return true;
    }
    return false;
  };
  E.chance = p => R() < p;
  E.tryGuide = (who, ag) => {
    if (who === 'tuerca' || who === 'pico') return false;                             // (ya guían a su manera)
    if (!friend(who) || ag.dead || an.frame - cast.still.since < EMOTE.guideIdle) return false;
    if (WALKERS.some(w => { const K = walkerOf(w); return K && K.emote && K.emote.kind === 'guia'; })) return false;
    if (an.active && an.active.guide) return false;
    if (an.frame < (E.cool[who] || 0)) return false;
    return start(who, 'guia');
  };
  return E;
}
