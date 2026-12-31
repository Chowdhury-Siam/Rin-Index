import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { AppEnv, DriveAboutResponse, DriveFile, DriveListResponse } from '../types';
import { FOLDER_MIME } from '../../shared/types';
import { quote, validId, FILE_FIELDS, VISIBLE, type DriveClient } from '../services/drive-client';
import { downloadLink } from '../services/links';
import { settings } from '../settings';
import { requireFolderAccess, unlockFolder, hideLocked } from '../services/folder-passwords';
import { preferences } from '../services/workspace';
import { readJson } from '../services/drive-client';
import type { Context } from 'hono';
const drive = new Hono<AppEnv>();
export const VERSION = '0.1.0';
drive.get('/config', async c => {
  const s = settings(c.env), signInRequired = s.privateIndex && !c.get('admin') && !c.get('viewer');
  const sitePreferences=await preferences(c.env);
  return c.json({
    sitePreferences,memberPolicy:c.get('member')?.policy,siteName:sitePreferences.siteName || c.env.SITE_NAME || 'Rin Index', rootLabel: c.env.ROOT_LABEL || (s.multiDrive ? 'All drives' : 'My Drive'), public: !s.privateIndex,
    // Visitors who still need to sign in never trigger a Drive token request.
    readOnly: signInRequired ? true : (await c.get('drive').token()).readOnly,
    admin: c.get('admin'), adminEnabled: s.adminEnabled, adminPassword: !!c.env.ADMIN_PASSWORD, viewer: c.get('viewer') || null, version: VERSION,
    permissions: c.get('member')?.permissions || [], managedUsersEnabled: !!c.env.USERS_DB,
    signInRequired, signIn: { password: s.viewers.length > 0 || !!c.env.USERS_DB, google: s.googleLogin, adminGoogle: s.googleLogin && s.adminEmails.length > 0 },
    multiDrive: s.multiDrive, searchAll: s.searchAll, drives: s.drives.map(d => ({ name: d.name })),
    folderPasswords: s.folderPasswords, pageSize: s.pageSize,
    display: { theme: s.display.theme, accent: s.display.accentName, hue: s.display.accent.hue, tint: s.display.accent.tint,
      showSizes: s.display.showSizes, showModified: s.display.showModified, showQuota: s.display.showQuota, renderReadme: s.display.renderReadme, renderHead: s.display.renderHead,
      videoDownload: s.display.videoDownload, audioDownload: s.display.audioDownload },
    footer: s.footer
  });
});
/** Adds signed download-domain links when a separate download domain is configured. */
export async function decorate(c: Context<AppEnv>, files: DriveFile[]) {
  const origin = settings(c.env).downloadOrigin;
  if (origin) for (const file of files) if (file.mimeType !== FOLDER_MIME) file.downloadUrl = origin + await downloadLink(c, file.id);
  return files;
}

/** One page of a folder, after its password check. /files and /sizes read the same cached page. */
async function folderPage(c: Context<AppEnv>) {
  const client = c.get('drive'), resolved = await client.resolve(c.req.query('path'), c.req.query('id'));
  await requireFolderAccess(c, client, resolved.breadcrumbs.map(b => b.id));
  const direction = c.req.query('dir') === 'desc' ? ' desc' : '', pageToken = c.req.query('pageToken') || '';
  const field = ({ name: 'name', size: 'quotaBytesUsed', modifiedTime: 'modifiedTime' } as Record<string, string>)[c.req.query('sort') || 'name'] || 'name';
  const page: DriveListResponse = await client.cache.remember(`list:${resolved.folder.id}:${field}:${direction}:${pageToken}`, () => client.list([resolved.folder.id], '', pageToken, `folder,${field}${direction}`, settings(c.env).pageSize));
  // A total is only known for a whole folder on one page, with every subfolder measured.
  const total = () => page.nextPageToken || pageToken || page.files.some(f => f.mimeType === FOLDER_MIME && f.folderSize == null) ? null : page.files.reduce((sum, f) => sum + (f.mimeType === FOLDER_MIME ? f.folderSize! : Number(f.size || 0)), 0);
  return { client, resolved, page, total };
}
drive.get('/files', async c => {
  const { client, resolved, page, total } = await folderPage(c);
  // Folder totals can take dozens of Drive requests, so the listing answers at once and pages ask /api/sizes afterwards.
  if (c.req.query('sizes') === 'true' && settings(c.env).display.showSizes) await client.sizes(page.files);
  await decorate(c, page.files);
  // Each item's Google Drive Index address inside this drive, so pages link to `/{drive}:/path`.
  // Same-named items get their ID in links, so each one opens exactly.
  const counts = new Map<string, number>(); for (const file of page.files) counts.set(file.name, (counts.get(file.name) || 0) + 1);
  for (const file of page.files) { file.path = resolved.path + encodeURIComponent(file.name) + (file.mimeType === FOLDER_MIME ? '/' : ''); file.drive = client.index; if (counts.get(file.name)! > 1) file.duplicate = true; }
  let files=page.files;
  if(c.env.USERS_DB){const folders=files.filter(f=>f.mimeType===FOLDER_MIME).map(f=>f.id),covers=new Map<string,string>();
   for(let i=0;i<folders.length;i+=80){const group=folders.slice(i,i+80);const rows=await c.env.USERS_DB.prepare('SELECT folder_id,image_id FROM rin_folder_cover WHERE folder_id IN ('+group.map(()=>'?').join(',')+')').bind(...group).all<{folder_id:string;image_id:string}>();for(const row of rows.results)covers.set(row.folder_id,row.image_id);}
   files=files.map(f=>({...f,coverId:covers.get(f.id)}));
  }
  return c.json({ ...resolved, ...page,files, totalSize: total() });
});
// Folder totals for one listing page, fetched after the files are already on screen.
drive.get('/sizes', async c => {
  if (!settings(c.env).display.showSizes) return c.json({ sizes: {}, totalSize: null });
  const { client, page, total } = await folderPage(c);
  await client.sizes(page.files);
  return c.json({ sizes: Object.fromEntries(page.files.filter(f => f.mimeType === FOLDER_MIME).map(f => [f.id, f.folderSize ?? null])), totalSize: total() });
});
drive.get('/file/:id', async c => {
  const client = c.get('drive'), result = await client.locate(c.req.param('id'));
  await requireFolderAccess(c, client.forDrive(result.drive), result.file.mimeType === FOLDER_MIME ? [...result.ancestors, result.file.id] : result.ancestors);
  await decorate(c, [result.file]);
  Object.assign(result.file, { path: result.path, drive: result.drive });
  return c.json({ file: result.file, path: result.path, drive: result.drive });
});
// Opens a password-protected folder (Google Drive Index `.password` files).
drive.post('/unlock', async c => {
  const client = c.get('drive'), body = await readJson<{ path?: unknown; password?: unknown }>(c.req.raw);
  const resolved = await client.resolve(body.path);
  const unlocked = await unlockFolder(c, client, resolved.breadcrumbs.map(b => b.id), typeof body.password === 'string' ? body.password : '');
  return c.json({ unlocked });
});
// Finds a file by its path inside a drive, for Google Drive Index style `/0:/Folder/file.ext?a=view` pages.
drive.get('/item', async c => {
  const client = c.get('drive'), found = await client.fileAt(c.req.query('path'), c.req.query('id'));
  await requireFolderAccess(c, client, found.parent.breadcrumbs.map(b => b.id));
  await decorate(c, [found.file]);
  Object.assign(found.file, { path: found.path, drive: client.index });
  return c.json({ file: found.file, path: found.path, drive: client.index, breadcrumbs: found.parent.breadcrumbs });
});
const typeQueries: Record<string, string> = { folder: `mimeType = '${FOLDER_MIME}'`, image: "mimeType contains 'image/'", video: "mimeType contains 'video/'", audio: "mimeType contains 'audio/'", pdf: "mimeType = 'application/pdf'", document: "mimeType contains 'application/vnd.google-apps.' and mimeType != '" + FOLDER_MIME + "'" };
export function searchFilters(query: string, type?: string, size?: string) {
  const words: string[] = [];
  for (const word of query.match(/"[^"]*"|\S+/g) || []) { if (word.startsWith('type:')) type = word.slice(5); else if (word.startsWith('size:')) size = word.slice(5); else words.push(word.replace(/^"|"$/g, '')); }
  if (type && !typeQueries[type]) throw new HTTPException(400, { message: 'Unknown type. Use folder, image, video, audio, pdf, or document.' });
  let sizeTest: ((file: DriveFile) => boolean) | undefined;
  if (size) {
    const match = /^(>=|<=|>|<|=)?(\d+(?:\.\d+)?)(B|KB|MB|GB|TB)?$/i.exec(size);
    if (!match) throw new HTTPException(400, { message: 'Use a size such as >10MB or <=1GB.' });
    const units: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
    const bytes = Number(match[2]) * units[(match[3] || 'B').toUpperCase()];
    sizeTest = file => { if (file.size === undefined) return false; const n = Number(file.size); switch (match[1] || '>') { case '<': return n < bytes; case '<=': return n <= bytes; case '>=': return n >= bytes; case '=': return n === bytes; default: return n > bytes; } };
  }
  return { query: [...words.map(word => `name contains '${quote(word)}'`), ...(type ? [typeQueries[type]] : [])].join(' and '), sizeTest };
}
drive.get('/search', async c => {
  const client = c.get('drive');
  const filters = searchFilters(c.req.query('q') || '', c.req.query('type'), c.req.query('size'));
  // The whole drive, like Google Drive Index's /0:search (paginated).
  if (c.req.query('scope') === 'drive') {
    if (!filters.query) throw new HTTPException(400, { message: 'Type a name or filter to search.' });
    const page = await searchDrive(c, client, filters.query, c.req.query('pageToken') || '', settings(c.env).searchPageSize);
    if (filters.sizeTest) page.files = page.files.filter(filters.sizeTest);
    for (const file of page.files) file.drive = client.index;
    return c.json({ ...await decorate(c, page.files).then(files => ({ ...page, files })), folderId: '' });
  }
  if (c.req.query('scope') === 'all') {
    if (!settings(c.env).searchAll) throw new HTTPException(403, { message: 'Searching every drive is turned off for this index.' });
    const files = await searchEverywhere(c, client, filters.query);
    return c.json({ files: await decorate(c, filters.sizeTest ? files.filter(filters.sizeTest) : files), folderId: '', everywhere: true });
  }
  const resolved = await client.resolve(c.req.query('path'), c.req.query('id'));
  await requireFolderAccess(c, client, resolved.breadcrumbs.map(b => b.id));
  let folderId = resolved.folder.id;
  if (c.req.query('rootId')) { const scope = await client.contained(validId(c.req.query('rootId'))); if (scope.file.mimeType !== FOLDER_MIME) throw new HTTPException(400, { message: 'Search scope must be a folder.' }); folderId = scope.file.id; }
  const folders = [folderId]; let incomplete = false;
  if (c.req.query('recursive') === 'true') {
    for (let offset = 0; offset < folders.length;) {
      const batch = folders.slice(offset, offset + 50); offset += batch.length; let token = '';
      do {
        if (client.remaining() <= 5 || folders.length >= 500) { incomplete = true; break; }
        const page = await client.list(batch, `mimeType = '${FOLDER_MIME}'`, token, 'name', 1000);
        for (const file of page.files) if (!folders.includes(file.id)) folders.push(file.id);
        token = page.nextPageToken || '';
      } while (token);
      if (incomplete) break;
    }
  }
  // Direct-folder scope is paginated; recursive searches require narrower scope when the bound is reached.
  if (incomplete || folders.length > 100) throw new HTTPException(422, { message: 'This search scope is too large. Open a subfolder or turn off subfolder search.' });
  const pageToken = c.req.query('pageToken') || '';
  const page = await client.cache.remember('search:' + JSON.stringify([folders, filters.query, pageToken]), () => client.list(folders, filters.query, pageToken, 'folder,name'));
  if (filters.sizeTest) page.files = page.files.filter(filters.sizeTest);
  // Subfolder search can reach locked folders below the one the visitor opened.
  page.files = await hideLocked(c, client, page.files, resolved.breadcrumbs.map(b => b.id));
  await decorate(c, page.files);
  return c.json({ ...page, folderId });
});
/**
 * Searches one whole drive, like Google Drive Index: shared drives and My Drive use Drive's own index;
 * a folder root walks its subfolders (bounded) so results never come from outside the index.
 */
export async function searchDrive(c: Context<AppEnv>, client: DriveClient, query: string, pageToken = '', pageSize = 50): Promise<DriveListResponse> {
  const page = await findInDrive(client, query, pageToken, pageSize);
  // Drive's own index ignores folder passwords, so every whole-drive search filters locked folders here.
  page.files = await hideLocked(c, client, page.files);
  return page;
}
async function findInDrive(client: DriveClient, query: string, pageToken: string, pageSize: number): Promise<DriveListResponse> {
  const root = await client.root(), where = `${VISIBLE} and ${query}`;
  const common = { fields: `nextPageToken,files(${FILE_FIELDS})`, pageSize: String(pageSize), orderBy: 'folder,name', ...(pageToken ? { pageToken } : {}) };
  if (root.driveId && root.driveId === root.id) return client.json('/files', { corpora: 'drive', driveId: root.id, includeItemsFromAllDrives: 'true', q: where, ...common });
  // My Drive root: files the account owns are the ones inside My Drive.
  if (!root.parents?.length && !root.driveId) return client.json('/files', { corpora: 'user', q: `'me' in owners and ${where}`, ...common });
  const folders = [root.id];
  for (let offset = 0; offset < folders.length && folders.length < 100 && client.remaining() > 8;) {
    const batch = folders.slice(offset, offset + 50); offset += batch.length;
    for (const sub of (await client.list(batch, `mimeType = '${FOLDER_MIME}'`, '', 'name', 1000)).files) if (!folders.includes(sub.id)) folders.push(sub.id);
  }
  return client.list(folders.slice(0, 100), query, pageToken, 'folder,name', pageSize);
}
/** Whole-index search: the first page of every configured drive. */
async function searchEverywhere(c: Context<AppEnv>, client: DriveClient, query: string) {
  if (!query) throw new HTTPException(400, { message: 'Type a name or filter to search every drive.' });
  const results: DriveFile[] = [], seen = new Set<string>();
  for (const index of settings(client.env).drives.keys()) {
    const page = await searchDrive(c, client.forDrive(index), query, '', 50);
    for (const file of page.files) if (!seen.has(file.id)) { seen.add(file.id); file.drive = index; results.push(file); }
    if (client.remaining() <= 4) break;
  }
  return results;
}
drive.get('/quota', async c => {
  const client = c.get('drive');
  if (!settings(c.env).display.showQuota && !c.get('admin')) throw new HTTPException(404, { message: 'Storage information is hidden on this index.' });
  return c.json(await client.cache.remember('quota', () => client.json<DriveAboutResponse>('/about', { fields: 'storageQuota' })));
});
drive.get('/links', async c => {
  const client = c.get('drive'), resolved = await client.folderAt(c.req.query('path'), c.req.query('id'));
  const verified = resolved.breadcrumbs.map(b => b.id);
  await requireFolderAccess(c, client, verified);
  const folders = [resolved.folder.id], seen = new Set(folders), links: string[] = []; const origin = new URL(c.req.url).origin;
  for (let offset = 0; offset < folders.length;) {
    const batch = folders.slice(offset, offset + 50); offset += batch.length; let token = '';
    do {
      if (client.remaining() <= 2) throw new HTTPException(422, { message: 'This folder is too large for one link list. Export a subfolder instead.' });
      const page = await client.list(batch, '', token, 'name', 1000);
      // Locked subfolders stay out of the list, as in search.
      for (const file of await hideLocked(c, client, page.files, verified)) { if (file.mimeType === FOLDER_MIME) { if (!seen.has(file.id)) { seen.add(file.id); folders.push(file.id); } } else if (file.capabilities?.canDownload !== false) links.push(`${origin}/api/raw/${file.id}?download=1`); }
      token = page.nextPageToken || '';
    } while (token);
  }
  return c.text(links.join('\n') + (links.length ? '\n' : ''), 200, { 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(resolved.folder.name + '.txt') });
});
export default drive;
