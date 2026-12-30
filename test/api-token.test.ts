import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { signSession } from '../worker/middleware/auth';
import { fakeDrive } from './fake-drive';
import { CHUNK_UNIT, START_CHUNK, MAX_CHUNK } from '../shared/types';

const origin = 'https://index.test';
const secret = 'test-automation-secret';
const bearer = { Authorization: 'Bearer ' + secret };
const create = { method: 'POST', headers: { ...bearer, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'automation.bin', size: CHUNK_UNIT + 3, path: '/' }) };

test('Bearer can create, stream, query, finish and cancel upload sessions without browser credentials', async t => {
  const fake = fakeDrive();
  fake.env.API_TOKEN = secret;
  fake.env.INDEX_PUBLIC = 'false';
  delete fake.env.ADMIN_PASSWORD; // No browser admin needs to exist.
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const start = await app.request(origin + '/api/uploads/session', create, fake.env);
  assert.equal(start.status, 200);
  assert.equal(start.headers.get('Set-Cookie'), null);
  const session = await start.json() as { token: string; total: number; chunkSize: number; maxChunk: number };
  assert.equal(session.total, CHUNK_UNIT + 3);
  assert.equal(session.chunkSize, START_CHUNK);
  assert.equal(session.maxChunk, MAX_CHUNK);
  assert.ok(!JSON.stringify(session).includes('googleapis'));
  const headers = { ...bearer, 'X-Upload-Token': session.token };
  const status = () => app.request(origin + '/api/uploads/status', { headers }, fake.env);
  const first = await status();
  assert.equal(first.status, 308);
  assert.deepEqual(await first.json(), { done: false, committed: 0 });
  const chunk = (start: number, end: number) => app.request(origin + '/api/uploads/chunk', {
    method: 'PUT', headers: { ...headers, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${session.total}` },
    body: new Uint8Array(end - start + 1)
  }, fake.env);
  const before = fake.calls.length;
  const partial = await chunk(0, CHUNK_UNIT - 1);
  assert.equal(partial.status, 308);
  assert.equal(fake.calls.length - before, 1);
  assert.deepEqual(await partial.json(), { done: false, committed: CHUNK_UNIT });
  assert.deepEqual(await (await status()).json(), { done: false, committed: CHUNK_UNIT });
  const final = await chunk(CHUNK_UNIT, CHUNK_UNIT + 2);
  assert.equal(final.status, 201);
  const result = await final.json() as { done: boolean; committed: number; file: { name: string; size: string } };
  assert.equal(result.done, true);
  assert.equal(result.committed, session.total);
  assert.equal(result.file.name, 'automation.bin');
  assert.equal(result.file.size, String(session.total));
  const list = await app.request(origin + '/api/files?path=/', { headers: bearer }, fake.env);
  assert.equal(list.status, 200);
  assert.ok((await list.json() as { files: { name: string }[] }).files.some(f => f.name === 'automation.bin'));
  const cancelStart = await app.request(origin + '/api/uploads/session', { ...create, body: JSON.stringify({ name: 'cancel.bin', size: 1, path: '/' }) }, fake.env);
  const cancelToken = (await cancelStart.json() as { token: string }).token;
  const cancel = await app.request(origin + '/api/uploads/session', { method: 'DELETE', headers: { ...bearer, 'X-Upload-Token': cancelToken } }, fake.env);
  assert.equal(cancel.status, 200);
  assert.deepEqual(await cancel.json(), { cancelled: true });
});

test('wrong, missing and unset Bearer secrets cannot authorize uploads or private files', async t => {
  const fake = fakeDrive();
  fake.env.API_TOKEN = secret;
  fake.env.INDEX_PUBLIC = 'false';
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const attempts = [
    { Authorization: 'Bearer wrong' },
    { Authorization: 'Bearer' },
    { Authorization: 'Bearer ' + secret + ', extra' },
    {}
  ];
  for (const headers of attempts) {
    assert.equal((await app.request(origin + '/api/uploads/session', { method: 'POST', headers }, fake.env)).status, 401);
    assert.equal((await app.request(origin + '/api/files?path=/', { headers }, fake.env)).status, 401);
  }
  delete fake.env.API_TOKEN;
  assert.equal((await app.request(origin + '/api/uploads/session', create, fake.env)).status, 401);
  assert.equal((await app.request(origin + '/api/files?path=/', { headers: bearer }, fake.env)).status, 401);
  assert.equal(fake.calls.length, 0);
});

test('Bearer admin is strictly route-scoped and does not grant other management or browser privileges', async t => {
  const fake = fakeDrive();
  fake.env.API_TOKEN = secret;
  fake.env.INDEX_PUBLIC = 'false';
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  for (const [method, path] of [
    ['POST', '/api/manage/trash'], ['PATCH', '/api/manage/rename'], ['POST', '/api/manage/folder'],
    ['DELETE', '/api/files?path=/notes.md'], ['HEAD', '/api/files?path=/'], ['GET', '/api/search?q=notes'],
    ['GET', '/api/uploads/../manage/trash'], ['GET', '/api/settings']
  ]) {
    assert.equal((await app.request(origin + path, { method, headers: bearer }, fake.env)).status, 401, path);
  }
  const session = await app.request(origin + '/api/auth/session', { headers: bearer }, fake.env);
  assert.equal((await session.json() as { admin: boolean }).admin, false);
  assert.equal(session.headers.get('Set-Cookie'), null);
  const config = await app.request(origin + '/api/config', { headers: bearer }, fake.env);
  const data = await config.json() as { admin: boolean; signInRequired: boolean };
  assert.equal(data.admin, false);
  assert.equal(data.signInRequired, true);
  assert.ok(!JSON.stringify(data).includes(secret));
  assert.equal(fake.calls.length, 0);
});

test('cookie-only login and same-origin checks are unchanged with or without API_TOKEN', async t => {
  const fake = fakeDrive();
  fake.env.INDEX_PUBLIC = 'false';
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = 'amaterasu_admin=' + await signSession(fake.env);
  for (const configured of [undefined, secret]) {
    fake.env.API_TOKEN = configured;
    const headers = { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' };
    const res = await app.request(origin + '/api/uploads/session', { ...create, headers, body: JSON.stringify({ name: 'cookie.bin', size: 1, path: '/' }) }, fake.env);
    assert.equal(res.status, 200);
    const before = fake.calls.length;
    for (const blocked of [
      { Cookie: cookie, Origin: 'https://evil.test' },
      { Cookie: cookie, 'Sec-Fetch-Site': 'cross-site' },
      { ...bearer, Cookie: cookie, Origin: 'https://evil.test' }
    ]) assert.equal((await app.request(origin + '/api/uploads/session', { method: 'POST', headers: blocked }, fake.env)).status, 403);
    assert.equal(fake.calls.length, before);
  }
});

test('public listing retains its existing access policy when the secret is absent', async t => {
  const fake = fakeDrive();
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  assert.equal((await app.request(origin + '/api/files?path=/', {}, fake.env)).status, 200);
  assert.equal((await app.request(origin + '/api/files?path=/', { headers: bearer }, fake.env)).status, 200);
  fake.env.API_TOKEN = secret;
  assert.equal((await app.request(origin + '/api/files?path=/', {}, fake.env)).status, 200);
  assert.equal((await app.request(origin + '/api/files?path=/', { headers: { Authorization: 'Bearer wrong' } }, fake.env)).status, 401);
});

test('rotating API_TOKEN rejects old tokens even with a valid sealed upload token', async t => {
  const fake = fakeDrive();
  fake.env.API_TOKEN = secret;
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const res = await app.request(origin + '/api/uploads/session', create, fake.env);
  const session = await res.json() as { token: string };
  fake.env.API_TOKEN = 'rotated-token';
  const before = fake.calls.length;
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: { ...bearer, 'X-Upload-Token': session.token } }, fake.env)).status, 401);
  assert.equal(fake.calls.length, before);
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: { Authorization: 'Bearer rotated-token', 'X-Upload-Token': session.token } }, fake.env)).status, 308);
});

test('Bearer preserves large-file session limits, sealed-token validation and read-only policy', async t => {
  const fake = fakeDrive();
  fake.env.API_TOKEN = secret;
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const size = 15 * 1024 ** 3;
  const res = await app.request(origin + '/api/uploads/session', {
    ...create, body: JSON.stringify({ name: 'large.bin', size, path: '/' })
  }, fake.env);
  assert.equal(res.status, 200);
  const session = await res.json() as { token: string; total: number; maxChunk: number };
  assert.equal(session.total, size);
  assert.ok(session.maxChunk >= 64 * 1024 ** 2);
  const before = fake.calls.length;
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: bearer }, fake.env)).status, 410);
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: { ...bearer, 'X-Upload-Token': session.token + 'invalid' } }, fake.env)).status, 410);
  fake.env.DRIVE_SCOPE = 'readonly';
  assert.equal((await app.request(origin + '/api/uploads/chunk', {
    method: 'PUT', headers: { ...bearer, 'X-Upload-Token': session.token }
  }, fake.env)).status, 403);
  assert.equal(fake.calls.length, before);
});
