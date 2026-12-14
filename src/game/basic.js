// BASIC al estilo del Commodore 64 (BASIC V2) para la terminal (src/game/terminal.js). Modificación: NO es parte del
// juego original ni usa la ROM del C64: es un intérprete propio que imita cómo se escribe y cómo contesta.
//
// Modo directo (lo que se escribe se ejecuta: PRINT 2+2) y programa con números de renglón (10 PRINT "HOLA" / RUN /
// LIST). Instrucciones: PRINT (o ?), LET, GOTO (GO TO), GOSUB, RETURN, IF...THEN / IF...GOTO, FOR...TO...STEP, NEXT,
// ON...GOTO/GOSUB, INPUT, GET, DIM, DATA, READ, RESTORE, DEF FN, REM, END, STOP, CONT, RUN, LIST, NEW, CLR, POKE,
// WAIT, SYS. Funciones: ABS ASC ATN CHR$ COS EXP FN FRE INT LEFT$ LEN LOG MID$ PEEK POS RIGHT$ RND SGN SIN SQR STR$
// TAN VAL, TAB( y SPC( en PRINT, y las variables TI, TI$ y ST.
// Como en el C64: las palabras clave se reconocen aunque estén pegadas (FORI=1TO10), las variables valen por sus dos
// primeras letras (con $ son de texto y con % enteras), los números se escriben con un espacio adelante (o el signo) y
// otro atrás, la coma salta a la columna siguiente de 10, verdadero es -1, AND/OR/NOT son de 16 bits, y los errores
// salen como "?SYNTAX  ERROR IN 10" y después "READY.".
// PEEK y POKE usan una memoria propia (no la del juego), salvo 53280 (borde), 53281 (fondo) y 646 (color de las
// letras), que cambian la pantalla de la terminal (io.peek / io.poke). En PRINT, CHR$(147) borra la pantalla, CHR$(19)
// vuelve al principio, CHR$(18)/CHR$(146) prenden y apagan las letras invertidas y los códigos de color del C64
// (CHR$(5) blanco, CHR$(28) rojo, CHR$(30) verde, CHR$(31) azul, CHR$(144) negro, CHR$(158) amarillo...) cambian el
// color: lo resuelve io.write, que recibe el texto tal cual.

export const COLS = 40;

// Palabras clave del BASIC V2 (la más larga primero, como las reconoce el C64).
const KEYWORDS = [
  'RESTORE', 'RETURN', 'VERIFY', 'RIGHT$', 'INPUT', 'GOSUB', 'PRINT', 'CLOSE', 'LEFT$', 'GOTO', 'NEXT', 'DATA', 'READ',
  'STOP', 'WAIT', 'LOAD', 'SAVE', 'POKE', 'CONT', 'LIST', 'OPEN', 'TAB(', 'SPC(', 'THEN', 'STEP', 'PEEK', 'STR$', 'CHR$',
  'MID$', 'END', 'FOR', 'DIM', 'LET', 'RUN', 'REM', 'DEF', 'CLR', 'CMD', 'SYS', 'GET', 'NEW', 'NOT', 'AND', 'SGN', 'INT',
  'ABS', 'USR', 'FRE', 'POS', 'SQR', 'RND', 'LOG', 'EXP', 'COS', 'SIN', 'TAN', 'ATN', 'LEN', 'VAL', 'ASC', 'IF', 'ON',
  'TO', 'FN', 'OR', 'GO',
];
const STATEMENTS = new Set(['END', 'FOR', 'NEXT', 'DATA', 'INPUT', 'DIM', 'READ', 'LET', 'GOTO', 'RUN', 'IF', 'RESTORE',
  'GOSUB', 'RETURN', 'REM', 'STOP', 'ON', 'WAIT', 'LOAD', 'SAVE', 'VERIFY', 'DEF', 'POKE', 'PRINT', 'CONT', 'LIST', 'CLR',
  'CMD', 'SYS', 'OPEN', 'CLOSE', 'GET', 'NEW', 'GO']);
const FUNCTIONS = new Set(['SGN', 'INT', 'ABS', 'USR', 'FRE', 'POS', 'SQR', 'RND', 'LOG', 'EXP', 'COS', 'SIN', 'TAN', 'ATN',
  'PEEK', 'LEN', 'STR$', 'VAL', 'ASC', 'CHR$', 'LEFT$', 'RIGHT$', 'MID$']);
const MAX_LINE = 63999;
const FREE = 38909;   // lo que da FRE en un C64 recién prendido (38911 bytes libres menos el final del programa)

// Errores con el nombre que les da el C64.
export class BasicError extends Error {
  constructor(name) { super(name); this.basic = name; }
}
const fail = name => { throw new BasicError(name); };

// ---------------- palabras (tokens) ----------------
const isLetter = c => c >= 'A' && c <= 'Z';
const isDigit = c => c >= '0' && c <= '9';
const keywordAt = (s, p) => KEYWORDS.find(k => s.startsWith(k, p)) || null;

// Las teclas especiales dentro de las comillas, como se escriben hoy los listados de los manuales y las revistas
// (en el C64 se veían como letras invertidas): "{CLR}", "{HOME}", "{DOWN}", "{RVS ON}", "{RED}"... Con repetición:
// "{3 DOWN}", "{DOWN*3}" o "{DOWN 3}". Lo que no se reconoce queda tal cual.
export const CONTROL_CODES = {
  CLR: 147, CLEAR: 147, 'SHIFT CLR': 147, HOME: 19, 'CLR HOME': 19,
  DOWN: 17, UP: 145, RIGHT: 29, LEFT: 157, 'CRSR DOWN': 17, 'CRSR UP': 145, 'CRSR RIGHT': 29, 'CRSR LEFT': 157,
  'RVS ON': 18, RVSON: 18, RVS: 18, 'REVERSE ON': 18, 'RVS OFF': 146, RVSOFF: 146, 'REVERSE OFF': 146,
  BLK: 144, BLACK: 144, WHT: 5, WHITE: 5, RED: 28, CYN: 159, CYAN: 159, PUR: 156, PURPLE: 156, GRN: 30, GREEN: 30,
  BLU: 31, BLUE: 31, YEL: 158, YELLOW: 158, ORNG: 129, ORANGE: 129, BRN: 149, BROWN: 149, LRED: 150, 'LT RED': 150,
  'LIGHT RED': 150, GRY1: 151, 'DK GRAY': 151, 'DARK GRAY': 151, GRY2: 152, GRAY: 152, GREY: 152, LGRN: 153,
  'LT GREEN': 153, 'LIGHT GREEN': 153, LBLU: 154, 'LT BLUE': 154, 'LIGHT BLUE': 154, GRY3: 155, 'LT GRAY': 155,
  'LIGHT GRAY': 155,
};
export function controlCodes(text) {
  if (!text.includes('{')) return text;
  return text.replace(/\{([^{}]*)\}/g, (all, inside) => {
    let name = inside.trim().replace(/\s+/g, ' '), times = 1, m;
    if ((m = /^(\d+)\s*(.+)$/.exec(name))) { times = Number(m[1]); name = m[2]; }
    else if ((m = /^(.+?)\s*[*\s]\s*(\d+)$/.exec(name))) { name = m[1]; times = Number(m[2]); }
    const code = CONTROL_CODES[name];
    return code === undefined || times < 1 || times > 255 ? all : String.fromCharCode(code).repeat(times);
  });
}

export function tokenize(src) {
  const s = String(src).toUpperCase(), out = [];
  let p = 0;
  while (p < s.length) {
    const c = s[p];
    if (c === ' ') { p++; continue; }
    const start = p;
    if (c === '"') {
      let q = p + 1;
      while (q < s.length && s[q] !== '"') q++;
      out.push({ k: 'str', v: controlCodes(s.slice(p + 1, q)), p: start, e: Math.min(s.length, q + 1) });
      p = q + 1;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/.exec(s.slice(p));
    if (num && (isDigit(c) || c === '.')) {
      out.push({ k: 'num', v: Number(num[0]), p: start, e: p + num[0].length });
      p += num[0].length;
      continue;
    }
    const kw = keywordAt(s, p);
    if (kw) {
      p += kw.length;
      out.push({ k: 'kw', v: kw, p: start, e: p });
      if (kw === 'REM') { out.push({ k: 'raw', v: s.slice(p), p, e: s.length }); p = s.length; }
      else if (kw === 'DATA') {
        let q = p, quoted = false;
        while (q < s.length && (quoted || s[q] !== ':')) { if (s[q] === '"') quoted = !quoted; q++; }
        out.push({ k: 'raw', v: s.slice(p, q), p, e: q });
        p = q;
      }
      continue;
    }
    if (isLetter(c)) {
      let name = c;
      p++;
      while (p < s.length && (isLetter(s[p]) || isDigit(s[p])) && !keywordAt(s, p)) name += s[p++];
      if (s[p] === '$' || s[p] === '%') name += s[p++];
      out.push({ k: 'var', v: name, p: start, e: p });
      continue;
    }
    const two = s.slice(p, p + 2);
    if (['<=', '>=', '<>', '=<', '=>', '><'].includes(two)) {
      out.push({ k: 'op', v: { '=<': '<=', '=>': '>=', '><': '<>' }[two] || two, p: start, e: p + 2 });
      p += 2;
      continue;
    }
    if (c === '?') { out.push({ k: 'kw', v: 'PRINT', p: start, e: p + 1 }); p++; continue; }
    out.push({ k: 'op', v: c, p: start, e: p + 1 });
    p++;
  }
  return out;
}

// Nombre de variable como lo guarda el C64: las dos primeras letras (o letra y dígito) y el tipo.
const varName = raw => {
  const type = /[$%]$/.test(raw) ? raw.slice(-1) : '';
  const base = type ? raw.slice(0, -1) : raw;
  return base.slice(0, 2) + type;
};

// ---------------- compilador: renglón -> lista de instrucciones ----------------
class Parser {
  constructor(tokens) { this.t = tokens; this.i = 0; }
  peek(o = 0) { return this.t[this.i + o]; }
  next() { return this.t[this.i++]; }
  done() { return this.i >= this.t.length; }
  isOp(v, o = 0) { const t = this.peek(o); return !!t && t.k === 'op' && t.v === v; }
  isKw(v, o = 0) { const t = this.peek(o); return !!t && t.k === 'kw' && t.v === v; }
  op(v) { if (!this.isOp(v)) fail('SYNTAX'); this.i++; }
  kw(v) { if (!this.isKw(v)) fail('SYNTAX'); this.i++; }
  endOfStatement() { return this.done() || this.isOp(':'); }

  number() {
    const t = this.next();
    if (!t || t.k !== 'num') fail('SYNTAX');
    return t.v;
  }
  lineNumber() {
    const n = this.number();
    if (!Number.isInteger(n) || n < 0 || n > MAX_LINE) fail('SYNTAX');
    return n;
  }

  // ---- expresiones (de menor a mayor prioridad: OR, AND, NOT, comparación, + -, * /, menos, ^) ----
  expr() { return this.or(); }
  or() { let a = this.and(); while (this.isKw('OR')) { this.i++; a = { t: 'bin', op: 'OR', a, b: this.and() }; } return a; }
  and() { let a = this.not(); while (this.isKw('AND')) { this.i++; a = { t: 'bin', op: 'AND', a, b: this.not() }; } return a; }
  not() { if (this.isKw('NOT')) { this.i++; return { t: 'not', e: this.not() }; } return this.rel(); }
  rel() {
    let a = this.add();
    for (;;) {
      const t = this.peek();
      if (!t || t.k !== 'op' || !['=', '<', '>', '<=', '>=', '<>'].includes(t.v)) return a;
      this.i++;
      a = { t: 'bin', op: t.v, a, b: this.add() };
    }
  }
  add() {
    let a = this.mul();
    while (this.isOp('+') || this.isOp('-')) { const op = this.next().v; a = { t: 'bin', op, a, b: this.mul() }; }
    return a;
  }
  mul() {
    let a = this.unary();
    while (this.isOp('*') || this.isOp('/')) { const op = this.next().v; a = { t: 'bin', op, a, b: this.unary() }; }
    return a;
  }
  unary() {
    if (this.isOp('-')) { this.i++; return { t: 'neg', e: this.unary() }; }
    if (this.isOp('+')) { this.i++; return this.unary(); }
    return this.pow();
  }
  pow() {
    let a = this.primary();
    while (this.isOp('^')) {
      this.i++;
      let neg = false;
      while (this.isOp('-') || this.isOp('+')) { if (this.next().v === '-') neg = !neg; }
      const b = this.primary();
      a = { t: 'bin', op: '^', a, b: neg ? { t: 'neg', e: b } : b };
    }
    return a;
  }
  primary() {
    const t = this.next();
    if (!t) fail('SYNTAX');
    if (t.k === 'num') return { t: 'num', v: t.v };
    if (t.k === 'str') return { t: 'str', v: t.v };
    if (t.k === 'op' && t.v === '(') { const e = this.expr(); this.op(')'); return e; }
    if (t.k === 'var') return this.reference(t);
    if (t.k === 'kw' && t.v === 'FN') {
      const name = this.next();
      if (!name || name.k !== 'var' || /[$%]$/.test(name.v)) fail('SYNTAX');
      this.op('(');
      const arg = this.expr();
      this.op(')');
      return { t: 'ufn', name: varName(name.v), arg };
    }
    if (t.k === 'kw' && FUNCTIONS.has(t.v)) {
      this.op('(');
      const args = [this.expr()];
      while (this.isOp(',')) { this.i++; args.push(this.expr()); }
      this.op(')');
      return { t: 'fn', name: t.v, args };
    }
    fail('SYNTAX');
  }
  // Variable o elemento de una lista: A, A$, A%(3), B(1,2).
  reference(t) {
    const name = varName(t.v);
    if (this.isOp('(')) {
      this.i++;
      const idx = [this.expr()];
      while (this.isOp(',')) { this.i++; idx.push(this.expr()); }
      this.op(')');
      return { t: 'arr', name, idx };
    }
    return { t: 'var', name };
  }
  target() {
    const t = this.next();
    if (!t || t.k !== 'var') fail('SYNTAX');
    const ref = this.reference(t);
    if (ref.t === 'var' && (ref.name === 'TI' || ref.name === 'ST')) fail('SYNTAX');
    return ref;
  }
  targets() {
    const out = [this.target()];
    while (this.isOp(',')) { this.i++; out.push(this.target()); }
    return out;
  }

  // ---- instrucciones ----
  statements() {
    const out = [];
    while (!this.done()) {
      if (this.isOp(':')) { this.i++; continue; }
      const st = this.statement();
      out.push(st);
      if (st.op === 'IF' && st.goto === null) continue;      // lo que sigue al THEN es parte del IF
      if (!this.endOfStatement()) fail('SYNTAX');
    }
    return out;
  }
  statement() {
    const t = this.peek();
    if (t.k === 'var') return this.let();
    if (t.k !== 'kw') fail('SYNTAX');
    this.i++;
    switch (t.v) {
      case 'LET': return this.let();
      case 'PRINT': return this.print();
      case 'GO': this.kw('TO'); return { op: 'GOTO', line: this.lineNumber() };
      case 'GOTO': return { op: 'GOTO', line: this.lineNumber() };
      case 'GOSUB': return { op: 'GOSUB', line: this.lineNumber() };
      case 'RETURN': return { op: 'RETURN' };
      case 'IF': {
        const cond = this.expr();
        if (this.isKw('GOTO')) { this.i++; return { op: 'IF', cond, goto: this.lineNumber() }; }
        this.kw('THEN');
        if (this.peek() && this.peek().k === 'num') return { op: 'IF', cond, goto: this.lineNumber() };
        return { op: 'IF', cond, goto: null };
      }
      case 'FOR': {
        const v = this.next();
        if (!v || v.k !== 'var' || /[$%]$/.test(v.v) || this.isOp('(')) fail('SYNTAX');
        this.op('=');
        const from = this.expr();
        this.kw('TO');
        const to = this.expr();
        let step = { t: 'num', v: 1 };
        if (this.isKw('STEP')) { this.i++; step = this.expr(); }
        return { op: 'FOR', name: varName(v.v), from, to, step };
      }
      case 'NEXT': {
        const names = [];
        if (!this.endOfStatement()) {
          for (;;) {
            const v = this.next();
            if (!v || v.k !== 'var') fail('SYNTAX');
            names.push(varName(v.v));
            if (!this.isOp(',')) break;
            this.i++;
          }
        }
        return { op: 'NEXT', names };
      }
      case 'ON': {
        const e = this.expr();
        const kind = this.next();
        if (!kind || kind.k !== 'kw' || (kind.v !== 'GOTO' && kind.v !== 'GOSUB')) fail('SYNTAX');
        const lines = [this.lineNumber()];
        while (this.isOp(',')) { this.i++; lines.push(this.lineNumber()); }
        return { op: 'ON', e, kind: kind.v, lines };
      }
      case 'INPUT': {
        let prompt = '';
        if (this.peek() && this.peek().k === 'str') { prompt = this.next().v; this.op(';'); }
        return { op: 'INPUT', prompt, targets: this.targets() };
      }
      case 'GET': return { op: 'GET', targets: this.targets() };
      case 'DIM': {
        const arrays = [];
        for (;;) {
          const ref = this.target();
          if (ref.t !== 'arr') fail('SYNTAX');
          arrays.push(ref);
          if (!this.isOp(',')) break;
          this.i++;
        }
        return { op: 'DIM', arrays };
      }
      case 'DATA': return { op: 'DATA', items: splitData(this.next().v) };
      case 'READ': return { op: 'READ', targets: this.targets() };
      case 'RESTORE': return { op: 'RESTORE' };
      case 'DEF': {
        this.kw('FN');
        const name = this.next();
        if (!name || name.k !== 'var' || /[$%]$/.test(name.v)) fail('SYNTAX');
        this.op('(');
        const param = this.next();
        if (!param || param.k !== 'var' || /[$%]$/.test(param.v)) fail('SYNTAX');
        this.op(')');
        this.op('=');
        return { op: 'DEF', name: varName(name.v), param: varName(param.v), body: this.expr() };
      }
      case 'REM': this.i = this.t.length; return { op: 'REM' };
      case 'END': return { op: 'END' };
      case 'STOP': return { op: 'STOP' };
      case 'CONT': return { op: 'CONT' };
      case 'NEW': return { op: 'NEW' };
      case 'CLR': return { op: 'CLR' };
      case 'RUN': return { op: 'RUN', line: this.endOfStatement() ? null : this.lineNumber() };
      case 'LIST': {
        let from = 0, to = MAX_LINE;
        if (!this.endOfStatement()) {
          if (this.isOp('-')) { this.i++; to = this.lineNumber(); }
          else {
            from = this.lineNumber();
            to = from;
            if (this.isOp('-')) { this.i++; to = this.endOfStatement() ? MAX_LINE : this.lineNumber(); }
          }
        }
        return { op: 'LIST', from, to };
      }
      case 'POKE': { const a = this.expr(); this.op(','); return { op: 'POKE', a, v: this.expr() }; }
      case 'WAIT': {
        const args = [this.expr()];
        while (this.isOp(',')) { this.i++; args.push(this.expr()); }
        return { op: 'WAIT', args };
      }
      case 'SYS': return { op: 'SYS', a: this.expr() };
      case 'LOAD': case 'SAVE': case 'VERIFY': case 'OPEN': case 'CLOSE': case 'CMD':
        while (!this.endOfStatement()) this.i++;
        return { op: 'DEVICE' };
      default: fail('SYNTAX');
    }
  }
  let() {
    const target = this.target();
    this.op('=');
    return { op: 'LET', target, e: this.expr() };
  }
  // PRINT: expresiones, ; (nada), , (columna siguiente de 10), TAB( y SPC(.
  print() {
    const items = [];
    while (!this.endOfStatement()) {
      if (this.isOp(';')) { this.i++; items.push({ sep: ';' }); continue; }
      if (this.isOp(',')) { this.i++; items.push({ sep: ',' }); continue; }
      if (this.isKw('TAB(') || this.isKw('SPC(')) {
        const kind = this.next().v;
        const e = this.expr();
        this.op(')');
        items.push({ [kind === 'TAB(' ? 'tab' : 'spc']: e });
        continue;
      }
      items.push({ e: this.expr() });
    }
    return { op: 'PRINT', items };
  }
}

// Los valores de un DATA: separados por comas (salvo entre comillas).
function splitData(raw) {
  const items = [];
  let cur = '', quoted = false, wasQuoted = false;
  for (const c of raw) {
    if (c === '"') { quoted = !quoted; wasQuoted = true; continue; }
    if (c === ',' && !quoted) { items.push(wasQuoted ? cur : cur.trim()); cur = ''; wasQuoted = false; continue; }
    cur += c;
  }
  items.push(wasQuoted ? cur : cur.trim());
  return items;
}

export function compile(tokens) {
  const p = new Parser(tokens);
  return p.statements();
}

// ---------------- números como los escribe el C64 ----------------
export function formatNumber(n) {
  if (!Number.isFinite(n)) fail('OVERFLOW');
  if (n === 0) return ' 0';
  const sign = n < 0 ? '-' : ' ', a = Math.abs(n);
  let s;
  if (a >= 1e9 || a < 0.01) {
    const [m, e] = a.toExponential(8).split('e');
    const ex = Number(e);
    s = m.replace(/\.?0+$/, '') + 'E' + (ex < 0 ? '-' : '+') + String(Math.abs(ex)).padStart(2, '0');
  } else {
    s = String(Number(a.toPrecision(9)));
    if (s.startsWith('0.')) s = s.slice(1);
  }
  return sign + s;
}

// El número que hay al principio de un texto (VAL y la lectura de números).
function leadingNumber(s) {
  const m = /^\s*([+-]?)\s*(\d+\.?\d*|\.\d+)?(E[+-]?\d+)?/i.exec(s);
  if (!m || !m[2]) return 0;
  const v = Number((m[1] || '') + m[2] + (m[3] || ''));
  return Number.isFinite(v) ? v : 0;
}
const isNumberText = s => /^\s*[+-]?(\d+\.?\d*|\.\d+)(E[+-]?\d+)?\s*$/i.test(s) || /^\s*$/.test(s);

// ---------------- el intérprete ----------------
// io: write(texto) escribe en la pantalla (con los códigos de control del C64), peek(dir) / poke(dir, valor) para las
// direcciones especiales (devuelven undefined / false si no son), reset() (SYS 64738), ticks() (60 por segundo) y
// rand() (0-1).
export class Basic {
  constructor(io = {}) {
    this.io = {
      write: () => {}, peek: () => undefined, poke: () => false, reset: () => {}, ticks: () => Math.floor(Date.now() * 0.06),
      rand: Math.random, ...io,
    };
    this.program = new Map();    // número -> { text, stmts | error }
    this.order = [];
    this.index = new Map();      // número -> posición en order
    this.mem = new Uint8Array(65536);
    this.state = 'idle';         // idle | run | input
    this.col = 0;
    this.keys = [];
    this.cont = null;
    this.seed = Math.floor(this.io.rand() * 0x7FFFFFFF) || 1;
    this.tiOffset = 0;
    this.clr();
  }

  // ---- lo que se escribe en la terminal ----
  // 'program' (un renglón del programa), 'direct' (BASIC para ejecutar ya) o null (no es BASIC).
  classify(line) {
    const s = String(line).trim().toUpperCase();
    if (!s) return null;
    if (/^\d/.test(s)) return 'program';
    const toks = tokenize(s);
    const first = toks[0];
    const statement = first.k === 'kw' && STATEMENTS.has(first.v);
    const assign = first.k === 'var' && toks[1] && toks[1].k === 'op' && (toks[1].v === '=' || toks[1].v === '(');
    if (!statement && !assign) return null;
    try { compile(toks); return 'direct'; } catch { /* mal escrito */ }
    // Mal escrito pero claramente BASIC (la palabra clave sola o seguida de algo que no es una letra): error de BASIC.
    // Si sigue una letra ("LISTAME LAS SALAS", "CONTAME UN CHISTE"), es castellano: no es BASIC.
    if (statement && !/^[A-Z]/.test(s.slice(first.e))) return 'direct';
    return null;
  }

  // Un renglón escrito: lo guarda en el programa (con número) o lo ejecuta. Devuelve el estado.
  enter(line) {
    const s = String(line).trim().toUpperCase();
    const m = /^(\d+)\s?(.*)$/.exec(s);
    if (m) {
      const n = Number(m[1]);
      if (n > MAX_LINE) { this.report(new BasicError('SYNTAX'), null); return this.state; }
      const text = m[2].replace(/^\s+/, '');
      if (!text) this.program.delete(n);
      else {
        let entry;
        try { entry = { text, stmts: compile(tokenize(text)) }; } catch (e) { entry = { text, error: e.basic || 'SYNTAX' }; }
        this.program.set(n, entry);
      }
      this.reindex();
      this.cont = null;
      return this.state;
    }
    let stmts;
    try { stmts = compile(tokenize(s)); } catch (e) { this.report(e, null); return this.state; }
    this.direct = stmts;
    this.pos = { line: -1, stmt: 0 };
    this.state = 'run';
    return this.state;
  }

  // Ejecuta hasta `budget` instrucciones. Devuelve el estado: run (sigue), input (espera un INPUT) o idle (terminó).
  step(budget = 200) {
    while (budget-- > 0 && this.state === 'run') {
      const here = this.pos.line;
      let stmts;
      if (here < 0) stmts = this.direct;
      else {
        const entry = this.program.get(this.order[here]);
        if (entry.error) { this.report(new BasicError(entry.error), this.order[here]); break; }
        stmts = entry.stmts;
      }
      if (this.pos.stmt >= stmts.length) {
        if (here < 0 || here + 1 >= this.order.length) { this.finish(); break; }
        this.pos = { line: here + 1, stmt: 0 };
        continue;
      }
      const st = stmts[this.pos.stmt++];
      try {
        this.exec(st);
      } catch (e) {
        if (!(e instanceof BasicError)) throw e;
        this.report(e, here < 0 ? null : this.order[here]);
      }
    }
    return this.state;
  }

  // RUN/STOP (Ctrl+C en la terminal): corta el programa como el C64.
  brk() {
    if (this.state === 'idle') return;
    const here = this.pos.line;
    this.cont = here >= 0 ? { ...this.pos } : null;
    this.state = 'idle';
    this.newline();
    this.out(here >= 0 ? `BREAK IN ${this.order[here]}\n` : 'BREAK\n');
    this.out('READY.\n');
  }

  // Se cerró la terminal: deja de correr sin decir nada (CONT puede seguir).
  halt() {
    if (this.state !== 'idle' && this.pos.line >= 0) this.cont = { ...this.pos };
    this.state = 'idle';
  }

  pushKey(ch) { if (this.keys.length < 32) this.keys.push(ch); }

  // La respuesta a un INPUT (lo escrito, sin el Enter).
  input(text) {
    if (this.state !== 'input') return this.state;
    const p = this.pending, values = splitData(String(text).toUpperCase());
    let k = 0;
    for (; p.at < p.targets.length && k < values.length; p.at++, k++) {
      const target = p.targets[p.at];
      if (!this.isString(target) && !isNumberText(values[k])) {
        this.out('?REDO FROM START\n');
        p.at = 0;
        this.out(p.prompt + '? ');
        return this.state;
      }
      this.assign(target, this.isString(target) ? values[k] : leadingNumber(values[k]));
    }
    if (p.at < p.targets.length) { this.out('?? '); return this.state; }
    if (k < values.length && values.slice(k).some(v => v !== '')) this.out('?EXTRA IGNORED\n');
    this.pending = null;
    this.state = 'run';
    return this.state;
  }

  // ---- por dentro ----
  reindex() {
    this.order = [...this.program.keys()].sort((a, b) => a - b);
    this.index = new Map(this.order.map((n, i) => [n, i]));
  }
  clr() {
    this.vars = new Map();
    this.arrays = new Map();
    this.fns = new Map();
    this.forStack = [];
    this.gosubs = [];
    this.data = null;
    this.dataAt = 0;
  }
  goto(n) {
    const i = this.index.get(n);
    if (i === undefined) fail("UNDEF'D STATEMENT");
    this.pos = { line: i, stmt: 0 };
  }
  finish() {
    this.state = 'idle';
    this.newline();
    this.out('READY.\n');
  }
  report(e, line) {
    this.state = 'idle';
    this.pending = null;
    this.newline();
    this.out(`?${e.basic || 'SYNTAX'}  ERROR${line !== null && line !== undefined ? ' IN ' + line : ''}\n`);
    this.out('READY.\n');
  }
  newline() { if (this.col !== 0) this.out('\n'); }
  // Escribe y lleva la cuenta de la columna (para la coma, TAB( y POS).
  out(text) {
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      if (ch === '\n' || c === 13 || c === 147 || c === 19) this.col = 0;
      else if (c >= 32 && c < 128) this.col = (this.col + 1) % COLS;
      else if (c >= 160) this.col = (this.col + 1) % COLS;
    }
    this.io.write(text);
  }
  direct0() { if (this.pos.line < 0) fail('ILLEGAL DIRECT'); }

  isString(ref) { return ref.name.endsWith('$'); }
  get(ref) {
    if (ref.t === 'var') {
      if (ref.name === 'TI') return Math.floor(this.io.ticks()) - this.tiOffset;
      if (ref.name === 'TI$') {
        const s = Math.floor((Math.floor(this.io.ticks()) - this.tiOffset) / 60);
        return [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join('');
      }
      if (ref.name === 'ST') return 0;
      const v = this.vars.get(ref.name);
      return v === undefined ? (this.isString(ref) ? '' : 0) : v;
    }
    const a = this.array(ref.name, ref.idx.length);
    return a.data[this.offset(a, ref.idx)];
  }
  assign(ref, value) {
    const str = this.isString(ref);
    if (str !== (typeof value === 'string')) fail('TYPE MISMATCH');
    if (str && value.length > 255) fail('STRING TOO LONG');
    let v = value;
    if (ref.name.endsWith('%')) {
      v = Math.trunc(value);
      if (v < -32768 || v > 32767) fail('ILLEGAL QUANTITY');
    }
    if (ref.t === 'var') {
      if (ref.name === 'TI$') {
        if (!/^\d{6}$/.test(v)) fail('ILLEGAL QUANTITY');
        const secs = Number(v.slice(0, 2)) * 3600 + Number(v.slice(2, 4)) * 60 + Number(v.slice(4, 6));
        this.tiOffset = Math.floor(this.io.ticks()) - secs * 60;
        return;
      }
      this.vars.set(ref.name, v);
      return;
    }
    const a = this.array(ref.name, ref.idx.length);
    a.data[this.offset(a, ref.idx)] = v;
  }
  array(name, n, dims = null) {
    let a = this.arrays.get(name);
    if (!a) {
      const d = dims || Array(n).fill(10);
      const size = d.reduce((s, x) => s * (x + 1), 1);
      if (size > 65535) fail('OUT OF MEMORY');
      a = { dims: d, data: Array(size).fill(name.endsWith('$') ? '' : 0) };
      this.arrays.set(name, a);
    } else if (dims) fail("REDIM'D ARRAY");
    if (a.dims.length !== n) fail('BAD SUBSCRIPT');
    return a;
  }
  offset(a, idx) {
    let off = 0;
    idx.forEach((e, k) => {
      const i = Math.trunc(this.num(e));
      if (i < 0 || i > a.dims[k]) fail('BAD SUBSCRIPT');
      off = off * (a.dims[k] + 1) + i;
    });
    return off;
  }

  num(e) { const v = this.eval(e); if (typeof v !== 'number') fail('TYPE MISMATCH'); return v; }
  str(e) { const v = this.eval(e); if (typeof v !== 'string') fail('TYPE MISMATCH'); return v; }
  int16(v) {
    const i = Math.floor(v);
    if (i < -32768 || i > 32767) fail('ILLEGAL QUANTITY');
    return i;
  }
  byte(v) { const i = Math.trunc(v); if (i < 0 || i > 255) fail('ILLEGAL QUANTITY'); return i; }
  rnd(x) {
    if (x < 0) this.seed = (Math.floor(Math.abs(x) * 1e6) & 0x7FFFFFFF) || 1;
    if (x !== 0 || !this.lastRnd) {
      let s = this.seed;
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      this.seed = s || 1;
      this.lastRnd = (this.seed % 1e9) / 1e9;
    }
    return this.lastRnd;
  }

  eval(e) {
    switch (e.t) {
      case 'num': case 'str': return e.v;
      case 'var': case 'arr': return this.get(e);
      case 'neg': return -this.num(e.e);
      case 'not': return ~this.int16(this.num(e.e));
      case 'ufn': {
        const f = this.fns.get(e.name);
        if (!f) fail("UNDEF'D FUNCTION");
        const arg = this.num(e.arg), had = this.vars.has(f.param), old = this.vars.get(f.param);
        this.vars.set(f.param, arg);
        try { return this.num(f.body); } finally { if (had) this.vars.set(f.param, old); else this.vars.delete(f.param); }
      }
      case 'fn': return this.call(e.name, e.args);
      case 'bin': {
        const op = e.op;
        if (op === 'AND' || op === 'OR') {
          const a = this.int16(this.num(e.a)), b = this.int16(this.num(e.b));
          return op === 'AND' ? a & b : a | b;
        }
        const a = this.eval(e.a), b = this.eval(e.b);
        if (typeof a !== typeof b) fail('TYPE MISMATCH');
        switch (op) {
          case '+': {
            if (typeof a === 'string') { const s = a + b; if (s.length > 255) fail('STRING TOO LONG'); return s; }
            return this.checked(a + b);
          }
          case '-': if (typeof a === 'string') fail('TYPE MISMATCH'); return this.checked(a - b);
          case '*': if (typeof a === 'string') fail('TYPE MISMATCH'); return this.checked(a * b);
          case '/': if (typeof a === 'string') fail('TYPE MISMATCH'); if (b === 0) fail('DIVISION BY ZERO'); return this.checked(a / b);
          case '^': {
            if (typeof a === 'string') fail('TYPE MISMATCH');
            if (a < 0 && !Number.isInteger(b)) fail('ILLEGAL QUANTITY');
            if (a === 0 && b < 0) fail('DIVISION BY ZERO');
            return this.checked(Math.pow(a, b));
          }
          case '=': return a === b ? -1 : 0;
          case '<>': return a !== b ? -1 : 0;
          case '<': return a < b ? -1 : 0;
          case '>': return a > b ? -1 : 0;
          case '<=': return a <= b ? -1 : 0;
          case '>=': return a >= b ? -1 : 0;
          default: fail('SYNTAX');
        }
      }
      default: fail('SYNTAX');
    }
  }
  checked(v) { if (!Number.isFinite(v) || Math.abs(v) > 1.7e38) fail('OVERFLOW'); return v; }

  call(name, args) {
    const need = n => { if (args.length !== n) fail('SYNTAX'); };
    const n = i => this.num(args[i]), s = i => this.str(args[i]);
    switch (name) {
      case 'SGN': need(1); return Math.sign(n(0));
      case 'INT': need(1); return Math.floor(n(0));
      case 'ABS': need(1); return Math.abs(n(0));
      case 'SQR': { need(1); const x = n(0); if (x < 0) fail('ILLEGAL QUANTITY'); return Math.sqrt(x); }
      case 'RND': need(1); return this.rnd(n(0));
      case 'LOG': { need(1); const x = n(0); if (x <= 0) fail('ILLEGAL QUANTITY'); return Math.log(x); }
      case 'EXP': need(1); return this.checked(Math.exp(n(0)));
      case 'COS': need(1); return Math.cos(n(0));
      case 'SIN': need(1); return Math.sin(n(0));
      case 'TAN': need(1); return Math.tan(n(0));
      case 'ATN': need(1); return Math.atan(n(0));
      case 'FRE': {
        need(1);
        let used = 0;
        for (const [, l] of this.program) used += l.text.length + 5;
        used += 7 * this.vars.size;
        const free = FREE - used;
        return free > 32767 ? free - 65536 : free;     // como el C64: más de 32767 sale negativo
      }
      case 'POS': need(1); return this.col;
      case 'USR': fail('ILLEGAL QUANTITY'); break;
      case 'PEEK': {
        need(1);
        const a = Math.trunc(n(0));
        if (a < 0 || a > 65535) fail('ILLEGAL QUANTITY');
        const v = this.io.peek(a);
        return v === undefined ? this.mem[a] : v;
      }
      case 'LEN': need(1); return s(0).length;
      case 'STR$': need(1); return formatNumber(n(0));
      case 'VAL': need(1); return leadingNumber(s(0));
      case 'ASC': { need(1); const x = s(0); if (!x) fail('ILLEGAL QUANTITY'); return x.charCodeAt(0) & 0xFF; }
      case 'CHR$': need(1); return String.fromCharCode(this.byte(n(0)));
      case 'LEFT$': need(2); return s(0).slice(0, this.byte(n(1)));
      case 'RIGHT$': { need(2); const x = s(0), k = this.byte(n(1)); return k ? x.slice(-k) : ''; }
      case 'MID$': {
        if (args.length !== 2 && args.length !== 3) fail('SYNTAX');
        const x = s(0), from = this.byte(n(1));
        if (from < 1) fail('ILLEGAL QUANTITY');
        return args.length === 3 ? x.substr(from - 1, this.byte(n(2))) : x.slice(from - 1);
      }
      default: fail('SYNTAX');
    }
    return 0;
  }

  collectData() {
    this.data = [];
    for (const n of this.order) {
      const l = this.program.get(n);
      if (l.stmts) for (const st of l.stmts) if (st.op === 'DATA') this.data.push(...st.items);
    }
    this.dataAt = 0;
  }

  exec(st) {
    switch (st.op) {
      case 'LET': this.assign(st.target, this.eval(st.e)); return;
      case 'PRINT': this.print(st.items); return;
      case 'GOTO': this.goto(st.line); return;
      case 'GOSUB': {
        const back = { ...this.pos };
        this.goto(st.line);
        this.gosubs.push(back);
        if (this.gosubs.length > 24) fail('OUT OF MEMORY');
        return;
      }
      case 'RETURN': {
        if (!this.gosubs.length) fail('RETURN WITHOUT GOSUB');
        this.pos = this.gosubs.pop();
        return;
      }
      case 'IF': {
        const c = this.eval(st.cond);
        const yes = typeof c === 'string' ? c !== '' : c !== 0;
        if (yes) { if (st.goto !== null) this.goto(st.goto); return; }
        this.skipLine();
        return;
      }
      case 'FOR': {
        const ref = { t: 'var', name: st.name };
        this.assign(ref, this.num(st.from));
        const to = this.num(st.to), step = this.num(st.step);
        const k = this.forStack.findIndex(f => f.name === st.name);
        if (k >= 0) this.forStack.length = k;
        this.forStack.push({ name: st.name, to, step, pos: { ...this.pos } });
        if (this.forStack.length > 10) fail('OUT OF MEMORY');
        return;
      }
      case 'NEXT': {
        const names = st.names.length ? st.names : [null];
        for (const name of names) {
          let k = this.forStack.length - 1;
          if (name !== null) while (k >= 0 && this.forStack[k].name !== name) k--;
          if (k < 0) fail('NEXT WITHOUT FOR');
          this.forStack.length = k + 1;
          const f = this.forStack[k], ref = { t: 'var', name: f.name };
          const v = this.num(ref) + f.step;
          this.assign(ref, v);
          if (f.step >= 0 ? v <= f.to : v >= f.to) { this.pos = { ...f.pos }; return; }
          this.forStack.length = k;
        }
        return;
      }
      case 'ON': {
        const k = Math.floor(this.num(st.e));
        if (k < 0 || k > 255) fail('ILLEGAL QUANTITY');
        if (k >= 1 && k <= st.lines.length) this.exec({ op: st.kind, line: st.lines[k - 1] });
        return;
      }
      case 'INPUT': {
        this.direct0();
        this.out(st.prompt + '? ');
        this.pending = { targets: st.targets, at: 0, prompt: st.prompt };
        this.state = 'input';
        return;
      }
      case 'GET': {
        this.direct0();
        for (const t of st.targets) {
          const ch = this.keys.shift() || '';
          this.assign(t, this.isString(t) ? ch : (/^\d$/.test(ch) ? Number(ch) : 0));
        }
        return;
      }
      case 'DIM':
        for (const a of st.arrays) this.array(a.name, a.idx.length, a.idx.map(e => Math.trunc(this.num(e))));
        return;
      case 'DATA': case 'REM': return;
      case 'READ': {
        if (!this.data) this.collectData();
        for (const t of st.targets) {
          if (this.dataAt >= this.data.length) fail('OUT OF DATA');
          const raw = this.data[this.dataAt++];
          if (this.isString(t)) this.assign(t, raw);
          else { if (!isNumberText(raw)) fail('SYNTAX'); this.assign(t, leadingNumber(raw)); }
        }
        return;
      }
      case 'RESTORE': this.collectData(); return;
      case 'DEF': this.direct0(); this.fns.set(st.name, { param: st.param, body: st.body }); return;
      case 'END': this.cont = this.pos.line >= 0 ? { ...this.pos } : null; this.finish(); return;
      case 'STOP': {
        const here = this.pos.line;
        this.cont = here >= 0 ? { ...this.pos } : null;
        this.state = 'idle';
        this.newline();
        this.out(here >= 0 ? `BREAK IN ${this.order[here]}\n` : 'BREAK\n');
        this.out('READY.\n');
        return;
      }
      case 'CONT': {
        if (!this.cont || this.cont.line >= this.order.length) fail("CAN'T CONTINUE");
        this.pos = { ...this.cont };
        this.cont = null;
        return;
      }
      case 'NEW': {
        const inProgram = this.pos.line >= 0;
        this.program.clear(); this.reindex(); this.clr(); this.cont = null;
        if (inProgram) this.finish();          // dentro de un programa, NEW lo borra y termina
        return;
      }
      case 'CLR': this.clr(); return;
      case 'RUN': {
        this.clr();
        this.cont = null;
        this.keys = [];
        if (!this.order.length) { this.finish(); return; }
        if (st.line !== null) this.goto(st.line);
        else this.pos = { line: 0, stmt: 0 };
        return;
      }
      case 'LIST': {
        for (const n of this.order) if (n >= st.from && n <= st.to) this.out(`${n} ${this.program.get(n).text}\n`);
        return;
      }
      case 'POKE': {
        const a = Math.trunc(this.num(st.a)), v = this.byte(this.num(st.v));
        if (a < 0 || a > 65535) fail('ILLEGAL QUANTITY');
        if (!this.io.poke(a, v)) this.mem[a] = v;
        return;
      }
      case 'WAIT': for (const a of st.args) this.num(a); return;
      case 'SYS': {
        const a = Math.trunc(this.num(st.a));
        if (a === 64738 || a === 64760) {        // reinicio: programa y variables borrados, pantalla limpia
          this.program.clear(); this.reindex(); this.clr(); this.cont = null;
          this.io.reset();
          this.col = 0;
          this.state = 'idle';
          this.out('READY.\n');
          return;
        }
        fail('ILLEGAL QUANTITY');
        return;
      }
      case 'DEVICE': fail('DEVICE NOT PRESENT'); return;
      default: fail('SYNTAX');
    }
  }

  // Lo que sigue en el renglón no se hace (IF falso): al renglón siguiente.
  skipLine() {
    if (this.pos.line < 0) { this.pos.stmt = this.direct.length; return; }
    const stmts = this.program.get(this.order[this.pos.line]).stmts;
    this.pos.stmt = stmts.length;
  }

  print(items) {
    let newline = true;
    for (const it of items) {
      newline = true;
      if (it.sep === ';') { newline = false; continue; }
      if (it.sep === ',') {
        newline = false;
        const next = (Math.floor(this.col / 10) + 1) * 10;
        if (next >= COLS) this.out('\n'); else this.out(' '.repeat(next - this.col));
        continue;
      }
      if (it.tab) { const c = this.byte(this.num(it.tab)) % COLS; if (c > this.col) this.out(' '.repeat(c - this.col)); newline = false; continue; }
      if (it.spc) { this.out(' '.repeat(this.byte(this.num(it.spc)))); newline = false; continue; }
      const v = this.eval(it.e);
      this.out(typeof v === 'number' ? formatNumber(v) + ' ' : v);
      newline = true;
    }
    if (newline) this.out('\n');
  }
}
