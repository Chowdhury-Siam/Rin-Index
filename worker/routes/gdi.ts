// Google Drive Index (GDI) compatible routes. Every drive is addressed as `/{index}:/path`:
//   GET  /0:/Folder/              the app, showing that folder
//   GET  /0:/Folder/file.ext      the file itself (direct link; `?inline=true` to open in the browser)
//   GET  /0:/Folder/file.ext?a=view   the app, previewing the file
//   POST /0:/Folder/              folder listing JSON { nextPageToken, curPageIndex, data: { files } }
//   POST /0:/Folder/file.ext      file metadata JSON
//   GET  /0:search?q=  ·  POST /0:search  ·  POST /0:id2path  ·  GET /0:findpath?id=  ·  POST /0:fallback  ·  GET /0:quota
//   GET  /download.aspx?file=&expiry=&mac=   signed download links  ·  GET /findpath?id=  ·  GET /?driveid=  ·  /logout
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { deleteCookie } from 'hono/cookie';
import type { AppEnv } from '../types';
import { FOLDER_MIME, type DriveFile } from '../../shared/types';
import type { DriveClient } from '../services/drive-client';
import { readJson, validId } from '../services/drive-client';
import { settings } from '../settings';
import { brand } from '../brand';
import { downloadLink, verifyDownload } from '../services/links';
import { MEMBER_COOKIE, revokeMember } from '../services/managed-users';
import { getCookie } from 'hono/cookie';
import { scope } from '../services/workspace';
import { COOKIE, VIEWER_COOKIE } from '../middleware/auth';
import { requireFolderAccess, unlockFolder } from '../services/folder-passwords';
import { streamFile } from './media';
import { searchDrive, searchFilters } from './drive';

import { DRIVE_PATH, COMMAND } from '../paths';

// ── Helpers ──────────────────────────────────────────────────────────────────
const page = (title: string, text: string, status: number, link?: string) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#111;color:#eee;font:15px/1.5 system-ui,sans-serif;text-align:center}a{color:#fff}</style><main><h1>${title}</h1><p>${text}</p>${link ? `<p><a href="${link}">Continue</a></p>` : ''}</main>`,
  { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
async function body(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  const type = c.req.header('Content-Type') || '';
  if (/application\/json/i.test(type)) return readJson(c.req.raw);
  if (/form/i.test(type)) { const form = await c.req.raw.formData(); return Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : ''])); }
  return {};
}
/** One file in Google Drive Index's listing shape, with its signed download link. */
async function gdiFile(c: Context<AppEnv>, file: DriveFile) {
  const s = settings(c.env), folder = file.mimeType === FOLDER_MIME;
  const extension = /\.([^.]+)$/.exec(file.name)?.[1];
  return {
    id: file.id, name: file.name, mimeType: file.mimeType, size: file.size, modifiedTime: file.modifiedTime, driveId: file.driveId,
    ...(extension && !folder ? { fileExtension: extension } : {}),
    link: folder ? null : (s.downloadOrigin || '') + await downloadLink(c, file.id)
  };
}
/** The app itself (index.html), branded, for any page address. */
async function shell(c: Context<AppEnv>) {
  return brand(c.env, await c.env.ASSETS.fetch(new Request(new URL('/', c.req.url), { headers: { Accept: 'text/html' } })));
}
/** Blocks hotlinking of files: the request must come from this site, or follow a click on its "Continue" page. */
function directLinkBlocked(c: Context<AppEnv>) {
  if (!settings(c.env).directLinkProtection || c.get('admin')) return false;
  const site = c.req.header('Sec-Fetch-Site'), referer = c.req.header('Referer');
  if (site === 'same-origin') return false;
  try { if (referer && new URL(referer).host === new URL(c.req.url).host) return false; } catch { /* Treated as external. */ }
  return true;
}
async function findPath(c: Context<AppEnv>, preferred: number, id: string | undefined, view: boolean) {
  if (!id) return c.json({ error: 'Missing id parameter' }, 400);
  const located = await c.get('drive').forDrive(preferred).locate(validId(id));
  // The path names the file, so it is only told to visitors who may open its folder.
  await requireFolderAccess(c, c.get('drive').forDrive(located.drive), located.ancestors);
  const viewable = located.file.mimeType !== FOLDER_MIME && view;
  return c.redirect(`/${located.drive}:${located.path}${viewable ? '?a=view' : ''}`, 302);
}

// ── Router ───────────────────────────────────────────────────────────────────
export const gdi = createMiddleware<AppEnv>(async (c, next) => {
  const url = new URL(c.req.url), path = url.pathname, method = c.req.method, s = settings(c.env);
  const get = method === 'GET' || method === 'HEAD';

  if (path === '/download.aspx' && get) {
    const id = url.searchParams.get('file') || '', result = await verifyDownload(c, id, url.searchParams.get('expiry') || '', url.searchParams.get('mac') || '');
    if (result === 'expired') return page('Link expired', 'This download link has expired. Open the file again to get a fresh link.', 401);
    if (result !== 'ok') return page('Invalid link', 'This download link is not valid.', 401);
    const located = await c.get('drive').locate(id);
    scope(c,c.get('drive').forDrive(located.drive),located.ancestors);
    return streamFile(c, c.get('drive').forDrive(located.drive), located.file, { download: url.searchParams.get('inline') !== 'true', fmt: url.searchParams.get('fmt') || undefined });
  }
  if (get && (path === '/findpath' || (path === '/' && url.searchParams.has('driveid')))) return findPath(c, 0, url.searchParams.get('id') || url.searchParams.get('driveid') || undefined, url.searchParams.get('view') === 'true');
  if (path === '/logout') {
    await revokeMember(c.env, getCookie(c, MEMBER_COOKIE));
    for (const name of [COOKIE, VIEWER_COOKIE, ...(c.env.USERS_DB ? [MEMBER_COOKIE] : [])]) deleteCookie(c, name, { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
    return c.redirect(s.privateIndex ? '/login' : '/', 302);
  }

  const command = COMMAND.exec(path);
  if (command) {
    const index = Number(command[1]), name = command[2];
    if (index >= s.drives.length) return c.redirect('/0:/', 302);
    const client = c.get('drive').forDrive(index);
    if (name === 'search' && get) return shell(c);
    if (name === 'search' && method === 'POST') {
      const input = await body(c), q = String(input.q || '').replace(/[!='"<>/\\:]/g, '').replace(/[,|(){}]/g, ' ').trim();
      if (!q) return c.json({ nextPageToken: null, curPageIndex: 0, data: { files: [] } });
      const filters = searchFilters(q);
      const result = await searchDrive(c, client, filters.query, String(input.page_token || ''), s.searchPageSize);
      const files = await Promise.all(result.files.map(async f => ({ ...await gdiFile(c, f), rootIdx: index })));
      return c.json({ nextPageToken: result.nextPageToken || null, curPageIndex: Number(input.page_index) || 0, data: { files } });
    }
    if (name === 'id2path' && method === 'POST') {
      const input = await body(c);
      try { const located = await client.locate(validId(input.id)); await requireFolderAccess(c, client.forDrive(located.drive), located.ancestors); return c.json({ path: `/${located.drive}:${located.path}` }); }
      catch (error) { if (error instanceof HTTPException && error.status === 404) return c.json({ path: null }, 404); throw error; }
    }
    if (name === 'findpath' && get) return findPath(c, index, url.searchParams.get('id') || undefined, url.searchParams.get('view') === 'true');
    if (name === 'fallback' && method === 'POST') {
      const input = await body(c), located = await client.locate(validId(input.id)), scoped = client.forDrive(located.drive);
      if (located.file.mimeType === FOLDER_MIME && input.type === 'folder') {
        await requireFolderAccess(c, scoped, [...located.ancestors, located.file.id]);
        const list = await scoped.list([located.file.id], '', String(input.page_token || ''), 'folder,name', s.pageSize);
        return c.json({ nextPageToken: list.nextPageToken || null, curPageIndex: Number(input.page_index) || 0, data: { files: await Promise.all(list.files.map(f => gdiFile(c, f))) } });
      }
      await requireFolderAccess(c, scoped, located.ancestors);
      return c.json({ ...await gdiFile(c, located.file), path: `/${located.drive}:${located.path}` });
    }
    if (name === 'quota' && get) {
      if (!s.display.showQuota && !c.get('admin')) return c.json({ error: 'Storage information is hidden on this index.' }, 404);
      return c.json(await client.cache.remember('quota', () => client.json('/about', { fields: 'storageQuota,user(displayName,emailAddress)' })));
    }
    return c.redirect('/0:/', 302);
  }

  const match = DRIVE_PATH.exec(path);
  if (!match) return next();
  const index = Number(match[1]);
  if (index >= s.drives.length) return c.redirect('/0:/', 302);
  if (!match[2]) return c.redirect(`/${index}:/` + url.search, 302);
  const client = c.get('drive').forDrive(index), relative = match[2];

  if (method === 'POST') {
    const input = await body(c);
    if (relative.endsWith('/')) {
      // GDI clients send the folder's ID with the listing request; it picks between same-named folders.
      const resolved = await client.resolve(relative, input.id), chain = resolved.breadcrumbs.map(b => b.id);
      try {
        const unlocked = typeof input.password === 'string' && input.password ? await unlockFolder(c, client, chain, input.password) : false;
        if (!unlocked) await requireFolderAccess(c, client, chain);
      } catch (error) {
        // Google Drive Index's own answer for a wrong or missing folder password.
        if (error instanceof HTTPException && error.status === 401) return c.json({ error: { code: 401, message: 'password error.' } });
        throw error;
      }
      const list = await client.cache.remember(`gdi:${resolved.folder.id}:${input.page_token || ''}`, () => client.list([resolved.folder.id], '', String(input.page_token || ''), 'folder,name,modifiedTime desc', s.pageSize));
      return c.json({ nextPageToken: list.nextPageToken || null, curPageIndex: Number(input.page_index) || 0, data: { files: await Promise.all(list.files.map(f => gdiFile(c, f))) } });
    }
    const found = await client.fileAt(relative, input.id);
    await requireFolderAccess(c, client, found.parent.breadcrumbs.map(b => b.id));
    return c.json(await gdiFile(c, found.file));
  }
  if (!get) throw new HTTPException(405, { message: 'Method not allowed.' });
  // Folders and `?a=` addresses are pages of the app; anything else is the file itself.
  if (relative.endsWith('/') || url.searchParams.has('a')) return shell(c);
  if (directLinkBlocked(c)) return page('Direct link', 'Links to this file only work from this site.', 401, url.pathname + url.search);
  const found = await client.fileAt(relative, url.searchParams.get('id'));
  if (found.file.mimeType === FOLDER_MIME) return c.redirect(`/${index}:${found.path}`, 302);
  await requireFolderAccess(c, client, found.parent.breadcrumbs.map(b => b.id));
  return streamFile(c, client, found.file, { download: url.searchParams.get('inline') !== 'true', fmt: url.searchParams.get('fmt') || undefined });
});
