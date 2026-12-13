// Genera el listado desensamblado y anotado de toda la RAM a partir del análisis.
// Uso: node tools/listing.mjs <ram.bin> <salida.asm> <coverage...>

import { readFileSync, writeFileSync } from 'node:fs';
import { analyze } from './analyze.mjs';
import { loadMerged } from './lib/coverage-io.mjs';

export const HW = {
  0x00: 'CPU_DDR', 0x01: 'CPU_PORT',
  0xD011: 'VIC_CTRL1', 0xD012: 'VIC_RASTER', 0xD015: 'VIC_SPR_ENA', 0xD016: 'VIC_CTRL2', 0xD018: 'VIC_MEMPTR',
  0xD019: 'VIC_IRQ', 0xD01A: 'VIC_IRQ_ENA', 0xD01E: 'VIC_SPR_SPR_COLL', 0xD01F: 'VIC_SPR_BG_COLL',
  0xD020: 'VIC_BORDER', 0xD021: 'VIC_BG0',
  0xD400: 'SID_V1_FREQ_LO', 0xD401: 'SID_V1_FREQ_HI', 0xD402: 'SID_V1_PW_LO', 0xD403: 'SID_V1_PW_HI', 0xD404: 'SID_V1_CTRL', 0xD405: 'SID_V1_AD', 0xD406: 'SID_V1_SR',
  0xD407: 'SID_V2_FREQ_LO', 0xD408: 'SID_V2_FREQ_HI', 0xD409: 'SID_V2_PW_LO', 0xD40A: 'SID_V2_PW_HI', 0xD40B: 'SID_V2_CTRL', 0xD40C: 'SID_V2_AD', 0xD40D: 'SID_V2_SR',
  0xD40E: 'SID_V3_FREQ_LO', 0xD40F: 'SID_V3_FREQ_HI', 0xD410: 'SID_V3_PW_LO', 0xD411: 'SID_V3_PW_HI', 0xD412: 'SID_V3_CTRL', 0xD413: 'SID_V3_AD', 0xD414: 'SID_V3_SR',
  0xD415: 'SID_FC_LO', 0xD416: 'SID_FC_HI', 0xD417: 'SID_RES_FILT', 0xD418: 'SID_MODE_VOL', 0xD41B: 'SID_OSC3', 0xD41C: 'SID_ENV3',
  0xDC00: 'CIA1_PRA', 0xDC01: 'CIA1_PRB', 0xDC02: 'CIA1_DDRA', 0xDC03: 'CIA1_DDRB', 0xDC04: 'CIA1_TA_LO', 0xDC05: 'CIA1_TA_HI',
  0xDC06: 'CIA1_TB_LO', 0xDC07: 'CIA1_TB_HI', 0xDC0D: 'CIA1_ICR', 0xDC0E: 'CIA1_CRA', 0xDC0F: 'CIA1_CRB',
  0xDD00: 'CIA2_PRA', 0xDD0D: 'CIA2_ICR',
  0xFFFA: 'NMI_VEC', 0xFFFC: 'RESET_VEC', 0xFFFE: 'IRQ_VEC',
};

const h4 = v => '$' + v.toString(16).toUpperCase().padStart(4, '0');
const h2 = v => '$' + v.toString(16).toUpperCase().padStart(2, '0');

export function makeListing(r, { names = {}, comments = {} } = {}) {
  const { ram, cov, cls, CLS, insnAt, xrefs, subs } = r;
  const label = a => names[a] || (subs.has(a) ? `S_${a.toString(16).toUpperCase().padStart(4, '0')}` : `L_${a.toString(16).toUpperCase().padStart(4, '0')}`);
  const lines = [];
  lines.push('; Android II (C64) - desensamblado anotado de la RAM en el punto de entrada ($244C)');
  lines.push('; Generado por tools/listing.mjs. Clases: CODE_DYN=ejecutado, CODE_STAT=alcanzado estáticamente,');
  lines.push('; VIC=leído por el VIC-II, DATA_R/W/RW=datos leídos/escritos por la CPU, REF=referenciado sin acceso, UNKNOWN=sin evidencia.');
  lines.push('');
  let a = 0;
  let lastCls = -1;
  while (a < 65536) {
    const c = cls[a];
    if (c !== lastCls) { lines.push(''); lines.push(`; ===== ${h4(a)} ${CLS[c]} =====`); lastCls = c; }
    const ins = insnAt.get(a);
    if (ins && (c === 1 || c === 2)) {
      const xr = xrefs.get(a);
      if (xr || subs.has(a) || names[a]) {
        const from = (xr || []).slice(0, 8).map(x => `${x.kind}:${h4(x.from)}`).join(' ');
        lines.push(`${label(a)}:${from ? '   ; <- ' + from + ((xr || []).length > 8 ? ' ...' : '') : ''}`);
      }
      let text = ins.text;
      let note = '';
      if (ins.target !== null && ins.mode !== 'imm') {
        if (HW[ins.target] !== undefined && ins.mode !== 'rel') note = HW[ins.target];
        if (ins.mnem === 'JSR' || (ins.mnem === 'JMP' && ins.mode === 'abs') || ins.mode === 'rel') {
          text = `${ins.mnem} ${label(ins.target)}`;
        }
      }
      if (ins.mnem === 'JMP' && ins.mode === 'ind') {
        const t = cov.indirect.get(a);
        if (t) note = 'destinos observados: ' + [...t].map(h4).join(' ');
      }
      if (comments[a]) note = (note ? note + '; ' : '') + comments[a];
      if (!cov.exec[a]) note = (note ? note + '; ' : '') + '[estático]';
      const hex = ins.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
      lines.push(`        ${text.padEnd(22)} ; ${a.toString(16).toUpperCase().padStart(4, '0')}  ${hex.padEnd(8)}${note ? '  ' + note : ''}`);
      for (let k = 1; k < ins.len; k++) {
        const alt = (a + k) & 0xFFFF;
        if (r.overlapped && r.overlapped.has(alt)) {
          const ai = insnAt.get(alt);
          const xr = (xrefs.get(alt) || []).map(x => `${x.kind}:${h4(x.from)}`).join(' ');
          lines.push(`${label(alt)} = *-${ins.len - k}   ; entrada solapada (truco BIT): ${ai.text}${xr ? '  <- ' + xr : ''}`);
        }
      }
      a += ins.len;
      continue;
    }
    // datos: hasta 8 bytes de la misma clase por línea
    let n = 0; const bytes = [];
    while (n < 8 && a + n < 65536 && cls[a + n] === c && !insnAt.has(a + n)) { bytes.push(ram[a + n]); n++; }
    if (n === 0) { bytes.push(ram[a]); n = 1; }
    const readers = cov.readers.get(a);
    const note = readers ? ' leído por ' + [...readers].slice(0, 4).map(h4).join(' ') : '';
    lines.push(`        .byte ${bytes.map(h2).join(',').padEnd(32)} ; ${a.toString(16).toUpperCase().padStart(4, '0')}${note}`);
    a += n;
  }
  return lines.join('\n') + '\n';
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [ramPath, outPath, ...covPaths] = process.argv.slice(2);
  const r = analyze(new Uint8Array(readFileSync(ramPath)), loadMerged(covPaths));
  writeFileSync(outPath, makeListing(r));
  console.log('listado escrito en', outPath, 'instrucciones', r.insnAt.size);
}
