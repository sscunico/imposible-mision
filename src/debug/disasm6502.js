// Desensamblador 6502/6510 (opcodes documentados y no documentados).

const DOC = `00 BRK imp|01 ORA izx|05 ORA zp|06 ASL zp|08 PHP imp|09 ORA imm|0A ASL acc|0D ORA abs|0E ASL abs
10 BPL rel|11 ORA izy|15 ORA zpx|16 ASL zpx|18 CLC imp|19 ORA aby|1D ORA abx|1E ASL abx
20 JSR abs|21 AND izx|24 BIT zp|25 AND zp|26 ROL zp|28 PLP imp|29 AND imm|2A ROL acc|2C BIT abs|2D AND abs|2E ROL abs
30 BMI rel|31 AND izy|35 AND zpx|36 ROL zpx|38 SEC imp|39 AND aby|3D AND abx|3E ROL abx
40 RTI imp|41 EOR izx|45 EOR zp|46 LSR zp|48 PHA imp|49 EOR imm|4A LSR acc|4C JMP abs|4D EOR abs|4E LSR abs
50 BVC rel|51 EOR izy|55 EOR zpx|56 LSR zpx|58 CLI imp|59 EOR aby|5D EOR abx|5E LSR abx
60 RTS imp|61 ADC izx|65 ADC zp|66 ROR zp|68 PLA imp|69 ADC imm|6A ROR acc|6C JMP ind|6D ADC abs|6E ROR abs
70 BVS rel|71 ADC izy|75 ADC zpx|76 ROR zpx|78 SEI imp|79 ADC aby|7D ADC abx|7E ROR abx
81 STA izx|84 STY zp|85 STA zp|86 STX zp|88 DEY imp|8A TXA imp|8C STY abs|8D STA abs|8E STX abs
90 BCC rel|91 STA izy|94 STY zpx|95 STA zpx|96 STX zpy|98 TYA imp|99 STA aby|9A TXS imp|9D STA abx
A0 LDY imm|A1 LDA izx|A2 LDX imm|A4 LDY zp|A5 LDA zp|A6 LDX zp|A8 TAY imp|A9 LDA imm|AA TAX imp|AC LDY abs|AD LDA abs|AE LDX abs
B0 BCS rel|B1 LDA izy|B4 LDY zpx|B5 LDA zpx|B6 LDX zpy|B8 CLV imp|B9 LDA aby|BA TSX imp|BC LDY abx|BD LDA abx|BE LDX aby
C0 CPY imm|C1 CMP izx|C4 CPY zp|C5 CMP zp|C6 DEC zp|C8 INY imp|C9 CMP imm|CA DEX imp|CC CPY abs|CD CMP abs|CE DEC abs
D0 BNE rel|D1 CMP izy|D5 CMP zpx|D6 DEC zpx|D8 CLD imp|D9 CMP aby|DD CMP abx|DE DEC abx
E0 CPX imm|E1 SBC izx|E4 CPX zp|E5 SBC zp|E6 INC zp|E8 INX imp|E9 SBC imm|EA NOP imp|EC CPX abs|ED SBC abs|EE INC abs
F0 BEQ rel|F1 SBC izy|F5 SBC zpx|F6 INC zpx|F8 SED imp|F9 SBC aby|FD SBC abx|FE INC abx`;

const ILL = `02 JAM imp|12 JAM imp|22 JAM imp|32 JAM imp|42 JAM imp|52 JAM imp|62 JAM imp|72 JAM imp|92 JAM imp|B2 JAM imp|D2 JAM imp|F2 JAM imp
03 SLO izx|07 SLO zp|0F SLO abs|13 SLO izy|17 SLO zpx|1B SLO aby|1F SLO abx
23 RLA izx|27 RLA zp|2F RLA abs|33 RLA izy|37 RLA zpx|3B RLA aby|3F RLA abx
43 SRE izx|47 SRE zp|4F SRE abs|53 SRE izy|57 SRE zpx|5B SRE aby|5F SRE abx
63 RRA izx|67 RRA zp|6F RRA abs|73 RRA izy|77 RRA zpx|7B RRA aby|7F RRA abx
83 SAX izx|87 SAX zp|8F SAX abs|97 SAX zpy
A3 LAX izx|A7 LAX zp|AF LAX abs|B3 LAX izy|B7 LAX zpy|BF LAX aby
C3 DCP izx|C7 DCP zp|CF DCP abs|D3 DCP izy|D7 DCP zpx|DB DCP aby|DF DCP abx
E3 ISC izx|E7 ISC zp|EF ISC abs|F3 ISC izy|F7 ISC zpx|FB ISC aby|FF ISC abx
0B ANC imm|2B ANC imm|4B ALR imm|6B ARR imm|8B XAA imm|AB LXA imm|CB SBX imm|EB USBC imm
93 SHA izy|9F SHA aby|9B TAS aby|9C SHY abx|9E SHX aby|BB LAS aby
1A NOP imp|3A NOP imp|5A NOP imp|7A NOP imp|DA NOP imp|FA NOP imp
80 NOP imm|82 NOP imm|89 NOP imm|C2 NOP imm|E2 NOP imm
04 NOP zp|44 NOP zp|64 NOP zp|14 NOP zpx|34 NOP zpx|54 NOP zpx|74 NOP zpx|D4 NOP zpx|F4 NOP zpx
0C NOP abs|1C NOP abx|3C NOP abx|5C NOP abx|7C NOP abx|DC NOP abx|FC NOP abx`;

export const MODE_LEN = { imp: 1, acc: 1, imm: 2, zp: 2, zpx: 2, zpy: 2, izx: 2, izy: 2, abs: 3, abx: 3, aby: 3, ind: 3, rel: 2 };

export const OPCODES = (() => {
  const t = new Array(256);
  for (const [src, illegal] of [[DOC, false], [ILL, true]]) {
    for (const item of src.split(/[|\n]/)) {
      const s = item.trim();
      if (!s) continue;
      const [code, mnem, mode] = s.split(/\s+/);
      t[parseInt(code, 16)] = { mnem, mode, illegal, len: MODE_LEN[mode] };
    }
  }
  return t;
})();

const h2 = v => '$' + v.toString(16).toUpperCase().padStart(2, '0');
const h4 = v => '$' + v.toString(16).toUpperCase().padStart(4, '0');

// mem: objeto con peek(addr) o función (addr) => byte
export function disasmAt(mem, pc) {
  const rd = typeof mem === 'function' ? mem : (a => mem.peek(a & 0xFFFF));
  const op = rd(pc);
  const info = OPCODES[op];
  const bytes = [];
  for (let i = 0; i < info.len; i++) bytes.push(rd((pc + i) & 0xFFFF));
  const b1 = bytes[1] ?? 0, w = (bytes[1] ?? 0) | ((bytes[2] ?? 0) << 8);
  let operand = '';
  let target = null;
  switch (info.mode) {
    case 'imp': break;
    case 'acc': operand = 'A'; break;
    case 'imm': operand = '#' + h2(b1); break;
    case 'zp': operand = h2(b1); target = b1; break;
    case 'zpx': operand = h2(b1) + ',X'; target = b1; break;
    case 'zpy': operand = h2(b1) + ',Y'; target = b1; break;
    case 'izx': operand = '(' + h2(b1) + ',X)'; target = b1; break;
    case 'izy': operand = '(' + h2(b1) + '),Y'; target = b1; break;
    case 'abs': operand = h4(w); target = w; break;
    case 'abx': operand = h4(w) + ',X'; target = w; break;
    case 'aby': operand = h4(w) + ',Y'; target = w; break;
    case 'ind': operand = '(' + h4(w) + ')'; target = w; break;
    case 'rel': target = (pc + 2 + ((b1 ^ 0x80) - 0x80)) & 0xFFFF; operand = h4(target); break;
  }
  const text = (info.mnem + ' ' + operand).trim();
  return { pc, op, ...info, bytes, operand, target, text };
}

export function formatLine(ins) {
  const hexb = ins.bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  return `${ins.pc.toString(16).toUpperCase().padStart(4, '0')}  ${hexb.padEnd(8)}  ${ins.text}${ins.illegal ? '   ; ILEGAL' : ''}`;
}
