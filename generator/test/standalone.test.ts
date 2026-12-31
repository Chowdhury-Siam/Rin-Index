// Checks the pasteable single-file Worker template produced by `npm run build` (in generator/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fakeDrive } from '../../test/fake-drive';
import { configSource } from '../src/config-source';

const MARKER = '/*@@AMATERASU_CONFIG@@*/';
const built = 'dist/worker.template.js';
const ctx = { waitUntil() {}, passThroughOnException() {} };

async function load(config: Record<string, string>) {
  const source = readFileSync(built, 'utf8');
  assert.equal(source.split(MARKER + '{}').length, 2, 'config marker appears once');
  const file = join(mkdtempSync(join(tmpdir(), 'amaterasu-')), 'worker.mjs');
  writeFileSync(file, source.replace(MARKER + '{}', () => configSource(config)));
  return (await import(pathToFileURL(file).href)).default as { fetch(r: Request, env: object, c: object): Promise<Response> };
}

test('standalone worker serves the inlined UI, Drive API and honours dashboard overrides', { skip: !existsSync(built) && 'run npm run build first' }, async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const { ASSETS: _assets, ...config } = fake.env;
  const worker = await load(config as Record<string, string>);
  const get = (path: string, init?: RequestInit, env: object = {}) => worker.fetch(new Request('https://index.test' + path, init), env, ctx);

  for (const path of ['/', '/search', '/preview/some/file']) {
    const page = await get(path);
    assert.equal(page.status, 200, path);
    assert.match(page.headers.get('Content-Type')!, /text\/html/);
    assert.match(page.headers.get('Content-Security-Policy')!, /default-src 'self'/);
    assert.match(await page.text(), /<div id="app">/);
  }
  const html = await (await get('/')).text();
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)![1];
  const js = await get(script);
  assert.equal(js.status, 200); assert.match(js.headers.get('Content-Type')!, /javascript/);
  assert.match(js.headers.get('Cache-Control')!, /immutable/);
  assert.equal((await get(script, { headers: { 'If-None-Match': js.headers.get('ETag')! } })).status, 304);
  const css = await (await get(html.match(/href="(\/assets\/[^"]+\.css)"/)![1])).text();
  const font = await get(css.match(/url\("?(\/assets\/[^)"]+\.woff2)"?\)/)![1]);
  assert.equal(font.status, 200); assert.equal(font.headers.get('Content-Type'), 'font/woff2');
  assert.deepEqual([...new Uint8Array(await font.arrayBuffer()).slice(0, 4)], [0x77, 0x4f, 0x46, 0x32]); // "wOF2"
  assert.equal((await get('/assets/missing.js')).status, 404);
  assert.equal((await get('/api/missing')).status, 404);

  const listing = await get('/api/files?path=/Projects/');
  assert.equal(listing.status, 200); assert.equal((await listing.json() as any).files[0].id, 'file-a');
  const siteConfig = await (await get('/api/config')).json() as any;
  assert.equal(siteConfig.siteName, 'Test Index'); assert.equal(siteConfig.adminEnabled, true);
  // Dashboard Variables override embedded values; empty ones do not.
  const overridden = await (await get('/api/config', {}, { SITE_NAME: 'From Dashboard', ADMIN_PASSWORD: '' })).json() as any;
  assert.equal(overridden.siteName, 'From Dashboard'); assert.equal(overridden.adminEnabled, true);
});

test('standalone worker without embedded credentials asks for configuration', { skip: !existsSync(built) && 'run npm run build first' }, async () => {
  const worker = await load({});
  const response = await worker.fetch(new Request('https://index.test/api/files?path=/'), {}, ctx);
  assert.equal(response.status, 503);
  assert.equal((await worker.fetch(new Request('https://index.test/'), {}, ctx)).status, 200);
});

test('standalone admin sign-in survives the cookie round trip and enables uploads', { skip: !existsSync(built) && 'run npm run build first' }, async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const { ASSETS: _assets, ...config } = fake.env;
  const worker = await load(config as Record<string, string>);
  const get = (path: string, init?: RequestInit) => worker.fetch(new Request('https://index.test' + path, init), {}, ctx);
  assert.equal((await (await get('/api/config')).json() as any).admin, false);
  const login = await get('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'test-password' }) });
  assert.equal(login.status, 200);
  const Cookie = login.headers.get('Set-Cookie')!.split(';')[0];
  assert.equal((await (await get('/api/auth/session', { headers: { Cookie } })).json() as any).admin, true);
  const response = await get('/api/config', { headers: { Cookie } });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const signedIn = await response.json() as any;
  assert.equal(signedIn.admin, true); assert.equal(signedIn.readOnly, false);
  const upload = await get('/api/uploads/session', { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'signed-in.txt', size: 4, type: 'text/plain', path: '/' }) });
  assert.equal(upload.status, 200);
});
