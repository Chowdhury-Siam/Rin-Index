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
    run: async () => { if(/^SELECT\b/i.test(sql.trim()))return {results:sqlite.prepare(sql).all(...args),meta:{changes:0}};const r=sqlite.prepare(sql).run(...args); return {...r,meta:{changes:Number(r.changes)}}; }
  }; }
  return { sqlite, binding: { prepare, batch: async (statements: any[]) => { sqlite.exec('BEGIN'); try { const results = []; for (const item of statements) results.push(await item.run()); sqlite.exec('COMMIT'); return results; } catch(e){sqlite.exec('ROLLBACK');throw e;} } } as unknown as D1Database };
}
test('main administrator creates scoped users; permission edits and revocation are enforced', async t => {
  const fake = fakeDrive(); t.mock.method(globalThis, 'fetch', fake.fetcher);
  const { sqlite, binding } = database(), env: Env = {...fake.env, USERS_DB: binding};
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


test('workspace settings and protected shares are administrator-only; share limits and revocation hold', async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding};const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown)=>app.request('https://index.test'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},env);
 try{
  assert.equal((await call('/api/admin/workspace/dashboard')).status,401);
  assert.equal((await call('/api/admin/workspace/preferences','PUT',admin,{siteName:'Rin Test',theme:'amoled',accent:'#ae1133'})).status,200);
  const prefs=await (await call('/api/admin/workspace/preferences','GET',admin)).json() as any;assert.equal(prefs.preferences.siteName,'Rin Test');
  assert.equal((await call('/api/admin/shares')).status,401);
  const created=await call('/api/admin/shares','POST',admin,{fileId:'file-a',days:1,limit:1,password:'share-test'});
  assert.equal(created.status,200);const {token}=await created.json() as any;
  const download=(password:string)=>app.request('https://index.test/api/share/'+token,{method:'POST',body:new URLSearchParams({password})},env);
  assert.equal((await download('bad')).status,401);
  assert.equal((await download('share-test')).status,200);
  assert.equal((await download('share-test')).status,404);
  assert.equal((await call('/api/admin/shares/'+token,'DELETE',admin)).status,200);
  assert.equal((await download('share-test')).status,404);
 }finally{sqlite.close();}
});

test('custom account scope and daily upload reservation fail closed',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding};const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown)=>app.request('https://index.test'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},env);
 try{
 const created=await call('/api/admin/users','POST',admin,{username:'limited',password:'long-test-password',permissions:['upload'],policy:{maxFileBytes:524288,dailyBytes:524288}});assert.equal(created.status,201);
 const login=await call('/api/auth/viewer','POST','',{username:'limited',password:'long-test-password'});const member=login.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'large.bin',size:1048576})).status,403);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'first.bin',size:524288})).status,200);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'second.bin',size:262144})).status,403);
 }finally{sqlite.close();}
});

test('administrator may copy a small folder and replace an existing upload without changing its ID',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const env=fake.env,admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',body?:unknown)=>app.request('https://index.test'+path,{method,headers:{Cookie:admin,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},env);
 const copy=await call('/api/manage/copy','POST',{path:'/',id:'folder-a',to:'/',name:'Projects copy'});
 assert.equal(copy.status,201);const {item}=await copy.json() as any;
 assert.ok(fake.files.some(f=>f.name==='notes.md'&&f.parents?.includes(item.id)));
 const started=await call('/api/uploads/session','POST',{path:'/Projects/',name:'notes.md',size:0,overwrite:true});assert.equal(started.status,200);
 const {token}=await started.json() as any;
 const finish=await app.request('https://index.test/api/uploads/chunk',{method:'PUT',headers:{Cookie:admin,'X-Upload-Token':token,'Content-Range':'bytes */0','Content-Length':'0'},body:new Uint8Array()},env);
 assert.equal(finish.status,201);assert.equal((await finish.json() as any).file.id,'file-a');
 assert.equal(fake.files.filter(f=>f.name==='notes.md'&&f.parents?.includes('folder-a')).length,1);
});

test('read scopes prevent opening root and outside files; expired and revoked sessions lose access',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding};const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown)=>app.request('https://index.test'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})},env);
 try{
 const created=await call('/api/admin/users','POST',admin,{username:'scoped',password:'long-test-password',permissions:['upload'],policy:{folderIds:['folder-a'],restrictRead:true}});assert.equal(created.status,201);
 const {user}=await created.json() as any;
 const login=await call('/api/auth/viewer','POST','',{username:'scoped',password:'long-test-password'});const member=login.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
 assert.equal((await call('/api/files?path=/','GET',member)).status,403);
 assert.equal((await call('/api/files?path=/Projects/','GET',member)).status,200);
 assert.equal((await call('/api/raw/outside','GET',member)).status,404);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'root.bin',size:1})).status,403);
 assert.equal((await call('/api/admin/users/'+user.id+'/sessions','DELETE',admin)).status,200);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/Projects/',name:'root.bin',size:1})).status,401);
 assert.equal((await call('/api/admin/users/'+user.id,'PATCH',admin,{policy:{expires:Date.now()-1000}})).status,200);
 assert.equal((await call('/api/auth/viewer','POST','',{username:'scoped',password:'long-test-password'})).status,401);
 }finally{sqlite.close();}
});

test('folder and upload-only shares use isolated cookie sessions and reject escaped destinations',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding,INDEX_PUBLIC:'false'};
 const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown,headers:Record<string,string>={})=>app.request('https://index.test'+path,{method,headers:{...headers,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})},env);
 try{
  const created=await call('/api/admin/shares','POST',admin,{fileId:'folder-a',days:1,limit:1,password:'folder-test',mode:'folder'});assert.equal(created.status,200);
  const {token}=await created.json() as any,base='/api/share/'+token;
  assert.equal((await call(base+'/list')).status,401);
  assert.equal((await call(base+'/open','POST','',{password:'bad'})).status,401);
  const opened=await call(base+'/open','POST','',{password:'folder-test'});assert.equal(opened.status,200);
  const shareCookie=opened.headers.getSetCookie()[0].split(';')[0];assert.match(opened.headers.getSetCookie()[0],/HttpOnly/i);assert.match(opened.headers.getSetCookie()[0],/SameSite=Strict/i);
  const listing=await call(base+'/list','GET',shareCookie);assert.equal(listing.status,200);assert.deepEqual((await listing.json() as any).files.map((f:any)=>f.id),['file-a']);
  assert.equal((await call(base+'/list?id=root-id','GET',shareCookie)).status,404);
  assert.equal((await call('/api/files?path=/Projects/','GET',shareCookie)).status,401);
  assert.equal((await call(base+'/download/outside','GET',shareCookie)).status,404);
  assert.equal((await call(base+'/download/file-a','GET',shareCookie)).status,200);
  assert.equal((await call(base+'/download/file-a','GET',shareCookie)).status,404);
  assert.equal((await call(base+'/uploads/session','POST',shareCookie,{name:'x',size:1})).status,403);

  const upload=await call('/api/admin/shares','POST',admin,{fileId:'folder-a',days:1,limit:1,password:'upload-test',mode:'upload',maxFileBytes:262144});
  assert.equal(upload.status,200);const uploadToken=(await upload.json() as any).token,up='/api/share/'+uploadToken;
  const auth=await call(up+'/open','POST','',{password:'upload-test'});assert.equal(auth.status,200);const cookie=auth.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await call(up+'/list','GET',cookie)).status,403);
  assert.equal((await call(up+'/download/file-a','GET',cookie)).status,403);
  assert.equal((await call('/api/manage/folder','POST',cookie,{path:'/',name:'bad'})).status,401);
  assert.equal((await call(up+'/uploads/session','POST',cookie,{name:'large.bin',size:262145})).status,403);
  assert.equal((await call(up+'/uploads/session','POST',cookie,{name:'escape.bin',size:1,path:'/elsewhere/'})).status,403);
  assert.equal((await call(up+'/uploads/session','POST',cookie,{name:'replace.bin',size:1,overwrite:true})).status,403);
  const start=await call(up+'/uploads/session','POST',cookie,{name:'shared.bin',size:262144});assert.equal(start.status,200,await start.clone().text());const sealed=(await start.json() as any).token;
  assert.equal((await call('/api/uploads/status','GET',admin,undefined,{'X-Upload-Token':sealed})).status,410);
  assert.equal((await call(up+'/uploads/session','POST',cookie,{name:'another.bin',size:1})).status,404);
  const chunk=await app.request('https://index.test'+up+'/uploads/chunk',{method:'PUT',headers:{Cookie:cookie,'X-Upload-Token':sealed,'Content-Range':'bytes 0-262143/262144','Content-Length':'262144'},body:new Uint8Array(262144)},env);
  assert.equal(chunk.status,201,await chunk.clone().text());assert.ok(fake.files.some(f=>f.name==='shared.bin'&&f.parents?.includes('folder-a')));
  assert.equal((await call(up+'/uploads/status','GET',cookie,undefined,{'X-Upload-Token':sealed})).status,201);
  assert.equal((await call('/api/admin/shares/'+uploadToken,'DELETE',admin)).status,200);
  assert.equal((await call(up+'/uploads/status','GET',cookie,undefined,{'X-Upload-Token':sealed})).status,404);
 }finally{sqlite.close();}
});

test('retained storage reservations are atomic, completion is idempotent, and confirmed deletion frees allocation',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding};
 const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown,headers:Record<string,string>={})=>app.request('https://index.test'+path,{method,headers:{...headers,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})},env);
 try{
 const created=await call('/api/admin/users','POST',admin,{username:'quota-user',password:'long-test-password',permissions:['upload','trash','copy'],policy:{storageBytes:262144}});assert.equal(created.status,201);
 const {user}=await created.json() as any;
 const login=await call('/api/auth/viewer','POST','',{username:'quota-user',password:'long-test-password'});const member=login.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
 const requests=await Promise.all(['first.bin','second.bin'].map(name=>call('/api/uploads/session','POST',member,{path:'/',name,size:262144})));
 assert.deepEqual(requests.map(r=>r.status).sort(),[200,403]);
 const first=await requests.find(r=>r.status===200)!.json() as any;
 assert.equal(Number(sqlite.prepare('SELECT SUM(bytes) AS n FROM rin_storage_pending').get()!.n),262144);
 const chunk=await app.request('https://index.test/api/uploads/chunk',{method:'PUT',headers:{Cookie:member,'X-Upload-Token':first.token,'Content-Range':'bytes 0-262143/262144','Content-Length':'262144'},body:new Uint8Array(262144)},env);
 assert.equal(chunk.status,201,await chunk.clone().text());const {file}=await chunk.json() as any;
 assert.equal((await call('/api/uploads/status','GET',member,undefined,{'X-Upload-Token':first.token})).status,201);
 assert.equal(Number(sqlite.prepare('SELECT SUM(bytes) AS n FROM rin_storage_files').get()!.n),262144);
 assert.equal(Number(sqlite.prepare('SELECT count(*) AS n FROM rin_storage_pending').get()!.n),0);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'over.bin',size:1})).status,403);
 assert.equal((await call('/api/manage/copy','POST',member,{path:'/Projects/',id:'file-a',to:'/',name:'copy.md'})).status,403);
 assert.equal((await call('/api/manage/trash','POST',member,{path:'/',ids:[file.id]})).status,200);
 assert.equal((await call('/api/uploads/session','POST',member,{path:'/',name:'still-over.bin',size:1})).status,403);
 assert.equal((await call('/api/admin/workspace/trash/'+file.id,'POST',admin,{action:'delete'})).status,200);
 assert.equal(Number(sqlite.prepare('SELECT count(*) AS n FROM rin_storage_files').get()!.n),0);
 const reserved=await call('/api/uploads/session','POST',member,{path:'/',name:'cancel.bin',size:262144});assert.equal(reserved.status,200);
 const token=(await reserved.json() as any).token;
 assert.equal((await call('/api/uploads/session','DELETE',member,undefined,{'X-Upload-Token':token})).status,200);
 assert.equal(Number(sqlite.prepare('SELECT count(*) AS n FROM rin_storage_pending').get()!.n),0);
 assert.equal((await call('/api/admin/users/'+user.id+'/reconcile-storage','POST',admin,{})).status,200);
 }finally{sqlite.close();}
});

test('encrypted backup restores account policy and settings atomically, revokes sessions and rotates links',async t=>{
 const fake=fakeDrive();t.mock.method(globalThis,'fetch',fake.fetcher);
 const {sqlite,binding}=database(),env:Env={...fake.env,USERS_DB:binding};const admin='amaterasu_admin='+await signSession(env);
 const call=(path:string,method='GET',cookie='',body?:unknown)=>app.request('https://index.test'+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})},env);
 try{
  assert.equal((await call('/api/admin/workspace/backup','POST','',{passphrase:'backup-test-password'})).status,401);
  const created=await call('/api/admin/users','POST',admin,{username:'backup-user',password:'long-test-password',permissions:['upload'],policy:{storageBytes:123456}});assert.equal(created.status,201);
  const {user}=await created.json() as any;
  const login=await call('/api/auth/viewer','POST','',{username:'backup-user',password:'long-test-password'});const cookie=login.headers.getSetCookie().find(c=>c.startsWith('rin_member='))!.split(';')[0];
  const share=await call('/api/admin/shares','POST',admin,{fileId:'file-a',days:3,limit:0,password:'share-test'});const oldToken=(await share.json() as any).token;
  assert.equal((await call('/api/admin/workspace/preferences','PUT',admin,{siteName:'Restored Rin',language:'bn'})).status,200);
  const backup=await call('/api/admin/workspace/backup','POST',admin,{passphrase:'backup-test-password'});assert.equal(backup.status,200,await backup.clone().text());const envelope=await backup.json() as any;
  assert.equal(envelope.format,'rin-index-backup');assert.ok(!JSON.stringify(envelope).includes('backup-user'));assert.ok(!JSON.stringify(envelope).includes(oldToken));
  assert.equal((await call('/api/admin/workspace/preferences','PUT',admin,{siteName:'Modified'})).status,200);
  assert.equal((await call('/api/admin/users/'+user.id,'PATCH',admin,{enabled:false})).status,200);
  assert.equal((await call('/api/admin/workspace/restore','POST',admin,{passphrase:'wrong-password',backup:envelope,confirm:'RESTORE'})).status,400);
  assert.equal((await (await call('/api/admin/workspace/preferences','GET',admin)).json() as any).preferences.siteName,'Modified');
  const restore=await call('/api/admin/workspace/restore','POST',admin,{passphrase:'backup-test-password',backup:envelope,confirm:'RESTORE'});assert.equal(restore.status,200,await restore.clone().text());
  assert.equal((await (await call('/api/admin/workspace/preferences','GET',admin)).json() as any).preferences.language,'bn');
  assert.equal((await (await call('/api/admin/workspace/preferences','GET',admin)).json() as any).preferences.siteName,'Restored Rin');
  const list=(await (await call('/api/admin/users','GET',admin)).json() as any).users;assert.equal(list[0].policy.storageBytes,123456);assert.equal(list[0].enabled,true);
  assert.equal((await call('/api/uploads/session','POST',cookie,{path:'/',name:'bad',size:1})).status,401);
  assert.equal((await call('/api/auth/viewer','POST','',{username:'backup-user',password:'long-test-password'})).status,200);
  assert.equal((await call('/api/share/'+oldToken+'/open','POST','',{password:'share-test'})).status,404);
  const links=(await (await call('/api/admin/shares','GET',admin)).json() as any).shares;assert.equal(links.length,1);assert.notEqual(links[0].token,oldToken);
  assert.equal((await call('/api/share/'+links[0].token+'/open','POST','',{password:'share-test'})).status,200);
 }finally{sqlite.close();}
});
