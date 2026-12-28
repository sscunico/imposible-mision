// Arranca el servidor de la versión web (tools/serve-app.mjs): siempre, se ejecute directo (npm start) o lo cargue el
// lanzador de un hosting (Hostinger). index.html también funciona abriéndolo directo desde el disco, sin servidor.
// Uso: npm start   (puerto 8065, o PORT=xxxx; HOST=0.0.0.0 para escuchar en todas las interfaces)

import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createApp, loadTerminalAI, ROOT } from './serve-app.mjs';
import { createTrafico, defaultTraficoDir } from './trafico/index.mjs';

export { createApp, loadTerminalAI };

// PORT: un número, o la ruta de un socket (algunos hostings lo dan así). Sin PORT, 8065 y sólo esta PC (127.0.0.1);
// con PORT del entorno (un hosting), en todas las interfaces salvo que HOST diga otra cosa.
export async function start({ port = process.env.PORT || 8065, host = process.env.HOST || (process.env.PORT ? undefined : '127.0.0.1'), ai } = {}) {
  const socket = typeof port === 'string' && !/^\d+$/.test(port);
  if (!socket) port = Number(port);
  // La clave de la API se puede dejar en el archivo .env del juego (ANTHROPIC_API_KEY=...): se lee al arrancar.
  try { process.loadEnvFile(resolve(ROOT, '.env')); } catch { /* sin .env: se usa el entorno */ }
  // ELVIN (la IA de las terminales) está apagado: el servidor lo carga sólo con IM_TERMINAL_IA=si (si no, la clave de
  // la API no se usa aunque esté).
  const iaOn = /^(1|si|sí|true|yes)$/i.test(String(process.env.IM_TERMINAL_IA || '').trim());
  const loaded = ai !== undefined ? { ai, reason: ai ? null : 'IA apagada' }
    : iaOn ? await loadTerminalAI() : { ai: null, reason: 'las terminales no usan IA (para prenderla, IM_TERMINAL_IA=si)' };
  // El tráfico del sitio (tools/trafico/index.mjs): la página Tráfico la ve el correo de TRAFICO_ADMIN.
  let trafico = null, traficoReason = null;
  try {
    trafico = createTrafico({
      dir: process.env.TRAFICO_DIR || defaultTraficoDir(), clientId: (process.env.GOOGLE_CLIENT_ID || '').trim() || null,
      admins: process.env.TRAFICO_ADMIN, zona: process.env.TRAFICO_ZONA, secreto: process.env.TRAFICO_SECRETO,
      ubicacion: process.env.TRAFICO_UBICACION || 'ip',
    });
    trafico.iniciar();
    // Al cerrar, se guarda lo último (las visitas abiertas siguen al volver a arrancar).
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { try { trafico.cerrar(); } finally { process.exit(0); } });
  } catch (err) { traficoReason = err.message; }
  const server = createServer(createApp({ ai: loaded.ai, aiReason: loaded.reason, port, trafico }));
  await new Promise((ok, fail) => {
    server.once('error', fail);
    if (socket || !host) server.listen(port, ok); else server.listen(port, host, ok);
  });
  const key = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  // (localhost y no 127.0.0.1: es la dirección que se autoriza en Google para entrar con la cuenta)
  console.log(socket ? `Impossible Mission web: escuchando en ${port}` : `Impossible Mission web: http://${!host || host === '0.0.0.0' || host === '127.0.0.1' ? 'localhost' : host}:${port}/`);
  console.log(!loaded.ai ? `ELVIN (la IA de las terminales) apagado: ${loaded.reason}`
    : key ? `ELVIN (la IA de las terminales): ${loaded.ai.model}, con clave de la API`
      : 'ELVIN (la IA de las terminales): falta la clave. Poné ANTHROPIC_API_KEY=tu-clave en el archivo .env del juego y volvé a correr npm start.');
  console.log(process.env.GOOGLE_CLIENT_ID ? 'Partidas guardadas: se entra con la cuenta de Google (GOOGLE_CLIENT_ID)'
    : 'Partidas guardadas: apagadas (falta GOOGLE_CLIENT_ID en el .env; ver .env.example).');
  console.log(!trafico ? `Tráfico: apagado (${traficoReason})`
    : `Tráfico: se anota en ${trafico.dir}; ${trafico.admins ? `la página Tráfico la ve${trafico.admins > 1 ? 'n' : ''} ${trafico.admins} cuenta${trafico.admins > 1 ? 's' : ''} (TRAFICO_ADMIN)` : 'nadie ve la página Tráfico (falta TRAFICO_ADMIN en el .env)'}`);
  return server;
}

start().catch(err => { console.error(err); process.exit(1); });
