import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { signSession } from '../worker/middleware/auth';
import { fakeDrive } from './fake-drive';
import { CHUNK_UNIT, START_CHUNK, MAX_CHUNK } from '../shared/types';

const origin = 'https://index.test';
test('administrator cookie can create, stream, query, finish and cancel upload sessions', async t => {
  const fake = fakeDrive();
  fake.env.INDEX_PUBLIC = 'false';
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = { Cookie: 'amaterasu_admin=' + await signSession(fake.env) };
  const create = { method: 'POST', headers: { ...cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'upload.bin', size: CHUNK_UNIT + 3, path: '/' }) };
  const start = await app.request(origin + '/api/uploads/session', create, fake.env);
  assert.equal(start.status, 200);
  assert.equal(start.headers.get('Set-Cookie'), null);
  const session = await start.json() as { token: string; total: number; chunkSize: number; maxChunk: number };
  assert.equal(session.total, CHUNK_UNIT + 3);
  assert.equal(session.chunkSize, START_CHUNK);
  assert.equal(session.maxChunk, MAX_CHUNK);
  assert.ok(!JSON.stringify(session).includes('googleapis'));
  const headers = { ...cookie, 'X-Upload-Token': session.token };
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
  assert.equal(result.file.name, 'upload.bin');
  assert.equal(result.file.size, String(session.total));
  const list = await app.request(origin + '/api/files?path=/', { headers: cookie }, fake.env);
  assert.equal(list.status, 200);
  assert.ok((await list.json() as { files: { name: string }[] }).files.some(f => f.name === 'upload.bin'));
  const cancelStart = await app.request(origin + '/api/uploads/session', { ...create, body: JSON.stringify({ name: 'cancel.bin', size: 1, path: '/' }) }, fake.env);
  const cancelToken = (await cancelStart.json() as { token: string }).token;
  const cancel = await app.request(origin + '/api/uploads/session', { method: 'DELETE', headers: { ...cookie, 'X-Upload-Token': cancelToken } }, fake.env);
  assert.equal(cancel.status, 200);
  assert.deepEqual(await cancel.json(), { cancelled: true });
});

test('obsolete Bearer credentials cannot grant access, including if an old Worker secret remains', async t => {
  const fake = fakeDrive();
  const env = { ...fake.env, INDEX_PUBLIC: 'false', API_TOKEN: 'obsolete-secret' };
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const headers = { Authorization: 'Bearer obsolete-secret' };
  for (const [method, path] of [['POST','/api/uploads/session'],['PUT','/api/uploads/chunk'],['GET','/api/uploads/status'],['DELETE','/api/uploads/session'],['GET','/api/files?path=/'],['GET','/api/admin/users']]) {
    assert.equal((await app.request(origin+path,{method,headers},env)).status,401);
  }
  assert.equal(fake.calls.length,0);
  assert.equal((await app.request(origin+'/api/files?path=/',{headers},{...env,INDEX_PUBLIC:'true'})).status,200);
});

test('administrator cookie preserves large-file session limits, sealed-token validation and read-only policy', async t => {
  const fake = fakeDrive();
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = { Cookie: 'amaterasu_admin=' + await signSession(fake.env) };
  const create = { method: 'POST', headers: { ...cookie, 'Content-Type': 'application/json' } };
  const size = 15 * 1024 ** 3;
  const res = await app.request(origin + '/api/uploads/session', {
    ...create, body: JSON.stringify({ name: 'large.bin', size, path: '/' })
  }, fake.env);
  assert.equal(res.status, 200);
  const session = await res.json() as { token: string; total: number; maxChunk: number };
  assert.equal(session.total, size);
  assert.ok(session.maxChunk >= 64 * 1024 ** 2);
  const before = fake.calls.length;
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: cookie }, fake.env)).status, 410);
  assert.equal((await app.request(origin + '/api/uploads/status', { headers: { ...cookie, 'X-Upload-Token': session.token + 'invalid' } }, fake.env)).status, 410);
  fake.env.DRIVE_SCOPE = 'readonly';
  assert.equal((await app.request(origin + '/api/uploads/chunk', {
    method: 'PUT', headers: { ...cookie, 'X-Upload-Token': session.token }
  }, fake.env)).status, 403);
  assert.equal(fake.calls.length, before);
});
