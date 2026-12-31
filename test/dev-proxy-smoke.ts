import assert from 'node:assert/strict';

// Run with Vite and test/serve-fixture.ts; never point this check at a real index.
for (const host of ['localhost', '127.0.0.1']) {
  const base = `http://${host}:5173`;
  const config = await (await fetch(base + '/api/config')).json() as { siteName: string };
  assert.ok(config.siteName.includes('local fixture'), 'Start the synthetic fixture before testing dev authentication.');
  const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'test-password' }) });
  assert.equal(login.status, 200, `Same-origin login through Vite at ${host}`);
  const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
  const logout = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Origin: base, Cookie: cookie } });
  assert.equal(logout.status, 200, `Same-origin logout through Vite at ${host}`);
  const denied = await fetch(base + '/api/auth/logout', { method: 'POST', headers: { Origin: 'https://evil.test', Cookie: cookie } });
  assert.equal(denied.status, 403, 'Cross-origin requests must still fail.');
}
console.log('PASS: localhost/127.0.0.1 dev authentication; cross-site writes remain blocked.');
