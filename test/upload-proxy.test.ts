import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { fakeDrive } from './fake-drive';
import { signSession } from '../worker/middleware/auth';
import { START_CHUNK, MAX_CHUNK } from '../shared/types';
test('upload tokens are opaque; chunk body streams unchanged in one subrequest with exact headers', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = `amaterasu_admin=${await signSession(fake.env)}`;
  const start = await app.request('https://index.test/api/uploads/session', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'upload.bin', size: START_CHUNK * 2, path: '/' }) }, fake.env);
  const session = await start.json() as any;
  assert.equal(start.status, 200); assert.ok(!JSON.stringify(session).includes('googleapis')); assert.equal(session.maxChunk, MAX_CHUNK);
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); } });
  const request = new Request('https://index.test/api/uploads/chunk', { method: 'PUT', headers: { Cookie: cookie, 'X-Upload-Token': session.token, 'Content-Length': String(START_CHUNK), 'Content-Range': `bytes 0-${START_CHUNK - 1}/${START_CHUNK * 2}` }, body: stream, duplex: 'half' } as RequestInit);
  const original = request.body; const before = fake.calls.length;
  const response = await app.fetch(request, fake.env);
  assert.equal(response.status, 308); assert.equal(fake.calls.length - before, 1);
  assert.equal(fake.calls.at(-1)!.init.body, original);
  assert.equal(new Headers(fake.calls.at(-1)!.init.headers).get('Content-Length'), String(START_CHUNK));
  assert.equal((await response.json() as any).committed, START_CHUNK);
  const tooBig = await app.request('https://index.test/api/uploads/chunk', { method: 'PUT', headers: { Cookie: cookie, 'X-Upload-Token': session.token, 'Content-Length': String(MAX_CHUNK + 1), 'Content-Range': 'invalid' } }, fake.env);
  assert.equal(tooBig.status, 413);
  const invalid = await app.request('https://index.test/api/uploads/chunk', { method: 'PUT', headers: { Cookie: cookie, 'X-Upload-Token': session.token + 'bad' } }, fake.env); assert.equal(invalid.status, 410);
});
test('read-only configuration refuses upload and management before mutation', async t => {
  const fake = fakeDrive(); fake.env.DRIVE_SCOPE = 'readonly'; t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = `amaterasu_admin=${await signSession(fake.env)}`;
  assert.equal((await app.request('https://index.test/api/uploads/session', { method: 'POST', headers: { Cookie: cookie } }, fake.env)).status, 403);
});

test('switching to read-only blocks a previously issued streaming upload without an upstream request', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = `amaterasu_admin=${await signSession(fake.env)}`;
  const start = await app.request('https://index.test/api/uploads/session', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'empty.txt', size: 0, path: '/' }) }, fake.env);
  const session = await start.json() as { token: string };
  fake.env.DRIVE_SCOPE = 'readonly'; const before = fake.calls.length;
  const response = await app.request('https://index.test/api/uploads/chunk', { method: 'PUT', headers: { Cookie: cookie, 'X-Upload-Token': session.token, 'Content-Length': '0', 'Content-Range': 'bytes */0' } }, fake.env);
  assert.equal(response.status, 403); assert.equal(fake.calls.length, before);
});

test('upload sessions cannot follow a different Google account after credential rotation', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = `amaterasu_admin=${await signSession(fake.env)}`;
  const start = await app.request('https://index.test/api/uploads/session', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'empty.txt', size: 0, path: '/' }) }, fake.env);
  const session = await start.json() as { token: string };
  fake.env.GOOGLE_REFRESH_TOKEN += '-another-account'; const before = fake.calls.length;
  const response = await app.request('https://index.test/api/uploads/status', { headers: { Cookie: cookie, 'X-Upload-Token': session.token } }, fake.env);
  assert.equal(response.status, 410); assert.equal(fake.calls.length, before);
});

test('the synthetic Drive keeps simultaneous upload sessions independent', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const cookie = `amaterasu_admin=${await signSession(fake.env)}`;
  const start = async (name: string, size: number) => (await app.request('https://index.test/api/uploads/session', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ name, size, path: '/' }) }, fake.env)).json() as Promise<{ token: string }>;
  const first = await start('first.txt', 3), second = await start('second.txt', 5);
  for (const [session, size, name] of [[first, 3, 'first.txt'], [second, 5, 'second.txt']] as const) {
    const response = await app.request('https://index.test/api/uploads/chunk', { method: 'PUT', headers: { Cookie: cookie, 'X-Upload-Token': session.token, 'Content-Length': String(size), 'Content-Range': `bytes 0-${size - 1}/${size}` }, body: new Uint8Array(size) }, fake.env);
    assert.equal(response.status, 201);
    assert.equal((await response.json() as { file: { name: string } }).file.name, name);
  }
});
