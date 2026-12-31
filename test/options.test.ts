import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import app from '../worker/index';
import { signSession } from '../worker/middleware/auth';
import { settings, safeLink, emailAllowed } from '../worker/settings';
import { fakeDrive } from './fake-drive';

const json = (body: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const cookieOf = (response: Response, name: string) => response.headers.getSetCookie().find(c => c.startsWith(name + '='))?.split(';')[0] || '';

test('service account keys sign a JWT assertion instead of using a refresh token', async t => {
  const fake = fakeDrive();
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  const env = { ...fake.env, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_REFRESH_TOKEN: '', DRIVE_SCOPE: 'readonly', GOOGLE_SERVICE_ACCOUNT: JSON.stringify({ client_email: 'index@project.iam.gserviceaccount.com', private_key: privateKey }) };
  t.mock.method(globalThis, 'fetch', fake.fetcher);
  const response = await app.request('https://index.test/api/files?path=/', {}, env);
  assert.equal(response.status, 200);
  const body = new URLSearchParams(String(fake.calls.find(c => c.url.hostname === 'oauth2.googleapis.com')!.init.body));
  assert.equal(body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const claims = JSON.parse(Buffer.from(body.get('assertion')!.split('.')[1], 'base64url').toString());
  assert.equal(claims.iss, 'index@project.iam.gserviceaccount.com');
  assert.equal(claims.scope, 'https://www.googleapis.com/auth/drive.readonly');
  const broken = await app.request('https://index.test/api/files?path=/', {}, { ...env, GOOGLE_SERVICE_ACCOUNT: '{"nope":1}' });
  assert.equal(broken.status, 503);
});

test('several drives are addressed by index, like Google Drive Index (/0:, /1:)', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const env = { ...fake.env, DRIVES: JSON.stringify([{ id: 'root', name: 'Main' }, { id: 'outside-root', name: 'Archive' }]) };
  const first = await (await app.request('https://index.test/api/files?path=/', {}, env)).json() as any;
  assert.equal(first.drive, 0); assert.equal(first.breadcrumbs[0].name, 'Main');
  const archive = await (await app.request('https://index.test/api/files?drive=1&path=/', {}, env)).json() as any;
  assert.deepEqual(archive.files.map((f: any) => f.id), ['outside']);
  assert.equal(archive.breadcrumbs[0].name, 'Archive'); assert.equal(archive.drive, 1);
  // Looking up by ID finds whichever drive holds the item.
  const located = await (await app.request('https://index.test/api/file/outside', {}, env)).json() as any;
  assert.deepEqual([located.drive, located.path], [1, '/private.txt']);
  const config = await (await app.request('https://index.test/api/config', {}, env)).json() as any;
  assert.deepEqual(config.drives, [{ name: 'Main' }, { name: 'Archive' }]);
  const search = await (await app.request('https://index.test/api/search?path=/&q=private', {}, env)).json() as any;
  assert.deepEqual(search.files, []);
  const search1 = await (await app.request('https://index.test/api/search?drive=1&path=/&q=private', {}, env)).json() as any;
  assert.deepEqual(search1.files.map((f: any) => f.id), ['outside']);
});

test('search everywhere queries each drive and is off unless enabled', async t => {
  const fake = fakeDrive();
  t.mock.method(globalThis, 'fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith('/files') && (url.searchParams.get('q') || '').includes("'me' in owners")) return Promise.resolve(Response.json({ files: fake.files.filter(f => f.name.includes('notes')) }));
    return fake.fetcher(input, init);
  });
  assert.equal((await app.request('https://index.test/api/search?scope=all&q=notes', {}, fake.env)).status, 403);
  const env = { ...fake.env, SEARCH_ALL_DRIVES: 'true' };
  const result = await (await app.request('https://index.test/api/search?scope=all&q=notes', {}, env)).json() as any;
  assert.deepEqual(result.files.map((f: any) => f.id), ['file-a']);
  assert.equal(result.everywhere, true);
});

test('viewer accounts use a sign-in page and cookie; removed accounts lose access', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const env = { ...fake.env, INDEX_USERS: JSON.stringify([{ username: 'ana', password: 'pw-1' }, { username: 'ben', password: 'pw-2' }]), SESSION_DAYS: '7' };
  const blocked = await app.request('https://index.test/api/files?path=/', {}, env);
  assert.equal(blocked.status, 401); assert.equal(blocked.headers.get('WWW-Authenticate'), null);
  assert.equal(((await blocked.json()) as any).signIn, true);
  // Pages still load so the app can show its sign-in screen; they carry no Drive data.
  assert.equal((await app.request('https://index.test/preview/file-a', {}, env)).status, 200);
  const config = await (await app.request('https://index.test/api/config', {}, env)).json() as any;
  assert.equal(config.signInRequired, true); assert.equal(config.signIn.password, true);
  assert.equal(fake.calls.filter(c => c.url.hostname === 'oauth2.googleapis.com').length, 0, 'signed-out config makes no Drive request');
  assert.equal((await app.request('https://index.test/api/auth/viewer', json({ username: 'ana', password: 'wrong' }), env)).status, 401);
  const login = await app.request('https://index.test/api/auth/viewer', json({ username: 'ben', password: 'pw-2' }), env);
  assert.equal(login.status, 200); assert.match(login.headers.get('Set-Cookie')!, /Max-Age=604800/);
  const cookie = cookieOf(login, 'amaterasu_viewer');
  assert.equal((await app.request('https://index.test/api/files?path=/', { headers: { Cookie: cookie } }, env)).status, 200);
  const session = await (await app.request('https://index.test/api/auth/session', { headers: { Cookie: cookie } }, env)).json() as any;
  assert.equal(session.viewer, 'ben');
  const without = { ...env, INDEX_USERS: JSON.stringify([{ username: 'ana', password: 'pw-1' }]) };
  assert.equal((await app.request('https://index.test/api/files?path=/', { headers: { Cookie: cookie } }, without)).status, 401);
  // Download managers can still authenticate file links with Basic auth.
  const protectedEnv = { ...env, PROTECT_FILE_LINK: 'true' };
  const raw = await app.request('https://index.test/api/raw/file-a', {}, protectedEnv);
  assert.equal(raw.status, 401); assert.match(raw.headers.get('WWW-Authenticate')!, /Basic/);
  assert.equal((await app.request('https://index.test/api/raw/file-a', { headers: { Authorization: 'Basic ' + btoa('ana:pw-1') } }, protectedEnv)).status, 200);
});

test('Google sign-in admits listed accounts and domains, and makes admin emails administrators', async t => {
  const fake = fakeDrive();
  let email = 'guest@example.com';
  t.mock.method(globalThis, 'fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.hostname === 'oauth2.googleapis.com' && String(init?.body).includes('authorization_code')) {
      const claims = { iss: 'https://accounts.google.com', aud: 'client-login', email, email_verified: true };
      return Promise.resolve(Response.json({ id_token: 'x.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.y' }));
    }
    return fake.fetcher(input, init);
  });
  const env = { ...fake.env, ADMIN_PASSWORD: '', GOOGLE_LOGIN: 'true', GOOGLE_LOGIN_USERS: '@example.com', ADMIN_EMAILS: 'boss@corp.test', LOGIN_CLIENT_ID: 'client-login', LOGIN_CLIENT_SECRET: 's' };
  async function signIn() {
    const start = await app.request('https://index.test/api/auth/google?to=/preview/file-a', {}, env);
    assert.equal(start.status, 302);
    const location = new URL(start.headers.get('Location')!);
    assert.equal(location.hostname, 'accounts.google.com');
    assert.equal(location.searchParams.get('redirect_uri'), 'https://index.test/api/auth/google/callback');
    const state = location.searchParams.get('state')!;
    return app.request(`https://index.test/api/auth/google/callback?code=c&state=${state}`, { headers: { Cookie: cookieOf(start, 'amaterasu_google_state') } }, env);
  }
  const guest = await signIn();
  assert.equal(guest.headers.get('Location'), '/preview/file-a');
  const viewer = cookieOf(guest, 'amaterasu_viewer');
  assert.ok(viewer); assert.equal(cookieOf(guest, 'amaterasu_admin'), '');
  assert.equal((await app.request('https://index.test/api/files?path=/', { headers: { Cookie: viewer } }, env)).status, 200);
  email = 'boss@corp.test';
  const boss = await signIn();
  const adminCookie = cookieOf(boss, 'amaterasu_admin');
  assert.ok(adminCookie);
  const config = await (await app.request('https://index.test/api/config', { headers: { Cookie: adminCookie } }, env)).json() as any;
  assert.equal(config.admin, true); assert.equal(config.adminEnabled, true);
  email = 'stranger@other.test';
  const denied = await signIn();
  assert.match(denied.headers.get('Location')!, /^\/login\?error=/);
  const forged = await app.request('https://index.test/api/auth/google/callback?code=c&state=forged', {}, env);
  assert.match(forged.headers.get('Location')!, /expired/);
  assert.equal(emailAllowed('A@Example.com', ['@example.com']), true);
  assert.equal(emailAllowed('a@notexample.com', ['@example.com']), false);
});

test('download domain links are signed download.aspx links that pass the gate on their own', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const env = { ...fake.env, DOWNLOAD_ORIGIN: 'https://dl.example.test/', INDEX_PASSWORD: 'v', PROTECT_FILE_LINK: 'true' };
  const viewer = { headers: { Authorization: 'Basic ' + btoa('viewer:v') } };
  const listing = await (await app.request('https://index.test/api/files?path=/Projects/', viewer, env)).json() as any;
  const link = new URL(listing.files[0].downloadUrl);
  assert.equal(link.origin + link.pathname, 'https://dl.example.test/download.aspx');
  assert.equal(link.searchParams.get('file'), 'file-a');
  assert.equal((await app.request('https://dl.example.test' + link.pathname + link.search, {}, env)).status, 200);
  const signature = link.searchParams.get('mac');
  assert.ok(signature);
  const tamperedLink = new URL(link);
  const differentDigit = signature[0] === '0' ? '1' : '0';
  tamperedLink.searchParams.set('mac', differentDigit + signature.slice(1));
  assert.equal((await app.request(tamperedLink.toString(), {}, env)).status, 401);
  assert.equal((await app.request('https://dl.example.test' + link.pathname + link.search.replace('file=file-a', 'file=outside'), {}, env)).status, 401, 'a signature only opens its own file');
});

test('video and audio downloads can be turned off without breaking playback', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  fake.files.find(f => f.id === 'file-a')!.mimeType = 'video/mp4';
  const env = { ...fake.env, DISABLE_VIDEO_DOWNLOAD: 'true' };
  assert.equal((await app.request('https://index.test/api/raw/file-a?download=1', {}, env)).status, 403);
  assert.equal((await app.request('https://index.test/api/raw/file-a', {}, env)).status, 200);
  const admin = { headers: { Cookie: `amaterasu_admin=${await signSession(env)}` } };
  assert.equal((await app.request('https://index.test/api/raw/file-a?download=1', admin, env)).status, 200);
});

test('display, theme and footer options reach the public config safely', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const env = { ...fake.env, DEFAULT_THEME: 'system', THEME_ACCENT: 'violet', SHOW_FILE_SIZE: 'false', SHOW_QUOTA: 'false', RENDER_README: 'true', FOOTER_TEXT: 'Acme', FOOTER_LINK: 'javascript:alert(1)', CONTACT_LINK: 'help@acme.test', SHOW_CREDIT: 'false' };
  const config = await (await app.request('https://index.test/api/config', {}, env)).json() as any;
  assert.equal(config.display.theme, 'system'); assert.equal(config.display.accent, 'violet');
  assert.equal(config.display.showSizes, false); assert.equal(config.display.renderReadme, true);
  assert.deepEqual(config.footer, { hidden: false, text: 'Acme', link: '', contact: 'mailto:help@acme.test', credit: false });
  assert.equal((await app.request('https://index.test/api/quota', {}, env)).status, 404);
  const listing = await (await app.request('https://index.test/api/files?path=/', {}, env)).json() as any;
  assert.equal(listing.files[0].folderSize, undefined, 'hidden sizes skip folder totals');
  assert.equal(safeLink('https://acme.test/x'), 'https://acme.test/x');
  assert.equal(settings({ ...env, SESSION_DAYS: '1000' }).sessionSeconds, 90 * 86400);
});

test('debug mode logs error details to the Worker log only', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const logged: string[] = []; t.mock.method(console, 'error', (line: string) => { logged.push(line); });
  const quiet = await app.request('https://index.test/api/file/missing-file', {}, fake.env);
  assert.equal(quiet.status, 404); assert.equal(logged.length, 0);
  const loud = await app.request('https://index.test/api/file/missing-file', {}, { ...fake.env, DEBUG: 'true' });
  assert.equal(loud.status, 404); assert.equal(logged.length, 1);
  assert.match(logged[0], /missing-file/);
  assert.doesNotMatch(await loud.text(), /stack|at /);
});
