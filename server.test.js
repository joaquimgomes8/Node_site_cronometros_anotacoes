const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createServer } = require('./server');

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test('serve a pagina de login na raiz e aceita query string', async () => {
  const response = await fetch(`${baseUrl}/?origem=teste`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.match(await response.text(), /Login - Workspace/);
});

test('nao expoe arquivos fora da lista publica', async () => {
  for (const pathname of ['/server.js', '/..%5c..%5cWindows%5cwin.ini', '/%2e%2e%2fserver.js']) {
    const response = await fetch(`${baseUrl}${pathname}`);
    assert.equal(response.status, 404, pathname);
  }
});

test('recusa metodos que nao sejam GET ou HEAD', async () => {
  const response = await fetch(`${baseUrl}/login.html`, { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
});

test('responde HEAD sem corpo', async () => {
  const response = await fetch(`${baseUrl}/style.css`, { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '');
});

test('healthz responde ok sem cache', async () => {
  const response = await fetch(`${baseUrl}/healthz`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('arquivo estatico tem ETag e responde 304 na revalidacao', async () => {
  const primeira = await fetch(`${baseUrl}/script.js`);
  assert.equal(primeira.status, 200);
  const etag = primeira.headers.get('etag');
  assert.ok(etag, 'ETag presente');
  assert.match(primeira.headers.get('cache-control'), /max-age=60/);
  const corpo = await primeira.text();
  assert.equal(Number(primeira.headers.get('content-length')), Buffer.byteLength(corpo));

  const segunda = await fetch(`${baseUrl}/script.js`, { headers: { 'If-None-Match': etag } });
  assert.equal(segunda.status, 304);
  assert.equal(await segunda.text(), '');
});

test('HTML revalida sempre (no-cache) mas com ETag', async () => {
  const response = await fetch(`${baseUrl}/login.html`);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  assert.ok(response.headers.get('etag'));
  await response.text();
});
