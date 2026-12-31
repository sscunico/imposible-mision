// El servidor (tools/serve-app.mjs) con los archivos: el navegador los guarda y pregunta si cambiaron (no-cache con
// ETag: si no cambiaron, un 304 sin el archivo), van de a pedazos, y la página Tráfico no la guarda nadie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../tools/serve-app.mjs';

async function serve(options) {
  const server = createServer(createApp(options));
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(ok => server.close(ok)) };
}

test('Los archivos: no-cache con ETag; sin cambios, 304 sin el archivo; al recompilar, el archivo nuevo', async () => {
  const root = mkdtempSync(join(tmpdir(), 'im-cache-'));
  try {
    mkdirSync(join(root, 'build'));
    const big = Buffer.alloc(5 * 1024 * 1024 + 123, 7);
    big.write('// app.js de prueba\n');
    writeFileSync(join(root, 'build', 'app.js'), big);
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>x</title>');
    const { base, close } = await serve({ root });
    try {
      const first = await fetch(`${base}/build/app.js`);
      assert.equal(first.status, 200);
      assert.equal(first.headers.get('cache-control'), 'no-cache');
      assert.equal(first.headers.get('content-type'), 'text/javascript; charset=utf-8');
      assert.equal(Number(first.headers.get('content-length')), big.length);
      const etag = first.headers.get('etag');
      assert.match(etag, /^W\/"[0-9a-f]+-[0-9a-f]+"$/);
      assert.ok(Buffer.from(await first.arrayBuffer()).equals(big), 'llega entero, de a pedazos');

      const again = await fetch(`${base}/build/app.js`, { headers: { 'If-None-Match': etag } });
      assert.equal(again.status, 304, 'sin cambios: no se baja de nuevo');
      assert.equal((await again.arrayBuffer()).byteLength, 0);
      assert.equal(again.headers.get('etag'), etag);
      assert.equal((await fetch(`${base}/build/app.js`, { headers: { 'If-None-Match': `"otra", ${etag}` } })).status, 304, 'en una lista');

      const head = await fetch(`${base}/build/app.js`, { method: 'HEAD' });
      assert.equal(head.status, 200);
      assert.equal(Number(head.headers.get('content-length')), big.length);

      // Recompilado: otro tamaño y otra fecha, otra marca.
      writeFileSync(join(root, 'build', 'app.js'), '// app.js nuevo\n');
      const later = new Date(Date.now() + 5000);
      utimesSync(join(root, 'build', 'app.js'), later, later);
      const fresh = await fetch(`${base}/build/app.js`, { headers: { 'If-None-Match': etag } });
      assert.equal(fresh.status, 200);
      assert.notEqual(fresh.headers.get('etag'), etag);
      assert.equal(await fresh.text(), '// app.js nuevo\n');

      // La carpeta da su index.html, con lo mismo.
      const page = await fetch(`${base}/`);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('cache-control'), 'no-cache');
      assert.equal((await fetch(`${base}/`, { headers: { 'If-None-Match': page.headers.get('etag') } })).status, 304);
      // Lo que no está, como antes.
      const missing = await fetch(`${base}/no-existe.js`);
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('cache-control'), 'no-store');
    } finally { await close(); }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('La página Tráfico: al administrador, sin guardarla en ningún lado (private, no-store); a los demás, no existe', async () => {
  const root = mkdtempSync(join(tmpdir(), 'im-cache-'));
  try {
    writeFileSync(join(root, 'trafico.html'), '<!doctype html><title>Tráfico</title>');
    const admin = await serve({ root, trafico: { isAdminRequest: () => true, handle: async () => false } });
    try {
      const res = await fetch(`${admin.base}/trafico.html`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
      assert.equal(res.headers.get('etag'), null);
    } finally { await admin.close(); }
    const visitor = await serve({ root, trafico: { isAdminRequest: () => false, handle: async () => false } });
    try { assert.equal((await fetch(`${visitor.base}/trafico.html`)).status, 404); } finally { await visitor.close(); }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
