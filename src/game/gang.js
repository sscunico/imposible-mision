// La pandilla (modificación pedida por el usuario: NO es parte del juego original): los roles, la lealtad, el miedo y
// el rango de cada uno, quién está vigilado, los castigos y cuándo ayudan al agente a escondidas. Lo usan Centinela
// (src/game/android.js), Tuerca y Nabla (src/game/cast.js), la banda (src/game/crew.js) y la barra de diablitos
// (src/game/barra.js).
//
// Lo que se investigó y cómo se usa (fuentes en el README):
//  - Los roles. Las pandillas reales son más sueltas que una pirámide (los roles existen, pero son informales); los que
//    aparecen una y otra vez: el jefe que no se ve ("la cabeza siempre se mantiene oculta"), el lugarteniente o
//    cerebro que decide, los "soldados" que vigilan a los demás miembros, el "campana" que vigila y avisa, el aspirante
//    que busca estatus con actos que lo hagan quedar bien, y el que es demasiado bueno para el mal. Adentro, grupos
//    chicos con su cabecilla (la "barra" de la esquina de Whyte, con su jerarquía propia).
//  - Goffman (La presentación de la persona en la vida cotidiana): delante del público (el escenario) el equipo actúa
//    "la línea del partido"; detrás de escena, sin público, cada uno muestra lo que piensa. Acá: con un jefe mirando
//    actúan la lealtad; sin nadie, si la lealtad bajó, ayudan al agente.
//  - Milgram: la obediencia depende de que la autoridad esté cerca (65 % con el experimentador al lado, 20,5 % si da
//    las órdenes por teléfono). Vigilado = un jefe despierto a WATCH píxeles o menos.
//  - French y Raven (las bases del poder): el castigo (poder coercitivo) consigue obediencia, no compromiso: cada golpe
//    de un jefe baja la lealtad; también que lo callen a gritos o que lo reten; un premio (la galletita, que lo
//    feliciten) la sube un poco.
//  - Hirschman (Salida, voz y lealtad): ante el maltrato, el leal aguanta; el que duda protesta (la voz) cuando el jefe
//    no lo ve; el que ya no aguanta se va (la salida).
//  - El jefe malo (Bad Boss, en TV Tropes) termina en la traición por maltrato (Mook-Face Turn): con la lealtad baja,
//    se pasan del lado del agente.
//  - El rango (la jerarquía de dominancia de los grupos chicos, Whyte y Savin-Williams): en la barra manda el de más
//    rango de los que están; quedar humillado (un golpe, que lo callen) lo baja, y el que lo desafía y gana se lo saca.
//  - Asch (la conformidad): el seguidor se va pareciendo al que manda, también en la lealtad.
//  - La siesta (la clave de dormir de la terminal) es una orden de Elvin: la obedecen los leales y los jefes; Tuerca y
//    Pico nunca se duermen; el que ya no es leal (o el liberado) se queda despierto (obeysSiesta).
//  - Las tarjetas de liberar (src/game/freedom.js): cargada en una terminal, la del personaje lo libera de las órdenes
//    (free): lealtad 0, sin miedo y del lado del agente aunque lo miren.

export const ROLES = {
  elvin: 'jefe',            // el que no se ve
  nabla: 'lugarteniente',   // el cerebro: decide los castigos
  centinela: 'soldado',     // vigila a los miembros y le avisa a Nabla
  pico: 'campana',          // vigila y avisa
  chaveta: 'aspirante',     // busca estatus buchoneando y haciendo favores
  tuerca: 'nuevo',          // demasiado bueno para el mal (ayuda al agente a escondidas)
  // La barra de diablitos (src/game/barra.js): un grupo chico adentro de la familia, con su cabecilla.
  bulon: 'cabecilla',       // el que manda en la barra (de galera)
  clavija: 'estratega',     // la que piensa los planes y le quiere sacar el puesto
  remache: 'pesado',        // el de la fuerza, calentón (y enemigo íntimo de Pico)
  tornillo: 'payaso',       // el que hace reír (baja la tensión del grupo)
  perno: 'seguidor',        // hace lo que hace el que manda (la conformidad)
};
export const BARRA = ['bulon', 'clavija', 'remache', 'tornillo', 'perno'];
export const MEMBERS = ['tuerca', 'pico', 'chaveta', ...BARRA];
export const BOSSES = ['centinela', 'nabla'];
// Cómo empiezan: Tuerca ya duda (es el que ayuda al agente); Pico es leal; Chaveta, el más leal (quiere subir). En la
// barra, el pesado es el más leal a la familia; el payaso, el que menos (casi duda).
export const LOYALTY0 = { tuerca: 0.4, pico: 0.85, chaveta: 0.95, bulon: 0.8, clavija: 0.7, remache: 0.9, tornillo: 0.65, perno: 0.75 };
const FEAR0 = { tuerca: 0.3, pico: 0.1, chaveta: 0.1, bulon: 0.05, clavija: 0.1, remache: 0.05, tornillo: 0.1, perno: 0.4 };
// El rango de cada uno (de 0 a 1): en la barra manda el de más rango de los que están en la sala.
export const STATUS0 = { tuerca: 0.1, pico: 0.3, chaveta: 0.35, bulon: 1, clavija: 0.75, remache: 0.5, tornillo: 0.3, perno: 0.15 };
// De LOYAL para arriba es leal; abajo de TURNED, se pasó del lado del agente; en el medio, duda (ya no buchonea).
export const LOYAL = 0.6, TURNED = 0.3;
// Cuánto baja la lealtad: un golpe de un jefe, de un robot, ver cómo castigan a otro, que lo callen a gritos, que lo
// reten (porque lo buchonearon); cuánto sube con un premio.
export const DROP = { jefe: 0.25, robot: 0.08, testigo: 0.05, grito: 0.06, reto: 0.04, acoso: 0.05 }, REWARD = 0.1;
// Vigilado: un jefe despierto a esta distancia o menos (Milgram).
export const WATCH = 160;

const clamp01 = v => Math.max(0, Math.min(1, v));
const each = v => Object.fromEntries(MEMBERS.map(w => [w, v]));

export function createGang() {
  return {
    loyalty: { ...LOYALTY0 }, fear: { ...FEAR0 }, status: { ...STATUS0 },
    hurts: each(0), lastHurt: each(-1e9), offenses: each(0), lastOffense: each(-1e9), silenced: each(0),
    freed: new Set(),
  };
}

// Leal, duda o traidor (del lado del agente).
export const stance = (g, who) => (g.loyalty[who] >= LOYAL ? 'leal' : g.loyalty[who] >= TURNED ? 'duda' : 'traidor');

// Liberado con su tarjeta: ya no recibe órdenes (ni de Centinela, que también puede liberarse). La lealtad queda en 0 y
// el miedo se le va; de ahí en más no sube (ni premios ni la conformidad).
export function free(g, who) {
  if (!g.freed) g.freed = new Set();
  g.freed.add(who);
  if (who in g.loyalty) { g.loyalty[who] = 0; g.fear[who] = 0; }
}
export const isFree = (g, who) => !!(g && g.freed && g.freed.has(who));
// ¿Se duerme con la siesta? Los jefes, sí (salvo el liberado); los de la banda, mientras sigan siendo leales.
export const obeysSiesta = (g, who) => !isFree(g, who) && (!g || !(who in g.loyalty) || g.loyalty[who] >= LOYAL);

// Lo lastimaron: se asusta, y si fue un jefe, la lealtad baja mucho (si fue un robot, un poco). Humillado, baja de rango.
export function hurt(g, who, source, frame = 0) {
  if (!(who in g.loyalty)) return;
  g.loyalty[who] = clamp01(g.loyalty[who] - (source === 'robot' ? DROP.robot : DROP.jefe));
  g.fear[who] = clamp01(g.fear[who] + 0.35);
  if (source !== 'robot') g.status[who] = clamp01(g.status[who] - 0.1);
  g.hurts[who]++;
  g.lastHurt[who] = frame;
}
// Vio cómo castigaban a otro: se asusta y le cree un poco menos a la familia.
export function witness(g, who) {
  if (!(who in g.loyalty)) return;
  g.loyalty[who] = clamp01(g.loyalty[who] - DROP.testigo);
  g.fear[who] = clamp01(g.fear[who] + 0.15);
}
// Lo callaron a gritos (hablaba mucho): se asusta, queda mal delante de los otros y le baja la lealtad.
export function silence(g, who) {
  if (!(who in g.loyalty)) return;
  g.loyalty[who] = clamp01(g.loyalty[who] - DROP.grito);
  g.fear[who] = clamp01(g.fear[who] + 0.2);
  g.status[who] = clamp01(g.status[who] - 0.08);
  g.silenced[who]++;
}
// Lo retaron (lo buchoneó otro): un poco menos leal.
export function scold(g, who) {
  if (!(who in g.loyalty)) return;
  g.loyalty[who] = clamp01(g.loyalty[who] - DROP.reto);
  g.fear[who] = clamp01(g.fear[who] + 0.1);
}
// Lo acosan los de su propia banda (el bullying): más miedo, menos lealtad a la familia (que no lo cuida) y menos rango;
// los que lo acosan suben un poco de rango (la dominancia: Olweus, el desequilibrio de poder).
export function bullied(g, victim, bullies = []) {
  if (victim in g.loyalty) {
    g.loyalty[victim] = clamp01(g.loyalty[victim] - DROP.acoso);
    g.fear[victim] = clamp01(g.fear[victim] + 0.2);
    g.status[victim] = clamp01(g.status[victim] - 0.04);
  }
  for (const b of bullies) if (b in g.status) g.status[b] = clamp01(g.status[b] + 0.02);
}
// Sube (o baja) de rango: lo que consigue convenciendo a los jefes, o lo que pierde quedando mal.
export function prestige(g, who, n) { if (who in g.status) g.status[who] = clamp01(g.status[who] + n); }
// Un premio (la galletita, que el jefe lo felicite).
export function reward(g, who, n = REWARD) { if (who in g.loyalty && !isFree(g, who)) g.loyalty[who] = clamp01(g.loyalty[who] + n); }
// El miedo se va pasando de a poco.
export function calm(g, frames = 1) { for (const w of MEMBERS) g.fear[w] = Math.max(0, g.fear[w] - frames * 0.0003); }
// Asch: el seguidor se va pareciendo al que manda (k: cuánto por vez).
export function conform(g, who, model, k = 0.02) {
  if (!(who in g.loyalty) || !(model in g.loyalty) || who === model || isFree(g, who)) return;
  g.loyalty[who] = clamp01(g.loyalty[who] + (g.loyalty[model] - g.loyalty[who]) * k);
}
// El que manda en un grupo: el de más rango de los que están.
export function leaderOf(g, present) {
  let best = null;
  for (const w of present) if (best === null || g.status[w] > g.status[best]) best = w;
  return best;
}
// El desafío al que manda: si el que desafía ya tiene más rango, se lo saca (sube y el otro baja).
export function challenge(g, who, boss) {
  if (!(who in g.status) || !(boss in g.status)) return false;
  if (g.status[who] <= g.status[boss]) { g.status[who] = clamp01(g.status[who] + 0.04); return false; }
  const top = Math.max(g.status[who], g.status[boss]);
  g.status[boss] = clamp01(g.status[who] - 0.2);
  g.status[who] = clamp01(top + 0.05);
  return true;
}

// Hirschman: qué hace después de que lo maltratan. watched: si un jefe lo está mirando.
//  - aguanta (el leal, o el que duda con el jefe encima): "Sí, jefe... perdón.";
//  - protesta (el que duda sin el jefe encima, o el traidor con el jefe encima): "No es justo.";
//  - se va (el traidor sin nadie que lo pare).
export function response(g, who, watched) {
  const s = stance(g, who);
  if (s === 'leal') return 'aguanta';
  if (s === 'duda') return watched ? 'aguanta' : 'protesta';
  return watched ? 'protesta' : 'se va';
}
