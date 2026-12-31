import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build, transformSync } from 'esbuild';
import { compileModule } from 'svelte/compiler';
import type { PublicConfig } from '../shared/types';

test('session refresh ignores an older signed-out response and reports refresh failures', async t => {
  // Run the real rune-backed store without needing a browser or a live Google account.
  const output = await build({
    entryPoints: ['ui/src/lib/stores.svelte.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
    plugins: [{ name: 'svelte-runes', setup(builder) {
      builder.onLoad({ filter: /\.svelte\.ts$/ }, ({ path }) => ({ contents: compileModule(transformSync(readFileSync(path, 'utf8'), { loader: 'ts' }).code, { filename: path, generate: 'client' }).js.code }));
    } }]
  });
  for (const [name, value] of Object.entries({ location: { href: 'https://index.test/' }, document: { title: '', documentElement: { dataset: { scheme: 'dark' } } } })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => { if (original) Object.defineProperty(globalThis, name, original); else Reflect.deleteProperty(globalThis, name); });
  }
  const store = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64')) as {
    appState: { config: PublicConfig | null; configError: string };
    refreshConfig(): Promise<PublicConfig | undefined>;
  };
  const anonymous = { siteName: 'Test', admin: false } as PublicConfig;
  const authenticated = { ...anonymous, admin: true };
  let finishOld!: (response: Response) => void;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.cache, 'no-store', 'session-dependent config must bypass the browser cache');
    return ++calls === 1 ? new Promise<Response>(resolve => { finishOld = resolve; }) : Response.json(authenticated);
  });
  const old = store.refreshConfig();
  await store.refreshConfig();
  assert.equal(store.appState.config?.admin, true);
  finishOld(Response.json(anonymous));
  assert.equal((await old)?.admin, true, 'an overtaken refresh reports the newest session, so sign-in does not falsely fail');
  assert.equal(store.appState.config?.admin, true, 'a pre-login response must not hide administrator controls');

  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Drive unavailable.' }, { status: 502 }));
  assert.equal(await store.refreshConfig(), undefined);
  assert.equal(store.appState.configError, 'Drive unavailable.');

  calls = 0;
  t.mock.method(globalThis, 'fetch', async () => ++calls === 1 ? new Promise<Response>(resolve => { finishOld = resolve; }) : Response.json(anonymous));
  const beforeLogout = store.refreshConfig();
  assert.equal((await store.refreshConfig())?.admin, false);
  finishOld(Response.json(authenticated)); await beforeLogout;
  assert.equal(store.appState.config?.admin, false, 'a pre-logout response must not restore administrator controls');
  assert.equal(store.appState.configError, '');
});
