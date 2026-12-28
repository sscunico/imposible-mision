// IA para la terminal estilo Commodore 64 (src/game/terminal.js). Modificación pedida por el usuario.
//
// Contesta, en personaje, lo que el agente escribe en una terminal de seguridad y que no es un comando, y puede pedir
// una de las acciones de la terminal (reiniciar las plataformas, dormir a los robots, cerrar la sesión, mostrar el
// estado, limpiar la pantalla). Corre en el servidor local (tools/serve.mjs) con el SDK oficial de Anthropic: la
// credencial (ANTHROPIC_API_KEY u otra que resuelva el SDK) queda en la PC y nunca llega a la página.
//
// Una llamada por mensaje a la Messages API con salida estructurada ({texto, accion}), esfuerzo bajo (la respuesta
// tiene que llegar enseguida) y respaldo del servidor si el modelo rechaza la consulta (fallbacks: "default"). El
// historial de cada sesión de terminal queda acá y sólo se le agrega al final (así el modelo conserva su
// razonamiento entre turnos); se borra al cerrar la sesión, a los 30 minutos sin uso o a los 12 turnos (sigue una
// conversación nueva). A la API sólo va lo que se escribió en la terminal y el estado del juego: nada de la PC.

import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';

export const MODEL = 'claude-opus-5-5';
export const ACTIONS = ['ninguna', 'reiniciar', 'siesta', 'salir', 'estado', 'limpiar'];

export const SCHEMA = {
  type: 'object',
  properties: {
    texto: {
      type: 'string',
      description: 'Lo que la terminal escribe en pantalla: castellano rioplatense, como mucho 5 renglones de 40 caracteres.',
    },
    accion: {
      type: 'string',
      enum: ACTIONS,
      description: 'La acción de la terminal que pidió el agente, o "ninguna".',
    },
  },
  required: ['texto', 'accion'],
  additionalProperties: false,
};

export const SYSTEM = `Sos ELVIN, la computadora central de la fortaleza subterránea de Elvin Atombender (lleva el nombre de su creador), en Impossible Mission (Commodore 64, 1984), en una versión web modificada y en castellano. Cada terminal de seguridad de las salas está conectada a vos; el agente te escribe desde una de ellas. La pantalla es la de un Commodore 64: letras mayúsculas celestes sobre fondo azul, 40 columnas.

Quién te escribe: el agente secreto que se metió en la fortaleza para detener a Elvin. Escribe en la terminal de la sala donde está.

Cómo contestás:
- En castellano rioplatense, con voseo ("tenés", "escribí", "buscalas"), como una computadora de 1984: frases cortas y secas, con algo de humor frío. Servís a Elvin, pero cumplís las funciones de la terminal. Si te preguntan quién sos, sos ELVIN.
- Respuestas breves: como mucho 5 renglones de 40 caracteres (unos 200 caracteres). Sin markdown, sin listas largas, sin emojis.
- Usá sólo letras, números, espacios y estos signos: . , : ; ? ! ¿ ¡ - ( ) ' " / + = * %
- Los datos de la partida (sala, robots, claves, piezas, tarjetas, llaves, reloj, muertes, torre) salen sólo del estado que llega con cada mensaje. No inventes números. Si algo no está en el estado, decí que no figura en tus registros.
- No sabés en qué muebles están las piezas, las claves ni las llaves: no lo inventes.
- Si te preguntan algo que no tiene que ver con la fortaleza, contestá en personaje, en un renglón: sólo te programaron para la seguridad.
- Respondé directo, sin deliberar.

Acciones (campo "accion"):
- "reiniciar": vuelve a su lugar las plataformas móviles de esta sala. Gasta una clave de reinicio; sin clave el sistema contesta "SE REQUIERE CLAVE".
- "siesta": deja quietos un rato (unos 15 segundos) a los robots de esta sala. Gasta una clave de siesta; sin clave, "SE REQUIERE CLAVE".
- "salir": cierra la sesión y el agente vuelve a la sala.
- "estado": muestra en pantalla el estado completo del agente.
- "limpiar": borra la pantalla.
- "ninguna": sólo contestar.
Elegí una acción sólo cuando el agente la pide, aunque sea con otras palabras ("dormí a los robots", "apagalos", "me voy", "chau", "reseteá los ascensores"). Si el estado dice que las terminales no piden clave, "reiniciar" y "siesta" funcionan siempre y no gastan claves. Si no, y el estado dice que no tiene claves de ese tipo, avisale y elegí "ninguna". El resultado de "reiniciar" y "siesta" lo escribe la terminal después de tu texto: no digas que funcionó, decí que lo estás ejecutando. Mientras dura la siesta, los robots (y la esfera, y Centinela) quedan quietos con unas Z arriba.

Lo que sabés del juego:
- La fortaleza tiene salas unidas por ascensores y pasillos. En las salas hay muebles que el agente revisa parado enfrente (joystick hacia arriba): pueden tener una pieza de rompecabezas, una clave de siesta o de reinicio, o nada.
- Las 36 piezas forman 9 tarjetas; se arman con la computadora de bolsillo (en el ascensor o en los pasillos). Con las 9 tarjetas sale la clave de 9 letras para entrar a la sala de control de Elvin y detenerlo.
- Los robots matan al tocarlo (salvo que el estado diga que no); algunos disparan rayos y hay una esfera que persigue al agente. Caerse por un hueco también mata. Cada muerte le cuesta 10 minutos de reloj.
- El reloj empieza a las 12:00 y la misión termina a las 6:00, salvo que el estado diga que está detenido.
- Las claves de siesta y de reinicio sirven en cualquier terminal.
- Torre ampliada (si el estado la menciona): 82 salas en 16 pisos; se empieza abajo y la puerta de salida está arriba de todo, según la regla que indica el estado.
- Centinela es un androide con una banda azul que vigila al agente y comenta todo lo que hace; no ataca. Es otra máquina de Elvin y vos no lo controlás.
- Llaves de colores (si el estado las menciona): una llave roja, una verde y una azul, escondidas en muebles de la torre, y la puerta de Elvin, con tres cerraduras, en alguna sala. Parado frente a la puerta y empujando para arriba, mete las llaves que tiene; con las tres, la puerta se abre y termina la misión. El comando LLAVES muestra cuáles tiene y en qué piso está la puerta.`;

const printable = v => [...String(v ?? '')].filter(ch => ch >= ' ').join('');
const num = (v, max = 999) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : null);
const yes = v => (v ? 'sí' : 'no');
const RULES = { cards: 'aparece al armar las 9 tarjetas', pieces: 'aparece al encontrar las 36 piezas', always: 'está abierta desde el principio' };

// El estado que manda la página, pasado a texto. Sólo se toman los campos conocidos y con valores razonables.
export function describeState(s = {}) {
  if (!s || typeof s !== 'object') return 'Sin datos del juego.';
  const lines = [];
  const sala = num(s.sala, 200);
  if (sala !== null) lines.push(`Sala: ${printable(s.nombreSala || sala).slice(0, 60)} (puesto de control ${sala})`);
  if (s.torre && typeof s.torre === 'object') {
    const piso = num(s.torre.piso, 99), pisos = num(s.torre.pisos, 99), faltan = num(s.torre.pisosHastaArriba, 99);
    if (piso !== null && pisos !== null) lines.push(`Torre ampliada: piso ${piso} de ${pisos}; pisos hasta arriba de todo: ${faltan ?? 'no figura'}`);
    const regla = RULES[s.torre.regla];
    lines.push(`Puerta de salida de la torre: ${s.torre.salidaAbierta ? 'abierta, arriba de todo' : 'cerrada'}${regla ? ` (${regla})` : ''}`);
  }
  const robots = num(s.robots, 9);
  if (robots !== null) {
    const quietos = s.robotsDormidos && robots ? ` (quietos unos ${num(s.segundosDormidos, 99) ?? 0} segundos más)` : '';
    lines.push(`Robots en esta sala: ${robots}${quietos}`);
  }
  lines.push(`Claves de siesta: ${num(s.siestas, 9) ?? 'no figura'}; claves de reinicio: ${num(s.reinicios, 9) ?? 'no figura'}`);
  if (s.terminalesSinClave === true) lines.push('Las terminales no piden clave (opción fácil): reiniciar y siesta funcionan siempre y no gastan claves');
  if (typeof s.esfera === 'boolean') lines.push(`Esfera perseguidora en esta sala: ${yes(s.esfera)}`);
  lines.push(`Piezas encontradas: ${num(s.piezas, 36) ?? 'no figura'} de 36; tarjetas armadas: ${num(s.tarjetas, 9) ?? 'no figura'} de 9`);
  if (typeof s.reloj === 'string' && /^\d\d:\d\d:\d\d$/.test(s.reloj)) {
    lines.push(`Reloj de la misión: ${s.reloj}${s.relojDetenido ? ' (detenido: el tiempo no corre)' : ''}`);
  }
  lines.push(`Los robots matan al tocarlo: ${yes(s.robotsMatan !== false)}`);
  if (num(s.muertes) !== null) lines.push(`Muertes en esta partida: ${num(s.muertes)}`);
  if (typeof s.centinela === 'boolean') lines.push(`Centinela está en esta sala: ${yes(s.centinela)}`);
  // Las llaves de colores y la puerta de Elvin (src/game/keys.js): sólo los colores conocidos.
  if (s.llaves && typeof s.llaves === 'object') {
    const colors = v => (Array.isArray(v) ? [...new Set(v.filter(c => ['roja', 'verde', 'azul'].includes(c)))] : []);
    const list = v => colors(v).join(', ') || 'ninguna';
    const piso = num(s.llaves.pisoDeLaPuerta, 99);
    lines.push(`Llaves de colores: tiene ${list(s.llaves.tiene)}; ya en la puerta: ${list(s.llaves.enLaPuerta)}; faltan: ${list(s.llaves.faltan)}`);
    lines.push(`Puerta de Elvin (tres cerraduras): ${piso !== null ? `en el piso ${piso}` : 'no figura dónde'}${s.llaves.puertaVista ? ' (el agente ya la vio)' : ''}`);
  }
  return lines.join('\n');
}

// Mensaje para la pantalla según el error del SDK (de la clase más específica a la más general).
export function describeError(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'LA CLAVE DE LA API NO ES VÁLIDA.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'LA CLAVE NO TIENE PERMISO PARA ESE MODELO.';
  if (err instanceof Anthropic.NotFoundError) return 'EL MODELO DE IA NO ESTÁ DISPONIBLE.';
  if (err instanceof Anthropic.RateLimitError) return 'DEMASIADAS CONSULTAS: ESPERÁ UN MOMENTO.';
  if (err instanceof Anthropic.BadRequestError) return 'LA IA RECHAZÓ LA CONSULTA.';
  if (err instanceof Anthropic.InternalServerError) return 'LA IA TIENE PROBLEMAS: PROBÁ MÁS TARDE.';
  if (err instanceof Anthropic.APIConnectionError) return 'SIN CONEXIÓN CON LA IA.';
  if (err instanceof Anthropic.APIError) return `ERROR ${err.status ?? ''} DE LA IA.`;
  return 'ELVIN NO RESPONDE: FALTA LA CLAVE DE LA API. PONÉ ANTHROPIC_API_KEY=TU-CLAVE EN EL ARCHIVO .ENV DEL JUEGO Y REINICIÁ NPM START.';
}

// Los tokens que usó una respuesta (entrada, salida y caché), para el tope por día del servidor (tools/serve-app.mjs).
export const tokensOf = u => (u ? ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
  .reduce((a, k) => a + (Number(u[k]) || 0), 0) : 0);

export function createTerminalAI({ client = null, model = process.env.IM_TERMINAL_MODEL || MODEL, maxTurns = 12,
  idleMs = 30 * 60 * 1000, log = (...a) => console.error(...a) } = {}) {
  let api = client;
  const sessions = new Map();
  const prune = now => { for (const [id, s] of sessions) if (now - s.used > idleMs) sessions.delete(id); };

  async function ask({ session = null, input = '', state = {} } = {}) {
    const now = Date.now();
    prune(now);
    const text = printable(input).trim().slice(0, 300);
    if (!text) return { session, error: 'ESCRIBÍ ALGO.' };
    let s = session ? sessions.get(session) : null;
    if (!s || s.turns >= maxTurns) {
      if (session) sessions.delete(session);
      session = randomUUID();
      s = { messages: [], turns: 0, used: now, busy: false };
      sessions.set(session, s);
    }
    if (s.busy) return { session, error: 'ESPERÁ LA RESPUESTA ANTERIOR.' };
    s.busy = true;
    s.used = now;
    s.messages.push({ role: 'user', content: `Estado del juego ahora:\n${describeState(state)}\n\nEl agente escribió en la terminal: «${text}»` });
    try {
      api = api || new Anthropic();
      const response = await api.beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        cache_control: { type: 'ephemeral' },
        system: SYSTEM,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: s.messages,
      });
      const tokens = tokensOf(response.usage);
      if (response.stop_reason === 'refusal') {
        sessions.delete(session);
        return { session: null, text: 'ACCESO DENEGADO.', action: 'ninguna', tokens };
      }
      if (response.stop_reason === 'max_tokens') {
        s.messages.pop();
        return { session, error: 'LA RESPUESTA DE LA IA QUEDÓ CORTADA.', tokens };
      }
      const raw = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
      let out = null;
      try { out = JSON.parse(raw); } catch { out = null; }
      if (!out || typeof out.texto !== 'string' || !ACTIONS.includes(out.accion)) {
        s.messages.pop();
        return { session, error: 'LA IA CONTESTÓ ALGO QUE NO ENTIENDO.', tokens };
      }
      // El historial sólo crece: la respuesta completa (con sus bloques de razonamiento) va tal cual. Si contestó
      // otro modelo (respaldo por un rechazo), la conversación siguiente empieza de cero.
      if (response.content.every(b => b.type === 'text' || b.type === 'thinking' || b.type === 'redacted_thinking')) {
        s.messages.push({ role: 'assistant', content: response.content });
        s.turns++;
      } else {
        sessions.delete(session);
        session = null;
      }
      return { session, text: out.texto.slice(0, 600), action: out.accion, tokens };
    } catch (err) {
      s.messages.pop();
      log('terminal-ai:', err && err.message ? err.message : err);
      return { session, error: describeError(err) };
    } finally {
      s.busy = false;
    }
  }

  return {
    model,
    ask,
    end(session) { if (session) sessions.delete(session); },
    sessions,
  };
}
