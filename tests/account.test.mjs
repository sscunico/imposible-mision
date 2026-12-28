// La cuenta de Google (src/ui/account.js): del token del botón oficial de Google se toma quién es (sólo si es de
// Google, para esta página y no está vencido; el correo no se guarda), en 127.0.0.1 se avisa que hay que abrirlo en
// localhost (la dirección que se autoriza) y el servidor da el Client ID en /api/config (tools/serve-app.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { decodeJwt, profileFromToken, localhostUrl } from '../src/ui/account.js';
import { createApp } from '../tools/serve-app.mjs';

const b64url = obj => Buffer.from(JSON.stringify(obj)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = payload => `${b64url({ alg: 'RS256', typ: 'JWT' })}.${b64url(payload)}.firma`;
const NOW = Date.UTC(2026, 11, 28, 12, 0, 0);
const GOOD = { iss: 'https://accounts.google.com', aud: 'cliente-123', sub: '1098765', name: 'Agente Cuatro Cinco',
  given_name: 'Agente', picture: 'https://lh3.googleusercontent.com/a/foto', exp: NOW / 1000 + 3600 };

test('El token de Google: nombre, foto y cuenta (con acentos); el correo no se guarda', () => {
  assert.deepEqual(decodeJwt(token({ a: 1, n: 'Ñandú' })), { a: 1, n: 'Ñandú' });
  const p = profileFromToken(token({ ...GOOD, email: 'alguien@example.com', name: 'José Pérez', given_name: 'José' }), 'cliente-123', NOW);
  assert.deepEqual(p, { sub: '1098765', name: 'José Pérez', first: 'José', picture: GOOD.picture });
  assert.equal('email' in p, false);
  assert.equal(profileFromToken(token({ ...GOOD, iss: 'accounts.google.com', picture: undefined }), 'cliente-123', NOW).picture, null);
});

test('El token tiene que ser de Google, para esta página y vigente', () => {
  assert.throws(() => profileFromToken(token({ ...GOOD, aud: 'otra' }), 'cliente-123', NOW), /otra aplicación/);
  assert.throws(() => profileFromToken(token({ ...GOOD, iss: 'https://malo.example' }), 'cliente-123', NOW), /no es de Google/);
  assert.throws(() => profileFromToken(token({ ...GOOD, exp: NOW / 1000 - 3600 }), 'cliente-123', NOW), /vencido/);
  assert.throws(() => profileFromToken(token({ ...GOOD, sub: undefined }), 'cliente-123', NOW), /cuenta/);
  assert.throws(() => profileFromToken('basura', 'cliente-123', NOW), /token/);
});

test('En 127.0.0.1 se avisa que hay que abrir la misma página en localhost; en las demás direcciones, nada', () => {
  const at = href => { const u = new URL(href); return { protocol: u.protocol, hostname: u.hostname, port: u.port, pathname: u.pathname, search: u.search, hash: u.hash }; };
  assert.equal(localhostUrl(at('http://127.0.0.1:8065/index.html?autostart#x')), 'http://localhost:8065/index.html?autostart#x');
  assert.equal(localhostUrl(at('http://[::1]:8065/')), 'http://localhost:8065/');
  assert.equal(localhostUrl(at('http://localhost:8065/')), null);
  assert.equal(localhostUrl(at('https://juego.example.com/')), null);
  assert.equal(localhostUrl({ protocol: 'file:', hostname: '', port: '', pathname: '/C:/juego/index.html', search: '', hash: '' }), null);
});

test('El servidor da el Client ID de Google en /api/config (o null si no está configurado)', async () => {
  const port = 20000 + Math.floor(Math.random() * 2000);
  const server = createServer(createApp({ port }));
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  const before = process.env.GOOGLE_CLIENT_ID;
  try {
    delete process.env.GOOGLE_CLIENT_ID;
    assert.deepEqual(await (await fetch(`http://127.0.0.1:${port}/api/config`)).json(), { googleClientId: null });
    process.env.GOOGLE_CLIENT_ID = ' 123-abc.apps.googleusercontent.com ';
    const r = await fetch(`http://127.0.0.1:${port}/api/config`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { googleClientId: '123-abc.apps.googleusercontent.com' });
  } finally {
    if (before === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = before;
    await new Promise(ok => server.close(ok));
  }
});
