import { HTTPException } from 'hono/http-exception';
import type { Env } from '../types';
import { FOLDER_MIME, type Breadcrumb, type DriveFile, type DriveListResponse } from '../../shared/types';
import { cacheFor, STABLE_TTL } from './cache-store';
import { oauth, tokenKey } from './oauth';
import { settings } from '../settings';
export const API = 'https://www.googleapis.com/drive/v3';
export const FILE_FIELDS = 'id,name,mimeType,parents,size,quotaBytesUsed,modifiedTime,createdTime,md5Checksum,trashed,driveId,capabilities(canDownload,canRename,canTrash,canMoveItemWithinDrive)';
export const FOLDER_SIZE_PAGE_BUDGET = 40;
/** What every listing and search leaves out. Shortcuts, Forms and Sites can't be downloaded, so Google Drive Index hides them too. */
export const VISIBLE = "trashed = false and name != '.password' and mimeType != 'application/vnd.google-apps.shortcut' and mimeType != 'application/vnd.google-apps.form' and mimeType != 'application/vnd.google-apps.site'";
export const quote = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
export function validId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw new HTTPException(400, { message: 'Provide a valid Drive ID.' });
  return value;
}
export function cleanName(value: unknown): string {
  if (typeof value !== 'string') throw new HTTPException(400, { message: 'Provide a file or folder name.' });
  const name = value.trim();
  if (!name || name.length > 500 || /[\\/\x00-\x1f\x7f]/.test(name) || ['.', '..', '.password'].includes(name.toLowerCase())) throw new HTTPException(400, { message: 'Names cannot contain slashes, control characters, or reserved path segments.' });
  return name;
}
export function cleanPath(value: unknown = '/') {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\x00-\x1f\x7f]/.test(value)) throw new HTTPException(400, { message: 'Provide an absolute folder path.' });
  let segments: string[];
  try { segments = value.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw new HTTPException(400, { message: 'Invalid path encoding.' }); }
  if (segments.length > 32) throw new HTTPException(400, { message: 'Folder paths can contain at most 32 segments.' });
  segments.forEach(cleanName);
  return '/' + segments.map(encodeURIComponent).join('/') + (segments.length ? '/' : '');
}
export async function readJson<T>(request: Request): Promise<T> {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) throw new HTTPException(415, { message: 'Send application/json.' });
  if (Number(request.headers.get('Content-Length') || 0) > 16_384) throw new HTTPException(413, { message: 'This action accepts at most 16 KiB of JSON.' });
  // Bound metadata independently of upload streams, which never pass through here.
  const reader = request.body?.getReader();
  if (!reader) throw new HTTPException(400, { message: 'Send a JSON object.' });
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.byteLength; if (length > 16_384) { await reader.cancel(); throw new HTTPException(413, { message: 'This action accepts at most 16 KiB of JSON.' }); } chunks.push(part.value); }
  const buffer = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  try { const value: unknown = JSON.parse(new TextDecoder().decode(buffer)); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(); return value as T; } catch { throw new HTTPException(400, { message: 'Send a valid JSON object.' }); }
}
/** One configured drive, addressed like Google Drive Index as `/{index}:/path`. Clients for other drives share one request budget. */
/** Normalises a file path's encoding the same way folder paths are. */
function cleanFilePath(value: string) {
  const slash = value.lastIndexOf('/');
  try { return cleanPath(value.slice(0, slash + 1)) + encodeURIComponent(decodeURIComponent(value.slice(slash + 1))); } catch { return value; }
}
export class DriveClient {
  readonly cache;
  readonly index: number;
  constructor(readonly env: Env, index = 0, private readonly budget = { calls: 0 }) {
    const drives = settings(env).drives;
    this.index = Number.isInteger(index) && index >= 0 && index < drives.length ? index : 0;
    this.cache = cacheFor(tokenKey(env) + '\0' + drives[this.index].id);
  }
  get calls() { return this.budget.calls; }
  get drive() { return settings(this.env).drives[this.index]; }
  /** A client for another configured drive that draws on the same request budget. */
  forDrive(index: number) { return index === this.index ? this : new DriveClient(this.env, index, this.budget); }
  count = () => { if (++this.budget.calls > 48) throw new HTTPException(503, { message: 'This operation exceeds the Drive request budget. Open a shallower folder or select fewer items.' }); };
  remaining() { return 48 - this.budget.calls; }
  async token() { return oauth(this.env, this.count); }
  async writable() { if ((await this.token()).readOnly) throw new HTTPException(403, { message: 'This index has read-only access. Authorize the full Drive scope and set DRIVE_SCOPE=drive to enable changes.' }); }
  async request(endpoint: string, params: Record<string, string> = {}, init: RequestInit = {}) {
    const token = await this.token();
    const url = new URL(API + endpoint);
    url.search = new URLSearchParams({ supportsAllDrives: 'true', ...params }).toString();
    for (let attempt = 0; ; attempt++) {
      this.count();
      const headers = new Headers(init.headers); headers.set('Authorization', `Bearer ${token.accessToken}`);
      if (init.body && typeof init.body === 'string') headers.set('Content-Type', 'application/json');
      const response = await fetch(url, { ...init, headers, signal: init.signal || AbortSignal.timeout(20_000) });
      if ((response.status === 429 || response.status >= 500) && (!init.method || init.method === 'GET') && attempt < 1 && this.remaining() > 1) { await response.body?.cancel(); continue; }
      return response;
    }
  }
  async json<T>(endpoint: string, params: Record<string, string> = {}, init: RequestInit = {}): Promise<T> {
    const response = await this.request(endpoint, params, init);
    if (!response.ok) {
      await response.body?.cancel();
      throw new HTTPException(response.status === 404 ? 404 : response.status === 403 ? 403 : 502, { message: response.status === 404 ? 'This item is no longer available.' : response.status === 403 ? 'Google Drive refused access. Check the account scope and folder permissions.' : `Google Drive could not complete the request (HTTP ${response.status}). Try again.` });
    }
    return response.json() as Promise<T>;
  }
  async file(id: string) { return this.cache.remember(`file:${validId(id)}`, () => this.json<DriveFile>(`/files/${id}`, { fields: FILE_FIELDS }), STABLE_TTL); }
  async root() {
    const file = await this.file(validId(this.drive.id));
    if (file.mimeType !== FOLDER_MIME || file.trashed) throw new HTTPException(503, { message: `“${this.drive.name}” must be an available Drive folder or shared drive.` });
    return file;
  }
  async list(folderIds: string[], query = '', pageToken = '', orderBy = 'folder,name', pageSize = 50): Promise<DriveListResponse> {
    const root = await this.root();
    const parents = folderIds.map(id => `'${quote(validId(id))}' in parents`).join(' or ');
    return this.json('/files', {
      includeItemsFromAllDrives: 'true', ...(root.driveId ? { corpora: 'drive', driveId: root.driveId } : { corpora: 'user' }),
      q: `(${parents}) and ${VISIBLE}${query ? ' and ' + query : ''}`,
      fields: `nextPageToken,files(${FILE_FIELDS})`, pageSize: String(pageSize), orderBy, ...(pageToken ? { pageToken } : {})
    });
  }
  /**
   * Resolves a folder path. Google Drive allows several folders with one name; Google Drive Index then
   * silently takes the first. Here every same-named folder is followed, so a path reaches the folder that
   * really contains the rest of it, and `hint` (a folder ID from the link) picks between true twins.
   */
  async resolve(value: unknown = '/', hint?: unknown) {
    const path = cleanPath(value), id = typeof hint === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(hint) ? hint : '';
    return this.cache.remember('path:' + path + '\0' + id, async () => {
      const root = await this.root();
      if (id && id !== root.id) {
        const exact = await this.exactFolder(id, path);
        if (exact) return exact;
      }
      let chains: { folder: DriveFile; breadcrumbs: Breadcrumb[] }[] = [{ folder: root, breadcrumbs: [{ name: this.drive.name || root.name, path: '/', id: root.id }] }];
      let currentPath = '/';
      for (const part of path.split('/').filter(Boolean)) {
        const name = decodeURIComponent(part); currentPath += part + '/';
        // One query covers every candidate parent; oldest first, so the default pick is stable.
        const found = await this.list(chains.map(c => c.folder.id), `mimeType = '${FOLDER_MIME}' and name = '${quote(name)}'`, '', 'createdTime', 50);
        const next: typeof chains = [];
        for (const chain of chains) {
          const twins = found.files.filter(f => f.parents?.includes(chain.folder.id));
          for (const folder of twins) next.push({ folder, breadcrumbs: [...chain.breadcrumbs, { name, path: currentPath, id: folder.id, ...(twins.length > 1 ? { duplicate: true } : {}) }] });
        }
        if (!next.length) throw new HTTPException(404, { message: 'This folder is no longer inside the index.' });
        chains = next.slice(0, 20);
      }
      const chosen = (id && chains.find(c => c.folder.id === id)) || chains[0];
      return { folder: chosen.folder, breadcrumbs: chosen.breadcrumbs, path, drive: this.index };
    }, STABLE_TTL);
  }
  /** A folder picked by ID, if it really sits at `path` in this drive (used for same-named folders). */
  private async exactFolder(id: string, path: string) {
    let located;
    try { located = await this.contained(id); } catch { return null; }
    if (located.file.mimeType !== FOLDER_MIME || located.path !== path) return null;
    const segments = path.split('/').filter(Boolean), ids = [...located.ancestors, located.file.id];
    const folders = await Promise.all(ids.map(folderId => this.file(folderId)));
    const breadcrumbs: Breadcrumb[] = [{ name: this.drive.name || folders[0].name, path: '/', id: folders[0].id }];
    let currentPath = '/';
    segments.forEach((segment, i) => { currentPath += segment + '/'; breadcrumbs.push({ name: decodeURIComponent(segment), path: currentPath, id: folders[i + 1].id, duplicate: true }); });
    return { folder: located.file, breadcrumbs, path, drive: this.index };
  }
  /** The folder a write or upload targets (`hint` is the folder ID the page is showing). */
  folderAt(value: unknown, hint?: unknown) { return this.resolve(value, hint); }
  /** Resolves a file path such as `/Folder/name.ext` (no trailing slash) inside this drive. */
  async fileAt(value: unknown, hint?: unknown) {
    if (typeof value !== 'string' || value.endsWith('/') || !value.startsWith('/')) throw new HTTPException(400, { message: 'Provide a file path.' });
    // A file ID from the link picks the exact file when names repeat.
    if (typeof hint === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(hint)) {
      const located = await this.contained(hint).catch(() => null);
      if (located && located.file.mimeType !== FOLDER_MIME && located.path === cleanFilePath(value)) {
        const slash = located.path.lastIndexOf('/'), parent = await this.resolve(located.path.slice(0, slash + 1), located.ancestors.at(-1));
        return { file: located.file, parent, path: located.path };
      }
    }
    const slash = value.lastIndexOf('/'), parent = await this.resolve(value.slice(0, slash + 1));
    let name: string; try { name = decodeURIComponent(value.slice(slash + 1)); } catch { throw new HTTPException(400, { message: 'Invalid path encoding.' }); }
    if (name.toLowerCase() === '.password') throw new HTTPException(404, { message: 'This file is no longer inside the index.' });
    cleanName(name);
    const found = await this.list([parent.folder.id], `name = '${quote(name)}'`, '', 'folder,name', 2);
    if (!found.files.length) throw new HTTPException(404, { message: 'This file is no longer inside the index.' });
    return { file: found.files[0], parent, path: parent.path + encodeURIComponent(name) + (found.files[0].mimeType === FOLDER_MIME ? '/' : '') };
  }
  /** Where an item sits in this drive. `ancestors` lists folder IDs from the drive root down to the item's parent. */
  async contained(id: string, fresh=false): Promise<{ file: DriveFile; path: string; drive: number; ancestors: string[] }> {
    const metadata=(id:string)=>fresh?this.json<DriveFile>('/files/'+validId(id),{fields:FILE_FIELDS}):this.file(id);
    const root = await this.root(), file = await metadata(validId(id));
    if (file.trashed || file.name.toLowerCase() === '.password') throw new HTTPException(404, { message: 'Item not found inside this index.' });
    let current = file; const names: string[] = [], ancestors: string[] = []; const seen = new Set<string>();
    while (current.id !== root.id) {
      if (seen.has(current.id) || names.length >= 32 || !current.parents?.length || current.trashed || current.name.toLowerCase() === '.password') throw new HTTPException(404, { message: 'Item not found inside this index.' });
      seen.add(current.id); names.unshift(encodeURIComponent(current.name)); current = await metadata(current.parents[0]); ancestors.unshift(current.id);
    }
    return { file, path: '/' + names.join('/') + (file.mimeType === FOLDER_MIME && names.length ? '/' : ''), drive: this.index, ancestors };
  }
  /** Finds which configured drive holds an item, trying this drive first (Google Drive Index's id2path). */
  async locate(id: string,fresh=false) {
    const order = [this.index, ...settings(this.env).drives.map((_, i) => i).filter(i => i !== this.index)];
    for (const index of order) {
      try { return await this.forDrive(index).contained(id,fresh); }
      catch (error) { if (!(error instanceof HTTPException) || (error.status !== 404 && error.status !== 503)) throw error; }
    }
    throw new HTTPException(404, { message: 'Item not found inside this index.' });
  }
  async child(id: string, parent: string) {
    const file = await this.file(validId(id));
    if (file.trashed || !file.parents?.includes(parent) || file.name.toLowerCase() === '.password') throw new HTTPException(404, { message: 'This item is no longer in the selected folder. Refresh and try again.' });
    return file;
  }
  async collision(parent: string, name: string, except?: string) {
    const found = await this.list([parent], `name = '${quote(name)}'`, '', 'name', 2);
    if (found.files.some(file => file.id !== except)) throw new HTTPException(409, { message: `An item named “${name}” already exists in the destination folder.` });
  }
  invalidatePath(path: string) { this.cache.invalidatePath(path); }
  invalidateFolder(id: string) { this.cache.invalidateFolder(id); }
  async sizes(files: DriveFile[]) {
    const revision = this.cache.revision;
    const roots = files.filter(file => file.mimeType === FOLDER_MIME);
    const owner = new Map<string, string>(), totals = new Map<string, number>();
    const queue: string[] = [];
    for (const file of roots) { const cached = this.cache.get<number | null>('size:' + file.id); if (cached !== undefined) file.folderSize = cached; else { owner.set(file.id, file.id); totals.set(file.id, 0); queue.push(file.id); } }
    let pages = 0, complete = true;
    for (let offset = 0; offset < queue.length;) {
      const batch = queue.slice(offset, offset + 50); offset += batch.length; let pageToken = '';
      do {
        if (pages >= FOLDER_SIZE_PAGE_BUDGET || this.remaining() <= 2) { complete = false; break; }
        const page = await this.list(batch, '', pageToken, 'name', 1000); pages++;
        for (const file of page.files) {
          const rootId = owner.get(file.parents?.[0] || ''); if (!rootId) continue;
          if (file.mimeType === FOLDER_MIME) { if (!owner.has(file.id)) { owner.set(file.id, rootId); queue.push(file.id); } }
          else totals.set(rootId, totals.get(rootId)! + Number(file.size || 0));
        }
        pageToken = page.nextPageToken || '';
      } while (pageToken);
      if (!complete) break;
    }
    for (const file of roots) if (totals.has(file.id)) {
      file.folderSize = complete ? totals.get(file.id)! : null;
      if (this.cache.revision === revision) await this.cache.remember('size:' + file.id, async () => file.folderSize!);
    }
    return files;
  }
}
