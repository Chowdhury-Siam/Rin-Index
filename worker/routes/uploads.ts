import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, Env } from '../types';
import {reserveStorage,finishStorage,releaseStorage,checkReservation} from '../services/storage';
import { scope,audit,reserveUpload } from '../services/workspace';
import { requireFolderAccess } from '../services/folder-passwords';
import { requirePermission, base64url, unbase64url } from '../middleware/auth';
import { cleanName, readJson } from '../services/drive-client';
import { START_CHUNK, MAX_CHUNK, CHUNK_UNIT, type DriveFile } from '../../shared/types';
import {consumeShare,sharedItem} from '../services/share-access';
import type {Context} from 'hono';
function owner(c:Context<AppEnv>){const grant=c.get('shareUpload');return grant?'share:'+grant.share.token+':'+grant.sessionHash:c.get('member')?.id;}
function policy(c:Context<AppEnv>){return c.get('shareUpload')?'upload-only':c.get('member')?JSON.stringify(c.get('member')!.policy):undefined;}
interface SealedSession { url: string; total: number; parent: string; expires: number; owner?: string; scope?:string; name?:string; drive?:number; reservation?:string }
async function key(env: Env) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(['amaterasu-upload', env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REFRESH_TOKEN, env.GOOGLE_SERVICE_ACCOUNT || '', env.DRIVE_ID, env.DRIVES || ''].join('\0')));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env: Env, session: SealedSession) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), new TextEncoder().encode(JSON.stringify(session))));
  const bytes = new Uint8Array(iv.length + cipher.length); bytes.set(iv); bytes.set(cipher, iv.length); return base64url(bytes);
}
async function open(env: Env, token: string | undefined, owner?: string, policy?:string): Promise<SealedSession> {
  try {
    if (!token || token.length > 8192) throw new Error();
    const bytes = unbase64url(token);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await key(env), bytes.slice(12));
    const session = JSON.parse(new TextDecoder().decode(plain)) as SealedSession;
    const url = new URL(session.url);
    if (session.expires <= Date.now() || url.origin !== 'https://www.googleapis.com' || !url.pathname.startsWith('/upload/drive/v3/files')) throw new Error();
    if ((owner && (session.owner !== owner || (session.scope||'') !== (policy||''))) || (!owner && session.owner?.startsWith('share:'))) throw new Error();
    return session;
  } catch { throw new HTTPException(410, { message: 'This upload session expired. Start the upload again.' }); }
}
export function uploadRoutes(shared=false){
const uploads = new Hono<AppEnv>();
if(!shared)uploads.use('*',requirePermission('upload'));
uploads.post('/session', async c => {
  const grant=shared?c.get('shareUpload'):undefined;
  if(shared&&!grant)throw new HTTPException(401,{message:'Open this share first.'});
  const target=grant?await sharedItem(c,grant.share):null;
  const client = target?c.get('drive').forDrive(target.drive):c.get('drive'); await client.writable();
  const body = await readJson<{ name?: unknown; size?: unknown; type?: unknown; path?: unknown; folderId?: unknown; overwrite?:unknown }>(c.req.raw);
  const name = cleanName(body.name), size = body.size;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > 5 * 1024 ** 4) throw new HTTPException(400, { message: 'Provide the exact file size, up to 5 TiB.' });
  const type = typeof body.type === 'string' && /^[!-~]{1,200}$/.test(body.type) ? body.type : 'application/octet-stream';
  const resolved=target?{folder:target.file,breadcrumbs:[]} : await client.folderAt(body.path, body.folderId),{folder}=resolved;
  if(grant){if(body.overwrite||body.folderId||body.path&&body.path!=='/')throw new HTTPException(403,{message:'Upload destination is fixed by this share.'});if(size>grant.share.max_file_bytes)throw new HTTPException(403,{message:'File exceeds this share upload limit.'});}
  else{await requireFolderAccess(c,client,resolved.breadcrumbs.map(b=>b.id));scope(c,client,resolved.breadcrumbs.map(b=>b.id),true,size);}
  let replaceId='';
  if(body.overwrite===true){
    if(!c.get('admin'))throw new HTTPException(403,{message:'Only administrators may replace existing files.'});
    const matches=await client.list([folder.id],`name = '${name.replaceAll('\\','\\\\').replaceAll("'","\\'")}'`,'','name',2);
    if(matches.files.length>1||matches.nextPageToken||matches.files.some(f=>f.mimeType.startsWith('application/vnd.google-apps.')))throw new HTTPException(409,{message:'Cannot replace duplicate names or Google Workspace items.'});
    replaceId=matches.files[0]?.id||'';
  }else await client.collision(folder.id, name);
  const token = await client.token(); let reservation='';
  if(grant)await consumeShare(c,grant.share);else{reservation=await reserveStorage(c,client,folder.id,name,size);try{await reserveUpload(c,size);}catch(e){await releaseStorage(c.env,reservation);throw e;}} client.count();
  const url = new URL('https://www.googleapis.com/upload/drive/v3/files'+(replaceId?'/'+encodeURIComponent(replaceId):'')); url.search = new URLSearchParams({ uploadType: 'resumable', supportsAllDrives: 'true', fields: 'id,name,size,quotaBytesUsed,mimeType,parents' }).toString();
  const response = await fetch(url, { method: replaceId?'PATCH':'POST', headers: { Authorization: `Bearer ${token.accessToken}`, 'Content-Type': 'application/json', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) }, body: JSON.stringify({ name, mimeType: type, ...(replaceId?{}:{parents:[folder.id]}),...(reservation?{appProperties:{rinReservation:reservation}}:{}) }), signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {await releaseStorage(c.env,reservation);await response.body?.cancel();throw new HTTPException(response.status === 403 ? 403 : 502, { message: 'Google Drive could not start this upload. Check write scope and folder permissions.' });}
  const location = response.headers.get('Location');
  if (!location || new URL(location).origin !== 'https://www.googleapis.com') throw new HTTPException(502, { message: 'Drive did not return a valid upload session.' });
  return c.json({ token: await seal(c.env, { url: location, total: size, parent: folder.id, expires: Math.min(Date.now() + 7 * 86400_000,grant?.share.expires||Infinity), owner: owner(c),scope:policy(c),name,drive:client.index,reservation }), total: size, chunkSize: START_CHUNK, maxChunk: MAX_CHUNK });
});
async function relay(c:Context<AppEnv>,response: Response, session: SealedSession, invalidate: () => void) {
  if (response.status === 308) {
    const range = response.headers.get('Range'), match = /^bytes=0-(\d+)$/.exec(range || '');
    await response.body?.cancel();
    return new Response(JSON.stringify({ done: false, committed: match ? Number(match[1]) + 1 : 0 }), { status: 308, headers: { 'Content-Type': 'application/json', ...(range ? { Range: range } : {}) } });
  }
  if (response.status === 200 || response.status === 201) {
    invalidate(); const file = await response.json() as DriveFile;
    await finishStorage(c.env,session.reservation||'',file,session.total);
    return Response.json({ done: true, committed: session.total, file }, { status: response.status });
  }
  await response.body?.cancel();
  if ([404, 410, 499].includes(response.status)) throw new HTTPException(410, { message: 'The upload session expired or was cancelled. Start it again.' });
  throw new HTTPException(response.status === 429 || response.status === 403 ? 503 : 502, { message: 'Drive could not accept this chunk. Check upload status and retry.' });
}
uploads.put('/chunk', async c => {
  if (c.env.DRIVE_SCOPE !== 'drive') throw new HTTPException(403, { message: 'This index is read only. Upload chunks are disabled.' });
  const session = await open(c.env, c.req.header('X-Upload-Token'), owner(c),policy(c));
  await checkReservation(c.env,session.reservation||'');
  const range = c.req.header('Content-Range') || '', length = c.req.header('Content-Length');
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
  const empty = session.total === 0 && range === 'bytes */0';
  if (length === undefined || !/^\d+$/.test(length)) throw new HTTPException(411, { message: 'A precise Content-Length is required.' });
  const bytes = Number(length);
  if (bytes > MAX_CHUNK) throw new HTTPException(413, { message: 'Chunks cannot exceed 95 MiB.' });
  if (!empty) {
    if (!match) throw new HTTPException(400, { message: 'Provide a valid Content-Range.' });
    const [start, end, total] = match.slice(1).map(Number);
    if (![start, end, total].every(Number.isSafeInteger) || total !== session.total || end < start || end >= total || end - start + 1 !== bytes || start % CHUNK_UNIT !== 0 || (end + 1 < total && bytes % CHUNK_UNIT !== 0)) throw new HTTPException(400, { message: 'The chunk range or 256 KiB alignment is invalid.' });
  } else if (bytes !== 0) throw new HTTPException(400, { message: 'An empty file cannot have chunk bytes.' });
  // No OAuth call, metadata lookup, buffering or retry: the session authorizes this single streaming subrequest.
  const response = await fetch(session.url, { method: 'PUT', headers: { 'Content-Length': length, 'Content-Range': range, 'Content-Type': 'application/octet-stream' }, body: c.req.raw.body, redirect: 'manual' });
  const result=await relay(c,response,session,()=>c.get('drive').forDrive(session.drive??c.get('drive').index).invalidateFolder(session.parent));if(result.status===200||result.status===201)await audit(c,'upload',session.name||'File',session.total);return result;
});
uploads.get('/status', async c => {
  const session = await open(c.env, c.req.header('X-Upload-Token'), owner(c),policy(c));
  await checkReservation(c.env,session.reservation||'');
  const response = await fetch(session.url, { method: 'PUT', headers: { 'Content-Length': '0', 'Content-Range': `bytes */${session.total}` }, redirect: 'manual' });
  return relay(c,response, session, () => c.get('drive').forDrive(session.drive??c.get('drive').index).invalidateFolder(session.parent));
});
uploads.delete('/session', async c => {
  const session = await open(c.env, c.req.header('X-Upload-Token'), owner(c),policy(c));
  await checkReservation(c.env,session.reservation||'');
  const response = await fetch(session.url, { method: 'DELETE', signal: AbortSignal.timeout(15_000) });
  if (!response.ok && ![404, 410, 499].includes(response.status)) throw new HTTPException(502, { message: 'Drive could not confirm cancellation. Retry; otherwise the partial session expires in seven days.' });
  await response.body?.cancel(); if(response.ok||response.status===499)await releaseStorage(c.env,session.reservation||'');return c.json({ cancelled: true });
});
return uploads;
}
export default uploadRoutes();
