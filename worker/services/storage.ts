import {HTTPException} from 'hono/http-exception';
import type {Context} from 'hono';
import type {AppEnv,DriveFile,Env} from '../types';
import {database} from './workspace';
import type {DriveClient} from './drive-client';
type StorageRow={file_id:string;user_id:string;bytes:number;drive:number;name:string;at:number};
type Pending={id:string;user_id:string;bytes:number;drive:number;parent:string;name:string;expires:number};
const byteCount=(value:unknown,fallback=0)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:fallback;};
export const retainedBytes=(file:DriveFile,fallback=0)=>Math.max(byteCount(file.size,fallback),byteCount(file.quotaBytesUsed,0));
export async function storageUsage(env:Env,userId:string){
 const row=await database(env).prepare('SELECT COALESCE((SELECT SUM(bytes) FROM rin_storage_files WHERE user_id=?),0) AS used, COALESCE((SELECT SUM(bytes) FROM rin_storage_pending WHERE user_id=?),0) AS reserved').bind(userId,userId).first<{used:number;reserved:number}>();
 return row||{used:0,reserved:0};
}
// Reservations and committed file records use the same D1 database. The conditional INSERT
// prevents two parallel upload starts from both spending the remaining storage allowance.
export async function reserveStorage(c:Context<AppEnv>,client:DriveClient,parent:string,name:string,bytes:number){
 const member=c.get('member');if(!member||c.get('shareUpload'))return '';
 const id=crypto.randomUUID(),limit=member.policy?.storageBytes||0,d=database(c.env);
 const result=await d.prepare('INSERT INTO rin_storage_pending(id,user_id,bytes,drive,parent,name,expires) SELECT ?,?,?,?,?,?,? WHERE (?=0 OR COALESCE((SELECT SUM(bytes) FROM rin_storage_files WHERE user_id=?),0)+COALESCE((SELECT SUM(bytes) FROM rin_storage_pending WHERE user_id=?),0)+?<=?)').bind(id,member.id,bytes,client.index,parent,name,Date.now()+7*86400000,limit,member.id,member.id,bytes,limit).run();
 if(!result.meta.changes)throw new HTTPException(403,{message:'Your retained-storage quota has been reached.'});
 return id;
}
export async function releaseStorage(env:Env,id:string){if(id)await database(env).prepare('DELETE FROM rin_storage_pending WHERE id=?').bind(id).run();}
export async function finishStorage(env:Env,id:string,file:DriveFile,fallback:number){
 if(!env.USERS_DB)return;const d=env.USERS_DB,size=retainedBytes(file,fallback);
 // Atomic transfer of reserved bytes to retained bytes, idempotent if status is retried.
 if(id)await d.batch([d.prepare('INSERT INTO rin_storage_files(file_id,user_id,bytes,drive,name,at) SELECT ?,user_id,?,drive,?,? FROM rin_storage_pending WHERE id=? ON CONFLICT(file_id) DO UPDATE SET bytes=excluded.bytes,name=excluded.name,at=excluded.at').bind(file.id,size,file.name,Date.now(),id),d.prepare('INSERT OR IGNORE INTO rin_storage_receipts(id,file_id,expires) SELECT id,?,expires FROM rin_storage_pending WHERE id=?').bind(file.id,id),d.prepare('DELETE FROM rin_storage_pending WHERE id=?').bind(id)]);
 // An administrator may replace a member-owned file without changing its Drive ID.
 else await d.prepare('UPDATE rin_storage_files SET bytes=?,name=?,at=? WHERE file_id=?').bind(size,file.name,Date.now(),file.id).run();
}
export async function checkReservation(env:Env,id:string){
 if(!id)return;const d=database(env);
 const row=await d.prepare('SELECT id FROM rin_storage_pending WHERE id=? UNION ALL SELECT id FROM rin_storage_receipts WHERE id=? AND expires>? LIMIT 1').bind(id,id,Date.now()).first();
 if(!row)throw new HTTPException(410,{message:'This upload reservation is no longer available.'});
}
export async function forgetStorage(env:Env,id:string){if(env.USERS_DB)await env.USERS_DB.prepare('DELETE FROM rin_storage_files WHERE file_id=?').bind(id).run();}
export async function reconcileStorage(c:Context<AppEnv>,userId:string,after:string|null='',pendingAfter:string|null=''){
 const d=database(c.env),rows=after===null?[]:(await d.prepare('SELECT * FROM rin_storage_files WHERE user_id=? AND file_id>? ORDER BY file_id LIMIT 10').bind(userId,after).all<StorageRow>()).results;
 const pending=pendingAfter===null?[]:(await d.prepare('SELECT * FROM rin_storage_pending WHERE user_id=? AND expires<=? AND id>? ORDER BY id LIMIT 5').bind(userId,Date.now(),pendingAfter).all<Pending>()).results;
 let updated=0,removed=0,unresolved=0;
 for(const row of rows){
  const r=await c.get('drive').forDrive(row.drive).request('/files/'+row.file_id,{fields:'id,name,size,quotaBytesUsed,trashed'});
  if(r.status===404){await r.body?.cancel();await forgetStorage(c.env,row.file_id);removed++;continue;}
  if(!r.ok){await r.body?.cancel();unresolved++;continue;}
  const file=await r.json() as DriveFile;await finishStorage(c.env,'',file,row.bytes);updated++;
 }
 // A lost completion response can leave a reservation. The private appProperties marker
 // allows the administrator to recover the resulting file, even after the resumable session dies.
 for(const row of pending){
  const client=c.get('drive').forDrive(row.drive);
  const r=await client.request('/files',{q:"appProperties has { key='rinReservation' and value='"+row.id+"' }",corpora:'allDrives',includeItemsFromAllDrives:'true',fields:'incompleteSearch,nextPageToken,files(id,name,size,quotaBytesUsed)',pageSize:'2'});
  if(!r.ok){await r.body?.cancel();unresolved++;continue;}
  const page=await r.json() as {files?:DriveFile[];incompleteSearch?:boolean;nextPageToken?:string};
  if(page.incompleteSearch||page.nextPageToken||!page.files||page.files.length>1){unresolved++;continue;}
  if(page.files.length===1){await finishStorage(c.env,row.id,page.files[0],row.bytes);updated++;}
  else {await releaseStorage(c.env,row.id);removed++;}
 }
 return {updated,removed,unresolved,next:rows.length===10?rows.at(-1)!.file_id:null,pendingNext:pending.length===5?pending.at(-1)!.id:null,...await storageUsage(c.env,userId)};
}
