import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { DriveClient, cleanPath } from '../worker/services/drive-client';
import { CacheStore } from '../worker/services/cache-store';
import { searchFilters } from '../worker/routes/drive';
import { fakeDrive } from './fake-drive';
import { FOLDER_MIME } from '../shared/types';
test('path resolution, root alias, listing sizes, quota and credential isolation', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const response = await app.request('https://index.test/api/files?path=/Projects/', {}, fake.env);
  assert.equal(response.status, 200); const data = await response.json() as any;
  assert.equal(data.folder.id, 'folder-a'); assert.equal(data.files[0].id, 'file-a'); assert.equal(data.totalSize, 8);
  assert.equal(data.breadcrumbs[0].id, 'root-id');
  const config = await (await app.request('https://index.test/api/config', {}, fake.env)).text();
  assert.ok(!config.includes('secret')); assert.equal(JSON.parse(config).readOnly, false);
  assert.equal((await app.request('https://index.test/api/quota', {}, fake.env)).status, 200);
});
test('file-ID routes cannot escape the configured root; range and ETag are forwarded', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  assert.equal((await app.request('https://index.test/api/raw/outside', {}, fake.env)).status, 404);
  const response = await app.request('https://index.test/api/raw/file-a', { headers: { Range: 'bytes=0-7', 'If-None-Match': 'old' } }, fake.env);
  assert.equal(response.status, 206); assert.equal(await response.text(), 'content!');
  const headers = new Headers(fake.calls.at(-1)!.init.headers);
  assert.equal(headers.get('Range'), 'bytes=0-7'); assert.equal(headers.get('If-None-Match'), 'old');
  assert.equal(response.headers.get('ETag'), 'test-etag'); assert.match(response.headers.get('Content-Security-Policy')!, /sandbox/);
});
test('scoped search supports names, types and postfiltered size (Drive has no size query)', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const response = await app.request('https://index.test/api/search?path=/Projects/&q=notes%20size:%3E1B', {}, fake.env);
  assert.equal((await response.json() as any).files.length, 1);
  assert.throws(() => searchFilters('type:invalid'));
  assert.throws(() => cleanPath('/%2e%2e/')); assert.throws(() => cleanPath('/%2foutside/'));
});
test('folder walk stops with unknown sizes after its 40-page budget', async t => {
  const fake = fakeDrive(); let pages = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/files?')) { pages++; return Response.json({ files: [], nextPageToken: 'more' }); }
    return fake.fetcher(input, init);
  });
  const client = new DriveClient(fake.env), files = [{ id: 'folder-a', name: 'Projects', mimeType: FOLDER_MIME }];
  await client.sizes(files);
  assert.equal(pages, 40); assert.equal((files[0] as any).folderSize, null); assert.ok(client.calls <= 48);
});
test('cache TTL, invalidation and in-flight stale read protection', async () => {
  const cache = new CacheStore(); let resolve!: (value: string) => void;
  const pending = cache.remember('listing', () => new Promise<string>(r => resolve = r));
  cache.invalidateFolder('folder'); resolve('old'); await pending;
  assert.equal(cache.get('listing'), undefined);
  await cache.remember('listing', async () => 'fresh'); assert.equal(cache.get('listing'), 'fresh');
  cache.invalidatePath('/'); assert.equal(cache.get('listing'), undefined);
});
test('repeated scoped searches reuse Drive pages and mutation invalidation discards them', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const url = 'https://index.test/api/search?path=/Projects/&q=notes';
  const first = await app.request(url, {}, fake.env);
  assert.equal(first.status, 200);
  const calls = fake.calls.length;
  const second = await app.request(url, {}, fake.env);
  assert.deepEqual(await second.json(), await first.json());
  assert.equal(fake.calls.length, calls);
  new DriveClient(fake.env).invalidateFolder('folder-a');
  await app.request(url, {}, fake.env);
  assert.ok(fake.calls.length > calls);
});

test('a folder-size walk started before a mutation cannot refill the invalidated size cache', async t => {
  const fake = fakeDrive(); let release!: () => void, started!: () => void;
  const pending = new Promise<void>(resolve => started = resolve), gate = new Promise<void>(resolve => release = resolve);
  let hold = true;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (hold && url.pathname.endsWith('/files') && url.searchParams.get('q')?.includes("'folder-a' in parents")) {
      hold = false; const snapshot = await fake.fetcher(input, init); started(); await gate; return snapshot;
    }
    return fake.fetcher(input, init);
  });
  const client = new DriveClient(fake.env);
  const walk = client.sizes([{ id: 'folder-a', name: 'Projects', mimeType: FOLDER_MIME }]);
  await pending;
  fake.files.push({ id: 'new-file', name: 'new.txt', mimeType: 'text/plain', parents: ['folder-a'], size: '4' });
  client.invalidateFolder('folder-a'); release(); await walk;
  const fresh = await new DriveClient(fake.env).sizes([{ id: 'folder-a', name: 'Projects', mimeType: FOLDER_MIME }]);
  assert.equal(fresh[0].folderSize, 12);
});

test('CSV exports use a CSV filename instead of the default Office extension', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  fake.files.push({ id: 'sheet', name: 'Budget', mimeType: 'application/vnd.google-apps.spreadsheet', parents: ['root-id'] });
  const response = await app.request('https://index.test/api/export/sheet?mimeType=text%2Fcsv', {}, fake.env);
  assert.equal(response.status, 200); assert.match(response.headers.get('Content-Disposition')!, /Budget\.csv$/);
  assert.match(response.headers.get('Content-Security-Policy')!, /sandbox/);
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => String(input).includes('/export') ? Response.json({ error: { message: 'internal detail' } }, { status: 403 }) : fake.fetcher(input, init));
  const failed = await app.request('https://index.test/api/export/sheet?mimeType=text%2Fcsv', {}, fake.env);
  assert.equal(failed.status, 502); assert.doesNotMatch(await failed.text(), /internal detail/);
});
test('PDFs are not sandboxed, so browsers can show them; other files are', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  fake.files.push({ id: 'manual', name: 'manual.pdf', mimeType: 'application/pdf', parents: ['root-id'] });
  const csp = (await app.request('https://index.test/api/raw/manual', {}, fake.env)).headers.get('Content-Security-Policy')!;
  assert.doesNotMatch(csp, /sandbox/); assert.match(csp, /default-src 'none'/);
});

test('the Google Workspace filter returns documents without folders or regular files', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  fake.files.push({ id: 'doc', name: 'Document', mimeType: 'application/vnd.google-apps.document', parents: ['root-id'] }, { id: 'text', name: 'Text', mimeType: 'text/plain', parents: ['root-id'] });
  const response = await app.request('https://index.test/api/search?type=document', {}, fake.env);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json() as { files: { id: string }[] }).files.map(file => file.id), ['doc']);
});
test('listings answer without walking folder sizes; /api/sizes adds them afterwards', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const listing = await (await app.request('https://index.test/api/files?path=/', {}, fake.env)).json() as any;
  const folder = listing.files.find((f: any) => f.id === 'folder-a');
  assert.equal(folder.folderSize, undefined, 'no folder walk before the files are shown');
  const listCalls = fake.calls.filter(c => c.url.pathname.endsWith('/files')).length;
  assert.ok(listCalls <= 2, `listing made ${listCalls} Drive list calls`);
  const sized = await (await app.request('https://index.test/api/sizes?path=/', {}, fake.env)).json() as any;
  assert.equal(sized.sizes['folder-a'], 8); assert.equal(sized.totalSize, 8);
  assert.deepEqual(await (await app.request('https://index.test/api/sizes?path=/', {}, { ...fake.env, SHOW_FILE_SIZE: 'false' })).json(), { sizes: {}, totalSize: null });
});
test('shortcuts, Forms and Sites stay out of listings and search, as in Google Drive Index', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  for (const [id, kind] of [['sc', 'shortcut'], ['fm', 'form'], ['st', 'site']]) fake.files.push({ id, name: 'notes ' + kind, mimeType: 'application/vnd.google-apps.' + kind, parents: ['folder-a'] });
  const names = async (url: string) => ((await (await app.request('https://index.test' + url, {}, fake.env)).json()) as any).files.map((f: any) => f.name);
  assert.deepEqual(await names('/api/files?path=/Projects/'), ['notes.md']);
  assert.deepEqual(await names('/api/search?path=/Projects/&q=notes'), ['notes.md']);
});
