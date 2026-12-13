// Ubicación de VICE 3.10 (x64sc) y de las ROMs del C64 que trae. Se busca en _external/ de este proyecto y,
// si no está, en el del proyecto de Android II (misma descarga). Se puede forzar con la variable VICE_DIR.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CANDIDATES = [
  process.env.VICE_DIR,
  resolve(ROOT, '_external/vice/extracted/GTK3VICE-3.10-win64'),
  resolve(ROOT, '../__ANDROID TWO/_external/vice/extracted/GTK3VICE-3.10-win64'),
].filter(Boolean);
export const VICE_DIR = CANDIDATES.find(d => existsSync(resolve(d, 'bin/x64sc.exe'))) || null;
export const VICE_EXE = VICE_DIR && resolve(VICE_DIR, 'bin/x64sc.exe');
export const ROM_FILES = VICE_DIR && {
  kernal: resolve(VICE_DIR, 'C64/kernal-901227-03.bin'),
  basic: resolve(VICE_DIR, 'C64/basic-901226-01.bin'),
  chargen: resolve(VICE_DIR, 'C64/chargen-901225-01.bin'),
};
