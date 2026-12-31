import {HTTPException} from 'hono/http-exception';
import {getCookie} from 'hono/cookie';
import type {Context} from 'hono';
import type {AppEnv} from '../types';
import {settings} from '../settings';
import {database} from './workspace';
import {validId} from './drive-client';
import {FOLDER_MIME} from '../../shared/types';
export type ShareMode='file'|'folder'|'upload';
export type Share={token:string;file_id:string;name:string;expires:number;salt:string;password_hash:string;limit_count:number;count:number;created:number;mode:ShareMode;max_file_bytes:number};
export type ShareGrant={share:Share;sessionHash:string};
export const shareCookie='rin_share';
export const shareTokenPattern=/^[A-Za-z0-9_-]{43}$/;
export async function shareDigest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
export async function readShare(c:Context<AppEnv>,token:string):Promise<Share>{
 if(!shareTokenPattern.test(token))throw new HTTPException(404,{message:'Share not found.'});
 const row=await database(c.env).prepare("SELECT s.*,COALESCE(o.mode,'file') AS mode,COALESCE(o.max_file_bytes,0) AS max_file_bytes FROM rin_shares s LEFT JOIN rin_share_options o ON o.token=s.token WHERE s.token=?").bind(token).first<Share>();
 if(!row||row.expires<=Date.now()||!['file','folder','upload'].includes(row.mode))throw new HTTPException(404,{message:'Share expired or unavailable.'});
 if(row.mode!=='upload'&&!settings(c.env).anonymousLinks)throw new HTTPException(403,{message:'Anonymous downloads are disabled.'});
 if(row.mode==='upload'&&c.env.DRIVE_SCOPE!=='drive')throw new HTTPException(403,{message:'This index is read only.'});
 return row;
}
export async function authorizeShare(c:Context<AppEnv>,token:string):Promise<ShareGrant>{
 const share=await readShare(c,token),cookie=getCookie(c,shareCookie);
 if(!cookie||!shareTokenPattern.test(cookie))throw new HTTPException(401,{message:'Open this share first.'});
 const sessionHash=await shareDigest(cookie);
 const row=await database(c.env).prepare('SELECT hash FROM rin_share_sessions WHERE hash=? AND token=? AND expires>?').bind(sessionHash,token,Date.now()).first();
 if(!row)throw new HTTPException(401,{message:'Open this share first.'});
 return {share,sessionHash};
}
export async function consumeShare(c:Context<AppEnv>,share:Share){
 const result=await database(c.env).prepare('UPDATE rin_shares SET count=count+1 WHERE token=? AND expires>? AND (limit_count=0 OR count<limit_count)').bind(share.token,Date.now()).run();
 if(!result.meta.changes)throw new HTTPException(404,{message:'Share expired or unavailable.'});
}
export async function sharedItem(c:Context<AppEnv>,share:Share,id=share.file_id){
 const found=await c.get('drive').locate(validId(id),true);
 if(share.mode==='file' ? found.file.id!==share.file_id : found.file.id!==share.file_id&&!found.ancestors.includes(share.file_id))throw new HTTPException(404,{message:'Item not found inside this share.'});
 if(found.file.name.toLowerCase()==='.password'||['application/vnd.google-apps.shortcut','application/vnd.google-apps.form','application/vnd.google-apps.site'].includes(found.file.mimeType))throw new HTTPException(404,{message:'Item not found inside this share.'});
 if(share.mode!=='file'&&found.file.id===share.file_id&&found.file.mimeType!==FOLDER_MIME)throw new HTTPException(404,{message:'Shared folder no longer exists.'});
 return found;
}
