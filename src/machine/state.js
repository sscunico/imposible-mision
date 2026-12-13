// Estado completo de la máquina (CPU, bus, VIC-II, SID, CIAs) para guardarlo y restaurarlo exactamente.
// Se copian todos los campos numéricos, booleanos, arreglos y arreglos tipados de cada chip, salvo las
// referencias (bus, callbacks) y las ROMs. Restaurar un estado y seguir corriendo da el mismo resultado,
// byte a byte, que no haberse detenido (ver tests/entry.test.mjs).

import { C64 } from './c64.js';

const SKIP = new Set(['bus', 'setIrq', 'setInterrupt', 'portAIn', 'portBIn', 'onFrame', 'onLine', 'onSample',
  'tracer', 'vicTracer', 'kernal', 'basic', 'chargen', 'vic', 'sid', 'cia1', 'cia2', 'cpu', 'frame', 'frontFrame',
  'voices', 'linePix', 'lineFg', 'sprPix', 'sprCol', 'sprMask', 'hooks', 'hookFlags', 'expansion', 'mods', 'overlays', 'android', 'cast']);

function isTyped(v) { return ArrayBuffer.isView(v) && !(v instanceof DataView); }

function capture(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SKIP.has(k) || typeof v === 'function') continue;
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
    else if (isTyped(v)) out[k] = { t: v.constructor.name, d: Array.from(v) };
    else if (Array.isArray(v) && v.every(x => typeof x === 'number' || typeof x === 'boolean')) out[k] = { t: 'Array', d: v.slice() };
  }
  return out;
}

function restore(obj, data) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && 'd' in v) {
      if (v.t === 'Array') obj[k] = v.d.slice();
      else if (isTyped(obj[k]) && obj[k].length === v.d.length) obj[k].set(v.d);
      else obj[k] = new globalThis[v.t](v.d);
    } else obj[k] = v;
  }
}

// La RAM (64 KB) y la Color RAM (1 KB) van aparte, como binarios; el resto en un objeto JSON.
export function saveState(m) {
  const busState = capture(m.bus);
  delete busState.ram; delete busState.colorRam;
  return {
    state: {
      machine: capture(m), cpu: capture(m.cpu), bus: busState, vic: capture(m.vic),
      sid: capture(m.sid), voices: m.sid.voices.map(capture), cia1: capture(m.cia1), cia2: capture(m.cia2),
    },
    ram: m.bus.ram.slice(), colorRam: m.bus.colorRam.slice(),
  };
}

export function loadState({ state, ram, colorRam }, machine = null) {
  const m = machine || new C64();
  restore(m, state.machine);
  restore(m.cpu, state.cpu);
  restore(m.bus, state.bus);
  m.bus.ram.set(ram);
  m.bus.colorRam.set(colorRam);
  if (m.bus.updateBanking) m.bus.updateBanking();
  restore(m.vic, state.vic);
  restore(m.sid, state.sid);
  state.voices.forEach((v, i) => restore(m.sid.voices[i], v));
  restore(m.cia1, state.cia1);
  restore(m.cia2, state.cia2);
  return m;
}
