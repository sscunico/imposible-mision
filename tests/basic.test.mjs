// El BASIC al estilo del C64 de la terminal (src/game/basic.js): modo directo, programas, errores y la pantalla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Basic, tokenize, formatNumber } from '../src/game/basic.js';

// Un intérprete que escribe en un texto; corre hasta terminar (o hasta `max` instrucciones).
function machine(extra = {}) {
  let text = '';
  const pokes = [];
  const b = new Basic({ write: s => { text += s; }, rand: () => 0.5, ticks: () => 0, poke: (a, v) => (a === 53280 ? (pokes.push(v), true) : false), ...extra });
  const run = (line, max = 100000) => {
    if (b.enter(line) === 'run') b.step(max);
    return b.state;
  };
  return { b, run, out: () => text, clear: () => { text = ''; }, pokes };
}

test('Las palabras clave se reconocen pegadas, como en el C64', () => {
  const t = tokenize('FORI=1TO10STEP2:PRINTA$;"HOLA"');
  assert.deepEqual(t.map(x => x.v).slice(0, 9), ['FOR', 'I', '=', 1, 'TO', 10, 'STEP', 2, ':']);
  assert.equal(tokenize('?2').map(x => x.v).join(','), 'PRINT,2');
});

test('Los números salen como en el C64: espacio adelante (o el signo), sin el 0 de ".5", con exponente', () => {
  assert.equal(formatNumber(5), ' 5');
  assert.equal(formatNumber(-3), '-3');
  assert.equal(formatNumber(0.5), ' .5');
  assert.equal(formatNumber(1 / 3), ' .333333333');
  assert.equal(formatNumber(1e10), ' 1E+10');
  assert.equal(formatNumber(0.001), ' 1E-03');
  assert.equal(formatNumber(123456789), ' 123456789');
});

test('Modo directo: PRINT con ; , TAB( SPC( y cuentas, y después READY.', () => {
  const { run, out } = machine();
  run('PRINT "HOLA";" ";2+3*4');
  assert.equal(out(), 'HOLA  14 \nREADY.\n');
  const m2 = machine();
  m2.run('? "A","B";TAB(25);"C";SPC(2);"D"');
  assert.equal(m2.out(), 'A         B              C  D\nREADY.\n');
  const m3 = machine();
  m3.run('? 2^3^2; -2^2; 7/2; INT(-2.5); 10 AND 6; 10 OR 6; NOT 0; 1=1; "A"<"B"');
  assert.equal(m3.out(), ' 64 -4  3.5 -3  2  14 -1 -1 -1 \nREADY.\n');
});

test('Programa: 10 PRINT "HOLA": GOTO 10 corre hasta que se corta (RUN/STOP)', () => {
  const { b, run, out } = machine();
  for (const l of ['10 PRINT "HOLA"', '20 GOTO 10']) assert.equal(run(l), 'idle', 'guardar un renglón no dice nada');
  assert.equal(out(), '');
  b.enter('RUN');
  assert.equal(b.step(1000), 'run', 'sigue corriendo');
  assert.ok(out().split('HOLA\n').length > 300, 'escribe HOLA una y otra vez');
  b.brk();
  assert.match(out(), /BREAK IN (10|20)\nREADY\.\n$/);
  assert.equal(b.state, 'idle');
});

test('FOR/NEXT con STEP, GOSUB/RETURN, IF THEN, ON GOTO, DATA/READ, DIM, cadenas y DEF FN', () => {
  const { run, out } = machine();
  const prog = [
    '10 DIM A(5)', '20 FOR I=5 TO 1 STEP -2: A(I)=I*I: NEXT I', '30 PRINT A(5);A(3);A(1)',
    '40 GOSUB 200', '50 IF A(5)>20 THEN PRINT "GRANDE": GOTO 70', '60 PRINT "NUNCA"',
    '70 ON 2 GOTO 80,90', '80 PRINT "NO"', '90 READ N$,X: PRINT N$;X',
    '100 S$="IMPOSSIBLE MISSION": PRINT LEFT$(S$,3);MID$(S$,12,3);RIGHT$(S$,4);LEN(S$)',
    '110 DEF FN D(X)=X*2: PRINT FN D(21); ASC("A"); CHR$(66); STR$(7); VAL("3.5E2")',
    '120 END', '200 PRINT "SUB": RETURN', '300 DATA ELVIN, 1984',
  ];
  for (const l of prog) run(l);
  run('RUN');
  assert.equal(out(), ' 25  9  1 \nSUB\nGRANDE\nELVIN 1984 \nIMPMISSION 18 \n 42  65 B 7 350 \nREADY.\n');
});

test('LIST, NEW, CONT y los errores con el renglón ("?SYNTAX  ERROR IN 20")', () => {
  const { run, out, clear } = machine();
  run('10 PRINT 1'); run('20 PRINT (2'); run('30 PRINT 3');
  run('LIST 10-20');
  assert.equal(out(), '10 PRINT 1\n20 PRINT (2\nREADY.\n');
  clear();
  run('RUN');
  assert.equal(out(), ' 1 \n?SYNTAX  ERROR IN 20\nREADY.\n');
  clear();
  run('10'); run('20'); run('LIST');
  assert.equal(out(), '30 PRINT 3\nREADY.\n', 'un número solo borra el renglón');
  clear();
  run('5 STOP'); run('RUN');
  assert.equal(out(), 'BREAK IN 5\nREADY.\n');
  clear();
  run('CONT');
  assert.equal(out(), ' 3 \nREADY.\n', 'CONT sigue después del STOP');
  clear();
  run('GOTO 99');
  assert.equal(out(), "?UNDEF'D STATEMENT  ERROR\nREADY.\n");
  clear();
  for (const [line, err] of [['PRINT 1/0', 'DIVISION BY ZERO'], ['A$=1', 'TYPE MISMATCH'], ['NEXT', 'NEXT WITHOUT FOR'],
    ['RETURN', 'RETURN WITHOUT GOSUB'], ['INPUT A', 'ILLEGAL DIRECT'], ['PRINT SQR(-1)', 'ILLEGAL QUANTITY'],
    ['LOAD "JUEGO",8', 'DEVICE NOT PRESENT'], ['DIM B(2): PRINT B(3)', 'BAD SUBSCRIPT']]) {
    clear();
    run(line);
    assert.equal(out(), `?${err}  ERROR\nREADY.\n`, line);
  }
  clear();
  run('NEW'); run('LIST');
  assert.equal(out(), 'READY.\nREADY.\n', 'NEW borra el programa');
});

test('INPUT espera lo que se escribe (y pide de nuevo si no es un número); GET lee teclas', () => {
  const { b, run, out } = machine();
  run('10 INPUT "NOMBRE";N$'); run('20 INPUT "EDAD";E'); run('30 PRINT "HOLA ";N$;E'); run('40 GET K$: PRINT "[";K$;"]"');
  b.enter('RUN');
  assert.equal(b.step(100), 'input');
  assert.equal(out(), 'NOMBRE? ');
  b.input('agente');
  assert.equal(b.step(100), 'input');
  b.input('muchos');
  assert.match(out(), /\?REDO FROM START\nEDAD\? $/);
  b.input('33');
  b.pushKey('X');
  b.step(100);
  assert.match(out(), /HOLA AGENTE 33 \n\[X\]\nREADY\.\n$/);
});

test('POKE 53280 cambia el borde de la terminal; PEEK/POKE comunes usan memoria propia; FRE, TI$ y SYS 64738', () => {
  let resets = 0;
  const { run, out, pokes, clear } = machine({ reset: () => { resets++; } });
  run('POKE 53280,0: POKE 1024,7: PRINT PEEK(1024)');
  assert.deepEqual(pokes, [0]);
  assert.equal(out(), ' 7 \nREADY.\n');
  clear();
  run('PRINT FRE(0)');
  assert.equal(out(), '-26627 \nREADY.\n', 'como un C64 recién prendido');
  clear();
  run('PRINT TI$');
  assert.equal(out(), '000000\nREADY.\n');
  clear();
  run('10 PRINT 1'); run('SYS 64738'); run('LIST');
  assert.equal(resets, 1);
  assert.equal(out(), 'READY.\nREADY.\n', 'el reinicio borra el programa');
});

test('Qué es BASIC y qué no: el castellano va a ELVIN', () => {
  const { b } = machine();
  for (const s of ['PRINT 2+2', '? "HOLA"', 'A=5', 'A$(1)="X"', '10 GOTO 10', 'RUN', 'LIST', 'NEW', 'POKE 53280,0',
    'FOR I=1 TO 3:PRINT I:NEXT', 'PRINT (2', 'LIST LAS SALAS']) {
    assert.ok(b.classify(s), `"${s}" es BASIC`);
  }
  for (const s of ['DIME CUANTOS ROBOTS HAY', 'LISTAME LAS SALAS', 'CONTAME UN CHISTE', 'FORTALEZA', 'QUE HORA ES',
    'HOLA ELVIN', 'A QUE HORA CIERRA LA TORRE']) {
    assert.equal(b.classify(s), null, `"${s}" no es BASIC`);
  }
});
