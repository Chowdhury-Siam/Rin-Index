import assert from 'node:assert/strict';
const base = process.argv[2] || 'http://127.0.0.1:8788';
for (const path of ['/', '/search', '/uploads', '/preview/example']) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200, path);
  assert.match(response.headers.get('Content-Type') || '', /text\/html/, path);
}
const unknown = await fetch(base + '/api/missing', { headers: { Accept: 'text/html' } });
assert.equal(unknown.status, 404);
assert.equal((await unknown.json() as { error: string }).error, 'Route not found.');
const denied = await fetch(base + '/api/manage/trash', { method: 'POST' }); assert.equal(denied.status, 401);
const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'local-fixture-only' }) });
assert.equal(login.status, 200);
const cookie = login.headers.get('Set-Cookie')!;
assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /Max-Age=28800/);
const session = await fetch(base + '/api/auth/session', { headers: { Cookie: cookie.split(';')[0] } });
assert.equal((await session.json() as { admin: boolean }).admin, true);
const crossSite = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Origin: 'https://other.test' } }); assert.equal(crossSite.status, 403);
const raw = await fetch(base + '/raw/missing'); assert.notEqual(raw.headers.get('Content-Type'), 'text/html');
console.log('PASS: workerd SPA assets, API precedence, auth cookies, CSRF and raw routing.');
