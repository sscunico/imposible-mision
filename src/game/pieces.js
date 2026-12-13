// Botón "Orientar piezas" (pedido del usuario; no es del juego original).
//
// El teléfono de la computadora de bolsillo ofrece "CORRECT ORIENTATIONS OF LEFTMOST PIECES" (rutina $7F80, cuesta
// 2 minutos): a cada una de las dos piezas de la ventana de memoria le pone la marca roja (bit 6 de su entrada en la
// lista $4EF5), le borra los volteos (bits 2-3 del 4.º byte de su ficha en $BFC0) y endereza su dibujo con $9C7D.
// El botón hace exactamente eso con todas las piezas encontradas, sin pasar por el teléfono (no cuesta tiempo), y si
// la computadora está abierta vuelve a dibujar las marcas con $3F16, como al colgar. Las copias que el jugador ya puso
// en las otras ventanas no se tocan (el teléfono tampoco las toca). Detalle: reverse-engineering/routines.md, "Piezas
// del rompecabezas".
//
// Las rutinas del juego se llaman sólo desde la vuelta de uno de sus bucles principales, donde ninguna rutina quedó
// a medias (el dibujo de una pieza al desplazar la lista, por ejemplo, dura varios cuadros):
//  - $3AF5, computadora de bolsillo: las ventanas están en el juego de caracteres ($5C50 y $5E00). Sólo con el guante
//    libre ($9F = 1): con $9F = 0 arrastra una pieza (el sprite de las marcas muestra la pieza) y con $9F = 2 está el
//    teléfono en pantalla (las marcas se redibujan al colgar);
//  - $3A15, ascensor o pasillo: las ventanas están guardadas en $C690 y $C840 (las copia $B63B al cerrar la
//    computadora y $3E5C las vuelve a poner al abrirla).
// En una sala el pedido espera a que el agente vuelva al pasillo: desde la sala no se ven las piezas.

export const PIECE_LIST = 0x4EF5;     // piezas encontradas: número de pieza (0-35), bit 6 = marca roja, $FF = fin
export const PIECE_RECORDS = 0xBFC0;  // 4 bytes por pieza: rompecabezas, cortes, cortes, banderas (bits 2-3 = volteos)
export const LIST_TOP = 0xC3;         // índice en la lista de la pieza de arriba de la ventana de memoria
export const GLOVE_STATE = 0x9F;      // 0 = arrastrando una pieza, 1 = guante libre, 2 = teléfono
export const POCKET_LOOP = 0x3AF5;
export const CORRIDOR_LOOP = 0x3A15;
const MAX_LIST = 0x30;                // la lista llega hasta $4F24 (en $4F25 empiezan los colores)
const WINDOWS = { pocket: 0x5C50, corridor: 0xC690 };
const LOWER_WINDOW = 0x1B0;           // ventana de abajo de la memoria ($5E00 / $C840) respecto de la de arriba
const UNFLIP = 0x9C7D;                // A/X = ventana, $E4 = banderas viejas: deshace sus volteos en el dibujo
const DRAW_MARKS = 0x3F16;            // marcas rojas junto a la ventana de memoria (sprite 5)
const SCRATCH = [0x18, 0x19, 0xE4, 0xE5, 0xE6];   // página cero que usan $9C7D, $7934 y $7999
const CALL_LIMIT = 10 * 312 * 63;     // ciclos: cada llamada tarda unos pocos miles

// Código del juego que se da por sentado; se verifica antes de tocar nada.
const SIGNATURES = [
  // $7F80 (teléfono): LDX $C3 / LDA $4EF5,X / BMI / ORA #$40 / STA $4EF5,X / ASL / ASL / TAX / LDA $BFC3,X /
  // STA $E4 / AND #$03 / STA $BFC3,X / LDA #$50 / LDX #$5C / JSR $9C7D
  [0x7F80, 'A6 C3 BD F5 4E 30 3E 09 40 9D F5 4E 0A 0A AA BD C3 BF 85 E4 29 03 9D C3 BF A9 50 A2 5C 20 7D 9C'],
  // $9C7D: guarda la ventana en $18/$19 y en el código de $7934/$7999; bit 3 → $7934 (×10), bit 2 → $7999 (×21)
  [UNFLIP, '85 18 8D 39 79 8D 3F 79 8D 9E 79 8D AC 79 86 19 8E 3A 79 8E 40 79 8E 9F 79 8E AD 79 A5 E4 48 29 08'],
  // $3F16: apaga el sprite 5, borra sus datos ($4D80) y marca las piezas $C3 y $C3+1 que tengan el bit 6
  [DRAW_MARKS, 'AD 15 D0 29 DF 8D 15 D0 A2 3F A9 00 9D 80 4D CA 10 FA A6 C3 BD F5 4E 30 45 29 40'],
  [POCKET_LOOP, '20 EA 83'],          // JSR $83EA: espera un cuadro y revisa el fin de la partida
  [CORRIDOR_LOOP, '20 EA 83'],
];

export function checkPieceCode(ram) {
  for (const [addr, text] of SIGNATURES) {
    const want = text.split(' ').map(h => parseInt(h, 16));
    want.forEach((v, i) => {
      if (ram[addr + i] !== v) {
        throw new Error(`orientar piezas: en $${(addr + i).toString(16).toUpperCase()} se esperaba ` +
          `$${v.toString(16).toUpperCase().padStart(2, '0')}`);
      }
    });
  }
}

// ¿Está la máquina en un punto donde se pueden orientar las piezas? 'pocket', 'corridor' o null.
export function pieceSafePoint(m) {
  const pc = m.cpu.pc;
  if (pc === POCKET_LOOP) return m.bus.ram[GLOVE_STATE] === 1 ? 'pocket' : null;
  if (pc === CORRIDOR_LOOP) return 'corridor';
  return null;
}

// Llama a una rutina del juego desde la vuelta del bucle (como lo haría el propio bucle) y al volver deja los
// registros y la página cero temporal como estaban. Las interrupciones se atienden normalmente.
function callGame(m, addr, { a = 0, x = 0, zp = {} } = {}) {
  const cpu = m.cpu, ram = m.bus.ram;
  const ret = cpu.pc, sp = cpu.sp, regs = [cpu.a, cpu.x, cpu.y, cpu.p];
  const temps = SCRATCH.map(z => ram[z]);
  for (const [z, v] of Object.entries(zp)) ram[z] = v;
  cpu.push(((ret - 1) >> 8) & 0xFF);
  cpu.push((ret - 1) & 0xFF);
  cpu.a = a; cpu.x = x; cpu.pc = addr;
  const limit = m.cycles + CALL_LIMIT;
  while (cpu.pc !== ret || cpu.sp !== sp) {
    if (m.cycles > limit) throw new Error(`orientar piezas: la rutina $${addr.toString(16).toUpperCase()} no volvió`);
    m.step();
  }
  [cpu.a, cpu.x, cpu.y, cpu.p] = regs;
  SCRATCH.forEach((z, i) => { ram[z] = temps[i]; });
}

// Orienta todas las piezas encontradas. Debe llamarse en un punto seguro (ver pieceSafePoint).
// Devuelve { pieces, flipped, where }: piezas en la lista, cuántas estaban dadas vuelta y dónde se aplicó.
export function orientPieces(m, where = pieceSafePoint(m)) {
  if (!WINDOWS[where]) throw new Error('orientar piezas: la máquina no está en un punto seguro');
  const ram = m.bus.ram;
  checkPieceCode(ram);
  const top = ram[LIST_TOP];
  let pieces = 0, flipped = 0;
  for (let i = 0; i < MAX_LIST && ram[PIECE_LIST + i] < 0x80; i++) {
    const entry = ram[PIECE_LIST + i];
    const flags = PIECE_RECORDS + ((entry << 2) & 0xFF) + 3;   // como $7F8C: ASL / ASL descartan la marca
    const old = ram[flags];
    ram[PIECE_LIST + i] = entry | 0x40;                       // $7F87: ORA #$40 (marca roja)
    ram[flags] = old & 0x03;                                   // $7F94: AND #$03 (derecha y hacia adelante)
    pieces++;
    if (old & 0x0C) flipped++;
    const row = i - top;                                       // 0 = ventana de arriba, 1 = la de abajo
    if (row === 0 || row === 1) {
      const win = WINDOWS[where] + row * LOWER_WINDOW;
      callGame(m, UNFLIP, { a: win & 0xFF, x: win >> 8, zp: { 0xE4: old } });
    }
  }
  if (where === 'pocket' && pieces) callGame(m, DRAW_MARKS);
  return { pieces, flipped, where };
}

// Avanza la máquina hasta `target` ciclos; si pasa por un punto seguro, orienta las piezas ahí mismo y devuelve el
// resultado (la máquina queda en ese punto). Devuelve null si no pasó por ninguno.
export function stepAndOrient(m, target) {
  while (m.cycles < target) {
    m.step();
    const where = pieceSafePoint(m);
    if (where) return orientPieces(m, where);
  }
  return null;
}
