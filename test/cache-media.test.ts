import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { fakeDrive } from './fake-drive';
import { CacheStore, CACHE_TTL } from '../worker/services/cache-store';
import { signSession } from '../worker/middleware/auth';
test('cache entries expire after 30 seconds', async t => {
  let now = 1000; t.mock.method(Date, 'now', () => now);
  const cache = new CacheStore(); await cache.remember('key', async () => 'value');
  assert.equal(cache.get('key'), 'value'); now += CACHE_TTL;
  assert.equal(cache.get('key'), undefined);
});
test('thumbnail route retains hourly cache headers, while private indexes use private caching', async t => {
  const fake = fakeDrive(); fake.files.find(f => f.id === 'file-a')!.thumbnailLink = 'https://lh3.googleusercontent.com/test';
  t.mock.method(globalThis, 'fetch', (input: RequestInfo | URL, init?: RequestInit) => String(input).startsWith('https://lh3.googleusercontent.com/') ? Promise.resolve(new Response(new Uint8Array([1, 2]), { headers: { 'Content-Type': 'image/png' } })) : fake.fetcher(input, init));
  const response = await app.request('https://index.test/api/thumb/file-a', {}, fake.env);
  assert.equal(response.status, 200); assert.equal(response.headers.get('Cache-Control'), 'public, max-age=3600');
  fake.env.INDEX_PUBLIC = 'false'; fake.env.INDEX_PASSWORD = 'viewer-test';
  const privateResponse = await app.request('https://index.test/api/thumb/file-a', {}, fake.env);
  assert.equal(privateResponse.headers.get('Cache-Control'), 'private, max-age=3600');
  fake.env.PROTECT_FILE_LINK = 'true';
  assert.equal((await app.request('https://index.test/api/thumb/file-a', {}, fake.env)).status, 401);
});
test('protected private indexes and Basic viewer credentials remain compatible', async t => {
  const fake = fakeDrive(); fake.env.INDEX_PUBLIC = 'false'; fake.env.INDEX_PASSWORD = 'viewer-test'; t.mock.method(globalThis, 'fetch', fake.fetcher);
  assert.equal((await app.request('https://index.test/api/files', {}, fake.env)).status, 401);
  const headers = { Authorization: 'Basic ' + btoa('viewer:viewer-test') };
  assert.equal((await app.request('https://index.test/api/files', { headers }, fake.env)).status, 200);
  assert.equal((await app.request('https://index.test/api/manage/folder', { method: 'POST', headers }, fake.env)).status, 401);
});

test('public config reports the same privacy policy enforced by the viewer gate', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const headers = { Cookie: `amaterasu_admin=${await signSession(fake.env)}` };
  const config = async () => (await (await app.request('https://index.test/api/config', { headers }, fake.env)).json() as { public: boolean }).public;
  assert.equal(await config(), true);
  fake.env.INDEX_PASSWORD = 'viewer-test'; assert.equal(await config(), false);
  fake.env.INDEX_PUBLIC = 'true'; assert.equal(await config(), true);
  fake.env.INDEX_PUBLIC = 'false'; assert.equal(await config(), false);
});
