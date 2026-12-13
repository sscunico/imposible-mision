// Formato de las salas de Impossible Mission en memoria (lo lee la rutina $A39C al entrar en una sala). Lo usan la
// torre ampliada (src/game/expansion.js) y las herramientas que diseñan las salas nuevas (tools/rooms/).
// Detalle y evidencia: reverse-engineering/rooms.md.
//
// Una sala es una lista de bytes; las direcciones de pantalla son del búfer $C100 (40 x 25 caracteres):
//   tipo (color de fondo y del pasillo: 3, 5 o 7), multicolor 1 ($D022), multicolor 2 ($D023), color de las plataformas
//   plataformas: (dirección lo, hi, largo)… $FF          — dibuja largo+1 caracteres: $45… y $46 al final
//   puertas:     (dirección lo, hi, carácter)… $FF       — 5 filas vacías en la pared y el carácter debajo (el piso)
//   entrada:     x izq., x der., y izq., y der., MSB izq., MSB der. (sprites del agente según el lado por el que entra)
//   robots:      (tipo, fila, columna)… $FF             — el tipo lo sortea la inicialización ($B07E, tabla $2212)
//   orbe:        $FF o (tipo, x, y)
//   colores de sprites ($D025, $D026), color de los robots ($D02B-$D02E), $4C, sprites encendidos ($8E)
//   ascensores:  (fila, columna, n, parada, d0, d1, …, $FF)… $FF
//                n+1 plataformas apiladas cada 6 filas; "parada" es la actual (0 = la de abajo, cambia al jugar);
//                d_i = filas entre la parada i y la i+1
//   muebles:     (fila, columna, tipo, contenido)… $FF   — contenido: pieza 0-35, $FC reinicio de plataformas,
//                $FD siesta (tabla $A21A), $FE terminal de Elvin, $FB terminal de los cuartos de claves, $F0 ya
//                revisado, $FF nada

export const SCREEN_BUFFER = 0xC100;
export const COLS = 40;
export const ROWS = 25;

const addrOf = (row, col) => SCREEN_BUFFER + row * COLS + col;
const rowColOf = a => ({ row: Math.floor((a - SCREEN_BUFFER) / COLS), col: (a - SCREEN_BUFFER) % COLS });

// Lee una sala desde `bytes` (Uint8Array o RAM) a partir de `p`. Devuelve el objeto y su largo en bytes.
export function parseRoom(bytes, p = 0) {
  const start = p;
  const room = { type: bytes[p++], mc1: bytes[p++], mc2: bytes[p++], color: bytes[p++] };
  room.platforms = [];
  while (bytes[p] !== 0xFF) {
    room.platforms.push({ ...rowColOf(bytes[p] | (bytes[p + 1] << 8)), len: bytes[p + 2] });
    p += 3;
  }
  p++;
  room.doors = [];
  while (bytes[p] !== 0xFF) {
    room.doors.push({ ...rowColOf(bytes[p] | (bytes[p + 1] << 8)), ch: bytes[p + 2] });
    p += 3;
  }
  p++;
  room.entry = Array.from(bytes.slice(p, p + 6)); p += 6;
  room.robots = [];
  while (bytes[p] !== 0xFF) { room.robots.push({ type: bytes[p], row: bytes[p + 1], col: bytes[p + 2] }); p += 3; }
  p++;
  if (bytes[p] === 0xFF) { room.orb = null; p++; } else { room.orb = Array.from(bytes.slice(p, p + 3)); p += 3; }
  room.sprites = Array.from(bytes.slice(p, p + 5)); p += 5;
  room.liftsOffset = p - start;
  room.lifts = [];
  while (!(bytes[p] & 0x80)) {
    const lift = { row: bytes[p], col: bytes[p + 1], n: bytes[p + 2], stop: bytes[p + 3], gaps: [] };
    p += 4;
    while (bytes[p] !== 0xFF) lift.gaps.push(bytes[p++]);
    p++;
    room.lifts.push(lift);
  }
  p++;
  room.furnitureOffset = p - start;
  room.furniture = [];
  while (!(bytes[p] & 0x80)) {
    room.furniture.push({ row: bytes[p], col: bytes[p + 1], type: bytes[p + 2], content: bytes[p + 3] });
    p += 4;
  }
  p++;
  room.length = p - start;
  return room;
}

// Arma los bytes de una sala. Devuelve { bytes, liftsOffset, furnitureOffset }.
export function encodeRoom(room) {
  const out = [room.type, room.mc1, room.mc2, room.color];
  // El juego lee primero el byte bajo de la dirección y corta la lista si es $FF ($A3F9, $A462): una plataforma o
  // una puerta no puede empezar en esas posiciones (fila 6 columna 15, fila 12 columna 31).
  const at = (row, col, what) => {
    const a = addrOf(row, col);
    if ((a & 0xFF) === 0xFF) throw new Error(`${what} en ${row},${col}: la dirección $${a.toString(16)} termina en $FF`);
    return a;
  };
  for (const { row, col, len } of room.platforms) { const a = at(row, col, 'plataforma'); out.push(a & 0xFF, a >> 8, len); }
  out.push(0xFF);
  for (const { row, col, ch } of room.doors) { const a = at(row, col, 'puerta'); out.push(a & 0xFF, a >> 8, ch); }
  out.push(0xFF);
  out.push(...room.entry);
  for (const { type, row, col } of room.robots) out.push(type, row, col);
  out.push(0xFF);
  if (room.orb) out.push(...room.orb); else out.push(0xFF);
  out.push(...room.sprites);
  const liftsOffset = out.length;
  for (const l of room.lifts) out.push(l.row, l.col, l.n, l.stop, ...l.gaps, 0xFF);
  out.push(0xFF);
  const furnitureOffset = out.length;
  for (const f of room.furniture) out.push(f.row, f.col, f.type, f.content);
  out.push(0xFF);
  for (const v of out) if (!Number.isInteger(v) || v < 0 || v > 0xFF) throw new Error('sala con un byte inválido: ' + v);
  return { bytes: Uint8Array.from(out), liftsOffset, furnitureOffset };
}

// Lista de ascensores tal como la guarda el juego (copia de respaldo para "reinicio de plataformas").
export function liftBytes(room) {
  const out = [];
  for (const l of room.lifts) out.push(l.row, l.col, l.n, l.stop, ...l.gaps, 0xFF);
  out.push(0xFF);
  return Uint8Array.from(out);
}

// Clase de una sala según sus puertas (lado y altura). Determina qué número de sala ve el motor (ver expansion.js):
//   'A0' dos puertas abajo, 'A1' dos arriba, 'B0' izq. arriba y der. abajo, 'B1' izq. abajo y der. arriba,
//   'C0' sólo izq. arriba, 'C1' sólo izq. abajo, 'D0' sólo der. arriba, 'D1' sólo der. abajo.
export function roomClass(room) {
  const left = room.doors.find(d => d.col === 0), right = room.doors.find(d => d.col === COLS - 1);
  const top = d => d.row < 10;
  if (left && right) {
    if (top(left) === top(right)) return top(left) ? 'A1' : 'A0';
    return top(left) ? 'B0' : 'B1';
  }
  if (left) return top(left) ? 'C0' : 'C1';
  if (right) return top(right) ? 'D0' : 'D1';
  throw new Error('sala sin puertas');
}

// Clase según el número de sala del juego original ($00-$1F).
export function classOfId(id) {
  const bit = id & 1;
  if (id < 0x08) return 'A' + bit;
  if (id < 0x10) return 'B' + bit;
  if (id < 0x18) return 'C' + bit;
  return 'D' + bit;
}

// Puertas de una clase: { left, right } con 'top', 'bottom' o null.
export function doorsOfClass(cls) {
  const t = b => (b ? 'top' : 'bottom');
  const k = cls[0], bit = cls[1] === '1';
  if (k === 'A') return { left: t(bit), right: t(bit) };
  if (k === 'B') return { left: t(!bit), right: t(bit) };
  if (k === 'C') return { left: bit ? 'bottom' : 'top', right: null };
  return { left: null, right: bit ? 'bottom' : 'top' };
}
