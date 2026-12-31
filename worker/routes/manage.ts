import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, DriveFile } from '../types';
import { FOLDER_MIME, type MutationResult } from '../../shared/types';
import { requirePermission } from '../middleware/auth';
import {reserveStorage,finishStorage,retainedBytes} from '../services/storage';
import { scope,audit,actor } from '../services/workspace';
import { requireFolderAccess } from '../services/folder-passwords';
import type { Context, Next } from 'hono';
import { cleanName, readJson, validId, type DriveClient } from '../services/drive-client';
const manage = new Hono<AppEnv>();
const writable = async (c: Context<AppEnv>, next: Next) => { await c.get('drive').writable(); await next(); };
interface Body { path?: unknown; folderId?: unknown; name?: unknown; id?: unknown; ids?: unknown; to?: unknown; reuse?: unknown }
manage.post('/folder', requirePermission('createFolder'), writable, async c => {
  const client = c.get('drive'), body = await readJson<Body>(c.req.raw), resolved = await client.folderAt(body.path, body.folderId), { folder } = resolved, name = cleanName(body.name);
  await requireFolderAccess(c, client, resolved.breadcrumbs.map(b => b.id));
  scope(c,client,resolved.breadcrumbs.map(b=>b.id),true);
  if (body.reuse === true) {
    const page = await client.list([folder.id], `name = '${name.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`, '', 'name', 2);
    if (page.files.length === 1 && page.files[0].mimeType === FOLDER_MIME) return c.json({ folder: page.files[0], existed: true });
  }
  await client.collision(folder.id, name);
  const created = await client.json<DriveFile>('/files', { fields: 'id,name,mimeType,parents' }, { method: 'POST', body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [folder.id] }) });
  client.invalidateFolder(folder.id);await audit(c,'create folder',name); return c.json({ folder: created, existed: false }, 201);
});
manage.patch('/rename', requirePermission('rename'), writable, async c => {
  const client = c.get('drive'), body = await readJson<Body>(c.req.raw), resolved = await client.folderAt(body.path, body.folderId), name = cleanName(body.name), id = validId(body.id);
  const file = await client.child(id, resolved.folder.id);
  await requireFolderAccess(c, client, [...resolved.breadcrumbs.map(b => b.id), ...(file.mimeType === FOLDER_MIME ? [id] : [])]);
  scope(c,client,resolved.breadcrumbs.map(b=>b.id),true);
  if (file.capabilities?.canRename === false) throw new HTTPException(403, { message: 'Drive does not allow renaming this item.' });
  if (name === file.name) return c.json({ item: file });
  await client.collision(resolved.folder.id, name, id);
  const item = await client.json<DriveFile>(`/files/${id}`, { fields: 'id,name,mimeType,parents' }, { method: 'PATCH', body: JSON.stringify({ name }) });
  client.invalidatePath(resolved.path);await audit(c,'rename',file.name+' → '+name); return c.json({ item });
});
async function batch(c: Context<AppEnv>, client: DriveClient, body: Body, moving: boolean) {
  if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 12) throw new HTTPException(400, { message: 'Send between 1 and 12 selected IDs per request. Larger selections must be split into groups of 12.' });
  const ids = [...new Set(body.ids.map(validId))], source = await client.folderAt(body.path, body.folderId), target = moving ? await client.folderAt(body.to) : null;
  await requireFolderAccess(c, client, source.breadcrumbs.map(b => b.id));
  if (target) await requireFolderAccess(c, client, target.breadcrumbs.map(b => b.id));
  scope(c,client,source.breadcrumbs.map(b=>b.id),true);if(target)scope(c,client,target.breadcrumbs.map(b=>b.id),true);
  // Reserve three calls per move and two per trash before any write, including on deep paths.
  if (client.remaining() < ids.length * (moving ? 3 : 2)) throw new HTTPException(422, { message: 'Select fewer items in this deeply nested folder and try again.' });
  const names = new Set<string>();
  const planned = await Promise.allSettled(ids.map(async id => {
    const file = await client.child(id, source.folder.id);
    if (file.mimeType === FOLDER_MIME) await requireFolderAccess(c, client, [...source.breadcrumbs.map(b => b.id), id]);
    if (target) {
      if (file.parents?.includes(target.folder.id)) return { file, skip: true };
      if (file.capabilities?.canMoveItemWithinDrive === false) throw new HTTPException(403, { message: `Drive does not allow moving “${file.name}”.` });
      if (file.mimeType === FOLDER_MIME && target.breadcrumbs.some(crumb => crumb.id === id)) throw new HTTPException(400, { message: 'A folder cannot be moved into itself or a descendant.' });
      if (names.has(file.name)) throw new HTTPException(409, { message: 'The selection contains duplicate names. Move these items separately.' });
      names.add(file.name); await client.collision(target.folder.id, file.name, id);
    } else if (file.capabilities?.canTrash === false) throw new HTTPException(403, { message: `Drive does not allow trashing “${file.name}”.` });
    return { file, skip: false };
  }));
  const results: MutationResult[] = await Promise.all(planned.map(async (plan, i) => {
    try {
      if (plan.status === 'rejected') throw plan.reason;
      if (!plan.value.skip) {
        const { file } = plan.value;
        await client.json(`/files/${file.id}`, target ? { addParents: target.folder.id, removeParents: file.parents!.join(','), fields: 'id' } : { fields: 'id' }, { method: 'PATCH', body: JSON.stringify(target ? {} : { trashed: true }) });
        // Invalidate as each write finishes, including partial batches.
        client.invalidateFolder(source.folder.id);if(target)client.invalidateFolder(target.folder.id);
        if(!target&&c.env.USERS_DB)try{await c.env.USERS_DB.prepare('INSERT OR REPLACE INTO rin_trash(id,name,mime,parent,drive,at,actor) VALUES(?,?,?,?,?,?,?)').bind(file.id,file.name,file.mimeType,source.folder.id,client.index,Date.now(),actor(c)).run();}catch{console.warn('Could not record trash entry');}
        await audit(c,target?'move':'trash',file.name);
      }
      return { id: ids[i], ok: true };
    } catch (error) { return { id: ids[i], ok: false, error: error instanceof Error ? error.message : 'This action failed.', status: error instanceof HTTPException ? error.status : 502 }; }
  }));
  return results;
}
manage.patch('/move', requirePermission('move'), writable, async c => {
  const results = await batch(c, c.get('drive'), await readJson<Body>(c.req.raw), true);
  if (results.every(r => !r.ok && r.status === 409)) return c.json({ error: results.map(r => r.error).join(' '), results }, 409);
  return c.json({ results }, results.some(r => !r.ok) ? 207 : 200);
});
manage.post('/trash', requirePermission('trash'), writable, async c => { const results = await batch(c, c.get('drive'), await readJson<Body>(c.req.raw), false); return c.json({ results }, results.some(r => !r.ok) ? 207 : 200); });
manage.post('/copy',requirePermission('copy'),writable,async c=>{
 const client=c.get('drive'),body=await readJson<Body>(c.req.raw),source=await client.folderAt(body.path,body.folderId),target=await client.folderAt(body.to);
 await requireFolderAccess(c,client,source.breadcrumbs.map(b=>b.id));await requireFolderAccess(c,client,target.breadcrumbs.map(b=>b.id));scope(c,client,source.breadcrumbs.map(b=>b.id),true);scope(c,client,target.breadcrumbs.map(b=>b.id),true);
 const file=await client.child(validId(body.id),source.folder.id),name=cleanName(body.name||file.name);
 await client.collision(target.folder.id,name);
 if(file.mimeType===FOLDER_MIME&&target.breadcrumbs.some(b=>b.id===file.id))throw new HTTPException(400,{message:'Cannot copy a folder into itself.'});
 type Node={file:DriveFile;children:Node[]};let total=0;
 async function plan(item:DriveFile,chain:string[]):Promise<Node>{
   if(++total>12)throw new HTTPException(422,{message:'Folder copy is limited to 12 items per request. Copy smaller folders separately.'});
   const children:Node[]=[];
   if(item.mimeType===FOLDER_MIME){const next=[...chain,item.id];await requireFolderAccess(c,client,next);scope(c,client,next,true);
   const page=await client.list([item.id],'','','name',13);if(page.nextPageToken)throw new HTTPException(422,{message:'Folder is too large for one copy.'});
   for(const child of page.files)children.push(await plan(child,next));}
   return {file:item,children};
 }
 const tree=await plan(file,source.breadcrumbs.map(b=>b.id));
 if(client.remaining()<total+2)throw new HTTPException(422,{message:'Not enough Drive requests remain for this copy.'});
 let createdRoot='';
 async function copy(node:Node,parent:string,copyName:string,root=false):Promise<DriveFile>{
   const folder=node.file.mimeType===FOLDER_MIME;
   if(!folder&&c.get('member')?.policy?.storageBytes&&![node.file.size,node.file.quotaBytesUsed].some(v=>typeof v==='string'&&v.trim()!==''&&Number.isSafeInteger(Number(v))&&Number(v)>=0))throw new HTTPException(422,{message:'Cannot determine the storage size of this file before copying.'});
   const amount=retainedBytes(node.file);
   const reservation=folder?'':await reserveStorage(c,client,parent,copyName,amount);
   const item=await client.json<DriveFile>(folder?'/files':'/files/'+node.file.id+'/copy',{fields:'id,name,mimeType,parents,size,quotaBytesUsed'},{method:'POST',body:JSON.stringify({name:copyName,parents:[parent],...(folder?{mimeType:FOLDER_MIME}:{}),...(reservation?{appProperties:{rinReservation:reservation}}:{})})});
   if(reservation)await finishStorage(c.env,reservation,item,amount);
   if(root)createdRoot=item.id;client.invalidateFolder(parent);
   for(const child of node.children)await copy(child,item.id,child.file.name);
   return item;
 }
 try{const item=await copy(tree,target.folder.id,name,true);await audit(c,'copy',name);return c.json({item},201);}
 catch(error){if(createdRoot)try{await client.json('/files/'+createdRoot,{fields:'id'},{method:'PATCH',body:JSON.stringify({trashed:true})});client.invalidateFolder(target.folder.id);}catch{throw new HTTPException(502,{message:'Copy stopped partway through. A partial copy may remain in the destination.'});}throw error;}

});
export default manage;
