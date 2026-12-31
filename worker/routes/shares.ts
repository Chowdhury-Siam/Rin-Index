import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';
import {setCookie} from 'hono/cookie';
import type {Context} from 'hono';
import type {AppEnv} from '../types';
import {requireAdmin,safeEqual,throttle,base64url} from '../middleware/auth';
import {database,audit} from '../services/workspace';
import {readJson,validId} from '../services/drive-client';
import {settings} from '../settings';
import {FOLDER_MIME} from '../../shared/types';
import {streamFile} from './media';
import {authorizeShare,consumeShare,readShare,shareCookie,shareDigest,sharedItem,type Share,type ShareMode} from '../services/share-access';
import {uploadRoutes} from './uploads';
const random=()=>base64url(crypto.getRandomValues(new Uint8Array(32)));
async function hash(password:string,salt:string){const enc=new TextEncoder();const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);return base64url(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256)));}
const shares=new Hono<AppEnv>();
shares.use('/admin/shares',requireAdmin);
shares.use('/admin/shares/*',requireAdmin);
shares.get('/admin/shares',async c=>c.json({shares:(await database(c.env).prepare("SELECT s.token,s.file_id,s.name,s.expires,s.limit_count,s.count,s.created,COALESCE(o.mode,'file') AS mode,COALESCE(o.max_file_bytes,0) AS max_file_bytes FROM rin_shares s LEFT JOIN rin_share_options o ON o.token=s.token ORDER BY s.created DESC LIMIT 200").all()).results}));
shares.post('/admin/shares',async c=>{
 const body=await readJson<{fileId:string;days:number;password?:string;limit:number;mode?:ShareMode;maxFileBytes?:number}>(c.req.raw);
 const mode=body.mode||'file',maxFileBytes=body.maxFileBytes??0;
 if(!['file','folder','upload'].includes(mode)||!Number.isSafeInteger(maxFileBytes)||maxFileBytes<0||!Number.isInteger(body.days)||body.days<1||body.days>30||!Number.isSafeInteger(body.limit)||body.limit<0||body.limit>100000||typeof(body.password??'')!=='string'||(body.password||'').length>256)throw new HTTPException(400,{message:'Invalid sharing settings.'});
 if(mode!=='upload'&&!settings(c.env).anonymousLinks)throw new HTTPException(403,{message:'Anonymous downloads are disabled.'});
 if(mode==='upload'&&(!body.limit||!maxFileBytes))throw new HTTPException(400,{message:'Upload links require a file count and maximum file size.'});
 const {file,drive}=await c.get('drive').locate(validId(body.fileId));
 if((mode==='file')===(file.mimeType===FOLDER_MIME))throw new HTTPException(400,{message:mode==='file'?'Select a file to share.':'Select a folder to share.'});
 if(mode==='upload')await c.get('drive').forDrive(drive).writable();
 const token=random(),salt=random(),created=Date.now(),expires=created+body.days*86400000,passwordHash=body.password?await hash(body.password,salt):'',d=database(c.env);
 await d.batch([d.prepare('INSERT INTO rin_shares(token,file_id,name,expires,salt,password_hash,limit_count,count,created) VALUES(?,?,?,?,?,?,?,0,?)').bind(token,file.id,file.name,expires,salt,passwordHash,body.limit,created),d.prepare('INSERT INTO rin_share_options(token,mode,max_file_bytes) VALUES(?,?,?)').bind(token,mode,maxFileBytes)]);
 await audit(c,'share',file.name);return c.json({token,url:'/share/'+token,expires});
});
shares.delete('/admin/shares/:token',async c=>{const token=c.req.param('token'),d=database(c.env);await d.batch([d.prepare('DELETE FROM rin_share_sessions WHERE token=?').bind(token),d.prepare('DELETE FROM rin_share_options WHERE token=?').bind(token),d.prepare('DELETE FROM rin_shares WHERE token=?').bind(token)]);return c.json({ok:true});});
async function checkPassword(c:Context<AppEnv>,row:Share,password:string){
 await throttle(c);
 if(typeof password!=='string'||password.length>256||(row.password_hash&&!await safeEqual(await hash(password,row.salt),row.password_hash)))throw new HTTPException(401,{message:'Incorrect share password.'});
}
function info(row:Share){return {id:row.file_id,name:row.name,mode:row.mode,expires:row.expires,limit:row.limit_count,count:row.count,maxFileBytes:row.max_file_bytes};}
shares.post('/share/:token/open',async c=>{
 const row=await readShare(c,c.req.param('token')),body=await readJson<{password?:string}>(c.req.raw);await checkPassword(c,row,body.password||'');
 // A share cookie is deliberately not a viewer or administrator session.
 const cookie=random(),expires=Math.min(row.expires,Date.now()+7*86400000),d=database(c.env);
 await d.batch([d.prepare('DELETE FROM rin_share_sessions WHERE expires<=?').bind(Date.now()),d.prepare('INSERT INTO rin_share_sessions(hash,token,expires) VALUES(?,?,?)').bind(await shareDigest(cookie),row.token,expires)]);
 setCookie(c,shareCookie,cookie,{httpOnly:true,secure:true,sameSite:'Strict',path:'/api/share/'+row.token,maxAge:Math.max(1,Math.floor((expires-Date.now())/1000))});
 return c.json(info(row));
});
shares.get('/share/:token/open',async c=>c.json(info((await authorizeShare(c,c.req.param('token'))).share)));
shares.get('/share/:token/list',async c=>{
 const {share}=await authorizeShare(c,c.req.param('token'));if(share.mode!=='folder')throw new HTTPException(403,{message:'This share does not allow listing files.'});
 const found=await sharedItem(c,share,c.req.query('id')||share.file_id);if(found.file.mimeType!==FOLDER_MIME)throw new HTTPException(400,{message:'Select a shared folder.'});
 const page=await c.get('drive').forDrive(found.drive).list([found.file.id],'',c.req.query('pageToken')||'','folder,name',100);
 const above=found.file.id===share.file_id?null:found.ancestors.at(-1);
 return c.json({folder:{id:found.file.id,name:found.file.name},parent:above,files:page.files.map(({id,name,mimeType,size,modifiedTime,capabilities})=>({id,name,mimeType,size,modifiedTime,capabilities})),nextPageToken:page.nextPageToken});
});
async function download(c:Context<AppEnv>,row:Share,id:string){
 if(row.mode==='upload')throw new HTTPException(403,{message:'This share is upload only.'});
 const {file,drive}=await sharedItem(c,row,id);if(file.mimeType===FOLDER_MIME)throw new HTTPException(400,{message:'Select a file to download.'});
 await consumeShare(c,row);
 // An administrator who happens to open the public share follows public media rules.
 c.set('admin',false);
 const response=await streamFile(c,c.get('drive').forDrive(drive),file,{download:true});response.headers.set('Cache-Control','private, no-store');await audit(c,'shared download',file.name);return response;
}
shares.get('/share/:token/download/:id',async c=>download(c,(await authorizeShare(c,c.req.param('token'))).share,c.req.param('id')));
// Legacy single-file form remains compatible.
shares.post('/share/:token',async c=>{
 const row=await readShare(c,c.req.param('token'));if(row.mode!=='file')throw new HTTPException(400,{message:'Open the share page first.'});
 if(row.limit_count&&row.count>=row.limit_count)throw new HTTPException(404,{message:'Share expired or unavailable.'});
 const reader=c.req.raw.body?.getReader();let length=0,body='';if(reader){const decoder=new TextDecoder();for(;;){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>4096){await reader.cancel();throw new HTTPException(413,{message:'Form too large.'});}body+=decoder.decode(part.value,{stream:true});}body+=decoder.decode();}
 await checkPassword(c,row,new URLSearchParams(body).get('password')||'');return download(c,row,row.file_id);
});
shares.use('/share/:token/uploads/*',async(c,next)=>{
 const grant=await authorizeShare(c,c.req.param('token')!);if(grant.share.mode!=='upload')throw new HTTPException(403,{message:'This share does not allow uploads.'});
 c.set('shareUpload',grant);await next();
});
shares.route('/share/:token/uploads',uploadRoutes(true));
export default shares;
