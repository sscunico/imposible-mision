// Las plataformas móviles para los personajes (modificación pedida por el usuario: "que los personajes puedan subir a
// otras plataformas usando los ascensores de plataforma de las salas, y que te puedan ayudar subiendo las plataformas
// para ayudar al agente"). No forma parte del juego original.
//
// Cómo las mueve el juego (reverse-engineering/rooms.md, "Plataformas móviles"): en cada vuelta del bucle de la sala,
// $728B llama a $AC81, que mira si el agente está parado ($3F = $0E) en una de las plataformas de la lista de la sala
// (puntero en $81/$82; cada ascensor: fila, columna, n, parada, d0, d1, …, $FF; n+1 plataformas apiladas cada 6 filas)
// y, con el joystick arriba o abajo, sube ($ACEF) o baja ($AD7F) una parada: redibuja la plataforma de a medio
// carácter, espera dos cuadros por paso y mueve al agente 4 píxeles por paso ($AEC5 arriba, $AED8 abajo).
//
// Acá un personaje "aprieta" la plataforma: en $AC81 (el mismo punto del bucle donde el agente la movería) se entra a
// $ACEF o $AD7F con Y apuntando a la columna de ese ascensor, como si el agente hubiera empujado el joystick. El juego
// la mueve con su propio código (la dibuja, actualiza la parada y la lista). Si el agente no está parado en ese
// ascensor, $AEC5/$AED8 no lo mueven a él (vuelven enseguida) y mueven al que va arriba; si está, lo llevan como
// siempre ("te subo"). Lo que va parado en la plataforma (los personajes) sube y baja con ella, también cuando la mueve
// el agente. $83 (la traba del joystick: hay que soltarlo para volver a moverla) queda como estaba.
//
// Como en el original, mientras la plataforma se mueve el bucle de la sala no corre (el agente espera); los personajes
// siguen (ganchos en los cuadros del ascensor, ver HOOKS.liftFrames en android.js y cast.js).

export const LIFT_HOOKS = {
  press: 0xAC81, up: 0xACEF, down: 0xAD7F, agentUp: 0xAEC5, agentDown: 0xAED8, back: 0x728E,
  init: 0x38D2, roomSwitch: 0xA248, death: 0x95DA,
};
const RTS_UP = 0xAED7, RTS_DOWN = 0xAEEA;
const SIGNATURES = [
  [0x728B, '20 81 AC 20 2D AE'], [0xAC81, 'A4 3F C0 0E D0 23'], [0xACEF, 'E6 83 88 20 1B AC'], [0xAD7F, 'E6 83 88 20 1B AC'],
  [0xAEC5, 'A0 04 B9 03 D0 38 E9 04'], [0xAED7, '60'], [0xAED8, 'A0 04 B9 03 D0 18 69 04'], [0xAEEA, '60'],
];
export const PLATFORM_GAP = 6;        // filas entre las plataformas apiladas de un ascensor

// La lista de ascensores de la sala, desde la dirección ptr: { off (del ascensor en la lista), row (de la plataforma de
// arriba), col, n (plataformas apiladas - 1), stop (la parada actual, 0 = abajo), gaps (filas de cada parada a la
// siguiente) }.
export function parseLifts(ram, ptr) {
  const out = [];
  if (!ptr) return out;
  let p = ptr;
  for (let guard = 0; guard < 16 && ram[p] !== 0xFF && !(ram[p] & 0x80); guard++) {
    const L = { off: p - ptr, row: ram[p], col: ram[p + 1], n: ram[p + 2], stop: ram[p + 3], gaps: [] };
    p += 4;
    while (ram[p] !== 0xFF && L.gaps.length < 16) L.gaps.push(ram[p++]);
    p++;
    out.push(L);
  }
  return out;
}

// La fila de la plataforma k (0 = la de arriba) del ascensor cuando está en la parada s.
export function rowAt(L, k, s) {
  let row = L.row;
  if (s > L.stop) for (let i = L.stop; i < s; i++) row -= L.gaps[i];
  else for (let i = s; i < L.stop; i++) row += L.gaps[i];
  return row - PLATFORM_GAP * k;
}
export const stops = L => L.gaps.length + 1;

// ¿En qué plataforma está parado el agente? La misma cuenta que $AC81: la fila de los pies ($8C55: $8DCD + pose más
// $2D, menos $32, sobre 8) y la columna ($8C5E: la X del sprite, de 9 bits, corrida según hacia dónde mira; dividida por
// 2, menos 11, sobre 4); está en la plataforma si la fila coincide y la columna es la del ascensor o la siguiente.
export function agentLiftCell(ram) {
  const pose = ram[0x3F];
  const row = ((((ram[0x8DCD + pose] + ram[0x2D]) & 0xFF) - 0x32) & 0xFF) >> 3;
  let hi = (ram[0x32] & 2) >> 1, a, carry;
  const x = ram[0x2C];
  if (ram[0x50] & 0x80) {
    const off = ram[0x8DE9 + pose];
    if (off & 0x80) { a = (off + x) & 0xFF; if (off + x <= 0xFF) hi = 0; carry = hi; }
    else { a = (off + x) & 0xFF; carry = off + x > 0xFF ? 1 : hi; }
  } else {
    const off = (0x17 - ram[0x8E05 + pose]) & 0xFF;
    a = (off + x) & 0xFF;
    if (off + x > 0xFF) hi = 1;
    carry = hi;
  }
  const half = ((carry << 7) | (a >> 1)) & 0xFF;
  const col = ((half - 0x0B) & 0xFF) >> 2;
  return { row, col, standing: pose === 0x0E };
}
export function agentOnLift(ram, lifts) {
  const c = agentLiftCell(ram);
  if (!c.standing) return null;
  for (let i = 0; i < lifts.length; i++) {
    const L = lifts[i];
    for (let k = 0; k <= L.n; k++) {
      if (((L.row - PLATFORM_GAP * k) & 0xFF) !== c.row) continue;
      if (c.col >= L.col && c.col <= L.col + 1) return { i, k };
    }
  }
  return null;
}

export function installLifts(m, { onEvent = () => {} } = {}) {
  const ram = m.bus.ram, cpu = m.cpu;
  const bytesAt = (addr, text) => text.split(' ').every((h, i) => ram[addr + i] === parseInt(h, 16));
  for (const [addr, text] of SIGNATURES) {
    if (!bytesAt(addr, text)) throw new Error(`plataformas: el código en $${addr.toString(16).toUpperCase()} no es el esperado`);
  }
  const L = {
    queue: [],          // los viajes pedidos: { i, stop, by, withAgent, done, onDone }
    ghost: null,        // el viaje que está haciendo un personaje: { job, i, dir, withAgent, saved83 }
    natural: null,      // el que está haciendo el agente: { i }
    // Quién va parado en cada ascensor (lo pone src/game/cast.js): se llama con (i, dy) en cada paso de 4 píxeles.
    onStep: [],
    rides: 0,
  };
  m.lifts = L;
  const pointer = () => ram[0x81] | (ram[0x82] << 8);
  L.pointer = pointer;
  L.list = () => parseLifts(ram, pointer());
  L.agent = () => agentOnLift(ram, L.list());

  // Pide que el ascensor i vaya hasta la parada stop (de a una parada por vuelta del bucle). by: quién lo mueve.
  L.request = (i, stop, { by = null, onDone = null } = {}) => {
    const job = { i, stop, by, done: false, cancelled: false, onDone, steps: 0, withAgent: false };
    L.queue.push(job);
    return job;
  };
  L.cancel = job => {
    if (!job || job.done || job.cancelled) return;
    job.cancelled = true;
    L.queue = L.queue.filter(j => j !== job);
  };
  L.busy = () => !!(L.ghost || L.natural);
  function finish(job, ok) {
    job.done = ok; job.cancelled = !ok;
    L.queue = L.queue.filter(j => j !== job);
    if (job.onDone) job.onDone(ok, job);
  }
  function clear() {
    if (L.ghost) ram[0x83] = L.ghost.saved83;
    for (const job of L.queue) { job.cancelled = true; if (job.onDone) job.onDone(false, job); }
    L.queue = []; L.ghost = null; L.natural = null;
  }
  L.clear = clear;

  // $AC81: si hay un viaje pendiente, en lugar de mirar el joystick del agente se entra a subir o bajar ese ascensor.
  m.addHook(LIFT_HOOKS.press, () => {
    if (L.ghost || L.natural || !L.queue.length) return;
    const job = L.queue[0], list = L.list(), lift = list[job.i];
    if (!lift || job.stop < 0 || job.stop >= stops(lift)) { finish(job, false); return; }
    if (lift.stop === job.stop) { finish(job, true); return; }
    // El agente en el aire justo arriba de ese ascensor: se espera a que caiga (si no, la plataforma se le va).
    const ag = agentOnLift(ram, list);
    const cell = agentLiftCell(ram);
    if (!cell.standing && cell.col >= lift.col - 1 && cell.col <= lift.col + 2 && ram[0x3F] >= 0x10) return;
    const dir = job.stop > lift.stop ? 1 : -1;
    const withAgent = !!(ag && ag.i === job.i);
    job.withAgent = job.withAgent || withAgent;
    L.ghost = { job, i: job.i, dir, withAgent, saved83: ram[0x83] };
    ram[0x83] = 0;
    cpu.y = lift.off + 1;                        // Y en la columna del ascensor, como lo deja $ACB7
    cpu.pc = dir > 0 ? LIFT_HOOKS.up : LIFT_HOOKS.down;
    L.rides++;
    onEvent({ type: 'lift-ride', lift: job.i, dir, by: job.by, withAgent, from: lift.stop, to: lift.stop + dir });
  });
  // El agente la mueve él: se anota cuál (para llevar a los que van parados en ella).
  const naturalStart = () => {
    if (L.ghost) return;
    const off = (cpu.y - 1) & 0xFF, i = L.list().findIndex(l => l.off === off);
    L.natural = i >= 0 ? { i } : null;
  };
  m.addHook(LIFT_HOOKS.up, naturalStart);
  m.addHook(LIFT_HOOKS.down, naturalStart);
  // Cada paso de 4 píxeles: los que van parados en la plataforma se mueven con ella; el agente, sólo si está en ella.
  const step = (dy, rts) => () => {
    const mv = L.ghost || L.natural;
    if (!mv) return;
    for (const fn of L.onStep) fn(mv.i, dy);
    if (L.ghost && !L.ghost.withAgent) cpu.pc = rts;
  };
  m.addHook(LIFT_HOOKS.agentUp, step(-4, RTS_UP));
  m.addHook(LIFT_HOOKS.agentDown, step(4, RTS_DOWN));
  // De vuelta en el bucle de la sala: terminó la parada.
  m.addHook(LIFT_HOOKS.back, () => {
    L.natural = null;
    const G = L.ghost;
    if (!G) return;
    L.ghost = null;
    ram[0x83] = G.saved83;
    G.job.steps++;
    const lift = L.list()[G.i];
    if (!lift || G.job.cancelled) return;
    if (lift.stop === G.job.stop) finish(G.job, true);
    onEvent({ type: 'lift-stop', lift: G.i, stop: lift ? lift.stop : null, by: G.job.by });
  });
  // Al morir (el juego sale del ascensor por $95DA), al salir de la sala o en una partida nueva: nada pendiente.
  m.addHook(LIFT_HOOKS.death, () => clear());
  m.addHook(LIFT_HOOKS.roomSwitch, () => clear());
  m.addHook(LIFT_HOOKS.init, () => clear());
  return L;
}
