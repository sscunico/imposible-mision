// Modelo de diseño de las salas nuevas y validador de recorrido.
//
// Una sala de diseño tiene pisos (segmentos de plataforma por fila), ascensores (columna, paradas, plataformas
// apiladas), muebles, robots, puertas y colores. toRoom() la pasa al formato del juego (src/game/room-format.js).
//
// El validador recorre la sala como el agente (búsqueda en anchura sobre posición + parada de cada ascensor) con un
// modelo conservador: lo que da por bueno, el agente seguro lo puede hacer.
//  - caer: al pasar el borde de una plataforma el agente sigue avanzando mientras cae (medido en el emulador: unos
//    4 caracteres de la fila 6 a la 24). Sólo vale una caída "limpia": la primera plataforma que encuentra debajo
//    cubre entera la franja de 6 caracteres siguientes al borde. Si debajo no hay nada se cae de la sala (no vale);
//  - saltar: el salto mortal avanza unos 10 caracteres a la misma altura (medido: ~78 píxeles); vale si cae sobre
//    5 caracteres firmes;
//  - ascensores: se mueven parado sobre ellos, una parada por vez, como en el juego.
// Exige que desde cada puerta se lleguen a todas las demás puertas y a todos los muebles, y que desde cualquier
// lugar al que se pueda llegar haya forma de salir (sin quedar encerrado). Los robots no cuentan: se saltan, se
// duermen con una siesta, o no matan con la modificación pedida.

export const FLOORS = [6, 12, 18, 24];
export const HALF = [9, 15, 21];
export const JUMP = 10;          // caracteres que avanza el salto mortal
const DRIFT = 6, LAND = [8, 12];

// Tamaño de cada mueble (tabla $232C del juego: ancho y alto en caracteres).
export const FURNITURE = {
  0x00: [3, 4], 0x01: [2, 3], 0x02: [3, 3], 0x03: [5, 4], 0x04: [6, 2], 0x05: [3, 3], 0x06: [3, 3], 0x07: [4, 4],
  0x08: [7, 3], 0x09: [2, 3], 0x0A: [9, 4], 0x0B: [3, 4], 0x0C: [6, 4], 0x0D: [4, 4], 0x0E: [1, 1], 0x0F: [3, 2],
  0x10: [2, 3], 0x11: [6, 2], 0x12: [2, 3], 0x13: [2, 2], 0x14: [3, 5], 0x16: [6, 3], 0x17: [3, 4],
};
export const TERMINAL = 0x02;    // terminal de seguridad (siestas y reinicios)

const ENTRY_X = { left: 0x18, right: 0x3C };

export function doorList(cls) {
  const t = { A0: [['left', 24], ['right', 24]], A1: [['left', 6], ['right', 6]], B0: [['left', 6], ['right', 24]],
    B1: [['left', 24], ['right', 6]], C0: [['left', 6]], C1: [['left', 24]], D0: [['right', 6]], D1: [['right', 24]] }[cls];
  return t.map(([side, row]) => ({ side, row }));
}

// Filas que ocupa cada plataforma de un ascensor en cada parada.
export function liftRows(lift, stop) {
  const rows = [];
  for (let j = 0; j <= lift.n; j++) rows.push(lift.stops[stop] - 6 * j);
  return rows;
}

export function toRoom(d) {
  const platforms = [];
  for (const [row, segs] of [...d.floors.entries()].sort((a, b) => a[0] - b[0])) {
    for (const [c0, c1] of segs) platforms.push({ row, col: c0, len: c1 - c0 });
  }
  const doors = doorList(d.cls).map(({ side, row }) => ({ row: row === 6 ? 1 : 19, col: side === 'left' ? 0 : 39, ch: 0x45 }));
  const yOf = side => { const door = doorList(d.cls).find(x => x.side === side); return door ? (door.row === 6 ? 0x3A : 0xCA) : null; };
  const yl = yOf('left'), yr = yOf('right');
  let entry;
  if (d.cls === 'D1') entry = [0x00, 0x44, 0x00, 0xCA, 0x0E, 0x0E];       // como las originales $19, $1D, $1F
  else entry = [ENTRY_X.left, ENTRY_X.right, yl ?? yr, yr ?? yl, 0x00, 0x0E];
  const robots = d.robots.map(r => ({ type: 0x00, row: r.row, col: r.col }));   // el tipo se sortea en cada partida
  const n = robots.length;
  const sprites = [...d.sprites.slice(0, 4), 0x0E | (((1 << n) - 1) << 4) | (d.orb ? 1 : 0)];
  return {
    type: d.type, mc1: d.mc1, mc2: d.mc2, color: d.color, platforms, doors, entry, robots, orb: d.orb || null, sprites,
    lifts: d.lifts.map(l => ({ row: l.stops[l.start], col: l.col, n: l.n, stop: l.start,
      gaps: l.stops.slice(1).map((r, i) => l.stops[i] - r) })),
    furniture: d.furniture.map(f => ({ row: f.row, col: f.col, type: f.type, content: 0xFF })),
  };
}

// ---------- validador ----------

function liftSpan(l) {
  const all = new Set();
  l.stops.forEach((_, s) => liftRows(l, s).forEach(r => all.add(r)));
  const always = [...all].filter(r => l.stops.every((_, s) => liftRows(l, s).includes(r)));
  return { top: Math.min(...all), bottom: Math.max(...all), always: new Set(always) };
}

export function validate(d, { maxStates = 600000, maxTrapped = 0 } = {}) {
  const errors = [];
  const solid = Array.from({ length: 25 }, () => new Uint8Array(40));
  for (const [row, segs] of d.floors) for (const [c0, c1] of segs) {
    if (((0xC100 + row * 40 + c0) & 0xFF) === 0xFF) errors.push(`plataforma que empieza en ${row},${c0} (dirección terminada en $FF)`);
    for (let c = c0; c <= c1; c++) {
      if (c < 0 || c > 39) errors.push(`plataforma fuera de la sala en ${row},${c}`);
      else solid[row][c] = 1;
    }
  }
  const doors = doorList(d.cls);
  for (const door of doors) solid[door.row][door.side === 'left' ? 0 : 39] = 1;   // el piso de la puerta
  const lifts = d.lifts;
  lifts.forEach((l, i) => {
    if (l.col < 1 || l.col + 2 > 38) errors.push(`ascensor ${i} fuera de la sala`);
    if (l.start < 0 || l.start >= l.stops.length) errors.push(`ascensor ${i}: parada inicial inválida`);
    const sp = liftSpan(l);
    if (sp.top < 3) errors.push(`ascensor ${i} sube demasiado (${sp.top})`);
    for (let r = sp.top; r <= sp.bottom; r++) for (let c = l.col; c <= l.col + 2; c++) {
      if (solid[r][c] && !sp.always.has(r)) errors.push(`ascensor ${i}: plataforma en su recorrido (${r},${c})`);
    }
    lifts.forEach((o, j) => {
      if (j <= i) return;
      const so = liftSpan(o);
      if (o.col <= l.col + 2 && l.col <= o.col + 2 && so.top <= sp.bottom && sp.top <= so.bottom) errors.push(`ascensores ${i} y ${j} encimados`);
    });
  });
  // Muebles apoyados en una plataforma, sin pisarse entre sí ni con el recorrido de un ascensor.
  const used = Array.from({ length: 25 }, () => new Uint8Array(40));
  for (const f of d.furniture) {
    const [w, h] = FURNITURE[f.type];
    const floor = f.row + h;
    for (let c = f.col; c < f.col + w; c++) {
      if (!solid[floor]?.[c]) errors.push(`mueble ${f.type.toString(16)} en ${f.row},${f.col} sin apoyo en ${floor},${c}`);
      for (let r = f.row; r < floor; r++) {
        if (used[r][c]) errors.push(`muebles encimados en ${r},${c}`);
        used[r][c] = 1;
        if (solid[r][c]) errors.push(`mueble atravesado por una plataforma en ${r},${c}`);
      }
    }
    for (const l of lifts) if (f.col <= l.col + 2 && l.col <= f.col + w - 1) {
      const sp = liftSpan(l);
      if (sp.top <= floor - 1 && f.row <= sp.bottom) errors.push(`mueble ${f.type.toString(16)} en el camino de un ascensor`);
    }
  }
  for (const r of d.robots) if (!solid[r.row]?.[r.col]) errors.push(`robot sin piso en ${r.row},${r.col}`);
  for (const door of doors) {
    const c = door.side === 'left' ? 1 : 38;
    const liftThere = lifts.some(l => c >= l.col && c <= l.col + 2 && liftRows(l, l.start).includes(door.row));
    if (!solid[door.row][c] && !liftThere) errors.push(`la puerta ${door.side} ${door.row} no tiene piso`);
  }
  if (errors.length) return { ok: false, errors };

  // Búsqueda: estado = (configuración de ascensores, fila, columna).
  const radix = lifts.map(l => l.stops.length);
  const configs = radix.reduce((a, b) => a * b, 1);
  if (configs * 1000 > maxStates) return { ok: false, errors: [`demasiadas combinaciones de ascensores (${configs})`] };
  const decode = cfg => { const s = []; for (const r of radix) { s.push(cfg % r); cfg = Math.floor(cfg / r); } return s; };
  const encode = s => s.reduceRight((a, v, i) => a * radix[i] + v, 0);
  const liftAt = cfg => {   // fila*40+columna -> índice de ascensor, para una configuración
    const map = new Map();
    decode(cfg).forEach((stop, i) => {
      for (const r of liftRows(lifts[i], stop)) for (let c = lifts[i].col; c <= lifts[i].col + 2; c++) map.set(r * 40 + c, i);
    });
    return map;
  };
  const cache = new Map();
  const getLift = cfg => { let v = cache.get(cfg); if (!v) cache.set(cfg, v = liftAt(cfg)); return v; };
  const stand = (cfg, r, c) => c >= 0 && c <= 39 && r >= 0 && r <= 24 && (solid[r][c] === 1 || getLift(cfg).has(r * 40 + c));
  const key = (cfg, r, c) => (cfg * 25 + r) * 40 + c;
  const fall = (cfg, r, edge, dir) => {   // caída limpia desde el borde: [fila, columna] de llegada, o null
    const cols = [];
    for (let k = 1; k <= DRIFT; k++) cols.push(edge + dir * k);
    if (cols.some(c => c < 1 || c > 38)) return null;
    for (let rr = r + 1; rr <= 24; rr++) {
      const hit = cols.filter(c => stand(cfg, rr, c)).length;
      if (hit === 0) continue;
      return hit === cols.length ? [rr, edge + dir * 3] : null;
    }
    return null;
  };
  const moves = (cfg, r, c) => {
    const out = [];
    for (const dir of [-1, 1]) {
      const nc = c + dir;
      if (nc >= 0 && nc <= 39 && stand(cfg, r, nc)) out.push([cfg, r, nc]);
      else if (nc >= 1 && nc <= 38) { const f = fall(cfg, r, c, dir); if (f) out.push([cfg, f[0], f[1]]); }
      let ok = true;
      for (let k = LAND[0]; k <= LAND[1]; k++) {
        const jc = c + dir * k;
        if (jc < 1 || jc > 38 || !stand(cfg, r, jc)) ok = false;
      }
      if (ok) out.push([cfg, r, c + dir * JUMP]);
    }
    const li = getLift(cfg).get(r * 40 + c);
    if (li !== undefined) {
      const s = decode(cfg);
      const l = lifts[li];
      for (const ds of [-1, 1]) {
        const ns = s[li] + ds;
        if (ns < 0 || ns >= l.stops.length) continue;
        const t = s.slice(); t[li] = ns;
        out.push([encode(t), r + (l.stops[ns] - l.stops[s[li]]), c]);
      }
    }
    return out;
  };
  const startCfg = encode(lifts.map(l => l.start));
  const doorCol = door => (door.side === 'left' ? 0 : 39);
  const entries = doors.map(door => [startCfg, door.row, doorCol(door)]);
  const isExit = (r, c) => doors.some(door => door.row === r && c === doorCol(door));

  const seen = new Map();
  const states = [], edges = [];
  const queue = [];
  const visit = s => {
    const k = key(...s);
    if (seen.has(k)) return seen.get(k);
    const i = states.length;
    seen.set(k, i); states.push(s); edges.push(null); queue.push(i);
    return i;
  };
  const fromEntry = entries.map(e => visit(e));
  for (let qi = 0; qi < queue.length; qi++) {
    if (states.length > maxStates) return { ok: false, errors: ['demasiados estados'] };
    const i = queue[qi];
    edges[i] = moves(...states[i]).map(s => visit(s));
  }
  const reach = from => {
    const r = new Uint8Array(states.length); const q = [from]; r[from] = 1;
    for (let k = 0; k < q.length; k++) for (const j of edges[q[k]]) if (!r[j]) { r[j] = 1; q.push(j); }
    return r;
  };
  const furnitureCells = d.furniture.map(f => {
    const [w, h] = FURNITURE[f.type];
    return { f, row: f.row + h, from: f.col, to: f.col + w - 1 };
  });
  let common = null;   // lugares (fila*40+columna) a los que se llega desde todas las puertas
  fromEntry.forEach((ei, k) => {
    const r = reach(ei);
    const here = new Set();
    states.forEach((s, i) => { if (r[i]) here.add(s[1] * 40 + s[2]); });
    common = common ? new Set([...common].filter(x => here.has(x))) : here;
    const touched = (row, from, to) => states.some((s, i) => r[i] && s[1] === row && s[2] >= from && s[2] <= to);
    for (const fc of furnitureCells) {
      if (!touched(fc.row, fc.from, fc.to)) errors.push(`desde la puerta ${k} no se llega al mueble ${fc.f.type.toString(16)} (${fc.f.row},${fc.f.col})`);
    }
    doors.forEach((door, j) => {
      if (j !== k && !touched(door.row, doorCol(door), doorCol(door))) errors.push(`desde la puerta ${k} no se llega a la puerta ${j}`);
    });
  });
  const rev = states.map(() => []);
  edges.forEach((es, i) => es.forEach(j => rev[j].push(i)));
  const canExit = new Uint8Array(states.length);
  const q = [];
  states.forEach((s, i) => { if (isExit(s[1], s[2])) { canExit[i] = 1; q.push(i); } });
  for (let k = 0; k < q.length; k++) for (const j of rev[q[k]]) if (!canExit[j]) { canExit[j] = 1; q.push(j); }
  // Encierros (estados desde los que no se vuelve a ninguna puerta). En el juego se sale con RUN/STOP (Esc), que
  // repone las plataformas de la sala ($9675 -> $A0F5), o con un reinicio de plataformas en el terminal; se
  // toleran hasta `maxTrapped` (fracción de los estados alcanzables).
  const trappedCount = states.reduce((n, s, i) => n + (canExit[i] ? 0 : 1), 0);
  const trappedFraction = trappedCount / states.length;
  if (trappedFraction > maxTrapped) {
    const t = states.findIndex((s, i) => !canExit[i]);
    errors.push(`se puede quedar encerrado en ${states[t][1]},${states[t][2]} (ascensores ${decode(states[t][0])}; ${(100 * trappedFraction).toFixed(0)} %)`);
  }
  return { ok: errors.length === 0, errors, states: states.length, trappedFraction, reachable: common };
}

// Sala del juego (parseRoom) -> modelo de diseño (para medir las originales con las mismas reglas).
export function fromRoom(room, cls) {
  const floors = new Map();
  for (const p of room.platforms) {
    if (!floors.has(p.row)) floors.set(p.row, []);
    floors.get(p.row).push([p.col, p.col + p.len]);
  }
  const lifts = room.lifts.map(l => {
    const stops = [l.row];
    for (let s = l.stop; s > 0; s--) stops.unshift(stops[0] + l.gaps[s - 1]);
    for (let s = l.stop; s < l.gaps.length; s++) stops.push(stops[stops.length - 1] - l.gaps[s]);
    return { col: l.col, n: l.n, stops, start: l.stop };
  });
  return { cls, floors, lifts, furniture: room.furniture.filter(f => FURNITURE[f.type] || f.type === TERMINAL)
    .map(f => ({ row: f.row, col: f.col, type: f.type })), robots: room.robots.map(r => ({ row: r.row, col: r.col })) };
}
