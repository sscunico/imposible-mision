// Terminal estilo Commodore 64 con comandos. Modificación pedida por el usuario: NO es parte del juego original.
//
// Las terminales de seguridad de cada sala (rutina del juego en $9D09) muestran un monitor con un menú que se maneja
// con el joystick: reiniciar las plataformas de la sala, desactivar los robots un rato o cerrar la sesión. Con esta
// modificación, mientras la terminal está abierta se ve una pantalla como la del Commodore 64 (borde celeste, fondo
// azul, letras celestes y un cursor que titila) y se escriben comandos con el teclado: /HELP, ESTADO, REINICIAR,
// SIESTA, MENÚ, LIMPIAR, HORA, ELVIN, SALIR. Lo que no es un comando se lo pregunta a ELVIN, la computadora central de
// la fortaleza: una IA que corre en el servidor local (npm start + una clave de la API de Anthropic,
// tools/terminal-ai.mjs), que contesta y puede pedir una de las acciones de la terminal. El encabezado dice si la
// terminal está conectada a ELVIN; sin conexión, ELVIN avisa qué falta. Sin IA (ai: null, como en la página), la
// terminal es la del Commodore 64: lo que no es un comando ni BASIC contesta "?SYNTAX  ERROR".
//
// Las acciones no se reimplementan: el comando elige la misma opción del menú original y "aprieta fuego" en el bucle
// del menú, y el juego decide si hay clave, la gasta y hace lo suyo, igual que con el joystick. Con la opción
// "terminales sin clave" se le presta una clave al juego justo antes y el contador vuelve a su valor después. La
// siesta se ve: mientras los robots duermen salen "Z" de cada uno (y de la esfera y de Centinela, que también duerme).
// La rutina, medida:
//  - $9D09 abre la terminal (guarda la pantalla en $C100 y los colores en $0400, dibuja el monitor y el menú);
//  - $9F68 es la vuelta del bucle del menú: lee el fuego ($DC00 bit 4, y $DE = cómo estaba antes) y llama a $A0D1;
//  - la opción elegida está en $8A (0 reiniciar, 1 siesta, 2 cerrar sesión) y la flecha "==>" en ($10);
//  - $A194 revisa el contador de claves ($3446 reinicios, $3439 siestas; '0' = $80) y en $A1D1 ya decidió:
//    Y = $25 "clave aceptada" (y descontó una), Y = $12 "se requiere clave";
//  - siesta aceptada: $A0E2 pone $47 = $40; los robots (y la esfera, $92C1) se mueven sólo con $47 = $FF, y $47
//    sube 1 cada 4 cuadros: unos 15 segundos;
//  - al volver de la opción pasa por $9F82; al cerrar la sesión, $A0D1 saca cuatro bytes de la pila y vuelve a $9E53,
//    que repone la sala.
// La pantalla y las "Z" se dibujan sobre la imagen terminada (C64.overlays), como los subtítulos de Centinela.
// Mientras la terminal está abierta, el joystick del jugador no llega al juego.
//
// BASIC: además de los comandos, la terminal entiende el BASIC del Commodore 64 (src/game/basic.js, un intérprete
// propio): PRINT 2+2 se ejecuta ya; 10 PRINT "HOLA" / 20 GOTO 10 arma un programa que se corre con RUN, se mira con
// LIST y se borra con NEW (queda guardado aunque se cierre la terminal, mientras dure la partida). Ctrl+C corta el
// programa (el RUN/STOP del C64) y Esc sale de la terminal aunque esté corriendo. POKE 53280/53281/646 y los códigos
// de color de CHR$ cambian el borde, el fondo y el color de las letras; CHR$(147) borra la pantalla.
// Sprites como los del C64 (src/game/sprites.js): POKE a los registros del VIC-II (53248...) y a los punteros
// (2040...) en la memoria del BASIC; SPRITES muestra cómo y SPRITES DEMO carga un ejemplo. Con algún sprite prendido,
// el BASIC corre a la velocidad del C64 (si no, los programas de la época pasarían volando).

import { JOY } from '../machine/c64.js';
import { PAL } from '../graphics/vic2.js';
import { parseRoom } from './room-format.js';
import { glyphFor, canShow, toScreenText } from './font.js';
import { Basic } from './basic.js';
import { drawSprites, spritesOn, VIC, REG } from './sprites.js';

// Códigos de color de PRINT en el C64 (CHR$) -> color.
const INK_CODES = { 5: 1, 28: 2, 30: 5, 31: 6, 129: 8, 144: 0, 149: 9, 150: 10, 151: 11, 152: 12, 153: 13, 154: 14,
  155: 15, 156: 4, 158: 7, 159: 3 };

export const HOOKS = {
  init: 0x38D2, enter: 0x9D09, menu: 0x9F68, verdict: 0xA1D1, done: 0x9F82, leave: 0x9E53, snooze: 0xA0E2, roomSwitch: 0xA248,
};
// Código del juego que se da por sentado (se verifica antes de instalar).
const SIGNATURES = [
  [0x9D09, '20 6B 7F AD 11 D0'], [0x9E50, '20 01 9F AD 12 D0'], [0x9F5D, 'AD 00 DC 29 10 85 DE'],
  [0x9F68, 'AD 00 DC 29 10 D0 15 A5 DE F0 11'], [0x9F79, '20 D1 A0 68 85 11 68 85 10 A9 00 85 DE'],
  [0xA0D1, '20 94 A1 90 0B A6 8A F0 1B CA F0 05 68 68 68 68 60'], [0xA0E2, 'A9 40 85 47'], [0xA248, 'A9 00 85 47'],
  [0xA1C6, 'A0 12 C9 81 90 05 A0 25 DE 39 34 08'], [0x9FED, '96 96 97'], [0xA21A, '0D 00'],
];
export const OPTIONS = { reiniciar: 0, siesta: 1, salir: 2 };
const CURSOR = [0x411E, 0x4196, 0x42AE];           // flecha "==>" de cada opción (filas 7, 10 y 17, columna 6)
const ARROW = [0x96, 0x96, 0x97], SPACE = 0x53;
const SNOOZES = 0x3439, RESETS = 0x3446;           // contadores del panel (dígitos del juego A: '0' = $80)
const ACCEPTED = 0x25;

export const COLS = 40, ROWS = 25;
const X0 = 32, Y0 = 35;                            // la ventana de texto (320 x 200) dentro de la imagen
export const COLORS = { border: 14, background: 6, text: 14, zzz: 1 };   // celeste, azul, celeste; las Z en blanco
const MAX_INPUT = 76;                              // un poco menos de dos renglones
const FAST = 8, SLOW = 3;                          // caracteres por cuadro: mensajes del sistema y respuestas de ELVIN
const CLEAR = Symbol('limpiar');
const C64_SPEED = 20;                              // instrucciones de BASIC por cuadro, como un C64 (con sprites)

// Estado de la conexión con ELVIN (la IA).
export const AI_LABEL = {
  on: 'CONECTADO A ELVIN', checking: 'CONECTANDO CON ELVIN...', nokey: 'ELVIN SIN CLAVE', off: 'SIN CONEXIÓN CON ELVIN',
};
export const modelLabel = id => String(id || '').replace(/^claude-/, 'claude ').replace(/-(\d+)-(\d+)$/, ' $1.$2')
  .replace(/-/g, ' ').toUpperCase();

const digit = v => (v >= 0x80 && v <= 0x89 ? v - 0x80 : 0);
const bcd = v => v.toString(16).padStart(2, '0');
// Para comparar comandos: sin tildes, en mayúsculas, sin espacios de más ni signos al final.
export const normalize = s => String(s).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase()
  .replace(/\s+/g, ' ').trim().replace(/[.!¡]+$/, '').trim();

const COMMANDS = {
  ayuda: ['/HELP', 'HELP', '/AYUDA', 'AYUDA', '?', 'COMANDOS', '/?'],
  estado: ['ESTADO', 'STATUS', 'INFO'],
  reiniciar: ['REINICIAR', 'REINICIAR PLATAFORMAS', 'PLATAFORMAS', 'RESET', '1'],
  siesta: ['SIESTA', 'DORMIR', 'DORMIR ROBOTS', 'DESACTIVAR', 'DESACTIVAR ROBOTS', 'APAGAR ROBOTS', 'SNOOZE', '2'],
  salir: ['SALIR', 'EXIT', 'QUIT', 'LOGOFF', 'LOG OFF', 'CERRAR', 'CERRAR SESION', 'CHAU', '3'],
  menu: ['MENU', '/MENU'],
  limpiar: ['LIMPIAR', 'CLS', 'CLEAR', 'BORRAR'],
  hora: ['HORA', 'RELOJ', 'TIME'],
  sprites: ['SPRITES', 'SPRITE', '/SPRITES', 'AYUDA SPRITES'],
  spritesDemo: ['SPRITES DEMO', 'SPRITE DEMO', 'DEMO SPRITES', 'DEMO SPRITE', 'DEMO'],
};
const COMMAND_OF = new Map(Object.entries(COMMANDS).flatMap(([cmd, names]) => names.map(n => [n, cmd])));

// SPRITES: cómo se hacen sprites en el BASIC de la terminal (renglones de hasta 40 letras).
export const SPRITES_HELP = [
  'SPRITES COMO EN EL C64 (V=53248):',
  ' POKE 2040+N,P  DATOS DEL SPRITE N:',
  '                63 BYTES DESDE P*64',
  '                (P=13: DESDE 832)',
  ' POKE V+21,B    CUÁLES SE VEN (BIT N)',
  ' POKE V+2*N,X   POSICIÓN X',
  ' POKE V+2*N+1,Y POSICIÓN Y',
  ' POKE V+16,B    X MAYOR QUE 255',
  ' POKE V+39+N,C  COLOR (0 A 15)',
  ' POKE V+23,B    DOBLE DE ALTO',
  ' POKE V+29,B    DOBLE DE ANCHO',
  ' POKE V+28,B    MULTICOLOR (V+37, V+38)',
  ' POKE V+27,B    DETRÁS DE LAS LETRAS',
  ' PEEK(V+30)     CHOQUES ENTRE SPRITES',
  ' PEEK(V+31)     CHOQUES CON LAS LETRAS',
  'X=24, Y=50: ARRIBA A LA IZQUIERDA.',
  'SPRITES DEMO CARGA UN EJEMPLO.',
];
// El ejemplo: un plato volador que rebota por la pantalla hasta que se aprieta una tecla.
const SPRITES_DEMO = [
  '10 V=53248:POKE V+21,0:PRINT CHR$(147)',
  '20 FOR N=0 TO 62:READ Q:POKE 832+N,Q:NEXT',
  '30 POKE 2040,13:POKE V+39,7:POKE V+21,1',
  '40 X=30:Y=60:DX=1:DY=1',
  '50 POKE V,X AND 255:POKE V+16,-(X>255):POKE V+1,Y',
  '60 X=X+DX:Y=Y+DY',
  '70 IF X<25 OR X>319 THEN DX=-DX:POKE V+39,1+RND(1)*14',
  '80 IF Y<51 OR Y>228 THEN DY=-DY',
  '90 GET K$:IF K$="" THEN 50',
  '100 POKE V+21,0:END',
  '200 DATA 0,60,0,0,255,0,1,219,128',
  '210 DATA 1,255,128,3,255,192,63,255,252',
  '220 DATA 127,255,254,204,204,207,255,255,255',
  '230 DATA 127,255,254,31,255,248,7,255,224',
  '240 DATA 3,0,192,6,0,96,14,0,112',
  '250 DATA 0,0,0,0,0,0,0,0,0',
  '260 DATA 0,0,0,0,0,0,0,0,0',
];

// Las "Z" de la siesta: tres tamaños que suben y crecen.
const ZZZ = [['####', '..#.', '.#..', '####'], ['#####', '...#.', '..#..', '.#...', '#####'],
  ['######', '....#.', '...#..', '..#...', '.#....', '######']].map(rows => rows.map(r => [...r].map(c => c === '#')));

// Parte un texto en renglones de hasta COLS caracteres, por palabras.
export function wrapText(text, width = COLS) {
  const rows = [];
  for (const para of String(text).split('\n')) {
    let cur = '';
    for (let w of toScreenText(para).split(/ +/).filter(Boolean)) {
      while (w.length > width) { if (cur) { rows.push(cur); cur = ''; } rows.push(w.slice(0, width)); w = w.slice(width); }
      if (!w) continue;
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= width) cur += ' ' + w;
      else { rows.push(cur); cur = w; }
    }
    rows.push(cur);
  }
  return rows;
}

// ELVIN por el servidor local (tools/serve.mjs): sólo cuando la página se sirve por http.
export function httpAI(base = '') {
  const post = (path, body) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return {
    async status() {
      const r = await fetch(base + '/api/terminal', { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error(`el servidor respondió ${r.status}`);
      return r.json();
    },
    async ask(payload) {
      const r = await post('/api/terminal', payload);
      const data = await r.json().catch(() => null);
      return data || { error: `EL SERVIDOR RESPONDIÓ ${r.status}.` };
    },
    end(session) { post('/api/terminal/end', { session }).catch(() => {}); },
  };
}

export function installTerminal(m, { ai = null, onEvent = () => {}, flags = {}, timeoutMs = 45000 } = {}) {
  const ram = m.bus.ram;
  for (const [addr, text] of SIGNATURES) {
    text.split(' ').map(h => parseInt(h, 16)).forEach((v, i) => {
      if (ram[addr + i] !== v) throw new Error(`terminal: en $${(addr + i).toString(16).toUpperCase()} se esperaba $${v.toString(16).toUpperCase()}`);
    });
  }
  const t = {
    active: false, cells: Array.from({ length: ROWS }, () => Array(COLS).fill(' ')), x: 0, y: 0,
    out: [], speed: FAST, input: '', history: [], hist: -1, typeahead: '', paste: '', waiting: null, pending: null, busy: null,
    fire: false, joy: 0, verdict: null, lent: null, frame: 0, opened: 0, request: 0, siesta: null, zframe: 0,
    ai: { state: ai ? 'checking' : 'none', model: null, reason: null, why: null, session: null },
    flags,
    // Colores de la pantalla (null: los de la terminal) y de cada letra; letras invertidas (BASIC).
    ink: null, border: null, paper: null, rvs: false, basicInput: false,
    inks: Array.from({ length: ROWS }, () => Array(COLS).fill(null)), revs: Array.from({ length: ROWS }, () => Array(COLS).fill(false)),
  };
  m.terminal = t;
  // Lo que agregan otras modificaciones (src/game/freedom.js, las tarjetas de liberar): comandos (reciben el comando
  // normalizado, el renglón y la salida; devuelven true si lo atendieron), renglones de la ayuda y de ESTADO, y lo que
  // se dice al abrir la terminal, y lo que se le cuenta a ELVIN del estado del juego (state: las llaves de
  // src/game/keys.js).
  t.extra = { commands: [], help: [], status: [], banner: [], state: [] };

  // ---- conexión con ELVIN ----
  let statusCheck = Promise.resolve();
  const statusEvent = () => onEvent({ type: 'terminal-ai-status', state: t.ai.state, model: t.ai.model, why: t.ai.why, reason: t.ai.reason });
  function refreshStatus() {
    if (!ai) { statusEvent(); return statusCheck; }
    statusCheck = Promise.resolve().then(() => ai.status()).then(s => {
      // 'nokey': el servidor tiene a ELVIN pero no ve una clave en el entorno (igual se intenta: el SDK puede usar un perfil).
      if (s && s.ai) { t.ai.state = s.key === false ? 'nokey' : 'on'; t.ai.why = s.key === false ? 'sin-clave' : null; }
      else { t.ai.state = 'off'; t.ai.why = 'sin-sdk'; }
      t.ai.model = (s && s.model) || null;
      t.ai.reason = (s && s.reason) || null;
    }).catch(err => { t.ai.state = 'off'; t.ai.why = 'sin-servidor'; t.ai.reason = err.message; })
      .finally(statusEvent);
    return statusCheck;
  }
  t.refreshStatus = refreshStatus;
  refreshStatus();
  const statusLine = () => (t.ai.state === 'on' && t.ai.model ? `${AI_LABEL.on} (${modelLabel(t.ai.model)})`
    : t.ai.state === 'on' || t.ai.state === 'checking' ? AI_LABEL[t.ai.state] : `${AI_LABEL[t.ai.state]} (VER /HELP)`);
  function offlineText() {
    if (t.ai.why === 'sin-pagina') {
      return 'ELVIN NO RESPONDE: ESTA PÁGINA NO ESTÁ CONECTADA. ABRÍ EL JUEGO CON NPM START (CON TU CLAVE DE LA API EN '
        + 'EL ARCHIVO .ENV) Y ENTRÁ A HTTP://127.0.0.1:8065/';
    }
    if (t.ai.why === 'sin-sdk') return 'ELVIN NO RESPONDE: AL SERVIDOR LE FALTA EL SDK DE ANTHROPIC. CORRÉ NPM INSTALL Y DESPUÉS NPM START.';
    return 'ELVIN NO RESPONDE: NO ENCUENTRO EL SERVIDOR LOCAL. ¿CORRISTE NPM START?';
  }

  // ---- pantalla ----
  function clear() {
    for (let r = 0; r < ROWS; r++) { t.cells[r].fill(' '); t.inks[r].fill(null); t.revs[r].fill(false); }
    t.x = 0; t.y = 0;
  }
  function scroll() {
    t.cells.shift(); t.cells.push(Array(COLS).fill(' '));
    t.inks.shift(); t.inks.push(Array(COLS).fill(null));
    t.revs.shift(); t.revs.push(Array(COLS).fill(false));
    t.y = ROWS - 1;
    if (t.inputAt) t.inputAt.y--;          // lo que se está escribiendo sube con la pantalla
  }
  function newline() { t.x = 0; t.wrapped = false; if (++t.y >= ROWS) scroll(); }
  // Al llenar el renglón el cursor baja solo (como en el C64); el salto de línea que sigue no deja otro vacío.
  function putChar(ch) {
    t.cells[t.y][t.x] = ch; t.inks[t.y][t.x] = t.ink; t.revs[t.y][t.x] = t.rvs;
    if (++t.x >= COLS) { newline(); t.wrapped = true; } else t.wrapped = false;
  }
  function endLine() { if (t.wrapped) t.wrapped = false; else newline(); }
  // Renglones ya armados (de hasta COLS caracteres), a la cola de salida, con su velocidad.
  function rows(list, speed = FAST) {
    t.out.push({ speed });
    for (const row of list) {
      for (const ch of toScreenText(row).slice(0, COLS)) t.out.push(ch);
      t.out.push('\n');
    }
  }
  const say = (text, speed = FAST) => rows(wrapText(text), speed);
  const later = fn => t.out.push(fn);         // se ejecuta cuando termina de salir lo anterior
  const ready = () => { rows(['LISTO.']); later(() => { t.waiting = null; }); };
  const io = { say, rows, ready, later };
  t.screenText = () => t.cells.map(r => r.join('').trimEnd()).join('\n');

  // ---- BASIC del C64 (src/game/basic.js) ----
  // Lo que escribe el programa va a la misma cola de salida (con los códigos de control del C64); los colores que
  // pide (POKE o CHR$) se anotan enseguida (para PEEK) y se ven cuando llega su lugar en la cola.
  const BASIC_SPEED = 40;
  const want = { border: null, paper: null, ink: null };
  const hits = { sprite: 0, text: 0 };          // choques de los sprites desde la última lectura (53278 y 53279)
  const setInk = ink => { want.ink = ink; t.out.push(() => { t.ink = ink; }); };
  const basic = new Basic({
    write: text => {
      for (const ch of text) {
        const c = ch.charCodeAt(0);
        if (ch === '\n' || c === 13) t.out.push('\n');
        else if (c === 147) t.out.push(CLEAR);
        else if (c === 19) t.out.push(() => { t.x = 0; t.y = 0; t.wrapped = false; });
        // Las flechas del cursor (CHR$ o {DOWN}, {UP}, {RIGHT}, {LEFT} en las comillas), como en el C64.
        else if (c === 17) t.out.push(() => { t.wrapped = false; if (t.y + 1 >= ROWS) scroll(); else t.y++; });
        else if (c === 145) t.out.push(() => { t.wrapped = false; if (t.y > 0) t.y--; });
        else if (c === 29) t.out.push(() => { t.wrapped = false; if (++t.x >= COLS) { t.x = 0; if (t.y + 1 >= ROWS) scroll(); else t.y++; } });
        else if (c === 157) t.out.push(() => { t.wrapped = false; if (t.x > 0) t.x--; else if (t.y > 0) { t.y--; t.x = COLS - 1; } });
        else if (c === 18) t.out.push(() => { t.rvs = true; });
        else if (c === 146) t.out.push(() => { t.rvs = false; });
        else if (INK_CODES[c] !== undefined) setInk(INK_CODES[c]);
        else if ((c >= 32 && c < 128) || c >= 160) t.out.push(ch.toUpperCase());
      }
    },
    peek: a => {
      // Los choques de los sprites: se borran al leerlos, como en el C64.
      if (a === VIC + REG.hitSprite || a === VIC + REG.hitText) {
        const key = a === VIC + REG.hitSprite ? 'sprite' : 'text', v = hits[key];
        hits[key] = 0;
        return v;
      }
      return a === 53280 ? want.border ?? COLORS.border : a === 53281 ? want.paper ?? COLORS.background
        : a === 646 ? want.ink ?? COLORS.text : undefined;
    },
    poke: (a, v) => {
      const c = v & 15;
      if (a === 53280) { want.border = c; t.out.push(() => { t.border = c; }); return true; }
      if (a === 53281) { want.paper = c; t.out.push(() => { t.paper = c; }); return true; }
      if (a === 646) { setInk(c); return true; }
      if (a === VIC + REG.hitSprite || a === VIC + REG.hitText) return true;     // (sólo se leen)
      return false;
    },
    reset: () => {
      want.border = want.paper = want.ink = null;
      basic.mem.fill(0, VIC, VIC + 47);              // el VIC-II también se reinicia: sprites apagados
      hits.sprite = hits.text = 0;
      t.out.push(() => { t.ink = t.border = t.paper = null; t.rvs = false; }, CLEAR);
    },
    ticks: () => m.framesDone * 60 / 50,
  });
  t.basic = basic;
  function runBasic(line) {
    t.waiting = 'basic';
    t.out.push({ speed: BASIC_SPEED });
    basic.enter(line);
    onEvent({ type: 'terminal-basic', line: String(line).trim().toUpperCase(), state: basic.state });
  }

  // ---- estado del juego (para ESTADO y para ELVIN) ----
  function roomData(st) {
    try {
      if (st && st.current) {
        const r = st.current;
        if (r.original) return parseRoom(ram, r.addr);
        return parseRoom(st.staged === r ? ram.subarray(0x0400, 0x0400 + r.length) : r.bytes, 0);
      }
      const n = ram[0x7E];
      return parseRoom(ram, ram[0x0E70 + 2 * n] | ram[0x0E71 + 2 * n] << 8);
    } catch { return null; }
  }
  function state() {
    const st = m.expansion, an = m.android, room = roomData(st);
    const s = {
      sala: st && st.current ? st.current.number : ram[0x7E],
      nombreSala: st && st.current ? st.current.name : null,
      robots: room ? room.robots.length : null,
      esfera: room ? !!room.orb : null,
      // $47: los robots se mueven cuando vale $FF; al entrar, al morir o con una siesta ($40) cuenta de a 1 cada 4
      // cuadros hasta ahí.
      robotsDormidos: ram[0x47] !== 0xFF,
      segundosDormidos: ram[0x47] === 0xFF ? 0 : Math.round((0xFF - ram[0x47]) * 4 / 50),
      siestas: digit(ram[SNOOZES]), reinicios: digit(ram[RESETS]),
      terminalesSinClave: !!flags.freeCodes,
      piezas: ram[0xD6], tarjetas: ram[0xD8],
      reloj: `${bcd(ram[0xD4])}:${bcd(ram[0xD3])}:${bcd(ram[0xD2])}`,
      relojDetenido: !!flags.infiniteTime, robotsMatan: !flags.noRobotDeath,
    };
    if (an && an.mem) { s.muertes = an.mem.deaths.length; s.centinela = !!an.active; }
    if (st && st.world) {
      const c = st.world.cells.indexOf(s.sala), row = c < 0 ? null : Math.floor(c / 9);
      s.torre = {
        piso: row === null ? null : st.world.rows - row, pisos: st.world.rows, pisosHastaArriba: row,
        salidaAbierta: !!st.world.exitOpen, regla: st.exitRule,
      };
    }
    for (const fn of t.extra.state) Object.assign(s, fn());
    return s;
  }
  t.state = state;

  function statusRows() {
    const s = state(), out = [];
    out.push(s.nombreSala ? `SALA ${s.nombreSala}` : `SALA ${s.sala}`);
    if (s.torre && s.torre.piso !== null) {
      out.push(`PISO ${s.torre.piso} DE ${s.torre.pisos}` + (s.torre.pisosHastaArriba ? ` · FALTAN ${s.torre.pisosHastaArriba} HASTA ARRIBA` : ' · ARRIBA DE TODO'));
    }
    if (s.robots !== null) out.push(`ROBOTS EN LA SALA: ${s.robots}${s.robotsDormidos && s.robots ? ` (QUIETOS ${s.segundosDormidos} S MÁS)` : ''}`);
    out.push(`CLAVES: SIESTA ${s.siestas} · REINICIO ${s.reinicios}`);
    if (s.terminalesSinClave) out.push('TERMINALES SIN CLAVE (OPCIÓN FÁCIL)');
    out.push(`PIEZAS: ${s.piezas} DE 36 · TARJETAS: ${s.tarjetas} DE 9`);
    out.push(`RELOJ: ${s.reloj}${s.relojDetenido ? ' (DETENIDO)' : ' (TERMINA A LAS 06:00)'}`);
    if (s.muertes !== undefined) out.push(`MUERTES: ${s.muertes}`);
    if (s.torre) {
      const rule = { cards: 'ARMÁ LAS 9 TARJETAS', pieces: 'JUNTÁ LAS 36 PIEZAS', always: 'ABIERTA SIEMPRE' }[s.torre.regla] || '';
      out.push(s.torre.salidaAbierta ? 'SALIDA: ABIERTA, ARRIBA DE TODO' : `SALIDA: CERRADA (${rule})`);
    }
    if (s.centinela) out.push(m.android && m.android.freed && m.android.freed() ? 'CENTINELA ESTÁ DE TU LADO.' : 'CENTINELA TE ESTÁ MIRANDO.');
    for (const fn of t.extra.status) out.push(...fn());
    out.push(statusLine());
    return out;
  }

  // ---- comandos ----
  function help() {
    rows([
      'COMANDOS:',
      ' /HELP      ESTA AYUDA',
      ' ESTADO     SALA, CLAVES, PIEZAS, RELOJ',
      ' REINICIAR  PLATAFORMAS A SU LUGAR (*)',
      ' SIESTA     DUERME A LOS ROBOTS (*)',
      ' MENÚ       EL MENÚ ORIGINAL: 1, 2, 3',
      ' HORA       EL RELOJ DE LA MISIÓN',
      ' LIMPIAR    BORRA LA PANTALLA',
      ...(t.ai.state === 'none' ? [] : [' ELVIN      ESTADO DE LA CONEXIÓN']),
      ' SPRITES    CÓMO HACER SPRITES EN BASIC',
      ...t.extra.help.flatMap(fn => fn()),
      ' SALIR      CIERRA LA SESIÓN (O ESC)',
      flags.freeCodes ? '(*) NO GASTA CLAVES (OPCIÓN FÁCIL).' : '(*) GASTA UNA CLAVE DE ESE TIPO.',
      'BASIC DEL C64: PRINT 2+2, 10 PRINT "HOLA"',
      ' 20 GOTO 10, RUN, LIST, NEW, POKE 53280,0',
      ' CTRL+C CORTA EL PROGRAMA; ESC SALE.',
      ...(t.ai.state === 'none' ? [] : ['LO DEMÁS SE LO PREGUNTA A ELVIN (LA IA).']),
    ]);
    if (t.ai.state === 'none') return;
    if (t.ai.state === 'on') rows([statusLine() + '.']);
    else if (t.ai.state === 'nokey') say('ELVIN SIN CLAVE: PONÉ ANTHROPIC_API_KEY=TU-CLAVE EN EL ARCHIVO .ENV DEL JUEGO Y REINICIÁ NPM START.');
    else if (t.ai.state === 'checking') rows([AI_LABEL.checking]);
    else say(offlineText());
  }

  function option(k) {
    const words = ['REINICIANDO LAS PLATAFORMAS...', 'DESACTIVANDO LOS ROBOTS...', 'CERRANDO LA SESIÓN...'];
    t.waiting = 'game';
    say(words[k]);
    later(() => { t.pending = k; t.verdict = null; onEvent({ type: 'terminal-option', option: k }); });
  }

  function result(k, free) {
    const kind = k === 0 ? 'REINICIO' : 'SIESTA';
    const s = state();
    if (t.verdict === 'ok') {
      const head = free ? (k === 0 ? 'REINICIO HECHO.' : 'SIESTA ACTIVADA.') : 'CLAVE ACEPTADA.';
      if (k === 0) say(`${head} LAS PLATAFORMAS DE ESTA SALA VOLVIERON A SU LUGAR.`);
      else say(`${head} ${s.esfera ? 'LOS ROBOTS Y LA ESFERA' : 'LOS ROBOTS'} DE ESTA SALA DUERMEN UNOS ${s.segundosDormidos} SEGUNDOS: AL SALIR VAS A VER LAS Z SOBRE CADA UNO.`);
      if (free) say('NO SE GASTÓ NINGUNA CLAVE (TERMINALES SIN CLAVE).');
      else {
        const left = k === 0 ? s.reinicios : s.siestas;
        say(left === 0 ? `NO TE QUEDAN CLAVES DE ${kind}.` : left === 1 ? `TE QUEDA 1 CLAVE DE ${kind}.` : `TE QUEDAN ${left} CLAVES DE ${kind}.`);
      }
    } else {
      say(`SE REQUIERE CLAVE: NO TENÉS CLAVES DE ${kind}. BUSCALAS EN LOS MUEBLES O ACTIVÁ "TERMINALES SIN CLAVE" EN LAS OPCIONES.`);
    }
    onEvent({ type: 'terminal-result', option: k, accepted: t.verdict === 'ok', free });
    ready();
  }

  function act(cmd) {
    switch (cmd) {
      case 'ayuda': help(); ready(); return true;
      case 'sprites': rows(SPRITES_HELP); ready(); return true;
      case 'spritesDemo':
        basic.program.clear();
        for (const l of SPRITES_DEMO) basic.enter(l);
        rows(['EJEMPLO CARGADO (UN PLATO VOLADOR).', 'RUN LO CORRE, LIST LO MUESTRA;', 'UNA TECLA LO TERMINA.']);
        ready();
        return true;
      case 'estado': rows(statusRows()); ready(); return true;
      case 'reiniciar': option(OPTIONS.reiniciar); return true;
      case 'siesta': option(OPTIONS.siesta); return true;
      case 'salir': option(OPTIONS.salir); return true;
      case 'menu': rows(['MENÚ ORIGINAL DE LA TERMINAL:', ' 1  REINICIAR PLATAFORMAS DE ESTA SALA',
        ' 2  DESACTIVAR POR UN RATO LOS ROBOTS', ' 3  CERRAR SESIÓN', 'ESCRIBÍ EL NÚMERO.']); ready(); return true;
      case 'limpiar': t.out.push(CLEAR); ready(); return true;
      case 'hora': say(`EN EL RELOJ DE LA MISIÓN SON LAS ${state().reloj}.`); ready(); return true;
      default: return false;
    }
  }

  // Lo que no es un comando va a ELVIN, que contesta y puede pedir una acción. Sin conexión, avisa qué falta.
  function askAI(question) {
    if (t.ai.state === 'checking') {
      const opened = t.opened;
      t.waiting = 'ia';
      statusCheck.finally(() => { if (t.active && t.opened === opened && t.waiting === 'ia') askAI(question); });
      return;
    }
    if (t.ai.state === 'off') {
      say(offlineText());
      onEvent({ type: 'terminal-ai', question, answer: { error: offlineText() } });
      ready();
      return;
    }
    t.waiting = 'ia';
    const id = ++t.request, opened = t.opened;
    rows(['...']);
    let timer = null;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve({ error: 'ELVIN NO RESPONDIÓ A TIEMPO.' }), timeoutMs); });
    Promise.race([Promise.resolve().then(() => ai.ask({ session: t.ai.session, input: question, state: state() })), late])
      .catch(err => ({ error: `SIN CONEXIÓN CON ELVIN (${err.message}).` }))
      .finally(() => clearTimeout(timer))
      .then(r => {
        if (!t.active || t.opened !== opened || t.request !== id) return;   // ya se cerró la sesión
        if (r && r.session) t.ai.session = r.session;
        if (r && typeof r.text === 'string' && !r.error && t.ai.state !== 'on') { t.ai.state = 'on'; t.ai.why = null; statusEvent(); }
        onEvent({ type: 'terminal-ai', question, answer: r });
        if (!r || r.error || typeof r.text !== 'string') { say((r && r.error) || 'ELVIN NO RESPONDIÓ.'); ready(); return; }
        const action = r.action;
        if (action === 'limpiar') t.out.push(CLEAR);
        say(r.text, SLOW);
        if (action === 'reiniciar' || action === 'siesta' || action === 'salir') later(() => option(OPTIONS[action]));
        else { if (action === 'estado') rows(statusRows()); ready(); }
      });
  }

  function run(line) {
    const cmd = normalize(line);
    if (!cmd) { ready(); return; }
    const known = COMMAND_OF.get(cmd);
    if (known) { act(known); return; }
    for (const fn of t.extra.commands) if (fn(cmd, line, io)) return;
    // BASIC del C64: un renglón de programa (con número) o algo para ejecutar ya. El castellano no se confunde con
    // BASIC ("LISTAME LAS SALAS" va a ELVIN).
    if (basic.classify(line)) { runBasic(line); return; }
    // Sin IA: como el BASIC del C64.
    if (t.ai.state === 'none') { rows(['?SYNTAX  ERROR']); ready(); return; }
    const ia = cmd.match(/^(IA|AI|ELVIN)( (.*))?$/);
    if (ia && !ia[3]) {
      const label = statusLine();
      if (t.ai.state === 'on' || t.ai.state === 'checking') rows([label + '.']);
      else say(t.ai.state === 'nokey' ? 'ELVIN SIN CLAVE: PONÉ ANTHROPIC_API_KEY=TU-CLAVE EN EL ARCHIVO .ENV DEL JUEGO Y REINICIÁ NPM START.' : offlineText());
      ready();
      return;
    }
    askAI(ia ? line.trim().replace(/^\S+\s+/, '') : line.trim());
  }

  // ---- teclado ----
  // Lo que se está escribiendo se puede corregir en cualquier lugar: las flechas izquierda y derecha (y Inicio/Fin)
  // mueven el cursor dentro del renglón, Retroceso borra lo que está antes del cursor, Supr lo que está debajo, y lo que
  // se escribe se inserta donde está el cursor (como en el editor de pantalla del C64). t.inputAt: dónde empieza lo
  // escrito en la pantalla; t.caret: la posición del cursor dentro de lo escrito.
  t.caret = 0;
  t.inputAt = null;
  const placeCursor = () => {
    const off = t.inputAt.x + t.caret;
    t.y = t.inputAt.y + Math.floor(off / COLS);
    t.x = off % COLS;
    t.wrapped = false;
  };
  // Vuelve a escribir lo tipeado desde su comienzo (borrando lo que sobraba) y pone el cursor en su lugar.
  function renderInput(oldLength) {
    const need = Math.floor((t.inputAt.x + Math.max(oldLength, t.input.length)) / COLS);
    while (t.inputAt.y + need >= ROWS) scroll();
    for (let i = 0; i < Math.max(oldLength, t.input.length); i++) {
      const off = t.inputAt.x + i, r = t.inputAt.y + Math.floor(off / COLS), c = off % COLS;
      if (r < 0) continue;
      t.cells[r][c] = i < t.input.length ? t.input[i] : ' ';
      t.inks[r][c] = t.ink;
      t.revs[r][c] = t.rvs;
    }
    placeCursor();
  }
  function edit(text, caret) {
    if (!t.input.length && t.inputAt === null) t.inputAt = { x: t.x, y: t.y };
    const old = t.input.length;
    t.input = text;
    t.caret = caret;
    renderInput(old);
  }
  function typeChar(ch) {
    if (t.input.length >= MAX_INPUT) return;
    edit(t.input.slice(0, t.caret) + ch + t.input.slice(t.caret), t.caret + 1);
  }
  function backspace() {
    if (!t.caret) return;
    edit(t.input.slice(0, t.caret - 1) + t.input.slice(t.caret), t.caret - 1);
  }
  function del() {
    if (t.caret >= t.input.length) return;
    edit(t.input.slice(0, t.caret) + t.input.slice(t.caret + 1), t.caret);
  }
  function moveCaret(to) {
    if (t.inputAt === null) return;
    t.caret = Math.max(0, Math.min(t.input.length, to));
    placeCursor();
  }
  function clearInput() { if (t.input.length || t.inputAt) edit('', 0); }
  // Enter: el cursor va al final de lo escrito y empieza el renglón siguiente (si lo escrito llenó el renglón justo,
  // el cursor ya bajó solo, como en el C64).
  function finishInput() {
    if (t.inputAt !== null) {
      t.caret = t.input.length;
      placeCursor();
      t.wrapped = t.input.length > 0 && (t.inputAt.x + t.input.length) % COLS === 0;
    }
    t.input = '';
    t.caret = 0;
    t.inputAt = null;
  }
  function submit() {
    const line = t.input;
    finishInput();
    endLine();
    if (t.basicInput) {                 // la respuesta a un INPUT del programa BASIC
      t.basicInput = false;
      t.waiting = 'basic';
      basic.input(line);
      return;
    }
    if (line.trim()) { t.history.push(line); if (t.history.length > 20) t.history.shift(); }
    t.hist = -1;
    t.waiting = 'run';
    run(line);
  }
  function recall(dir) {
    if (!t.history.length) return;
    t.hist = Math.max(-1, Math.min(t.history.length - 1, t.hist + dir));
    const line = (t.hist < 0 ? '' : t.history[t.history.length - 1 - t.hist]).slice(0, MAX_INPUT);
    edit(line, line.length);
  }
  const idle = () => t.active && !t.out.length && !t.waiting;
  function feed(ch) {
    // Con un programa BASIC corriendo, las teclas van a su GET (Enter es el RETURN: CHR$(13)).
    if (t.waiting === 'basic' && basic.state === 'run') { if (ch !== '\b') basic.pushKey(ch === '\n' ? '\r' : ch); return; }
    if (!idle()) { if (t.typeahead.length < 40) t.typeahead += ch; return; }
    if (ch === '\n') submit();
    else if (ch === '\b') backspace();
    else typeChar(ch);
  }

  // Tecla de la PC (KeyboardEvent o algo parecido): true si la usó la terminal.
  t.key = e => {
    if (!t.active) return false;
    const k = e.key;
    if (k === 'Enter') { feed('\n'); return true; }
    if (k === 'Backspace') { feed('\b'); return true; }
    // Corregir en el medio: el cursor se mueve con las flechas, Inicio y Fin; Supr borra lo que tiene debajo.
    if (k === 'Delete') { if (idle()) del(); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { if (idle()) moveCaret(t.caret + (k === 'ArrowLeft' ? -1 : 1)); return true; }
    if (k === 'Home' || k === 'End') { if (idle()) moveCaret(k === 'Home' ? 0 : t.input.length); return true; }
    // Ctrl+C con un programa BASIC corriendo (o esperando un INPUT): lo corta, como RUN/STOP en el C64.
    if ((e.ctrlKey || e.metaKey) && (k === 'c' || k === 'C') && (basic.state !== 'idle' || t.basicInput)) {
      t.out = [{ speed: BASIC_SPEED }];
      t.basicInput = false;
      clearInput();
      finishInput();
      basic.brk();
      t.waiting = 'basic';
      return true;
    }
    if (k === 'Escape') {
      // Esc sale de la terminal también con un programa BASIC corriendo o esperando un INPUT.
      if (basic.state !== 'idle' || t.basicInput) {
        basic.halt();
        t.basicInput = false;
        t.out = [];
        clearInput();
        finishInput();
        t.waiting = 'run';
        option(OPTIONS.salir);
        return true;
      }
      if (idle()) { clearInput(); for (const ch of 'SALIR') typeChar(ch); submit(); }
      else if (t.waiting === 'ia') { t.request++; t.out = []; rows(['CONSULTA CANCELADA.']); option(OPTIONS.salir); }
      return true;
    }
    if (k === 'ArrowUp' || k === 'ArrowDown') { if (idle()) recall(k === 'ArrowUp' ? 1 : -1); return true; }
    if (k === 'Tab') return true;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) return false;     // atajos del navegador
    if (typeof k === 'string' && k.length === 1) {
      const ch = k.toUpperCase();
      if (canShow(ch)) feed(ch);
      return true;
    }
    return false;
  };
  // Pegar (Ctrl+V, o PEGAR en el teclado del celular): el texto entra como si se tipeara, de a un renglón: cada Enter
  // espera a que la terminal termine de contestar antes de seguir (así se puede pegar un programa BASIC entero). Lo que
  // la terminal no puede mostrar se saltea; los tabs son espacios.
  const MAX_PASTE = 8000;
  t.pasteText = text => {
    if (!t.active || typeof text !== 'string') return 0;
    let clean = '';
    for (const raw of text.replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
      const ch = raw === '\n' ? raw : raw.toUpperCase();
      if (ch === '\n' || canShow(ch)) clean += ch;
    }
    clean = clean.slice(0, Math.max(0, MAX_PASTE - t.paste.length));
    t.paste += clean;
    return clean.length;
  };
  // Para pruebas y herramientas: escribe un texto como si se tipeara (\n = Enter).
  t.type = text => { for (const ch of text) feed(ch === '\n' ? '\n' : ch.toUpperCase()); };

  // ---- cuadro a cuadro: salida de a poco, teclas adelantadas y cursor ----
  function tick() {
    t.frame++;
    // El programa BASIC corre de a poco, sin adelantarse demasiado a lo que todavía no salió en la pantalla.
    if (basic.state === 'run' && t.out.length < 160) basic.step(spritesOn(basic.mem) ? C64_SPEED : 400);
    if (t.waiting === 'basic' && !t.out.length) {
      if (basic.state === 'idle') t.waiting = null;
      else if (basic.state === 'input') { t.waiting = null; t.basicInput = true; }
    }
    for (let n = 0; n < t.speed && t.out.length; n++) {
      const item = t.out.shift();
      if (item === '\n') endLine();
      else if (item === CLEAR) clear();
      else if (typeof item === 'function') item();
      else if (typeof item === 'object') { t.speed = item.speed; n--; }
      else putChar(item);
    }
    if (idle() && t.typeahead) {
      const s = t.typeahead;
      t.typeahead = '';
      for (const ch of s) feed(ch);
    }
    // Lo pegado: hasta el próximo Enter (incluido), y el resto cuando la terminal vuelva a estar libre.
    if (idle() && !t.typeahead && t.paste) {
      const end = t.paste.indexOf('\n');
      const line = end < 0 ? t.paste : t.paste.slice(0, end + 1);
      t.paste = t.paste.slice(line.length);
      for (const ch of line) feed(ch);
    }
  }

  // Quién duerme: la esfera (sprite 0, si la sala la tiene: $6D bit 7 apagado), los robots (sprites 4-7) y Centinela
  // (sprite 7) si también se durmió.
  function sleepers() {
    const vic = m.vic.regs, en = vic[0x15], an = m.android, out = [];
    if ((en & 1) && !(ram[0x6D] & 0x80)) out.push(0);
    for (let n = 4; n < 8; n++) {
      if (!(en & (1 << n))) continue;
      if (n === 7 && an && an.active && !an.active.asleep) continue;
      out.push(n);
    }
    return out;
  }
  t.sleepers = sleepers;

  const W = PAL.VISIBLE_W, H = PAL.VISIBLE_H;
  function drawZzz(frame) {
    const s = t.siesta;
    if (!s) return;
    if (ram[0x47] === 0xFF) { t.siesta = null; return; }      // se despertaron
    const st = m.expansion;
    if (s.room !== (st && st.current ? st.current : ram[0x7E])) return;
    t.zframe++;
    const vic = m.vic.regs;
    // Imagen = coordenadas del sprite + (8, -16); las Z salen de arriba a la derecha. También de Nabla dormido
    // (src/game/cast.js: no es un sprite, da su lugar en la imagen).
    const from = sleepers().map(n => ({ n, x: vic[2 * n] + ((vic[0x10] >> n) & 1 ? 256 : 0) + 8 + 14, y: vic[2 * n + 1] - 16 }));
    if (m.cast && m.cast.sleepers) m.cast.sleepers().forEach((p, i) => from.push({ n: 8 + i, x: p.x, y: p.y }));
    for (const { n, x, y } of from) {
      for (let k = 0; k < 3; k++) {
        const p = (t.zframe + k * 24 + n * 7) % 72;
        const z = ZZZ[Math.min(2, Math.floor(p / 24))];
        const zx = x + Math.floor(p / 6), zy = y - 2 - Math.floor(p / 3) - z.length;
        for (let r = 0; r < z.length; r++) {
          for (let c = 0; c < z[r].length; c++) {
            const px = zx + c, py = zy + r;
            if (z[r][c] && px >= 0 && px < W && py >= 0 && py < H) frame[py * W + px] = COLORS.zzz;
          }
        }
      }
    }
  }

  // Para los sprites: dónde hay letras (detrás de las letras, choques) y qué sprite pintó cada punto.
  const textMask = new Uint8Array(W * H), owner = new Uint8Array(W * H);
  m.overlays.push(frame => {
    if (!t.active) { drawZzz(frame); return; }
    tick();
    const sprites = spritesOn(basic.mem);
    if (sprites) textMask.fill(0);
    frame.fill(t.border ?? COLORS.border);
    const paper = t.paper ?? COLORS.background;
    for (let y = Y0; y < Y0 + ROWS * 8; y++) frame.fill(paper, y * W + X0, y * W + X0 + COLS * 8);
    const cursorOn = idle() && ((t.frame >> 4) & 1) === 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // Letra invertida: por el cursor o por CHR$(18) en BASIC (las dos juntas se anulan, como en el C64).
        const inv = (cursorOn && r === t.y && c === t.x) !== t.revs[r][c];
        const ch = t.cells[r][c];
        if (ch === ' ' && !inv) continue;
        const g = glyphFor(ram, ch) || glyphFor(ram, '?');
        const ink = t.inks[r][c] ?? (cursorOn && r === t.y && c === t.x && t.ink !== null ? t.ink : COLORS.text);
        const base = (Y0 + r * 8) * W + X0 + c * 8;
        for (let y = 0; y < 8; y++) {
          const bits = inv ? ~g[y] & 0xFF : g[y];
          if (!bits) continue;
          for (let b = 0; b < 8; b++) if (bits & (0x80 >> b)) { frame[base + y * W + b] = ink; if (sprites) textMask[base + y * W + b] = 1; }
        }
      }
    }
    // Los sprites del BASIC, encima de las letras (o detrás, si se pidió) y tapados por el borde.
    if (sprites) {
      const hit = drawSprites(frame, W, basic.mem, { x: X0, y: Y0, w: COLS * 8, h: ROWS * 8 }, textMask, owner);
      hits.sprite |= hit.sprite;
      hits.text |= hit.text;
    }
  });

  // ---- ganchos en el juego ----
  function open() {
    t.active = true;
    const opened = ++t.opened;
    t.out = []; t.input = ''; t.typeahead = ''; t.paste = ''; t.pending = null; t.busy = null; t.fire = false; t.joy = 0; t.lent = null;
    t.caret = 0; t.inputAt = null;
    t.hist = -1; t.waiting = 'boot';
    t.ink = t.border = t.paper = null; t.rvs = false; t.basicInput = false;
    want.border = want.paper = want.ink = null;
    m.joy2 = 0;
    clear();
    const st = m.expansion, n = st && st.current ? st.current.number : ram[0x7E];
    rows(['', '**** SISTEMA DE SEGURIDAD DE ELVIN ****', '', ` PUESTO DE CONTROL ${n}`]);
    onEvent({ type: 'terminal-open', room: n });
    // El estado de la conexión con ELVIN se vuelve a consultar en cada terminal (el servidor pudo arrancar después).
    let shown = false;
    const banner = () => {
      if (shown || !t.active || t.opened !== opened) return;
      shown = true;
      rows([...(t.ai.state === 'none' ? [] : [` ${statusLine()}`]), ...t.extra.banner.flatMap(fn => fn()), '',
        t.ai.state === 'on' ? 'ESCRIBÍ /HELP, O PREGUNTALE A ELVIN.' : 'ESCRIBÍ /HELP PARA VER LOS COMANDOS.']);
      ready();
    };
    if (ai) {
      refreshStatus().then(banner);
      const timer = setTimeout(banner, 1500);
      if (timer && timer.unref) timer.unref();
    } else banner();
  }
  function close() {
    if (!t.active) return;
    t.active = false;
    basic.halt();                      // un programa BASIC que estaba corriendo se corta (CONT lo sigue)
    basic.mem[VIC + REG.enable] = 0;   // y sus sprites se apagan (no quedan esperando en la próxima terminal)
    t.basicInput = false;
    t.fire = false; t.joy = 0; t.pending = null; t.busy = null; t.waiting = null; t.out = []; t.paste = '';
    m.joy2 = 0;
    if (ai && t.ai.session) ai.end(t.ai.session);
    t.ai.session = null;
    onEvent({ type: 'terminal-close' });
  }
  t.open = open;
  t.close = close;

  m.addHook(HOOKS.init, () => { close(); t.siesta = null; });
  m.addHook(HOOKS.enter, () => open());
  m.addHook(HOOKS.menu, () => {
    if (!t.active) return;
    if (t.fire) { t.fire = false; t.joy = 0; m.joy2 = 0; return; }      // se suelta el fuego de la opción anterior
    if (t.pending !== null) {
      // Elige la opción como lo haría el jugador: mueve la flecha y aprieta fuego en esta vuelta del bucle.
      const k = t.pending, old = ram[0x10] | ram[0x11] << 8, at = CURSOR[k];
      if (old >= 0x4000 && old < 0x43E5) for (let i = 0; i < 3; i++) ram[old + i] = SPACE;
      for (let i = 0; i < 3; i++) ram[at + i] = ARROW[i];
      ram[0x10] = at & 0xFF; ram[0x11] = at >> 8; ram[0x8A] = k;
      // Terminales sin clave: se le presta una clave al juego; el contador vuelve a su valor al terminar ($9F82).
      if (k < 2 && flags.freeCodes) {
        const counter = k === 0 ? RESETS : SNOOZES;
        t.lent = { counter, value: ram[counter] };
        if (ram[counter] < 0x81 || ram[counter] > 0x89) ram[counter] = 0x81;
      }
      ram[0xDE] = 0x10;                                                 // el fuego estaba suelto
      t.busy = k; t.pending = null; t.fire = true; t.joy = m.joy2 = JOY.FIRE;
      return;
    }
    m.joy2 = t.joy;                                                     // el joystick del jugador no llega al menú
  });
  m.addHook(HOOKS.verdict, () => { if (t.active) t.verdict = m.cpu.y === ACCEPTED ? 'ok' : 'sin-clave'; });
  m.addHook(HOOKS.done, () => {
    if (!t.active || t.busy === null) return;
    const k = t.busy, free = !!t.lent;
    if (t.lent) { ram[t.lent.counter] = t.lent.value; t.lent = null; }
    t.busy = null;
    result(k, free);
  });
  m.addHook(HOOKS.leave, () => close());
  // Siesta aceptada (por la terminal o por el menú con el joystick): las Z salen en esta sala hasta que se despierten.
  m.addHook(HOOKS.snooze, () => {
    const st = m.expansion;
    t.siesta = { room: st && st.current ? st.current : ram[0x7E] };
    onEvent({ type: 'terminal-siesta' });
  });
  m.addHook(HOOKS.roomSwitch, () => { t.siesta = null; });

  return t;
}
