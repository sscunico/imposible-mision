// Modificaciones opcionales pedidas por el usuario. NO forman parte del juego original. Cada parche verifica los
// bytes originales antes de escribir. Detalle y evidencia en reverse-engineering/routines.md.
//
// Sin muerte por robots, rayos ni orbes (sólo se muere al caer) — 3 bytes de código:
//   la rutina de colisión $94FA (llamada desde $833D y $8727) lee la colisión sprite-sprite del VIC en $9517
//   (LDA $D01E) y, si el agente toca un robot, su descarga o el orbe, salta a $95C0 (muerte con $43 = 1). Se
//   reemplaza por LDA #$00 / NOP: la rutina nunca ve colisiones. La caída es otro camino ($86C7-$86E7, $43 = 2,
//   cuando el agente pasa el borde inferior de la pantalla) y sigue igual.
// Tiempo infinito — 3 bytes de código:
//   la IRQ llama al reloj $8398 en cada cuadro (segundos $D2, minutos $D3, horas $D4 en BCD; empieza 12:00:00 y
//   a las 6:00 pone $43 = $FF: fin de la partida). $839A: BEQ -> NOP NOP, el reloj vuelve sin avanzar.
//   Las penalidades (10 minutos por muerte en $96F0, 2 minutos por pedir ayuda en $7D9F/$7DE8) pasan por $83C2;
//   $83C5: STA $D3 -> LDA $D3, ya no cambian los minutos. Efecto secundario: como la hora nunca cambia, Elvin no
//   vuelve a decir "Destroy him, my robots!" (frase 1, se dispara al cambiar la hora, $C1).

import { applySpanishTexts } from './spanish.js';
import { installSpanishSpeech } from './speech.js';

// [dirección, byte original, byte nuevo]
export const ROBOT_PATCH = [[0x9517, 0xAD, 0xA9], [0x9518, 0x1E, 0x00], [0x9519, 0xD0, 0xEA]];
export const TIME_PATCH = [[0x839A, 0xF0, 0xEA], [0x839B, 0x01, 0xEA], [0x83C5, 0x85, 0xA5]];

export function applyPatch(m, patch, what) {
  const ram = m.bus.ram;
  for (const [addr, before] of patch) {
    if (ram[addr] !== before) throw new Error(`${what}: se esperaba $${before.toString(16)} en $${addr.toString(16)} y hay $${ram[addr].toString(16)}`);
  }
  for (const [addr, , after] of patch) ram[addr] = after;
  return true;
}

// Aplica las modificaciones elegidas y devuelve un resumen. speech: opciones de la voz en castellano (la bienvenida
// de Elvin que cambia en cada partida: history, onWelcome; ver src/game/speech.js).
export function applyMods(m, { noRobotDeath = false, infiniteTime = false, spanishTexts = false, spanishSpeech = false,
  speech = {} } = {}) {
  const report = { noRobotDeath, infiniteTime, spanishTexts, spanishSpeech, texts: null, speech: null };
  if (noRobotDeath) applyPatch(m, ROBOT_PATCH, 'sin muerte por robots');
  if (infiniteTime) applyPatch(m, TIME_PATCH, 'tiempo infinito');
  if (spanishTexts) report.texts = applySpanishTexts(m);
  if (spanishSpeech) report.speech = installSpanishSpeech(m, undefined, speech);
  m.mods = report;
  return report;
}
