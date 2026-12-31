import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, DriveFile } from '../types';
import { FOLDER_MIME, type MutationResult } from '../../shared/types';
import { requirePermission } from '../middleware/auth';
import { requireFolderAccess } from '../services/folder-passwords';
import type { Context, Next } from 'hono';
import { cleanName, readJson, validId, type DriveClient } from '../services/drive-client';
const manage = new Hono<AppEnv>();
const writable = async (c: Context<AppEnv>, next: Next) => { await c.get('drive').writable(); await next(); };
interface Body { path?: unknown; folderId?: unknown; name?: unknown; id?: unknown; ids?: unknown; to?: unknown; reuse?: unknown }
manage.post('/folder', requirePermission('createFolder'), writable, async c => {
  const client = c.get('drive'), body = await readJson<Body>(c.req.raw), resolved = await client.folderAt(body.path, body.folderId), { folder } = resolved, name = cleanName(body.name);
  await requireFolderAccess(c, client, resolved.breadcrumbs.map(b => b.id));
  if (body.reuse === true) {
    const page = await client.list([folder.id], `name = '${name.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`, '', 'name', 2);
    if (page.files.length === 1 && page.files[0].mimeType === FOLDER_MIME) return c.json({ folder: page.files[0], existed: true });
  }
  await client.collision(folder.id, name);
  const created = await client.json<DriveFile>('/files', { fields: 'id,name,mimeType,parents' }, { method: 'POST', body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [folder.id] }) });
  client.invalidateFolder(folder.id); return c.json({ folder: created, existed: false }, 201);
});
manage.patch('/rename', requirePermission('rename'), writable, async c => {
  const client = c.get('drive'), body = await readJson<Body>(c.req.raw), resolved = await client.folderAt(body.path, body.folderId), name = cleanName(body.name), id = validId(body.id);
  const file = await client.child(id, resolved.folder.id);
  await requireFolderAccess(c, client, [...resolved.breadcrumbs.map(b => b.id), ...(file.mimeType === FOLDER_MIME ? [id] : [])]);
  if (file.capabilities?.canRename === false) throw new HTTPException(403, { message: 'Drive does not allow renaming this item.' });
  if (name === file.name) return c.json({ item: file });
  await client.collision(resolved.folder.id, name, id);
  const item = await client.json<DriveFile>(`/files/${id}`, { fields: 'id,name,mimeType,parents' }, { method: 'PATCH', body: JSON.stringify({ name }) });
  client.invalidatePath(resolved.path); return c.json({ item });
});
async function batch(c: Context<AppEnv>, client: DriveClient, body: Body, moving: boolean) {
  if (!Array.isArray(body.ids) || body.ids.length < 1 || body.ids.length > 12) throw new HTTPException(400, { message: 'Send between 1 and 12 selected IDs per request. Larger selections must be split into groups of 12.' });
  const ids = [...new Set(body.ids.map(validId))], source = await client.folderAt(body.path, body.folderId), target = moving ? await client.folderAt(body.to) : null;
  await requireFolderAccess(c, client, source.breadcrumbs.map(b => b.id));
  if (target) await requireFolderAccess(c, client, target.breadcrumbs.map(b => b.id));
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
        client.invalidateFolder(source.folder.id);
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
export default manage;
