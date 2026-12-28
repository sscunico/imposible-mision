// IA de la terminal (tools/terminal-ai.mjs) y su ruta en el servidor local (tools/serve.mjs), contra una API de
// Anthropic simulada en la misma PC: no se usa la API de verdad ni ninguna clave.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { createTerminalAI, describeState, describeError, SYSTEM, MODEL, ACTIONS } from '../tools/terminal-ai.mjs';
import { createApp, terminalLimits } from '../tools/serve-app.mjs';

// API simulada: guarda cada pedido y contesta lo que diga `reply` (status y cuerpo).
async function fakeAPI(reply) {
  const calls = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const call = { method: req.method, url: req.url, headers: req.headers, body: JSON.parse(body || '{}') };
      calls.push(call);
      const { status = 200, json } = reply(call, calls.length);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(json));
    });
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  const client = new Anthropic({ apiKey: 'clave-de-prueba', baseURL: url, maxRetries: 0 });
  return { calls, client, close: () => new Promise(ok => server.close(ok)) };
}

const message = (texto, accion, extra = {}) => ({
  id: 'msg_prueba', type: 'message', role: 'assistant', model: MODEL,
  content: [
    { type: 'thinking', thinking: '', signature: 'firma-de-prueba' },
    { type: 'text', text: JSON.stringify({ texto, accion }) },
  ],
  stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 900, output_tokens: 40 }, ...extra,
});

const STATE = {
  sala: 37, nombreSala: '37 · Ascensores dobles', robots: 2, robotsDormidos: false, segundosDormidos: 0,
  siestas: 1, reinicios: 0, piezas: 5, tarjetas: 1, reloj: '01:23:45', relojDetenido: false, robotsMatan: true,
  muertes: 3, centinela: true, torre: { piso: 5, pisos: 16, pisosHastaArriba: 11, salidaAbierta: false, regla: 'cards' },
};

test('Pide a Claude Opus 5.5 una respuesta con formato fijo, esfuerzo bajo, respaldo y el estado del juego', async () => {
  const api = await fakeAPI(() => ({ json: message('Durmiendo a los robots de esta sala.', 'siesta') }));
  const ai = createTerminalAI({ client: api.client, log: () => {} });
  const r = await ai.ask({ input: 'dormí a esos robots', state: STATE });
  await api.close();
  assert.deepEqual({ text: r.text, action: r.action }, { text: 'Durmiendo a los robots de esta sala.', action: 'siesta' });
  assert.ok(r.session, 'empieza una sesión');
  const { body, headers, url } = api.calls[0];
  assert.match(url, /^\/v1\/messages/);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.output_config.effort, 'low');
  assert.deepEqual(body.output_config.format.schema.properties.accion.enum, ACTIONS);
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.equal(body.fallbacks, 'default');
  assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.deepEqual(body.cache_control, { type: 'ephemeral' });
  assert.equal(body.system, SYSTEM);
  assert.equal(body.thinking, undefined, 'el razonamiento queda en su modo por defecto (adaptativo)');
  assert.equal(body.max_tokens, 16000);
  const user = body.messages[0].content;
  assert.ok(user.includes('Claves de siesta: 1; claves de reinicio: 0'));
  assert.ok(user.includes('Torre ampliada: piso 5 de 16'));
  assert.ok(user.includes('«dormí a esos robots»'));
  assert.ok(`${headers['x-api-key'] || ''} ${headers.authorization || ''}`.includes('clave-de-prueba'),
    'la clave va del servidor a la API, no a la página');
});

test('El historial sólo crece: el segundo turno repite el primero tal cual, con su razonamiento', async () => {
  const api = await fakeAPI((call, n) => ({ json: message(n === 1 ? 'Hola, agente.' : 'Sigo acá.', 'ninguna') }));
  const ai = createTerminalAI({ client: api.client, log: () => {} });
  const a = await ai.ask({ input: 'hola', state: STATE });
  const b = await ai.ask({ session: a.session, input: '¿seguís ahí?', state: STATE });
  await api.close();
  assert.equal(b.session, a.session);
  const first = api.calls[0].body.messages, second = api.calls[1].body.messages;
  assert.equal(second.length, 3);
  assert.deepEqual(second[0], first[0], 'el primer mensaje no cambia');
  assert.deepEqual(second[1].content[0], { type: 'thinking', thinking: '', signature: 'firma-de-prueba' }, 'vuelve el bloque de razonamiento');
  assert.equal(api.calls[1].body.system, api.calls[0].body.system, 'el sistema no cambia');
  ai.end(a.session);
  assert.equal(ai.sessions.size, 0, 'al cerrar la terminal se borra la conversación');
});

test('Errores: clave inválida, demasiadas consultas, sin credenciales; rechazo y respuestas que no sirven', async () => {
  let mode = 401;
  const api = await fakeAPI(() => {
    if (mode === 401) return { status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'clave inválida' } } };
    if (mode === 429) return { status: 429, json: { type: 'error', error: { type: 'rate_limit_error', message: 'despacio' } } };
    if (mode === 'refusal') return { json: { ...message('', 'ninguna'), stop_reason: 'refusal', content: [] } };
    if (mode === 'basura') return { json: message('x', 'volar') };
    return { json: message('ok', 'ninguna') };
  });
  const ai = createTerminalAI({ client: api.client, log: () => {} });
  assert.equal((await ai.ask({ input: 'hola', state: STATE })).error, 'LA CLAVE DE LA API NO ES VÁLIDA.');
  mode = 429;
  assert.equal((await ai.ask({ input: 'hola', state: STATE })).error, 'DEMASIADAS CONSULTAS: ESPERÁ UN MOMENTO.');
  mode = 'refusal';
  const refused = await ai.ask({ input: 'hola', state: STATE });
  assert.deepEqual([refused.text, refused.action, refused.session], ['ACCESO DENEGADO.', 'ninguna', null]);
  mode = 'basura';
  const bad = await ai.ask({ input: 'hola', state: STATE });
  assert.equal(bad.error, 'LA IA CONTESTÓ ALGO QUE NO ENTIENDO.');
  assert.equal(ai.sessions.get(bad.session).messages.length, 0, 'lo que falló no queda en el historial');
  await api.close();
  assert.match(describeError(new Error('Could not resolve authentication method')), /^ELVIN NO RESPONDE: FALTA LA CLAVE DE LA API\. PONÉ ANTHROPIC_API_KEY=TU-CLAVE EN EL ARCHIVO \.ENV/);
  assert.equal((await ai.ask({ input: '   ' })).error, 'ESCRIBÍ ALGO.');
});

test('El estado que manda la página se pasa a texto con sólo los campos conocidos', () => {
  const text = describeState({ ...STATE, piezas: 999, raro: 'ignorar', nombreSala: 'x'.repeat(200), reloj: 'no es hora' });
  assert.ok(text.includes('Piezas encontradas: 36 de 36'), 'acota los números');
  assert.ok(!text.includes('ignorar'));
  assert.ok(!text.includes('Reloj'), 'un reloj inválido no va');
  assert.ok(text.includes('Puerta de salida de la torre: cerrada (aparece al armar las 9 tarjetas)'));
  assert.ok(text.includes('Centinela está en esta sala: sí'));
  assert.equal(describeState(null), 'Sin datos del juego.');
  const free = describeState({ ...STATE, terminalesSinClave: true, esfera: true });
  assert.ok(free.includes('Las terminales no piden clave (opción fácil)'), 'ELVIN sabe que la siesta no pide clave');
  assert.ok(free.includes('Esfera perseguidora en esta sala: sí'));
  // Las llaves de colores: sólo los colores que existen, y el piso de la puerta acotado.
  const keys = describeState({ ...STATE, llaves: { tiene: ['azul', 'violeta'], enLaPuerta: ['roja'], faltan: ['verde'], puertaVista: true, pisoDeLaPuerta: 7 } });
  assert.ok(keys.includes('Llaves de colores: tiene azul; ya en la puerta: roja; faltan: verde'), keys);
  assert.ok(keys.includes('Puerta de Elvin (tres cerraduras): en el piso 7 (el agente ya la vio)'));
  assert.ok(!describeState(STATE).includes('Llaves'), 'sin la opción, nada de llaves');
  assert.ok(SYSTEM.includes('LLAVES'), 'ELVIN conoce el comando');
  assert.ok(SYSTEM.startsWith('Sos ELVIN, la computadora central de la fortaleza'), 'ELVIN es la IA');
});

test('El servidor local: /api/terminal informa la IA, sólo acepta la propia página y limita las consultas', async () => {
  const asked = [];
  const ai = { model: 'claude-opus-5-5', ask: async p => { asked.push(p); return { session: 's', text: 'OK', action: 'ninguna' }; }, end: () => {} };
  const port = 18000 + Math.floor(Math.random() * 2000);
  const server = createServer(createApp({ ai, port }));
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${port}`;
  const post = (body, headers = {}) => fetch(base + '/api/terminal', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body),
  });
  try {
    const status = await (await fetch(base + '/api/terminal')).json();
    assert.deepEqual({ ai: status.ai, model: status.model }, { ai: true, model: 'claude-opus-5-5' });
    assert.equal(typeof status.key, 'boolean', 'informa si hay una clave en el entorno (sin mostrarla)');
    const ok = await post({ session: null, input: 'hola', state: STATE });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { session: 's', text: 'OK', action: 'ninguna' });
    assert.equal(asked[0].input, 'hola');
    assert.equal((await post({ input: 'hola' }, { Origin: 'https://otra-pagina.example' })).status, 403, 'otro origen no');
    assert.equal((await post({ input: 'hola' }, { Origin: 'https://otra-pagina.example', 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    // El sitio publicado (detrás del proxy del hosting): la propia página, aunque no sea localhost.
    assert.equal((await post({ input: 'hola' }, { Origin: 'https://sitio.example', 'Sec-Fetch-Site': 'same-origin' })).status, 200, 'el sitio publicado sí');
    assert.equal((await post({ input: 'hola' }, { Origin: 'https://sitio.example', 'X-Forwarded-Host': 'sitio.example' })).status, 200);
    assert.equal((await fetch(base + '/api/terminal', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'hola' })).status, 415);
    let limited = 0;
    for (let i = 0; i < 25; i++) if ((await post({ input: 'x' })).status === 429) limited++;
    assert.ok(limited >= 5, `limita las consultas (${limited} rechazadas)`);
    const index = await fetch(base + '/index.html');
    assert.equal(index.status, 200, 'sigue sirviendo la página');
  } finally {
    await new Promise(r => server.close(r));
  }
  const off = createServer(createApp({ ai: null, aiReason: 'sin SDK', port: port + 1 }));
  await new Promise(ok => off.listen(port + 1, '127.0.0.1', ok));
  try {
    assert.deepEqual(await (await fetch(`http://127.0.0.1:${port + 1}/api/terminal`)).json(), { ai: false, reason: 'sin SDK' });
  } finally {
    await new Promise(r => off.close(r));
  }
});

test('El servidor no entrega archivos ocultos (.env con la clave, .git) ni node_modules, aunque vengan codificados', async () => {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const root = mkdtempSync(join(tmpdir(), 'serve-'));
  writeFileSync(join(root, 'index.html'), '<p>hola</p>');
  writeFileSync(join(root, '.env'), 'ANTHROPIC_API_KEY=secreta');
  mkdirSync(join(root, '.git')); writeFileSync(join(root, '.git', 'config'), 'x');
  mkdirSync(join(root, 'node_modules')); writeFileSync(join(root, 'node_modules', 'a.js'), 'x');
  const port = 20000 + Math.floor(Math.random() * 2000);
  const server = createServer(createApp({ root, port }));
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  const get = async p => { const r = await fetch(`http://127.0.0.1:${port}${p}`); return { status: r.status, text: await r.text() }; };
  try {
    assert.equal((await get('/index.html')).status, 200);
    for (const p of ['/.env', '/%2eenv', '/.git/config', '/%2Egit/config', '/node_modules/a.js', '/x/..%2f.env']) {
      const r = await get(p);
      assert.equal(r.status, 404, p);
      assert.ok(!r.text.includes('secreta'), p);
    }
  } finally {
    await new Promise(r => server.close(r));
  }
});

test('Los topes de ELVIN: tokens por día, consultas por jugador y por minuto (y al otro día, de cero)', async () => {
  let t = Date.UTC(2026, 11, 28, 15, 0, 0);
  const ai = { model: 'claude-opus-5-5', ask: async () => ({ session: 's', text: 'OK', action: 'ninguna', tokens: 400 }), end: () => {} };
  const port = 20000 + Math.floor(Math.random() * 2000);
  const server = createServer(createApp({ ai, port, now: () => t, limits: { perMinute: 0, perPlayer: 3, tokensDay: 1000, zona: 'UTC' } }));
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${port}`;
  const post = ip => fetch(base + '/api/terminal', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base, 'X-Forwarded-For': ip }, body: JSON.stringify({ input: 'hola' }) });
  try {
    const r = await post('8.8.8.8');
    assert.deepEqual([r.status, await r.json()], [200, { session: 's', text: 'OK', action: 'ninguna' }], 'los tokens no van a la página');
    assert.equal((await post('8.8.8.8')).status, 200);
    assert.equal((await post('1.1.1.1')).status, 200);
    const sinTokens = await post('1.1.1.1');
    assert.equal(sinTokens.status, 429, '1200 tokens: se terminó lo de hoy');
    assert.match((await sinTokens.json()).error, /MAÑANA/);
    t += 86400000;
    for (let i = 0; i < 2; i++) assert.equal((await post('9.9.9.9')).status, 200, 'otro día, de cero');
    assert.equal((await post('7.7.7.7')).status, 200, 'con 800 todavía entra una');
    assert.equal((await post('6.6.6.6')).status, 429, 'con 1200, ya no');
    t += 86400000;
    for (let i = 0; i < 2; i++) assert.equal((await post('4.4.4.4')).status, 200);
    assert.equal((await post('5.5.5.5')).status, 200);
  } finally {
    await new Promise(r => server.close(r));
  }
  const port2 = port + 1;
  const s2 = createServer(createApp({ ai, port: port2, now: () => t, limits: { perMinute: 0, perPlayer: 2, tokensDay: 0, zona: 'UTC' } }));
  await new Promise(ok => s2.listen(port2, '127.0.0.1', ok));
  const b2 = `http://127.0.0.1:${port2}`;
  const post2 = ip => fetch(b2 + '/api/terminal', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: b2, 'X-Forwarded-For': ip }, body: JSON.stringify({ input: 'hola' }) });
  try {
    assert.equal((await post2('8.8.8.8')).status, 200);
    assert.equal((await post2('8.8.8.8')).status, 200);
    const tope = await post2('8.8.8.8');
    assert.equal(tope.status, 429, 'tope por jugador');
    assert.match((await tope.json()).error, /MUCHO HOY/);
    assert.equal((await post2('1.1.1.1')).status, 200, 'otro jugador sí; sin tope de tokens (0)');
  } finally {
    await new Promise(r => s2.close(r));
  }
  assert.deepEqual(terminalLimits({ IM_TERMINAL_TOKENS_DIA: '0', IM_TERMINAL_POR_JUGADOR: 'x', IM_TERMINAL_POR_MINUTO: '5' }),
    { perMinute: 5, perPlayer: 100, tokensDay: 0, zona: 'America/Argentina/Buenos_Aires' });
});
