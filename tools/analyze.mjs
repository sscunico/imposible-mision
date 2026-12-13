// Analizador estático guiado por cobertura dinámica.
// Entradas: imagen de RAM en el punto de entrada + cobertura fusionada de corridas del emulador.
// Salidas: clasificación byte a byte (código/datos/gráficos/...), regiones, referencias y listado anotado.
//
// Clases por byte:
//   CODE_DYN   instrucción ejecutada en alguna corrida (opcode u operando)
//   CODE_STAT  alcanzada sólo por descenso recursivo (no ejecutada todavía)
//   VIC        leído por el VIC-II (gráficos / matriz de color)
//   DATA_R     leído por la CPU como dato
//   DATA_W     sólo escrito por la CPU (variables, búferes)
//   DATA_RW    leído y escrito
//   REF        sin acceso dinámico, pero referenciado por una instrucción con direccionamiento absoluto
//   UNKNOWN    sin evidencia
//
// Uso: node tools/analyze.mjs <ram.bin> <coverage1.json> [coverage2.json ...]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { OPCODES } from '../src/debug/disasm6502.js';
import { disasmAt } from '../src/debug/disasm6502.js';
import { loadMerged } from './lib/coverage-io.mjs';

export function analyze(ram, cov, outDir = null) {
const rd = a => ram[a & 0xFFFF];
const h4 = v => '$' + v.toString(16).toUpperCase().padStart(4, '0');
const h2 = v => '$' + v.toString(16).toUpperCase().padStart(2, '0');

const ENTRY_SEEDS = [
  { addr: 0x244C, why: 'punto de entrada del juego (PC restaurado)' },
  { addr: rd(0xFFFE) | (rd(0xFFFF) << 8), why: 'vector IRQ $FFFE' },
  { addr: rd(0xFFFA) | (rd(0xFFFB) << 8), why: 'vector NMI $FFFA' },
  { addr: rd(0xFFFC) | (rd(0xFFFD) << 8), why: 'vector RESET en RAM $FFFC (no lo usa el hardware con ROM)' },
];

// ---------- descenso recursivo ----------
const isCode = new Uint8Array(65536);      // 1 = opcode, 2 = operando
const insnAt = new Map();                  // dirección de opcode -> instrucción decodificada
const reachedBy = new Map();               // dirección -> motivo
const conflicts = [];
const xrefs = new Map();                   // destino -> [{from, kind}]
const dataRefs = new Map();                // dirección de datos -> [{from, mode, mnem}]
const subs = new Set();                    // destinos de JSR
const overlapped = new Set();              // entradas alternativas dentro del operando de un BIT
const bitSkips = [];
const addRef = (map, k, v) => { let a = map.get(k); if (!a) map.set(k, a = []); a.push(v); };

const DYN = cov.exec;
const vicByte = a => cov.vic[a] !== 0;

function looksLikeData(a) {
  // datos verificados: el VIC lo lee, o la CPU lo lee como dato y nunca se ejecutó
  return vicByte(a) || (cov.rd[a] && !DYN[a] && !cov.operand[a]);
}

function trace(start, why) {
  const work = [start];
  if (!reachedBy.has(start)) reachedBy.set(start, why);
  while (work.length) {
    let pc = work.pop();
    for (;;) {
      if (isCode[pc] === 1) break;
      if (isCode[pc] === 2) {
        // Truco BIT: "BIT abs/zp" ($2C/$24) usado para saltear la instrucción que empieza en su operando.
        const host = insnAt.get((pc - 1) & 0xFFFF);
        if (host && (host.op === 0x2C || host.op === 0x24) && !overlapped.has(pc)) {
          overlapped.add(pc);
          const ins2 = disasmAt(rd, pc);
          insnAt.set(pc, ins2);
          bitSkips.push({ bit: (pc - 1) & 0xFFFF, entry: pc, text: ins2.text });
          if (ins2.mode === 'rel' || ins2.mnem === 'JSR' || ins2.mnem === 'JMP') {
            if (ins2.target !== null && ins2.mode !== 'ind') work.push(ins2.target);
            if (ins2.mnem === 'JMP') break;
          }
          if (ins2.len === 2 || ins2.len === 3) { pc = (pc + ins2.len) & 0xFFFF; continue; }
        }
        if (!overlapped.has(pc)) conflicts.push({ at: pc, kind: 'salto al medio de una instrucción', from: why });
        break;
      }
      const ins = disasmAt(rd, pc);
      if (ins.illegal && !DYN[pc]) { conflicts.push({ at: pc, kind: `opcode no documentado ${ins.mnem} sin ejecución dinámica`, from: why }); break; }
      let bad = false;
      for (let i = 0; i < ins.len; i++) {
        const a = (pc + i) & 0xFFFF;
        if (isCode[a]) { bad = true; conflicts.push({ at: a, kind: 'solapamiento de instrucciones', from: h4(pc) }); break; }
        if (!DYN[pc] && looksLikeData(a)) { bad = true; conflicts.push({ at: a, kind: 'ruta estática entra en bytes que son datos', from: h4(pc) }); break; }
      }
      if (bad) break;
      isCode[pc] = 1;
      for (let i = 1; i < ins.len; i++) isCode[(pc + i) & 0xFFFF] = 2;
      insnAt.set(pc, ins);
      const m = ins.mnem;
      if (ins.mode === 'rel') { addRef(xrefs, ins.target, { from: pc, kind: 'branch' }); work.push(ins.target); }
      if (m === 'JSR') { addRef(xrefs, ins.target, { from: pc, kind: 'call' }); subs.add(ins.target); work.push(ins.target); }
      if (m === 'JMP' && ins.mode === 'abs') { addRef(xrefs, ins.target, { from: pc, kind: 'jump' }); work.push(ins.target); }
      if (m === 'JMP' && ins.mode === 'ind') {
        addRef(dataRefs, ins.target, { from: pc, mode: 'ind', mnem: m });
        for (const t of cov.indirect.get(pc) || []) { addRef(xrefs, t, { from: pc, kind: 'jump-ind' }); work.push(t); }
      }
      if (ins.mode !== 'rel' && ins.target !== null && !(m === 'JSR' || (m === 'JMP' && ins.mode === 'abs'))) {
        addRef(dataRefs, ins.target, { from: pc, mode: ins.mode, mnem: m });
      }
      if (m === 'RTS' || m === 'RTI' || m === 'JMP' || m === 'BRK' || m === 'JAM') break;
      pc = (pc + ins.len) & 0xFFFF;
    }
  }
}

// Tabla de manejadores de comandos del motor de sonido: $5600 (lo) / $5700 (hi), comandos $00-$0F
// (despacho JMP ($0040) en $1F73; las entradas $10+ apuntan al manejador por defecto $1F7A).
for (let i = 0; i < 16; i++) {
  ENTRY_SEEDS.push({ addr: rd(0x5600 + i) | (rd(0x5700 + i) << 8), why: `tabla de comandos de sonido, comando $${i.toString(16).toUpperCase()}` });
}
for (const s of ENTRY_SEEDS) trace(s.addr, s.why);
// todas las instrucciones ejecutadas dinámicamente son semillas válidas
for (let a = 0; a < 65536; a++) if (DYN[a]) trace(a, 'ejecutada en emulación');
for (const [t] of cov.calls) trace(t, 'destino de JSR observado');

// ---------- punteros construidos con inmediatos: LDx #lo / STx zp / LDx #hi / STx zp+1 ----------
const immPointers = new Map();   // dirección -> [{from, zp}]
{
  const seq = [...insnAt.keys()].sort((a, b) => a - b);
  const lastImm = new Map();     // zp -> {lo, from}  (último byte bajo almacenado)
  const regVal = { A: null, X: null, Y: null };
  for (const pc of seq) {
    const ins = insnAt.get(pc);
    const m = ins.mnem;
    if (m === 'LDA' && ins.mode === 'imm') regVal.A = ins.bytes[1];
    else if (m === 'LDX' && ins.mode === 'imm') regVal.X = ins.bytes[1];
    else if (m === 'LDY' && ins.mode === 'imm') regVal.Y = ins.bytes[1];
    else if ((m === 'STA' || m === 'STX' || m === 'STY') && ins.mode === 'zp') {
      const v = regVal[m[2]];
      const zp = ins.bytes[1];
      if (v !== null) {
        const prev = lastImm.get(zp - 1);
        if (prev && pc - prev.from < 16) {
          const addr = prev.lo | (v << 8);
          addRef(immPointers, addr, { from: prev.from, zp: zp - 1 });
        }
        lastImm.set(zp, { lo: v, from: pc });
      }
    } else if (ins.mode === 'rel' || m === 'JSR' || m === 'JMP' || m === 'RTS' || m === 'RTI') {
      regVal.A = regVal.X = regVal.Y = null;
    } else if (/^(TAX|TAY|TXA|TYA|PLA|INX|INY|DEX|DEY|ADC|SBC|AND|ORA|EOR|ASL|LSR|ROL|ROR|LDA|LDX|LDY)$/.test(m)) {
      if (/A$|^(ADC|SBC|AND|ORA|EOR|PLA|TXA|TYA)$/.test(m) || (m === 'LDA')) regVal.A = null;
      if (/X$/.test(m) || m === 'LDX') regVal.X = null;
      if (/Y$/.test(m) || m === 'LDY') regVal.Y = null;
    }
  }
}

// ---------- clasificación ----------
const CLS = ['UNKNOWN', 'CODE_DYN', 'CODE_STAT', 'VIC', 'DATA_R', 'DATA_W', 'DATA_RW', 'REF'];
const cls = new Uint8Array(65536);
for (let a = 0; a < 65536; a++) {
  let c = 0;
  if (isCode[a]) {
    const op = isCode[a] === 1 ? a : (() => { let p = a; while (isCode[p] === 2) p = (p - 1) & 0xFFFF; return p; })();
    c = DYN[op] ? 1 : 2;
  } else if (vicByte(a)) c = 3;
  else if (cov.rd[a] && cov.wr[a]) c = 6;
  else if (cov.rd[a]) c = 4;
  else if (cov.wr[a]) c = 5;
  else if (dataRefs.has(a) || immPointers.has(a)) c = 7;
  cls[a] = c;
}

// regiones contiguas de igual clase
const regions = [];
for (let a = 0; a < 65536;) {
  let b = a; while (b < 65536 && cls[b] === cls[a]) b++;
  regions.push({ start: a, end: b - 1, cls: CLS[cls[a]], size: b - a });
  a = b;
}

const counts0 = 0; void counts0;
const out = outDir;
if (out) mkdirSync(out, { recursive: true });
const counts = {};
for (let a = 0; a < 65536; a++) counts[CLS[cls[a]]] = (counts[CLS[cls[a]]] || 0) + 1;
if (out) {
writeFileSync(`${out}/classification.bin`, cls);
writeFileSync(`${out}/regions.json`, JSON.stringify(regions.map(r => ({ ...r, start: h4(r.start), end: h4(r.end) })), null, 1));
writeFileSync(`${out}/conflicts.json`, JSON.stringify(conflicts.map(c => ({ ...c, at: h4(c.at) })), null, 1));
writeFileSync(`${out}/subroutines.json`, JSON.stringify([...subs].sort((a, b) => a - b).map(s => ({
  addr: h4(s), executed: !!DYN[s], callers: (xrefs.get(s) || []).filter(x => x.kind === 'call').map(x => h4(x.from)),
})), null, 1));
const dataRefOut = {};
for (const [a, refs] of [...dataRefs].sort((x, y) => x[0] - y[0])) dataRefOut[h4(a)] = refs.map(r => `${h4(r.from)} ${r.mnem} ${r.mode}`);
writeFileSync(`${out}/data-refs.json`, JSON.stringify(dataRefOut, null, 1));
}
return { ram, cov, cls, CLS, insnAt, xrefs, dataRefs, subs, regions, conflicts, counts, isCode, reachedBy, ENTRY_SEEDS, bitSkips, overlapped, immPointers };
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [ramPath, ...covPaths] = process.argv.slice(2);
  const r = analyze(new Uint8Array(readFileSync(ramPath)), loadMerged(covPaths), 'reverse-engineering/analysis');
  console.log('bytes por clase', r.counts);
  console.log('subrutinas', r.subs.size, 'instrucciones', r.insnAt.size, 'conflictos', r.conflicts.length);
}

