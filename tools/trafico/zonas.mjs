// Arma tools/trafico/zonas.json: la ciudad de cada zona horaria (latitud, longitud y país), para ubicar en el mapa de
// la página Tráfico a quien no se puede ubicar por la IP (tools/trafico/lugar.mjs). Sale de la base de zonas horarias
// de la IANA (dominio público): zone.tab (el país, las coordenadas y la zona) y los archivos de cada zona, para los
// nombres viejos que todavía dan algunos navegadores (America/Buenos_Aires, Asia/Calcutta...): un nombre viejo es un
// enlace a la zona de ahora, y sus archivos tienen los mismos bytes.
// Uso: node tools/trafico/zonas.mjs <carpeta zoneinfo>   (por ejemplo la del paquete tzdata de Python)

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

const dir = process.argv[2];
if (!dir) { console.error('Uso: node tools/trafico/zonas.mjs <carpeta zoneinfo>'); process.exit(1); }

// ±DDMM[SS]±DDDMM[SS] (ISO 6709) a grados.
function coords(s) {
  const m = /^([+-])(\d{2})(\d{2})(\d{2})?([+-])(\d{3})(\d{2})(\d{2})?$/.exec(s);
  if (!m) throw new Error(`coordenadas raras: ${s}`);
  const deg = (sign, d, mi, se) => (sign === '-' ? -1 : 1) * (+d + +mi / 60 + (+se || 0) / 3600);
  return [deg(m[1], m[2], m[3], m[4]), deg(m[5], m[6], m[7], m[8])].map(v => Math.round(v * 100) / 100);
}

// zone.tab: país, coordenadas, zona.
const tab = new Map();
for (const line of readFileSync(join(dir, 'zone.tab'), 'utf8').split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue;
  const [cc, at, zone] = line.split('\t');
  tab.set(zone, [...coords(at), cc]);
}

// Cada archivo de zona (empiezan con "TZif"), agrupados por sus bytes: los del mismo grupo son la misma zona.
const groups = new Map();
const names = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const bytes = readFileSync(p);
    if (bytes.subarray(0, 4).toString('latin1') !== 'TZif') continue;
    const name = relative(dir, p).split(sep).join('/');
    const h = createHash('sha256').update(bytes).digest('hex');
    if (!groups.has(h)) groups.set(h, []);
    groups.get(h).push(name);
    names.push([name, h]);
  }
})(dir);

const out = {};
for (const [name, h] of names.sort((a, b) => a[0].localeCompare(b[0]))) {
  const own = tab.get(name);
  const same = own || groups.get(h).map(n => tab.get(n)).find(Boolean);
  if (same) out[name] = same;
}
const file = new URL('./zonas.json', import.meta.url);
writeFileSync(file, JSON.stringify(out) + '\n');
console.log(`tools/trafico/zonas.json: ${Object.keys(out).length} zonas (${tab.size} de zone.tab)`);
