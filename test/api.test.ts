import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../ui/src/lib/api';

test('a later batch failure preserves confirmed results and leaves unsent items unconfirmed', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    const { ids } = JSON.parse(String(init?.body)) as { ids: string[] };
    return calls === 1 ? Response.json({ results: ids.map(id => ({ id, ok: true })) }) : Response.json({ error: 'Drive unavailable.' }, { status: 503 });
  });
  const ids = Array.from({ length: 26 }, (_, index) => `file-${index}`);
  const results = await api.batch('trash', '/', ids);
  assert.equal(calls, 2);
  assert.equal(results.length, 26);
  assert.deepEqual(results.filter(result => result.ok).map(result => result.id), ids.slice(0, 12));
  assert.deepEqual(results.filter(result => !result.ok).map(result => result.id), ids.slice(12));
  assert.ok(results.slice(12).every(result => result.status === 503 && result.error?.includes('Drive unavailable')));
});
