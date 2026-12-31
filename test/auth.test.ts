import { test } from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index';
import { safeEqual, signSession, verifySession, SESSION_TTL } from '../worker/middleware/auth';
import { fakeDrive } from './fake-drive';
test('HMAC sessions reject tampering, expiry, excessive TTL and rotated credentials', async () => {
  const { env } = fakeDrive(), token = await signSession(env);
  assert.equal(await verifySession(env, token), true);
  assert.equal(await verifySession(env, token.slice(0, -2) + 'xx'), false);
  assert.equal(await verifySession(env, await signSession(env, Date.now() - 1000)), false);
  assert.equal(await verifySession(env, await signSession(env, Date.now() + (SESSION_TTL + 60) * 1000)), false);
  assert.equal(await verifySession({ ...env, ADMIN_PASSWORD: 'rotated' }, token), false);
  assert.equal(await safeEqual('password', 'password'), true);
  assert.equal(await safeEqual('password', 'password!'), false);
});
test('login sets secure HttpOnly 8-hour cookie; logout expires it', async () => {
  const { env } = fakeDrive();
  const response = await app.request('https://index.test/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'test-password' }) }, env);
  assert.equal(response.status, 200);
  const cookie = response.headers.get('Set-Cookie')!;
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=28800', 'Path=/']) assert.ok(cookie.includes(attribute));
  const logout = await app.request('https://index.test/api/auth/logout', { method: 'POST' }, env);
  assert.match(logout.headers.get('Set-Cookie')!, /Max-Age=0/);
});
test('auth and CSRF gates run before Drive or body work', async () => {
  const { env } = fakeDrive();
  assert.equal((await app.request('https://index.test/api/manage/trash', { method: 'POST' }, env)).status, 401);
  assert.equal((await app.request('https://index.test/api/auth/login', { method: 'POST', headers: { Origin: 'https://evil.test' } }, env)).status, 403);
  assert.equal((await app.request('https://index.test/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }, env)).status, 400);
});
test('password sign-in is rate limited per IP before the password is checked', async () => {
  const keys: string[] = [];
  const env = { ...fakeDrive().env, LOGIN_LIMITER: { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: keys.length <= 2 }; } } as RateLimit };
  const login = () => app.request('https://index.test/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify({ username: 'admin', password: 'wrong' }) }, env);
  assert.equal((await login()).status, 401);
  assert.equal((await login()).status, 401);
  assert.equal((await login()).status, 429);
  assert.deepEqual(keys, ['203.0.113.9', '203.0.113.9', '203.0.113.9']);
});
