// La barra de Bulón (modificación pedida por el usuario: NO es parte del juego original): cinco diablitos como Chaveta
// (src/game/crew.js), cada uno con su color, su sombrero (src/game/devil-art.js) y su forma de ser, que andan todos
// juntos o de a uno, de a dos o de a tres, con su propia dinámica de grupo adentro de la pandilla (src/game/gang.js:
// tienen la misma lealtad, el mismo miedo y el mismo rango que los demás):
//  - Bulón, el cabecilla (de galera, violeta; bigote y barbita): tranquilo y solemne; da las órdenes y no hace el
//    trabajo sucio. Se mueve poco y despacio (el estatus alto de Keith Johnstone).
//  - Clavija, la estratega (de moño, rosa, con pestañas y vestido; habla con voz de mujer): sobradora, piensa los planes
//    y le quiere sacar el puesto a Bulón: le discute las órdenes y, si Bulón quedó mal (lo golpearon, lo callaron a
//    gritos), se queda con el mando. Dice "apartes" para el público, como en el teatro.
//  - Remache, el pesado (de gorra con visera, naranja; los dientes apretados): calentón, el más leal a la familia; no
//    retrocede. Él y Pico, el loro, son enemigos íntimos: se insultan, se persiguen, Pico le roba la gorra o se le para
//    arriba de la cabeza, se buchonean el uno al otro con Centinela... y cuando al otro lo lastiman, se preocupan (y lo
//    disimulan).
//  - Tornillo, el payaso (de gorrito con hélice, verde; la sonrisa de oreja a oreja): saltarín; hace chistes, se ríe de
//    las desgracias de los otros (que se enojan con él), juega al rango (salta por arriba de los otros, que agachan la
//    cabeza) y se sube a la cabeza de los otros para mirar más lejos o para llegar más alto.
//  - Perno, el seguidor (de bombín, celeste; las cejas preocupadas): tímido, tartamudo y miedoso; hace lo que hace el
//    que manda (le repite lo que dice, le copia la risa y hasta la lealtad se le va pareciendo) y es al que mandan a
//    buchonear. Solo, primero se esconde.
//
// La dinámica (de la psicología y la sociología de los grupos y del teatro; fuentes en el README):
//  - La jerarquía: manda el de más rango de los que están en la sala (Whyte, "La sociedad de la esquina": la barra de
//    Doc, con su cabecilla). El que manda reparte los roles: uno a buchonear (el más obediente), los demás a cubierto.
//  - De guardia, separados y escondidos (cada uno en su puesto, detrás de un mueble), pero con ganas de charlar: se
//    buscan, charlan (distraídos, no vigilan) y, si un jefe los ve, los reta ("¡A sus puestos!").
//  - El desafío al estatus (Savin-Williams, las jerarquías de dominancia de los grupos chicos): Clavija discute; si ya
//    tiene más rango que Bulón, se queda con el mando (y Perno la sigue a ella).
//  - La conformidad (Asch) y el efecto camaleón (Chartrand y Bargh): Perno repite y copia al que manda.
//  - Sentirse seguros (la distancia de huida, el refugio junto al más fuerte, el acoso de lejos, el fanfarrón cobarde):
//    cuando ven al agente se enojan, pero enseguida uno corre a avisar y los demás se ponen a salvo (abajo y detrás de
//    Centinela o de Nabla, detrás de un mueble o lejos) y desde ahí lo insultan; si se acerca, se escapan.
//  - El bullying a Tuerca (Olweus, Salmivalli): lo rodean, lo insultan, lo empujan, lo imitan; Tuerca llora y se
//    esconde. Cobardes: si llega el agente, se van.
//  - Clavija coquetea con todos y los convence (Cialdini, el efecto halo, Colombina): hasta a Centinela; a Nabla, casi
//    nunca.
//  - El payaso del grupo: baja la tensión con chistes; el chivo expiatorio de los retos del que manda.
//  - Enemigos íntimos: la pelea de siempre que esconde el cariño (los "frenemies").
//  - Del teatro: el aparte; los lazzi de la commedia dell'arte (el rango, la torre de diablitos, la gorra robada); el
//    estatus de Johnstone; el gesto psicológico de Michael Chekhov (Bulón, las manos en la cintura; Perno se frota las
//    manos; Remache, los brazos cruzados; Clavija, las manos en la cintura y la ceja levantada).

import { stance, reward, scold, conform, leaderOf, challenge, bullied, prestige, BARRA, isFree } from './gang.js';
import { devilColors, devilHeadSpot, hatTop } from './devil-art.js';
import { installAmor } from './amor.js';

export { BARRA };
// Cómo se mueve cada uno (la velocidad caminando y corriendo), a qué distancia anda del que manda y su gesto de siempre.
export const DEVILS = {
  bulon: { name: 'Bulón', speed: 0.55, run: 1.1, keep: [0, 0], arms: 'hips' },
  clavija: { name: 'Clavija', speed: 0.8, run: 1.4, keep: [36, 70], arms: 'hips' },
  remache: { name: 'Remache', speed: 0.9, run: 1.5, keep: [14, 34], arms: 'crossed' },
  tornillo: { name: 'Tornillo', speed: 0.95, run: 1.5, keep: [18, 60], arms: 'down' },
  perno: { name: 'Perno', speed: 0.6, run: 1.2, keep: [12, 22], arms: 'rub' },
};
// A quién mandan a buchonear (el más obediente primero), quién hace de base de la torre y quién se sube (el más liviano
// y atrevido primero).
const RUNNERS = ['perno', 'remache', 'tornillo', 'clavija'];
const BASES = ['perno', 'remache', 'bulon', 'clavija'];
const CLIMBERS = ['tornillo', 'clavija', 'remache', 'perno'];

export function installBarra(ctx) {
  const { m, an, cast, crew, onEvent, R, talk, deliver, bossHere, bossPos, agentSeg, later, whenQuiet, alive, feelK } = ctx;
  const K_ = cast.kit, { OX, OY, W, clamp, hyp } = K_;
  const vic = m.vic;
  const g = () => cast.gang;
  const B = crew.barra = { leader: null, ordered: false, alarm: null, caps: [], here: [], mem: null, stance: {}, chats: [] };
  // Lo que recuerdan entre salas: las escenas que ya hicieron.
  function resetMemory() { B.mem = { jefe: false, nabla: false, pico: false }; B.stance = {}; }
  resetMemory();
  m.addHook(0x38D2, () => resetMemory());

  const level = K => { let n = 0; for (let k = K; k && k.ride && n < 4; k = crew[k.ride]) n++; return n; };
  // (K.amor: en una parte de la historia de amor, src/game/amor.js.)
  const free = K => !!K && !K.ride && !K.rider && !K.jump && !K.anticip && !K.hidden && K.faintUntil <= an.frame && !K.call && !K.mission
    && !K.onto && !K.cover && !K.amor && !['report', 'climb', 'base', 'chase', 'cover', 'flirt', 'bully'].includes(K.mode);
  const others = K => B.here.filter(w => w !== K.who && crew[w] && crew[w].faintUntil <= an.frame);
  const say = (w, cat, opts = {}) => talk(w, cat, { life: 220, ...opts });

  // ======================= al entrar: aparecen juntos =======================
  // El que más manda elige dónde (una plataforma larga, lejos del agente); los demás, a los costados (de a 16 píxeles);
  // si no entran, en la plataforma siguiente.
  let colors = {};
  cast.extra.enter.push((room, ag) => {
    for (const w of BARRA) crew[w] = null;
    B.here = []; B.caps = []; B.leader = null; B.ordered = false; B.alarm = null; B.challenged = false; B.nextTower = 0;
    B.bully = null; B.nextBully = an.frame + 900;                                        // (no lo acosan apenas entran)
    B.chats = [];
    B.nextPrank = an.frame + 600;
    const hosted = BARRA.filter(w => cast.hosts[w] && cast.hosts[w].has(room.number));
    if (!hosted.length || !cast.nav.segs.length) return;
    const bg = vic.regs[0x21] & 15;
    colors = Object.fromEntries(BARRA.map(w => [w, devilColors(w, bg)]));
    hosted.sort((a, b) => g().status[b] - g().status[a]);
    // Separados: cada uno de guardia en su puesto, escondido (ya aparece detrás del mueble).
    const posts = pickPosts(hosted, ag);
    hosted.forEach((w, i) => {
      const P = posts[i], sg = cast.nav.segs[P.seg];
      const K = ctx.newDevil(ag, w);
      if (!K) return;
      Object.assign(K, {
        x: P.x, y: sg.y, seg: sg.id, goalSeg: sg.id, goalX: P.x, route: [], face: P.x < ag.cx ? 1 : -1,
        speed: DEVILS[w].speed, arms: DEVILS[w].arms, mode: 'post', hidden: null, hideBehind: null,
        saw: false, sawAt: -1e9, nextThink: an.frame + 200 + Math.floor(R() * 300), urge: R() * 0.6,
        post: { seg: sg.id, x: P.x }, distracted: false, visit: null,
        ride: null, rider: null, onto: null, climb: null, capOff: false, task: null, chase: null, cover: null, flirt: null, bully: null,
      });
      crew[w] = K;
      settleAtPost(K, ag);
      if (K.hideBehind) { K.x = K.hideBehind.x; K.goalX = K.x; K.route = []; K.hidden = K.hideBehind; K.post.x = K.x; }
    });
    B.here = BARRA.filter(w => crew[w]);
    if (B.here.length) onEvent({ type: 'barra-here', room: room.number, who: B.here.slice() });
  });
  cast.extra.leave.push(() => {
    for (const w of BARRA) {
      const K = crew[w];
      if (K && K.call) an.mind.reports.push({ by: w, room: crew.room, frame: an.frame, about: 'agente' });
      crew[w] = null;
    }
    B.here = []; B.caps = []; B.chats = [];
  });
  cast.extra.here.push(() => B.here.some(w => crew[w]));

  // ======================= cada cuadro =======================
  cast.extra.steps.push(ag => {
    B.here = BARRA.filter(w => crew[w]);
    if (!B.here.length) return;
    const f = an.frame;
    if (f % 30 === 0 || !B.leader || !crew[B.leader]) {
      const L = leaderOf(g(), B.here.filter(w => crew[w].faintUntil <= f));
      if (L && L !== B.leader) { const was = B.leader; B.leader = L; if (was) onEvent({ type: 'barra-leader', who: L, was }); }
    }
    // Los de abajo primero (el de arriba de la torre se para donde quedó la cabeza del de abajo).
    const order = B.here.slice().sort((a, b) => level(crew[a]) - level(crew[b]));
    for (const w of order) {
      const K = crew[w];
      if (!K) continue;
      if (K_.napStep(K)) continue;                                                      // la siesta (src/game/cast.js)
      ctx.devilGaze(K, ag, gazeExtras(K));
      stepDevil(K, ag);
    }
    if (f % 20 === 0) groupStep(ag);
    stepBully(ag);
    stepChats(ag);
    stepCaps();
  });
  // A quién mira, además del agente y del jefe: al que manda, al que habla; Remache, a Pico.
  function gazeExtras(K) {
    const out = [], L = B.leader && crew[B.leader];
    if (L && L !== K) out.push({ key: 'lider', x: L.x, y: L.y - 10, w: K.who === 'perno' ? 4 : 2 });
    const t = an.talk && an.talk.who && an.talk.who !== K.who && an.where[an.talk.who] ? an.where[an.talk.who]() : null;
    if (t) out.push({ key: 'habla', x: t.x, y: t.y, w: 3 });
    const P = crew.pico;
    if (K.who === 'remache' && P && !P.away) out.push({ key: 'pico', x: P.x, y: P.y - 6, w: 3 });
    return out;
  }

  function stepDevil(K, ag) {
    const f = an.frame, w = K.who;
    if (f >= K.moodUntil && K.mood !== 'neutral') K.mood = 'neutral';
    if (K.pop > 0) K.pop--;
    if (K.faintUntil > f) { K.legs = 'stand'; return; }
    // De qué lado está (la lealtad, en src/game/gang.js).
    const side = stance(g(), w);
    if (side !== B.stance[w]) { if (B.stance[w] && side === 'traidor') onEvent({ type: 'crew-turned', who: w }); B.stance[w] = side; }
    if (K.saw && f - K.sawAt > 1800) K.saw = false;                                     // otra vez atento
    if (K.ride) { stepRide(K, ag); return; }
    K_.stepWalker(K);
    if (K.jump || K.anticip) return;
    if (K.mission) return;                                                              // liberado (src/game/freedom.js)
    if (K.emote) return;                                                                // en un gesto (src/game/emotes.js)
    if (K.amor && crew.amorStep && crew.amorStep(K, ag)) return;                        // la historia de amor (src/game/amor.js)
    if (K.onto) { mount(K); return; }
    if (K.call) { ctx.stepCall(K, ag); return; }
    if (K.mode === 'report') { stepReport(K); return; }
    if (K.mode === 'climb') { stepClimb(K); return; }
    if (K.mode === 'base') { stepBase(K); return; }
    // Remache sin gorra: si está tirada en el piso, la va a buscar.
    if (w === 'remache' && K.capOff && K.mode !== 'chase' && fetchCap(K)) return;
    const sees = seesNow(K, ag);
    if (sees && !K.saw) { K.saw = true; K.sawAt = f; K.distracted = false; endChatOf(K); onSee(K, ag); return; }
    if (K.cover) { stepCover(K, ag); if (K.cover) K.arms = armsFor(K); return; }
    if (K.mode === 'bully') { stepBullyMember(K); return; }
    if (K.mode === 'flirt') { stepFlirt(K); if (K.mode === 'flirt' && K.flirt && K.flirt.phase === 'go') K.arms = armsFor(K); return; }
    if (K.mode === 'chase') { stepChase(K); K.arms = armsFor(K); return; }
    // El agente se le viene encima.
    if (sees && !ag.jumping && Math.abs(ag.cx - K.x) < 14 && K_.ready(w + '_cerca', 400)) { K_.mark(w + '_cerca'); close(K, ag); return; }
    // De guardia, charlando, yendo a charlar o volviendo a su puesto.
    if (K.mode === 'visit') { stepVisit(K); K.arms = armsFor(K); return; }
    if (K.mode === 'chat') { stepChatMember(K); return; }
    if (K.mode === 'return') { stepReturn(K, ag); K.arms = armsFor(K); return; }
    if (K.mode === 'post' || (K.mode === 'hide' && K.post)) {
      K.urge = (K.urge || 0) + SOCIAL[w] * URGE;
      if (!K.moving && K.urge >= 1 && seekChat(K)) return;
      if (!K.moving && f >= K.nextThink) { K.nextThink = f + 400 + Math.floor(R() * 500); atPost(K, ag); }
      K.arms = K.hidden ? 'rub' : armsFor(K);
      return;
    }
    // Escondido del susto (sin puesto): sale cuando se le pasa.
    if (K.mode === 'hide') {
      if (!sees && f >= (K.hideUntil || 0)) { K.hidden = null; K.hideBehind = null; K.mode = 'idle'; }
      K.arms = 'rub';
      return;
    }
    // Suelto (terminó algo): de vuelta a su puesto.
    if (!K.moving && K.post) { goPost(K, ag); return; }
    K.arms = armsFor(K);
  }
  function armsFor(K) {
    const f = an.frame;
    if (f < (K.pointUntil || 0)) return K.face > 0 ? 'pointR' : 'pointL';
    if (f < (K.bowUntil || 0)) return 'bow';
    if (f < K.cackleUntil) return (f >> 2) & 1 ? 'cackleA' : 'cackleB';
    if (f < (K.kissUntil || 0)) return 'kiss';
    if (K.cover) return K.mood === 'miedo' ? 'up' : f < (K.fistUntil || 0) ? ((f >> 2) & 1 ? 'fistA' : 'fistB') : K.cover.kind === 'jefe' ? 'hips' : DEVILS[K.who].arms;
    if (K.mode === 'flirt') return 'hips';
    if (K.mode === 'chase') return (f >> 2) & 1 ? 'fistA' : 'fistB';
    if (K.mood === 'miedo') return 'up';
    if (K.mood === 'enojado') return (f >> 3) & 1 ? 'fistA' : 'fistB';
    if (K.mood === 'contento' && K.who === 'tornillo') return 'up';
    return DEVILS[K.who].arms;
  }

  // ======================= ve al intruso: se enoja, avisa y se pone a salvo =======================
  // Lo que se leyó de sentirse seguros (fuentes en el README):
  //  - la distancia de huida (Hediger, en los animales; el espacio personal de Hall): más cerca que eso, el que tiene
  //    miedo se va; más lejos, mira, amenaza... e insulta;
  //  - el refugio seguro (Bowlby: ante el peligro, se va con el más fuerte, y desde ahí se anima) y el "amortiguador
  //    social" (con otro al lado, el miedo baja): con un jefe al lado se agrandan; en patota, también;
  //  - el acoso de lejos (los pajaritos que le gritan al halcón desde donde no los alcanza) y el fanfarrón cobarde (el
  //    Capitán de la commedia dell'arte, el miles gloriosus de Plauto): bravos de lejos, huyen de cerca.
  // Cada uno con su distancia de huida (Perno, el más miedoso, la más grande; Remache, el más guapo, la más chica).
  const FLIGHT = { bulon: 72, clavija: 64, remache: 36, tornillo: 54, perno: 96 };
  // A dónde va cada uno a ponerse a salvo, en orden: abajo de un jefe (del otro lado que el agente), detrás de un mueble
  // o lejos (la plataforma a la que llega más lejos del agente).
  const COVER = { bulon: ['jefe', 'mueble', 'lejos'], clavija: ['jefe', 'lejos', 'mueble'], remache: ['lejos', 'jefe', 'mueble'],
    tornillo: ['lejos', 'jefe', 'mueble'], perno: ['mueble', 'jefe', 'lejos'] };
  // Los jefes que los cuidan (despiertos): dónde están (el medio de abajo).
  function guards() {
    const out = [];
    if (K_.centinelaAwake() && !an.active.teleport) { const c = K_.centinelaPos(); out.push({ who: 'centinela', x: c.x + 12, y: c.y + 21 }); }
    const N = cast.nabla;
    if (N && !N.asleep && !N.arrive) out.push({ who: 'nabla', x: N.x, y: N.y + 11 });
    return out;
  }
  // Abajo y detrás de un jefe (del otro lado que el agente), en la plataforma de abajo, si llega caminando.
  function guardSpot(K, gd, ag) {
    const s = segBelow(gd.x, gd.y);
    if (!s || (s.id !== K.seg && !K_.route(K.seg, s.id))) return null;
    const side = Math.sign(ag.cx - gd.x) || (K.x < gd.x ? 1 : -1);
    return { seg: s.id, x: clamp(gd.x - side * 9, s.x0, s.x1), y: s.y, who: gd.who };
  }
  // Lejos: el punta de plataforma (a la que llega) más lejos del agente (lo alto cuenta más: no lo alcanza).
  function farSpot(K, ag) {
    let best = null, bd = -1;
    for (const s of cast.nav.segs) {
      if (s.lift) continue;                      // (no se escapa a una plataforma móvil)
      if (s.id !== K.seg && !K_.route(K.seg, s.id)) continue;
      for (const x of [s.x0 + 4, s.x1 - 4, (s.x0 + s.x1) / 2]) {
        const c = { seg: s.id, x: Math.round(x), y: s.y };
        if (!safePath(K, c, ag)) continue;
        const d = Math.abs(x - ag.cx) + 1.5 * Math.abs(s.y - ag.feet) + (s.y < ag.feet ? 20 : 0);
        if (d > bd) { bd = d; best = c; }
      }
    }
    return best;
  }
  // ¿Está al lado (o abajo) de un jefe?
  const guarded = K => guards().some(gd => Math.abs(gd.x - K.x) < 26 && gd.y <= K.y + 6 && K.y - gd.y < 80);
  const matesNear = K => B.here.filter(w => crew[w] && crew[w] !== K && hyp(crew[w].x - K.x, crew[w].y - K.y) < 40).length;
  // Su distancia de huida ahora: con un jefe al lado, la mitad; en patota (dos o más cerca), un poco menos.
  function flightOf(K) {
    let d = FLIGHT[K.who];
    if (guarded(K)) d *= 0.5;
    if (matesNear(K) >= 2) d *= 0.8;
    return d;
  }
  // Qué tan seguro se siente (0 a 1): lejos del agente, en otra plataforma, escondido, al lado de un jefe, en patota.
  function safety(K, ag) {
    if (ag.dead) return 1;
    const d = hyp(ag.cx - K.x, ag.feet - K.y), s = agentSeg(ag);
    let v = 0.4 + clamp((d - flightOf(K)) / 100, -0.6, 0.45);
    if (!s || s.id !== K.seg) v += 0.15;
    if (K.hidden) v += 0.25;
    if (guarded(K)) v += 0.35;
    v += Math.min(0.2, 0.07 * matesNear(K));
    return clamp(v, 0, 1);
  }
  const leaderHere = () => (B.leader && crew[B.leader] && crew[B.leader].faintUntil <= an.frame ? B.leader : null);
  // Lo ve: se enoja (de entrada: el "!", la cara y el puño; uno solo grita "¡Un intruso!") y enseguida el que manda (o
  // él, si no hay nadie que mande) manda a uno a avisar y los demás se ponen a salvo. Si ya no es leal, no avisa:
  // delante de un jefe se hace el distraído; solo, si se pasó de lado, ayuda al agente.
  function onSee(K, ag) {
    const w = K.who, side = stance(g(), w), by = K_.watched(w);
    if (side !== 'leal') {
      if (side === 'traidor' && (!by || isFree(g(), w))) { ctx.helpAgent(K, ag); return; }   // (liberado: aunque lo miren)
      say(w, w + '_callado', { feel: 'secreto' });
      onEvent({ type: 'crew-silent', who: w, watched: by });
      if (by) K_.offense(w, by);
      return;
    }
    if (K.hidden && w !== 'perno') ctx.popOut(K);
    K.flirt = null; K.bully = null;
    an.emit.emote('!', ctx.devilHead(K), 30, [2, 7]);
    feelK(K, 'enojado', 90); K.fistUntil = an.frame + 30; K.face = Math.sign(ag.cx - K.x) || K.face;
    onEvent({ type: 'barra-saw', who: w });
    if (!B.alarm || an.frame - B.alarm.at > 120) {                                       // (si ya gritó otro, nada)
      B.alarm = { at: an.frame, by: w };
      say(w, w === 'clavija' ? 'clavija_agente' : w + '_ve', { life: 160, urgent: true, feel: w === 'clavija' ? 'coqueta' : 'enojado' });
    }
    B.alarmAt = an.frame;
    if (!B.ordered) orders(leaderHere() || w, ag);
    else if (!K.cover && K.mode !== 'report' && !K.call) takeCover(K, ag);            // (si ya está a cubierto, sigue)
  }
  // El que manda reparte, en el acto: el más obediente corre a avisarle al jefe (el que manda no hace el trabajo sucio;
  // si está solo, va él) y todos los demás, a cubierto. Si el que manda no es leal, se hace el que no vio y un leal va
  // igual a avisar (el grupo se divide).
  function orders(Lw, ag) {
    const L = crew[Lw], f = an.frame;
    if (!L || B.ordered) return;
    B.ordered = true; B.orderAt = f;
    const pool = B.here.filter(w => crew[w] && crew[w].faintUntil <= f && !crew[w].ride && !crew[w].call && crew[w].mode !== 'report');
    const loyal = pool.filter(w => stance(g(), w) === 'leal');
    const divided = stance(g(), Lw) !== 'leal';
    let runner = RUNNERS.find(w => w !== Lw && loyal.includes(w)) || null;
    if (!runner && !divided) runner = Lw;
    if (divided) {
      say(Lw, Lw + '_callado', { feel: 'secreto' });
      const by = K_.watched(Lw);
      onEvent({ type: 'crew-silent', who: Lw, watched: by });
      if (by) K_.offense(Lw, by);
    } else if (pool.length > 1) {
      say(Lw, Lw + '_alarma', { life: 200, urgent: true });
      L.pointUntil = f + 60; L.face = Math.sign(ag.cx - L.x) || L.face; L.pointAt = { x: ag.cx, y: ag.cy, until: f + 60 };
      B.lastLeaderLine = f;
    }
    if (runner) {
      const K = crew[runner];
      if (runner !== Lw) say(runner, runner + '_va', { life: 150, delay: 6 });
      report(K, 'agente');
    }
    for (const w of pool) if (w !== runner && stance(g(), w) !== 'traidor' && !(divided && w === Lw)) takeCover(crew[w], ag);
    if (crew.perno && runner !== 'perno' && Lw !== 'perno' && !divided) later(50, () => echo());
    onEvent({ type: 'barra-order', leader: Lw, runner, divided });
  }
  // A ponerse a salvo: el primer lugar posible de su lista (abajo de un jefe, detrás de un mueble de su plataforma o
  // lejos). avoid: no volver a un lugar que el agente tiene encima.
  // ¿Llega sin pasar al lado del agente? (si el agente está en su plataforma, sólo hacia su lado: hasta el lugar, o hasta
  // el primer salto del camino)
  function safePath(K, spot, ag) {
    const s = agentSeg(ag);
    if (!s || s.id !== K.seg || ag.dead) return true;
    const side = Math.sign(K.x - ag.cx) || 1;
    const r = spot.seg === K.seg ? null : K_.route(K.seg, spot.seg);
    const x0 = spot.seg === K.seg ? spot.x : r && r.length ? r[0].xa : null;
    return x0 === null || Math.sign(x0 - ag.cx) === side;
  }
  function takeCover(K, ag, avoid = null) {
    if (!alive(K) || K.ride || K.call || K.mode === 'report') return false;
    const w = K.who, f = an.frame;
    // (abajo del jefe vale si queda a más de la mitad de su distancia de huida: con el jefe al lado se agranda; si se
    // está escapando, más lejos)
    const far = (p, k = 0.8) => hyp(p.x - ag.cx, p.y - ag.feet) > FLIGHT[w] * (avoid ? k : 0.5);
    let kind = null, spot = null;
    for (const c of COVER[w]) {
      if (c === 'jefe') {
        const sps = guards().map(gd => guardSpot(K, gd, ag)).filter(p => p && far(p) && safePath(K, p, ag));
        sps.sort((a, b) => Math.abs(a.x - K.x) + Math.abs(a.y - K.y) - Math.abs(b.x - K.x) - Math.abs(b.y - K.y));
        if (sps.length) { kind = 'jefe'; spot = sps[0]; break; }
      } else if (c === 'mueble') {
        const sameSeg = agentSeg(ag) && agentSeg(ag).id === K.seg;
        if (cast.nav.furnitureOn[K.seg].length && (!sameSeg || Math.abs(ag.cx - K.x) > FLIGHT[w] * 1.2)) { kind = 'mueble'; break; }
      } else {
        const fs = farSpot(K, ag);
        if (fs && far(fs) && hyp(fs.x - ag.cx, fs.y - ag.feet) > 50 && safePath(K, fs, ag)) { kind = 'lejos'; spot = fs; break; }
      }
    }
    if (!kind) { kind = 'lejos'; spot = farSpot(K, ag); }
    K.flirt = null; K.bully = null; K.task = null; K.chase = null;
    K.cover = { kind, spot, since: f, calmAt: f + 1500, nextTaunt: f + 90 + Math.floor(R() * 120), retarget: f + 25, fledAt: K.cover ? K.cover.fledAt : -1e9 };
    if (kind === 'mueble') { K_.hide(K, ag); K.hideUntil = f + 1e6; }
    else {
      K.mode = 'cover'; K.hidden = null; K.hideBehind = null;
      if (spot) K_.goTo(K, spot.seg, freeSpot(K, spot.seg, spot.x), DEVILS[w].run);
    }
    onEvent({ type: 'barra-cover', who: w, kind, guard: spot && spot.who });
    return true;
  }
  function endCover(K) {
    K.cover = null; K.mode = 'idle'; K.hidden = null; K.hideBehind = null; K.hideUntil = 0;
    if (K.mood === 'miedo' || K.mood === 'enojado') feelK(K, 'neutral', 1);
  }
  // A salvo: se queda (si el jefe se mueve, lo sigue: abajo y del otro lado); si el agente se le acerca más que su
  // distancia de huida, se escapa a otro lado ("¡Patitas!"); si se siente seguro, lo insulta. Pasado un rato sin el
  // agente cerca, se calma.
  function stepCover(K, ag) {
    const C = K.cover, f = an.frame, w = K.who;
    const d = ag.dead ? Infinity : hyp(ag.cx - K.x, ag.feet - K.y);
    if (d < 150) C.calmAt = Math.max(C.calmAt, f + 600);
    if (ag.dead || f >= C.calmAt) { endCover(K); return; }
    if (C.kind === 'jefe' && f >= C.retarget) {
      C.retarget = f + 25;
      const gd = guards().find(x => x.who === C.spot.who);
      const sp = gd && guardSpot(K, gd, ag);
      if (!sp) { takeCover(K, ag, true); return; }                                       // el jefe se fue: a otro lado
      if (sp.seg !== C.spot.seg || Math.abs(sp.x - C.spot.x) > 12) C.spot = sp;
    }
    if (C.spot && !K.moving && (K.seg !== C.spot.seg || Math.abs(K.x - C.spot.x) > 10)) K_.goTo(K, C.spot.seg, freeSpot(K, C.spot.seg, C.spot.x), DEVILS[w].run);
    // Demasiado cerca: ¡patitas!
    if (d < flightOf(K) && f - C.fledAt > 50 && !K.jump) {
      C.fledAt = f;
      feelK(K, 'miedo', 120);
      if (K_.ready(w + '_huye', 240)) { K_.mark(w + '_huye'); say(w, w + '_huye', { life: 100, urgent: true, feel: 'miedo' }); }
      onEvent({ type: 'barra-flee', who: w, from: C.kind });
      takeCover(K, ag, true);
      return;
    }
    if (!K.moving) K.face = Math.sign(ag.cx - K.x) || K.face;
    // A salvo: el insulto (o, Clavija, el piropo sobrador), con el puño y "#@$%!".
    // (de a uno: con la voz libre y sin otro insulto de la barra hace poco)
    if (!K.moving && f >= C.nextTaunt && !ag.dead && !an.busy() && f - (B.lastTaunt ?? -1e9) > 160 && !cast.pending.some(q => BARRA.includes(q.who))) {
      C.nextTaunt = f + 400 + Math.floor(R() * 500);
      if (safety(K, ag) >= 0.55 && taunt(K, ag, guarded(K))) B.lastTaunt = f;
    }
  }
  function taunt(K, ag, withBoss) {
    const w = K.who;
    const flirty = w === 'clavija' && R() < 0.5;
    if (!say(w, flirty ? 'clavija_agente' : withBoss ? w + '_seguro' : w + '_insulta', { life: 320, chat: true, feel: flirty ? 'coqueta' : 'enojado' })) return false;
    if (flirty) { K.kissUntil = an.frame + 40; K.winkUntil = an.frame + 30; hearts(K.x + K.face * 5, K.y - 10, K.face, 2); }
    else { feelK(K, 'enojado', 120); K.fistUntil = an.frame + 40; an.emit.emote('#@$%!', ctx.devilHead(K), 40, [2, 7]); }
    onEvent({ type: 'barra-taunt', who: w, guarded: withBoss });
    return true;
  }
  // Va a avisarle al jefe: corre por su plataforma hasta donde está y le grita (y después se queda a salvo, cerca de
  // él). Si no hay jefe, a una terminal a llamar a Centinela; si no se puede, lo anota para después.
  function report(K, about) {
    if (!alive(K) || K.ride) return;
    const boss = bossHere();
    if (!boss) {
      if (!an.active && ctx.startCall(K)) { K.onBoss = k => report(k, about); return; }
      an.mind.reports.push({ by: K.who, room: cast.room && cast.room.number, frame: an.frame, about });
      onEvent({ type: 'crew-report', by: K.who, to: 'luego', about });
      takeCover(K, K_.agentPos());
      return;
    }
    const p = bossPos(boss), s = cast.nav.segs[K.seg];
    K.mode = 'report'; K.cover = null; K.hidden = null; K.hideBehind = null;
    K.report = { boss, about, until: an.frame + 140 };
    K_.goTo(K, K.seg, clamp(p.x, s.x0, s.x1), DEVILS[K.who].run);
    K.face = Math.sign(p.x - K.x) || K.face;
    say(K.who, K.who + '_buchonea', { life: 600 });
  }
  function stepReport(K) {
    const f = an.frame;
    K.arms = K.face > 0 ? 'pointR' : 'pointL';
    if (K.moving && f < K.report.until) return;
    const { boss, about } = K.report;
    K.report = null; K.mode = 'idle';
    deliver(boss, K.who, about);
    // El jefe a veces lo felicita (más leal: se ríe y salta de contento) y a veces lo despacha (queda triste). Después,
    // a salvo, al lado del jefe.
    if (R() < 0.5) {
      reward(g(), K.who);
      later(60, () => { if (!alive(K)) return; feelK(K, 'contento', 160); K.hop = { t: 0, dur: 16 }; ctx.cackle(K); });
    } else {
      say(boss, boss === 'nabla' ? 'nabla_barra' : 'centinela_barra', { delay: 60 });
      later(140, () => { if (alive(K)) feelK(K, 'triste', 300); });
    }
    const ag = K_.agentPos();
    if (!ag.dead) takeCover(K, ag);
  }
  // El agente se le viene encima (sin que lo haya visto antes): Remache le planta cara un segundo; los demás, a salvo.
  function close(K, ag) {
    const w = K.who;
    say(w, w + '_cerca', { life: 120 });
    if (w === 'remache') { feelK(K, 'enojado', 120); K.fistUntil = an.frame + 50; later(50, () => { if (alive(K)) takeCover(K, K_.agentPos(), true); }); return; }
    feelK(K, w === 'tornillo' ? 'contento' : 'miedo', 60);
    K.hop = { t: 0, dur: 12 };
    takeCover(K, ag, true);
  }
  // Corazones que salen flotando (los besos de Clavija, los enamorados).
  function hearts(x, y, dir = 1, n = 3) {
    for (let i = 0; i < n; i++) later(i * 9, () => an.emit.drop(OX + x + R() * 4 - 2, OY + y - R() * 3, dir * (0.25 + R() * 0.2), -0.4, { kind: 'heart', life: 46 }));
  }

  // ======================= le hacen bullying a Tuerca =======================
  // Lo que se leyó (fuentes en el README): el acoso (Olweus) es a propósito, repetido y contra uno más débil (Tuerca, el
  // más chico y el "buchón" de la familia); cada uno con su rol (Salmivalli): el que lo encabeza (Remache: el empujón),
  // los que festejan (Tornillo se ríe y lo imita), la agresión por lo bajo (Clavija: el chisme), el que se suma para no
  // quedar afuera (Perno), el que lo aprueba (el que manda) y, a veces, un defensor (Pico, si es amigo de Tuerca; si no,
  // como buen loro, repite los insultos). Lo hacen donde nadie los frena: con Nabla cerca no se animan (corta el "ruido");
  // Centinela, el jefe malo, se ríe. Y son cobardes: si se acerca el agente, se escapan. A Tuerca le queda el miedo, la
  // tristeza y menos lealtad a la familia (y busca más al agente).
  function tryBully(ag) {
    const T = cast.tuerca, f = an.frame;
    if (B.bully || !T || T.hurt || T.hidden || T.take || T.mode === 'hide' || f < (B.nextBully || 0) || cast.scene) return false;
    // Después de que salvó a Clavija ya no lo molestan: ahora es el héroe (src/game/amor.js). Y no mientras la corteja.
    if (cast.amor && (cast.amor.stage === 'heroe' || cast.amor.stage === 'novios' || T.amor)) return false;
    if (B.here.some(w => crew[w] && crew[w].cover)) return false;                        // (a cubierto: el agente anda cerca)
    const N = cast.nabla;
    if (N && !N.asleep && hyp(N.x - T.x, N.y - T.y) < 160) return false;                // con Nabla mirando, no
    if (!ag.dead && hyp(ag.cx - T.x, ag.feet - T.y) < 80) return false;                   // con el agente al lado, no se animan
    const pool = B.here.filter(w => crew[w] && available(crew[w]) && stance(g(), w) !== 'traidor'
      && (crew[w].seg === T.seg || K_.route(crew[w].seg, T.seg)));
    if (!pool.length) return false;
    const gang_ = ['remache', 'bulon', 'clavija', 'tornillo', 'perno'].filter(w => pool.includes(w)).slice(0, 4);
    B.bully = { crew: gang_, start: f, until: f + 800, step: 0, nextAct: f + 60, said: new Set() };
    gang_.forEach((w, i) => { const K = crew[w]; endChatOf(K); K.mode = 'bully'; K.bully = { off: [-16, 16, -30, 30][i] }; K.flirt = null; K.hidden = null; K.hideBehind = null; K.visit = null; });
    onEvent({ type: 'barra-bully', who: gang_.slice(), victim: 'tuerca' });
    return true;
  }
  // Cada uno, a su lugar alrededor de Tuerca (y lo mira).
  function stepBullyMember(K) {
    const T = cast.tuerca;
    if (!B.bully || !T || !K.bully) { K.mode = 'idle'; K.bully = null; return; }
    const s = cast.nav.segs[T.seg];
    const want = clamp(T.x + K.bully.off, s.x0, s.x1);
    if (!K.moving && (K.seg !== T.seg || Math.abs(K.x - want) > 8)) K_.goTo(K, T.seg, freeSpot(K, T.seg, want), DEVILS[K.who].run);
    if (!K.moving) K.face = Math.sign(T.x - K.x) || K.face;
    K.arms = an.frame < K.cackleUntil ? ((an.frame >> 2) & 1 ? 'cackleA' : 'cackleB') : an.frame < (K.fistUntil || 0) ? 'fistA' : K.who === 'clavija' ? 'hips' : 'crossed';
  }
  // El guion del acoso: uno por vez (cada uno a su manera), con lo que hace Tuerca.
  function stepBully(ag) {
    const S = B.bully, f = an.frame, T = cast.tuerca;
    if (!S) return;
    const members = S.crew.filter(w => crew[w] && crew[w].mode === 'bully');
    if (!T || T.hurt || !members.length || f > S.until) { endBully('fin'); return; }
    // Se acerca el agente: cobardes, se escapan (y Tuerca respira).
    if (!ag.dead && members.some(w => hyp(ag.cx - crew[w].x, ag.feet - crew[w].y) < FLIGHT[w] * 0.8)) { endBully('agente'); return; }
    // Nabla cerca: lo corta.
    const N = cast.nabla;
    if (N && !N.asleep && hyp(N.x - T.x, N.y - T.y) < 160) { say('nabla', 'nabla_basta', { life: 120 }); endBully('nabla'); return; }
    const near = members.filter(w => crew[w].seg === T.seg && Math.abs(crew[w].x - T.x) < 46 && !crew[w].moving);
    // Tuerca, duro del miedo: no se mueve mientras lo acosan.
    if (!T.hop) { T.frozenUntil = f + 30; if (!T.route.length) { T.goalSeg = T.seg; T.goalX = T.x; } }
    // (mientras espera turno para hablar, el reloj del acoso se para)
    if (an.busy() || cast.pending.length) { S.until++; if (S.stepAt) S.stepAt++; else S.start++; return; }
    if (f < S.nextAct) return;
    if (!near.length) { if (f - (S.stepAt || S.start) > 300) endBully('fin'); return; }   // (todavía no llegó nadie)
    S.nextAct = f + 50;
    T.mood = 'miedo'; T.moodUntil = f + 160;
    T.face = Math.sign(crew[near[0]].x - T.x) || T.face;
    const ring = S.crew[0];
    const speak = w => { if (S.said.has(w)) return false; S.said.add(w); return say(w, w + '_tuerca', { chat: true, life: 260 }); };
    const plan = [
      [ring, () => speak(ring) && (crew[ring].fistUntil = f + 30)],                   // el que lo encabeza: el insulto
      ['tornillo', () => { if (!speak('tornillo')) return false; later(40, () => { if (crew.tornillo) ctx.cackle(crew.tornillo, null); }); return true; }],   // lo imita y se ríe
      [ring, () => shove(ring)],                                                      // el empujón
      ['clavija', () => speak('clavija')],                                            // el chisme
      ['perno', () => speak('perno')],                                                // se suma
      ['bulon', () => speak('bulon')],                                                // lo aprueba
      [null, () => cry()],                                                            // Tuerca llora y se esconde
    ];
    while (S.step < plan.length) {
      const [who, act] = plan[S.step];
      if (who && !members.includes(who)) { S.step++; continue; }                     // no está: se saltea
      if (who && !near.includes(who)) {                                               // espera que llegue
        if (f - (S.stepAt || S.start) > 150) { S.step++; S.stepAt = f; continue; }
        return;
      }
      S.step++; S.stepAt = f;
      if (act()) return;
    }
  }
  // Remache (o el que lo encabeza) lo empuja: Tuerca sale para atrás de un saltito, con la antena que se bambolea.
  function shove(w) {
    const K = crew[w], T = cast.tuerca;
    if (!K || !T || K.seg !== T.seg || Math.abs(K.x - T.x) > 46) return false;
    const dir = Math.sign(T.x - K.x) || 1, s = cast.nav.segs[T.seg];
    K.fistUntil = an.frame + 24; K.face = dir;
    T.hop = { t: 0, dur: 14 };
    T.ant.v += dir * 3;
    cast.goTo(T.seg, clamp(T.x + dir * 16, s.x0, s.x1), 1.6);
    an.sfxPlay('boing', 'tuerca');
    later(30, () => { if (cast.tuerca === T) K_.sayCat('tuerca', 'tuerca_molestan', { life: 200, always: true }); });
    // Pico: si es amigo de Tuerca, lo defiende; si no, como buen loro, repite el insulto.
    const P = crew.pico;
    if (P && !P.away && !['fly', 'shoulder', 'cookie', 'devil'].includes(P.mode)) {
      if (stance(g(), 'pico') === 'traidor') later(60, () => { if (crew.pico === P && B.bully) { ctx.pico.squawk(P, 'pico_defiende', 'enojado', 200); later(50, () => endBully('pico')); } });
      else if (R() < 0.5) later(70, () => { if (crew.pico === P) ctx.pico.squawk(P, 'pico_insulta', 'contento', 160, true); });
    }
    onEvent({ type: 'barra-shove', by: w, victim: 'tuerca' });
    return true;
  }
  // Tuerca, triste, llora y se esconde; a la familia le cree menos (y al agente, más).
  function cry() {
    const T = cast.tuerca;
    if (!T) return false;
    K_.sayCat('tuerca', 'tuerca_molestan', { life: 220, always: true });
    for (let i = 0; i < 6; i++) later(i * 8, () => { if (cast.tuerca === T) an.emit.drop(OX + T.x + (i & 1 ? 5 : -5), OY + T.y - 10, (i & 1 ? 0.4 : -0.4), -0.5, { kind: 'tear', floor: OY + T.y + 1, life: 40 }); });
    endBully('lloró');
    return true;
  }
  function endBully(why) {
    const S = B.bully, f = an.frame, T = cast.tuerca;
    if (!S) return;
    B.bully = null;
    B.nextBully = f + 1800 + Math.floor(R() * 900);
    const members = S.crew.filter(w => crew[w] && crew[w].mode === 'bully');
    for (const w of members) { const K = crew[w]; K.mode = 'idle'; K.bully = null; }
    const ag = K_.agentPos();
    if (why === 'agente') {
      // Llegó el agente: se escapan, cada uno a ponerse a salvo; Tuerca respira.
      for (const w of members) {
        const K = crew[w];
        feelK(K, 'miedo', 120);
        if (K_.ready(w + '_huye', 240)) { K_.mark(w + '_huye'); say(w, w + '_huye', { life: 100, urgent: true }); }
        takeCover(K, ag, true);
      }
      if (T && !T.hurt) { T.frozenUntil = 0; T.mood = 'contento'; T.moodUntil = f + 150; T.nextHint = Math.min(T.nextHint, f + 120); later(40, () => { if (cast.tuerca === T) K_.sayCat('tuerca', 'tuerca_alivio', { life: 200, always: true }); }); }
    } else if (why === 'lloró' || why === 'fin') {
      if (T && !T.hurt) {
        bullied(g(), 'tuerca', members);
        T.mood = 'triste'; T.moodUntil = f + 700; T.decided = -1e9; T.frozenUntil = 0;
        const hideFrom = crew[members[0]] || ag;
        T.nextHint = Math.min(T.nextHint, f + 400);                                    // busca un aliado: el agente
        if (cast.hideTuerca) { cast.hideTuerca(hideFrom); T.frozenUntil = f + 400; }       // se queda escondido, llorando
        // Centinela, el jefe malo: se ríe del que llora.
        if (K_.centinelaAwake() && K_.watched('tuerca') === 'centinela') later(80, () => say('centinela', 'centinela_tuerca_llora', { life: 250 }));
      }
      const laugher = members.find(w => w === 'tornillo' || w === 'remache');
      if (laugher) later(30, () => { if (crew[laugher]) ctx.cackle(crew[laugher]); });
    }
    onEvent({ type: 'barra-bully-end', why, who: members });
  }

  // ======================= Clavija coquetea (y convence) =======================
  // Lo que se leyó (fuentes en el README): nos convence más el que nos cae bien, y el atractivo ayuda (Cialdini: la
  // simpatía; el efecto halo de Thorndike); congraciarse con halagos (Jones); Colombina, la criada astuta y coqueta de la
  // commedia dell'arte, que maneja a todos, y la femme fatale del cine. Guiña un ojo, tira besos (corazones), mueve la
  // cadera al caminar. Le funciona con casi todos: Centinela se pone nervioso y le hace caso (la perdona, reta a Bulón);
  // los de la barra se ponen colorados y la siguen a ella; Tuerca le dice dónde está el agente; con Nabla, casi nunca
  // ("Belleza: irrelevante.").
  const CHARM = { centinela: 0.7, nabla: 0.12, bulon: 0.55, remache: 0.85, tornillo: 0.5, perno: 0.9, tuerca: 0.8, pico: 0.6, chaveta: 0.65 };
  // Dónde está (para acercarse) y si se puede.
  function flirtPos(t) {
    if (t === 'centinela') { if (!K_.centinelaAwake() || an.active.teleport) return null; const c = K_.centinelaPos(); return { x: c.x + 12, y: c.y + 21, fly: true }; }
    if (t === 'nabla') { const N = cast.nabla; return N && !N.asleep && !N.arrive ? { x: N.x, y: N.y + 11, fly: true } : null; }
    if (t === 'tuerca') { const T = cast.tuerca; return T && !T.hurt && !T.hidden ? { x: T.x, y: T.y, seg: T.seg } : null; }
    if (t === 'pico') { const P = crew.pico; return P && !P.away && P.mode === 'perch' && P.perch ? { x: P.x, y: P.perch.floor, fly: true } : null; }
    const K = crew[t];
    return K && K !== crew.clavija && !K.hidden && available(K) ? { x: K.x, y: K.y, seg: K.seg } : null;
  }
  function flirtSomeone(C) {
    if (!K_.ready('clavija_flirt', 700)) return false;
    const pool = [];
    // De novia de Tuerca (src/game/amor.js), le coquetea sólo a él.
    const only = cast.amorKit && cast.amorKit.flirtOnly();
    for (const [t, wgt] of [['centinela', 3], ['nabla', 1], ['tuerca', 2], ['pico', 1], ['chaveta', 1], ['bulon', 1], ['remache', 1], ['tornillo', 1], ['perno', 1]]) {
      if ((!only || t === only) && flirtPos(t)) for (let i = 0; i < wgt; i++) pool.push(t);
    }
    if (!pool.length) return false;
    K_.mark('clavija_flirt');
    return startFlirt(C, pool[Math.floor(R() * pool.length)]);
  }
  function startFlirt(C, t) {
    if (!C || !flirtPos(t) || C.ride || C.call) return false;
    endChatOf(C);
    C.mode = 'flirt'; C.flirt = { t, phase: 'go', until: an.frame + 420, retarget: 0 }; C.hidden = null; C.hideBehind = null;
    onEvent({ type: 'barra-flirt', who: 'clavija', to: t });
    return true;
  }
  function stepFlirt(C) {
    const F = C.flirt, f = an.frame;
    const p = F && flirtPos(F.t);
    if (!F || !p || f > F.until) { C.mode = 'idle'; C.flirt = null; return; }
    if (F.phase !== 'go') { C.face = Math.sign(p.x - C.x) || C.face; C.arms = f < (C.kissUntil || 0) ? 'kiss' : 'hips'; return; }
    // A su lado: en su plataforma, a 18 píxeles (si vuela, abajo, a 10).
    const s = p.seg !== undefined ? cast.nav.segs[p.seg] : segBelow(p.x, p.y);
    if (!s) { C.mode = 'idle'; C.flirt = null; return; }
    const side = Math.sign(C.x - p.x) || 1;
    const want = clamp(p.x + side * (p.fly ? 10 : 18), s.x0, s.x1);
    if (C.seg !== s.id || Math.abs(C.x - want) > 5 || C.moving) {
      if (!C.moving && f >= F.retarget) { F.retarget = f + 20; if (!K_.goTo(C, s.id, freeSpot(C, s.id, want), DEVILS.clavija.speed + 0.2)) { C.mode = 'idle'; C.flirt = null; } }
      return;
    }
    // La pose: guiña un ojo, tira un beso (corazones) y le dice algo lindo.
    F.phase = 'pose';
    C.face = Math.sign(p.x - C.x) || C.face;
    C.winkUntil = f + 40; C.kissUntil = f + 50;
    hearts(C.x + C.face * 5, C.y - 10, C.face, 3);
    const cat = ['centinela', 'nabla', 'tuerca'].includes(F.t) ? 'clavija_' + F.t : 'clavija_coquetea';
    say('clavija', cat, { feel: 'coqueta', life: 300, chat: true, then: () => resolveFlirt(C, F) });
    F.until = f + 420;
    later(330, () => resolveFlirt(C, F));                                              // (si no se llegó a decir)
  }
  // ¿Lo convenció? (la probabilidad de cada uno, y más si ella tiene más rango). force: para las pruebas.
  function resolveFlirt(C, F, force = null) {
    if (!F || F.done || C.flirt !== F) return;
    F.done = true;
    const t = F.t, f = an.frame;
    const ok = force ?? F.force ?? (R() < Math.min(0.97, CHARM[t] * (0.75 + 0.5 * g().status.clavija)));
    C.mode = 'idle'; C.flirt = null;
    let effect = null;
    if (t === 'centinela') {
      if (ok) {
        an.feel('coqueteo');
        const h = an.headPos();
        if (h) for (let i = 0; i < 3; i++) later(i * 10, () => an.emit.drop(h.x + (i - 1) * 4, h.y - 2, (i - 1) * 0.2, -0.4, { kind: 'heart', life: 50 }));
        prestige(g(), 'clavija', 0.06);
        // Si la iban a castigar, la perdona; si no, a veces le pide que rete a Bulón (y Bulón queda mal).
        const pardon = (an.active && an.active.call && an.active.call.who === 'clavija') || (cast.nablaCall && cast.nablaCall.who === 'clavija');
        say('centinela', 'centinela_clavija', { life: 600, then: () => {
          if (pardon) {
            if (an.active && an.active.call && an.active.call.who === 'clavija') an.active.call = null;
            if (cast.nablaCall && cast.nablaCall.who === 'clavija') cast.nablaCall = null;
            onEvent({ type: 'barra-pardon', who: 'clavija', by: 'centinela' });
          } else if (crew.bulon && B.leader === 'bulon' && (F.force === true || R() < 0.7)) {
            say('clavija', 'clavija_pide', { feel: 'coqueta', life: 500, then: () => say('centinela', 'centinela_reta_bulon', { life: 500, then: () => {
              prestige(g(), 'bulon', -0.12);
              if (crew.bulon) feelK(crew.bulon, 'triste', 500);
              onEvent({ type: 'barra-persuade-effect', who: 'clavija', to: 'centinela', effect: 'reta_bulon' });
            } }) });
          }
        } });
        effect = pardon ? 'perdon' : 'favor';
      } else say('centinela', 'centinela_clavija_no', { life: 500 });
    } else if (t === 'nabla') {
      const N = cast.nabla;
      if (ok && N) {
        N.charmedUntil = f + 150;
        prestige(g(), 'clavija', 0.12);
        if (N.hunt && N.hunt.target && N.hunt.target.who === 'clavija') { N.hunt = null; N.mode = 'watch'; onEvent({ type: 'barra-pardon', who: 'clavija', by: 'nabla' }); }
        if (N.beam && N.beam.target === 'clavija') N.beam = null;
        say('nabla', 'nabla_clavija', { life: 500 });
        effect = 'nabla';
      } else { if (N) N.squintUntil = f + 70; say('nabla', 'nabla_clavija_no', { life: 500 }); }
    } else if (t === 'tuerca') {
      const T = cast.tuerca;
      // Ya enamorada de él (src/game/amor.js): el coqueteo es de verdad, no para sacarle nada.
      if (T && cast.amorKit && cast.amorKit.sweet()) { cast.amorKit.sweetFlirt(); effect = 'amor'; }
      else if (ok && T) {
        T.blushUntil = f + 180; T.hop = { t: 0, dur: 14 };
        // Nervioso, le dice dónde está el agente; ella corre a contárselo al jefe.
        K_.sayCat('tuerca', 'tuerca_clavija', { life: 250, always: true, feel: 'nervioso', then: () => {
          const ag = K_.agentPos();
          if (!ag.dead && crew.clavija === C) { C.pointUntil = an.frame + 60; C.pointAt = { x: ag.cx, y: ag.cy, until: an.frame + 60 }; later(40, () => { if (alive(C)) report(C, 'agente'); }); }
        } });
        effect = 'dato';
      }
    } else if (t === 'pico') {
      const P = crew.pico;
      if (ok && P && !P.away) { hearts(P.x, P.y - 14, P.face || 1, 2); ctx.pico.squawk(P, 'pico_clavija', 'contento', 200, true); prestige(g(), 'clavija', 0.02); }
    } else if (t === 'chaveta') {
      const K = crew.chaveta;
      if (ok && K) { K.blushUntil = f + 200; say('chaveta', 'chaveta_clavija', { feel: 'drama', life: 200, then: () => { if (crew.chaveta === K && crew.faint) crew.faint(); } }); }
    } else {
      const K = crew[t];
      if (ok && K) {
        K.blushUntil = f + 180; K.hop = { t: 0, dur: 12 };
        K.smitten = f + 900;                                                          // la sigue a ella un rato
        say(t, t + '_clavija', { feel: 'nervioso', life: 220 });
        prestige(g(), 'clavija', 0.03);
        if (t === 'bulon') prestige(g(), 'bulon', -0.04);                             // (se distrajo el que manda)
        effect = 'sigue';
      }
    }
    if (ok) { feelK(C, 'contento', 160); if (t !== 'centinela' && R() < 0.5) say('clavija', 'clavija_gana', { feel: 'coqueta', life: 200, delay: 40 }); }
    else { feelK(C, 'enojado', 90); say('clavija', 'clavija_puchero', { life: 150, delay: 30 }); }
    if (cast.amorKit) cast.amorKit.flirted(t, ok);                                     // (Tuerca la vio: celoso)
    onEvent({ type: 'barra-persuade', who: 'clavija', to: t, ok, effect });
  }

  // Un lugar libre cerca de x en la plataforma (que no se pisen: a 13 píxeles o más de los otros que andan por ahí).
  function freeSpot(K, seg, x) {
    const s = cast.nav.segs[seg];
    const at = O => (O.goalSeg === seg ? O.goalX : O.x);
    const taken = [...B.here.filter(w => crew[w] && crew[w] !== K && crew[w].seg === seg).map(w => at(crew[w])),
      ...[cast.tuerca, crew.chaveta].filter(O => O && O.seg === seg).map(at)];
    for (const d of [0, 14, -14, 28, -28, 42, -42]) {
      const c = clamp(x + d, s.x0, s.x1);
      if (taken.every(t => Math.abs(t - c) >= 13)) return c;
    }
    return clamp(x, s.x0, s.x1);
  }
  // ======================= de guardia (separados y escondidos)... pero se buscan para charlar =======================
  // Lo que se leyó (fuentes en el README): la necesidad de pertenencia (Baumeister y Leary) y la afiliación (Schachter:
  // con miedo o aburridos, buscamos a otros); el aburrimiento de la guardia y la holgazanería en grupo (Latané); el
  // "detrás de escena" de Goffman (sin el jefe mirando, se relajan). Cada uno de guardia en su puesto, separado de los
  // otros y escondido detrás de un mueble (se asoma cada tanto); con el tiempo le dan ganas de charlar (más a los más
  // sociables: Tornillo y Clavija), va a buscar a otro y charlan: los chismes de la familia, los chistes, el rango, la
  // torre, los coqueteos de Clavija... Mientras charlan están distraídos: no vigilan (sólo ven al agente si lo tienen
  // encima). Si Centinela o Nabla los ven charlando, los retan ("¡A sus puestos!") y vuelven, con un poco menos de
  // lealtad.
  const SOCIAL = { bulon: 0.6, clavija: 1.3, remache: 0.8, tornillo: 1.4, perno: 1.0 };   // las ganas de charlar
  const URGE = 0.0007;                                                                // (por cuadro: una vez cada ~25 s)
  // Los puestos de guardia: cada uno en un lugar distinto (lejos de los otros y del agente), detrás de un mueble que lo
  // tape, si se puede.
  function pickPosts(hosted, ag) {
    const cands = [];
    for (const s of cast.nav.segs) {
      if (s.lift) continue;                                                             // (en un piso de ascensor, no: se mueve)
      let any = false;
      for (const fz of cast.nav.furnitureOn[s.id]) {
        // (los mismos lugares donde se puede esconder: los costados de los muebles anchos y arriba de los bajos)
        const xs = [...(fz.w >= 3 ? [8 * fz.col + 8, 8 * (fz.col + fz.w) - 8] : []), ...(8 * fz.h - 9 <= 20 ? [8 * fz.col + 4 * fz.w] : [])];
        for (const x of xs) {
          if (x < s.x0 || x > s.x1) continue;
          const cov = K_.coverage(fz, x, s.y);
          if (cov >= 0.7) { cands.push({ seg: s.id, x: Math.round(x), y: s.y, cov }); any = true; }
        }
      }
      if (!any) cands.push({ seg: s.id, x: Math.round((s.x0 + s.x1) / 2), y: s.y, cov: 0 });
    }
    // (lejos también de Chaveta y de Tuerca, que ya están en la sala: que no se escondan detrás del mismo mueble)
    const others_ = [crew.chaveta, cast.tuerca].filter(Boolean).map(O => ({ seg: O.seg, x: O.hideBehind ? O.hideBehind.x : O.x, y: O.y }));
    const posts = [];
    for (let i = 0; i < hosted.length; i++) {
      let best = null, bs = -Infinity;
      for (const c of cands) {
        const near_ = [...posts, ...others_];
        if (near_.some(p => p.seg === c.seg && Math.abs(p.x - c.x) < 24)) continue;
        const spread = near_.length ? Math.min(...near_.map(p => hyp(p.x - c.x, 1.5 * (p.y - c.y)))) : 160;
        const sc = 150 * c.cov + Math.min(160, spread) + 0.6 * Math.min(110, hyp(c.x - ag.cx, c.y - ag.feet)) + R() * 25;
        if (sc > bs) { bs = sc; best = c; }
      }
      posts.push(best || cands[i % cands.length]);
    }
    return posts;
  }
  // A su puesto: escondido detrás del mueble (si hay) o parado de guardia.
  function settleAtPost(K, ag) {
    K.mode = 'post'; K.hidden = null; K.hideBehind = null;
    if (cast.nav.furnitureOn[K.seg].length) {
      const s0 = agentSeg(ag);
      K_.hide(K, s0 && s0.id === K.seg ? ag : { x: -999, cx: -999 });              // (el agente sólo cuenta si está en su plataforma)
      if (K.hideBehind) { K.hideUntil = an.frame + 1e9; K.post.x = K.hideBehind.x; }
      else { K.mode = 'post'; K.route = []; K.goalSeg = K.seg; K.goalX = K.x; }    // (ningún mueble lo tapa: parado de guardia)
    }
  }
  function goPost(K, ag) {
    const P = K.post;
    if (!P) { K.mode = 'idle'; return; }
    K.mode = 'return'; K.hidden = null; K.hideBehind = null; K.distracted = false;
    if (!K_.goTo(K, P.seg, P.x, DEVILS[K.who].speed + 0.3)) { K.post = { seg: K.seg, x: K.x }; settleAtPost(K, ag); }
  }
  function stepReturn(K, ag) {
    const P = K.post;
    if (!P) { K.mode = 'idle'; return; }
    if (K.moving) return;
    if (K.seg === P.seg && Math.abs(K.x - P.x) <= 2) { settleAtPost(K, ag); return; }
    if (!K_.goTo(K, P.seg, P.x, DEVILS[K.who].speed + 0.3)) { K.post = { seg: K.seg, x: K.x }; settleAtPost(K, ag); }
  }
  // Los que están disponibles para algo de a varios (de guardia, charlando o volviendo; no en una alarma ni ocupados).
  const available = K => !!K && !K.ride && !K.rider && !K.jump && !K.anticip && K.faintUntil <= an.frame && !K.call && !K.onto && !K.cover && !K.mission
    && !K.amor && ['idle', 'post', 'hide', 'chat', 'visit', 'return'].includes(K.mode) && (K.mode !== 'hide' || !!K.post);
  const inAlarm = () => B.here.some(w => crew[w] && (crew[w].cover || crew[w].mode === 'report' || crew[w].call));
  // Con ganas de charlar: va a buscar a alguien (si hay una charla armada, se suma; Perno busca al que manda; el que
  // está enamorado de Clavija, a ella; los demás, al más cercano).
  function seekChat(K) {
    const f = an.frame;
    if (inAlarm() || cast.scene || B.bully) return false;
    const reach = O => O.seg === K.seg || !!K_.route(K.seg, O.seg);
    const cands = B.here.filter(w => crew[w] && crew[w] !== K && available(crew[w]) && reach(crew[w]));
    if (!cands.length) { K.urge = 0.4; return false; }
    const chatting = cands.filter(w => crew[w].mode === 'chat');
    let to = null;
    if (chatting.length) to = chatting[0];
    else if (K.smitten > f && cands.includes('clavija')) to = 'clavija';
    else if (K.who === 'perno' && B.leader && cands.includes(B.leader)) to = B.leader;
    else to = cands.slice().sort((a, b) => hyp(crew[a].x - K.x, crew[a].y - K.y) - hyp(crew[b].x - K.x, crew[b].y - K.y))[0];
    K.mode = 'visit'; K.visit = { to, until: f + 900, retarget: 0 }; K.hidden = null; K.hideBehind = null; K.distracted = true;
    onEvent({ type: 'barra-visit', who: K.who, to });
    return true;
  }
  function stepVisit(K) {
    const V = K.visit, f = an.frame, O = V && crew[V.to];
    if (!V || !O || !available(O) || f > V.until) { K.visit = null; goPost(K, K_.agentPos()); return; }
    const s = cast.nav.segs[O.seg];
    const side = Math.sign(K.x - O.x) || 1;
    const want = clamp(O.x + side * 15, s.x0, s.x1);
    if (K.seg !== O.seg || Math.abs(K.x - want) > 4 || K.moving) {
      if (!K.moving && f >= V.retarget) { V.retarget = f + 20; if (!K_.goTo(K, O.seg, freeSpot(K, O.seg, want), DEVILS[K.who].speed + 0.2)) { K.visit = null; goPost(K, K_.agentPos()); } }
      return;
    }
    // Llegó: se suma a la charla (o la arma).
    K.visit = null;
    let C = B.chats.find(c => c.members.includes(V.to));
    if (!C) { C = { members: [V.to], until: f + 420 + Math.floor(R() * 300), next: f + 30, turn: 0 }; B.chats.push(C); joinChat(O); }
    C.members.push(K.who); joinChat(K);
    C.until = Math.max(C.until, f + 240);
    say(K.who, K.who + '_vamos', { chat: true, life: 200 });
    onEvent({ type: 'barra-chat', who: C.members.slice() });
  }
  function joinChat(K) {
    K.mode = 'chat'; K.hidden = null; K.hideBehind = null; K.distracted = true; K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
  }
  // Charlando: se miran; por turnos, cada uno a su manera (el chisme, el chiste, el rango, la torre, el coqueteo).
  function stepChatMember(K) {
    const C = B.chats.find(c => c.members.includes(K.who));
    if (!C) { goPost(K, K_.agentPos()); return; }
    const others_ = C.members.filter(w => w !== K.who && crew[w]);
    const O = others_.length ? crew[others_[0]] : null;
    if (O && !K.moving) K.face = Math.sign(O.x - K.x) || K.face;
    K.arms = armsFor(K);
  }
  function stepChats(ag) {
    const f = an.frame;
    for (const C of B.chats.slice()) {
      C.members = C.members.filter(w => crew[w] && crew[w].mode === 'chat');
      if (C.members.length < 2 || f >= C.until || inAlarm()) { endChat(C); continue; }
      // ¿Los ve un jefe? (de guardia, charlando: distraídos) → los reta.
      const cx = C.members.reduce((n, w) => n + crew[w].x, 0) / C.members.length, cy = crew[C.members[0]].y - 8;
      const boss = K_.watchedBy(cx, cy);
      if (boss && K_.ready('barra_reta_charla', 600) && !cast.scene) { scoldChat(C, boss); continue; }
      if (f < C.next || an.busy() || cast.pending.length) continue;
      C.next = f + 90 + Math.floor(R() * 60);
      const w = C.members[C.turn++ % C.members.length], K = crew[w];
      chatTurn(K, C);
    }
  }
  // Un turno de la charla: cada uno a su manera.
  function chatTurn(K, C) {
    const w = K.who, f = an.frame, mates = C.members.filter(x => x !== w);
    const d = R();
    switch (w) {
      case 'tornillo':
        if (d < 0.3 && leapfrog(K)) return;
        if (d < 0.45 && tryBoost(K, null, 'mira')) return;
        say(w, 'tornillo_chiste', { chat: true, then: () => laughAlong(K) });
        return;
      case 'clavija':
        if (d < 0.35 && mates.some(x => x !== 'clavija') && startFlirt(K, mates[Math.floor(R() * mates.length)])) return;
        if (d < 0.5 && mates.includes('bulon') && !B.challenged && tryChallenge()) return;
        say(w, d < 0.75 ? 'clavija_charla' : 'clavija_aparte', { chat: true, feel: d < 0.75 ? null : 'secreto' });
        return;
      case 'remache':
        if (d < 0.4 && crew.pico && !crew.pico.away && rivalBanter(K)) return;
        say(w, 'remache_charla', { chat: true }); K.fistUntil = f + 40;
        return;
      case 'perno':
        if (B.leader && mates.includes(B.leader) && d < 0.5 && echo()) return;
        say(w, 'perno_charla', { chat: true, feel: d < 0.3 ? 'miedo' : null });
        return;
      default:
        if (d < 0.3) ctx.cackle(K);
        else say(w, 'bulon_charla', { chat: true });
    }
  }
  function endChat(C) {
    B.chats = B.chats.filter(c => c !== C);
    const ag = K_.agentPos();
    for (const w of C.members) {
      const K = crew[w];
      if (!K || K.mode !== 'chat') continue;
      K.urge = -0.2 - R() * 0.3; K.distracted = false;
      goPost(K, ag);
    }
  }
  // Los vio un jefe charlando de guardia: "¡A sus puestos!"; un poco menos leales, asustados y después tristes; vuelven
  // corriendo a sus puestos (y por un rato no tienen ganas de charlar).
  function scoldChat(C, boss) {
    const f = an.frame;
    K_.mark('barra_reta_charla');
    B.chats = B.chats.filter(c => c !== C);
    say(boss, boss === 'nabla' ? 'nabla_reta_charla' : 'centinela_reta_charla', { life: 300, urgent: true });
    const ag = K_.agentPos();
    C.members.forEach((w, i) => {
      const K = crew[w];
      if (!K) return;
      scold(g(), w);
      feelK(K, 'miedo', 70);
      later(70, () => { if (crew[w] === K) feelK(K, 'triste', 300); });
      K.urge = -1 - R() * 0.5; K.distracted = false;
      if (i === 0) say(w, w + '_aguanta', { life: 200, delay: 20 });
      goPost(K, ag);
      if (K.mode === 'return') K.speed = DEVILS[w].run;                                // corriendo
      // Perno, del susto, a veces se escapa de la sala (y vuelve más tarde: src/game/emotes.js).
      if (w === 'perno' && cast.emotes && cast.emotes.chance(0.5)) later(50, () => { if (crew.perno === K) cast.emotes.start('perno', 'escapa'); });
    });
    onEvent({ type: 'barra-scold', by: boss, who: C.members.slice() });
  }
  // De guardia, solo: cada tanto, algo suyo (Perno tiembla; Tornillo se ríe solo; Clavija, el aparte; Remache le grita a
  // Pico si lo tiene cerca; con un jefe cerca, Bulón sale a hacerle una reverencia).
  function atPost(K, ag) {
    const w = K.who, boss = bossHere(), bp = boss && bossPos(boss);
    if (bp && hyp(bp.x - K.x, bp.y - K.y) < 110 && R() < 0.3 && K_.ready('barra_adula', 900)) { K.hidden = null; flatter(K, boss); later(90, () => { if (alive(K) && K.mode === 'post' && K.post) settleAtPost(K, ag); }); return; }
    const d = R();
    if (w === 'perno' && d < 0.4) feelK(K, 'miedo', 60);
    else if (w === 'tornillo' && d < 0.25) ctx.cackle(K);
    else if (w === 'clavija' && d < 0.25) say(w, 'clavija_aparte', { feel: 'secreto', chat: true });
    else if (w === 'remache' && d < 0.4 && crew.pico && !crew.pico.away) rivalBanter(K);
  }
  // Mientras charlan (distraídos), sólo ven al agente si lo tienen encima.
  const seesNow = (K, ag) => ctx.devilSees(K, ag) && (!K.distracted || hyp(ag.cx - K.x, ag.feet - K.y) < 40);
  // Si lo ve el agente mientras charla, se termina la charla (los demás vuelven a sus puestos).
  function endChatOf(K) {
    const C = B.chats.find(c => c.members.includes(K.who));
    if (C) { C.members = C.members.filter(w => w !== K.who); if (C.members.length < 2) endChat(C); }
  }
  // Adula al jefe; a veces el jefe contesta (y Perno repite).
  function flatter(K, boss) {
    const w = K.who;
    if (!K_.ready('barra_adula', 900)) return;
    K_.mark('barra_adula');
    K.bowUntil = an.frame + 70;
    say(w, w + '_jefe', { chat: true, then: () => {
      if (B.leader === w) B.lastLeaderLine = an.frame;
      if (R() < 0.5) say(boss, boss === 'nabla' ? 'nabla_barra' : 'centinela_barra', { delay: 30 });
    } });
  }
  // Perno le da la razón al que manda ("¡Eso! ¡Lo que dijo él!").
  function echo() {
    const P = crew.perno;
    if (!P || P.faintUntil > an.frame || B.leader === 'perno' || !K_.ready('perno_eco', 500)) return false;
    K_.mark('perno_eco');
    const L = B.leader && crew[B.leader];
    if (L) P.face = Math.sign(L.x - P.x) || P.face;
    say('perno', 'perno_eco', { chat: true });
    onEvent({ type: 'barra-echo', who: 'perno', leader: B.leader });
    return true;
  }
  // Después de un chiste de Tornillo, a veces alguien se ríe (Perno, nervioso) y Clavija lo baja.
  function laughAlong(K) {
    if (crew.perno && crew.perno !== K && R() < 0.6) later(30, () => { if (crew.perno) ctx.cackle(crew.perno, 'perno_risa'); });
    else if (crew.clavija && R() < 0.5) later(30, () => { if (crew.clavija) say('clavija', 'clavija_burla', { chat: true }); });
  }

  // ======================= el que manda y la que quiere mandar =======================
  // Clavija le discute a Bulón: si Clavija ya tiene más rango, se queda con el mando (la escena del golpe); si no, Bulón
  // se impone (y Clavija junta rango para la próxima).
  function tryChallenge() {
    if (cast.scene || !crew.bulon || !crew.clavija || B.challenged) return false;
    if (crew.bulon.faintUntil > an.frame || crew.clavija.faintUntil > an.frame) return false;
    const coup = g().status.clavija > g().status.bulon;
    if (!K_.startScene(coup ? 'barra_golpe' : 'barra_desafio')) return false;
    B.challenged = true;
    onEvent({ type: 'barra-challenge', who: 'clavija', to: 'bulon', coup });
    return true;
  }
  cast.extra.acts.barra_desafio = () => { challenge(g(), 'clavija', 'bulon'); if (crew.clavija) feelK(crew.clavija, 'enojado', 200); };
  cast.extra.acts.barra_golpe = () => {
    const won = challenge(g(), 'clavija', 'bulon');
    if (!won) return;
    const was = B.leader;
    B.leader = 'clavija';
    if (crew.bulon) feelK(crew.bulon, 'triste', 900);
    if (crew.clavija) { feelK(crew.clavija, 'contento', 300); crew.clavija.hop = { t: 0, dur: 14 }; }
    onEvent({ type: 'barra-leader', who: 'clavija', was, coup: true });
  };

  // ======================= el rango y la torre =======================
  // El rango (el salto rana): Tornillo salta por arriba de otro, que agacha la cabeza (src/game/cast.js, stepJumps).
  function leapfrog(K) {
    const s = cast.nav.segs[K.seg];
    const pool = [...B.here, ...(crew.chaveta ? ['chaveta'] : [])]
      .filter(w => w !== K.who && crew[w] && crew[w].seg === K.seg && free(crew[w]) && Math.abs(crew[w].x - K.x) >= 10 && Math.abs(crew[w].x - K.x) <= 50);
    if (!pool.length) return false;
    const O = crew[pool[Math.floor(R() * pool.length)]];
    const side = Math.sign(O.x - K.x) || 1;
    const xb = clamp(O.x + side * 18, s.x0, s.x1);
    if (Math.abs(xb - O.x) < 12) return false;
    const a = K_.arc(K.x, K.y, xb, K.y, [30, 26, 22]);                                   // (con el techo bajo, más bajito)
    if (!a) return false;
    K.nextJump = { ...a, ya: K.y, yb: K.y, to: K.seg, t: 0, dur: 24 };
    K.anticip = 4; K.face = side; K.legs = 'squash'; K.route = []; K.goalSeg = K.seg; K.goalX = xb;
    say(K.who, 'tornillo_rango', { life: 120, chat: true });
    onEvent({ type: 'barra-leapfrog', who: K.who, over: O.who });
    return true;
  }
  cast.extra.jumpers.push(() => B.here.filter(w => crew[w] && crew[w].jump)
    .map(w => { const K = crew[w]; return { who: w, x: K.x, y: K.y, ya: K.jump.ya, skip: K.onto || K.jump.from || null }; }));
  // A quién le molesta que le salte por arriba uno de la banda: a Remache (no se la aguanta), a Bulón (el que manda), a
  // Chaveta (el preferido de los jefes) y al que ya estaba enojado.
  cast.extra.grumpy = (w, by) => w === 'remache' || (w === 'bulon' && by !== 'agente') || (w === 'chaveta' && BARRA.includes(by))
    || !!(crew[w] && crew[w].mood === 'enojado');
  // La torre para mirar (Tornillo, que quiere ver más lejos) o para alcanzar a Pico (Remache): el de abajo, en su lugar
  // (o en x); el otro se le sube a la cabeza.
  function tryBoost(K, x, purpose) {
    const f = an.frame, s = cast.nav.segs[K.seg];
    if (f < (B.nextTower || 0) || !free(K) || s.x1 - s.x0 < 30) return false;
    const bases = BASES.filter(w => w !== K.who && crew[w] && free(crew[w]) && crew[w].seg === K.seg);
    if (!bases.length) return false;
    const bw = bases.sort((a, b) => Math.abs(crew[a].x - K.x) - Math.abs(crew[b].x - K.x))[0], Bs = crew[bw];
    B.nextTower = f + 900;
    Bs.mode = 'base'; Bs.task = { kind: 'base', rider: K.who, x: clamp(x ?? Bs.x, s.x0, s.x1), seg: Bs.seg, until: f + 650 };
    K.mode = 'climb'; K.climb = { base: bw, purpose, until: f + 650 };
    onEvent({ type: 'barra-tower', rider: K.who, base: bw, purpose });
    return true;
  }
  // La torre para llegar más alto: a una plataforma (target) a la que no se llega caminando. Busca dónde pararse el de
  // abajo (en una plataforma más baja a la que llega) para que, desde su cabeza, el otro pueda saltar hasta allá.
  function towerPlan(Bs, target) {
    let best = null, bd = Infinity;
    for (const s of cast.nav.segs) {
      if (s.lift || s.id === target.id || s.y <= target.y) continue;
      const r = s.id === Bs.seg ? [] : K_.route(Bs.seg, s.id);
      if (!r) continue;
      const riderY = s.y - 15 + 1 + hatTop(Bs) - 1;                                    // los pies del de arriba
      if (riderY - target.y > 50 || riderY - target.y < -4) continue;
      // Desde un costado de la plataforma de arriba (por debajo, se daría la cabeza).
      const xs = [];
      for (let x = Math.max(s.x0, target.x0 - 60); x <= Math.min(s.x1, target.x0 + 4); x += 4) xs.push([x, 1]);
      for (let x = Math.max(s.x0, target.x1 - 4); x <= Math.min(s.x1, target.x1 + 60); x += 4) xs.push([x, -1]);
      for (const [x, dir] of xs) {
        const xb = clamp(x + dir * 22, target.x0, target.x1);
        if (Math.abs(xb - x) < 6) continue;
        const d = Math.abs(x - Bs.x) + 60 * r.length;
        if (d >= bd) continue;
        const a = K_.arc(x, riderY, xb, target.y);
        if (a) { bd = d; best = { seg: s.id, x, xb, riderY }; }
      }
    }
    return best;
  }
  function tryTower(K, target, purpose, pool = null) {
    const f = an.frame;
    if (!K || f < (B.nextTower || 0) || !free(K) && K.mode !== 'chase' && !K.cover) return false;
    const bases = BASES.filter(w => w !== K.who && crew[w] && (free(crew[w]) || crew[w].cover) && (!pool || pool.includes(w)));
    for (const bw of bases) {
      const Bs = crew[bw], plan = towerPlan(Bs, target);
      if (!plan) continue;
      B.nextTower = f + 600;
      Bs.mode = 'base'; Bs.task = { kind: 'base', rider: K.who, x: plan.x, seg: plan.seg, until: f + 800 };
      K_.goTo(Bs, plan.seg, plan.x, DEVILS[bw].run);
      K.mode = 'climb'; K.climb = { base: bw, to: target.id, purpose, until: f + 800 };
      onEvent({ type: 'barra-tower', rider: K.who, base: bw, purpose, to: target.id });
      return true;
    }
    return false;
  }
  // El de abajo va a su lugar y espera quieto (con el otro arriba, lo sostiene).
  function stepBase(K) {
    const T = K.task, f = an.frame, Rd = T && crew[T.rider];
    if (!T || !Rd || f > T.until || (Rd.mode !== 'climb' && !Rd.ride && !Rd.onto)) { K.mode = 'idle'; K.task = null; return; }
    if (!K.moving && !K.rider && (K.seg !== T.seg || Math.abs(K.x - T.x) > 1)) K_.goTo(K, T.seg, T.x, DEVILS[K.who].run);
    if (!K.moving && Rd && !K.rider) K.face = Math.sign(Rd.x - K.x) || K.face;
    K.arms = K.rider ? 'hold' : 'down';
  }
  // El que se sube: se pone al lado del de abajo y, cuando está quieto en su lugar, salta a su cabeza.
  function stepClimb(K) {
    const C = K.climb, f = an.frame, Bs = crew[C.base];
    if (!Bs || f > C.until || Bs.faintUntil > f || Bs.ride || Bs.rider || Bs.hidden || Bs.mode !== 'base') {
      K.climb = null; K.mode = 'idle';
      if (Bs && Bs.mode === 'base') { Bs.mode = 'idle'; Bs.task = null; }
      return;
    }
    const T = Bs.task, s = cast.nav.segs[T.seg];
    if (C.ax === undefined) {
      const side = K.x < T.x ? -1 : 1;
      let ax = clamp(T.x + side * 12, s.x0, s.x1);
      if (Math.abs(ax - T.x) < 8) ax = clamp(T.x - side * 12, s.x0, s.x1);
      C.ax = ax;
    }
    if (Math.abs(C.ax - T.x) < 8) { K.climb = null; K.mode = 'idle'; Bs.mode = 'idle'; Bs.task = null; return; }   // no hay lugar
    if (K.seg !== T.seg || Math.abs(K.x - C.ax) > 1) { if (!K.moving && !K_.goTo(K, T.seg, C.ax, DEVILS[K.who].run)) C.until = 0; return; }
    if (Bs.moving || Bs.seg !== T.seg || Math.abs(Bs.x - T.x) > 1) return;               // espera que llegue
    const spot = devilHeadSpot(Bs, f);
    K.onto = Bs.who;
    K.nextJump = { xa: K.x, xb: spot.x, ya: K.y, yb: spot.y + 1, top: spot.y - 8, k: 1, dur: 16, to: Bs.seg, t: 0 };
    K.anticip = 4; K.face = Math.sign(Bs.x - K.x) || K.face; K.legs = 'squash';
  }
  // Cayó arriba de la cabeza del otro: se queda parado ahí (el de abajo baja un poco la cabeza por el peso).
  function mount(K) {
    const Bs = crew[K.onto], f = an.frame;
    K.onto = null;
    if (!Bs || Bs.rider || Bs.faintUntil > f || Bs.ride || Bs.hidden) { K.mode = 'idle'; K.climb = null; fallOff(K, null); return; }
    K.ride = Bs.who; Bs.rider = K.who; K.mode = 'ride'; K.squash = 0; K.rideAt = f;
    const C = K.climb || { purpose: 'mira' };
    K.rideUntil = f + (C.to !== undefined ? 160 : C.purpose === 'pico' ? 90 : 220);
    Bs.squash = 4;
    an.sfxPlay('boing', K.who);
    say(K.who, K.who + '_arriba', { chat: true, life: 160 });
    say(Bs.who, Bs.who + '_abajo', { chat: true, life: 220, delay: 10 });
    onEvent({ type: 'barra-stack', who: K.who, on: Bs.who, purpose: C.purpose });
  }
  function stepRide(K, ag) {
    const f = an.frame, Bs = crew[K.ride];
    if (K.hop) { K.hop.t++; if (K.hop.t >= K.hop.dur) K.hop = null; }
    if (K.squash > 0) K.squash--;
    if (!Bs || Bs.faintUntil > f || Bs.jump || Bs.hidden || f < (Bs.duckUntil || 0) || Bs.call) { fallOff(K, Bs); return; }
    const sp = devilHeadSpot(Bs, f);
    K.x = sp.x; K.y = sp.y; K.seg = Bs.seg; K.legs = 'stand'; K.moving = false;
    K.route = []; K.goalSeg = K.seg; K.goalX = K.x;
    K.face = Bs.face || K.face;
    K.arms = f < K.cackleUntil ? ((f >> 2) & 1 ? 'cackleA' : 'cackleB') : f < (K.fistUntil || 0) ? 'fistA' : 'up';   // haciendo equilibrio
    const C = K.climb;
    // Desde la cabeza del otro, salta más alto (a la plataforma a la que no llegaba).
    if (C && C.to !== undefined && f >= K.rideAt + 24 && jumpFromHead(K, C)) return;
    // Desde arriba ve más lejos: las plataformas de arriba, cerca.
    if (!K.saw && seesFromHead(K, ag)) { K.saw = true; K.sawAt = f; onSee(K, ag); }
    // Remache, desde arriba, le tira un manotazo a Pico.
    if (C && C.purpose === 'pico' && f >= K.rideAt + 12 && !C.swiped) {
      C.swiped = true;
      const P = crew.pico;
      K.hop = { t: 0, dur: 14, h: 8 }; K.fistUntil = f + 24;
      if (P && !P.away && Math.abs(P.x - K.x) < 16 && P.y >= K.y - 30) picoEscapes(P, K);
      else say(K.who, 'remache_alcanza', { chat: true });
    }
    if (f >= K.rideUntil) getDown(K, Bs);
  }
  function seesFromHead(K, ag) {
    const s = agentSeg(ag);
    if (!s || ag.dead) return false;
    const base = cast.nav.segs[K.seg];
    return !!base && s.id !== K.seg && s.y < base.y && s.y >= K.y - 30 && Math.abs(ag.cx - K.x) < 110;
  }
  function jumpFromHead(K, C) {
    const T_ = cast.nav.segs[C.to];
    if (!T_) return false;
    const toward = Math.sign((T_.x0 + T_.x1) / 2 - K.x) || 1;
    let a = null;
    for (const dir of [toward, -toward]) {
      const xb = clamp(K.x + dir * 22, T_.x0, T_.x1);
      if (Math.abs(xb - K.x) < 4) continue;
      a = K_.arc(K.x, K.y, xb, T_.y);
      if (a) break;
    }
    if (!a) { C.to = undefined; return false; }                                         // de acá no llega: mira nomás
    const Bs = crew[K.ride];
    K.ride = null;
    if (Bs) { Bs.rider = null; Bs.squash = 3; if (Bs.mode === 'base') { Bs.mode = 'idle'; Bs.task = null; } }
    K.jump = { ...a, ya: K.y, yb: T_.y, to: T_.id, t: 0, from: Bs ? Bs.who : null };
    K.climb = null; K.mode = 'idle'; K.reached = C.purpose === 'agente';
    an.sfxPlay('boing', K.who);
    onEvent({ type: 'barra-reach', who: K.who, seg: T_.id, from: Bs ? Bs.who : null });
    return true;
  }
  // Se baja (de un saltito, al costado) o se cae (si el de abajo se agacha, se va o lo lastiman).
  function getDown(K, Bs) {
    const s = cast.nav.segs[Bs ? Bs.seg : K.seg];
    const dir = R() < 0.5 ? -1 : 1;
    let xb = clamp(K.x + dir * 14, s.x0, s.x1);
    if (Math.abs(xb - K.x) < 6) xb = clamp(K.x - dir * 14, s.x0, s.x1);
    K.ride = null;
    if (Bs) { Bs.rider = null; Bs.squash = 3; if (Bs.mode === 'base') { Bs.mode = 'idle'; Bs.task = null; } }
    K.jump = { xa: K.x, xb, ya: K.y, yb: s.y, top: K.y - 6, k: 1, dur: 14, to: s.id, t: 0, from: Bs ? Bs.who : null };
    K.climb = null; K.mode = 'idle';
  }
  function fallOff(K, Bs) {
    getDown(K, Bs && crew[Bs.who] === Bs ? Bs : null);
    K.jump.top = K.y - 2;
    feelK(K, 'miedo', 90);
    say(K.who, K.who + '_cae', { life: 150 });
    onEvent({ type: 'barra-fall', who: K.who, from: Bs ? Bs.who : null });
  }

  // ======================= Remache y Pico: enemigos íntimos =======================
  // Se insultan (Remache primero; Pico le contesta) y a veces Remache lo corre.
  function rivalBanter(K) {
    const P = crew.pico;
    if (!P || P.away || P.mode === 'sleep' || hyp(P.x - K.x, P.y - K.y) > 170 || !K_.ready('barra_insulto', 700)) return false;
    K_.mark('barra_insulto');
    feelK(K, 'enojado', 150); K.face = Math.sign(P.x - K.x) || K.face; K.fistUntil = an.frame + 40;
    say('remache', 'remache_pico', { chat: true, then: () => {
      if (crew.pico === P && !P.away) { ctx.pico.feelP(P, 'enojado', 150); ctx.pico.squawk(P, 'pico_remache', 'enojado', 200, true); }
    } });
    onEvent({ type: 'barra-insult', by: 'remache', to: 'pico' });
    if (R() < 0.5) later(200, () => { if (crew.remache === K && K.mode === 'idle') startChase(K, 'insulto'); });
    return true;
  }
  function startChase(K, why) {
    if (!K || !free(K)) return false;
    K.mode = 'chase'; K.chase = { why, until: an.frame + 600, swipes: 0, next: an.frame + 20 };
    feelK(K, 'enojado', 600);
    onEvent({ type: 'barra-chase', who: K.who, why });
    return true;
  }
  function endChase(K, tired = false) {
    K.mode = 'idle'; K.chase = null;
    if (tired) feelK(K, 'enojado', 120);
  }
  // La plataforma que está debajo de algo (la primera hacia abajo).
  function segBelow(x, y) {
    let best = null;
    for (const s of cast.nav.segs) if (x >= s.x0 - 6 && x <= s.x1 + 6 && s.y >= y - 2 && (!best || s.y < best.y)) best = s;
    return best;
  }
  // Pico se le escapa riéndose ("¡No me alcanzás!") y se va a otro lado.
  function picoEscapes(P, K) {
    ctx.pico.feelP(P, 'contento', 150);
    ctx.pico.squawk(P, 'pico_burla', 'contento', 200, true);
    ctx.pico.moveSomewhere(P, K_.agentPos());
    onEvent({ type: 'barra-swipe', who: K.who });
  }
  function stepChase(K) {
    const P = crew.pico, f = an.frame, C = K.chase;
    if (!P || P.away || f > C.until) { endChase(K); return; }
    if (['fly', 'devil', 'shoulder', 'cookie'].includes(P.mode)) return;                 // espera que se pose
    const seg = segBelow(P.x, P.y);
    if (!seg) { endChase(K); return; }
    if (K.seg !== seg.id) {
      if (!K.moving && !K_.goTo(K, seg.id, clamp(P.x, seg.x0, seg.x1), DEVILS.remache.run)) {
        say('remache', 'remache_alcanza', { chat: true });
        endChase(K);
      }
      return;
    }
    const s = cast.nav.segs[K.seg];
    if (Math.abs(K.x - P.x) > 5) { if (!K.moving) K_.goTo(K, K.seg, clamp(P.x, s.x0, s.x1), DEVILS.remache.run); return; }
    if (K.moving || f < C.next) return;
    C.next = f + 40;
    if (P.y >= K.y - 26) {                                                              // lo alcanza saltando
      K.hop = { t: 0, dur: 16, h: 12 }; K.fistUntil = f + 20;
      picoEscapes(P, K);
      if (++C.swipes >= 3) endChase(K, true);
    } else {                                                                            // muy alto: ¡torre!
      endChase(K);
      if (!tryBoost(K, P.x, 'pico')) { say('remache', 'remache_alcanza', { chat: true }); feelK(K, 'enojado', 120); }
    }
  }
  // Las bromas de Pico (src/game/crew.js lo llama cuando está posado sin hacer nada): le roba la gorra a Remache o se le
  // para arriba de la cabeza. Con la gorra en el pico, después de un rato se la tira de vuelta (le cae en la cabeza).
  crew.picoHook = {
    ride(P) {
      const K = crew.remache, f = an.frame, O = P.onDevil;
      if (!K || !O || K.faintUntil > f || K.ride || K.rider || K.jump || K.hidden || f >= O.until) {
        if (O) { P.onDevil = null; ctx.pico.feelP(P, 'contento', 150); ctx.pico.squawk(P, 'pico_burla', 'contento', 200, true); }
        return false;
      }
      const sp = devilHeadSpot(K, f);
      P.x = sp.x; P.y = sp.y; P.face = K.face || P.face;
      // Remache salta y manotea para sacárselo de encima.
      if (f >= O.next) { O.next = f + 26; K.hop = { t: 0, dur: 14, h: 5 }; K.fistUntil = f + 20; if (++O.shakes >= 4) O.until = f + 1; }
      return true;
    },
    idle(P) {
      const K = crew.remache, f = an.frame;
      if (!K || K.faintUntil > f || K.ride || K.rider || K.jump || K.hidden || K.call || K.mode === 'report' || !P.perch || P.report) return false;
      // Le devuelve la gorra: se la tira desde arriba y le cae en la cabeza.
      if (P.cap && f - P.cap.at > 450) {
        P.cap.at = 1e9;
        ctx.pico.flyFollow(P, () => (crew.remache === K && !K.ride ? { x: Math.round(K.x), y: devilHeadSpot(K, an.frame).y - 22 } : null), () => {
          if (!P.cap) return;
          B.caps.push({ x: P.x, y: P.y - 2, vy: 0, floor: K.y, to: 'remache' });
          P.cap = null;
          ctx.pico.squawk(P, 'pico_toma', 'contento', 200, true);
          onEvent({ type: 'barra-cap-drop', by: 'pico', who: 'remache' });
        });
        return true;
      }
      if (P.cap || f < (B.nextPrank || 0)) return false;
      B.nextPrank = f + 900 + Math.floor(R() * 900);
      if (R() > 0.55 || hyp(K.x - P.x, K.y - P.y) > 170 || (K_.watched('pico') === 'centinela' && R() < 0.5)) return false;
      return prank(P, K, !K.capOff && R() < 0.5);
    },
    // Lastimaron a Pico o se va: se le cae la gorra (al piso, debajo).
    drop(P) {
      if (!P.cap) return;
      const x = P.x + (P.face || 1) * 8, s = segBelow(x, P.y);
      B.caps.push({ x, y: P.y - 4, vy: 0, floor: s ? s.y : 199, to: null });
      P.cap = null;
    },
  };
  function prank(P, K, steal) {
    const target = () => (crew.remache === K && !K.ride && K.faintUntil <= an.frame ? devilHeadSpot(K, an.frame) : null);
    if (!ctx.pico.flyFollow(P, target, () => {
      if (crew.remache !== K || K.ride || K.faintUntil > an.frame) return;
      if (steal && !K.capOff) {
        K.capOff = true;
        const C = colors.remache || devilColors('remache', vic.regs[0x21] & 15);
        P.cap = { hat: C.hat, band: C.band, at: an.frame };
        feelK(K, 'enojado', 400);
        ctx.pico.squawk(P, 'pico_gorra', 'contento', 220, true);
        say('remache', 'remache_gorra', { delay: 30, feel: 'enojado' });
        onEvent({ type: 'barra-cap-stolen', by: 'pico', who: 'remache' });
        ctx.pico.moveSomewhere(P, K_.agentPos());
        later(60, () => { if (crew.remache === K && K.capOff) startChase(K, 'gorra'); });
      } else {
        P.mode = 'devil'; P.onDevil = { who: 'remache', until: an.frame + 200, next: an.frame + 40, shakes: 0 };
        feelK(K, 'enojado', 260);
        ctx.pico.squawk(P, 'pico_cabeza', 'contento', 220, true);
        say('remache', 'remache_cabeza', { delay: 40, feel: 'enojado' });
        onEvent({ type: 'barra-pico-head', who: 'remache' });
      }
    })) return false;
    onEvent({ type: 'barra-prank', by: 'pico', who: 'remache', steal });
    return true;
  }
  crew.prank = (steal = true) => (crew.pico && crew.remache ? prank(crew.pico, crew.remache, steal) : false);
  // La gorra que cae: a la cabeza de Remache (se la devolvió Pico) o al piso (se le cayó al loro).
  function stepCaps() {
    if (!B.caps.length) return;
    const f = an.frame;
    for (const c of B.caps) {
      if (c.landed) continue;
      c.vy = Math.min(3, c.vy + 0.25); c.y += c.vy;
      const Rm = crew.remache;
      if (c.to === 'remache' && Rm && !Rm.ride) {
        const sp = devilHeadSpot(Rm, f);
        c.x += (sp.x - c.x) * 0.25;
        if (c.y >= sp.y + 2) {
          c.done = true;
          Rm.capOff = false;
          feelK(Rm, 'contento', 120);
          say('remache', 'remache_gorra_ok');
          onEvent({ type: 'barra-cap-back', who: 'remache' });
        }
      } else if (c.y >= c.floor) { c.y = c.floor; c.vy = 0; c.landed = true; }
    }
    B.caps = B.caps.filter(c => !c.done);
  }
  // Remache va a buscar su gorra al piso.
  function fetchCap(K) {
    const c = B.caps.find(q => q.landed);
    if (!c) return false;
    const s = K_.segAt(c.x, c.floor);
    if (!s) return false;
    if (K.seg === s.id && Math.abs(K.x - clamp(c.x, s.x0, s.x1)) < 4 && !K.moving) {
      c.done = true; B.caps = B.caps.filter(q => !q.done);
      K.capOff = false;
      feelK(K, 'contento', 120);
      say('remache', 'remache_gorra_ok');
      onEvent({ type: 'barra-cap-back', who: 'remache' });
      return true;
    }
    if (!K.moving && !K_.goTo(K, s.id, clamp(c.x, s.x0, s.x1), DEVILS.remache.run)) return false;
    return true;
  }

  // ======================= cada tanto, el grupo =======================
  function groupStep(ag) {
    const f = an.frame, L = B.leader;
    // Perno se va pareciendo al que manda (la conformidad de Asch).
    if (crew.perno && L && L !== 'perno') conform(g(), 'perno', L, 0.02);
    // ... y le copia la risa (el efecto camaleón).
    const LK = L && crew[L];
    if (LK && L !== 'perno' && crew.perno && f < LK.cackleUntil && f - (B.lastMimic || -1e9) > 300) {
      B.lastMimic = f;
      later(25, () => { if (crew.perno) ctx.cackle(crew.perno, 'perno_risa'); });
    }
    // Lo que el que manda acaba de decir (para que Perno le dé la razón).
    if (an.talk && an.talk.who === L && !an.talk.sfx) B.lastLeaderLine = f;
    // Cada tanto (sin el agente cerca ni Nabla mirando), el bullying a Tuerca.
    if (f % 60 === 0 && R() < 0.5) tryBully(ag);
    if (B.ordered && f - (B.orderAt || 0) > 1700) { B.ordered = false; B.alarm = null; }   // (antes de que vuelvan a mirar)
    // Remache y Pico se buchonean con Centinela.
    if (K_.centinelaAwake() && crew.remache && crew.pico && !crew.pico.away && !cast.scene && K_.ready('barra_rival_buchon', 2200) && R() < 0.12) {
      K_.mark('barra_rival_buchon');
      rivalSnitch();
    }
  }
  function rivalSnitch() {
    const P = crew.pico, Rm = crew.remache, f = an.frame;
    if (!free(Rm)) return false;
    K_.mark('barra_rival_buchon');                                                    // (como mucho cada 2200 cuadros)
    if (P.mode === 'sleep' || P.mode === 'eat') {
      Rm.pointUntil = f + 100; Rm.face = Math.sign(P.x - Rm.x) || Rm.face; Rm.pointAt = { x: P.x, y: P.y - 6, until: f + 100 };
      say('remache', 'remache_buchon_pico', { life: 400, then: () => say('centinela', 'centinela_reta_pico', { life: 400, then: () => {
        scold(g(), 'pico'); reward(g(), 'remache', 0.03);
        if (crew.pico === P && (P.mode === 'sleep' || P.mode === 'eat')) { P.mode = 'perch'; P.sleepy = 0; }
        if (crew.pico === P) ctx.pico.feelP(P, 'triste', 400);
        onEvent({ type: 'barra-snitch', by: 'remache', on: 'pico' });
      } }) });
      return true;
    }
    ctx.pico.squawk(P, 'pico_buchon_remache', 'contento', 250);
    say('centinela', 'centinela_reta_remache', { delay: 20, life: 400, then: () => {
      scold(g(), 'remache'); reward(g(), 'pico', 0.03);
      if (crew.remache === Rm) { feelK(Rm, 'enojado', 300); later(60, () => { if (crew.remache === Rm) rivalBanter(Rm); }); }
      onEvent({ type: 'barra-snitch', by: 'pico', on: 'remache' });
    } });
    return true;
  }
  crew.rivalSnitch = () => (crew.remache && crew.pico ? rivalSnitch() : false);

  // ======================= lo que les pasa a los otros =======================
  cast.extra.onHurt.push((who, source) => {
    const f = an.frame, P = crew.pico, Rm = crew.remache;
    // Enemigos íntimos: se preocupan (y lo disimulan).
    if (who === 'pico' && Rm && Rm.faintUntil <= f && !Rm.ride) later(100, () => {
      if (crew.remache !== Rm || Rm.faintUntil > an.frame) return;
      const s = cast.nav.segs[Rm.seg], Pp = crew.pico;
      if (Pp && free(Rm) && Math.abs(Pp.x - Rm.x) < 120) K_.goTo(Rm, Rm.seg, clamp(Pp.x, s.x0, s.x1), DEVILS.remache.run);
      feelK(Rm, 'triste', 160);
      say('remache', 'remache_preocupado', { life: 260 });
      later(170, () => { if (crew.remache === Rm) feelK(Rm, 'enojado', 120); });
      onEvent({ type: 'barra-concern', who: 'remache', for: 'pico' });
    });
    // (si Pico anda ocupado, en el hombro del jefe, espera un poco: lo intenta hasta ocho veces; si vuela, lo dice igual)
    const worry = tries => {
      if (crew.pico !== P || P.away || !crew.remache) return;
      if (['shoulder', 'cookie', 'devil'].includes(P.mode)) { if (tries > 0) later(30, () => worry(tries - 1)); return; }
      const Rr = crew.remache;
      const near = P.mode === 'fly' ? [] : ctx.pico.perches().filter(q => Math.abs(q.x - Rr.x) < 50 && Math.abs(q.floor - Rr.y) < 40);
      if (near.length) { const q = near[Math.floor(R() * near.length)]; ctx.pico.flyTo(P, q.x, q.y, () => { P.perch = q; }); }
      ctx.pico.feelP(P, 'triste', 220);
      talk('pico', 'pico_preocupado', { life: 260 });
      onEvent({ type: 'barra-concern', who: 'pico', for: 'remache' });
    };
    if (who === 'remache' && P && !P.away) later(90, () => worry(8));
    // El payaso se ríe de la desgracia ajena (y el que manda lo reta; el golpeado se enoja con él).
    const T_ = crew.tornillo;
    if (T_ && who !== 'tornillo' && source !== 'robot' && R() < 0.6) later(70, () => {
      if (crew.tornillo !== T_ || T_.faintUntil > an.frame || !ctx.cackle(T_, 'tornillo_risa')) return;
      if (B.leader === 'bulon' && crew.bulon && R() < 0.6) later(90, () => { if (crew.bulon) say('bulon', 'bulon_reta'); });
      if (crew[who] && BARRA.includes(who)) later(40, () => { if (crew[who]) feelK(crew[who], 'enojado', 200); });
    });
    // Si le pegaron al que manda: Clavija lo aprovecha; Perno se esconde.
    if (who === B.leader) {
      if (crew.clavija && who !== 'clavija') later(160, () => { if (crew.clavija) say('clavija', 'clavija_aprovecha', { feel: 'secreto', chat: true }); });
      const Pn = crew.perno;
      if (Pn && who !== 'perno' && free(Pn)) { feelK(Pn, 'miedo', 300); K_.hide(Pn, K_.centinelaPos() || K_.agentPos()); Pn.hideUntil = f + 400; }
    } else if (crew.clavija && who !== 'clavija' && BARRA.includes(who) && R() < 0.35) later(140, () => { if (crew.clavija) say('clavija', 'clavija_burla', { chat: true }); });
  });
  cast.extra.onSilenced.push(who => {
    // Callaron al que manda: Clavija lo aprovecha. A otro: el payaso se ríe (si no lo callaron a él).
    if (who.includes(B.leader) && crew.clavija && !who.includes('clavija')) later(200, () => { if (crew.clavija) say('clavija', 'clavija_aprovecha', { feel: 'secreto', chat: true }); });
    else if (crew.tornillo && !who.includes('tornillo') && R() < 0.5) later(120, () => { if (crew.tornillo) ctx.cackle(crew.tornillo, 'tornillo_risa'); });
  });
  // El agente se murió: el payaso y el pesado se ríen.
  an.listeners.push(what => {
    if (what !== 'death' || !cast.room) return;
    for (const w of ['tornillo', 'remache', 'bulon']) {
      const K = crew[w];
      if (K && R() < 0.6) { whenQuiet(() => { if (alive(K)) ctx.cackle(K); }); break; }
    }
  });

  // ======================= la pandilla (src/game/cast.js) =======================
  for (const w of BARRA) {
    cast.extra.memberAt[w] = () => { const K = crew[w]; return K && K.faintUntil <= an.frame ? { x: K.x, y: K.y - 8, feet: Math.round(K.y), mood: K.mood, flying: !!K.jump || !!K.ride } : null; };
    cast.extra.hurt[w] = source => {
      const K = crew[w], f = an.frame;
      if (!K || K.faintUntil > f || K.jump || K.ride || K.anticip) return false;
      if (K.rider && crew[K.rider]) fallOff(crew[K.rider], K);
      Object.assign(K, { call: null, report: null, task: null, climb: null, chase: null, hidden: null, hideBehind: null, mode: 'idle',
        cackleUntil: 0, faintUntil: f + 80, route: [], goalSeg: K.seg, goalX: K.x, onto: null });
      if (source === 'nabla') for (let i = 0; i < 6; i++) an.emit.spark(OX + K.x, OY + K.y - 8);
      feelK(K, 'miedo', 220);
      later(220, () => { if (crew[w] === K) feelK(K, 'triste', 600); });
      say(w, w + '_golpe', { feel: 'miedo' });
      onEvent({ type: 'crew-hurt', who: w, source });
      return true;
    };
    cast.extra.exit[w] = () => { const K = crew[w]; if (K && !K.ride) { K_.hide(K, K_.centinelaPos() || K_.agentPos()); K.hideUntil = an.frame + 900; } };
    cast.extra.scare[w] = frames => { const K = crew[w]; if (K) feelK(K, 'miedo', frames + 30); };
    cast.extra.feel[w] = (mood, frames) => { const K = crew[w]; if (K && K.faintUntil <= an.frame) feelK(K, mood, frames); };
    cast.extra.duck[w] = frames => {
      const K = crew[w], f = an.frame;
      if (!K || K.faintUntil > f || K.ride) return;
      if (f >= (K.duckUntil || 0)) K.duckAt = f;
      K.duckUntil = f + frames;
      if (w !== 'remache') feelK(K, 'miedo', frames + 10);                              // (Remache no se asusta)
    };
    cast.extra.gesture[w] = by => {
      const K = crew[w];
      if (!K || K.ride) return;
      K.fistUntil = an.frame + 40; K.hop = { t: 0, dur: 10 };
      feelK(K, 'enojado', 120);
      an.emit.emote('#@$%!', ctx.devilHead(K), 50, [2, 7]);
      say(w, w === 'bulon' && by === 'tornillo' ? 'bulon_reta' : w + '_salto', { feel: 'enojado' });
    };
    cast.extra.present[w] = () => !!(crew[w] && crew[w].faintUntil <= an.frame);
    an.present[w] = () => !!(crew[w] && ctx.devilSees(crew[w], K_.agentPos()));
    an.where[w] = () => (crew[w] && K_.showing() ? { x: crew[w].x, y: crew[w].y - 8 } : null);
  }

  // Las escenas de la barra (src/game/cast.js, chooseScene).
  cast.extra.scenes.push(() => {
    const has = w => K_.present(w), M = B.mem, n = BARRA.filter(has).length;
    if (has('centinela') && has('bulon') && n >= 2 && !M.jefe) { M.jefe = true; return 'barra_jefe'; }
    if (has('nabla') && has('bulon') && n >= 2 && !M.nabla) { M.nabla = true; return 'barra_nabla'; }
    if (has('remache') && has('pico') && !M.pico) { M.pico = true; return 'barra_pico'; }
    if (has('bulon') && has('clavija') && !B.challenged && crew.rand() < 0.35) {
      B.challenged = true;
      return g().status.clavija > g().status.bulon ? 'barra_golpe' : 'barra_desafio';
    }
    return null;
  });

  // Las "Z" de la siesta (src/game/terminal.js) salen también de los que duermen.
  cast.extra.sleepers.push(() => B.here.filter(w => crew[w] && crew[w].asleep)
    .map(w => ({ x: OX + Math.round(crew[w].x) + 5, y: OY + Math.round(crew[w].y) - 19 })));

  // ======================= dibujo =======================
  const behindNabla = K => !!(K.cover && K.cover.kind === 'jefe' && K.cover.spot && K.cover.spot.who === 'nabla' && cast.nabla
    && Math.abs(K.x - cast.nabla.x) < 14);
  cast.extra.draws.push((frame, layer) => {
    if ((layer !== 'back' && layer !== 'under') || !B.here.length) return;
    if (layer === 'back') for (const w of B.here) if (crew[w] && crew[w].call) ctx.drawCall(frame, crew[w]);
    const order = B.here.filter(w => crew[w] && behindNabla(crew[w]) === (layer === 'under')).sort((a, b) => level(crew[a]) - level(crew[b]));
    for (const w of order) ctx.drawOne(frame, crew[w], colors[w]);
    if (layer === 'back' && B.caps.length) drawCaps(frame);
  });
  function drawCaps(frame) {
    const C = colors.remache || devilColors('remache', vic.regs[0x21] & 15);
    const put = (x, y, c) => { if (x >= 0 && x < 320 && y >= 0 && y < 200) frame[(y + OY) * W + x + OX] = c; };
    for (const c of B.caps) {
      const x0 = Math.round(c.x), y0 = Math.round(c.y);
      for (let x = -3; x <= 3; x++) put(x0 + x, y0 - 2, C.hat);
      for (let x = -4; x <= 4; x++) put(x0 + x, y0 - 1, C.hat);
      for (let x = -4; x <= 7; x++) put(x0 + x, y0, C.hat);
      put(x0, y0 - 3, C.band); put(x0 + 1, y0 - 3, C.band);
    }
  }

  // Para las pruebas.
  crew.barraApi = { seekChat, scoldChat, chats: () => B.chats, goPost, orders, leapfrog, tryBoost, tryTower, towerPlan, startChase, rivalBanter, report, tryChallenge, echo, takeCover, safety,
    flightOf, guards, bully: () => tryBully(K_.agentPos()), endBully, flirt: (t, force = null) => { const C = crew.clavija;
      if (!C || !startFlirt(C, t)) return false; if (force !== null) C.flirt.force = force; return true; },
    // (los efectos del coqueteo, sin el camino: lo que pasa cuando la convence o no)
    persuade: (t, ok) => { const C = crew.clavija; if (!C) return false; const F = { t, phase: 'pose', force: ok }; C.flirt = F; resolveFlirt(C, F, ok); return true; },
    colors: () => colors };

  // El amor de Tuerca por Clavija (src/game/amor.js).
  installAmor({ m, an, cast, crew, onEvent, R, talk, later, feelK, hearts, DEVILS });
  return B;
}
