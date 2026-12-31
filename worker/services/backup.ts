import {HTTPException} from 'hono/http-exception';
import type {Env} from '../types';
import {database,normalizePreferences} from './workspace';
import {validatePolicy} from './managed-users';
import {USER_PERMISSIONS} from '../../shared/types';
import {settings} from '../settings';

const VERSION=1,MAX_TABLE=1_500_000,MAX_PLAINTEXT=5_000_000,MAX_BODY=7_000_000,MAX_ROWS=10000;
const enc=new TextEncoder();
const tables={
 managed_users:['id','username','salt','password_hash','permissions','enabled'],
 rin_user_policy:['user_id','policy'],
 rin_activity:['id','at','actor','action','detail','bytes'],
 rin_trash:['id','name','mime','parent','drive','at','actor'],
 rin_preferences:['key','value'],
 rin_shares:['token','file_id','name','expires','salt','password_hash','limit_count','count','created'],
 rin_share_options:['token','mode','max_file_bytes'],
 rin_upload_budget:['id','user_id','day','bytes'],
 rin_folder_cover:['folder_id','image_id'],
 rin_storage_files:['file_id','user_id','bytes','drive','name','at'],
 rin_storage_pending:['id','user_id','bytes','drive','parent','name','expires'],
 rin_storage_receipts:['id','file_id','expires']
} as const;
type Table=keyof typeof tables;type Cell=string|number;type Row=Record<string,Cell>;type Snapshot=Record<Table,Row[]>;
type Envelope={format:'rin-index-backup';version:number;salt:string;iv:string;data:string};
const names=Object.keys(tables) as Table[];
const integers=new Set(['enabled','at','bytes','drive','expires','limit_count','count','created','max_file_bytes','day']);
const fail=(message:string,status=400)=>new HTTPException(status as 400|413,{message});
function encode(bytes:Uint8Array){let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
function decode(s:string){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function passphrase(value:unknown):string{if(typeof value!=='string'||value.length<12||value.length>256)throw fail('Backup passphrase must contain 12–256 characters.');return value;}
async function key(pass:string,salt:Uint8Array<ArrayBuffer>){
 const material=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function readBackupBody(req:Request){
 if(!/^application\/json\b/i.test(req.headers.get('Content-Type')||''))throw fail('Send application/json.');
 const reader=req.body?.getReader();if(!reader)throw fail('Send a backup request.');
 if(Number(req.headers.get('Content-Length')||0)>MAX_BODY)throw fail('Backup request is too large.',413);
 const chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
 try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>MAX_BODY)throw fail('Backup request is too large.',413);chunks.push(new Uint8Array(part.value));}}finally{await reader.cancel();}
 const buffer=new Uint8Array(size);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}
 try{const value=JSON.parse(new TextDecoder().decode(buffer));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value as {passphrase?:unknown;backup?:unknown;confirm?:unknown};}catch{throw fail('Invalid backup request.');}
}
function validateSnapshot(env:Env,value:unknown):Snapshot{
 if(!value||typeof value!=='object'||Array.isArray(value))throw fail('Invalid backup records.');
 const snapshot=value as Snapshot;
 if(Object.keys(snapshot).length!==names.length||Object.keys(snapshot).some(k=>!names.includes(k as Table)))throw fail('Backup schema is not supported.');
 let total=0;
 for(const table of names){
  const rows=snapshot[table],columns=tables[table] as readonly string[];
  if(!Array.isArray(rows)||rows.length>MAX_ROWS)throw fail('Backup table exceeds the browser restore limit.',413);
  const length=enc.encode(JSON.stringify(rows)).length;total+=length;if(length>MAX_TABLE||total>MAX_PLAINTEXT)throw fail('Backup exceeds the browser restore limit. Use the D1 SQL export for larger databases.',413);
  for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==columns.length||columns.some(col=>!(col in row)))throw fail('Invalid backup row.');
   for(const col of columns){const v=row[col];if(integers.has(col)?!Number.isSafeInteger(v)||Number(v)<0:typeof v!=='string'||v.length>16384)throw fail('Invalid backup field.');}
   const id=(v:Cell)=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
   for(const col of ['id','user_id','file_id','folder_id','image_id','parent'])if(col in row&&!id(row[col]))throw fail('Invalid backup identifier.');
   if(table==='managed_users'){
    const username=String(row.username);
    if(!/^[A-Za-z0-9_.-]{3,64}$/.test(username)||[env.ADMIN_USERNAME||'admin',...settings(env).viewers.map(v=>v.username)].some(u=>u.toLowerCase()===username.toLowerCase())||!/^([a-f0-9]{64})$/.test(String(row.salt))||!/^([a-f0-9]{64})$/.test(String(row.password_hash))||![0,1].includes(Number(row.enabled)))throw fail('Invalid or reserved account in backup.');
    let permissions:unknown;try{permissions=JSON.parse(String(row.permissions));}catch{throw fail('Invalid account permissions.');}if(!Array.isArray(permissions)||permissions.some(p=>!USER_PERMISSIONS.includes(p)))throw fail('Invalid account permissions.');
   }
   if(table==='rin_user_policy'){try{row.policy=JSON.stringify(validatePolicy(JSON.parse(String(row.policy))));}catch{throw fail('Invalid account policy.');}}
   if(table==='rin_preferences'){if(row.key!=='site')throw fail('Unknown preference key.');try{row.value=JSON.stringify(normalizePreferences(JSON.parse(String(row.value))));}catch{throw fail('Invalid site preferences.');}}
   if(table==='rin_shares'&&(!/^[A-Za-z0-9_-]{43}$/.test(String(row.token))||!/^[A-Za-z0-9_-]{43}$/.test(String(row.salt))||!/^([A-Za-z0-9_-]{43})?$/.test(String(row.password_hash))))throw fail('Invalid share record.');
   if(table==='rin_share_options'&&(!/^[A-Za-z0-9_-]{43}$/.test(String(row.token))||!['file','folder','upload'].includes(String(row.mode))||(row.mode==='upload'&&Number(row.max_file_bytes)<=0)))throw fail('Invalid share options.');
  }
 }
 return snapshot;
}
export async function createBackup(env:Env,password:unknown):Promise<Envelope>{
 const pass=passphrase(password),d=database(env);
 // D1 batch operations run together, preserving a consistent account/policy snapshot.
 const results=await d.batch<Row>(names.map(table=>d.prepare('SELECT '+tables[table].map(col=>'"'+col+'"').join(',')+' FROM '+table+' LIMIT '+(MAX_ROWS+1))));
 const data=Object.fromEntries(names.map((table,i)=>[table,results[i].results])) as Snapshot;
 const snapshot=validateSnapshot(env,data),raw=enc.encode(JSON.stringify(snapshot));
 if(raw.length>MAX_PLAINTEXT)throw fail('Backup exceeds the browser export limit. Use D1 SQL export.',413);
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('rin-index-backup-v1')},await key(pass,salt),raw);
 return {format:'rin-index-backup',version:VERSION,salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(cipher))};
}
export async function restoreBackup(env:Env,password:unknown,envelope:unknown,confirm:unknown){
 if(confirm!=='RESTORE')throw fail('Confirm the database replacement first.');
 const pass=passphrase(password),e=envelope as Envelope;
 if(!e||e.format!=='rin-index-backup'||e.version!==VERSION||typeof e.data!=='string'||e.data.length>MAX_BODY||typeof e.salt!=='string'||typeof e.iv!=='string')throw fail('Invalid encrypted backup.');
 let raw:unknown;
 try{const salt=decode(e.salt),iv=decode(e.iv),cipher=decode(e.data);if(salt.length!==16||iv.length!==12||cipher.length>MAX_PLAINTEXT+16)throw new Error();const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:enc.encode('rin-index-backup-v1')},await key(pass,salt),cipher);raw=JSON.parse(new TextDecoder().decode(plain));}catch{throw fail('Incorrect backup passphrase or damaged backup.');}
 const snapshot=validateSnapshot(env,raw);
 // Rotate restored share URLs so previously revoked or leaked capabilities cannot be resurrected.
 const tokens=new Map<string,string>();for(const row of snapshot.rin_shares){const token=encode(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');tokens.set(String(row.token),token);row.token=token;}
 for(const row of snapshot.rin_share_options){const token=tokens.get(String(row.token));if(!token)throw fail('Share options refer to a missing link.');row.token=token;}
 const d=database(env),statements=[d.prepare('DELETE FROM managed_sessions'),d.prepare('DELETE FROM rin_share_sessions'),...names.slice().reverse().map(table=>d.prepare('DELETE FROM '+table))];
 // One fixed SQL statement per table, with values only through bound JSON. D1 batch
 // rolls everything back on any constraint error instead of partially replacing data.
 for(const table of names){const cols=tables[table];if(!snapshot[table].length)continue;statements.push(d.prepare('INSERT INTO '+table+'('+cols.map(c=>'"'+c+'"').join(',')+') SELECT '+cols.map(c=>"json_extract(value,'$."+c+"')").join(',')+' FROM json_each(?)').bind(JSON.stringify(snapshot[table])));}
 try{await d.batch(statements);}catch{throw fail('Backup records conflict with the database schema; no data was replaced.');}
 return {ok:true,counts:Object.fromEntries(names.map(table=>[table,snapshot[table].length]))};
}
