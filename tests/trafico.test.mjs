// El tráfico del sitio (tools/trafico/): el servidor verifica el token de Google (firma, emisor, aplicación,
// vencimiento), la sesión es una cookie firmada, por la IP se pregunta la ciudad (ip-api.com, acá simulado; sin
// salir a internet) o se usa la zona horaria (y la de los que no entraron con Google la ve el administrador), el registro cuenta la gente al mismo tiempo, las visitas y quiénes
// entraron, lo guarda y lo vuelve a leer, y la página Tráfico la ve sólo el administrador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGoogleVerifier } from '../tools/trafico/google.mjs';
import { signSession, readSession, parseCookies, sessionCookie } from '../tools/trafico/sesion.mjs';
import { normalizeIp, isPrivateIp, clientIp, placeFromZone, createLocator } from '../tools/trafico/lugar.mjs';
import { createRegistro } from '../tools/trafico/registro.mjs';
import { createTrafico, sameOrigin } from '../tools/trafico/index.mjs';
import { createApp } from '../tools/serve-app.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'im-trafico-'));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
// 28/12/2026 12:00 en Buenos Aires (UTC-3).
const T0 = Date.UTC(2026, 11, 28, 15, 0, 0);

test('El token de Google: firmado por Google, de Google, para esta aplicación y vigente', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
  const token = (claims, { kid = 'k1', key = privateKey, alg = 'RS256' } = {}) => {
    const h = b64({ alg, kid, typ: 'JWT' }), p = b64(claims);
    return `${h}.${p}.${sign('sha256', Buffer.from(`${h}.${p}`), key).toString('base64url')}`;
  };
  let now = T0, fetches = 0;
  const verify = createGoogleVerifier({ clientId: 'cli', now: () => now, fetchKeys: async () => { fetches++; return { keys: [jwk], maxAge: 3600 }; } });
  const good = { iss: 'https://accounts.google.com', aud: 'cli', sub: '42', email: 'a@example.com', email_verified: true, name: 'Ana', exp: T0 / 1000 + 3600 };
  assert.equal((await verify(token(good))).sub, '42');
  assert.equal((await verify(token({ ...good, iss: 'accounts.google.com' }))).name, 'Ana');
  assert.equal(fetches, 1, 'las claves de Google se piden una vez y se guardan');
  await assert.rejects(verify(token({ ...good, aud: 'otra' })), /otra aplicación/);
  await assert.rejects(verify(token({ ...good, iss: 'https://malo.example' })), /no es de Google/);
  await assert.rejects(verify(token({ ...good, exp: T0 / 1000 - 3600 })), /vencido/);
  await assert.rejects(verify(token({ ...good, sub: undefined })), /cuenta/);
  await assert.rejects(verify(token(good, { key: other })), /firma/);
  await assert.rejects(verify(`${b64({ alg: 'none', kid: 'k1' })}.${b64(good)}.`), /token|firmado/);
  await assert.rejects(verify('basura'), /no es un token/);
  // Una clave que no se conoce: se piden las claves otra vez (no más de una vez por minuto).
  await assert.rejects(verify(token(good, { kid: 'k9' })), /clave de Google/);
  assert.equal(fetches, 1);
  now += 61000;
  await assert.rejects(verify(token(good, { kid: 'k9' })), /clave de Google/);
  assert.equal(fetches, 2);
  // Vencidas las claves (el tiempo que dijo Google), se vuelven a pedir.
  now += 3600e3;
  await verify(token({ ...good, exp: now / 1000 + 60 }));
  assert.equal(fetches, 3);
});

test('La sesión: una cookie firmada que no se puede cambiar, que vence y que la página no lee', () => {
  const secret = 's'.repeat(40);
  const v = signSession(secret, { sub: '42', em: 'marca' }, T0);
  assert.deepEqual({ ...readSession(secret, v, T0), exp: 0 }, { sub: '42', em: 'marca', exp: 0 });
  const [body, sig] = v.split('.');
  const forged = b64({ sub: '42', adm: 'jefe@example.com', exp: T0 / 1000 + 9e6 });
  assert.equal(readSession(secret, `${forged}.${sig}`, T0), null, 'otro contenido con la misma firma');
  assert.equal(readSession('otro'.repeat(10), v, T0), null, 'firmada con otro secreto');
  assert.equal(readSession(secret, `${body}.${sig}x`, T0), null);
  assert.equal(readSession(secret, v, T0 + 31 * 86400e3), null, 'vencida a los 30 días');
  assert.equal(readSession(secret, 'basura', T0), null);
  assert.deepEqual(parseCookies('a=1; im_sesion=xyz.abc ; b = 2'), { a: '1', im_sesion: 'xyz.abc', b: '2' });
  const c = sessionCookie(v, { secure: true });
  assert.match(c, /^im_sesion=[^;]+; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure$/);
  assert.match(sessionCookie('', {}), /^im_sesion=; Path=\/; Max-Age=0; HttpOnly; SameSite=Lax$/);
});

test('La IP: la primera pública detrás del proxy; las de redes locales no se preguntan', () => {
  assert.equal(normalizeIp('::ffff:181.10.2.3'), '181.10.2.3');
  assert.equal(normalizeIp('181.10.2.3:5555'), '181.10.2.3');
  assert.equal(normalizeIp('[2800:810::1]'), '2800:810::1');
  assert.equal(normalizeIp('999.1.1.1'), null);
  assert.equal(normalizeIp('hola'), null);
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.1.1', '100.70.0.1', '169.254.1.1', '::1', 'fd00::1', 'fe80::1', null]) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['181.10.2.3', '8.8.8.8', '172.32.0.1', '2800:810::1']) assert.equal(isPrivateIp(ip), false, ip);
  const req = (headers, remoteAddress = '127.0.0.1') => ({ headers, socket: { remoteAddress } });
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.0.0.1, 181.10.2.3, 190.1.1.1' })), '181.10.2.3');
  assert.equal(clientIp(req({})), '127.0.0.1');
  assert.equal(clientIp(req({}, '::ffff:200.1.2.3')), '200.1.2.3');
});

test('Dónde: por la IP con ip-api.com (una vez por IP, respetando su límite) y, si no, por la zona horaria', async () => {
  const z = placeFromZone('America/Buenos_Aires');
  assert.deepEqual({ ...z, lat: Math.round(z.lat), lon: Math.round(z.lon) },
    { clave: 'zona|AR|Buenos Aires', ciudad: 'Buenos Aires', region: '', pais: 'Argentina', cc: 'AR', lat: -35, lon: -58, fuente: 'zona' });
  assert.equal(placeFromZone('America/Argentina/Cordoba').ciudad, 'Cordoba');
  assert.equal(placeFromZone('America/Argentina/Buenos_Aires').clave, z.clave, 'el nombre viejo y el de ahora: el mismo lugar');
  assert.equal(placeFromZone('Etc/UTC'), null);
  assert.equal(placeFromZone('<script>'), null);

  let now = T0;
  const calls = [];
  let headers = { 'x-rl': '44', 'x-ttl': '60' };
  const fake = async url => {
    calls.push(url);
    return { ok: true, status: 200, headers: new Headers(headers),
      json: async () => ({ status: 'success', country: 'Argentina', countryCode: 'AR', regionName: 'Córdoba', city: 'Villa María', lat: -32.4075, lon: -63.2402 }) };
  };
  const ubicar = createLocator({ fetch: fake, now: () => now });
  const r = await ubicar({ ip: '181.10.2.3', zona: 'America/Buenos_Aires' });
  assert.equal(calls[0], 'http://ip-api.com/json/181.10.2.3?fields=status,message,country,countryCode,regionName,city,lat,lon&lang=es');
  assert.deepEqual(r, { lugar: { clave: 'ip|AR|Córdoba|Villa María', ciudad: 'Villa María', region: 'Córdoba', pais: 'Argentina', cc: 'AR', lat: -32.41, lon: -63.24, fuente: 'ip' }, reintentar: false });
  await ubicar({ ip: '181.10.2.3' });
  assert.equal(calls.length, 1, 'la misma IP no se vuelve a preguntar');
  const local = await ubicar({ ip: '192.168.0.9', zona: 'America/Buenos_Aires' });
  assert.equal(calls.length, 1, 'una IP local no sale a ningún lado');
  assert.equal(local.lugar.fuente, 'zona');
  assert.equal(local.reintentar, false);
  // El servicio dice que no quedan consultas: hasta que pase su espera, por la zona (y se reintenta después).
  headers = { 'x-rl': '0', 'x-ttl': '30' };
  await ubicar({ ip: '190.1.1.1' });
  const wait = await ubicar({ ip: '190.2.2.2', zona: 'Europe/Madrid' });
  assert.equal(calls.length, 2);
  assert.equal(wait.lugar.ciudad, 'Madrid');
  assert.equal(wait.reintentar, true);
  now += 31000;
  headers = { 'x-rl': '40', 'x-ttl': '60' };
  assert.equal((await ubicar({ ip: '190.2.2.2' })).lugar.fuente, 'ip');
  assert.equal(calls.length, 3);
  // Sin respuesta: por la zona.
  const down = createLocator({ fetch: async () => { throw new Error('sin red'); }, now: () => now });
  assert.equal((await down({ ip: '8.8.8.8', zona: 'America/Mexico_City' })).lugar.ciudad, 'Mexico City');
  // Sólo por la zona (sin servicio externo), o nada.
  const zonaOnly = createLocator({ fetch: () => assert.fail('no tiene que preguntar'), mode: 'zona' });
  assert.equal((await zonaOnly({ ip: '8.8.8.8', zona: 'Asia/Calcutta' })).lugar.ciudad, 'Calcutta');
  assert.deepEqual(await createLocator({ mode: 'no' })({ ip: '8.8.8.8', zona: 'Europe/Madrid' }), { lugar: null, reintentar: false });
});

test('El registro: gente al mismo tiempo, visitas, quiénes entraron y de dónde, por día y en la historia', async () => {
  const dir = tmp();
  try {
    let now = T0;
    const where = { 'America/Buenos_Aires': placeFromZone('America/Buenos_Aires'), 'Europe/Madrid': placeFromZone('Europe/Madrid') };
    const make = () => createRegistro({ dir, now: () => now, ubicar: async ({ zona }) => ({ lugar: where[zona] || null }) });
    let reg = make();
    const P = (sesion, visitante, extra = {}) => ({ sesion: `sesion-${sesion}`, visitante: `visitante-${visitante}`, zona: 'America/Buenos_Aires', ...extra });
    assert.equal(reg.ping({ sesion: 'x', visitante: 'visitante-1' }), false, 'ids raros');
    assert.equal(reg.ping(P('a', 1, { jugando: true, abierta: 120 }), { ip: '181.1.1.1' }), true);
    reg.ping(P('b', 2, { celular: true, zona: 'Europe/Madrid' }), { ip: '181.2.2.2' });
    reg.entrar({ sub: 'g-1', nombre: 'Ana Pérez', foto: 'https://lh3.googleusercontent.com/a/x' });
    reg.ping(P('c', 3, { jugando: true, visible: false }), { sub: 'g-1', ip: '181.3.3.3' });
    await reg.esperar();
    let inf = reg.informe();
    assert.equal(inf.hoy, '2026-12-28');
    assert.deepEqual([inf.vivo.enLaPagina, inf.vivo.jugando, inf.vivo.conCuenta, inf.vivo.celular], [3, 1, 1, 1]);
    assert.equal(inf.vivo.sesiones[0].segundos, 120, 'abierta: desde cuándo está la página');
    assert.deepEqual(inf.vivo.sesiones.map(s => s.nombre), [null, null, 'Ana Pérez']);
    assert.deepEqual(inf.vivo.sesiones.map(s => s.ip), ['181.1.1.1', '181.2.2.2', null], 'la IP, sólo de los que no entraron con Google');
    assert.deepEqual(inf.dia.sinCuenta.map(v => v.ip).sort(), ['181.1.1.1', '181.2.2.2']);
    assert.deepEqual(inf.dia.sinCuenta.find(v => v.ip === '181.2.2.2').celular, true);
    assert.deepEqual(inf.vivo.lugares.map(l => [l.ciudad, l.visitantes]), [['Buenos Aires', 2], ['Madrid', 1]]);
    assert.deepEqual([inf.dia.visitantes, inf.dia.conCuenta, inf.dia.celular, inf.dia.sesiones], [3, 1, 1, 3]);
    assert.deepEqual(inf.dia.pico, { n: 3, minuto: 720 });
    assert.deepEqual(inf.dia.serie, [[720, 3, 1]]);
    assert.equal(inf.dia.usuarios[0].nombre, 'Ana Pérez');
    assert.equal(inf.dia.usuarios[0].lugar.ciudad, 'Buenos Aires');

    // b y c dejan de avisar: a los 90 s, terminaron.
    now += 60000; reg.ping(P('a', 1, { jugando: true })); reg.tick();
    now += 60000; reg.ping(P('a', 1, { jugando: true })); reg.tick();
    inf = reg.informe();
    assert.equal(inf.vivo.enLaPagina, 1);
    assert.deepEqual(inf.dia.serie, [[720, 3, 1], [721, 3, 1], [722, 1, 1]]);
    assert.equal(inf.dia.sesiones, 3, 'dos terminadas y una abierta');
    assert.equal(inf.dia.usuarios[0].sesiones, 1);
    // Cerrar la página: termina en el momento.
    now += 30000; reg.ping(P('a', 1, { fin: true }));
    inf = reg.informe();
    assert.equal(inf.vivo.enLaPagina, 0);
    assert.equal(inf.dia.segundos, 120 + 150 + 0 + 0, 'a: 2 min antes de llegar + 150 s; b y c: un aviso');

    // Se guarda y se lee de nuevo; una visita abierta sigue después de reiniciar el servidor.
    reg.ping(P('d', 1));
    reg.guardar();
    reg = make();
    inf = reg.informe();
    assert.deepEqual([inf.dia.visitantes, inf.dia.conCuenta, inf.vivo.enLaPagina], [3, 1, 1]);
    assert.deepEqual(inf.dias.map(d => [d.dia, d.visitantes, d.pico]), [['2026-12-28', 3, 3]]);

    // A las 0:01 de Buenos Aires ya es otro día (las 3:01 UTC).
    now = Date.UTC(2026, 11, 29, 3, 1);
    reg.tick();
    reg.ping(P('e', 4), { sub: 'g-1' });
    await reg.esperar();
    inf = reg.informe();
    assert.equal(inf.hoy, '2026-12-29');
    assert.deepEqual([inf.dia.visitantes, inf.dia.conCuenta, inf.dia.serie[0][0]], [1, 1, 1]);
    assert.deepEqual(inf.dias.map(d => d.dia), ['2026-12-28', '2026-12-29']);
    assert.equal(inf.periodos['7'].visitantes, 4);
    assert.equal(inf.periodos.todo.conCuenta, 1);
    assert.deepEqual(inf.periodos['7'].pico, { n: 3, dia: '2026-12-28', minuto: 720 });
    assert.equal(inf.historia.usuarios[0].nombre, 'Ana Pérez');
    assert.equal(inf.historia.usuarios[0].ultimaDia, '2026-12-29');
    assert.deepEqual(inf.historia.lugares.map(l => [l.ciudad, l.visitantes]), [['Buenos Aires', 3], ['Madrid', 1]]);
    // Un día viejo, pedido.
    const ayer = reg.informe({ dia: '2026-12-28' });
    assert.deepEqual([ayer.dia.dia, ayer.dia.esHoy, ayer.dia.visitantes, ayer.dia.pico.n], ['2026-12-28', false, 3, 3]);
    assert.equal(reg.informe({ dia: '2027-05-01' }).dia.dia, '2026-12-29', 'un día que todavía no llegó: hoy');
    assert.equal(reg.informe({ dia: '../../x' }).dia.dia, '2026-12-29');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('La página Tráfico la ve sólo el administrador; los avisos y la sesión, sólo desde la misma página', async () => {
  const root = tmp();
  writeFileSync(join(root, 'index.html'), '<!doctype html>');
  writeFileSync(join(root, 'trafico.html'), '<!doctype html><title>Tráfico</title>');
  const datos = join(root, 'datos');
  const cuentas = {
    jefa: { sub: '1', email: 'Jefa@Example.com', email_verified: true, name: 'La Jefa', picture: 'https://lh3.googleusercontent.com/a/j' },
    otro: { sub: '2', email: 'otro@example.com', email_verified: true, name: 'Otro' },
    falsa: { sub: '3', email: 'jefa@example.com', email_verified: false, name: 'No verificada' },
  };
  const trafico = createTrafico({ dir: datos, admins: '"jefa@example.com", segunda@example.com', secreto: 'z'.repeat(40), ubicacion: 'no',
    verify: async tok => { if (cuentas[tok]) return cuentas[tok]; throw new Error('token malo'); } });
  const server = createServer(createApp({ root, trafico }));
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', ...headers }, body: JSON.stringify(body) });
  const enter = async tok => { const r = await post('/api/entrar', { credential: tok }); return { r, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  try {
    assert.equal(trafico.admins, 2);
    assert.equal((await fetch(`${base}/api/trafico`)).status, 404, 'sin sesión: no existe');
    const sinSesion = await fetch(`${base}/trafico.html`);
    assert.equal(sinSesion.status, 404);
    assert.match(await sinSesion.text(), /Página no encontrada/);
    assert.equal((await fetch(`${base}/TRAFICO.HTML`)).status, 404);
    assert.deepEqual(await (await fetch(`${base}/api/yo`)).json(), { sesion: false, admin: false });

    const otro = await enter('otro');
    assert.deepEqual([otro.r.status, otro.body], [200, { admin: false }]);
    assert.match(otro.r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    assert.equal((await fetch(`${base}/api/trafico`, { headers: { cookie: otro.cookie } })).status, 404);
    assert.equal((await fetch(`${base}/trafico.html`, { headers: { cookie: otro.cookie } })).status, 404);
    assert.doesNotMatch(decodeURIComponent(otro.cookie), /otro@example/, 'la cookie no lleva el correo');
    const falsa = await enter('falsa');
    assert.equal(falsa.body.admin, false, 'el correo del administrador sin verificar no alcanza');
    assert.equal((await enter('malo')).r.status, 401);

    const jefa = await enter('jefa');
    assert.deepEqual(jefa.body, { admin: true });
    const yo = await fetch(`${base}/api/yo`, { headers: { cookie: jefa.cookie } });
    assert.deepEqual(await yo.json(), { sesion: true, sub: '1', admin: true });
    assert.match(yo.headers.get('set-cookie'), /^im_sesion=/, 'la sesión se renueva');
    const pagina = await fetch(`${base}/trafico.html`, { headers: { cookie: jefa.cookie } });
    assert.deepEqual([pagina.status, await pagina.text()], [200, '<!doctype html><title>Tráfico</title>']);

    // Quien entró cuando su correo todavía no estaba en TRAFICO_ADMIN: con la lista nueva, ya es administrador.
    const despues = createTrafico({ dir: join(root, 'datos2'), admins: 'otro@example.com', secreto: 'z'.repeat(40), ubicacion: 'no' });
    assert.equal(despues.isAdminRequest({ headers: { cookie: otro.cookie } }), true);
    assert.equal(despues.isAdminRequest({ headers: { cookie: jefa.cookie } }), false);
    // Una cookie de antes, sin la marca del correo: /api/yo la cierra (la página vuelve a entrar sola).
    const vieja = `im_sesion=${signSession('z'.repeat(40), { sub: '2', adm: null })}`;
    const yoViejo = await fetch(`${base}/api/yo`, { headers: { cookie: vieja } });
    assert.deepEqual(await yoViejo.json(), { sesion: false, admin: false });
    assert.match(yoViejo.headers.get('set-cookie'), /Max-Age=0/);
    // La de antes del administrador (con su correo) sigue andando.
    const viejaJefa = `im_sesion=${signSession('z'.repeat(40), { sub: '1', adm: 'jefa@example.com' })}`;
    assert.equal((await fetch(`${base}/api/trafico`, { headers: { cookie: viejaJefa } })).status, 200);

    // Los avisos: desde la misma página sí; desde otra, no; y tienen que ser JSON.
    assert.equal((await post('/api/ping', { sesion: 'sesion-1', visitante: 'visitante-1', jugando: true }, { cookie: jefa.cookie })).status, 204);
    assert.equal((await post('/api/ping', { sesion: 'sesion-2', visitante: 'visitante-2' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
    assert.equal((await fetch(`${base}/api/ping`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
    assert.equal((await post('/api/entrar', { credential: 'jefa' }, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);

    const r = await fetch(`${base}/api/trafico`, { headers: { cookie: jefa.cookie } });
    assert.equal(r.status, 200);
    const inf = await r.json();
    assert.deepEqual([inf.vivo.enLaPagina, inf.vivo.jugando, inf.vivo.conCuenta], [1, 1, 1]);
    assert.equal(inf.vivo.sesiones[0].nombre, 'La Jefa');
    assert.equal(inf.historia.usuarios.length, 3);

    // Salir: la cookie vacía y vencida.
    assert.match((await post('/api/salir', {}, { cookie: jefa.cookie })).headers.get('set-cookie'), /^im_sesion=; Path=\/; Max-Age=0/);
    // Los datos del tráfico no se sirven aunque estén dentro de la carpeta del juego.
    trafico.cerrar();
    assert.equal(existsSync(join(datos, 'usuarios.json')), true);
    assert.equal((await fetch(`${base}/datos/usuarios.json`)).status, 404);
    assert.equal((await fetch(`${base}/datos/secreto`)).status, 404);
    assert.equal((await fetch(`${base}/index.html`)).status, 200);
    assert.equal(sameOrigin({ headers: { origin: 'http://otro.example', host: '127.0.0.1:8065' } }), false);
    assert.equal(sameOrigin({ headers: { origin: 'https://sitio.example', host: 'localhost:3000', 'x-forwarded-host': 'sitio.example' } }), true);
    assert.equal(sameOrigin({ headers: {} }), true);
  } finally {
    await new Promise(ok => server.close(ok));
    rmSync(root, { recursive: true, force: true });
  }
  // Sin tráfico (otro servidor), las rutas no existen: la página deja de avisar.
  const plainRoot = tmp();
  const plain = createServer(createApp({ root: plainRoot }));
  await new Promise(ok => plain.listen(0, '127.0.0.1', ok));
  try {
    const r = await fetch(`http://127.0.0.1:${plain.address().port}/api/ping`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 404);
  } finally {
    await new Promise(ok => plain.close(ok));
    rmSync(plainRoot, { recursive: true, force: true });
  }
});
