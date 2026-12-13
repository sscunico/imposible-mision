// Textos en castellano. Modificación opcional pedida por el usuario: NO es parte del juego original.
//
// Cómo guarda el juego sus textos (verificado; inventario completo en reverse-engineering/texts.md):
//   son filas de ancho fijo, rellenas con espacios, que cada rutina copia tal cual a la pantalla:
//   terminal de seguridad 24 ($A003), computadora de bolsillo 22 ($7BE9, $7FFE, $81D7, $801A), contraseña 19
//   ($A1DC), récord 29 ($BC42/$BC48), fin de partida 36 ($BCEA, $B87E/$B884) y el resumen final con tabla de
//   punteros y largos ($B844: $B96D/$B97B). Las letras y dígitos los copió el juego de la ROM a dos juegos de
//   caracteres propios: A en $5800 (computadora de bolsillo) y B en $4800 (terminal, final, récords).
// La traducción reescribe cada fila con el MISMO ancho (no se toca código ni tablas) y respeta las posiciones
// que el juego completa en tiempo de ejecución (número de terminal, contadores, puntajes). Las letras con tilde
// se agregan sólo en el juego B, en $E0-$E7: glifos vacíos que el juego nunca escribe, nunca lee como sprite y
// nunca muestra (medido con tools/charset-usage.mjs y tools/charset-free.mjs, con varios mapas y RESTORE). El
// juego A no tiene lugar: sus glifos vacíos ($8A-$F5) son el búfer donde la computadora de bolsillo dibuja las
// piezas; por eso los textos del juego A están redactados sin tildes ni "¿" (sin faltas: se eligieron frases que
// no las necesitan). Las contraseñas (SWORDFISH, ASPARAGUS…) quedan en inglés: son la clave del juego. Se
// escribe en mayúsculas como el original.

export const ENCODINGS = {
  A: { charset: 0x5800, letters: 0x66, digits: 0x80, space: 0x53, extra: false,
    punct: { ':': 0xF6, '.': 0xF7, '(': 0xF8, ')': 0xF9, "'": 0xFA, '-': 0xFB, '?': 0x1B } },
  B: { charset: 0x4800, letters: 0x71, digits: 0x8B, space: 0x53, extra: true,
    punct: { '*': 0x95, '=': 0x96, '>': 0x97, '/': 0xDD, '.': 0xFE } },
};

// Letras nuevas para el juego B (mismo estilo que la ROM del C64: trazos de 2 píxeles; la letra se comprime a
// 5 filas y la tilde queda arriba, separada por una fila vacía).
const T = '....##..', _ = '........';
export const EXTRA_GLYPHS = [
  ['Á', 0xE0, [T, _, '..####..', '.##..##.', '.######.', '.##..##.', '.##..##.', _]],
  ['É', 0xE1, [T, _, '.######.', '.##.....', '.####...', '.##.....', '.######.', _]],
  ['Í', 0xE2, [T, _, '..####..', '...##...', '...##...', '...##...', '..####..', _]],
  ['Ó', 0xE3, [T, _, '..####..', '.##..##.', '.##..##.', '.##..##.', '..####..', _]],
  ['Ú', 0xE4, [T, _, '.##..##.', '.##..##.', '.##..##.', '.##..##.', '..####..', _]],
  ['Ñ', 0xE5, ['..##..#.', '.#..##..', '.##..##.', '.###.##.', '.######.', '.##.###.', '.##..##.', _]],
  ['¿', 0xE6, ['...##...', _, '...##...', '..##....', '.##.....', '.##..##.', '..####..', _]],
  ['¡', 0xE7, ['...##...', _, '...##...', '...##...', '...##...', '...##...', '...##...', _]],
];
const EXTRA = new Map(EXTRA_GLYPHS.map(([ch, code]) => [ch, code]));

// Codifica una fila: letras, dígitos, espacio, signos de la codificación, letras nuevas y {hh} = byte tal cual.
export function encodeRow(enc, text) {
  const e = ENCODINGS[enc];
  const out = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') { const j = text.indexOf('}', i); out.push(parseInt(text.slice(i + 1, j), 16)); i = j; continue; }
    if (ch >= 'A' && ch <= 'Z') out.push(e.letters + ch.charCodeAt(0) - 65);
    else if (ch >= '0' && ch <= '9') out.push(e.digits + ch.charCodeAt(0) - 48);
    else if (ch === ' ') out.push(e.space);
    else if (e.punct[ch] !== undefined) out.push(e.punct[ch]);
    else if (e.extra && EXTRA.has(ch)) out.push(EXTRA.get(ch));
    else throw new Error(`carácter sin glifo en el juego de caracteres ${enc}: "${ch}" en "${text}"`);
  }
  return out;
}

// [codificación, dirección, original (para verificar), castellano] — mismo ancho.
export const ROWS = [
  // Terminal de seguridad (24): el juego completa el número de sala en las posiciones 18-19
  ['B', 0xA029, 'SECURITY TERMINAL 00 ***', 'PUESTO DE CONTROL 00 ***'],
  ['B', 0xA041, '  SELECT FUNCTION       ', '  ELEGÍ UNA FUNCIÓN     '],
  ['B', 0xA059, 'RESET LIFTING PLATFORMS ', 'REINICIAR PLATAFORMAS   '],
  ['B', 0xA071, '  IN THIS ROOM.         ', '  DE ESTA SALA.         '],
  ['B', 0xA089, 'TEMPORARILY DISABLE     ', 'DESACTIVAR POR UN RATO  '],
  ['B', 0xA0A1, '  ROBOTS IN THIS ROOM.  ', '  LOS ROBOTS DE LA SALA.'],
  ['B', 0xA0B9, 'LOG OFF.                ', 'CERRAR SESIÓN.          '],
  // Terminal con clave (19)
  ['B', 0xA21C, ' PASSWORD REQUIRED ', ' SE REQUIERE CLAVE '],
  ['B', 0xA22F, ' PASSWORD ACCEPTED ', '  CLAVE ACEPTADA   '],
  // Resumen final (tabla de punteros $B96D y largos $B97B: se respeta cada largo)
  ['B', 0xB89A, 'PUZZLE PIECES FOUND', 'PIEZAS ENCONTRADAS '],
  ['B', 0xB8AD, 'PASSWORDS FOUND', 'CLAVES HALLADAS'],
  ['B', 0xB8BC, 'PUZZLES SOLVED', 'PUZZLES HECHOS'],
  ['B', 0xB8CA, 'SECONDS REMAINING', 'SEGUNDOS DE SOBRA'],
  ['B', 0xB8DB, 'MISSION COMPLETE', 'MISIÓN CUMPLIDA '],
  ['B', 0xB8EB, 'T O T A L   S C O R E', 'P U N T A J E        '],
  // Récord nuevo (29 + 29): el juego escribe el puntaje anterior en las posiciones 15-20 de la segunda fila
  ['B', 0xB900, '  THIS SURPASSES THE PREVIOUS', '  ESTO SUPERA EL RÉCORD      '],
  ['B', 0xB91D, '  HIGH SCORE OF      .       ', '  ANTERIOR DE        .       '],
  ['B', 0xB933, '           HALL OF FAME', '       SALÓN DE LA FAMA'],
  ['B', 0xB94A, 'M I S S I O N   T E R M I N A T E D', '  M I S I Ó N   T E R M I N A D A  '],
  // Fin de partida (36)
  ['B', 0xBD8F, 'ENTER YOUR I.D. CODE ON THE KEYBOARD', 'ESCRIBÍ TUS INICIALES CON EL TECLADO'],
  ['B', 0xBDB3, 'HIT RESTORE OR RUN/STOP FOR NEW GAME', 'APRETÁ RESTORE O RUN/STOP PARA JUGAR'],
  // Computadora de bolsillo (22): contadores en las posiciones 8 y 21
  ['A', 0x3431, 'SNOOZES:0 LIFT INITS:0', 'SIESTAS:0  REINICIOS:0'],
  // "PSW:" (clave): después van las 9 letras encontradas y el reloj, así que quedan 4 posiciones
  ['A', 0x3459, 'PSW:', 'CLV:'],
  // Teléfono (22): las dos primeras posiciones son íconos. Juego A: sin tildes ni "¿" (no hay glifos libres), así
  // que las tres opciones quedan como acciones, igual que "ORIENTAR" y "COLGAR".
  ['A', 0x7C44, '{22}{23}CORRECT ORIENTATIONS', '{22}{23}ORIENTAR LAS PIEZAS '],
  ['A', 0x7C5A, '{24}{25}OF LEFTMOST PIECES. ', '{24}{25}DEL LADO IZQUIERDO. '],
  ['A', 0x7C86, '{22}{23}HAVE WE ENOUGH      ', '{22}{23}VER SI ALCANZAN LAS '],
  ['A', 0x7C9C, '{26}{27}PIECES TO SOLVE THE ', '{26}{27}PIEZAS DEL PUZZLE   '],
  ['A', 0x7CB2, '{24}{25}UPPER LEFT PUZZLE?  ', '{24}{25}SUPERIOR IZQUIERDO. '],
  ['A', 0x7CDE, '{28}{29}HANG UP.            ', '{28}{29}COLGAR.             '],
  ['A', 0x7CF4, '    A SOLUTION EXISTS.', '    SE PUEDE RESOLVER.'],
  ['A', 0x7D0A, '    NEED MORE PIECES. ', '    FALTAN PIEZAS.    '],
  ['A', 0x7D20, ' ORIENTATION CORRECTED', '  PIEZAS ORIENTADAS   '],
  ['A', 0x7D36, '    NOTHING IN MEMORY ', '  NADA EN LA MEMORIA  '],
  // Mensajes de la computadora de bolsillo (22)
  ['A', 0x81FB, '     (PUSH BUTTON)    ', '   (APRETAR FUEGO)    '],
  ['A', 0x8211, '   COLORS MUST MATCH  ', ' EL COLOR NO COINCIDE '],
  ['A', 0x8227, " IMAGES CAN'T OVERLAP ", ' NO SE PUEDEN ENCIMAR '],
  ['A', 0x823D, '   NO IMAGE SELECTED  ', ' NO HAY IMAGEN ELEGIDA'],
  ['A', 0x8253, '     END OF MEMORY    ', '    MEMORIA LLENA     '],
  ['A', 0x8269, '      CAN\'T UNDO      ', ' NO SE PUEDE DESHACER '],
  ['A', 0x827F, '   TIME IS SUSPENDED  ', '  TIEMPO SUSPENDIDO   '],
  ['A', 0x8295, ' WE JUST DID THIS ONE ', '  ESTE YA LO HICIMOS  '],
];

// Copia del contador del panel que ya está en la pantalla de la imagen de arranque (se vuelve a dibujar igual).
const SCREEN_COPIES = [['A', 0x4376, 0x3431], ['A', 0x439E, 0x3459]];

function glyphBytes(rows) { return rows.map(r => parseInt(r.replace(/#/g, '1').replace(/\./g, '0'), 2)); }

// Verifica todo sin escribir: cada fila original coincide con la memoria y la traducción tiene el mismo ancho.
export function checkRows(ram) {
  for (const [enc, addr, en, es] of ROWS) {
    const a = encodeRow(enc, en), b = encodeRow(enc, es);
    if (a.length !== b.length) throw new Error(`$${addr.toString(16)}: "${es}" tiene ${b.length} y el original ${a.length}`);
    for (let i = 0; i < a.length; i++) {
      if (ram[addr + i] !== a[i]) throw new Error(`$${addr.toString(16)}: la memoria no tiene "${en}"`);
    }
  }
  return true;
}

export function applySpanishTexts(m) {
  const ram = m.bus.ram;
  checkRows(ram);
  for (const [, code, rows] of EXTRA_GLYPHS) {
    for (const enc of Object.values(ENCODINGS)) if (enc.extra) ram.set(glyphBytes(rows), enc.charset + code * 8);
  }
  let bytes = 0;
  for (const [enc, addr, , es] of ROWS) { const b = encodeRow(enc, es); ram.set(b, addr); bytes += b.length; }
  for (const [enc, screen, src] of SCREEN_COPIES) {
    const row = ROWS.find(r => r[1] === src);
    const en = encodeRow(enc, row[2]);
    if (en.every((v, i) => ram[screen + i] === v)) ram.set(encodeRow(enc, row[3]), screen);
  }
  return { rows: ROWS.length, bytes, glyphs: EXTRA_GLYPHS.length };
}
