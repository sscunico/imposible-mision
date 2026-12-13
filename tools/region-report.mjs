// Informe de regiones de memoria: agrupa bytes contiguos con la misma clase y la misma "firma"
// de acceso (rutinas que los leen/escriben, o tipo de acceso del VIC) y lista la evidencia.
// Uso: node tools/region-report.mjs <ram.bin> <salida.json> <coverage...>

import { readFileSync, writeFileSync } from 'node:fs';
import { analyze } from './analyze.mjs';
import { loadMerged } from './lib/coverage-io.mjs';

const [ramPath, outPath, ...covPaths] = process.argv.slice(2);
const ram = new Uint8Array(readFileSync(ramPath));
const r = analyze(ram, loadMerged(covPaths));
const { cls, CLS, cov, subs, insnAt, immPointers, dataRefs } = r;
const h4 = v => '$' + v.toString(16).toUpperCase().padStart(4, '0');

// rutina que contiene a un PC: el mayor punto de entrada conocido <= pc (aproximación)
const entries = [...new Set([...subs, ...r.ENTRY_SEEDS.map(s => s.addr), 0x0C00, 0x0CEA])].sort((a, b) => a - b);
function routineOf(pc) {
  let lo = 0, hi = entries.length - 1, best = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (entries[mid] <= pc) { best = entries[mid]; lo = mid + 1; } else hi = mid - 1; }
  return best;
}

const VIC_KIND = { 1: 'c (matriz de color)', 2: 'g (bitmap/gráficos)', 4: 'p (puntero sprite)', 8: 's (sprite)', 16: 'g idle' };
function signature(a) {
  const c = cls[a];
  if (c === 1 || c === 2) return CLS[c];
  if (c === 3) return 'VIC:' + cov.vic[a];
  const rs = cov.readers.get(a), ws = cov.writers.get(a);
  const rr = rs ? [...new Set([...rs].map(routineOf))].sort((x, y) => x - y).join(',') : '';
  const wr = ws ? [...new Set([...ws].map(routineOf))].sort((x, y) => x - y).join(',') : '';
  return `${CLS[c]}|r:${rr}|w:${wr}`;
}

const segs = [];
for (let a = 0; a < 65536;) {
  const sig = signature(a);
  let b = a + 1;
  while (b < 65536 && signature(b) === sig) b++;
  segs.push({ start: a, end: b - 1, sig });
  a = b;
}

// fusiona fragmentos de datos intercalados con UNKNOWN de hasta 3 bytes (tablas parcialmente leídas)
const merged = [];
for (const s of segs) {
  const last = merged[merged.length - 1];
  const isData = x => /^DATA_R/.test(x.sig);
  if (last && isData(s) && last.sig === s.sig && s.start - last.end <= 4) { last.end = s.end; continue; }
  if (last && s.sig.startsWith('UNKNOWN') && s.end - s.start < 3 && isData(last)) { last.end = s.end; last.holes = (last.holes || 0) + (s.end - s.start + 1); continue; }
  merged.push({ ...s });
}

const out = merged.map(s => {
  const size = s.end - s.start + 1;
  const [klass, rpart, wpart] = s.sig.split('|');
  const readers = new Set(), writers = new Set();
  for (let a = s.start; a <= s.end; a++) {
    for (const pc of cov.readers.get(a) || []) readers.add(pc);
    for (const pc of cov.writers.get(a) || []) writers.add(pc);
  }
  const refsIn = [];
  for (let a = s.start; a <= s.end; a++) {
    for (const x of dataRefs.get(a) || []) refsIn.push(`${h4(x.from)} ${x.mnem} ${h4(a)}`);
    for (const x of immPointers.get(a) || []) refsIn.push(`${h4(x.from)} puntero #${h4(a)} -> ZP $${x.zp.toString(16).toUpperCase()}`);
  }
  const vicKinds = klass.startsWith('VIC') ? Number(klass.split(':')[1]) : 0;
  return {
    start: h4(s.start), end: h4(s.end), size,
    class: klass.startsWith('VIC') ? 'VIC' : klass,
    vicAccess: vicKinds ? Object.entries(VIC_KIND).filter(([k]) => vicKinds & k).map(([, v]) => v) : undefined,
    readerRoutines: rpart ? rpart.slice(2).split(',').filter(Boolean).map(v => h4(Number(v))) : [],
    writerRoutines: wpart ? wpart.slice(2).split(',').filter(Boolean).map(v => h4(Number(v))) : [],
    readerPCs: [...readers].sort((a, b) => a - b).slice(0, 12).map(h4),
    writerPCs: [...writers].sort((a, b) => a - b).slice(0, 12).map(h4),
    staticRefs: refsIn.slice(0, 10),
    holes: s.holes,
  };
});
writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log('segmentos', out.length);
for (const s of out) {
  if (s.size < 8 && s.class !== 'CODE_DYN') continue;
  console.log(`${s.start}-${s.end} ${String(s.size).padStart(5)} ${s.class.padEnd(9)} r:${s.readerRoutines.join(',')} w:${s.writerRoutines.join(',')} ${s.vicAccess ? s.vicAccess.join('+') : ''} ${s.staticRefs.length ? 'refs:' + s.staticRefs.slice(0, 3).join(' / ') : ''}`);
}
