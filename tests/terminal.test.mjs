// Terminal estilo Commodore 64 con comandos (src/game/terminal.js), en partidas reales.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootSnapshot } from '../tools/lib/session.mjs';
import { JOY } from '../src/machine/c64.js';
import { PAL } from '../src/graphics/vic2.js';
import { applyMods } from '../src/game/mods.js';
import { installExpansion } from '../src/game/expansion.js';
import { installTerminal, COLORS, COLS, normalize, wrapText, AI_LABEL, modelLabel } from '../src/game/terminal.js';
import { glyphFor, canShow, toScreenText } from '../src/game/font.js';

const frames = (m, n) => { for (let i = 0; i < n; i++) m.runFrame(); };
const flush = () => new Promise(r => setImmediate(r));
const settle = (m, term, max = 900) => { let k = 0; while ((term.out.length || term.waiting) && k++ < max) m.runFrame(); return k; };
const key = (term, k, extra = {}) => term.key({ key: k, ...extra });
// La pantalla en un solo renglón (los mensajes largos se parten en varios).
const flat = term => term.screenText().split('\n').join(' ');

// La terminal de la sala del arranque (la misma que usa la prueba de los textos en castellano).
async function terminalGame({ ai = null, flags = {} } = {}) {
  const m = bootSnapshot();
  applyMods(m, { noRobotDeath: true, spanishTexts: true });
  const events = [];
  const term = installTerminal(m, { ai, flags, onEvent: e => events.push(e) });
  await flush();                                        // la consulta del estado de la IA
  for (let f = 0; f < 1760; f++) {
    if (f === 400) m.joy2 |= JOY.LEFT;
    if (f === 1600) m.joy2 = 0;
    if (f === 1700) m.joy2 |= JOY.UP;
    if (f === 1730) m.joy2 = 0;
    m.runFrame();
  }
  await flush();                                        // la terminal vuelve a consultar a ELVIN al abrirse
  settle(m, term);
  return { m, term, events, ram: m.bus.ram };
}

test('Al entrar a una terminal se ve una pantalla de Commodore 64: borde celeste, fondo azul, letras celestes', async () => {
  const { m, term, events } = await terminalGame();
  assert.ok(term.active, 'terminal abierta');
  assert.ok(events.some(e => e.type === 'terminal-open'));
  const text = term.screenText();
  assert.match(text, /\*\*\*\* SISTEMA DE SEGURIDAD DE ELVIN \*\*\*\*/);
  assert.match(text, /PUESTO DE CONTROL 28/);
  assert.ok(!text.includes('ELVIN ('), 'sin IA, el encabezado no habla de la conexión');
  assert.ok(text.includes('ESCRIBÍ /HELP PARA VER LOS COMANDOS.'));
  assert.match(text, /LISTO\.\n/);
  const f = m.frontFrame, W = PAL.VISIBLE_W;
  assert.equal(f[0], COLORS.border, 'borde celeste');
  assert.equal(f[(35 + 199) * W + 32 + 319], COLORS.background, 'fondo azul');
  let letters = 0;
  for (let y = 35; y < 35 + 8 * 6; y++) for (let x = 32; x < 32 + 320; x++) if (f[y * W + x] === COLORS.text) letters++;
  assert.ok(letters > 300, 'letras celestes');
  assert.deepEqual([COLORS.border, COLORS.background, COLORS.text], [14, 6, 14]);
  assert.equal(m.joy2, 0, 'el joystick del jugador no llega al menú');
});

test('/HELP muestra los comandos; HELP, AYUDA y ? también', async () => {
  const { m, term } = await terminalGame();
  term.type('/help\n');
  settle(m, term);
  let text = term.screenText();
  for (const cmd of ['COMANDOS:', '/HELP', 'ESTADO', 'REINICIAR', 'SIESTA', 'MENÚ', 'HORA', 'LIMPIAR', 'SALIR']) {
    assert.ok(text.includes(cmd), cmd);
  }
  assert.ok(!text.includes('LO DEMÁS SE LO PREGUNTA A ELVIN'), 'sin IA, la ayuda no la menciona');
  term.type('limpiar\n');
  settle(m, term);
  assert.equal(term.screenText().trim(), 'LISTO.', 'limpiar borra la pantalla');
  for (const alias of ['help', 'ayuda', '?']) {
    term.type('limpiar\n');
    settle(m, term);
    term.type(alias + '\n');
    settle(m, term);
    assert.ok(term.screenText().includes('COMANDOS:'), alias);
  }
});

test('ESTADO, HORA y MENÚ leen el juego', async () => {
  const { m, term, ram } = await terminalGame();
  ram[0x3439] = 0x82; ram[0x3446] = 0x81; ram[0xD6] = 5; ram[0xD8] = 1;
  term.type('estado\n');
  settle(m, term);
  const text = term.screenText();
  assert.ok(text.includes('SALA 28'));
  assert.ok(text.includes('CLAVES: SIESTA 2 · REINICIO 1'), text);
  assert.ok(text.includes('PIEZAS: 5 DE 36 · TARJETAS: 1 DE 9'));
  assert.match(text, /ROBOTS EN LA SALA: \d/);
  const clock = `${ram[0xD4].toString(16).padStart(2, '0')}:${ram[0xD3].toString(16).padStart(2, '0')}`;
  assert.ok(text.includes(`RELOJ: ${clock}`), clock);
  term.type('hora\n');
  settle(m, term);
  assert.ok(flat(term).includes('EN EL RELOJ DE LA MISIÓN SON LAS ' + clock));
  term.type('menú\n');
  settle(m, term);
  assert.ok(term.screenText().includes(' 2  DESACTIVAR POR UN RATO LOS ROBOTS'));
});

test('SIESTA usa la opción del juego: sin clave "se requiere clave"; con clave la gasta y los robots quedan quietos', async () => {
  const { m, term, ram } = await terminalGame();
  ram[0x3439] = 0x80;                                   // sin claves de siesta
  term.type('siesta\n');
  settle(m, term);
  assert.equal(term.verdict, 'sin-clave', 'el juego decidió que falta la clave');
  assert.ok(flat(term).includes('SE REQUIERE CLAVE: NO TENÉS CLAVES DE SIESTA'));
  assert.equal(ram[0x8A], 1, 'eligió la opción 1 del menú');
  assert.deepEqual([...ram.slice(0x4196, 0x4199)], [0x96, 0x96, 0x97], 'la flecha "==>" quedó en esa opción');
  ram[0x3439] = 0x82;
  ram[0x47] = 0xFF;                                     // robots despiertos
  term.type('dormir robots\n');
  settle(m, term);
  assert.equal(term.verdict, 'ok');
  assert.equal(ram[0x3439], 0x81, 'gastó una clave');
  assert.equal(ram[0x47], 0x40, 'el juego dejó quietos a los robots');
  const text = flat(term);
  assert.ok(text.includes('CLAVE ACEPTADA. LOS ROBOTS DE ESTA SALA DUERMEN UNOS 15 SEGUNDOS: AL SALIR VAS A VER LAS Z SOBRE CADA UNO.'), text);
  assert.ok(text.includes('TE QUEDA 1 CLAVE DE SIESTA.'));
  assert.equal(m.joy2, 0, 'soltó el fuego');
});

test('REINICIAR con clave: el juego la acepta y la descuenta; el número 1 del menú hace lo mismo', async () => {
  const { m, term, ram } = await terminalGame();
  ram[0x3446] = 0x82;
  term.type('reiniciar\n');
  settle(m, term);
  assert.equal(term.verdict, 'ok');
  assert.equal(ram[0x3446], 0x81);
  assert.ok(flat(term).includes('LAS PLATAFORMAS DE ESTA SALA VOLVIERON A SU LUGAR'));
  term.type('1\n');
  settle(m, term);
  assert.equal(ram[0x3446], 0x80, 'el 1 es reiniciar');
  assert.ok(flat(term).includes('NO TE QUEDAN CLAVES DE REINICIO.'));
});

test('SALIR cierra la sesión y vuelve a la sala sin dejar el fuego apretado; Esc también', async () => {
  const { m, term, events, ram } = await terminalGame();
  term.type('salir\n');
  let k = 0; while (term.active && k++ < 900) m.runFrame();
  assert.equal(term.active, false, 'cerró');
  assert.equal(m.joy2, 0);
  assert.equal(events.at(-1).type, 'terminal-close');
  let loop = 0;
  m.addHook(0x7249, () => loop++);
  frames(m, 60);
  assert.ok(loop >= 20, 'el bucle de la sala volvió a correr (' + loop + ' vueltas en 60 cuadros)');
  assert.ok(!(ram[0x3F] >= 0x10 && ram[0x3F] <= 0x1B), 'el agente no saltó');
  // Otra vez a la terminal, y Esc.
  m.joy2 = JOY.UP; frames(m, 20); m.joy2 = 0;
  settle(m, term);
  assert.ok(term.active, 'volvió a entrar');
  assert.equal(key(term, 'Escape'), true);
  k = 0; while (term.active && k++ < 900) m.runFrame();
  assert.equal(term.active, false, 'Esc cierra la sesión');
});

test('Escribir con el teclado: mayúsculas, tildes, borrar, Enter, historial con las flechas y atajos del navegador', async () => {
  const { m, term } = await terminalGame();
  for (const ch of 'estadx') assert.equal(key(term, ch), true);
  key(term, 'Backspace');
  key(term, 'o');
  assert.equal(term.input, 'ESTADO');
  assert.equal(key(term, 'c', { ctrlKey: true }), false, 'Ctrl+C queda para el navegador');
  assert.equal(key(term, 'F5'), false);
  key(term, 'Enter');
  settle(m, term);
  assert.ok(term.screenText().includes('CLAVES: SIESTA'));
  key(term, 'ArrowUp');
  assert.equal(term.input, 'ESTADO', 'la flecha trae el comando anterior');
  key(term, 'ArrowDown');
  assert.equal(term.input, '');
  for (const ch of 'menú') key(term, ch);
  assert.equal(term.input, 'MENÚ');
  assert.equal(normalize('  Menú. '), 'MENU');
  key(term, 'Enter');
  settle(m, term);
  assert.ok(term.screenText().includes('MENÚ ORIGINAL DE LA TERMINAL:'));
  assert.equal(m.bus.ram[0x8A], 2, 'escribir no movió el menú del juego');
});

test('Sin IA (como en la página): lo que no es un comando ni BASIC dice ?SYNTAX  ERROR, como el C64', async () => {
  const { m, term, events } = await terminalGame();
  const opening = flat(term);
  assert.ok(!opening.includes('ELVIN (') && !opening.includes('CONECTADO A ELVIN') && !opening.includes('SIN CONEXIÓN CON ELVIN'), opening);
  term.type('abracadabra\n');
  settle(m, term);
  assert.ok(flat(term).includes('?SYNTAX  ERROR'), flat(term));
  assert.ok(!events.some(e => e.type === 'terminal-ai'), 'no se lo pasa a nadie');
  for (const cmd of ['ia', 'elvin']) {
    term.type('limpiar\n' + cmd + '\n');
    settle(m, term);
    assert.ok(flat(term).includes('?SYNTAX  ERROR'), cmd);
  }
  term.type('limpiar\n/help\n');
  settle(m, term);
  assert.ok(!flat(term).includes('ELVIN'), 'la ayuda no habla de ELVIN');
  assert.ok(events.some(e => e.type === 'terminal-ai-status' && e.state === 'none'), 'avisa el estado a la página');
});

test('Sin servidor o sin el SDK, ELVIN explica qué falta; con el servidor sin clave, pide la clave', async () => {
  const down = { status: async () => { throw new Error('sin red'); }, ask: async () => ({}), end() {} };
  let g = await terminalGame({ ai: down });
  assert.equal(g.term.ai.why, 'sin-servidor');
  g.term.type('hola\n'); settle(g.m, g.term);
  assert.ok(flat(g.term).includes('NO ENCUENTRO EL SERVIDOR LOCAL. ¿CORRISTE NPM START?'));
  const nosdk = { status: async () => ({ ai: false, reason: 'sin SDK' }), ask: async () => ({}), end() {} };
  g = await terminalGame({ ai: nosdk });
  g.term.type('hola\n'); settle(g.m, g.term);
  assert.ok(flat(g.term).includes('CORRÉ NPM INSTALL'));
  const asked = [];
  const nokey = { status: async () => ({ ai: true, model: 'claude-opus-5-5', key: false }),
    ask: async p => { asked.push(p); return { session: null, error: 'ELVIN NO RESPONDE: FALTA LA CLAVE DE LA API.' }; }, end() {} };
  g = await terminalGame({ ai: nokey });
  assert.ok(g.term.screenText().includes(` ${AI_LABEL.nokey} (VER /HELP)`));
  g.term.type('hola\n'); frames(g.m, 2); await flush(); settle(g.m, g.term);
  assert.equal(asked.length, 1, 'igual se lo pregunta (el SDK puede tener otra credencial)');
  assert.ok(flat(g.term).includes('FALTA LA CLAVE DE LA API'));
});

test('Con IA: lo que no es comando va a la IA con el estado del juego, y la IA puede pedir una acción', async () => {
  const asked = [];
  const ai = {
    status: async () => ({ ai: true, model: 'modelo-de-prueba' }),
    ask: async payload => {
      asked.push(payload);
      return asked.length === 1
        ? { session: 'sesion-1', text: 'Entendido, agente. Durmiendo a los robots de esta sala.', action: 'siesta' }
        : { session: 'sesion-1', text: 'Te quedan 0 claves de siesta.', action: 'ninguna' };
    },
    end: session => asked.push({ end: session }),
  };
  const { m, term, ram } = await terminalGame({ ai, flags: { infiniteTime: true } });
  assert.equal(term.ai.state, 'on');
  assert.ok(term.screenText().includes(' CONECTADO A ELVIN (MODELO DE PRUEBA)'), 'el encabezado dice que está conectada');
  assert.equal(modelLabel('claude-opus-5-5'), 'CLAUDE OPUS 5.5');
  ram[0x3439] = 0x81;
  term.type('¿podés dormir a los robots?\n');
  frames(m, 2);
  await flush();
  settle(m, term);
  assert.equal(asked[0].input, '¿PODÉS DORMIR A LOS ROBOTS?');
  assert.equal(asked[0].session, null);
  assert.equal(asked[0].state.siestas, 1);
  assert.equal(asked[0].state.sala, 28);
  assert.equal(asked[0].state.relojDetenido, true);
  assert.ok(flat(term).includes('ENTENDIDO, AGENTE. DURMIENDO A LOS ROBOTS'));
  assert.equal(term.verdict, 'ok', 'la IA pidió la siesta y el juego la hizo');
  assert.equal(ram[0x3439], 0x80);
  term.type('ia cuántas me quedan\n');
  frames(m, 2);
  await flush();
  settle(m, term);
  assert.equal(asked[1].session, 'sesion-1', 'sigue la misma conversación');
  assert.equal(asked[1].input, 'CUÁNTAS ME QUEDAN');
  assert.ok(flat(term).includes('TE QUEDAN 0 CLAVES DE SIESTA.'));
  term.type('salir\n');
  let k = 0; while (term.active && k++ < 900) m.runFrame();
  assert.deepEqual(asked.at(-1), { end: 'sesion-1' }, 'al cerrar la sesión se avisa al servidor');
});

test('Con IA caída o con error: el mensaje sale en pantalla', async () => {
  const ai = { status: async () => ({ ai: true, model: 'x' }), ask: async () => ({ session: null, error: 'SIN CONEXIÓN CON LA IA.' }), end() {} };
  const { m, term } = await terminalGame({ ai });
  term.type('hola\n');
  frames(m, 2);
  await flush();
  settle(m, term);
  assert.ok(flat(term).includes('SIN CONEXIÓN CON LA IA.'));
  assert.equal(term.waiting, null);
});

test('Terminales sin clave: SIESTA duerme a los robots sin gastar claves; quedan quietos y les salen Z', async () => {
  const { m, term, ram } = await terminalGame({ flags: { freeCodes: true } });
  ram[0x3439] = 0x80;                                   // sin claves de siesta
  ram[0x47] = 0xFF;                                     // robots despiertos
  term.type('siesta\n');
  settle(m, term);
  assert.equal(term.verdict, 'ok', 'el juego aceptó la clave prestada');
  assert.equal(ram[0x3439], 0x80, 'el contador vuelve a su valor: no se gastó nada');
  assert.equal(ram[0x47], 0x40, 'los robots quedan quietos');
  const text = flat(term);
  assert.ok(text.includes('SIESTA ACTIVADA. LOS ROBOTS DE ESTA SALA DUERMEN UNOS 15 SEGUNDOS'), text);
  assert.ok(text.includes('NO SE GASTÓ NINGUNA CLAVE'));
  term.type('salir\n');
  let k = 0; while (term.active && k++ < 900) m.runFrame();
  frames(m, 30);                                        // el juego repone la sala (y los sprites de los robots)
  // Quietos de verdad: los robots no se mueven durante 4 segundos.
  const robots = () => [4, 5, 6, 7].filter(s => m.vic.regs[0x15] & (1 << s)).map(s => `${m.vic.regs[2 * s]},${m.vic.regs[2 * s + 1]}`).join(' ');
  const at = robots();
  assert.ok(at.length > 0, 'hay robots en la sala');
  frames(m, 200);
  assert.equal(robots(), at, 'no se movieron');
  // Las Z: sobre una imagen vacía, el dibujo de la terminal pone píxeles blancos arriba de cada robot.
  assert.ok(term.siesta, 'siesta en curso');
  assert.ok(term.sleepers().length >= 1);
  const f = new Uint8Array(PAL.VISIBLE_W * PAL.VISIBLE_H);
  m.overlays.at(-1)(f);
  assert.ok(f.filter(v => v === COLORS.zzz).length > 20, 'Z sobre los robots');
  // Cuando se despiertan, no hay más Z.
  ram[0x47] = 0xFF;
  m.overlays.at(-1)(new Uint8Array(PAL.VISIBLE_W * PAL.VISIBLE_H));
  assert.equal(term.siesta, null);
});

test('Sin la opción fácil, la siesta sin clave avisa que hacen falta claves y cómo activar "terminales sin clave"', async () => {
  const { m, term, ram } = await terminalGame({ flags: { freeCodes: false } });
  ram[0x3439] = 0x80;
  term.type('siesta\n');
  settle(m, term);
  assert.equal(term.verdict, 'sin-clave');
  assert.ok(flat(term).includes('ACTIVÁ "TERMINALES SIN CLAVE" EN LAS OPCIONES'));
  assert.equal(term.siesta, null, 'no hay siesta');
});

test('Todo lo que escribe la terminal se puede dibujar con las letras del juego', async () => {
  const { m, term, ram } = await terminalGame();
  for (const cmd of ['/help', 'estado', 'menú', 'hora', 'siesta', 'reiniciar', 'xyz']) { term.type(cmd + '\n'); settle(m, term); }
  for (const ch of term.screenText().replace(/\n/g, '')) assert.ok(glyphFor(ram, ch), `letra ${JSON.stringify(ch)}`);
  assert.equal(toScreenText('Ünico “sí” — ok…'), 'UNICO "SÍ" - OK...');
  assert.ok(canShow('¿QUÉ PASÓ? ¡NADA! (50%) A+B=C; "OK"'));
  assert.ok(wrapText('una frase bastante larga que no entra en un solo renglón de cuarenta columnas').every(r => r.length <= COLS));
});

test('Torre ampliada: usar la terminal de una sala nueva no pisa sus datos en $0400-$07FF ni los colores de la sala', () => {
  const m = bootSnapshot(0);
  applyMods(m, { infiniteTime: true, noRobotDeath: true, spanishTexts: true });
  const st = installExpansion(m, {});
  const term = installTerminal(m, {});
  let n = 0; while (m.cpu.pc !== 0x3995 && n++ < 5e6) m.step();
  const w = st.world, here = w.start.row * 9 + w.start.shaft + 1;
  const ni = st.rooms.findIndex((r, i) => i >= 32 && r.cls === 'C0');
  const other = w.cells.indexOf(ni);
  [w.cells[other], w.cells[here]] = [w.cells[here], ni];
  st.rebuild(false);
  frames(m, 300); m.joy2 = JOY.FIRE; frames(m, 10); m.joy2 = 0; frames(m, 300);
  m.joy2 = JOY.RIGHT; let k = 0; while (!(st.current && st.current.number === ni) && k++ < 900) m.runFrame(); m.joy2 = 0;
  frames(m, 60);
  assert.equal(st.staged, st.rooms[ni], 'sala nueva en $0400');
  const before = m.bus.ram.slice(0x0400, 0x0800), colors = m.bus.colorRam.slice(0, 1000);
  // Abre la terminal como lo hace el juego (JSR $9D09 desde el bucle de la sala).
  let once = true;
  m.addHook(0x724C, () => {
    if (!once) return;
    once = false;
    m.bus.write(0x100 + m.cpu.sp, 0x72); m.cpu.sp = (m.cpu.sp - 1) & 0xFF;
    m.bus.write(0x100 + m.cpu.sp, 0x4B); m.cpu.sp = (m.cpu.sp - 1) & 0xFF;
    m.cpu.pc = 0x9D09;
    m.runHooks(0x9D09);          // los ganchos de $9D09 (con un JSR de verdad correrían solos)
  });
  k = 0; while (!term.active && k++ < 100) m.runFrame();
  settle(m, term);
  assert.ok(term.active);
  assert.deepEqual([...m.bus.ram.slice(0x0400, 0x0800)], [...before], 'durante la terminal la sala sigue en su lugar');
  m.bus.ram[0x3446] = 0x81;
  term.type('reiniciar\n');
  settle(m, term);
  assert.equal(term.verdict, 'ok', 'reinicio aceptado');
  assert.ok(st.terminalColorWrites > 0, 'los colores de las plataformas fueron a la copia de colores del juego');
  assert.ok(term.screenText().includes('PUESTO DE CONTROL ' + ni), 'el número de la sala de la torre');
  term.type('salir\n');
  k = 0; while (term.active && k++ < 900) m.runFrame();
  frames(m, 30);
  assert.deepEqual([...m.bus.ram.slice(0x0400, 0x0800)], [...before], 'después de cerrar la sala está intacta');
  assert.deepEqual([...m.bus.colorRam.slice(0, 1000)].map(v => v & 15), [...colors].map(v => v & 15), 'los colores de la sala volvieron');
});

test('BASIC del C64 en la terminal: PRINT, un programa con GOTO que se corta con Ctrl+C, colores con POKE y Esc sale', async () => {
  const { m, term } = await terminalGame();
  term.type('limpiar\n');
  settle(m, term);
  term.type('print 2+2\n');
  settle(m, term);
  assert.match(term.screenText(), /PRINT 2\+2\n 4\nREADY\./, 'modo directo (la pantalla no muestra los espacios del final)');
  term.type('10 print "hola";\n');
  term.type('20 goto 10\n');
  settle(m, term);
  term.type('run\n');
  frames(m, 30);
  assert.equal(term.basic.state, 'run', 'el programa sigue corriendo');
  assert.ok((term.screenText().match(/HOLA/g) || []).length > 30, 'HOLA por toda la pantalla');
  key(term, 'c', { ctrlKey: true });
  settle(m, term);
  assert.match(term.screenText(), /BREAK IN (10|20)\nREADY\.\n/, 'Ctrl+C lo corta');
  assert.equal(term.basic.state, 'idle');
  term.type('list\n');
  settle(m, term);
  assert.match(term.screenText(), /10 PRINT "HOLA";\n20 GOTO 10\nREADY\./);
  // Colores: borde negro, letras amarillas (CHR$(158)) y la pantalla borrada con CHR$(147).
  term.type('poke 53280,0: print chr$(147);chr$(158);"amarillo"\n');
  settle(m, term);
  assert.equal(term.border, 0);
  assert.equal(term.ink, 7);
  assert.match(term.screenText(), /^AMARILLO\nREADY\./);
  const W = PAL.VISIBLE_W, f = m.frontFrame;
  assert.equal(f[0], 0, 'el borde se ve negro');
  let yellow = 0;
  for (let y = 35; y < 43; y++) for (let x = 32; x < 32 + 64; x++) if (f[y * W + x] === 7) yellow++;
  assert.ok(yellow > 20, 'letras amarillas');
  // Lo que no es BASIC ni un comando: error de sintaxis.
  term.type('listame las salas\n');
  settle(m, term);
  assert.ok(flat(term).includes('?SYNTAX  ERROR'), 'castellano: error de sintaxis');
  // Con el programa corriendo, Esc sale de la terminal.
  term.type('run\n');
  frames(m, 10);
  assert.equal(term.basic.state, 'run');
  key(term, 'Escape');
  let k = 0; while (term.active && k++ < 600) m.runFrame();
  assert.equal(term.active, false, 'Esc cerró la terminal');
  assert.equal(term.basic.state, 'idle');
});

test('Corregir lo escrito: flechas izquierda/derecha, Inicio, Fin, Supr y Retroceso en el medio del renglón', async () => {
  const { m, term } = await terminalGame();
  term.type('limpiar\n');
  settle(m, term);
  const row = () => term.screenText().split('\n')[1];     // el renglón de abajo de LISTO.
  term.type('HOLA');
  assert.equal(row(), 'HOLA');
  key(term, 'ArrowLeft'); key(term, 'ArrowLeft');
  term.type('X');
  assert.equal(term.input, 'HOXLA', 'se inserta donde está el cursor');
  assert.equal(row(), 'HOXLA');
  key(term, 'Backspace');
  assert.equal(term.input, 'HOLA', 'Retroceso borra lo de antes del cursor');
  key(term, 'Delete');
  assert.equal(term.input, 'HOA', 'Supr borra lo de debajo del cursor');
  assert.equal(row(), 'HOA', 'la pantalla también');
  key(term, 'Home');
  term.type('A');
  key(term, 'End');
  key(term, 'Backspace');
  assert.equal(term.input, 'AHO');
  assert.equal(row(), 'AHO');
  assert.deepEqual([term.x, term.y], [3, 1], 'el cursor al final');
  // Un renglón largo (más de 40): se corrige en el segundo renglón y vuelve a armarse bien.
  term.type('E'.repeat(45));
  key(term, 'Home');
  key(term, 'Delete');
  assert.equal(term.input, 'HO' + 'E'.repeat(45));
  assert.equal(term.screenText().split('\n').slice(1, 3).join(''), term.input);
  key(term, 'Enter');
  settle(m, term);
  assert.ok(flat(term).includes('?SYNTAX  ERROR'), 'Enter manda todo el renglón');
});

test('Pegar en la terminal: el texto entra de a un renglón (cada Enter espera la respuesta) y se saltea lo que no se puede mostrar', async () => {
  const { m, term } = await terminalGame();
  assert.ok(term.active);
  const n = term.pasteText('print 1\r\nprint\t2\n/help');
  assert.ok(n > 0);
  for (let f = 0; f < 600 && (term.paste || term.out.length || term.waiting); f++) m.runFrame();
  settle(m, term);
  assert.ok(term.history.includes('PRINT 1'), JSON.stringify(term.history));
  assert.ok(term.history.includes('PRINT 2'), 'el tab es un espacio');
  assert.equal(term.input, '/HELP', 'lo último, sin Enter, queda escrito para seguir');
  assert.equal(term.pasteText('\u{1F600}'), 0, 'un emoji no se puede mostrar: no entra nada');
});
