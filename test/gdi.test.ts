// Google Drive Index compatibility: addresses, direct links, listing/search APIs, signed links and folder passwords.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { signSession } from '../worker/middleware/auth';
import { fakeDrive } from './fake-drive';

const post = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const cookieOf = (response: Response, prefix: string) => response.headers.getSetCookie().find(c => c.startsWith(prefix))?.split(';')[0] || '';

/** The fake Drive, plus whole-drive search (`'me' in owners`) and `.password` files that the base fake hides. */
function drive(password?: string) {
  const fake = fakeDrive();
  if (password) fake.files.push({ id: 'pw-file', name: '.password', mimeType: 'text/plain', parents: ['folder-a'] });
  const fetcher = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input instanceof Request ? input.url : input)), q = url.searchParams.get('q') || '';
    if (url.pathname.endsWith('/files') && q.includes("'me' in owners")) {
      const words = [...q.matchAll(/name contains '([^']*)'/g)].map(m => m[1]);
      return Promise.resolve(Response.json({ files: fake.files.filter(f => f.name !== '.password' && words.every(w => f.name.includes(w))) }));
    }
    if (url.pathname.endsWith('/files') && q.startsWith("name = '.password'")) return Promise.resolve(Response.json({ files: fake.files.filter(f => f.name === '.password' && (!q.includes(' in parents') || f.parents?.some(p => q.includes(`'${p}' in parents`)))) }));
    if (url.pathname.endsWith('/files/pw-file') && url.searchParams.get('alt') === 'media') return Promise.resolve(new Response(password + '\nignored second line'));
    return fake.fetcher(input, init);
  };
  return { fake, fetcher: fetcher as typeof fetch };
}

test('GDI addresses: pages, direct file links, previews and redirects', async t => {
  const { fake, fetcher } = drive(); t.mock.method(globalThis, 'fetch', fetcher);
  const env = fake.env;
  assert.equal(await (await app.request('https://index.test/0:/', {}, env)).text(), 'SPA');
  assert.equal(await (await app.request('https://index.test/0:/Projects/notes.md?a=view', {}, env)).text(), 'SPA');
  assert.equal((await app.request('https://index.test/0:', {}, env)).headers.get('Location'), '/0:/');
  assert.equal((await app.request('https://index.test/7:/', {}, env)).headers.get('Location'), '/0:/');
  const file = await app.request('https://index.test/0:/Projects/notes.md', {}, env);
  assert.equal(file.status, 200); assert.equal(await file.text(), 'content!');
  assert.match(file.headers.get('Content-Disposition')!, /^attachment; filename\*=UTF-8''notes\.md/);
  const inline = await app.request('https://index.test/0:/Projects/notes.md?inline=true', { headers: { Range: 'bytes=0-7' } }, env);
  assert.equal(inline.status, 206); assert.match(inline.headers.get('Content-Disposition')!, /^inline/);
  assert.equal(new Headers(fake.calls.at(-1)!.init.headers).get('Range'), 'bytes=0-7');
  assert.equal((await app.request('https://index.test/0:/Projects', {}, env)).headers.get('Location'), '/0:/Projects/');
  assert.equal((await app.request('https://index.test/0:/Projects/missing.txt', {}, env)).status, 404);
});

test('GDI listing, file, search, id2path and findpath APIs', async t => {
  const { fake, fetcher } = drive(); t.mock.method(globalThis, 'fetch', fetcher);
  const env = fake.env;
  const listing = await (await app.request('https://index.test/0:/Projects/', post({ page_token: '', page_index: 0 }), env)).json() as any;
  assert.equal(listing.curPageIndex, 0); assert.equal(listing.nextPageToken, null);
  const [entry] = listing.data.files;
  assert.equal(entry.name, 'notes.md'); assert.equal(entry.fileExtension, 'md');
  assert.match(entry.link, /^\/download\.aspx\?file=file-a&expiry=\d{13}&mac=[0-9a-f]{64}$/);
  assert.equal(await (await app.request('https://index.test' + entry.link, {}, env)).text(), 'content!');
  const form = new FormData(); form.set('page_index', '2');
  assert.equal(((await (await app.request('https://index.test/0:/Projects/', { method: 'POST', body: form }, env)).json()) as any).curPageIndex, 2);
  const single = await (await app.request('https://index.test/0:/Projects/notes.md', post({}), env)).json() as any;
  assert.equal(single.id, 'file-a');
  const search = await (await app.request('https://index.test/0:search', post({ q: "notes'" }), env)).json() as any;
  assert.deepEqual(search.data.files.map((f: any) => [f.id, f.rootIdx]), [['file-a', 0]]);
  assert.deepEqual(await (await app.request('https://index.test/0:search', post({ q: '' }), env)).json(), { nextPageToken: null, curPageIndex: 0, data: { files: [] } });
  assert.equal(await (await app.request('https://index.test/0:search?q=notes', {}, env)).text(), 'SPA');
  assert.deepEqual(await (await app.request('https://index.test/0:id2path', post({ id: 'file-a' }), env)).json(), { path: '/0:/Projects/notes.md' });
  const outside = await app.request('https://index.test/0:id2path', post({ id: 'outside' }), env);
  assert.equal(outside.status, 404); assert.deepEqual(await outside.json(), { path: null });
  assert.equal((await app.request('https://index.test/0:findpath?id=file-a&view=true', {}, env)).headers.get('Location'), '/0:/Projects/notes.md?a=view');
  assert.equal((await app.request('https://index.test/findpath?id=folder-a', {}, env)).headers.get('Location'), '/0:/Projects/');
  assert.equal((await app.request('https://index.test/?driveid=file-a', {}, env)).headers.get('Location'), '/0:/Projects/notes.md');
  const fallback = await (await app.request('https://index.test/0:fallback', post({ id: 'folder-a', type: 'folder' }), env)).json() as any;
  assert.deepEqual(fallback.data.files.map((f: any) => f.id), ['file-a']);
  assert.equal(((await (await app.request('https://index.test/0:quota', {}, env)).json()) as any).storageQuota.limit, '15000000000');
});

test('download.aspx links expire, bind to their file and can bind to an IP', async t => {
  const { fake, fetcher } = drive(); t.mock.method(globalThis, 'fetch', fetcher);
  const env = { ...fake.env, LINK_IP_LOCK: 'true', LINK_EXPIRY_DAYS: '2' };
  const ip = (value: string) => ({ ...post({}), headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': value } });
  const { link } = await (await app.request('https://index.test/0:/Projects/notes.md', ip('1.2.3.4'), env)).json() as any;
  const expiry = Number(new URL('https://x' + link).searchParams.get('expiry'));
  assert.ok(expiry > Date.now() + 1.9 * 86_400_000 && expiry <= Date.now() + 2 * 86_400_000 + 3_600_000);
  assert.equal((await app.request('https://index.test' + link, { headers: { 'CF-Connecting-IP': '1.2.3.4' } }, env)).status, 200);
  assert.equal((await app.request('https://index.test' + link, { headers: { 'CF-Connecting-IP': '5.6.7.8' } }, env)).status, 401);
  const expired = link.replace(/expiry=\d+/, 'expiry=' + (Date.now() - 1000));
  assert.match(await (await app.request('https://index.test' + expired, {}, env)).text(), /Link expired/);
  // A private index with anonymous downloads turned off needs a sign-in for signed links too.
  const privateEnv = { ...fake.env, INDEX_PASSWORD: 'v', DISABLE_ANONYMOUS_DOWNLOAD: 'true' };
  const { link: privateLink } = await (await app.request('https://index.test/0:/Projects/notes.md', { ...post({}), headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa('viewer:v') } }, privateEnv)).json() as any;
  assert.equal((await app.request('https://index.test' + privateLink, {}, privateEnv)).status, 401);
  assert.equal((await app.request('https://index.test' + privateLink, {}, { ...privateEnv, DISABLE_ANONYMOUS_DOWNLOAD: '' })).status, 200);
});

test('folder passwords cover listings, subfolder files and direct links; admins pass', async t => {
  const { fake, fetcher } = drive('s3cret'); t.mock.method(globalThis, 'fetch', fetcher);
  const env = { ...fake.env, FOLDER_PASSWORDS: 'true' };
  const locked = await app.request('https://index.test/api/files?path=/Projects/', {}, env);
  assert.equal(locked.status, 401); assert.equal(((await locked.json()) as any).passwordRequired, true);
  assert.equal((await app.request('https://index.test/api/files?path=/', {}, env)).status, 200, 'the parent folder stays open');
  assert.deepEqual(await (await app.request('https://index.test/0:/Projects/', post({}), env)).json(), { error: { code: 401, message: 'password error.' } });
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', {}, env)).status, 401);
  assert.equal((await app.request('https://index.test/api/raw/file-a', {}, env)).status, 401);
  assert.equal((await app.request('https://index.test/0:/Projects/.password', {}, env)).status, 404, 'the password file itself is never served');
  assert.equal((await app.request('https://index.test/api/unlock', post({ path: '/Projects/', password: 'nope' }), env)).status, 401);
  const unlock = await app.request('https://index.test/api/unlock', post({ path: '/Projects/', password: 's3cret' }), env);
  assert.equal(unlock.status, 200);
  const cookie = cookieOf(unlock, 'amaterasu_fp_folder-a=');
  assert.ok(cookie);
  assert.equal((await app.request('https://index.test/api/files?path=/Projects/', { headers: { Cookie: cookie } }, env)).status, 200);
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', { headers: { Cookie: cookie } }, env)).status, 200);
  // GDI clients send the password with the listing request.
  assert.equal(((await (await app.request('https://index.test/0:/Projects/', post({ password: 's3cret' }), env)).json()) as any).data.files.length, 1);
  const admin = { headers: { Cookie: `amaterasu_admin=${await signSession(env)}` } };
  assert.equal((await app.request('https://index.test/api/files?path=/Projects/', admin, env)).status, 200);
  assert.equal((await app.request('https://index.test/api/files?path=/Projects/', {}, { ...env, FOLDER_PASSWORDS: '' })).status, 200, 'off unless enabled');
});

test('search never shows files from a locked folder, unless that folder was opened', async t => {
  const { fake, fetcher } = drive('s3cret'); t.mock.method(globalThis, 'fetch', fetcher);
  const env = { ...fake.env, FOLDER_PASSWORDS: 'true', DOWNLOAD_ORIGIN: 'https://index.test' };
  const names = async (url: string, init: RequestInit = {}) => ((await (await app.request('https://index.test' + url, init, env)).json()) as any).files.map((f: any) => f.name);
  assert.deepEqual(await names('/api/search?scope=drive&q=notes'), [], 'whole-drive search, which would also carry a signed link');
  assert.deepEqual(await names('/api/search?path=/&recursive=true&q=notes'), [], 'subfolder search from an open parent');
  assert.deepEqual(((await (await app.request('https://index.test/0:search', post({ q: 'notes' }), env)).json()) as any).data.files, [], 'GDI search');
  const cookie = cookieOf(await app.request('https://index.test/api/unlock', post({ path: '/Projects/', password: 's3cret' }), env), 'amaterasu_fp_folder-a=');
  assert.deepEqual(await names('/api/search?path=/Projects/&q=notes', { headers: { Cookie: cookie } }), ['notes.md'], 'inside the unlocked folder');
  const admin = { headers: { Cookie: `amaterasu_admin=${await signSession(env)}` } };
  assert.deepEqual(await names('/api/search?scope=drive&q=notes', admin), ['notes.md']);
  // Link lists and ID lookups must not reveal what a locked folder holds either.
  assert.doesNotMatch(await (await app.request('https://index.test/api/links?path=/', {}, env)).text(), /file-a/);
  assert.match(await (await app.request('https://index.test/api/links?path=/', admin, env)).text(), /file-a/);
  assert.equal((await app.request('https://index.test/findpath?id=file-a', {}, env)).status, 401);
  assert.equal((await app.request('https://index.test/0:id2path', post({ id: 'file-a' }), env)).status, 401);
  assert.equal((await app.request('https://index.test/findpath?id=file-a', { headers: { Cookie: cookie } }, env)).status, 302);
});

test('direct link protection, region blocks, private gate and logout', async t => {
  const { fake, fetcher } = drive(); t.mock.method(globalThis, 'fetch', fetcher);
  const protectedEnv = { ...fake.env, DIRECT_LINK_PROTECTION: 'true' };
  const hotlink = await app.request('https://index.test/0:/Projects/notes.md', { headers: { Referer: 'https://elsewhere.test/' } }, protectedEnv);
  assert.equal(hotlink.status, 401); assert.match(await hotlink.text(), /Continue/);
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', { headers: { 'Sec-Fetch-Site': 'same-origin' } }, protectedEnv)).status, 200);
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', { headers: { Referer: 'https://index.test/0:/Projects/' } }, protectedEnv)).status, 200);

  const blocked = new Request('https://index.test/0:/');
  Object.defineProperty(blocked, 'cf', { value: { country: 'xx', asn: 64500 } });
  const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as never;
  assert.equal((await app.fetch(blocked, { ...fake.env, BLOCKED_REGIONS: 'XX' }, ctx)).status, 403);
  assert.equal((await app.fetch(blocked, { ...fake.env, BLOCKED_ASNS: '64500' }, ctx)).status, 403);
  assert.equal((await app.fetch(blocked, fake.env, ctx)).status, 200);

  const privateEnv = { ...fake.env, INDEX_PASSWORD: 'v' };
  assert.equal((await app.request('https://index.test/0:/Projects/', {}, privateEnv)).status, 200, 'pages load so the sign-in screen can show');
  assert.equal((await app.request('https://index.test/0:/Projects/', post({}), privateEnv)).status, 401);
  assert.equal((await app.request('https://index.test/0:search', post({ q: 'notes' }), privateEnv)).status, 401);
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', {}, privateEnv)).status, 200, 'file links stay open unless protected');
  assert.equal((await app.request('https://index.test/0:/Projects/notes.md', {}, { ...privateEnv, PROTECT_FILE_LINK: 'true' })).status, 401);

  const logout = await app.request('https://index.test/logout', {}, privateEnv);
  assert.equal(logout.headers.get('Location'), '/login');
  assert.match(logout.headers.getSetCookie().join(';'), /amaterasu_admin=;.*Max-Age=0/);
});

test('same-named folders and files stay reachable (GDI only ever opens the first)', async t => {
  const { fake, fetcher } = drive(); t.mock.method(globalThis, 'fetch', fetcher);
  const FOLDER = 'application/vnd.google-apps.folder';
  fake.files.push(
    { id: 'movies-old', name: 'Movies', mimeType: FOLDER, parents: ['root-id'] },
    { id: 'movies-new', name: 'Movies', mimeType: FOLDER, parents: ['root-id'] },
    { id: 'old-file', name: 'old.txt', mimeType: 'text/plain', size: '1', parents: ['movies-old'] },
    { id: 'action', name: 'Action', mimeType: FOLDER, parents: ['movies-new'] },
    { id: 'clip', name: 'clip.mp4', mimeType: 'video/mp4', size: '8', parents: ['action'] },
    { id: 'twin-1', name: 'same.txt', mimeType: 'text/plain', size: '1', parents: ['movies-old'] },
    { id: 'twin-2', name: 'same.txt', mimeType: 'text/plain', size: '1', parents: ['movies-old'] }
  );
  const env = fake.env;
  const top = await (await app.request('https://index.test/api/files?path=/', {}, env)).json() as any;
  assert.deepEqual(top.files.filter((f: any) => f.name === 'Movies').map((f: any) => f.duplicate), [true, true]);
  // Without a hint the first folder opens, as in Google Drive Index — no more "two folders share this name" error.
  const first = await app.request('https://index.test/api/files?path=/Movies/', {}, env);
  assert.equal(first.status, 200); assert.equal(((await first.json()) as any).folder.id, 'movies-old');
  const second = await (await app.request('https://index.test/api/files?path=/Movies/&id=movies-new', {}, env)).json() as any;
  assert.equal(second.folder.id, 'movies-new'); assert.equal(second.breadcrumbs[1].duplicate, true);
  // A deeper path follows whichever twin actually contains it.
  const action = await (await app.request('https://index.test/api/files?path=/Movies/Action/', {}, env)).json() as any;
  assert.deepEqual([action.folder.id, action.breadcrumbs[1].id], ['action', 'movies-new']);
  assert.equal((await app.request('https://index.test/0:/Movies/Action/clip.mp4', {}, env)).status, 200);
  const twins = await (await app.request('https://index.test/api/files?path=/Movies/', {}, env)).json() as any;
  assert.deepEqual(twins.files.filter((f: any) => f.name === 'same.txt').map((f: any) => f.duplicate), [true, true]);
  const picked = await (await app.request('https://index.test/api/item?path=/Movies/same.txt&id=twin-2', {}, env)).json() as any;
  assert.equal(picked.file.id, 'twin-2');
  const wrong = await (await app.request('https://index.test/api/item?path=/Movies/same.txt&id=clip', {}, env)).json() as any;
  assert.equal(wrong.file.id, 'twin-1', 'an ID from elsewhere is ignored');
  assert.equal(((await (await app.request('https://index.test/api/files?path=/Movies/&id=outside', {}, env)).json()) as any).folder.id, 'movies-old', 'IDs outside the index never open');
});
