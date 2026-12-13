// La voz de los personajes (src/data/android-voice.json, ~270 MB) no entra entera en GitHub (máximo 100 MB por archivo)
// y por Git LFS no la bajan los servicios que clonan sin LFS (como el de Hostinger). Por eso en el repositorio va en
// partes de 45 MB (src/data/android-voice/parte-NN.txt, los bytes tal cual) y el JSON se arma juntándolas.
// Uso: node tools/voice-parts.mjs split   (después de tools/android/make-voice.mjs)
//      node tools/voice-parts.mjs join    (lo hacen solos npm run build y npm test si falta el JSON)
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const VOICE_JSON = resolve(ROOT, 'src/data/android-voice.json');
export const VOICE_DIR = resolve(ROOT, 'src/data/android-voice');
const PART = 45 * 1024 * 1024;

const parts = () => existsSync(VOICE_DIR)
  ? readdirSync(VOICE_DIR).filter(f => /^parte-\d+\.txt$/.test(f)).sort().map(f => resolve(VOICE_DIR, f)) : [];

// El JSON falta, o es el puntero de LFS (unos 130 bytes que empiezan con "version https://git-lfs").
function missing() {
  if (!existsSync(VOICE_JSON)) return true;
  if (statSync(VOICE_JSON).size > 1024) return false;
  return readFileSync(VOICE_JSON, 'utf8').startsWith('version https://git-lfs');
}

export function splitVoice() {
  const data = readFileSync(VOICE_JSON);
  rmSync(VOICE_DIR, { recursive: true, force: true });
  mkdirSync(VOICE_DIR, { recursive: true });
  let n = 0;
  for (let at = 0; at < data.length; at += PART, n++)
    writeFileSync(resolve(VOICE_DIR, `parte-${String(n).padStart(2, '0')}.txt`), data.subarray(at, at + PART));
  return n;
}

export function ensureVoice({ force = false } = {}) {
  if (!force && !missing()) return false;
  const list = parts();
  if (!list.length) throw new Error('falta la voz: no hay src/data/android-voice.json ni sus partes en src/data/android-voice/');
  writeFileSync(VOICE_JSON, Buffer.concat(list.map(p => readFileSync(p))));
  JSON.parse(readFileSync(VOICE_JSON, 'utf8'));          // que haya quedado un JSON entero
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const cmd = process.argv[2];
  if (cmd === 'split') console.log(`src/data/android-voice/: ${splitVoice()} partes`);
  else if (cmd === 'join') console.log(ensureVoice({ force: process.argv.includes('--force') }) ? 'voz armada: src/data/android-voice.json' : 'la voz ya estaba');
  else { console.error('Uso: node tools/voice-parts.mjs split|join'); process.exit(1); }
}
