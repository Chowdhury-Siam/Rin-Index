import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import app from '../worker/index';
import { fakeDrive } from './fake-drive';
import { signSession } from '../worker/middleware/auth';
import type { Env } from '../worker/types';

function database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_managed_users.sql', import.meta.url), 'utf8'));
  function prepare(sql: string, args: any[] = []): any { return {
    bind: (...values: any[]) => prepare(sql, values),
    first: async () => sqlite.prepare(sql).get(...args) || null,
    all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
    run: async () => sqlite.prepare(sql).run(...args)
  }; }
  return { sqlite, binding: { prepare, batch: async (statements: any[]) => { sqlite.exec('BEGIN'); try { const results = []; for (const item of statements) results.push(await item.run()); sqlite.exec('COMMIT'); return results; } catch(e){sqlite.exec('ROLLBACK');throw e;} } } as unknown as D1Database };
}
test('main administrator creates scoped users; permission edits and revocation are enforced', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const { sqlite, binding } = database(), env: Env = {...fake.env, USERS_DB: binding, API_TOKEN:'api-test'};
  const admin = 'amaterasu_admin=' + await signSession(env);
  const call = (path: string, method='GET', cookie='', body?: unknown, headers: Record<string,string>={}) => app.request('https://index.test'+path,{ method, headers:{...headers, ...(cookie?{Cookie:cookie}:{}), ...(body?{'Content-Type':'application/json'}:{})}, ...(body?{body:JSON.stringify(body)}:{}) },env);
  try {
    assert.equal((await call('/api/admin/users')).status,401);
    assert.equal((await call('/api/admin/users','GET','',undefined,{Authorization:'Bearer api-test'})).status,401);
    const created = await call('/api/admin/users','POST',admin,{username:'editor',password:'long-test-password',permissions:['rename'],enabled:true});
    assert.equal(created.status,201);
    const {user} = await created.json() as any;
    assert.equal(user.password_hash,undefined);
    assert.notEqual(sqlite.prepare('SELECT password_hash FROM managed_users').get()!.password_hash,'long-test-password');
    assert.equal((await call('/api/auth/viewer','POST','',{username:'editor',password:'bad'})).status,401);
    const login = await call('/api/auth/viewer','POST','',{username:'editor',password:'long-test-password'});
    assert.equal(login.status,200);
    const member = login.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
    assert.ok(member);
    assert.equal((await call('/api/auth/session','GET',member)).status,200);
    assert.equal((await (await call('/api/auth/session','GET',member)).json() as any).admin,false);
    assert.equal((await call('/api/admin/users','GET',member)).status,401);
    assert.equal((await call('/api/uploads/session','POST',member)).status,403);
    assert.equal((await call('/api/manage/trash','POST',member)).status,403);
    assert.equal((await call('/api/manage/move','PATCH',member)).status,403);
    assert.equal((await call('/api/manage/folder','POST',member)).status,403);
    assert.equal((await call('/api/manage/rename','PATCH',member,{}, {Origin:'https://evil.test'})).status,403);
    assert.equal((await call('/api/manage/rename','PATCH',member,{path:'/Projects/',id:'file-a',name:'edited.md'})).status,200);
    assert.equal((await call('/api/admin/users/'+user.id,'PATCH',admin,{permissions:['upload']})).status,200);
    assert.equal((await call('/api/manage/rename','PATCH',member)).status,403);
    const started = await call('/api/uploads/session','POST',member,{name:'small.bin',size:262144,path:'/'});
    assert.equal(started.status,200);
    const {token} = await started.json() as any;
    assert.equal((await call('/api/uploads/status','GET',member,undefined,{'X-Upload-Token':token})).status,308);
    const second = await call('/api/admin/users','POST',admin,{username:'other',password:'long-test-password',permissions:['upload']});
    assert.equal(second.status,201);
    const secondLogin = await call('/api/auth/viewer','POST','',{username:'other',password:'long-test-password'});
    const other = secondLogin.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
    assert.equal((await call('/api/uploads/status','GET',other,undefined,{'X-Upload-Token':token})).status,410);
    assert.equal((await call('/api/admin/users/'+user.id,'PATCH',admin,{enabled:false})).status,200);
    assert.equal((await call('/api/uploads/session','POST',member)).status,401);
    assert.equal((await call('/api/admin/users/'+user.id,'DELETE',admin)).status,200);
  } finally { sqlite.close(); }
});

