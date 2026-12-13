// Serialización y fusión de cobertura dinámica (ver Coverage en session.mjs).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const setsToObj = map => Object.fromEntries([...map].map(([k, s]) => [k, [...s].sort((a, b) => a - b)]));
const objToSets = obj => new Map(Object.entries(obj || {}).map(([k, v]) => [Number(k), new Set(v)]));

export function serializeCoverage(cov, meta = {}) {
  const sparse = arr => { const o = {}; for (let i = 0; i < arr.length; i++) if (arr[i]) o[i] = arr[i]; return o; };
  return {
    meta,
    exec: sparse(cov.exec), operand: sparse(cov.operand), rd: sparse(cov.rd), wr: sparse(cov.wr), vic: sparse(cov.vic),
    readers: setsToObj(cov.readers), writers: setsToObj(cov.writers),
    calls: setsToObj(cov.calls), indirect: setsToObj(cov.indirect),
    ioReads: setsToObj(cov.ioReads), ioWrites: setsToObj(cov.ioWrites), selfMod: setsToObj(cov.selfMod),
    irqEntries: cov.irqEntries, nmiEntries: cov.nmiEntries,
  };
}

export function emptyCoverage() {
  return {
    exec: new Uint32Array(65536), operand: new Uint8Array(65536), rd: new Uint32Array(65536), wr: new Uint32Array(65536),
    vic: new Uint8Array(65536), readers: new Map(), writers: new Map(), calls: new Map(), indirect: new Map(),
    ioReads: new Map(), ioWrites: new Map(), selfMod: new Map(), irqEntries: 0, nmiEntries: 0, runs: [],
  };
}

export function mergeInto(acc, data) {
  for (const k of ['exec', 'rd', 'wr']) for (const [a, v] of Object.entries(data[k])) acc[k][a] += v;
  for (const [a, v] of Object.entries(data.operand)) acc.operand[a] |= v;
  for (const [a, v] of Object.entries(data.vic)) acc.vic[a] |= v;
  for (const k of ['readers', 'writers', 'calls', 'indirect', 'ioReads', 'ioWrites', 'selfMod']) {
    for (const [a, s] of objToSets(data[k])) {
      let t = acc[k].get(a); if (!t) acc[k].set(a, t = new Set());
      for (const v of s) t.add(v);
    }
  }
  acc.irqEntries += data.irqEntries; acc.nmiEntries += data.nmiEntries;
  acc.runs.push(data.meta);
  return acc;
}

export function loadMerged(paths) {
  const acc = emptyCoverage();
  for (const p of paths) if (existsSync(p)) mergeInto(acc, JSON.parse(readFileSync(p, 'utf8')));
  return acc;
}

export function saveCoverage(path, cov, meta) {
  writeFileSync(path, JSON.stringify(serializeCoverage(cov, meta)));
}
